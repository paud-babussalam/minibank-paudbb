-- =====================================================================
-- Mini Bank PAUD Babussalam — 02. Fungsi inti (peran, transaksi, nasabah)
-- Semua perubahan saldo HANYA melalui fungsi di file ini (atomik, terkunci).
-- =====================================================================

-- ---------- Helper peran ----------
create or replace function public.fn_peran()
returns public.peran
language sql stable security definer
set search_path = public
as $$
  select peran from public.profiles where id = auth.uid() and aktif
$$;

create or replace function public.fn_wajib_peran(variadic p_peran public.peran[])
returns uuid
language plpgsql stable security definer
set search_path = public
as $$
declare v public.peran;
begin
  v := public.fn_peran();
  if v is null then
    raise exception 'Akses ditolak: silakan masuk dengan akun petugas yang aktif.' using errcode = '42501';
  end if;
  if not (v = any (p_peran)) then
    raise exception 'Akses ditolak: peran Anda tidak diizinkan melakukan aksi ini.' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

-- ---------- Format rupiah Indonesia untuk pesan (1.234.567) ----------
create or replace function public._rp(p numeric)
returns text
language sql immutable
as $$
  select replace(to_char(coalesce(p, 0), 'FM999,999,999,999,990'), ',', '.')
$$;

-- ---------- Helper waktu & pengaturan ----------
create or replace function public.fn_pengaturan(p_kunci text)
returns text
language sql stable security definer
set search_path = public
as $$
  select pengaturan ->> p_kunci from public.sekolah where id = 1
$$;

create or replace function public.fn_zona()
returns text
language sql stable security definer
set search_path = public
as $$
  select coalesce(nullif(public.fn_pengaturan('zona_waktu'), ''), 'Asia/Makassar')
$$;

create or replace function public.fn_hari_ini()
returns date
language sql stable
set search_path = public
as $$
  select (now() at time zone public.fn_zona())::date
$$;

create or replace function public.fn_nomor_berikut(p_kunci text)
returns int
language sql volatile security definer
set search_path = public
as $$
  insert into public.penomoran (kunci, nilai) values (p_kunci, 1)
  on conflict (kunci) do update set nilai = public.penomoran.nilai + 1
  returning nilai
$$;

-- ---------- Pengecekan periode ----------
create or replace function public.fn_cek_kas_terbuka(p_tgl date)
returns void
language plpgsql stable security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.tutup_kas where tanggal = p_tgl and not dibuka_kembali) then
    raise exception 'Kas tanggal % sudah ditutup. Minta Super Admin membuka kembali kas bila perlu.', to_char(p_tgl, 'DD-MM-YYYY');
  end if;
  if exists (select 1 from public.tahun_ajaran where ditutup and ditutup_per is not null and p_tgl <= ditutup_per) then
    raise exception 'Periode buku sampai tanggal % sudah ditutup (tutup buku tahunan).', to_char(p_tgl, 'DD-MM-YYYY');
  end if;
end $$;

-- ---------- Posting mutasi (internal, tanpa cek peran) ----------
create or replace function public._posting(
  p_rekening uuid,
  p_jenis public.jenis_trx,
  p_debit numeric,
  p_kredit numeric,
  p_keterangan text,
  p_petugas uuid,
  p_ref uuid default null,
  p_waktu timestamptz default null
)
returns public.transaksi
language plpgsql volatile security definer
set search_path = public
as $$
declare
  r public.rekening;
  v_kelas uuid;
  v_waktu timestamptz := coalesce(p_waktu, clock_timestamp());
  v_tgl date := (v_waktu at time zone public.fn_zona())::date;
  v_saldo numeric(14, 2);
  t public.transaksi;
begin
  select * into r from public.rekening where id = p_rekening for update;
  if not found then raise exception 'Rekening tidak ditemukan.'; end if;
  if r.status <> 'aktif' and p_jenis <> 'koreksi' then
    raise exception 'Rekening % sudah ditutup.', r.no_rekening;
  end if;
  v_saldo := r.saldo + coalesce(p_kredit, 0) - coalesce(p_debit, 0);
  if v_saldo < 0 then
    raise exception 'Saldo tidak mencukupi. Saldo saat ini Rp %.', public._rp(r.saldo);
  end if;
  select kelas_id into v_kelas from public.nasabah where id = r.nasabah_id;
  insert into public.transaksi (
    no_bukti, rekening_id, kelas_id, tanggal, waktu, jenis, debit, kredit, saldo_setelah,
    keterangan, status, petugas_id, ref_id, diajukan_pada
  ) values (
    'TRX-' || to_char(v_tgl, 'YYYYMMDD') || '-' || lpad(public.fn_nomor_berikut('TRX-' || to_char(v_tgl, 'YYYYMMDD'))::text, 4, '0'),
    p_rekening, v_kelas, v_tgl, v_waktu, p_jenis, coalesce(p_debit, 0), coalesce(p_kredit, 0), v_saldo,
    nullif(trim(p_keterangan), ''), 'sukses', p_petugas, p_ref, v_waktu
  ) returning * into t;
  update public.rekening set saldo = v_saldo where id = p_rekening;
  return t;
