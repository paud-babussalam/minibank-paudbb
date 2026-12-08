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
