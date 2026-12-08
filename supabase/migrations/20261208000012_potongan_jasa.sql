-- =====================================================================
-- Mini Bank PAUD Babussalam — 12. Potongan jasa pengelola & pembagian tabungan
-- Aturan (dapat diubah di Pengaturan):
--  * Setiap penarikan dan pembagian akhir tahun dipotong potongan_persen (bawaan 2,5%).
--  * Potongan diambil dari uang yang diterima: saldo berkurang penuh, wali menerima
--    nominal - potongan. Potongan dibulatkan ke ratusan terdekat.
--  * Uang potongan tetap di kas (fisik) sebagai "jasa pengelola" sampai dibayarkan,
--    lalu dicatat di Kas Bank dengan jenis 'bayar_jasa'.
-- =====================================================================

alter table public.transaksi add column if not exists potongan numeric(14, 2) not null default 0;

alter table public.kas_bank drop constraint if exists kas_bank_jenis_check;
alter table public.kas_bank add constraint kas_bank_jenis_check check (jenis in ('setor_bank', 'tarik_bank', 'bayar_jasa'));

create or replace view public.v_transaksi with (security_invoker = true) as
select
  t.id, t.urut, t.no_bukti, t.rekening_id, t.tanggal, t.waktu, t.jenis, t.debit, t.kredit,
  t.saldo_setelah, t.keterangan, t.status, t.petugas_id, p.nama as petugas_nama, t.ref_id,
  t.dikoreksi, t.dicetak, t.diajukan_pada, t.disetujui_oleh, ap.nama as disetujui_oleh_nama,
  t.disetujui_pada, t.catatan_persetujuan,
  n.id as nasabah_id, n.nama as nasabah_nama, n.nis, r.no_rekening,
  t.kelas_id, k.nama as kelas_nama, n.hp_wali,
  t.potongan
from public.transaksi t
join public.rekening r on r.id = t.rekening_id
join public.nasabah n on n.id = r.nasabah_id
left join public.kelas k on k.id = t.kelas_id
left join public.profiles p on p.id = t.petugas_id
left join public.profiles ap on ap.id = t.disetujui_oleh;

update public.sekolah set pengaturan =
  jsonb_build_object('potongan_persen', 2.5, 'potongan_nama', 'Jasa pengelola') || pengaturan
  || jsonb_build_object('fitur', jsonb_build_object('potongan', true, 'pembagian', true) || coalesce(pengaturan -> 'fitur', '{}'::jsonb))
where id = 1;

-- ---------- Perhitungan ----------
create or replace function public.fn_persen_potongan()
returns numeric
language sql stable security definer
set search_path = public
as $$
  select case when public.fn_fitur('potongan', false)
              then greatest(0, least(100, coalesce(nullif(public.fn_pengaturan('potongan_persen'), '')::numeric, 0)))
              else 0 end
$$;

/** Potongan untuk satu penarikan, dibulatkan ke ratusan terdekat, tidak melebihi nominal */
create or replace function public.fn_hitung_potongan(p_nominal numeric)
returns numeric
language sql stable security definer
set search_path = public
as $$
  select least(coalesce(p_nominal, 0), round(coalesce(p_nominal, 0) * public.fn_persen_potongan() / 100 / 100) * 100)
$$;

create or replace function public._ket_potongan(p_ket text, p_nominal numeric, p_potongan numeric)
returns text
language sql stable
set search_path = public
as $$
  select case when coalesce(p_potongan, 0) > 0 then
    p_ket || ' · diterima Rp ' || public._rp(p_nominal - p_potongan) || ' ('
      || lower(coalesce(nullif(public.fn_pengaturan('potongan_nama'), ''), 'jasa pengelola')) || ' '
      || replace(rtrim(rtrim(to_char(public.fn_persen_potongan(), 'FM9990.99'), '0'), '.'), '.', ',') || '% Rp ' || public._rp(p_potongan) || ')'
  else p_ket end
$$;

-- ---------- Kas: uang potongan tetap di kas sampai dibayarkan ----------
create or replace function public.fn_kas_sistem(p_sampai date)
returns numeric
language sql stable
set search_path = public
as $$
  select coalesce((select sum(kredit - debit + potongan) from public.transaksi where status = 'sukses' and tanggal <= p_sampai), 0)
       - coalesce((select sum(case when jenis in ('setor_bank', 'bayar_jasa') then nominal else -nominal end) from public.kas_bank where tanggal <= p_sampai), 0)
$$;

/** Jasa pengelola yang terkumpul dan belum dibayarkan */
create or replace function public.fn_saldo_jasa(p_sampai date default null)
returns numeric
language sql stable security definer
set search_path = public
as $$
  select coalesce((select sum(potongan) from public.transaksi where status = 'sukses' and tanggal <= coalesce(p_sampai, public.fn_hari_ini())), 0)
       - coalesce((select sum(nominal) from public.kas_bank where jenis = 'bayar_jasa' and tanggal <= coalesce(p_sampai, public.fn_hari_ini())), 0)
$$;

