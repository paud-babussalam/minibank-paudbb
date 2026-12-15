-- ============================================================
-- SETUP LENGKAP Mini Bank PAUD Babussalam (gabungan semua migrasi)
-- Tempel seluruh isi file ini di Supabase > SQL Editor lalu Run.
-- Dibuat otomatis dari folder supabase/migrations (15 file). Aman dijalankan ulang.
-- ============================================================

-- >>> 20261208000001_skema.sql
-- =====================================================================
-- Mini Bank PAUD Babussalam — 01. Skema tabel
-- =====================================================================
create extension if not exists pgcrypto with schema extensions;

-- ---------- Tipe ----------
do $$ begin
  create type public.peran as enum ('super_admin', 'petugas', 'kepsek');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.jenis_trx as enum ('setor', 'tarik', 'koreksi', 'saldo_awal');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.status_trx as enum ('sukses', 'menunggu', 'ditolak');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.status_nasabah as enum ('aktif', 'lulus', 'pindah', 'nonaktif');
exception when duplicate_object then null; end $$;

-- ---------- Data sekolah (satu baris) ----------
create table if not exists public.sekolah (
  id int primary key default 1 check (id = 1),
  nama text not null default 'PAUD Babussalam',
  npsn text,
  alamat text,
  telepon text,
  email text,
  kota text,
  kepsek text,
  nip_kepsek text,
  bendahara text,
  logo_url text,
  ttd_kepsek_url text,
  ttd_bendahara_url text,
  pengaturan jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
insert into public.sekolah (id, pengaturan)
values (1, jsonb_build_object(
  'zona_waktu', 'Asia/Makassar',
  'prefix_rekening', 'BSL',
  'batas_tarik_persetujuan', 100000,
  'saldo_minimal', 0,
  'nominal_cepat', jsonb_build_array(2000, 5000, 10000, 20000, 50000),
  'ukuran_struk', '58',
  'pesan_amplop', 'Terima kasih telah rajin menabung. Semoga menjadi bekal yang penuh berkah.',
  'ukuran_amplop', 'DL'
))
on conflict (id) do nothing;

-- ---------- Profil pengguna (staf) ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nama text not null,
  email text,
  peran public.peran not null default 'petugas',
  aktif boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------- Tahun ajaran & kelas ----------
create table if not exists public.tahun_ajaran (
  id uuid primary key default extensions.gen_random_uuid(),
  nama text not null unique,
  mulai date not null,
  selesai date not null,
  aktif boolean not null default false,
  ditutup boolean not null default false,
  ditutup_per date,
  ditutup_pada timestamptz,
  ditutup_oleh uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (selesai > mulai)
);
create unique index if not exists tahun_ajaran_satu_aktif on public.tahun_ajaran (aktif) where aktif;

create table if not exists public.kelas (
  id uuid primary key default extensions.gen_random_uuid(),
  tahun_ajaran_id uuid not null references public.tahun_ajaran (id) on delete cascade,
  kode text not null check (kode ~ '^[A-Z0-9]{1,8}$'),
  nama text not null,
  wali_kelas text,
  urutan int not null default 0,
  created_at timestamptz not null default now(),
  unique (tahun_ajaran_id, kode)
);

-- ---------- Nasabah (siswa) ----------
create table if not exists public.nasabah (
  id uuid primary key default extensions.gen_random_uuid(),
  nis text unique,
  nama text not null check (length(trim(nama)) > 0),
  panggilan text,
  jk char(1) check (jk in ('L', 'P')),
  tempat_lahir text,
  tgl_lahir date,
  kelas_id uuid references public.kelas (id) on delete set null,
  nama_wali text,
  hp_wali text,
  alamat text,
  foto_path text,
  status public.status_nasabah not null default 'aktif',
  catatan text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists nasabah_kelas_idx on public.nasabah (kelas_id);
create index if not exists nasabah_nama_idx on public.nasabah (lower(nama));

-- ---------- Rekening ----------
create table if not exists public.rekening (
  id uuid primary key default extensions.gen_random_uuid(),
  nasabah_id uuid not null unique references public.nasabah (id) on delete restrict,
  no_rekening text not null unique,
  qr_token text not null unique default encode(extensions.gen_random_bytes(12), 'hex'),
  saldo numeric(14, 2) not null default 0 check (saldo >= 0),
  pin_hash text,
  pin_harus_ganti boolean not null default true,
  gagal_login int not null default 0,
  terkunci_sampai timestamptz,
  target_tabungan numeric(14, 2) check (target_tabungan is null or target_tabungan >= 0),
  baris_cetak int not null default 0 check (baris_cetak >= 0),
  halaman_cetak int not null default 1 check (halaman_cetak >= 1),
  status text not null default 'aktif' check (status in ('aktif', 'ditutup')),
  dibuka_pada timestamptz not null default now(),
  ditutup_pada timestamptz
);

-- ---------- Penomoran otomatis ----------
create table if not exists public.penomoran (
  kunci text primary key,
  nilai int not null default 0
);

-- ---------- Transaksi ----------
create table if not exists public.transaksi (
  id uuid primary key default extensions.gen_random_uuid(),
  urut bigint generated always as identity,
  no_bukti text not null unique,
  rekening_id uuid not null references public.rekening (id) on delete restrict,
  kelas_id uuid references public.kelas (id) on delete set null,
  tanggal date not null,
  waktu timestamptz not null default clock_timestamp(),
  jenis public.jenis_trx not null,
  debit numeric(14, 2) not null default 0 check (debit >= 0),
  kredit numeric(14, 2) not null default 0 check (kredit >= 0),
  saldo_setelah numeric(14, 2),
  keterangan text,
  status public.status_trx not null default 'sukses',
  petugas_id uuid references public.profiles (id) on delete set null,
  ref_id uuid references public.transaksi (id) on delete restrict,
  dikoreksi boolean not null default false,
  dicetak boolean not null default false,
  diajukan_pada timestamptz not null default now(),
  disetujui_oleh uuid references public.profiles (id) on delete set null,
  disetujui_pada timestamptz,
  catatan_persetujuan text,
  check ((debit > 0 and kredit = 0) or (kredit > 0 and debit = 0)),
  check (jenis <> 'setor' or kredit > 0),
  check (jenis <> 'saldo_awal' or kredit > 0),
  check (jenis <> 'tarik' or debit > 0),
  check (status <> 'sukses' or saldo_setelah is not null)
);
create index if not exists transaksi_rek_idx on public.transaksi (rekening_id, waktu);
create index if not exists transaksi_tgl_idx on public.transaksi (tanggal);
create index if not exists transaksi_status_idx on public.transaksi (status) where status = 'menunggu';
create index if not exists transaksi_petugas_idx on public.transaksi (petugas_id);

-- ---------- Tutup kas harian ----------
create table if not exists public.tutup_kas (
  id uuid primary key default extensions.gen_random_uuid(),
  tanggal date not null unique,
  petugas_id uuid references public.profiles (id) on delete set null,
  jumlah_trx int not null default 0,
  total_kredit numeric(14, 2) not null default 0,
  total_debit numeric(14, 2) not null default 0,
  kas_sistem numeric(14, 2) not null default 0,
  kas_fisik numeric(14, 2) not null default 0,
  selisih numeric(14, 2) not null default 0,
  catatan text,
  dibuka_kembali boolean not null default false,
  dibuka_oleh uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------- Kas bank / brankas ----------
create table if not exists public.kas_bank (
  id uuid primary key default extensions.gen_random_uuid(),
  tanggal date not null,
  jenis text not null check (jenis in ('setor_bank', 'tarik_bank')),
  nominal numeric(14, 2) not null check (nominal > 0),
  keterangan text,
  petugas_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------- Pembagian buku tabungan ----------
create table if not exists public.pembagian_buku (
  id uuid primary key default extensions.gen_random_uuid(),
  rekening_id uuid not null references public.rekening (id) on delete cascade,
  periode text not null,
  saldo numeric(14, 2) not null default 0,
  diterima boolean not null default false,
  diterima_oleh text,
  diterima_pada timestamptz,
  petugas_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (rekening_id, periode)
);

-- ---------- Sesi portal nasabah ----------
create table if not exists public.portal_sesi (
  token_hash text primary key,
  rekening_id uuid not null references public.rekening (id) on delete cascade,
  dibuat timestamptz not null default now(),
  kedaluwarsa timestamptz not null
);
create index if not exists portal_sesi_exp_idx on public.portal_sesi (kedaluwarsa);

-- ---------- Audit log ----------
create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  user_id uuid,
  user_nama text,
  aksi text not null,
  tabel text not null,
  rec_id text,
  data_lama jsonb,
  data_baru jsonb,
  waktu timestamptz not null default now()
);
create index if not exists audit_waktu_idx on public.audit_log (waktu desc);

-- ---------- View (mengikuti RLS pemanggil) ----------
drop view if exists public.v_nasabah cascade; -- dibuat ulang (fungsi yang bergantung ikut dibuat ulang di bawah) agar aman dijalankan ulang (kolom bertambah di migrasi berikutnya)
create or replace view public.v_nasabah with (security_invoker = true) as
select
  n.id, n.nis, n.nama, n.panggilan, n.jk, n.tempat_lahir, n.tgl_lahir, n.kelas_id,
  n.nama_wali, n.hp_wali, n.alamat, n.foto_path, n.status, n.catatan, n.created_at,
  k.kode as kelas_kode, k.nama as kelas_nama, k.tahun_ajaran_id,
  r.id as rekening_id, r.no_rekening, r.qr_token, coalesce(r.saldo, 0) as saldo,
  r.status as status_rekening, r.pin_harus_ganti, r.baris_cetak, r.halaman_cetak, r.dibuka_pada,
  r.target_tabungan
from public.nasabah n
left join public.kelas k on k.id = n.kelas_id
left join public.rekening r on r.nasabah_id = n.id;

drop view if exists public.v_transaksi cascade; -- dibuat ulang (fungsi yang bergantung ikut dibuat ulang di bawah) agar aman dijalankan ulang (kolom bertambah di migrasi berikutnya)
create or replace view public.v_transaksi with (security_invoker = true) as
select
  t.id, t.urut, t.no_bukti, t.rekening_id, t.tanggal, t.waktu, t.jenis, t.debit, t.kredit,
  t.saldo_setelah, t.keterangan, t.status, t.petugas_id, p.nama as petugas_nama, t.ref_id,
  t.dikoreksi, t.dicetak, t.diajukan_pada, t.disetujui_oleh, ap.nama as disetujui_oleh_nama,
  t.disetujui_pada, t.catatan_persetujuan,
  n.id as nasabah_id, n.nama as nasabah_nama, n.nis, r.no_rekening,
  t.kelas_id, k.nama as kelas_nama, n.hp_wali
from public.transaksi t
join public.rekening r on r.id = t.rekening_id
join public.nasabah n on n.id = r.nasabah_id
left join public.kelas k on k.id = t.kelas_id
left join public.profiles p on p.id = t.petugas_id
left join public.profiles ap on ap.id = t.disetujui_oleh;

-- >>> 20261208000002_fungsi_inti.sql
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

-- >>> 20261208000003_laporan_portal.sql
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

-- >>> 20261208000004_keamanan.sql
-- =====================================================================
-- Mini Bank PAUD Babussalam — 04. Keamanan: RLS, hak akses, storage
-- =====================================================================

-- ---------- Aktifkan RLS di semua tabel ----------
alter table public.sekolah enable row level security;
alter table public.profiles enable row level security;
alter table public.tahun_ajaran enable row level security;
alter table public.kelas enable row level security;
alter table public.nasabah enable row level security;
alter table public.rekening enable row level security;
alter table public.penomoran enable row level security;
alter table public.transaksi enable row level security;
alter table public.tutup_kas enable row level security;
alter table public.kas_bank enable row level security;
alter table public.pembagian_buku enable row level security;
alter table public.portal_sesi enable row level security;
alter table public.audit_log enable row level security;

-- ---------- Hak dasar: anon tidak boleh menyentuh tabel apa pun ----------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
-- authenticated hanya SELECT secara default; perubahan lewat RPC atau kebijakan khusus
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from authenticated;
grant select on all tables in schema public to authenticated;
grant update on public.sekolah, public.nasabah to authenticated;
grant insert, update, delete on public.tahun_ajaran, public.kelas to authenticated;
-- kolom pin_hash tidak boleh dibaca siapa pun lewat API
revoke select on public.rekening from authenticated;
grant select (id, nasabah_id, no_rekening, qr_token, saldo, pin_harus_ganti, gagal_login, terkunci_sampai,
              target_tabungan, baris_cetak, halaman_cetak, status, dibuka_pada, ditutup_pada)
  on public.rekening to authenticated;
revoke select on public.portal_sesi, public.penomoran from authenticated;

-- ---------- Kebijakan RLS ----------
drop policy if exists sekolah_baca on public.sekolah;
create policy sekolah_baca on public.sekolah for select to authenticated using (public.fn_peran() is not null);
drop policy if exists sekolah_ubah on public.sekolah;
create policy sekolah_ubah on public.sekolah for update to authenticated
  using (public.fn_peran() = 'super_admin') with check (public.fn_peran() = 'super_admin' and id = 1);

drop policy if exists profiles_baca on public.profiles;
create policy profiles_baca on public.profiles for select to authenticated
  using (id = auth.uid() or public.fn_peran() is not null);

drop policy if exists ta_baca on public.tahun_ajaran;
create policy ta_baca on public.tahun_ajaran for select to authenticated using (public.fn_peran() is not null);
drop policy if exists ta_tulis on public.tahun_ajaran;
create policy ta_tulis on public.tahun_ajaran for all to authenticated
  using (public.fn_peran() = 'super_admin') with check (public.fn_peran() = 'super_admin');

drop policy if exists kelas_baca on public.kelas;
create policy kelas_baca on public.kelas for select to authenticated using (public.fn_peran() is not null);
drop policy if exists kelas_tulis on public.kelas;
create policy kelas_tulis on public.kelas for all to authenticated
  using (public.fn_peran() = 'super_admin') with check (public.fn_peran() = 'super_admin');

drop policy if exists nasabah_baca on public.nasabah;
create policy nasabah_baca on public.nasabah for select to authenticated using (public.fn_peran() is not null);
drop policy if exists nasabah_ubah on public.nasabah;
create policy nasabah_ubah on public.nasabah for update to authenticated
  using (public.fn_peran() in ('super_admin', 'petugas')) with check (public.fn_peran() in ('super_admin', 'petugas'));

drop policy if exists rekening_baca on public.rekening;
create policy rekening_baca on public.rekening for select to authenticated using (public.fn_peran() is not null);

drop policy if exists transaksi_baca on public.transaksi;
create policy transaksi_baca on public.transaksi for select to authenticated using (public.fn_peran() is not null);

drop policy if exists tutup_kas_baca on public.tutup_kas;
create policy tutup_kas_baca on public.tutup_kas for select to authenticated using (public.fn_peran() is not null);

drop policy if exists kas_bank_baca on public.kas_bank;
create policy kas_bank_baca on public.kas_bank for select to authenticated using (public.fn_peran() is not null);

drop policy if exists pembagian_baca on public.pembagian_buku;
create policy pembagian_baca on public.pembagian_buku for select to authenticated using (public.fn_peran() is not null);

drop policy if exists audit_baca on public.audit_log;
create policy audit_baca on public.audit_log for select to authenticated
  using (public.fn_peran() in ('super_admin', 'kepsek'));
-- penomoran & portal_sesi: tanpa kebijakan = tertutup total (hanya fungsi SECURITY DEFINER)

-- ---------- Hak eksekusi fungsi ----------
revoke execute on all functions in schema public from public, anon, authenticated;

-- fungsi untuk staf (setiap fungsi memeriksa peran sendiri)
grant execute on function
  public.fn_peran(),
  public.fn_wajib_peran(public.peran[]),
  public.fn_pengaturan(text),
  public.fn_zona(),
  public.fn_hari_ini(),
  public.fn_setor(uuid, numeric, text),
  public.fn_setor_kolektif(jsonb, text),
  public.fn_tarik(uuid, numeric, text),
  public.fn_proses_penarikan(uuid, boolean, text),
  public.fn_koreksi(uuid, text),
  public.fn_tambah_nasabah(jsonb, numeric),
  public.fn_impor_nasabah(jsonb),
  public.fn_hapus_nasabah(uuid),
  public.fn_pindah_kelas(uuid[], uuid),
  public.fn_set_status_nasabah(uuid[], public.status_nasabah),
  public.fn_reset_pin(uuid),
  public.fn_tutup_rekening(uuid),
  public.fn_buka_kembali_rekening(uuid),
  public.fn_cari_qr(text),
  public.fn_tandai_cetak(uuid, uuid[], int, int),
  public.fn_atur_posisi_cetak(uuid, int, int, uuid[]),
  public.fn_catat_pembagian(uuid[], text),
  public.fn_terima_pembagian(uuid, boolean, text),
  public.fn_kas_sistem(date),
  public.fn_tutup_kas(date, numeric, text),
  public.fn_buka_kas(date),
  public.fn_catat_kas_bank(date, text, numeric, text),
  public.fn_hapus_kas_bank(uuid),
  public.fn_tutup_tahun(uuid, text, date, date),
  public.fn_atur_pengguna(uuid, public.peran, boolean),
  public.fn_ubah_profil(text),
  public.fn_lap_kas(date, date, uuid),
  public.fn_saldo_per(date, uuid),
  public.fn_mutasi(uuid, date, date),
  public.fn_saldo_rekening_per(uuid, date),
  public.fn_rekap_nasabah(date, date, uuid, text),
  public.fn_rekap_kelas(date, date),
  public.fn_lap_periode(date, date, text),
  public.fn_lap_petugas(date, date),
  public.fn_dashboard()
to authenticated;

-- fungsi publik (portal nasabah & halaman login)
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

-- ---------- Storage ----------
insert into storage.buckets (id, name, public) values ('sekolah', 'sekolah', true) on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('privat', 'privat', false) on conflict (id) do nothing;

drop policy if exists "mb staf baca berkas" on storage.objects;
create policy "mb staf baca berkas" on storage.objects for select to authenticated
  using (bucket_id in ('sekolah', 'privat') and public.fn_peran() is not null);
drop policy if exists "mb staf unggah berkas" on storage.objects;
create policy "mb staf unggah berkas" on storage.objects for insert to authenticated
  with check (bucket_id in ('sekolah', 'privat') and public.fn_peran() in ('super_admin', 'petugas'));
drop policy if exists "mb staf ubah berkas" on storage.objects;
create policy "mb staf ubah berkas" on storage.objects for update to authenticated
  using (bucket_id in ('sekolah', 'privat') and public.fn_peran() in ('super_admin', 'petugas'));
drop policy if exists "mb staf hapus berkas" on storage.objects;
create policy "mb staf hapus berkas" on storage.objects for delete to authenticated
  using (bucket_id in ('sekolah', 'privat') and public.fn_peran() in ('super_admin', 'petugas'));

-- >>> 20261208000005_identitas_sekolah.sql
-- =====================================================================
-- Mini Bank PAUD Babussalam — 05. Identitas & kop surat resmi
-- Hanya mengisi data yang masih kosong/bawaan (tidak menimpa isian Anda).
-- =====================================================================
update public.sekolah set
  nama     = case when nama is null or nama in ('', 'PAUD Babussalam') then 'PAUD Babussalam' else nama end,
  alamat   = coalesce(nullif(alamat, ''), 'Jl. Raya Senggigi Dusun Mangsit Rt: 02 Kode Pos:83355'),
  telepon  = coalesce(nullif(telepon, ''), '087805777230'),
  email    = coalesce(nullif(email, ''), 'paudbabussalam2@gmail.com'),
  kota     = coalesce(nullif(kota, ''), 'Senggigi'),
  pengaturan = jsonb_build_object(
      'kop_judul', 'PENDIDIKAN ANAK USIA DINI ( PAUD ) PAUD BABUSSALAM',
      'kop_wilayah', 'Desa Senggigi Kecamatan Batulayar Kabupaten Lombok Barat',
      'zona_waktu', 'Asia/Makassar'
    ) || pengaturan
where id = 1;

-- fn_info_sekolah (halaman login & portal) juga mengirim email dan baris kop
create or replace function public.fn_info_sekolah()
returns jsonb
language sql stable security definer
set search_path = public
as $$
  select jsonb_build_object(
    'nama', nama, 'alamat', alamat, 'telepon', telepon, 'email', email, 'kota', kota, 'logo_url', logo_url,
    'pengaturan', jsonb_build_object(
      'zona_waktu', pengaturan -> 'zona_waktu', 'url_portal', pengaturan -> 'url_portal',
      'kop_judul', pengaturan -> 'kop_judul', 'kop_wilayah', pengaturan -> 'kop_wilayah')
  )
  from public.sekolah where id = 1
$$;
revoke execute on function public.fn_info_sekolah() from public;
grant execute on function public.fn_info_sekolah() to anon, authenticated;

-- >>> 20261208000006_fitur_sekolah_kecil.sql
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

-- >>> 20261208000007_backup_otomatis.sql
-- =====================================================================
-- Mini Bank PAUD Babussalam — 07. Backup otomatis ke Google Drive
-- Google Apps Script di akun Gmail sekolah memanggil fn_backup_data
-- dengan KODE BACKUP (bukan password, hanya bisa membaca data backup).
-- =====================================================================

create table if not exists public.backup_kunci (
  id uuid primary key default extensions.gen_random_uuid(),
  kunci_hash text not null unique,
  petunjuk text not null,               -- 4 karakter terakhir, untuk dikenali
  dibuat timestamptz not null default now(),
  dibuat_oleh uuid references public.profiles (id) on delete set null,
  dicabut boolean not null default false,
  dicabut_pada timestamptz,
  dipakai_terakhir timestamptz
);
create unique index if not exists backup_kunci_satu_aktif on public.backup_kunci (dicabut) where not dicabut;

create table if not exists public.backup_log (
  id bigint generated always as identity primary key,
  waktu timestamptz not null default now(),
  status text not null check (status in ('diambil', 'tersimpan', 'gagal', 'ditolak')),
  ukuran_kb int,
  jumlah jsonb,
  nama_file text,
  pesan text
);
create index if not exists backup_log_waktu_idx on public.backup_log (waktu desc);

alter table public.backup_kunci enable row level security;
alter table public.backup_log enable row level security;
revoke all on public.backup_kunci, public.backup_log from anon;
revoke all on public.backup_kunci, public.backup_log from authenticated;
grant select on public.backup_log to authenticated;
-- kolom kunci_hash tidak pernah bisa dibaca lewat API
grant select (id, petunjuk, dibuat, dibuat_oleh, dicabut, dicabut_pada, dipakai_terakhir) on public.backup_kunci to authenticated;

drop policy if exists backup_kunci_baca on public.backup_kunci;
create policy backup_kunci_baca on public.backup_kunci for select to authenticated using (public.fn_peran() = 'super_admin');
drop policy if exists backup_log_baca on public.backup_log;
create policy backup_log_baca on public.backup_log for select to authenticated using (public.fn_peran() in ('super_admin', 'kepsek'));

drop trigger if exists trg_audit on public.backup_kunci;
create trigger trg_audit after insert or update or delete on public.backup_kunci for each row execute function public._audit();

-- ---------- Kelola kode backup (Super Admin) ----------
create or replace function public.fn_buat_kunci_backup()
returns text
language plpgsql volatile security definer
set search_path = public, extensions
as $$
declare v_uid uuid; v_kode text;
begin
  v_uid := public.fn_wajib_peran('super_admin');
  update public.backup_kunci set dicabut = true, dicabut_pada = now() where not dicabut;
  v_kode := 'mbpb-' || encode(gen_random_bytes(24), 'hex');
  insert into public.backup_kunci (kunci_hash, petunjuk, dibuat_oleh)
  values (encode(digest(v_kode, 'sha256'), 'hex'), right(v_kode, 4), v_uid);
  return v_kode;   -- hanya ditampilkan sekali
end $$;

create or replace function public.fn_cabut_kunci_backup()
returns void
language plpgsql volatile security definer
set search_path = public
as $$
begin
  perform public.fn_wajib_peran('super_admin');
  update public.backup_kunci set dicabut = true, dicabut_pada = now() where not dicabut;
end $$;

create or replace function public._cek_kunci_backup(p_kunci text)
returns uuid
language plpgsql volatile security definer
set search_path = public, extensions
as $$
declare v uuid;
begin
  select id into v from public.backup_kunci
   where not dicabut and kunci_hash = encode(digest(coalesce(p_kunci, ''), 'sha256'), 'hex');
  if v is not null then
    update public.backup_kunci set dipakai_terakhir = now() where id = v;
  end if;
  return v;
end $$;

-- ---------- Ambil seluruh data untuk backup ----------
create or replace function public.fn_backup_data(p_kunci text)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_id uuid;
  v jsonb;
  v_hari int;
begin
  v_id := public._cek_kunci_backup(p_kunci);
  if v_id is null then
    perform pg_sleep(0.5);
    insert into public.backup_log (status, pesan) values ('ditolak', 'Kode backup salah atau sudah dicabut');
    return jsonb_build_object('ok', false, 'pesan', 'Kode backup salah atau sudah dicabut. Buat kode baru di menu Backup aplikasi.');
  end if;
  select count(*) into v_hari from public.backup_log where status = 'diambil' and waktu > now() - interval '1 day';
  if v_hari >= 24 then
    return jsonb_build_object('ok', false, 'pesan', 'Batas 24 backup per hari tercapai. Coba lagi besok.');
  end if;

  select jsonb_build_object(
    'ok', true,
    'aplikasi', 'minibank-paud-babussalam',
    'versi', 7,
    'dibuat', now(),
    'zona_waktu', public.fn_zona(),
    'sekolah', (select to_jsonb(s) from public.sekolah s where id = 1),
    'tahun_ajaran', coalesce((select jsonb_agg(to_jsonb(t) order by t.mulai) from public.tahun_ajaran t), '[]'),
    'kelas', coalesce((select jsonb_agg(to_jsonb(k) order by k.urutan, k.nama) from public.kelas k), '[]'),
    'nasabah', coalesce((select jsonb_agg(to_jsonb(n) order by n.nama) from public.v_nasabah n), '[]'),
    'transaksi', coalesce((
      select jsonb_agg(jsonb_build_object(
        'no_bukti', t.no_bukti, 'tanggal', t.tanggal, 'waktu', t.waktu, 'jenis', t.jenis, 'debit', t.debit, 'kredit', t.kredit,
        'saldo_setelah', t.saldo_setelah, 'status', t.status, 'dikoreksi', t.dikoreksi, 'keterangan', t.keterangan,
        'no_rekening', t.no_rekening, 'nasabah', t.nasabah_nama, 'kelas', t.kelas_nama, 'petugas', t.petugas_nama,
        'disetujui_oleh', t.disetujui_oleh_nama, 'id', t.id, 'rekening_id', t.rekening_id, 'ref_id', t.ref_id
      ) order by t.waktu, t.urut)
      from public.v_transaksi t), '[]'),
    'tutup_kas', coalesce((select jsonb_agg(to_jsonb(x) order by x.tanggal) from public.tutup_kas x), '[]'),
    'kas_bank', coalesce((select jsonb_agg(to_jsonb(x) order by x.tanggal) from public.kas_bank x), '[]'),
    'pembagian_buku', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.pembagian_buku x), '[]'),
    'pengguna', coalesce((select jsonb_agg(jsonb_build_object('nama', p.nama, 'email', p.email, 'peran', p.peran, 'aktif', p.aktif) order by p.created_at) from public.profiles p), '[]'),
    'ringkasan', jsonb_build_object(
      'jumlah_nasabah', (select count(*) from public.nasabah),
      'jumlah_transaksi', (select count(*) from public.transaksi),
      'total_saldo', (select coalesce(sum(saldo), 0) from public.rekening)
    )
  ) into v;

  insert into public.backup_log (status, ukuran_kb, jumlah)
  values ('diambil', (octet_length(v::text) / 1024)::int, v -> 'ringkasan');
  return v;
end $$;

-- Apps Script melaporkan hasil penyimpanan ke Google Drive
create or replace function public.fn_backup_lapor(p_kunci text, p_berhasil boolean, p_nama_file text, p_pesan text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
begin
  if public._cek_kunci_backup(p_kunci) is null then
    return jsonb_build_object('ok', false);
  end if;
  insert into public.backup_log (status, nama_file, pesan)
  values (case when p_berhasil then 'tersimpan' else 'gagal' end, left(p_nama_file, 200), left(p_pesan, 500));
  delete from public.backup_log where waktu < now() - interval '1 year';
  return jsonb_build_object('ok', true);
end $$;

-- ---------- Hak eksekusi ----------
revoke execute on all functions in schema public from public, anon;
grant execute on function public.fn_buat_kunci_backup(), public.fn_cabut_kunci_backup() to authenticated;
revoke execute on function public._cek_kunci_backup(text) from authenticated;
grant execute on function public.fn_backup_data(text), public.fn_backup_lapor(text, boolean, text, text) to anon, authenticated;
-- fungsi portal & info tetap publik (dicabut oleh baris revoke di atas)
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

-- >>> 20261208000008_data_contoh.sql
-- =====================================================================
-- Mini Bank PAUD Babussalam — 08. Data contoh (dummy) yang bisa dihapus
-- Penanda: NIS diawali 'DM-', catatan nasabah 'DATA CONTOH',
-- catatan tutup kas / keterangan kas bank diawali 'DATA CONTOH'.
-- =====================================================================

create or replace function public._kelas_contoh(p_ta uuid, p_kode text, p_nama text, p_wali text, p_urut int)
returns uuid
language plpgsql volatile security definer
set search_path = public
as $$
declare v uuid;
begin
  select id into v from public.kelas where tahun_ajaran_id = p_ta and kode = p_kode;
  if v is null then
    insert into public.kelas (tahun_ajaran_id, kode, nama, wali_kelas, urutan)
    values (p_ta, p_kode, p_nama, p_wali, p_urut) returning id into v;
  end if;
  return v;
end $$;

create or replace function public._isi_data_contoh(p_petugas uuid)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_ta uuid;
  v_kb uuid; v_tka uuid; v_tkb uuid;
  v_nama text[] := array[
    'Aisyah Putri Ramadhani', 'Muhammad Al Fatih', 'Zahra Nur Aini', 'Ahmad Rizky Pratama', 'Khadijah Azzahra',
    'Umar Abdullah', 'Fatimah Az Zahra', 'Ali Akbar Maulana', 'Nadia Salsabila', 'Hamzah Alfarizi',
    'Maryam Hanifah', 'Yusuf Ibrahim', 'Alya Rahmawati', 'Bilal Ramadhan', 'Syifa Nurul Huda',
    'Rafa Athallah', 'Hafsah Kamila', 'Zaid Mubarak', 'Naura Ayudia', 'Ibrahim Hakim'];
  v_wali text[] := array[
    'Bpk. Hasan', 'Ibu Siti', 'Bpk. Rahmat', 'Ibu Nurhayati', 'Bpk. Sulaiman',
    'Ibu Aminah', 'Bpk. Darwis', 'Ibu Fitri', 'Bpk. Hendra', 'Ibu Wahyuni',
    'Bpk. Jamal', 'Ibu Rosmini', 'Bpk. Ilham', 'Ibu Suryani', 'Bpk. Basri',
    'Ibu Halimah', 'Bpk. Ridwan', 'Ibu Marlina', 'Bpk. Syamsul', 'Ibu Kartini'];
  i int; d int; j int;
  v_n uuid;
  rek jsonb;
  v_reks uuid[] := '{}';
  v_hari date := public.fn_hari_ini();
  v_tgl date;
  v_rek uuid;
  v_saldo numeric;
  v_nom numeric;
  v_w timestamptz;
  v_mulai date := v_hari - 45;
  v_jumat date;
  v_dari date;
  v_kas numeric;
  v_jml int; v_k numeric; v_d numeric;
  v_contoh jsonb;
begin
  if exists (select 1 from public.nasabah where nis like 'DM-%') then
    raise exception 'Data contoh sudah ada. Hapus dulu bila ingin mengisi ulang.';
  end if;
  if exists (select 1 from public.tutup_kas where not dibuka_kembali and tanggal >= v_mulai) then
    raise exception 'Sudah ada tutup kas dalam 45 hari terakhir; data contoh tidak dapat disisipkan ke periode itu.';
  end if;

  select id into v_ta from public.tahun_ajaran where aktif;
  if v_ta is null then
    insert into public.tahun_ajaran (nama, mulai, selesai, aktif)
    values (extract(year from v_hari)::int || '/' || (extract(year from v_hari)::int + 1), v_hari - 60, v_hari + 300, true)
    returning id into v_ta;
  end if;
  v_kb  := public._kelas_contoh(v_ta, 'KB',  'Kelompok Bermain', 'Ustadzah Rina', 1);
  v_tka := public._kelas_contoh(v_ta, 'TKA', 'TK A', 'Ustadzah Dewi', 2);
  v_tkb := public._kelas_contoh(v_ta, 'TKB', 'TK B', 'Ustadzah Maya', 3);

  for i in 1 .. 20 loop
    insert into public.nasabah (nis, nama, panggilan, jk, tempat_lahir, tgl_lahir, kelas_id, nama_wali, hp_wali, alamat, catatan)
    values (
      'DM-' || lpad(i::text, 3, '0'),
      v_nama[i],
      split_part(v_nama[i], ' ', 1),
      case when i % 2 = 1 then 'P' else 'L' end,
      'Lombok Barat',
      date '2020-01-15' + ((i * 37) % 900),
      case when i <= 6 then v_kb when i <= 13 then v_tka else v_tkb end,
      v_wali[i],
      '0812' || lpad((10000000 + i * 1371)::text, 8, '0'),
      'Dusun Mangsit, Senggigi',
      'DATA CONTOH'
    ) returning id into v_n;
    rek := public._buat_rekening(v_n);
    v_reks := v_reks || (rek ->> 'rekening_id')::uuid;
    if i = 1 then v_contoh := rek; end if;
  end loop;

  -- setoran harian (hari kerja) 45 hari terakhir, sesekali penarikan
  for d in reverse 45 .. 0 loop
    v_tgl := v_hari - d;
    continue when extract(isodow from v_tgl) in (6, 7);
    for j in 1 .. 20 loop
      continue when random() < 0.45;
      v_rek := v_reks[j];
      v_w := (v_tgl::timestamp + time '07:45' + (j * interval '3 minutes')) at time zone public.fn_zona();
      exit when v_w > now();
      v_nom := (array[2000, 5000, 5000, 10000, 10000, 20000])[1 + floor(random() * 6)::int];
      perform public._posting(v_rek, 'setor', 0, v_nom, 'Setoran tunai', p_petugas, null, v_w);
      if random() < 0.05 then
        select saldo into v_saldo from public.rekening where id = v_rek;
        if v_saldo >= 15000 then
          perform public._posting(v_rek, 'tarik', 10000, 0, 'Penarikan tunai', p_petugas, null, v_w + interval '1 minute');
        end if;
      end if;
    end loop;
  end loop;

  -- tiap Jumat yang sudah lewat: uang disetor ke bank lalu kas ditutup (minggu berjalan dibiarkan terbuka)
  v_dari := v_mulai;
  v_jumat := v_mulai + ((5 - extract(isodow from v_mulai)::int + 7) % 7);
  while v_jumat < v_hari - extract(isodow from v_hari)::int + 1 loop
    v_kas := public.fn_kas_sistem(v_jumat);
    if v_kas > 0 then
      insert into public.kas_bank (tanggal, jenis, nominal, keterangan, petugas_id)
      values (v_jumat, 'setor_bank', v_kas, 'DATA CONTOH: setor mingguan ke bank', p_petugas);
    end if;
    select count(*), coalesce(sum(kredit), 0), coalesce(sum(debit), 0) into v_jml, v_k, v_d
      from public.transaksi where status = 'sukses' and tanggal between v_dari and v_jumat;
    insert into public.tutup_kas (tanggal, dari, petugas_id, jumlah_trx, total_kredit, total_debit, kas_sistem, kas_fisik, selisih, catatan, dibuka_kembali)
    values (v_jumat, v_dari, p_petugas, v_jml, v_k, v_d, public.fn_kas_sistem(v_jumat), public.fn_kas_sistem(v_jumat), 0, 'DATA CONTOH', false)
    on conflict (tanggal) do nothing;
    v_dari := v_jumat + 1;
    v_jumat := v_jumat + 7;
  end loop;

  return jsonb_build_object(
    'nasabah', 20,
    'transaksi', (select count(*) from public.transaksi t join public.rekening r on r.id = t.rekening_id join public.nasabah n on n.id = r.nasabah_id where n.nis like 'DM-%'),
    'contoh_portal', v_contoh);
end $$;

create or replace function public.fn_isi_data_contoh()
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare v_uid uuid;
begin
  v_uid := public.fn_wajib_peran('super_admin');
  return public._isi_data_contoh(v_uid);
end $$;

create or replace function public.fn_status_data_contoh()
returns jsonb
language sql stable security definer
set search_path = public
as $$
  select jsonb_build_object(
    'nasabah', (select count(*) from public.nasabah where nis like 'DM-%' and catatan = 'DATA CONTOH'),
    'transaksi', (select count(*) from public.transaksi t join public.rekening r on r.id = t.rekening_id
                   join public.nasabah n on n.id = r.nasabah_id where n.nis like 'DM-%' and n.catatan = 'DATA CONTOH'),
    'nasabah_asli', (select count(*) from public.nasabah where not (nis like 'DM-%' and coalesce(catatan, '') = 'DATA CONTOH')),
    'tutup_kas_lain', (select count(*) from public.tutup_kas where coalesce(catatan, '') <> 'DATA CONTOH'),
    'kas_bank_lain', (select count(*) from public.kas_bank where coalesce(keterangan, '') not like 'DATA CONTOH%')
  )
$$;

-- Hapus data contoh. p_hapus_kas = true: hapus juga SEMUA catatan tutup kas & kas bank
-- (disarankan bila belum ada transaksi asli, karena angkanya ikut terhitung dari data contoh).
create or replace function public.fn_hapus_data_contoh(p_hapus_kas boolean default false)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_nas uuid[];
  v_rek uuid[];
  v_trx uuid[];
  v_jn int; v_jt int; v_jk int; v_jb int;
  k record;
  v_max int;
begin
  v_uid := public.fn_wajib_peran('super_admin');
  select coalesce(array_agg(id), '{}') into v_nas from public.nasabah where nis like 'DM-%' and catatan = 'DATA CONTOH';
  select coalesce(array_agg(id), '{}') into v_rek from public.rekening where nasabah_id = any (v_nas);
  select coalesce(array_agg(id), '{}') into v_trx from public.transaksi where rekening_id = any (v_rek);
  if exists (select 1 from public.transaksi where ref_id = any (v_trx) and not (id = any (v_trx))) then
    raise exception 'Ada transaksi asli yang merujuk transaksi contoh; hapus dibatalkan.';
  end if;

  update public.transaksi set ref_id = null where id = any (v_trx) and ref_id is not null;
  delete from public.transaksi where id = any (v_trx);
  get diagnostics v_jt = row_count;
  delete from public.pembagian_buku where rekening_id = any (v_rek);
  delete from public.portal_sesi where rekening_id = any (v_rek);
  delete from public.rekening where id = any (v_rek);
  delete from public.nasabah where id = any (v_nas);
  get diagnostics v_jn = row_count;

  if p_hapus_kas then
    delete from public.tutup_kas;
    get diagnostics v_jk = row_count;
    delete from public.kas_bank;
    get diagnostics v_jb = row_count;
  else
    delete from public.tutup_kas where catatan = 'DATA CONTOH';
    get diagnostics v_jk = row_count;
    delete from public.kas_bank where keterangan like 'DATA CONTOH%';
    get diagnostics v_jb = row_count;
  end if;

  -- rapikan penomoran agar nomor rekening/bukti asli mulai dari urutan yang benar
  for k in select kunci from public.penomoran loop
    if k.kunci like 'REK-%' then
      select max(nullif(regexp_replace(no_rekening, '^.*-', ''), '')::int) into v_max
        from public.rekening where no_rekening like '%-' || substr(k.kunci, 5) || '-%';
    elsif k.kunci like 'TRX-%' then
      select max(nullif(regexp_replace(no_bukti, '^.*-', ''), '')::int) into v_max
        from public.transaksi where no_bukti like k.kunci || '-%';
    else
      continue;
    end if;
    if v_max is null then delete from public.penomoran where kunci = k.kunci;
    else update public.penomoran set nilai = v_max where kunci = k.kunci;
    end if;
  end loop;

  -- buang jejak audit data contoh, sisakan satu catatan ringkas
  delete from public.audit_log
   where (tabel in ('nasabah', 'rekening', 'transaksi', 'pembagian_buku') and (rec_id = any (v_nas::text[]) or rec_id = any (v_rek::text[]) or rec_id = any (v_trx::text[])))
      or (tabel in ('tutup_kas', 'kas_bank') and (coalesce(data_lama ->> 'catatan', data_baru ->> 'catatan', '') = 'DATA CONTOH'
                                                  or coalesce(data_lama ->> 'keterangan', data_baru ->> 'keterangan', '') like 'DATA CONTOH%' or p_hapus_kas));
  insert into public.audit_log (user_id, user_nama, aksi, tabel, rec_id, data_lama, data_baru)
  values (v_uid, (select nama from public.profiles where id = v_uid), 'DELETE', 'data_contoh', null, null,
          jsonb_build_object('nasabah', v_jn, 'transaksi', v_jt, 'tutup_kas', v_jk, 'kas_bank', v_jb, 'hapus_semua_kas', p_hapus_kas));

  return jsonb_build_object('nasabah', v_jn, 'transaksi', v_jt, 'tutup_kas', v_jk, 'kas_bank', v_jb);
end $$;

revoke execute on function public._kelas_contoh(uuid, text, text, text, int) from public, anon, authenticated;
revoke execute on function public._isi_data_contoh(uuid) from public, anon, authenticated;
revoke execute on function public.fn_isi_data_contoh(), public.fn_status_data_contoh(), public.fn_hapus_data_contoh(boolean) from public, anon;
grant execute on function public.fn_isi_data_contoh(), public.fn_status_data_contoh(), public.fn_hapus_data_contoh(boolean) to authenticated;

-- >>> 20261208000009_surat_akses_portal.sql
-- =====================================================================
-- Mini Bank PAUD Babussalam — 09. Surat akses portal (no. rekening + PIN)
-- PIN disimpan ter-hash, jadi tidak bisa dibaca ulang. Fungsi ini:
--  * PIN awal masih tanggal lahir (DDMMYY) & belum diganti -> dipakai apa adanya
--  * PIN awal acak/tidak diketahui & belum diganti         -> dibuat PIN baru
--  * PIN sudah diganti wali -> tidak disentuh, kecuali p_reset_diganti = true
-- =====================================================================
create or replace function public.fn_surat_akses_portal(p_rekening uuid[], p_reset_diganti boolean default false)
returns table (rekening_id uuid, pin text, status text)
language plpgsql volatile security definer
set search_path = public, extensions
as $$
#variable_conflict use_column
declare
  r record;
  v_pin text;
begin
  perform public.fn_wajib_peran('super_admin', 'petugas');
  if not public.fn_fitur('portal') then
    raise exception 'Fitur portal sedang dinonaktifkan di Pengaturan.';
  end if;
  if coalesce(array_length(p_rekening, 1), 0) > 500 then
    raise exception 'Maksimal 500 siswa sekali cetak.';
  end if;
  for r in
    select k.id, k.pin_hash, k.pin_harus_ganti, n.tgl_lahir
    from public.rekening k join public.nasabah n on n.id = k.nasabah_id
    where k.id = any (p_rekening) and k.status = 'aktif'
  loop
    if not r.pin_harus_ganti and not p_reset_diganti then
      rekening_id := r.id; pin := null; status := 'sudah_diganti';
      return next;
      continue;
    end if;
    v_pin := null;
    if r.pin_harus_ganti and r.tgl_lahir is not null and r.pin_hash is not null
       and crypt(to_char(r.tgl_lahir, 'DDMMYY'), r.pin_hash) = r.pin_hash then
      v_pin := to_char(r.tgl_lahir, 'DDMMYY');
      rekening_id := r.id; pin := v_pin; status := 'awal';
      return next;
      continue;
    end if;
    v_pin := lpad((floor(random() * 1000000))::int::text, 6, '0');
    update public.rekening
       set pin_hash = crypt(v_pin, gen_salt('bf', 8)), pin_harus_ganti = true, gagal_login = 0, terkunci_sampai = null
     where id = r.id;
    delete from public.portal_sesi where portal_sesi.rekening_id = r.id;
    rekening_id := r.id; pin := v_pin; status := 'baru';
    return next;
  end loop;
end $$;

revoke execute on function public.fn_surat_akses_portal(uuid[], boolean) from public, anon;
grant execute on function public.fn_surat_akses_portal(uuid[], boolean) to authenticated;

-- >>> 20261208000010_tema.sql
-- =====================================================================
-- Mini Bank PAUD Babussalam — 10. Tema warna bawaan sekolah
-- fn_info_sekolah (dipakai halaman login & portal) ikut mengirim tema.
-- =====================================================================
update public.sekolah set pengaturan = jsonb_build_object('tema', 'tosca') || pengaturan where id = 1;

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
      'fitur', pengaturan -> 'fitur', 'auto_logout_menit', pengaturan -> 'auto_logout_menit',
      'tema', pengaturan -> 'tema')
  )
  from public.sekolah where id = 1
