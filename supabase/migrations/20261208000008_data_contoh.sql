-- =====================================================================
-- Mini Bank PAUD Babussalam — 08. Data contoh (dummy) yang bisa dihapus
-- Penanda: NIS diawali 'DM-', catatan nasabah 'DATA CONTOH',
-- catatan tutup kas / keterangan kas bank diawali 'DATA CONTOH'.
-- =====================================================================

create or replace function public._kelas_contoh(p_ta uuid, p_kode text, p_nama text, p_wali text, p_urut int)
returns uuid
language plpgsql volatile security definer
set search_path = public
as $$
declare v uuid;
begin
  select id into v from public.kelas where tahun_ajaran_id = p_ta and kode = p_kode;
  if v is null then
    insert into public.kelas (tahun_ajaran_id, kode, nama, wali_kelas, urutan)
    values (p_ta, p_kode, p_nama, p_wali, p_urut) returning id into v;
  end if;
  return v;
end $$;

create or replace function public._isi_data_contoh(p_petugas uuid)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_ta uuid;
  v_kb uuid; v_tka uuid; v_tkb uuid;
  v_nama text[] := array[
    'Aisyah Putri Ramadhani', 'Muhammad Al Fatih', 'Zahra Nur Aini', 'Ahmad Rizky Pratama', 'Khadijah Azzahra',
    'Umar Abdullah', 'Fatimah Az Zahra', 'Ali Akbar Maulana', 'Nadia Salsabila', 'Hamzah Alfarizi',
    'Maryam Hanifah', 'Yusuf Ibrahim', 'Alya Rahmawati', 'Bilal Ramadhan', 'Syifa Nurul Huda',
    'Rafa Athallah', 'Hafsah Kamila', 'Zaid Mubarak', 'Naura Ayudia', 'Ibrahim Hakim'];
  v_wali text[] := array[
    'Bpk. Hasan', 'Ibu Siti', 'Bpk. Rahmat', 'Ibu Nurhayati', 'Bpk. Sulaiman',
    'Ibu Aminah', 'Bpk. Darwis', 'Ibu Fitri', 'Bpk. Hendra', 'Ibu Wahyuni',
    'Bpk. Jamal', 'Ibu Rosmini', 'Bpk. Ilham', 'Ibu Suryani', 'Bpk. Basri',
    'Ibu Halimah', 'Bpk. Ridwan', 'Ibu Marlina', 'Bpk. Syamsul', 'Ibu Kartini'];
  i int; d int; j int;
  v_n uuid;
  rek jsonb;
  v_reks uuid[] := '{}';
  v_hari date := public.fn_hari_ini();
  v_tgl date;
  v_rek uuid;
  v_saldo numeric;
  v_nom numeric;
  v_w timestamptz;
  v_mulai date := v_hari - 45;
  v_jumat date;
  v_dari date;
  v_kas numeric;
  v_jml int; v_k numeric; v_d numeric;
  v_contoh jsonb;
