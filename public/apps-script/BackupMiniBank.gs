/**
 * =====================================================================
 *  BACKUP OTOMATIS MINI BANK PAUD BABUSSALAM → GOOGLE DRIVE
 *  Google Apps Script (gratis) — dipasang di akun Gmail SEKOLAH.
 * =====================================================================
 *  CARA PAKAI SINGKAT
 *   1. Isi bagian KONFIGURASI di bawah (salin dari menu Backup aplikasi).
 *   2. Pilih fungsi  ujiKoneksi  lalu klik ▶ Jalankan (izinkan akses sekali).
 *   3. Pilih fungsi  pasangJadwal  lalu klik ▶ Jalankan.
 *   Selesai. Backup berjalan sendiri sesuai jadwal.
 *   Backup manual kapan saja: jalankan fungsi  backupSekarang.
 *
 *  Keamanan: script ini TIDAK memakai password Gmail. KODE_BACKUP hanya
 *  bisa membaca data untuk backup dan dapat dicabut di aplikasi.
 * =====================================================================
 */

const KONFIGURASI = {
  // Dari menu Backup aplikasi → bagian "Backup otomatis ke Google Drive"
  SUPABASE_URL: 'https://xxxxxxxxxxxx.supabase.co',
  SUPABASE_ANON_KEY: 'TEMPEL_ANON_KEY_DI_SINI',
  KODE_BACKUP: 'mbpb-TEMPEL_KODE_BACKUP_DI_SINI',

  // Nama folder di Google Drive (dibuat otomatis bila belum ada)
  NAMA_FOLDER: 'Backup Mini Bank PAUD Babussalam',

  // Berapa backup terakhir yang disimpan (yang lebih lama dipindah ke Sampah)
  SIMPAN_TERAKHIR: 12,

  // Jadwal: 'harian' atau 'mingguan'
  JADWAL: 'mingguan',
  // Untuk jadwal mingguan: SENIN, SELASA, RABU, KAMIS, JUMAT, SABTU, MINGGU
  HARI: 'JUMAT',
  // Jam backup (0–23), mengikuti zona waktu project (atur di Setelan project)
  JAM: 20,

  // true = juga buat Google Spreadsheet yang mudah dibaca (selain file JSON)
  BUAT_SPREADSHEET: true,
};

const AWALAN_FILE = 'Backup-MiniBank-';

/* ======================= FUNGSI YANG DIJALANKAN ======================= */

/** Langkah 2: cek konfigurasi & koneksi tanpa menyimpan apa pun */
function ujiKoneksi() {
  cekKonfigurasi_();
  const info = panggilRpc_('fn_info_sekolah', {});
  if (!info || !info.nama) throw new Error('Terhubung ke Supabase, tetapi data sekolah tidak terbaca. Periksa migrasi database.');
  const data = ambilData_();
  const r = data.ringkasan || {};
  const pesan = 'Koneksi BERHASIL ✔\n' +
    'Sekolah: ' + info.nama + '\n' +
    'Nasabah: ' + r.jumlah_nasabah + ', transaksi: ' + r.jumlah_transaksi + '\n' +
    'Folder tujuan: ' + KONFIGURASI.NAMA_FOLDER;
  Logger.log(pesan);
  return pesan;
}

/** Langkah 3: pasang jadwal backup otomatis (aman dijalankan ulang) */
function pasangJadwal() {
  cekKonfigurasi_();
  ScriptApp.getProjectTriggers()
    .filter(function (t) { return t.getHandlerFunction() === 'backupOtomatis'; })
    .forEach(function (t) { ScriptApp.deleteTrigger(t); });
  const jam = Math.max(0, Math.min(23, Number(KONFIGURASI.JAM) || 0));
  let builder = ScriptApp.newTrigger('backupOtomatis').timeBased();
  let ket;
  if (KONFIGURASI.JADWAL === 'harian') {
    builder = builder.everyDays(1).atHour(jam);
    ket = 'setiap hari sekitar jam ' + jam + ':00';
  } else {
    const peta = { SENIN: 'MONDAY', SELASA: 'TUESDAY', RABU: 'WEDNESDAY', KAMIS: 'THURSDAY', JUMAT: 'FRIDAY', SABTU: 'SATURDAY', MINGGU: 'SUNDAY' };
    const hari = peta[String(KONFIGURASI.HARI).toUpperCase().replace(/[^A-Z]/g, '')];
    if (!hari) throw new Error('HARI tidak dikenal: ' + KONFIGURASI.HARI + '. Gunakan SENIN … MINGGU.');
    builder = builder.onWeekDay(ScriptApp.WeekDay[hari]).atHour(jam);
    ket = 'setiap ' + KONFIGURASI.HARI + ' sekitar jam ' + jam + ':00';
  }
  builder.create();
  const pesan = 'Jadwal terpasang: backup ' + ket + ' (zona waktu ' + Session.getScriptTimeZone() + ').';
  Logger.log(pesan);
  return pesan;
}

