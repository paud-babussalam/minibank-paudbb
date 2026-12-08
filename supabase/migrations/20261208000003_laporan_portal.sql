-- =====================================================================
-- Mini Bank PAUD Babussalam — 03. Laporan, dashboard, portal nasabah
-- Fungsi laporan memakai SECURITY INVOKER: tunduk pada RLS pemanggil.
-- =====================================================================

-- Buku kas (debit-kredit) harian dengan saldo awal & akhir berjalan
create or replace function public.fn_lap_kas(p_dari date, p_sampai date, p_kelas uuid default null)
returns table (tanggal date, saldo_awal numeric, kredit numeric, debit numeric, saldo_akhir numeric, jumlah int)
language sql stable
set search_path = public
as $$
  with awal as (
    select coalesce(sum(t.kredit - t.debit), 0) as s
    from public.transaksi t
    where t.status = 'sukses' and t.tanggal < p_dari and (p_kelas is null or t.kelas_id = p_kelas)
  ),
  harian as (
    select t.tanggal, sum(t.kredit) as kredit, sum(t.debit) as debit, count(*)::int as jumlah
    from public.transaksi t
    where t.status = 'sukses' and t.tanggal between p_dari and p_sampai and (p_kelas is null or t.kelas_id = p_kelas)
    group by t.tanggal
  )
  select h.tanggal,
         (select s from awal) + coalesce(sum(h.kredit - h.debit) over (order by h.tanggal rows between unbounded preceding and 1 preceding), 0) as saldo_awal,
         h.kredit, h.debit,
         (select s from awal) + sum(h.kredit - h.debit) over (order by h.tanggal rows between unbounded preceding and current row) as saldo_akhir,
         h.jumlah
  from harian h
  order by h.tanggal
$$;

create or replace function public.fn_saldo_per(p_tanggal date, p_kelas uuid default null)
returns numeric
language sql stable
set search_path = public
as $$
  select coalesce(sum(t.kredit - t.debit), 0)
  from public.transaksi t
  where t.status = 'sukses' and t.tanggal <= p_tanggal and (p_kelas is null or t.kelas_id = p_kelas)
$$;

-- Mutasi satu rekening (rekening koran)
create or replace function public.fn_mutasi(p_rekening uuid, p_dari date, p_sampai date)
returns table (
  id uuid, tanggal date, waktu timestamptz, no_bukti text, jenis public.jenis_trx, keterangan text,
  debit numeric, kredit numeric, saldo numeric, petugas_nama text, dicetak boolean, dikoreksi boolean
)
language sql stable
set search_path = public
as $$
  select t.id, t.tanggal, t.waktu, t.no_bukti, t.jenis, t.keterangan, t.debit, t.kredit, t.saldo_setelah,
         p.nama, t.dicetak, t.dikoreksi
  from public.transaksi t
  left join public.profiles p on p.id = t.petugas_id
  where t.rekening_id = p_rekening and t.status = 'sukses' and t.tanggal between p_dari and p_sampai
  order by t.waktu, t.urut
$$;

create or replace function public.fn_saldo_rekening_per(p_rekening uuid, p_tanggal date)
returns numeric
language sql stable
set search_path = public
as $$
  select coalesce(sum(kredit - debit), 0) from public.transaksi
  where rekening_id = p_rekening and status = 'sukses' and tanggal <= p_tanggal
$$;

-- Rekap per nasabah dalam periode (saldo awal, setor, tarik, saldo akhir)
create or replace function public.fn_rekap_nasabah(p_dari date, p_sampai date, p_kelas uuid default null, p_status text default null)
returns table (
  nasabah_id uuid, rekening_id uuid, nis text, nama text, jk char(1), kelas_id uuid, kelas_nama text, nama_wali text,
  hp_wali text, no_rekening text, qr_token text, status public.status_nasabah,
  saldo_awal numeric, setor numeric, tarik numeric, saldo_akhir numeric, jumlah_trx int
)
language sql stable
set search_path = public
as $$
  select n.id, r.id, n.nis, n.nama, n.jk, n.kelas_id, k.nama, n.nama_wali, n.hp_wali, r.no_rekening, r.qr_token, n.status,
         coalesce(sum(t.kredit - t.debit) filter (where t.tanggal < p_dari), 0),
         coalesce(sum(t.kredit) filter (where t.tanggal between p_dari and p_sampai), 0),
         coalesce(sum(t.debit) filter (where t.tanggal between p_dari and p_sampai), 0),
         coalesce(sum(t.kredit - t.debit) filter (where t.tanggal <= p_sampai), 0),
         (count(t.id) filter (where t.tanggal between p_dari and p_sampai))::int
  from public.nasabah n
  join public.rekening r on r.nasabah_id = n.id
  left join public.kelas k on k.id = n.kelas_id
  left join public.transaksi t on t.rekening_id = r.id and t.status = 'sukses'
  where (p_kelas is null or n.kelas_id = p_kelas)
    and (p_status is null or n.status::text = p_status)
  group by n.id, r.id, k.nama, k.urutan
  order by k.urutan nulls last, k.nama nulls last, n.nama
