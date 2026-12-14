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