end $$;

-- ---------- Bentuk hasil transaksi untuk kuitansi ----------
create or replace function public._hasil_trx(p_id uuid)
returns jsonb
language sql stable security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', t.id, 'no_bukti', t.no_bukti, 'jenis', t.jenis, 'status', t.status,
    'debit', t.debit, 'kredit', t.kredit, 'saldo_setelah', t.saldo_setelah, 'saldo', r.saldo,
    'waktu', t.waktu, 'tanggal', t.tanggal, 'keterangan', t.keterangan,
    'nasabah_nama', n.nama, 'no_rekening', r.no_rekening, 'kelas_nama', k.nama,
    'petugas_nama', p.nama, 'hp_wali', n.hp_wali, 'rekening_id', r.id, 'nasabah_id', n.id
  )
  from public.transaksi t
  join public.rekening r on r.id = t.rekening_id
  join public.nasabah n on n.id = r.nasabah_id
  left join public.kelas k on k.id = t.kelas_id
  left join public.profiles p on p.id = t.petugas_id
  where t.id = p_id
$$;

create or replace function public._validasi_nominal(p_nominal numeric)
returns void
language plpgsql immutable
as $$
begin
  if p_nominal is null or p_nominal <= 0 then
    raise exception 'Nominal harus lebih dari 0.';
  end if;
  if p_nominal > 1000000000 then
    raise exception 'Nominal terlalu besar.';
  end if;
  if p_nominal <> round(p_nominal) then
    raise exception 'Nominal harus bilangan bulat rupiah.';
  end if;
end $$;

create or replace function public._cek_nasabah_aktif(p_rekening uuid)
returns void
language plpgsql stable security definer
set search_path = public
as $$
declare v_status public.status_nasabah; v_nama text;
begin
  select n.status, n.nama into v_status, v_nama
  from public.rekening r join public.nasabah n on n.id = r.nasabah_id
  where r.id = p_rekening;
  if not found then raise exception 'Rekening tidak ditemukan.'; end if;
  if v_status <> 'aktif' then
    raise exception 'Nasabah % berstatus %, setoran tidak dapat diterima.', v_nama, v_status;
  end if;
end $$;