$$;

-- Rekap per kelas dalam periode (kelas = kelas siswa saat ini)
create or replace function public.fn_rekap_kelas(p_dari date, p_sampai date)
returns table (kelas_id uuid, kelas_nama text, jumlah_nasabah int, saldo_awal numeric, setor numeric, tarik numeric, saldo_akhir numeric)
language sql stable
set search_path = public
as $$
  select x.kelas_id, coalesce(x.kelas_nama, 'Tanpa kelas'), count(*)::int,
         sum(x.saldo_awal), sum(x.setor), sum(x.tarik), sum(x.saldo_akhir)
  from public.fn_rekap_nasabah(p_dari, p_sampai, null, null) x
  left join public.kelas k on k.id = x.kelas_id
  group by x.kelas_id, x.kelas_nama, k.urutan
  order by k.urutan nulls last, x.kelas_nama nulls last
$$;

-- Ringkasan per hari / bulan (untuk grafik & laporan bulanan/tahunan)
create or replace function public.fn_lap_periode(p_dari date, p_sampai date, p_satuan text default 'bulan')
returns table (periode date, setor numeric, tarik numeric, jumlah int, saldo_akhir numeric)
language sql stable
set search_path = public
as $$
  with seri as (
    select g::date as periode
    from generate_series(
      date_trunc(case when p_satuan = 'hari' then 'day' else 'month' end, p_dari::timestamp),
      date_trunc(case when p_satuan = 'hari' then 'day' else 'month' end, p_sampai::timestamp),
      case when p_satuan = 'hari' then interval '1 day' else interval '1 month' end
    ) g
  ),
  agg as (
    select date_trunc(case when p_satuan = 'hari' then 'day' else 'month' end, t.tanggal::timestamp)::date as periode,
           sum(t.kredit) as setor, sum(t.debit) as tarik, count(*)::int as jumlah
    from public.transaksi t
    where t.status = 'sukses' and t.tanggal between p_dari and p_sampai
    group by 1
  ),
  awal as (
    select coalesce(sum(kredit - debit), 0) as s from public.transaksi where status = 'sukses' and tanggal < p_dari
  )
  select s.periode, coalesce(a.setor, 0), coalesce(a.tarik, 0), coalesce(a.jumlah, 0),
         (select s from awal) + sum(coalesce(a.setor, 0) - coalesce(a.tarik, 0)) over (order by s.periode)
  from seri s left join agg a on a.periode = s.periode
  order by s.periode
$$;

-- Rekap per petugas
create or replace function public.fn_lap_petugas(p_dari date, p_sampai date)
returns table (petugas_id uuid, petugas_nama text, jml_setor int, total_setor numeric, jml_tarik int, total_tarik numeric, jml_koreksi int)
language sql stable
set search_path = public
as $$
  select t.petugas_id, coalesce(p.nama, '(tidak diketahui)'),
         (count(*) filter (where t.kredit > 0 and t.jenis <> 'koreksi'))::int,
         coalesce(sum(t.kredit) filter (where t.jenis <> 'koreksi'), 0),
         (count(*) filter (where t.debit > 0 and t.jenis <> 'koreksi'))::int,
         coalesce(sum(t.debit) filter (where t.jenis <> 'koreksi'), 0),
         (count(*) filter (where t.jenis = 'koreksi'))::int
  from public.transaksi t
  left join public.profiles p on p.id = t.petugas_id
  where t.status = 'sukses' and t.tanggal between p_dari and p_sampai
  group by t.petugas_id, p.nama
  order by 2
$$;

-- Dashboard
create or replace function public.fn_dashboard()
returns jsonb
language plpgsql stable
set search_path = public
as $$
declare
  v_hari date := public.fn_hari_ini();
  v jsonb;