$$;
revoke execute on function public.fn_info_sekolah() from public;
grant execute on function public.fn_info_sekolah() to anon, authenticated;

-- >>> 20261208000011_performa.sql
-- =====================================================================
-- Mini Bank PAUD Babussalam — 11. Optimasi performa
-- 1) Aturan RLS memanggil fn_peran() SEKALI per query (bukan per baris):
--    dibungkus (select ...) agar Postgres menjadikannya initplan.
-- 2) Kebijakan tulis kelas/tahun ajaran dipisah per aksi (tidak dobel SELECT).
-- 3) Indeks untuk kolom yang sering difilter / foreign key.
-- 4) Fungsi ringkasan agar beranda & buku tabungan tidak mengunduh ribuan baris.
-- =====================================================================

-- ---------- 1 & 2. Kebijakan RLS ----------
drop policy if exists sekolah_baca on public.sekolah;
create policy sekolah_baca on public.sekolah for select to authenticated using ((select public.fn_peran()) is not null);
drop policy if exists sekolah_ubah on public.sekolah;
create policy sekolah_ubah on public.sekolah for update to authenticated
  using ((select public.fn_peran()) = 'super_admin') with check ((select public.fn_peran()) = 'super_admin' and id = 1);

drop policy if exists profiles_baca on public.profiles;
create policy profiles_baca on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.fn_peran()) is not null);