-- ---------- SETORAN ----------
create or replace function public.fn_setor(p_rekening_id uuid, p_nominal numeric, p_keterangan text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare v_uid uuid; t public.transaksi;
begin
  v_uid := public.fn_wajib_peran('super_admin', 'petugas');
  perform public._validasi_nominal(p_nominal);
  perform public.fn_cek_kas_terbuka(public.fn_hari_ini());
  perform public._cek_nasabah_aktif(p_rekening_id);
  t := public._posting(p_rekening_id, 'setor', 0, p_nominal, coalesce(nullif(trim(p_keterangan), ''), 'Setoran tunai'), v_uid);
  return public._hasil_trx(t.id);
end $$;

-- ---------- SETORAN KOLEKTIF (banyak siswa sekaligus, satu transaksi DB) ----------
create or replace function public.fn_setor_kolektif(p_items jsonb, p_keterangan text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_uid uuid;
  it jsonb;
  t public.transaksi;
  hasil jsonb := '[]'::jsonb;
  v_total numeric := 0;
  v_rek uuid;
  v_nom numeric;
begin
  v_uid := public.fn_wajib_peran('super_admin', 'petugas');
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Tidak ada setoran untuk disimpan.';
  end if;
  if jsonb_array_length(p_items) > 500 then
    raise exception 'Maksimal 500 setoran sekaligus.';
  end if;
  if (select count(distinct x ->> 'rekening_id') from jsonb_array_elements(p_items) x) <> jsonb_array_length(p_items) then
    raise exception 'Ada rekening yang tercantum lebih dari sekali.';
  end if;
  perform public.fn_cek_kas_terbuka(public.fn_hari_ini());
  for it in select * from jsonb_array_elements(p_items) loop
    v_rek := (it ->> 'rekening_id')::uuid;
    v_nom := (it ->> 'nominal')::numeric;
    perform public._validasi_nominal(v_nom);
    perform public._cek_nasabah_aktif(v_rek);
    t := public._posting(v_rek, 'setor', 0, v_nom, coalesce(nullif(trim(p_keterangan), ''), 'Setoran kolektif'), v_uid);
    v_total := v_total + v_nom;
    hasil := hasil || jsonb_build_array(jsonb_build_object('id', t.id, 'no_bukti', t.no_bukti, 'rekening_id', v_rek, 'nominal', v_nom, 'saldo_setelah', t.saldo_setelah));
  end loop;
  return jsonb_build_object('jumlah', jsonb_array_length(hasil), 'total', v_total, 'items', hasil);
end $$;

-- ---------- PENARIKAN ----------
create or replace function public.fn_tarik(p_rekening_id uuid, p_nominal numeric, p_keterangan text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_uid uuid;
  r public.rekening;
  v_min numeric := coalesce(nullif(public.fn_pengaturan('saldo_minimal'), '')::numeric, 0);
  v_batas numeric := coalesce(nullif(public.fn_pengaturan('batas_tarik_persetujuan'), '')::numeric, 0);
  v_tgl date := public.fn_hari_ini();
  v_kelas uuid;
  t public.transaksi;
begin
  v_uid := public.fn_wajib_peran('super_admin', 'petugas');
  perform public._validasi_nominal(p_nominal);
  perform public.fn_cek_kas_terbuka(v_tgl);
  select * into r from public.rekening where id = p_rekening_id for update;
  if not found then raise exception 'Rekening tidak ditemukan.'; end if;
  if r.status <> 'aktif' then raise exception 'Rekening % sudah ditutup.', r.no_rekening; end if;
  if r.saldo - p_nominal < v_min then
    raise exception 'Saldo tidak mencukupi. Saldo Rp %, saldo minimal mengendap Rp %.',
      public._rp(r.saldo), public._rp(v_min);
  end if;

  if v_batas > 0 and p_nominal > v_batas then
    -- butuh persetujuan: catat sebagai "menunggu", saldo belum berubah
    select kelas_id into v_kelas from public.nasabah where id = r.nasabah_id;
    insert into public.transaksi (no_bukti, rekening_id, kelas_id, tanggal, jenis, debit, kredit, keterangan, status, petugas_id)
    values (
      'TRX-' || to_char(v_tgl, 'YYYYMMDD') || '-' || lpad(public.fn_nomor_berikut('TRX-' || to_char(v_tgl, 'YYYYMMDD'))::text, 4, '0'),
      p_rekening_id, v_kelas, v_tgl, 'tarik', p_nominal, 0,
      coalesce(nullif(trim(p_keterangan), ''), 'Penarikan tunai'), 'menunggu', v_uid
    ) returning * into t;
  else
    t := public._posting(p_rekening_id, 'tarik', p_nominal, 0, coalesce(nullif(trim(p_keterangan), ''), 'Penarikan tunai'), v_uid);
  end if;
  return public._hasil_trx(t.id);
end $$;

-- ---------- PERSETUJUAN PENARIKAN ----------
create or replace function public.fn_proses_penarikan(p_id uuid, p_setuju boolean, p_catatan text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_uid uuid;
  t public.transaksi;
  r public.rekening;
  v_min numeric := coalesce(nullif(public.fn_pengaturan('saldo_minimal'), '')::numeric, 0);
  v_tgl date := public.fn_hari_ini();
  v_waktu timestamptz := clock_timestamp();
begin
  v_uid := public.fn_wajib_peran('super_admin', 'kepsek');
  select * into t from public.transaksi where id = p_id for update;
  if not found then raise exception 'Transaksi tidak ditemukan.'; end if;
  if t.status <> 'menunggu' then raise exception 'Transaksi % sudah diproses.', t.no_bukti; end if;

  if not p_setuju then
    update public.transaksi
       set status = 'ditolak', disetujui_oleh = v_uid, disetujui_pada = v_waktu,
           catatan_persetujuan = nullif(trim(p_catatan), '')
     where id = p_id;
    return public._hasil_trx(p_id);
  end if;

  perform public.fn_cek_kas_terbuka(v_tgl);
  select * into r from public.rekening where id = t.rekening_id for update;
  if r.status <> 'aktif' then raise exception 'Rekening sudah ditutup.'; end if;
  if r.saldo - t.debit < v_min then
    raise exception 'Saldo tidak lagi mencukupi (saldo Rp %). Tolak pengajuan ini.', public._rp(r.saldo);
  end if;
  update public.transaksi
     set status = 'sukses', saldo_setelah = r.saldo - t.debit, tanggal = v_tgl, waktu = v_waktu,
         disetujui_oleh = v_uid, disetujui_pada = v_waktu, catatan_persetujuan = nullif(trim(p_catatan), '')
   where id = p_id;
  update public.rekening set saldo = r.saldo - t.debit where id = r.id;
  return public._hasil_trx(p_id);
end $$;

-- ---------- KOREKSI (jurnal balik, tidak menghapus data) ----------
create or replace function public.fn_koreksi(p_id uuid, p_alasan text)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_uid uuid;
  t public.transaksi;
  b public.transaksi;
begin
  v_uid := public.fn_wajib_peran('super_admin');
  if p_alasan is null or length(trim(p_alasan)) < 3 then
    raise exception 'Alasan koreksi wajib diisi.';
  end if;
  select * into t from public.transaksi where id = p_id for update;
  if not found then raise exception 'Transaksi tidak ditemukan.'; end if;
  if t.status <> 'sukses' then raise exception 'Hanya transaksi sukses yang dapat dikoreksi.'; end if;
  if t.jenis = 'koreksi' then raise exception 'Transaksi koreksi tidak dapat dikoreksi lagi.'; end if;
  if t.dikoreksi then raise exception 'Transaksi % sudah pernah dikoreksi.', t.no_bukti; end if;
  perform public.fn_cek_kas_terbuka(public.fn_hari_ini());
  if exists (select 1 from public.tahun_ajaran where ditutup and ditutup_per is not null and t.tanggal <= ditutup_per) then
    raise exception 'Transaksi berada pada periode yang sudah ditutup buku.';
  end if;
  b := public._posting(t.rekening_id, 'koreksi', t.kredit, t.debit,
                       'Koreksi ' || t.no_bukti || ': ' || trim(p_alasan), v_uid, t.id);
  update public.transaksi set dikoreksi = true where id = t.id;
  return public._hasil_trx(b.id);
end $$;

-- ---------- NASABAH & REKENING ----------
create or replace function public._buat_rekening(p_nasabah uuid, p_tahun int default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public, extensions
as $$
declare
  n public.nasabah;
  v_kode text;
  v_prefix text := upper(coalesce(nullif(public.fn_pengaturan('prefix_rekening'), ''), 'BSL'));
  v_tahun int := coalesce(p_tahun, extract(year from public.fn_hari_ini())::int);
  v_no text;
  v_pin text;
  v_id uuid;
begin
  select * into n from public.nasabah where id = p_nasabah;
  if not found then raise exception 'Nasabah tidak ditemukan.'; end if;
  if exists (select 1 from public.rekening where nasabah_id = p_nasabah) then
    raise exception 'Nasabah % sudah memiliki rekening.', n.nama;
  end if;
  select k.kode into v_kode from public.kelas k where k.id = n.kelas_id;
  v_no := v_prefix || '-' || v_tahun || '-' || coalesce(v_kode, 'UM') || '-'
          || lpad(public.fn_nomor_berikut('REK-' || v_tahun)::text, 4, '0');
  if n.tgl_lahir is not null then
    v_pin := to_char(n.tgl_lahir, 'DDMMYY');
  else
    v_pin := lpad((floor(random() * 1000000))::int::text, 6, '0');
  end if;
  insert into public.rekening (nasabah_id, no_rekening, pin_hash, pin_harus_ganti)
  values (p_nasabah, v_no, crypt(v_pin, gen_salt('bf', 8)), true)
  returning id into v_id;
  return jsonb_build_object('rekening_id', v_id, 'no_rekening', v_no, 'pin_awal', v_pin);
end $$;

create or replace function public._isi_nasabah(p jsonb)
returns public.nasabah
language plpgsql volatile security definer
set search_path = public
as $$
declare n public.nasabah;
begin
  if coalesce(trim(p ->> 'nama'), '') = '' then raise exception 'Nama nasabah wajib diisi.'; end if;
  insert into public.nasabah (nis, nama, panggilan, jk, tempat_lahir, tgl_lahir, kelas_id, nama_wali, hp_wali, alamat, catatan, foto_path)
  values (
    nullif(trim(p ->> 'nis'), ''),
    trim(p ->> 'nama'),
    nullif(trim(p ->> 'panggilan'), ''),
    nullif(upper(trim(p ->> 'jk')), ''),
    nullif(trim(p ->> 'tempat_lahir'), ''),
    nullif(trim(p ->> 'tgl_lahir'), '')::date,
    nullif(trim(p ->> 'kelas_id'), '')::uuid,
    nullif(trim(p ->> 'nama_wali'), ''),
    nullif(trim(p ->> 'hp_wali'), ''),
    nullif(trim(p ->> 'alamat'), ''),
    nullif(trim(p ->> 'catatan'), ''),
    nullif(trim(p ->> 'foto_path'), '')
  ) returning * into n;
  return n;
exception
  when unique_violation then
    raise exception 'NIS % sudah dipakai nasabah lain.', p ->> 'nis';
  when invalid_datetime_format or datetime_field_overflow then
    raise exception 'Format tanggal lahir tidak valid (gunakan YYYY-MM-DD): %', p ->> 'tgl_lahir';
  when check_violation then
    raise exception 'Data tidak valid (jenis kelamin harus L atau P).';
end $$;

create or replace function public.fn_tambah_nasabah(p_data jsonb, p_setoran_awal numeric default 0)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_uid uuid;
  n public.nasabah;
  rek jsonb;
begin
  v_uid := public.fn_wajib_peran('super_admin', 'petugas');
  n := public._isi_nasabah(p_data);
  rek := public._buat_rekening(n.id);
  if coalesce(p_setoran_awal, 0) > 0 then
    perform public._validasi_nominal(p_setoran_awal);
    perform public.fn_cek_kas_terbuka(public.fn_hari_ini());
    perform public._posting((rek ->> 'rekening_id')::uuid, 'saldo_awal', 0, p_setoran_awal, 'Setoran awal pembukaan rekening', v_uid);
  end if;
  return rek || jsonb_build_object('nasabah_id', n.id, 'nama', n.nama);
end $$;

-- Impor massal: semua berhasil atau semua dibatalkan
create or replace function public.fn_impor_nasabah(p_rows jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_row jsonb;
  i int := 0;
  n public.nasabah;
  rek jsonb;
  v_kelas uuid;
  v_kode text;
  v_saldo numeric;
  hasil jsonb := '[]'::jsonb;
begin
  v_uid := public.fn_wajib_peran('super_admin', 'petugas');
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'Tidak ada data untuk diimpor.';
  end if;
  if jsonb_array_length(p_rows) > 1000 then raise exception 'Maksimal 1000 baris per impor.'; end if;
  for v_row in select * from jsonb_array_elements(p_rows) loop
    i := i + 1;
    begin
      v_kelas := null;
      v_kode := upper(nullif(trim(v_row ->> 'kelas_kode'), ''));
      if v_kode is not null then
        select k.id into v_kelas from public.kelas k join public.tahun_ajaran ta on ta.id = k.tahun_ajaran_id
        where ta.aktif and k.kode = v_kode;
        if v_kelas is null then raise exception 'kode kelas "%" tidak ditemukan di tahun ajaran aktif', v_kode; end if;
      end if;
      n := public._isi_nasabah(v_row || jsonb_build_object('kelas_id', v_kelas));
      rek := public._buat_rekening(n.id);
      v_saldo := coalesce(nullif(regexp_replace(coalesce(v_row ->> 'saldo_awal', ''), '[^0-9]', '', 'g'), '')::numeric, 0);
      if v_saldo > 0 then
        perform public.fn_cek_kas_terbuka(public.fn_hari_ini());
        perform public._posting((rek ->> 'rekening_id')::uuid, 'saldo_awal', 0, v_saldo, 'Saldo awal (impor data)', v_uid);
      end if;
      hasil := hasil || jsonb_build_array(rek || jsonb_build_object('nama', n.nama));
    exception when others then
      raise exception 'Baris %: %', i, sqlerrm;
    end;
  end loop;
  return jsonb_build_object('jumlah', i, 'items', hasil);
end $$;

create or replace function public.fn_hapus_nasabah(p_id uuid)
returns void
language plpgsql volatile security definer
set search_path = public
as $$
begin
  perform public.fn_wajib_peran('super_admin');
  if exists (select 1 from public.transaksi t join public.rekening r on r.id = t.rekening_id where r.nasabah_id = p_id) then
    raise exception 'Nasabah sudah memiliki transaksi sehingga tidak dapat dihapus. Ubah statusnya menjadi nonaktif.';
  end if;
  delete from public.pembagian_buku where rekening_id in (select id from public.rekening where nasabah_id = p_id);
  delete from public.rekening where nasabah_id = p_id;
  delete from public.nasabah where id = p_id;
end $$;

create or replace function public.fn_pindah_kelas(p_ids uuid[], p_kelas uuid)
returns int
language plpgsql volatile security definer
set search_path = public
as $$
declare v int;
begin
  perform public.fn_wajib_peran('super_admin');
  update public.nasabah set kelas_id = p_kelas, updated_at = now() where id = any (p_ids);
  get diagnostics v = row_count;
  return v;
end $$;

create or replace function public.fn_set_status_nasabah(p_ids uuid[], p_status public.status_nasabah)
returns int
language plpgsql volatile security definer
set search_path = public
as $$
declare v int;
begin
  perform public.fn_wajib_peran('super_admin');
  update public.nasabah set status = p_status, updated_at = now() where id = any (p_ids);
  get diagnostics v = row_count;
  return v;
end $$;

create or replace function public.fn_reset_pin(p_rekening uuid)
returns text
language plpgsql volatile security definer
set search_path = public, extensions
as $$
declare v_pin text := lpad((floor(random() * 1000000))::int::text, 6, '0');
begin
  perform public.fn_wajib_peran('super_admin', 'petugas');
  update public.rekening
     set pin_hash = crypt(v_pin, gen_salt('bf', 8)), pin_harus_ganti = true, gagal_login = 0, terkunci_sampai = null
   where id = p_rekening;
  if not found then raise exception 'Rekening tidak ditemukan.'; end if;
  delete from public.portal_sesi where rekening_id = p_rekening;
  return v_pin;
end $$;

create or replace function public.fn_tutup_rekening(p_rekening uuid)
returns void
language plpgsql volatile security definer
set search_path = public
as $$
declare r public.rekening;
begin
  perform public.fn_wajib_peran('super_admin');
  select * into r from public.rekening where id = p_rekening for update;
  if not found then raise exception 'Rekening tidak ditemukan.'; end if;
  if r.saldo <> 0 then raise exception 'Saldo harus Rp 0 sebelum rekening ditutup (lakukan penarikan terlebih dulu).'; end if;
  if exists (select 1 from public.transaksi where rekening_id = p_rekening and status = 'menunggu') then
    raise exception 'Masih ada penarikan yang menunggu persetujuan.';
  end if;
  update public.rekening set status = 'ditutup', ditutup_pada = now() where id = p_rekening;
  delete from public.portal_sesi where rekening_id = p_rekening;
end $$;

create or replace function public.fn_buka_kembali_rekening(p_rekening uuid)
returns void
language plpgsql volatile security definer
set search_path = public
as $$
begin
  perform public.fn_wajib_peran('super_admin');
  update public.rekening set status = 'aktif', ditutup_pada = null where id = p_rekening;
end $$;

-- Cari rekening dari isi QR / barcode / no rekening / NIS
create or replace function public.fn_cari_qr(p_kode text)
returns setof public.v_nasabah
language plpgsql stable security definer
set search_path = public
as $$
declare v text := trim(coalesce(p_kode, ''));
begin
  perform public.fn_wajib_peran('super_admin', 'petugas', 'kepsek');
  if v = '' then return; end if;
  -- format QR buku: MBPB:<token>
  if upper(v) like 'MBPB:%' then v := substr(v, 6); end if;
  -- QR portal berisi URL ...?rek=NOREK
  if v ~* 'rek=' then v := split_part(substring(v from '(?i)rek=([^&#]+)'), '&', 1); end if;
  return query
    select * from public.v_nasabah vn
    where vn.qr_token = lower(v) or upper(vn.no_rekening) = upper(v) or vn.nis = v
    limit 1;
end $$;

-- ---------- Cetak buku tabungan ----------
create or replace function public.fn_tandai_cetak(p_rekening uuid, p_trx uuid[], p_baris int, p_halaman int)
returns void
language plpgsql volatile security definer
set search_path = public
as $$
begin
  perform public.fn_wajib_peran('super_admin', 'petugas');
  if p_baris < 0 or p_halaman < 1 then raise exception 'Posisi cetak tidak valid.'; end if;
  update public.transaksi set dicetak = true where rekening_id = p_rekening and id = any (coalesce(p_trx, '{}'));
  update public.rekening set baris_cetak = p_baris, halaman_cetak = p_halaman where id = p_rekening;
end $$;

create or replace function public.fn_atur_posisi_cetak(p_rekening uuid, p_baris int, p_halaman int, p_tandai_belum uuid[] default null)
returns void
language plpgsql volatile security definer
set search_path = public
as $$
begin
  perform public.fn_wajib_peran('super_admin', 'petugas');
  if p_baris < 0 or p_halaman < 1 then raise exception 'Posisi cetak tidak valid.'; end if;
  update public.rekening set baris_cetak = p_baris, halaman_cetak = p_halaman where id = p_rekening;
  if p_tandai_belum is not null then
    update public.transaksi set dicetak = false where rekening_id = p_rekening and id = any (p_tandai_belum);
  end if;
end $$;

-- ---------- Pembagian buku tabungan ----------
create or replace function public.fn_catat_pembagian(p_rekening uuid[], p_periode text)
returns int
language plpgsql volatile security definer
set search_path = public
as $$
declare v_uid uuid; v int;
begin
  v_uid := public.fn_wajib_peran('super_admin', 'petugas');
  if coalesce(trim(p_periode), '') = '' then raise exception 'Periode pembagian wajib diisi.'; end if;
  insert into public.pembagian_buku (rekening_id, periode, saldo, petugas_id)
  select r.id, trim(p_periode), r.saldo, v_uid from public.rekening r where r.id = any (p_rekening)
  on conflict (rekening_id, periode) do update
    set saldo = excluded.saldo
    where not public.pembagian_buku.diterima;
  get diagnostics v = row_count;
  return v;
end $$;

create or replace function public.fn_terima_pembagian(p_id uuid, p_diterima boolean, p_oleh text default null)
returns void
language plpgsql volatile security definer
set search_path = public
as $$
declare v_uid uuid;
begin
  v_uid := public.fn_wajib_peran('super_admin', 'petugas');
  update public.pembagian_buku
     set diterima = p_diterima,
         diterima_oleh = case when p_diterima then nullif(trim(p_oleh), '') else null end,
         diterima_pada = case when p_diterima then now() else null end,
         petugas_id = v_uid
   where id = p_id;
  if not found then raise exception 'Data pembagian tidak ditemukan.'; end if;
end $$;

-- ---------- Tutup kas harian ----------
-- SECURITY INVOKER: staf membaca lewat RLS; dipanggil juga dari fungsi definer
create or replace function public.fn_kas_sistem(p_sampai date)
returns numeric
language sql stable
set search_path = public
as $$
  select coalesce((select sum(kredit - debit) from public.transaksi where status = 'sukses' and tanggal <= p_sampai), 0)
       - coalesce((select sum(case when jenis = 'setor_bank' then nominal else -nominal end) from public.kas_bank where tanggal <= p_sampai), 0)
$$;

create or replace function public.fn_tutup_kas(p_tanggal date, p_kas_fisik numeric, p_catatan text default null)
returns public.tutup_kas
language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_row public.tutup_kas;
  v_jml int; v_k numeric; v_d numeric; v_sis numeric;
begin
  v_uid := public.fn_wajib_peran('super_admin', 'petugas', 'kepsek');
  if p_tanggal > public.fn_hari_ini() then raise exception 'Tidak dapat menutup kas untuk tanggal yang akan datang.'; end if;
  if p_kas_fisik is null or p_kas_fisik < 0 then raise exception 'Jumlah kas fisik tidak valid.'; end if;
  if exists (select 1 from public.tutup_kas where tanggal = p_tanggal and not dibuka_kembali) then
    raise exception 'Kas tanggal % sudah ditutup.', to_char(p_tanggal, 'DD-MM-YYYY');
  end if;
  if exists (select 1 from public.transaksi where status = 'menunggu' and tanggal <= p_tanggal) then
    raise exception 'Masih ada penarikan menunggu persetujuan. Proses dulu sebelum tutup kas.';
  end if;
  select count(*), coalesce(sum(kredit), 0), coalesce(sum(debit), 0) into v_jml, v_k, v_d
  from public.transaksi where status = 'sukses' and tanggal = p_tanggal;
  v_sis := public.fn_kas_sistem(p_tanggal);
  insert into public.tutup_kas (tanggal, petugas_id, jumlah_trx, total_kredit, total_debit, kas_sistem, kas_fisik, selisih, catatan, dibuka_kembali)
  values (p_tanggal, v_uid, v_jml, v_k, v_d, v_sis, p_kas_fisik, p_kas_fisik - v_sis, nullif(trim(p_catatan), ''), false)
  on conflict (tanggal) do update set
    petugas_id = excluded.petugas_id, jumlah_trx = excluded.jumlah_trx, total_kredit = excluded.total_kredit,
    total_debit = excluded.total_debit, kas_sistem = excluded.kas_sistem, kas_fisik = excluded.kas_fisik,
    selisih = excluded.selisih, catatan = excluded.catatan, dibuka_kembali = false, created_at = now()
  returning * into v_row;
  return v_row;
end $$;

create or replace function public.fn_buka_kas(p_tanggal date)
returns void
language plpgsql volatile security definer
set search_path = public
as $$
declare v_uid uuid;
begin
  v_uid := public.fn_wajib_peran('super_admin');
  update public.tutup_kas set dibuka_kembali = true, dibuka_oleh = v_uid where tanggal = p_tanggal;
  if not found then raise exception 'Kas tanggal tersebut belum ditutup.'; end if;
end $$;

create or replace function public.fn_catat_kas_bank(p_tanggal date, p_jenis text, p_nominal numeric, p_keterangan text default null)
returns public.kas_bank
language plpgsql volatile security definer
set search_path = public
as $$
declare v_uid uuid; v public.kas_bank;
begin
  v_uid := public.fn_wajib_peran('super_admin', 'petugas');
  perform public._validasi_nominal(p_nominal);
  perform public.fn_cek_kas_terbuka(p_tanggal);
  if p_tanggal > public.fn_hari_ini() then raise exception 'Tanggal tidak boleh di masa depan.'; end if;
  if p_jenis = 'setor_bank' and public.fn_kas_sistem(public.fn_hari_ini()) < p_nominal then
    raise exception 'Kas di tangan tidak mencukupi untuk disetor ke bank.';
  end if;
  insert into public.kas_bank (tanggal, jenis, nominal, keterangan, petugas_id)
  values (p_tanggal, p_jenis, p_nominal, nullif(trim(p_keterangan), ''), v_uid)
  returning * into v;
  return v;
end $$;

create or replace function public.fn_hapus_kas_bank(p_id uuid)
returns void
language plpgsql volatile security definer
set search_path = public
as $$
declare v public.kas_bank;
begin
  perform public.fn_wajib_peran('super_admin');
  select * into v from public.kas_bank where id = p_id;
  if not found then raise exception 'Data tidak ditemukan.'; end if;
  perform public.fn_cek_kas_terbuka(v.tanggal);
  delete from public.kas_bank where id = p_id;
end $$;

-- ---------- Tutup buku tahun ajaran ----------
create or replace function public.fn_tutup_tahun(p_tahun uuid, p_baru_nama text, p_mulai date, p_selesai date)
returns uuid
language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_uid uuid;
  ta public.tahun_ajaran;
  v_baru uuid;
  v_per date;
begin
  v_uid := public.fn_wajib_peran('super_admin');
  select * into ta from public.tahun_ajaran where id = p_tahun for update;
  if not found then raise exception 'Tahun ajaran tidak ditemukan.'; end if;
  if ta.ditutup then raise exception 'Tahun ajaran % sudah ditutup.', ta.nama; end if;
  if coalesce(trim(p_baru_nama), '') = '' or p_mulai is null or p_selesai is null or p_selesai <= p_mulai then
    raise exception 'Data tahun ajaran baru tidak lengkap/valid.';
  end if;
  if exists (select 1 from public.transaksi where status = 'menunggu') then
    raise exception 'Masih ada penarikan menunggu persetujuan.';
  end if;
  v_per := least(ta.selesai, public.fn_hari_ini());
  update public.tahun_ajaran
     set ditutup = true, aktif = false, ditutup_per = v_per, ditutup_pada = now(), ditutup_oleh = v_uid
   where id = p_tahun;
  update public.tahun_ajaran set aktif = false where aktif;
  insert into public.tahun_ajaran (nama, mulai, selesai, aktif)
  values (trim(p_baru_nama), p_mulai, p_selesai, true)
  returning id into v_baru;
  -- salin kelas ke tahun baru
  insert into public.kelas (tahun_ajaran_id, kode, nama, wali_kelas, urutan)
  select v_baru, kode, nama, wali_kelas, urutan from public.kelas where tahun_ajaran_id = p_tahun;
  -- pindahkan siswa aktif ke kelas dengan kode yang sama di tahun baru
  update public.nasabah n
     set kelas_id = kb.id, updated_at = now()
    from public.kelas kl
    join public.kelas kb on kb.tahun_ajaran_id = v_baru and kb.kode = kl.kode
   where n.kelas_id = kl.id and kl.tahun_ajaran_id = p_tahun and n.status = 'aktif';
  return v_baru;
end $$;

-- ---------- Pengguna ----------
create or replace function public.fn_atur_pengguna(p_id uuid, p_peran public.peran, p_aktif boolean)
returns void
language plpgsql volatile security definer
set search_path = public
as $$
declare v_uid uuid;
begin
  v_uid := public.fn_wajib_peran('super_admin');
  if p_id = v_uid and (p_peran <> 'super_admin' or not p_aktif) then
    raise exception 'Anda tidak dapat menonaktifkan atau menurunkan peran akun sendiri.';
  end if;
  update public.profiles set peran = p_peran, aktif = p_aktif where id = p_id;
  if not found then raise exception 'Pengguna tidak ditemukan.'; end if;
  if not exists (select 1 from public.profiles where peran = 'super_admin' and aktif) then
    raise exception 'Harus ada minimal satu Super Admin aktif.';
  end if;
end $$;

create or replace function public.fn_ubah_profil(p_nama text)
returns void
language plpgsql volatile security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Belum masuk.'; end if;
  if coalesce(trim(p_nama), '') = '' then raise exception 'Nama wajib diisi.'; end if;
  update public.profiles set nama = trim(p_nama) where id = auth.uid();
end $$;

-- Profil otomatis saat akun Auth dibuat. Akun pertama = Super Admin aktif.
create or replace function public._user_baru()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare v_pertama boolean;
begin
  perform pg_advisory_xact_lock(778899);
  v_pertama := not exists (select 1 from public.profiles);
  insert into public.profiles (id, nama, email, peran, aktif)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'nama'), ''), split_part(coalesce(new.email, 'pengguna'), '@', 1)),
    new.email,
    case when v_pertama then 'super_admin'::public.peran else 'petugas'::public.peran end,
    v_pertama
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public._user_baru();

-- ---------- Audit log ----------
create or replace function public._audit()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end;
  v_noise text[] := array['saldo', 'baris_cetak', 'halaman_cetak', 'gagal_login', 'terkunci_sampai', 'pin_hash', 'dicetak', 'updated_at'];
  v_nama text;
begin
  if tg_op = 'UPDATE' and (v_old - v_noise) = (v_new - v_noise) then
    if tg_table_name = 'rekening' and v_old ->> 'pin_hash' is distinct from v_new ->> 'pin_hash' then
      v_new := jsonb_build_object('pin', 'diubah/direset');
      v_old := null;
    else
      return null;
    end if;
  end if;
  if v_old is not null then v_old := v_old - 'pin_hash'; end if;
  if v_new is not null then v_new := v_new - 'pin_hash'; end if;
  select nama into v_nama from public.profiles where id = auth.uid();
  insert into public.audit_log (user_id, user_nama, aksi, tabel, rec_id, data_lama, data_baru)
  values (auth.uid(), v_nama, tg_op, tg_table_name, coalesce(v_new ->> 'id', v_old ->> 'id'), v_old, v_new);
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['sekolah', 'profiles', 'tahun_ajaran', 'kelas', 'nasabah', 'rekening', 'transaksi', 'tutup_kas', 'kas_bank', 'pembagian_buku'] loop
    execute format('drop trigger if exists trg_audit on public.%I', t);
    execute format('create trigger trg_audit after insert or update or delete on public.%I for each row execute function public._audit()', t);
  end loop;
end $$;

create or replace function public._set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists trg_updated on public.nasabah;
create trigger trg_updated before update on public.nasabah for each row execute function public._set_updated_at();
drop trigger if exists trg_updated on public.sekolah;
create trigger trg_updated before update on public.sekolah for each row execute function public._set_updated_at();