begin
  if public.fn_peran() is null then raise exception 'Akses ditolak.' using errcode = '42501'; end if;
  select jsonb_build_object(
    'hari_ini', v_hari,
    'total_saldo', coalesce((select sum(saldo) from public.rekening), 0),
    'setor_hari_ini', coalesce((select sum(kredit) from public.transaksi where status = 'sukses' and tanggal = v_hari and jenis in ('setor', 'saldo_awal')), 0),
    'tarik_hari_ini', coalesce((select sum(debit) from public.transaksi where status = 'sukses' and tanggal = v_hari and jenis = 'tarik'), 0),
    'trx_hari_ini', (select count(*) from public.transaksi where status = 'sukses' and tanggal = v_hari),
    'nasabah_aktif', (select count(*) from public.nasabah where status = 'aktif'),
    'nasabah_total', (select count(*) from public.nasabah),
    'menunggu', (select count(*) from public.transaksi where status = 'menunggu'),
    'kas_ditutup', exists (select 1 from public.tutup_kas where tanggal = v_hari and not dibuka_kembali),
    'kas_tangan', public.fn_kas_sistem(v_hari),
    'arus', coalesce((
      select jsonb_agg(jsonb_build_object('tanggal', d.periode, 'setor', d.setor, 'tarik', d.tarik) order by d.periode)
      from public.fn_lap_periode(v_hari - 29, v_hari, 'hari') d
    ), '[]'::jsonb),
    'per_kelas', coalesce((
      select jsonb_agg(jsonb_build_object('kelas', k.nama, 'saldo', coalesce(s.saldo, 0), 'jumlah', coalesce(s.jml, 0)) order by k.urutan, k.nama)
      from public.kelas k
      join public.tahun_ajaran ta on ta.id = k.tahun_ajaran_id and ta.aktif
      left join (
        select n.kelas_id, sum(r.saldo) as saldo, count(*) as jml
        from public.nasabah n join public.rekening r on r.nasabah_id = n.id
        where n.status = 'aktif' group by n.kelas_id
      ) s on s.kelas_id = k.id
    ), '[]'::jsonb),
    'terakhir', coalesce((
      select jsonb_agg(x order by x.waktu desc) from (
        select id, no_bukti, waktu, jenis, debit, kredit, status, nasabah_nama, kelas_nama, petugas_nama
        from public.v_transaksi order by waktu desc limit 10
      ) x
    ), '[]'::jsonb),
    'top_penabung', coalesce((
      select jsonb_agg(x) from (
        select nama, kelas_nama, saldo from public.v_nasabah where status = 'aktif' order by saldo desc limit 5
      ) x
    ), '[]'::jsonb)
  ) into v;
  return v;
end $$;

-- =====================================================================
-- PORTAL NASABAH (diakses tanpa akun staf; memakai token sesi)
-- =====================================================================
create or replace function public.fn_info_sekolah()
returns jsonb
language sql stable security definer
set search_path = public
as $$
  select jsonb_build_object(
    'nama', nama, 'alamat', alamat, 'telepon', telepon, 'kota', kota, 'logo_url', logo_url,
    'pengaturan', jsonb_build_object('zona_waktu', pengaturan -> 'zona_waktu', 'url_portal', pengaturan -> 'url_portal')
  )
  from public.sekolah where id = 1
$$;

create or replace function public.fn_portal_login(p_no_rekening text, p_pin text)
returns jsonb
language plpgsql volatile security definer
set search_path = public, extensions
as $$
declare
  r public.rekening;
  v_token text;
begin
  -- Catatan: TIDAK memakai RAISE setelah update agar penghitung gagal tersimpan.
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
  select s.rekening_id into v
  from public.portal_sesi s join public.rekening r on r.id = s.rekening_id
  where s.token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex')
    and s.kedaluwarsa > now() and r.status = 'aktif';
  if v is null then
    raise exception 'Sesi berakhir. Silakan masuk kembali.' using errcode = '28000';
  end if;
  return v;
end $$;

create or replace function public.fn_portal_data(p_token text)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_rek uuid := public._portal_rekening(p_token);
  v_hari date := public.fn_hari_ini();
  v jsonb;
