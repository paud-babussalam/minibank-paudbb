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