drop policy if exists ta_baca on public.tahun_ajaran;
create policy ta_baca on public.tahun_ajaran for select to authenticated using ((select public.fn_peran()) is not null);
drop policy if exists ta_tulis on public.tahun_ajaran;
drop policy if exists ta_tambah on public.tahun_ajaran;
drop policy if exists ta_ubah on public.tahun_ajaran;
drop policy if exists ta_hapus on public.tahun_ajaran;
create policy ta_tambah on public.tahun_ajaran for insert to authenticated with check ((select public.fn_peran()) = 'super_admin');
create policy ta_ubah on public.tahun_ajaran for update to authenticated using ((select public.fn_peran()) = 'super_admin') with check ((select public.fn_peran()) = 'super_admin');
create policy ta_hapus on public.tahun_ajaran for delete to authenticated using ((select public.fn_peran()) = 'super_admin');

drop policy if exists kelas_baca on public.kelas;
create policy kelas_baca on public.kelas for select to authenticated using ((select public.fn_peran()) is not null);
drop policy if exists kelas_tulis on public.kelas;
drop policy if exists kelas_tambah on public.kelas;
drop policy if exists kelas_ubah on public.kelas;
drop policy if exists kelas_hapus on public.kelas;
create policy kelas_tambah on public.kelas for insert to authenticated with check ((select public.fn_peran()) = 'super_admin');
create policy kelas_ubah on public.kelas for update to authenticated using ((select public.fn_peran()) = 'super_admin') with check ((select public.fn_peran()) = 'super_admin');
create policy kelas_hapus on public.kelas for delete to authenticated using ((select public.fn_peran()) = 'super_admin');

