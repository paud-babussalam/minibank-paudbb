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
