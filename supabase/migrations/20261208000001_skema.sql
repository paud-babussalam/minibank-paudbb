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