drop policy if exists nasabah_baca on public.nasabah;
create policy nasabah_baca on public.nasabah for select to authenticated using ((select public.fn_peran()) is not null);
drop policy if exists nasabah_ubah on public.nasabah;
create policy nasabah_ubah on public.nasabah for update to authenticated
  using ((select public.fn_peran()) in ('super_admin', 'petugas')) with check ((select public.fn_peran()) in ('super_admin', 'petugas'));

drop policy if exists rekening_baca on public.rekening;
create policy rekening_baca on public.rekening for select to authenticated using ((select public.fn_peran()) is not null);
drop policy if exists transaksi_baca on public.transaksi;
create policy transaksi_baca on public.transaksi for select to authenticated using ((select public.fn_peran()) is not null);
drop policy if exists tutup_kas_baca on public.tutup_kas;
create policy tutup_kas_baca on public.tutup_kas for select to authenticated using ((select public.fn_peran()) is not null);
drop policy if exists kas_bank_baca on public.kas_bank;
create policy kas_bank_baca on public.kas_bank for select to authenticated using ((select public.fn_peran()) is not null);
drop policy if exists pembagian_baca on public.pembagian_buku;
create policy pembagian_baca on public.pembagian_buku for select to authenticated using ((select public.fn_peran()) is not null);
drop policy if exists audit_baca on public.audit_log;
create policy audit_baca on public.audit_log for select to authenticated using ((select public.fn_peran()) in ('super_admin', 'kepsek'));
drop policy if exists backup_kunci_baca on public.backup_kunci;
create policy backup_kunci_baca on public.backup_kunci for select to authenticated using ((select public.fn_peran()) = 'super_admin');
drop policy if exists backup_log_baca on public.backup_log;
create policy backup_log_baca on public.backup_log for select to authenticated using ((select public.fn_peran()) in ('super_admin', 'kepsek'));