begin
  select jsonb_build_object(
    'nama', n.nama, 'panggilan', n.panggilan, 'jk', n.jk, 'nis', n.nis, 'kelas', k.nama, 'nama_wali', n.nama_wali,
    'no_rekening', r.no_rekening, 'saldo', r.saldo, 'target', r.target_tabungan, 'harus_ganti', r.pin_harus_ganti,
    'dibuka_pada', r.dibuka_pada, 'status', n.status,
    'total_setor', coalesce((select sum(kredit) from public.transaksi where rekening_id = r.id and status = 'sukses'), 0),
    'total_tarik', coalesce((select sum(debit) from public.transaksi where rekening_id = r.id and status = 'sukses'), 0),
    'jumlah_trx', (select count(*) from public.transaksi where rekening_id = r.id and status = 'sukses'),
    'menunggu', coalesce((select sum(debit) from public.transaksi where rekening_id = r.id and status = 'menunggu'), 0),
    'grafik', coalesce((
      select jsonb_agg(jsonb_build_object('bulan', b.bulan, 'saldo', b.saldo, 'setor', b.setor, 'tarik', b.tarik) order by b.bulan)
      from (
        select g::date as bulan,
               coalesce((select sum(kredit - debit) from public.transaksi t
                         where t.rekening_id = r.id and t.status = 'sukses'
                           and t.tanggal < (g + interval '1 month')::date), 0) as saldo,
               coalesce((select sum(kredit) from public.transaksi t
                         where t.rekening_id = r.id and t.status = 'sukses'
                           and t.tanggal >= g::date and t.tanggal < (g + interval '1 month')::date), 0) as setor,
               coalesce((select sum(debit) from public.transaksi t
                         where t.rekening_id = r.id and t.status = 'sukses'
                           and t.tanggal >= g::date and t.tanggal < (g + interval '1 month')::date), 0) as tarik
        from generate_series(date_trunc('month', v_hari::timestamp) - interval '11 months', date_trunc('month', v_hari::timestamp), interval '1 month') g
      ) b
    ), '[]'::jsonb),
    'sekolah', public.fn_info_sekolah()
  ) into v
  from public.rekening r
  join public.nasabah n on n.id = r.nasabah_id
  left join public.kelas k on k.id = n.kelas_id
  where r.id = v_rek;
  return v;
end $$;

create or replace function public.fn_portal_mutasi(p_token text, p_dari date, p_sampai date)
returns table (tanggal date, waktu timestamptz, no_bukti text, jenis public.jenis_trx, keterangan text, debit numeric, kredit numeric, saldo numeric)
language plpgsql stable security definer
set search_path = public
as $$
declare v_rek uuid := public._portal_rekening(p_token);
begin
  return query
    select t.tanggal, t.waktu, t.no_bukti, t.jenis, t.keterangan, t.debit, t.kredit, t.saldo_setelah
    from public.transaksi t
    where t.rekening_id = v_rek and t.status = 'sukses' and t.tanggal between p_dari and p_sampai
    order by t.waktu desc, t.urut desc;
end $$;

create or replace function public.fn_portal_saldo_awal(p_token text, p_tanggal date)
returns numeric
language plpgsql stable security definer
set search_path = public
as $$
declare v_rek uuid := public._portal_rekening(p_token);
begin
  return coalesce((select sum(kredit - debit) from public.transaksi where rekening_id = v_rek and status = 'sukses' and tanggal < p_tanggal), 0);
end $$;

create or replace function public.fn_portal_ganti_pin(p_token text, p_pin_lama text, p_pin_baru text)
returns jsonb
language plpgsql volatile security definer
set search_path = public, extensions
as $$
declare
  v_rek uuid := public._portal_rekening(p_token);
  v_hash text;
begin
  select pin_hash into v_hash from public.rekening where id = v_rek;
  if crypt(coalesce(p_pin_lama, ''), v_hash) <> v_hash then
    return jsonb_build_object('ok', false, 'pesan', 'PIN lama salah.');
  end if;
  if coalesce(p_pin_baru, '') !~ '^[0-9]{6}$' then
    return jsonb_build_object('ok', false, 'pesan', 'PIN baru harus 6 digit angka.');
  end if;
  if p_pin_baru = p_pin_lama then
    return jsonb_build_object('ok', false, 'pesan', 'PIN baru tidak boleh sama dengan PIN lama.');
  end if;
  if p_pin_baru in ('000000', '111111', '123456', '654321', '222222', '999999') then
    return jsonb_build_object('ok', false, 'pesan', 'PIN terlalu mudah ditebak. Pilih kombinasi lain.');
  end if;
  update public.rekening set pin_hash = crypt(p_pin_baru, gen_salt('bf', 8)), pin_harus_ganti = false where id = v_rek;
  -- keluarkan sesi lain, pertahankan sesi ini
  delete from public.portal_sesi
   where rekening_id = v_rek and token_hash <> encode(digest(p_token, 'sha256'), 'hex');
  return jsonb_build_object('ok', true, 'pesan', 'PIN berhasil diganti.');
end $$;

create or replace function public.fn_portal_target(p_token text, p_target numeric)
returns void
language plpgsql volatile security definer
set search_path = public
as $$
declare v_rek uuid := public._portal_rekening(p_token);
begin
  if p_target is not null and (p_target < 0 or p_target > 1000000000) then
    raise exception 'Target tidak valid.';
  end if;
  update public.rekening set target_tabungan = nullif(p_target, 0) where id = v_rek;
end $$;

create or replace function public.fn_portal_logout(p_token text)
returns void
language sql volatile security definer
set search_path = public, extensions
as $$
  delete from public.portal_sesi where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex')
$$;
