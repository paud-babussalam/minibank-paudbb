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