-- ---------- 3. Indeks ----------
create index if not exists transaksi_belum_ditulis_idx on public.transaksi (rekening_id) where status = 'sukses' and not dicetak;
create index if not exists transaksi_kelas_tgl_idx on public.transaksi (kelas_id, tanggal);
create index if not exists transaksi_ref_idx on public.transaksi (ref_id) where ref_id is not null;
create index if not exists transaksi_disetujui_idx on public.transaksi (disetujui_oleh) where disetujui_oleh is not null;
create index if not exists portal_sesi_rek_idx on public.portal_sesi (rekening_id);
create index if not exists tutup_kas_petugas_idx on public.tutup_kas (petugas_id);
create index if not exists tutup_kas_dibuka_idx on public.tutup_kas (dibuka_oleh) where dibuka_oleh is not null;
create index if not exists kas_bank_petugas_idx on public.kas_bank (petugas_id);
create index if not exists kas_bank_tgl_idx on public.kas_bank (tanggal);
create index if not exists pembagian_petugas_idx on public.pembagian_buku (petugas_id);
create index if not exists tahun_ajaran_ditutup_oleh_idx on public.tahun_ajaran (ditutup_oleh) where ditutup_oleh is not null;
create index if not exists backup_kunci_dibuat_oleh_idx on public.backup_kunci (dibuat_oleh);

