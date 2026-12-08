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