/** Backup manual kapan saja */
function backupSekarang() {
  return backupOtomatis();
}

/** Hentikan backup otomatis */
function hapusJadwal() {
  let n = 0;
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'backupOtomatis') { ScriptApp.deleteTrigger(t); n++; }
  });
  Logger.log(n + ' jadwal dihapus.');
  return n;
}

/** Dipanggil oleh jadwal. Bila gagal, Google mengirim email pemberitahuan. */
function backupOtomatis() {
  cekKonfigurasi_();
  let namaFile = '';
  try {
    const data = ambilData_();
    const folder = folderTujuan_();
    const stempel = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd_HHmm');
    namaFile = AWALAN_FILE + stempel;

    folder.createFile(namaFile + '.json', JSON.stringify(data), 'application/json');
    if (KONFIGURASI.BUAT_SPREADSHEET) buatSpreadsheet_(namaFile, data, folder);

    const dihapus = hapusBackupLama_(folder);
    const r = data.ringkasan || {};
    lapor_(true, namaFile, 'Nasabah ' + r.jumlah_nasabah + ', transaksi ' + r.jumlah_transaksi + (dihapus ? ', ' + dihapus + ' backup lama dipindah ke Sampah' : ''));
    Logger.log('Backup tersimpan: ' + namaFile);
    return namaFile;
  } catch (e) {
    try { lapor_(false, namaFile, String(e && e.message ? e.message : e)); } catch (abaikan) { /* tetap lempar error asli */ }
    throw e;
  }
}

/* ============================ FUNGSI BANTU ============================ */

function cekKonfigurasi_() {
  const k = KONFIGURASI;
  if (/x{6,}/i.test(String(k.SUPABASE_URL))) throw new Error('SUPABASE_URL belum diisi. Salin dari menu Backup aplikasi.');
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(String(k.SUPABASE_URL)) && !/^https?:\/\/localhost/i.test(String(k.SUPABASE_URL))) {
    throw new Error('SUPABASE_URL belum benar. Contoh: https://abcdefgh.supabase.co');
  }
  if (!k.SUPABASE_ANON_KEY || /TEMPEL/.test(k.SUPABASE_ANON_KEY)) throw new Error('SUPABASE_ANON_KEY belum diisi.');
  if (!/^mbpb-[0-9a-f]{48}$/.test(String(k.KODE_BACKUP))) throw new Error('KODE_BACKUP belum benar. Buat kode di menu Backup aplikasi lalu salin seluruhnya.');
}

function panggilRpc_(fungsi, args) {
  const url = String(KONFIGURASI.SUPABASE_URL).replace(/\/+$/, '') + '/rest/v1/rpc/' + fungsi;
  const res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: { apikey: KONFIGURASI.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + KONFIGURASI.SUPABASE_ANON_KEY },
    payload: JSON.stringify(args || {}),
    muteHttpExceptions: true,
  });
  const kode = res.getResponseCode();
  const teks = res.getContentText();
  if (kode < 200 || kode >= 300) {
    if (kode === 401 || kode === 403) throw new Error('Ditolak Supabase (' + kode + '). Periksa SUPABASE_ANON_KEY.');
    if (kode === 404) throw new Error('Fungsi ' + fungsi + ' tidak ditemukan. Jalankan migrasi database terbaru (07_backup_otomatis).');
    throw new Error('Supabase HTTP ' + kode + ': ' + teks.slice(0, 300));
  }
  return teks ? JSON.parse(teks) : null;
}