-- ---------- 4. Fungsi ringkasan ----------
-- Kartu "tugas hari ini" di beranda: kelas yang belum setor & jumlah buku belum ditulis
create or replace function public.fn_ringkasan_tugas()
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare v_hari date := public.fn_hari_ini();
begin
  perform public.fn_wajib_peran('super_admin', 'petugas', 'kepsek');
  return jsonb_build_object(
    'kelas_total', (select count(*) from public.kelas k join public.tahun_ajaran ta on ta.id = k.tahun_ajaran_id and ta.aktif),
    'kelas_belum', coalesce((
      select jsonb_agg(k.nama order by k.urutan, k.nama)
      from public.kelas k join public.tahun_ajaran ta on ta.id = k.tahun_ajaran_id and ta.aktif
      where not exists (select 1 from public.transaksi t where t.kelas_id = k.id and t.tanggal = v_hari and t.status = 'sukses' and t.jenis = 'setor')
    ), '[]'::jsonb),
    'buku_belum', (select count(distinct t.rekening_id) from public.transaksi t where t.status = 'sukses' and not t.dicetak)
  );
end $$;

-- Antrian "buku yang perlu ditulis": jumlah baris per siswa, dihitung di server
create or replace function public.fn_antrian_buku(p_kelas uuid default null)
returns table (rekening_id uuid, nama text, kelas_nama text, no_rekening text, jumlah int)
language plpgsql stable security definer
set search_path = public
as $$
begin
  perform public.fn_wajib_peran('super_admin', 'petugas');
  return query
    select r.id, n.nama, k.nama, r.no_rekening, x.jumlah
    from (
      select t.rekening_id as rid, count(*)::int as jumlah
      from public.transaksi t where t.status = 'sukses' and not t.dicetak
      group by t.rekening_id
    ) x
    join public.rekening r on r.id = x.rid
    join public.nasabah n on n.id = r.nasabah_id
    left join public.kelas k on k.id = n.kelas_id
    where p_kelas is null or n.kelas_id = p_kelas
    order by n.nama;
end $$;

revoke execute on function public.fn_ringkasan_tugas(), public.fn_antrian_buku(uuid) from public, anon;
grant execute on function public.fn_ringkasan_tugas(), public.fn_antrian_buku(uuid) to authenticated;

-- >>> 20261208000012_potongan_jasa.sql
-- =====================================================================
-- Mini Bank PAUD Babussalam — 12. Potongan jasa pengelola & pembagian tabungan
-- Aturan (dapat diubah di Pengaturan):
--  * Setiap penarikan dan pembagian akhir tahun dipotong potongan_persen (bawaan 2,5%).
--  * Potongan diambil dari uang yang diterima: saldo berkurang penuh, wali menerima
--    nominal - potongan. Potongan dibulatkan ke ratusan terdekat.
--  * Uang potongan tetap di kas (fisik) sebagai "jasa pengelola" sampai dibayarkan,
--    lalu dicatat di Kas Bank dengan jenis 'bayar_jasa'.
-- =====================================================================

alter table public.transaksi add column if not exists potongan numeric(14, 2) not null default 0;

alter table public.kas_bank drop constraint if exists kas_bank_jenis_check;
alter table public.kas_bank add constraint kas_bank_jenis_check check (jenis in ('setor_bank', 'tarik_bank', 'bayar_jasa'));

create or replace view public.v_transaksi with (security_invoker = true) as
select
  t.id, t.urut, t.no_bukti, t.rekening_id, t.tanggal, t.waktu, t.jenis, t.debit, t.kredit,
  t.saldo_setelah, t.keterangan, t.status, t.petugas_id, p.nama as petugas_nama, t.ref_id,
  t.dikoreksi, t.dicetak, t.diajukan_pada, t.disetujui_oleh, ap.nama as disetujui_oleh_nama,
  t.disetujui_pada, t.catatan_persetujuan,
  n.id as nasabah_id, n.nama as nasabah_nama, n.nis, r.no_rekening,
  t.kelas_id, k.nama as kelas_nama, n.hp_wali,
  t.potongan
from public.transaksi t
join public.rekening r on r.id = t.rekening_id
join public.nasabah n on n.id = r.nasabah_id
left join public.kelas k on k.id = t.kelas_id
left join public.profiles p on p.id = t.petugas_id
left join public.profiles ap on ap.id = t.disetujui_oleh;

update public.sekolah set pengaturan =
  jsonb_build_object('potongan_persen', 2.5, 'potongan_nama', 'Jasa pengelola') || pengaturan
  || jsonb_build_object('fitur', jsonb_build_object('potongan', true, 'pembagian', true) || coalesce(pengaturan -> 'fitur', '{}'::jsonb))
where id = 1;

-- ---------- Perhitungan ----------
create or replace function public.fn_persen_potongan()
returns numeric
language sql stable security definer
set search_path = public
as $$
  select case when public.fn_fitur('potongan', false)
              then greatest(0, least(100, coalesce(nullif(public.fn_pengaturan('potongan_persen'), '')::numeric, 0)))
              else 0 end
$$;

/** Potongan untuk satu penarikan, dibulatkan ke ratusan terdekat, tidak melebihi nominal */
create or replace function public.fn_hitung_potongan(p_nominal numeric)
returns numeric
language sql stable security definer
set search_path = public
as $$
  select least(coalesce(p_nominal, 0), round(coalesce(p_nominal, 0) * public.fn_persen_potongan() / 100 / 100) * 100)
$$;

create or replace function public._ket_potongan(p_ket text, p_nominal numeric, p_potongan numeric)
returns text
language sql stable
set search_path = public
as $$
  select case when coalesce(p_potongan, 0) > 0 then
    p_ket || ' · diterima Rp ' || public._rp(p_nominal - p_potongan) || ' ('
      || lower(coalesce(nullif(public.fn_pengaturan('potongan_nama'), ''), 'jasa pengelola')) || ' '
      || replace(rtrim(rtrim(to_char(public.fn_persen_potongan(), 'FM9990.99'), '0'), '.'), '.', ',') || '% Rp ' || public._rp(p_potongan) || ')'
  else p_ket end
$$;

-- ---------- Kas: uang potongan tetap di kas sampai dibayarkan ----------
create or replace function public.fn_kas_sistem(p_sampai date)
returns numeric
language sql stable
set search_path = public
as $$
  select coalesce((select sum(kredit - debit + potongan) from public.transaksi where status = 'sukses' and tanggal <= p_sampai), 0)
       - coalesce((select sum(case when jenis in ('setor_bank', 'bayar_jasa') then nominal else -nominal end) from public.kas_bank where tanggal <= p_sampai), 0)
$$;

/** Jasa pengelola yang terkumpul dan belum dibayarkan */
create or replace function public.fn_saldo_jasa(p_sampai date default null)
returns numeric
language sql stable security definer
set search_path = public
as $$
  select coalesce((select sum(potongan) from public.transaksi where status = 'sukses' and tanggal <= coalesce(p_sampai, public.fn_hari_ini())), 0)
       - coalesce((select sum(nominal) from public.kas_bank where jenis = 'bayar_jasa' and tanggal <= coalesce(p_sampai, public.fn_hari_ini())), 0)
$$;

