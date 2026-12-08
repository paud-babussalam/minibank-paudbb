-- =====================================================================
-- Mini Bank PAUD Babussalam — 06. Fitur untuk sekolah kecil + saklar fitur
--   * tanggal terima uang (setoran dicatat belakangan)
--   * total kontrol setoran kolektif
--   * pembatalan oleh petugas pada hari yang sama
--   * tutup kas per periode (mis. mingguan)
--   * persetujuan penarikan & portal bisa dinonaktifkan
-- Semua fitur diatur di sekolah.pengaturan -> 'fitur'.
-- =====================================================================

-- ---------- Pengaturan bawaan (tidak menimpa isian yang sudah ada) ----------
update public.sekolah set pengaturan =
  jsonb_build_object(
    'mode_tutup_kas', 'periode',
    'periode_tutup_kas', 'mingguan',
    'hari_tutup_kas', 5,
    'maks_hari_mundur', 7,
    'batas_peringatan', 100000,
    'auto_logout_menit', 30,
    'batas_kas_tangan', 1000000
  ) || pengaturan
  || jsonb_build_object('fitur',
       jsonb_build_object(
         'slip_setoran', true, 'total_kontrol', true, 'tanggal_terima', true, 'batal_petugas', true,
         'peringatan_nominal', true, 'rekap_wa', true, 'persetujuan', true, 'portal', true,
         'kas_bank', true, 'cetak_buku', true, 'kartu', true, 'amplop', true, 'bendahara', false
       ) || coalesce(pengaturan -> 'fitur', '{}'::jsonb))
where id = 1;

create or replace function public.fn_fitur(p_kunci text, p_bawaan boolean default true)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select coalesce((select (pengaturan -> 'fitur' ->> p_kunci)::boolean from public.sekolah where id = 1), p_bawaan)
$$;

-- ---------- Tutup kas per periode ----------
alter table public.tutup_kas add column if not exists dari date;
update public.tutup_kas set dari = tanggal where dari is null;

create or replace function public.fn_cek_kas_terbuka(p_tgl date)
returns void
language plpgsql stable security definer
set search_path = public
as $$
declare r public.tutup_kas;
begin
  select * into r from public.tutup_kas
   where not dibuka_kembali and p_tgl between coalesce(dari, tanggal) and tanggal
   limit 1;
  if found then
    if coalesce(r.dari, r.tanggal) = r.tanggal then
      raise exception 'Kas tanggal % sudah ditutup. Minta Super Admin membuka kembali kas bila perlu.', to_char(p_tgl, 'DD-MM-YYYY');
    else
      raise exception 'Kas periode % s.d. % sudah ditutup (tanggal % termasuk). Minta Super Admin membuka kembali bila perlu.',
        to_char(r.dari, 'DD-MM-YYYY'), to_char(r.tanggal, 'DD-MM-YYYY'), to_char(p_tgl, 'DD-MM-YYYY');
    end if;
  end if;
  if exists (select 1 from public.tahun_ajaran where ditutup and ditutup_per is not null and p_tgl <= ditutup_per) then
    raise exception 'Periode buku sampai tanggal % sudah ditutup (tutup buku tahunan).', to_char(p_tgl, 'DD-MM-YYYY');
  end if;
end $$;

-- ---------- _posting: tanggal terima bisa berbeda dari waktu pencatatan ----------
drop function if exists public._posting(uuid, public.jenis_trx, numeric, numeric, text, uuid, uuid, timestamptz);
create or replace function public._posting(
  p_rekening uuid,
  p_jenis public.jenis_trx,
  p_debit numeric,
  p_kredit numeric,
  p_keterangan text,
  p_petugas uuid,
  p_ref uuid default null,
  p_waktu timestamptz default null,
  p_tanggal date default null
)
returns public.transaksi
language plpgsql volatile security definer
set search_path = public
as $$
declare
  r public.rekening;
  v_kelas uuid;
  v_waktu timestamptz := coalesce(p_waktu, clock_timestamp());
  v_tgl date := coalesce(p_tanggal, (v_waktu at time zone public.fn_zona())::date);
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

-- Validasi tanggal terima uang. NULL = hari ini.
create or replace function public._tanggal_terima(p_tanggal date)
returns date
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_hari date := public.fn_hari_ini();
  v_maks int := coalesce(nullif(public.fn_pengaturan('maks_hari_mundur'), '')::int, 7);
