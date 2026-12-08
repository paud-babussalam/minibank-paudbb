-- =====================================================================
-- Data contoh (opsional) — 1 sekolah, 3 kelas, 20 siswa, transaksi 60 hari
-- PIN portal tiap siswa = tanggal lahir format DDMMYY (contoh 150321).
-- JANGAN dijalankan di database produksi yang sudah berisi data asli.
-- =====================================================================
do $$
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
  i int;
  v_kelas uuid;
  v_n uuid;
  rek jsonb;
  v_reks uuid[] := '{}';
  v_hari date := public.fn_hari_ini();
  d int;
  j int;
  v_rek uuid;
  v_saldo numeric;
  v_nom numeric;
  v_w timestamptz;
begin
  if exists (select 1 from public.nasabah) then
    raise notice 'Seed dilewati: data nasabah sudah ada.';
    return;
  end if;
  perform setseed(0.42);

  update public.sekolah set
    nama = 'PAUD Babussalam'
  where id = 1;

  insert into public.tahun_ajaran (nama, mulai, selesai, aktif)
  values ('2026/2027', date '2026-07-13', date '2027-06-30', true)
  returning id into v_ta;

  insert into public.kelas (tahun_ajaran_id, kode, nama, wali_kelas, urutan) values (v_ta, 'KB', 'Kelompok Bermain', 'Ustadzah Rina', 1) returning id into v_kb;
  insert into public.kelas (tahun_ajaran_id, kode, nama, wali_kelas, urutan) values (v_ta, 'TKA', 'TK A', 'Ustadzah Dewi', 2) returning id into v_tka;
  insert into public.kelas (tahun_ajaran_id, kode, nama, wali_kelas, urutan) values (v_ta, 'TKB', 'TK B', 'Ustadzah Maya', 3) returning id into v_tkb;

  for i in 1 .. 20 loop
    v_kelas := case when i <= 6 then v_kb when i <= 13 then v_tka else v_tkb end;
    insert into public.nasabah (nis, nama, panggilan, jk, tempat_lahir, tgl_lahir, kelas_id, nama_wali, hp_wali, alamat)
    values (
      '2026' || lpad(i::text, 3, '0'),
      v_nama[i],
      split_part(v_nama[i], ' ', 1),
      case when i in (1, 3, 5, 7, 9, 11, 13, 15, 17, 19) then 'P' else 'L' end,
      'Lombok Barat',
      date '2020-01-15' + ((i * 37) % 900),
      v_kelas,
      v_wali[i],
      '0812' || lpad((10000000 + i * 1371)::text, 8, '0'),
      'Dusun Mangsit, Senggigi'
    ) returning id into v_n;
    rek := public._buat_rekening(v_n);
    v_reks := v_reks || (rek ->> 'rekening_id')::uuid;
  end loop;

  -- transaksi kronologis 60 hari terakhir (hari kerja)
  for d in reverse 60 .. 1 loop
    continue when extract(isodow from (v_hari - d)) in (6, 7);
    for j in 1 .. 20 loop
      continue when random() < 0.45;
      v_rek := v_reks[j];
      v_w := ((v_hari - d)::timestamp + time '08:00' + (j * interval '3 minutes')) at time zone public.fn_zona();
      v_nom := (array[2000, 5000, 5000, 10000, 10000, 20000])[1 + floor(random() * 6)::int];
      perform public._posting(v_rek, 'setor', 0, v_nom, 'Setoran tunai', null, null, v_w);
      if random() < 0.05 then
        select saldo into v_saldo from public.rekening where id = v_rek;
        if v_saldo >= 10000 then
          perform public._posting(v_rek, 'tarik', 5000, 0, 'Penarikan tunai', null, null, v_w + interval '1 minute');
        end if;
      end if;
    end loop;
  end loop;
  raise notice 'Seed selesai: 20 nasabah.';
end $$;