create or replace function public.fn_catat_kas_bank(p_tanggal date, p_jenis text, p_nominal numeric, p_keterangan text default null)
returns public.kas_bank
language plpgsql volatile security definer
set search_path = public
as $$
declare v_uid uuid; v public.kas_bank;
begin
  v_uid := public.fn_wajib_peran('super_admin', 'petugas');
  perform public._validasi_nominal(p_nominal);
  if p_jenis not in ('setor_bank', 'tarik_bank', 'bayar_jasa') then raise exception 'Jenis kas tidak dikenal.'; end if;
  perform public.fn_cek_kas_terbuka(p_tanggal);
  if p_tanggal > public.fn_hari_ini() then raise exception 'Tanggal tidak boleh di masa depan.'; end if;
  if p_jenis in ('setor_bank', 'bayar_jasa') and public.fn_kas_sistem(public.fn_hari_ini()) < p_nominal then
    raise exception 'Kas di tangan tidak mencukupi.';
  end if;
  if p_jenis = 'bayar_jasa' and public.fn_saldo_jasa() < p_nominal then
    raise exception 'Jasa pengelola yang terkumpul hanya Rp %.', public._rp(public.fn_saldo_jasa());
  end if;
  insert into public.kas_bank (tanggal, jenis, nominal, keterangan, petugas_id)
  values (p_tanggal, p_jenis, p_nominal, nullif(trim(p_keterangan), ''), v_uid)
  returning * into v;
  return v;
end $$;

-- ---------- Hasil transaksi (kuitansi) ikut membawa potongan ----------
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
    'petugas_nama', p.nama, 'hp_wali', n.hp_wali, 'rekening_id', r.id, 'nasabah_id', n.id,
    'potongan', t.potongan, 'diterima', t.debit - t.potongan
  )
  from public.transaksi t
  join public.rekening r on r.id = t.rekening_id
  join public.nasabah n on n.id = r.nasabah_id
  left join public.kelas k on k.id = t.kelas_id
  left join public.profiles p on p.id = t.petugas_id
  where t.id = p_id
$$;

-- ---------- Penarikan dengan potongan ----------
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
  v_pot numeric;
  v_ket text;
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
  v_pot := public.fn_hitung_potongan(p_nominal);
  v_ket := public._ket_potongan(coalesce(nullif(trim(p_keterangan), ''), 'Penarikan tunai'), p_nominal, v_pot);
  if v_batas > 0 and p_nominal > v_batas then
    select kelas_id into v_kelas from public.nasabah where id = r.nasabah_id;
    insert into public.transaksi (no_bukti, rekening_id, kelas_id, tanggal, jenis, debit, kredit, keterangan, status, petugas_id, potongan)
    values (
      'TRX-' || to_char(v_tgl, 'YYYYMMDD') || '-' || lpad(public.fn_nomor_berikut('TRX-' || to_char(v_tgl, 'YYYYMMDD'))::text, 4, '0'),
      p_rekening_id, v_kelas, v_tgl, 'tarik', p_nominal, 0, v_ket, 'menunggu', v_uid, v_pot
    ) returning * into t;
  else
    t := public._posting(p_rekening_id, 'tarik', p_nominal, 0, v_ket, v_uid);
    if v_pot > 0 then update public.transaksi set potongan = v_pot where id = t.id; end if;
  end if;
  return public._hasil_trx(t.id);
end $$;

-- Koreksi/pembatalan penarikan mengembalikan potongannya juga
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
  if t.potongan <> 0 then update public.transaksi set potongan = -t.potongan where id = b.id; end if;
  update public.transaksi set dikoreksi = true where id = t.id;
  return public._hasil_trx(b.id);
end $$;