begin
  if exists (select 1 from public.nasabah where nis like 'DM-%') then
    raise exception 'Data contoh sudah ada. Hapus dulu bila ingin mengisi ulang.';
  end if;
  if exists (select 1 from public.tutup_kas where not dibuka_kembali and tanggal >= v_mulai) then
    raise exception 'Sudah ada tutup kas dalam 45 hari terakhir; data contoh tidak dapat disisipkan ke periode itu.';
  end if;

  select id into v_ta from public.tahun_ajaran where aktif;
  if v_ta is null then
    insert into public.tahun_ajaran (nama, mulai, selesai, aktif)
    values (extract(year from v_hari)::int || '/' || (extract(year from v_hari)::int + 1), v_hari - 60, v_hari + 300, true)
    returning id into v_ta;
  end if;
  v_kb  := public._kelas_contoh(v_ta, 'KB',  'Kelompok Bermain', 'Ustadzah Rina', 1);
  v_tka := public._kelas_contoh(v_ta, 'TKA', 'TK A', 'Ustadzah Dewi', 2);
  v_tkb := public._kelas_contoh(v_ta, 'TKB', 'TK B', 'Ustadzah Maya', 3);

  for i in 1 .. 20 loop
    insert into public.nasabah (nis, nama, panggilan, jk, tempat_lahir, tgl_lahir, kelas_id, nama_wali, hp_wali, alamat, catatan)
    values (
      'DM-' || lpad(i::text, 3, '0'),
      v_nama[i],
      split_part(v_nama[i], ' ', 1),
      case when i % 2 = 1 then 'P' else 'L' end,
      'Lombok Barat',
      date '2020-01-15' + ((i * 37) % 900),
      case when i <= 6 then v_kb when i <= 13 then v_tka else v_tkb end,
      v_wali[i],
      '0812' || lpad((10000000 + i * 1371)::text, 8, '0'),
      'Dusun Mangsit, Senggigi',
      'DATA CONTOH'
    ) returning id into v_n;
    rek := public._buat_rekening(v_n);
    v_reks := v_reks || (rek ->> 'rekening_id')::uuid;
    if i = 1 then v_contoh := rek; end if;
  end loop;

  -- setoran harian (hari kerja) 45 hari terakhir, sesekali penarikan
  for d in reverse 45 .. 0 loop
    v_tgl := v_hari - d;
    continue when extract(isodow from v_tgl) in (6, 7);
    for j in 1 .. 20 loop
      continue when random() < 0.45;
      v_rek := v_reks[j];
      v_w := (v_tgl::timestamp + time '07:45' + (j * interval '3 minutes')) at time zone public.fn_zona();
      exit when v_w > now();
      v_nom := (array[2000, 5000, 5000, 10000, 10000, 20000])[1 + floor(random() * 6)::int];
      perform public._posting(v_rek, 'setor', 0, v_nom, 'Setoran tunai', p_petugas, null, v_w);
      if random() < 0.05 then
        select saldo into v_saldo from public.rekening where id = v_rek;
        if v_saldo >= 15000 then
          perform public._posting(v_rek, 'tarik', 10000, 0, 'Penarikan tunai', p_petugas, null, v_w + interval '1 minute');
        end if;
      end if;
    end loop;
  end loop;

  -- tiap Jumat yang sudah lewat: uang disetor ke bank lalu kas ditutup (minggu berjalan dibiarkan terbuka)
  v_dari := v_mulai;
  v_jumat := v_mulai + ((5 - extract(isodow from v_mulai)::int + 7) % 7);
  while v_jumat < v_hari - extract(isodow from v_hari)::int + 1 loop
    v_kas := public.fn_kas_sistem(v_jumat);
    if v_kas > 0 then
      insert into public.kas_bank (tanggal, jenis, nominal, keterangan, petugas_id)
      values (v_jumat, 'setor_bank', v_kas, 'DATA CONTOH: setor mingguan ke bank', p_petugas);
    end if;
    select count(*), coalesce(sum(kredit), 0), coalesce(sum(debit), 0) into v_jml, v_k, v_d
      from public.transaksi where status = 'sukses' and tanggal between v_dari and v_jumat;
    insert into public.tutup_kas (tanggal, dari, petugas_id, jumlah_trx, total_kredit, total_debit, kas_sistem, kas_fisik, selisih, catatan, dibuka_kembali)
    values (v_jumat, v_dari, p_petugas, v_jml, v_k, v_d, public.fn_kas_sistem(v_jumat), public.fn_kas_sistem(v_jumat), 0, 'DATA CONTOH', false)
    on conflict (tanggal) do nothing;
    v_dari := v_jumat + 1;
    v_jumat := v_jumat + 7;
  end loop;

  return jsonb_build_object(
    'nasabah', 20,
    'transaksi', (select count(*) from public.transaksi t join public.rekening r on r.id = t.rekening_id join public.nasabah n on n.id = r.nasabah_id where n.nis like 'DM-%'),
    'contoh_portal', v_contoh);
end $$;

create or replace function public.fn_isi_data_contoh()
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare v_uid uuid;
begin
  v_uid := public.fn_wajib_peran('super_admin');
  return public._isi_data_contoh(v_uid);
end $$;

create or replace function public.fn_status_data_contoh()
returns jsonb
language sql stable security definer
set search_path = public
as $$
  select jsonb_build_object(
    'nasabah', (select count(*) from public.nasabah where nis like 'DM-%' and catatan = 'DATA CONTOH'),
    'transaksi', (select count(*) from public.transaksi t join public.rekening r on r.id = t.rekening_id
                   join public.nasabah n on n.id = r.nasabah_id where n.nis like 'DM-%' and n.catatan = 'DATA CONTOH'),
    'nasabah_asli', (select count(*) from public.nasabah where not (nis like 'DM-%' and coalesce(catatan, '') = 'DATA CONTOH')),
    'tutup_kas_lain', (select count(*) from public.tutup_kas where coalesce(catatan, '') <> 'DATA CONTOH'),
    'kas_bank_lain', (select count(*) from public.kas_bank where coalesce(keterangan, '') not like 'DATA CONTOH%')
  )
$$;

