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