-- ---------- Pembagian tabungan akhir tahun (penarikan massal) ----------
create or replace function public.fn_pembagian_tabungan(p_rekening uuid[], p_sisa numeric default 0, p_keterangan text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_uid uuid;
  r record;
  v_nom numeric;
  v_pot numeric;
  t public.transaksi;
  hasil jsonb := '[]'::jsonb;
  v_tot numeric := 0; v_tot_pot numeric := 0;
  v_ket text := coalesce(nullif(trim(p_keterangan), ''), 'Pembagian tabungan akhir tahun');
begin
  v_uid := public.fn_wajib_peran('super_admin');
  if not public.fn_fitur('pembagian') then raise exception 'Fitur pembagian tabungan dinonaktifkan di Pengaturan.'; end if;
  if coalesce(array_length(p_rekening, 1), 0) = 0 then raise exception 'Pilih minimal satu siswa.'; end if;
  if coalesce(p_sisa, 0) < 0 then raise exception 'Sisa saldo tidak boleh negatif.'; end if;
  perform public.fn_cek_kas_terbuka(public.fn_hari_ini());
  if exists (select 1 from public.transaksi where status = 'menunggu' and rekening_id = any (p_rekening)) then
    raise exception 'Ada penarikan menunggu persetujuan pada siswa terpilih. Proses dulu di menu Persetujuan.';
  end if;
  for r in
    select k.id, k.saldo, n.nama, k.no_rekening
    from public.rekening k join public.nasabah n on n.id = k.nasabah_id
    where k.id = any (p_rekening) and k.status = 'aktif'
    order by n.nama
  loop
    v_nom := r.saldo - coalesce(p_sisa, 0);
    continue when v_nom <= 0;
    v_pot := public.fn_hitung_potongan(v_nom);
    t := public._posting(r.id, 'tarik', v_nom, 0, public._ket_potongan(v_ket, v_nom, v_pot), v_uid);
    if v_pot > 0 then update public.transaksi set potongan = v_pot where id = t.id; end if;
    v_tot := v_tot + v_nom;
    v_tot_pot := v_tot_pot + v_pot;
    hasil := hasil || jsonb_build_array(jsonb_build_object(
      'id', t.id, 'rekening_id', r.id, 'nama', r.nama, 'no_rekening', r.no_rekening, 'no_bukti', t.no_bukti,
      'nominal', v_nom, 'potongan', v_pot, 'diterima', v_nom - v_pot, 'saldo_setelah', t.saldo_setelah));
  end loop;
  return jsonb_build_object('jumlah', jsonb_array_length(hasil), 'total', v_tot, 'total_potongan', v_tot_pot, 'total_diterima', v_tot - v_tot_pot, 'items', hasil);
end $$;

revoke execute on function public.fn_persen_potongan(), public.fn_hitung_potongan(numeric), public.fn_saldo_jasa(date), public.fn_pembagian_tabungan(uuid[], numeric, text) from public, anon;
grant execute on function public.fn_persen_potongan(), public.fn_hitung_potongan(numeric), public.fn_saldo_jasa(date), public.fn_pembagian_tabungan(uuid[], numeric, text) to authenticated;
revoke execute on function public._ket_potongan(text, numeric, numeric) from public, anon, authenticated;

-- >>> 20261209000013_tanggal_aktif_kas.sql
-- Tanggal yang memiliki aktivitas kas (transaksi sukses/menunggu atau catatan kas bank).
-- Dipakai pengingat Tutup Kas: periode tanpa aktivitas sama sekali dilewati otomatis
-- (digabung ke periode berikutnya yang ada transaksinya).
create or replace function public.fn_tanggal_aktif_kas(p_dari date, p_sampai date default null)
returns setof date
language sql stable security definer
set search_path = public
as $$
  select tanggal from (
    select tanggal from public.transaksi
     where status in ('sukses', 'menunggu') and tanggal >= p_dari and tanggal <= coalesce(p_sampai, public.fn_hari_ini())
    union
    select tanggal from public.kas_bank
     where tanggal >= p_dari and tanggal <= coalesce(p_sampai, public.fn_hari_ini())
  ) x
  where public.fn_peran() in ('super_admin', 'petugas', 'kepsek')
  order by tanggal
$$;

revoke execute on function public.fn_tanggal_aktif_kas(date, date) from public, anon;
grant execute on function public.fn_tanggal_aktif_kas(date, date) to authenticated;

-- >>> 20261215000014_urutan_nasabah.sql
-- Urutan nasabah: berdasarkan nama (A-Z) atau nomor urut / NIS (angka).
-- Diatur di Pengaturan (pengaturan.urutan_nasabah = 'nama' | 'nis').

update public.sekolah set pengaturan = jsonb_build_object('urutan_nasabah', 'nama') || pengaturan where id = 1;

-- Kunci urut: mode NIS -> NIS angka diurutkan sebagai angka (2 sebelum 10), NIS bukan angka di belakang;
-- mode nama -> nama A-Z. Dipakai dengan collate "C".
create or replace function public.fn_kunci_urut(p_nis text, p_nama text)
returns text
language sql stable
set search_path = public
as $$
  select case
    when coalesce(public.fn_pengaturan('urutan_nasabah'), 'nama') = 'nis' and p_nis ~ '^\s*[0-9]{1,12}\s*$'
      then '0' || lpad(trim(p_nis), 12, '0') || ' ' || lower(coalesce(p_nama, ''))
    else '1' || lower(coalesce(p_nama, ''))
  end
$$;

create or replace view public.v_nasabah with (security_invoker = true) as
select
  n.id, n.nis, n.nama, n.panggilan, n.jk, n.tempat_lahir, n.tgl_lahir, n.kelas_id,
  n.nama_wali, n.hp_wali, n.alamat, n.foto_path, n.status, n.catatan, n.created_at,
  k.kode as kelas_kode, k.nama as kelas_nama, k.tahun_ajaran_id,
  r.id as rekening_id, r.no_rekening, r.qr_token, coalesce(r.saldo, 0) as saldo,
  r.status as status_rekening, r.pin_harus_ganti, r.baris_cetak, r.halaman_cetak, r.dibuka_pada,
  r.target_tabungan,
  public.fn_kunci_urut(n.nis, n.nama) collate "C" as urut
from public.nasabah n
left join public.kelas k on k.id = n.kelas_id
left join public.rekening r on r.nasabah_id = n.id;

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
  order by k.urutan nulls last, k.nama nulls last, public.fn_kunci_urut(n.nis, n.nama) collate "C"
$$;

create or replace function public.fn_antrian_buku(p_kelas uuid default null)
returns table (rekening_id uuid, nama text, kelas_nama text, no_rekening text, jumlah int)
language plpgsql stable security definer
set search_path = public
as $$
begin
  perform public.fn_wajib_peran('super_admin', 'petugas');
  return query
    select r.id, n.nama, k.nama, r.no_rekening, x.jumlah
    from (
      select t.rekening_id as rid, count(*)::int as jumlah
      from public.transaksi t where t.status = 'sukses' and not t.dicetak
      group by t.rekening_id
    ) x
    join public.rekening r on r.id = x.rid
    join public.nasabah n on n.id = r.nasabah_id
    left join public.kelas k on k.id = n.kelas_id
    where p_kelas is null or n.kelas_id = p_kelas
    order by public.fn_kunci_urut(n.nis, n.nama) collate "C";
end $$;

create or replace function public.fn_pembagian_tabungan(p_rekening uuid[], p_sisa numeric default 0, p_keterangan text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_uid uuid;
  r record;
  v_nom numeric;
  v_pot numeric;
  t public.transaksi;
  hasil jsonb := '[]'::jsonb;
  v_tot numeric := 0; v_tot_pot numeric := 0;
  v_ket text := coalesce(nullif(trim(p_keterangan), ''), 'Pembagian tabungan akhir tahun');
begin
  v_uid := public.fn_wajib_peran('super_admin');
  if not public.fn_fitur('pembagian') then raise exception 'Fitur pembagian tabungan dinonaktifkan di Pengaturan.'; end if;
  if coalesce(array_length(p_rekening, 1), 0) = 0 then raise exception 'Pilih minimal satu siswa.'; end if;
  if coalesce(p_sisa, 0) < 0 then raise exception 'Sisa saldo tidak boleh negatif.'; end if;
  perform public.fn_cek_kas_terbuka(public.fn_hari_ini());
  if exists (select 1 from public.transaksi where status = 'menunggu' and rekening_id = any (p_rekening)) then
    raise exception 'Ada penarikan menunggu persetujuan pada siswa terpilih. Proses dulu di menu Persetujuan.';
  end if;
  for r in
    select k.id, k.saldo, n.nama, n.nis, k.no_rekening
    from public.rekening k join public.nasabah n on n.id = k.nasabah_id
    where k.id = any (p_rekening) and k.status = 'aktif'
    order by public.fn_kunci_urut(n.nis, n.nama) collate "C"
  loop
    v_nom := r.saldo - coalesce(p_sisa, 0);
    continue when v_nom <= 0;
    v_pot := public.fn_hitung_potongan(v_nom);
    t := public._posting(r.id, 'tarik', v_nom, 0, public._ket_potongan(v_ket, v_nom, v_pot), v_uid);
    if v_pot > 0 then update public.transaksi set potongan = v_pot where id = t.id; end if;
    v_tot := v_tot + v_nom;
    v_tot_pot := v_tot_pot + v_pot;
    hasil := hasil || jsonb_build_array(jsonb_build_object(
      'id', t.id, 'rekening_id', r.id, 'nama', r.nama, 'no_rekening', r.no_rekening, 'no_bukti', t.no_bukti,
      'nominal', v_nom, 'potongan', v_pot, 'diterima', v_nom - v_pot, 'saldo_setelah', t.saldo_setelah));
  end loop;
  return jsonb_build_object('jumlah', jsonb_array_length(hasil), 'total', v_tot, 'total_potongan', v_tot_pot, 'total_diterima', v_tot - v_tot_pot, 'items', hasil);
end $$;

grant execute on function public.fn_kunci_urut(text, text) to authenticated, anon;

-- >>> 20261215000015_potongan_per_kelas_nasabah.sql
-- Potongan jasa pengelola: aturan per kelas + pengecualian per nasabah.
--   kelas.bebas_potongan      : kelas ini tidak dipotong
--   nasabah.potongan_mode     : 'ikut' (ikut kelas) | 'bebas' (selalu bebas) | 'wajib' (selalu dipotong)

alter table public.kelas add column if not exists bebas_potongan boolean not null default false;
alter table public.nasabah add column if not exists potongan_mode text not null default 'ikut';
alter table public.nasabah drop constraint if exists nasabah_potongan_mode_check;
alter table public.nasabah add constraint nasabah_potongan_mode_check check (potongan_mode in ('ikut', 'bebas', 'wajib'));

create or replace function public.fn_bebas_potongan_rek(p_rekening uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select coalesce((
    select case n.potongan_mode when 'bebas' then true when 'wajib' then false else coalesce(k.bebas_potongan, false) end
    from public.rekening r
    join public.nasabah n on n.id = r.nasabah_id
    left join public.kelas k on k.id = n.kelas_id
    where r.id = p_rekening), false)
$$;

-- Potongan untuk rekening tertentu (0 bila nasabah/kelasnya bebas potongan)
create or replace function public.fn_hitung_potongan(p_nominal numeric, p_rekening uuid)
returns numeric
language sql stable security definer
set search_path = public
as $$
  select case when public.fn_bebas_potongan_rek(p_rekening) then 0 else public.fn_hitung_potongan(p_nominal) end
$$;

create or replace view public.v_nasabah with (security_invoker = true) as
select
  n.id, n.nis, n.nama, n.panggilan, n.jk, n.tempat_lahir, n.tgl_lahir, n.kelas_id,
  n.nama_wali, n.hp_wali, n.alamat, n.foto_path, n.status, n.catatan, n.created_at,
  k.kode as kelas_kode, k.nama as kelas_nama, k.tahun_ajaran_id,
  r.id as rekening_id, r.no_rekening, r.qr_token, coalesce(r.saldo, 0) as saldo,
  r.status as status_rekening, r.pin_harus_ganti, r.baris_cetak, r.halaman_cetak, r.dibuka_pada,
  r.target_tabungan,
  public.fn_kunci_urut(n.nis, n.nama) collate "C" as urut,
  n.potongan_mode,
  case n.potongan_mode when 'bebas' then true when 'wajib' then false else coalesce(k.bebas_potongan, false) end as bebas_potongan
from public.nasabah n
left join public.kelas k on k.id = n.kelas_id
left join public.rekening r on r.nasabah_id = n.id;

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
  v_pot numeric;
  v_ket text;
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
  v_pot := public.fn_hitung_potongan(p_nominal, p_rekening_id);
  v_ket := public._ket_potongan(coalesce(nullif(trim(p_keterangan), ''), 'Penarikan tunai'), p_nominal, v_pot);
  if v_batas > 0 and p_nominal > v_batas then
    select kelas_id into v_kelas from public.nasabah where id = r.nasabah_id;
    insert into public.transaksi (no_bukti, rekening_id, kelas_id, tanggal, jenis, debit, kredit, keterangan, status, petugas_id, potongan)
    values (
      'TRX-' || to_char(v_tgl, 'YYYYMMDD') || '-' || lpad(public.fn_nomor_berikut('TRX-' || to_char(v_tgl, 'YYYYMMDD'))::text, 4, '0'),
      p_rekening_id, v_kelas, v_tgl, 'tarik', p_nominal, 0, v_ket, 'menunggu', v_uid, v_pot
    ) returning * into t;
  else
    t := public._posting(p_rekening_id, 'tarik', p_nominal, 0, v_ket, v_uid);
    if v_pot > 0 then update public.transaksi set potongan = v_pot where id = t.id; end if;
  end if;
  return public._hasil_trx(t.id);
end $$;

create or replace function public.fn_pembagian_tabungan(p_rekening uuid[], p_sisa numeric default 0, p_keterangan text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_uid uuid;
  r record;
  v_nom numeric;
  v_pot numeric;
  t public.transaksi;
  hasil jsonb := '[]'::jsonb;
  v_tot numeric := 0; v_tot_pot numeric := 0;
  v_ket text := coalesce(nullif(trim(p_keterangan), ''), 'Pembagian tabungan akhir tahun');
begin
  v_uid := public.fn_wajib_peran('super_admin');
  if not public.fn_fitur('pembagian') then raise exception 'Fitur pembagian tabungan dinonaktifkan di Pengaturan.'; end if;
  if coalesce(array_length(p_rekening, 1), 0) = 0 then raise exception 'Pilih minimal satu siswa.'; end if;
  if coalesce(p_sisa, 0) < 0 then raise exception 'Sisa saldo tidak boleh negatif.'; end if;
  perform public.fn_cek_kas_terbuka(public.fn_hari_ini());
  if exists (select 1 from public.transaksi where status = 'menunggu' and rekening_id = any (p_rekening)) then
    raise exception 'Ada penarikan menunggu persetujuan pada siswa terpilih. Proses dulu di menu Persetujuan.';
  end if;
  for r in
    select k.id, k.saldo, n.nama, n.nis, k.no_rekening
    from public.rekening k join public.nasabah n on n.id = k.nasabah_id
    where k.id = any (p_rekening) and k.status = 'aktif'
    order by public.fn_kunci_urut(n.nis, n.nama) collate "C"
  loop
    v_nom := r.saldo - coalesce(p_sisa, 0);
    continue when v_nom <= 0;
    v_pot := public.fn_hitung_potongan(v_nom, r.id);
    t := public._posting(r.id, 'tarik', v_nom, 0, public._ket_potongan(v_ket, v_nom, v_pot), v_uid);
    if v_pot > 0 then update public.transaksi set potongan = v_pot where id = t.id; end if;
    v_tot := v_tot + v_nom;
    v_tot_pot := v_tot_pot + v_pot;
    hasil := hasil || jsonb_build_array(jsonb_build_object(
      'id', t.id, 'rekening_id', r.id, 'nama', r.nama, 'no_rekening', r.no_rekening, 'no_bukti', t.no_bukti,
      'nominal', v_nom, 'potongan', v_pot, 'diterima', v_nom - v_pot, 'saldo_setelah', t.saldo_setelah));
  end loop;
  return jsonb_build_object('jumlah', jsonb_array_length(hasil), 'total', v_tot, 'total_potongan', v_tot_pot, 'total_diterima', v_tot - v_tot_pot, 'items', hasil);
end $$;

revoke execute on function public.fn_bebas_potongan_rek(uuid), public.fn_hitung_potongan(numeric, uuid) from public, anon;
grant execute on function public.fn_bebas_potongan_rek(uuid), public.fn_hitung_potongan(numeric, uuid) to authenticated;
