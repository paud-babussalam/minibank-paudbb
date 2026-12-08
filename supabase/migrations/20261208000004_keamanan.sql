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