function ambilData_() {
  const data = panggilRpc_('fn_backup_data', { p_kunci: KONFIGURASI.KODE_BACKUP });
  if (!data || data.ok !== true) throw new Error((data && data.pesan) || 'Backup ditolak oleh server.');
  return data;
}

function lapor_(berhasil, namaFile, pesan) {
  panggilRpc_('fn_backup_lapor', { p_kunci: KONFIGURASI.KODE_BACKUP, p_berhasil: berhasil, p_nama_file: namaFile || '', p_pesan: pesan || null });
}

function folderTujuan_() {
  const it = DriveApp.getFoldersByName(KONFIGURASI.NAMA_FOLDER);
  return it.hasNext() ? it.next() : DriveApp.createFolder(KONFIGURASI.NAMA_FOLDER);
}

function nilaiSel_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  if (typeof v === 'string' && v.length > 45000) return v.slice(0, 45000);
  return v;
}

function tulisLembar_(ss, judul, baris) {
  const sh = ss.insertSheet(judul);
  if (!baris || !baris.length) {
    sh.getRange(1, 1).setValue('(kosong)');
    return 0;
  }
  const kolom = Object.keys(baris[0]);
  const isi = [kolom].concat(baris.map(function (b) { return kolom.map(function (k) { return nilaiSel_(b[k]); }); }));
  const POTONG = 5000;
  for (let i = 0; i < isi.length; i += POTONG) {
    const bagian = isi.slice(i, i + POTONG);
    sh.getRange(i + 1, 1, bagian.length, kolom.length).setValues(bagian);
  }
  sh.setFrozenRows(1);
  sh.getRange(1, 1, 1, kolom.length).setFontWeight('bold').setBackground('#dbe4f3');
  return baris.length;
}

function buatSpreadsheet_(nama, data, folder) {
  const ss = SpreadsheetApp.create(nama);
  const r = data.ringkasan || {};
  const pertama = ss.getSheets()[0];
  pertama.setName('Ringkasan');
  pertama.getRange(1, 1, 7, 2).setValues([
    ['Aplikasi', 'Mini Bank ' + ((data.sekolah && data.sekolah.nama) || '')],
    ['Dibuat', String(data.dibuat)],
    ['Zona waktu', String(data.zona_waktu || '')],
    ['Jumlah nasabah', r.jumlah_nasabah || 0],
    ['Jumlah transaksi', r.jumlah_transaksi || 0],
    ['Total saldo (Rp)', Number(r.total_saldo || 0)],
    ['Catatan', 'File .json di folder yang sama dipakai untuk pemulihan data.'],
  ]);
  pertama.getRange(1, 1, 7, 1).setFontWeight('bold');
  tulisLembar_(ss, 'Nasabah', data.nasabah);
  tulisLembar_(ss, 'Transaksi', data.transaksi);
  tulisLembar_(ss, 'Kelas', data.kelas);
  tulisLembar_(ss, 'Tahun Ajaran', data.tahun_ajaran);
  tulisLembar_(ss, 'Tutup Kas', data.tutup_kas);
  tulisLembar_(ss, 'Kas Bank', data.kas_bank);
  tulisLembar_(ss, 'Pembagian Buku', data.pembagian_buku);
  tulisLembar_(ss, 'Pengguna', data.pengguna);
  DriveApp.getFileById(ss.getId()).moveTo(folder);
  return ss;
}

/** Simpan SIMPAN_TERAKHIR backup terbaru; sisanya dipindah ke Sampah (bisa dipulihkan 30 hari) */
function hapusBackupLama_(folder) {
  const simpan = Math.max(1, Number(KONFIGURASI.SIMPAN_TERAKHIR) || 12);
  const grup = {};
  const it = folder.getFiles();
  while (it.hasNext()) {
    const f = it.next();
    const n = f.getName();
    if (n.indexOf(AWALAN_FILE) !== 0) continue;
    const kunci = n.replace(/\.json$/i, '');
    (grup[kunci] = grup[kunci] || []).push(f);
  }
  const urut = Object.keys(grup).sort().reverse();
  let dihapus = 0;
  urut.slice(simpan).forEach(function (k) {
    grup[k].forEach(function (f) { f.setTrashed(true); });
    dihapus++;
  });
  return dihapus;
}