create or replace function public.fn_catat_kas_bank(p_tanggal date, p_jenis text, p_nominal numeric, p_keterangan text default null)
returns public.kas_bank
language plpgsql volatile security definer
set search_path = public
as $$
declare v_uid uuid; v public.kas_bank;
begin
  v_uid := public.fn_wajib_peran('super_admin', 'petugas');
  perform public._validasi_nominal(p_nominal);
  if p_jenis not in ('setor_bank', 'tarik_bank', 'bayar_jasa') then raise exception 'Jenis kas tidak dikenal.'; end if;
  perform public.fn_cek_kas_terbuka(p_tanggal);
  if p_tanggal > public.fn_hari_ini() then raise exception 'Tanggal tidak boleh di masa depan.'; end if;
  if p_jenis in ('setor_bank', 'bayar_jasa') and public.fn_kas_sistem(public.fn_hari_ini()) < p_nominal then
    raise exception 'Kas di tangan tidak mencukupi.';
  end if;
  if p_jenis = 'bayar_jasa' and public.fn_saldo_jasa() < p_nominal then
    raise exception 'Jasa pengelola yang terkumpul hanya Rp %.', public._rp(public.fn_saldo_jasa());
  end if;
  insert into public.kas_bank (tanggal, jenis, nominal, keterangan, petugas_id)
  values (p_tanggal, p_jenis, p_nominal, nullif(trim(p_keterangan), ''), v_uid)
  returning * into v;
  return v;
end $$;

-- ---------- Hasil transaksi (kuitansi) ikut membawa potongan ----------
create or replace function public._hasil_trx(p_id uuid)
returns jsonb
language sql stable security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', t.id, 'no_bukti', t.no_bukti, 'jenis', t.jenis, 'status', t.status,
    'debit', t.debit, 'kredit', t.kredit, 'saldo_setelah', t.saldo_setelah, 'saldo', r.saldo,
    'waktu', t.waktu, 'tanggal', t.tanggal, 'keterangan', t.keterangan,
    'nasabah_nama', n.nama, 'no_rekening', r.no_rekening, 'kelas_nama', k.nama,
    'petugas_nama', p.nama, 'hp_wali', n.hp_wali, 'rekening_id', r.id, 'nasabah_id', n.id,
    'potongan', t.potongan, 'diterima', t.debit - t.potongan
  )
  from public.transaksi t
  join public.rekening r on r.id = t.rekening_id
  join public.nasabah n on n.id = r.nasabah_id
  left join public.kelas k on k.id = t.kelas_id
  left join public.profiles p on p.id = t.petugas_id
  where t.id = p_id
$$;

-- ---------- Penarikan dengan potongan ----------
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
  v_pot := public.fn_hitung_potongan(p_nominal);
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

-- Koreksi/pembatalan penarikan mengembalikan potongannya juga
create or replace function public._jurnal_balik(p_id uuid, p_alasan text, p_uid uuid, p_label text, p_tanggal_asal boolean)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare t public.transaksi; b public.transaksi; v_tgl date;
begin
  if p_alasan is null or length(trim(p_alasan)) < 3 then raise exception 'Alasan wajib diisi.'; end if;
  select * into t from public.transaksi where id = p_id for update;
  if not found then raise exception 'Transaksi tidak ditemukan.'; end if;
  if t.status <> 'sukses' then raise exception 'Hanya transaksi sukses yang dapat dibalik.'; end if;
  if t.jenis = 'koreksi' then raise exception 'Transaksi koreksi tidak dapat dikoreksi lagi.'; end if;
  if t.dikoreksi then raise exception 'Transaksi % sudah pernah dikoreksi/dibatalkan.', t.no_bukti; end if;
  v_tgl := case when p_tanggal_asal then t.tanggal else public.fn_hari_ini() end;
  perform public.fn_cek_kas_terbuka(v_tgl);
  if exists (select 1 from public.tahun_ajaran where ditutup and ditutup_per is not null and t.tanggal <= ditutup_per) then
    raise exception 'Transaksi berada pada periode yang sudah ditutup buku.';
  end if;
  b := public._posting(t.rekening_id, 'koreksi', t.kredit, t.debit, p_label || ' ' || t.no_bukti || ': ' || trim(p_alasan), p_uid, t.id, null, v_tgl);
  if t.potongan <> 0 then update public.transaksi set potongan = -t.potongan where id = b.id; end if;
  update public.transaksi set dikoreksi = true where id = t.id;
  return public._hasil_trx(b.id);
end $$;

-- ---------- Pembagian tabungan akhir tahun (penarikan massal) ----------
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
    select k.id, k.saldo, n.nama, k.no_rekening
    from public.rekening k join public.nasabah n on n.id = k.nasabah_id
    where k.id = any (p_rekening) and k.status = 'aktif'
    order by n.nama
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

revoke execute on function public.fn_persen_potongan(), public.fn_hitung_potongan(numeric), public.fn_saldo_jasa(date), public.fn_pembagian_tabungan(uuid[], numeric, text) from public, anon;
grant execute on function public.fn_persen_potongan(), public.fn_hitung_potongan(numeric), public.fn_saldo_jasa(date), public.fn_pembagian_tabungan(uuid[], numeric, text) to authenticated;
revoke execute on function public._ket_potongan(text, numeric, numeric) from public, anon, authenticated;
