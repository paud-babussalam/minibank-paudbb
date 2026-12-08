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