begin
  if p_tanggal is null or p_tanggal = v_hari then return v_hari; end if;
  if not public.fn_fitur('tanggal_terima') then
    raise exception 'Fitur tanggal terima dinonaktifkan; setoran hanya bisa dicatat untuk hari ini.';
  end if;
  if p_tanggal > v_hari then raise exception 'Tanggal terima tidak boleh di masa depan.'; end if;
  if p_tanggal < v_hari - v_maks then
    raise exception 'Tanggal terima paling lama % hari ke belakang.', v_maks;
  end if;
  return p_tanggal;
end $$;

-- ---------- SETORAN dengan tanggal terima ----------
drop function if exists public.fn_setor(uuid, numeric, text);
create or replace function public.fn_setor(p_rekening_id uuid, p_nominal numeric, p_keterangan text default null, p_tanggal date default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare v_uid uuid; t public.transaksi; v_tgl date;
begin
  v_uid := public.fn_wajib_peran('super_admin', 'petugas');
  perform public._validasi_nominal(p_nominal);
  v_tgl := public._tanggal_terima(p_tanggal);
  perform public.fn_cek_kas_terbuka(v_tgl);
  perform public._cek_nasabah_aktif(p_rekening_id);
  t := public._posting(p_rekening_id, 'setor', 0, p_nominal, coalesce(nullif(trim(p_keterangan), ''), 'Setoran tunai'), v_uid, null, null, v_tgl);
  return public._hasil_trx(t.id);
end $$;

-- ---------- SETORAN KOLEKTIF dengan tanggal terima & total kontrol ----------
drop function if exists public.fn_setor_kolektif(jsonb, text);
create or replace function public.fn_setor_kolektif(p_items jsonb, p_keterangan text default null, p_tanggal date default null, p_total_kontrol numeric default null)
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
  v_tgl date;
  v_jumlah numeric;
begin
  v_uid := public.fn_wajib_peran('super_admin', 'petugas');
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Tidak ada setoran untuk disimpan.';
  end if;
  if jsonb_array_length(p_items) > 500 then raise exception 'Maksimal 500 setoran sekaligus.'; end if;
  if (select count(distinct x ->> 'rekening_id') from jsonb_array_elements(p_items) x) <> jsonb_array_length(p_items) then
    raise exception 'Ada rekening yang tercantum lebih dari sekali.';
  end if;
  select coalesce(sum((x ->> 'nominal')::numeric), 0) into v_jumlah from jsonb_array_elements(p_items) x;
  if public.fn_fitur('total_kontrol') and p_total_kontrol is null then
    raise exception 'Isi total uang fisik yang dihitung (total kontrol) sebelum menyimpan.';
  end if;
  if p_total_kontrol is not null and p_total_kontrol <> v_jumlah then
    raise exception 'Total kontrol tidak cocok: uang dihitung Rp %, jumlah isian Rp % (selisih Rp %). Periksa kembali isian.',
      public._rp(p_total_kontrol), public._rp(v_jumlah),
      public._rp(abs(p_total_kontrol - v_jumlah));
  end if;
  v_tgl := public._tanggal_terima(p_tanggal);
  perform public.fn_cek_kas_terbuka(v_tgl);
  for it in select * from jsonb_array_elements(p_items) loop
    v_rek := (it ->> 'rekening_id')::uuid;
    v_nom := (it ->> 'nominal')::numeric;
    perform public._validasi_nominal(v_nom);
    perform public._cek_nasabah_aktif(v_rek);
    t := public._posting(v_rek, 'setor', 0, v_nom, coalesce(nullif(trim(p_keterangan), ''), 'Setoran kolektif'), v_uid, null, null, v_tgl);
    v_total := v_total + v_nom;
    hasil := hasil || jsonb_build_array(jsonb_build_object('id', t.id, 'no_bukti', t.no_bukti, 'rekening_id', v_rek, 'nominal', v_nom, 'saldo_setelah', t.saldo_setelah));
  end loop;
  return jsonb_build_object('jumlah', jsonb_array_length(hasil), 'total', v_total, 'tanggal', v_tgl, 'items', hasil);
end $$;

-- ---------- PENARIKAN: persetujuan bisa dimatikan ----------
create or replace function public.fn_tarik(p_rekening_id uuid, p_nominal numeric, p_keterangan text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_uid uuid;
  r public.rekening;
  v_min numeric := coalesce(nullif(public.fn_pengaturan('saldo_minimal'), '')::numeric, 0);
  v_batas numeric := case when public.fn_fitur('persetujuan') then coalesce(nullif(public.fn_pengaturan('batas_tarik_persetujuan'), '')::numeric, 0) else 0 end;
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

-- ---------- KOREKSI (admin) & PEMBATALAN (petugas, hari yang sama) ----------
create or replace function public._jurnal_balik(p_id uuid, p_alasan text, p_uid uuid, p_label text, p_tanggal_asal boolean)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare t public.transaksi; b public.transaksi; v_tgl date;
begin
  if p_alasan is null or length(trim(p_alasan)) < 3 then raise exception 'Alasan wajib diisi.'; end if;
  select * into t from public.transaksi where id = p_id for update;
  if not found then raise exception 'Transaksi tidak ditemukan.'; end if;
  if t.status <> 'sukses' then raise exception 'Hanya transaksi sukses yang dapat dibalik.'; end if;
  if t.jenis = 'koreksi' then raise exception 'Transaksi koreksi tidak dapat dikoreksi lagi.'; end if;
  if t.dikoreksi then raise exception 'Transaksi % sudah pernah dikoreksi/dibatalkan.', t.no_bukti; end if;
  v_tgl := case when p_tanggal_asal then t.tanggal else public.fn_hari_ini() end;
  perform public.fn_cek_kas_terbuka(v_tgl);
  if exists (select 1 from public.tahun_ajaran where ditutup and ditutup_per is not null and t.tanggal <= ditutup_per) then
    raise exception 'Transaksi berada pada periode yang sudah ditutup buku.';
  end if;
  b := public._posting(t.rekening_id, 'koreksi', t.kredit, t.debit, p_label || ' ' || t.no_bukti || ': ' || trim(p_alasan), p_uid, t.id, null, v_tgl);
  update public.transaksi set dikoreksi = true where id = t.id;
  return public._hasil_trx(b.id);
end $$;

create or replace function public.fn_koreksi(p_id uuid, p_alasan text)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare v_uid uuid;
begin
  v_uid := public.fn_wajib_peran('super_admin');
  return public._jurnal_balik(p_id, p_alasan, v_uid, 'Koreksi', false);
end $$;

create or replace function public.fn_batal_petugas(p_id uuid, p_alasan text)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare v_uid uuid; t public.transaksi;
begin
  v_uid := public.fn_wajib_peran('super_admin', 'petugas');
  if not public.fn_fitur('batal_petugas') then
    raise exception 'Fitur pembatalan oleh petugas dinonaktifkan. Hubungi Super Admin untuk koreksi.';
  end if;
  select * into t from public.transaksi where id = p_id;
  if not found then raise exception 'Transaksi tidak ditemukan.'; end if;
  if t.petugas_id is distinct from v_uid then
    raise exception 'Hanya transaksi yang Anda catat sendiri yang dapat dibatalkan.';
  end if;
  if (t.diajukan_pada at time zone public.fn_zona())::date <> public.fn_hari_ini() then
    raise exception 'Pembatalan hanya untuk transaksi yang dicatat hari ini. Untuk transaksi lama, minta koreksi ke Super Admin.';
  end if;
  if t.status = 'menunggu' then
    update public.transaksi set status = 'ditolak', catatan_persetujuan = 'Dibatalkan petugas: ' || trim(coalesce(p_alasan, '')),
           disetujui_oleh = v_uid, disetujui_pada = clock_timestamp()
     where id = p_id;
    return public._hasil_trx(p_id);
  end if;
  return public._jurnal_balik(p_id, p_alasan, v_uid, 'Batal', true);
end $$;

-- ---------- TUTUP KAS per hari atau per periode ----------
drop function if exists public.fn_tutup_kas(date, numeric, text);
create or replace function public.fn_tutup_kas(p_tanggal date, p_kas_fisik numeric, p_catatan text default null, p_dari date default null)
returns public.tutup_kas
language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_row public.tutup_kas;
  v_dari date;
  v_jml int; v_k numeric; v_d numeric; v_sis numeric;
begin
  v_uid := public.fn_wajib_peran('super_admin', 'petugas', 'kepsek');
  if p_tanggal > public.fn_hari_ini() then raise exception 'Tidak dapat menutup kas untuk tanggal yang akan datang.'; end if;
  if p_kas_fisik is null or p_kas_fisik < 0 then raise exception 'Jumlah kas fisik tidak valid.'; end if;
  v_dari := coalesce(
    p_dari,
    (select max(tanggal) + 1 from public.tutup_kas where not dibuka_kembali and tanggal < p_tanggal),
    least((select min(tanggal) from public.transaksi), p_tanggal),
    p_tanggal);
  if v_dari > p_tanggal then raise exception 'Tanggal awal periode harus sebelum tanggal akhir.'; end if;
  if exists (select 1 from public.tutup_kas
              where not dibuka_kembali and daterange(coalesce(dari, tanggal), tanggal, '[]') && daterange(v_dari, p_tanggal, '[]')) then
    raise exception 'Sebagian periode % s.d. % sudah ditutup.', to_char(v_dari, 'DD-MM-YYYY'), to_char(p_tanggal, 'DD-MM-YYYY');
  end if;
  if exists (select 1 from public.transaksi where status = 'menunggu' and tanggal <= p_tanggal) then
    raise exception 'Masih ada penarikan menunggu persetujuan. Proses dulu sebelum tutup kas.';
  end if;
  select count(*), coalesce(sum(kredit), 0), coalesce(sum(debit), 0) into v_jml, v_k, v_d
  from public.transaksi where status = 'sukses' and tanggal between v_dari and p_tanggal;
  v_sis := public.fn_kas_sistem(p_tanggal);
  -- hapus catatan lama yang sudah dibuka kembali dan bertumpang tindih
  delete from public.tutup_kas
   where dibuka_kembali and tanggal <> p_tanggal and daterange(coalesce(dari, tanggal), tanggal, '[]') && daterange(v_dari, p_tanggal, '[]');
  insert into public.tutup_kas (tanggal, dari, petugas_id, jumlah_trx, total_kredit, total_debit, kas_sistem, kas_fisik, selisih, catatan, dibuka_kembali)
  values (p_tanggal, v_dari, v_uid, v_jml, v_k, v_d, v_sis, p_kas_fisik, p_kas_fisik - v_sis, nullif(trim(p_catatan), ''), false)
  on conflict (tanggal) do update set
    dari = excluded.dari, petugas_id = excluded.petugas_id, jumlah_trx = excluded.jumlah_trx, total_kredit = excluded.total_kredit,
    total_debit = excluded.total_debit, kas_sistem = excluded.kas_sistem, kas_fisik = excluded.kas_fisik,
    selisih = excluded.selisih, catatan = excluded.catatan, dibuka_kembali = false, created_at = now()
  returning * into v_row;
  return v_row;
end $$;

-- ---------- Setoran terakhir per rekening (untuk "isi nominal terakhir") ----------
create or replace function public.fn_setoran_terakhir(p_rekening uuid[])
returns table (rekening_id uuid, nominal numeric)
language sql stable
set search_path = public
as $$
  select distinct on (t.rekening_id) t.rekening_id, t.kredit
  from public.transaksi t
  where t.rekening_id = any (p_rekening) and t.status = 'sukses' and t.jenis = 'setor' and not t.dikoreksi
  order by t.rekening_id, t.waktu desc
$$;

-- ---------- Portal bisa dinonaktifkan ----------
create or replace function public.fn_portal_login(p_no_rekening text, p_pin text)
returns jsonb
language plpgsql volatile security definer
set search_path = public, extensions
as $$
declare
  r public.rekening;
  v_token text;
begin
  if not public.fn_fitur('portal') then
    return jsonb_build_object('ok', false, 'pesan', 'Portal cek tabungan sedang dinonaktifkan oleh sekolah.');
  end if;
  delete from public.portal_sesi where kedaluwarsa < now();
  select * into r from public.rekening where upper(no_rekening) = upper(trim(coalesce(p_no_rekening, ''))) for update;
  if not found or r.pin_hash is null then
    perform pg_sleep(0.3);
    return jsonb_build_object('ok', false, 'pesan', 'Nomor rekening atau PIN salah.');
  end if;
  if r.status <> 'aktif' then
    return jsonb_build_object('ok', false, 'pesan', 'Rekening sudah ditutup. Hubungi petugas sekolah.');
  end if;
  if r.terkunci_sampai is not null and r.terkunci_sampai > now() then
    return jsonb_build_object('ok', false, 'pesan',
      'Terlalu banyak percobaan salah. Coba lagi dalam ' || ceil(extract(epoch from (r.terkunci_sampai - now())) / 60)::int || ' menit.');
  end if;
  if crypt(coalesce(p_pin, ''), r.pin_hash) <> r.pin_hash then
    if r.gagal_login + 1 >= 5 then
      update public.rekening set gagal_login = 0, terkunci_sampai = now() + interval '15 minutes' where id = r.id;
      return jsonb_build_object('ok', false, 'pesan', 'PIN salah 5 kali. Akun dikunci selama 15 menit.');
    end if;
    update public.rekening set gagal_login = r.gagal_login + 1 where id = r.id;
    return jsonb_build_object('ok', false, 'pesan', 'Nomor rekening atau PIN salah. Sisa percobaan: ' || (4 - r.gagal_login) || '.');
  end if;
  update public.rekening set gagal_login = 0, terkunci_sampai = null where id = r.id;
  v_token := encode(gen_random_bytes(32), 'hex');
  insert into public.portal_sesi (token_hash, rekening_id, kedaluwarsa)
  values (encode(digest(v_token, 'sha256'), 'hex'), r.id, now() + interval '30 days');
  return jsonb_build_object('ok', true, 'token', v_token, 'harus_ganti', r.pin_harus_ganti);
end $$;

create or replace function public._portal_rekening(p_token text)
returns uuid
language plpgsql stable security definer
set search_path = public, extensions
as $$
declare v uuid;
begin
  if not public.fn_fitur('portal') then
    raise exception 'Sesi berakhir. Portal sedang dinonaktifkan oleh sekolah.' using errcode = '28000';
  end if;
  select s.rekening_id into v
  from public.portal_sesi s join public.rekening r on r.id = s.rekening_id
  where s.token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex')
    and s.kedaluwarsa > now() and r.status = 'aktif';
  if v is null then
    raise exception 'Sesi berakhir. Silakan masuk kembali.' using errcode = '28000';
  end if;
  return v;
end $$;

-- info publik ikut mengirim saklar fitur (tidak rahasia)
create or replace function public.fn_info_sekolah()
returns jsonb
language sql stable security definer
set search_path = public
as $$
  select jsonb_build_object(
    'nama', nama, 'alamat', alamat, 'telepon', telepon, 'email', email, 'kota', kota, 'logo_url', logo_url,
    'pengaturan', jsonb_build_object(
      'zona_waktu', pengaturan -> 'zona_waktu', 'url_portal', pengaturan -> 'url_portal',
      'kop_judul', pengaturan -> 'kop_judul', 'kop_wilayah', pengaturan -> 'kop_wilayah',
      'fitur', pengaturan -> 'fitur', 'auto_logout_menit', pengaturan -> 'auto_logout_menit')
  )
  from public.sekolah where id = 1
$$;

-- ---------- Hak eksekusi ----------
revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.fn_fitur(text, boolean),
  public.fn_setor(uuid, numeric, text, date),
  public.fn_setor_kolektif(jsonb, text, date, numeric),
  public.fn_tarik(uuid, numeric, text),
  public.fn_koreksi(uuid, text),
  public.fn_batal_petugas(uuid, text),
  public.fn_tutup_kas(date, numeric, text, date),
  public.fn_setoran_terakhir(uuid[]),
  public.fn_cek_kas_terbuka(date)
to authenticated;
revoke execute on function public._posting(uuid, public.jenis_trx, numeric, numeric, text, uuid, uuid, timestamptz, date) from authenticated;
revoke execute on function public._tanggal_terima(date) from authenticated;
revoke execute on function public._jurnal_balik(uuid, text, uuid, text, boolean) from authenticated;
grant execute on function
  public.fn_info_sekolah(),
  public.fn_portal_login(text, text),
  public.fn_portal_data(text),
  public.fn_portal_mutasi(text, date, date),
  public.fn_portal_saldo_awal(text, date),
  public.fn_portal_ganti_pin(text, text, text),
  public.fn_portal_target(text, numeric),
  public.fn_portal_logout(text)
to anon, authenticated;