-- Hapus data contoh. p_hapus_kas = true: hapus juga SEMUA catatan tutup kas & kas bank
-- (disarankan bila belum ada transaksi asli, karena angkanya ikut terhitung dari data contoh).
create or replace function public.fn_hapus_data_contoh(p_hapus_kas boolean default false)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_nas uuid[];
  v_rek uuid[];
  v_trx uuid[];
  v_jn int; v_jt int; v_jk int; v_jb int;
  k record;
  v_max int;
begin
  v_uid := public.fn_wajib_peran('super_admin');
  select coalesce(array_agg(id), '{}') into v_nas from public.nasabah where nis like 'DM-%' and catatan = 'DATA CONTOH';
  select coalesce(array_agg(id), '{}') into v_rek from public.rekening where nasabah_id = any (v_nas);
  select coalesce(array_agg(id), '{}') into v_trx from public.transaksi where rekening_id = any (v_rek);
  if exists (select 1 from public.transaksi where ref_id = any (v_trx) and not (id = any (v_trx))) then
    raise exception 'Ada transaksi asli yang merujuk transaksi contoh; hapus dibatalkan.';
  end if;

  update public.transaksi set ref_id = null where id = any (v_trx) and ref_id is not null;
  delete from public.transaksi where id = any (v_trx);
  get diagnostics v_jt = row_count;
  delete from public.pembagian_buku where rekening_id = any (v_rek);
  delete from public.portal_sesi where rekening_id = any (v_rek);
  delete from public.rekening where id = any (v_rek);
  delete from public.nasabah where id = any (v_nas);
  get diagnostics v_jn = row_count;

  if p_hapus_kas then
    delete from public.tutup_kas;
    get diagnostics v_jk = row_count;
    delete from public.kas_bank;
    get diagnostics v_jb = row_count;
  else
    delete from public.tutup_kas where catatan = 'DATA CONTOH';
    get diagnostics v_jk = row_count;
    delete from public.kas_bank where keterangan like 'DATA CONTOH%';
    get diagnostics v_jb = row_count;
  end if;

  -- rapikan penomoran agar nomor rekening/bukti asli mulai dari urutan yang benar
  for k in select kunci from public.penomoran loop
    if k.kunci like 'REK-%' then
      select max(nullif(regexp_replace(no_rekening, '^.*-', ''), '')::int) into v_max
        from public.rekening where no_rekening like '%-' || substr(k.kunci, 5) || '-%';
    elsif k.kunci like 'TRX-%' then
      select max(nullif(regexp_replace(no_bukti, '^.*-', ''), '')::int) into v_max
        from public.transaksi where no_bukti like k.kunci || '-%';
    else
      continue;
    end if;
    if v_max is null then delete from public.penomoran where kunci = k.kunci;
    else update public.penomoran set nilai = v_max where kunci = k.kunci;
    end if;
  end loop;

  -- buang jejak audit data contoh, sisakan satu catatan ringkas
  delete from public.audit_log
   where (tabel in ('nasabah', 'rekening', 'transaksi', 'pembagian_buku') and (rec_id = any (v_nas::text[]) or rec_id = any (v_rek::text[]) or rec_id = any (v_trx::text[])))
      or (tabel in ('tutup_kas', 'kas_bank') and (coalesce(data_lama ->> 'catatan', data_baru ->> 'catatan', '') = 'DATA CONTOH'
                                                  or coalesce(data_lama ->> 'keterangan', data_baru ->> 'keterangan', '') like 'DATA CONTOH%' or p_hapus_kas));
  insert into public.audit_log (user_id, user_nama, aksi, tabel, rec_id, data_lama, data_baru)
  values (v_uid, (select nama from public.profiles where id = v_uid), 'DELETE', 'data_contoh', null, null,
          jsonb_build_object('nasabah', v_jn, 'transaksi', v_jt, 'tutup_kas', v_jk, 'kas_bank', v_jb, 'hapus_semua_kas', p_hapus_kas));

  return jsonb_build_object('nasabah', v_jn, 'transaksi', v_jt, 'tutup_kas', v_jk, 'kas_bank', v_jb);
end $$;

revoke execute on function public._kelas_contoh(uuid, text, text, text, int) from public, anon, authenticated;
revoke execute on function public._isi_data_contoh(uuid) from public, anon, authenticated;
revoke execute on function public.fn_isi_data_contoh(), public.fn_status_data_contoh(), public.fn_hapus_data_contoh(boolean) from public, anon;
grant execute on function public.fn_isi_data_contoh(), public.fn_status_data_contoh(), public.fn_hapus_data_contoh(boolean) to authenticated;
