# Panduan Backup Otomatis ke Google Drive

Backup dibuat oleh **Google Apps Script** (gratis) yang berjalan di akun Gmail sekolah, lalu disimpan ke folder Google Drive sekolah sesuai jadwal.

- **Password Gmail tidak pernah dimasukkan ke aplikasi Mini Bank.** Izin diberikan langsung ke Google, satu kali.
- Script memakai **kode backup** (`mbpb-…`) yang **hanya bisa membaca data untuk backup**. Kode ini tidak bisa dipakai untuk transaksi dan bisa dicabut kapan saja.
- Biaya: **Rp 0** untuk akun Gmail biasa. Satu backup ±1–3 MB per tahun data.

> Gunakan **akun Gmail milik sekolah**, bukan akun pribadi guru, agar backup tidak hilang saat guru berganti.

---

## A. Pemasangan (sekali saja, ±10 menit)

**Yang dibutuhkan:** akun Super Admin di aplikasi dan akun Gmail sekolah. Kerjakan di laptop/komputer.

1. **Buat kode backup**
   Aplikasi Mini Bank → menu **Backup Data** → **Buat kode backup**.
   Kode hanya tampil sekali. Klik **Salin seluruh script**: script langsung tersalin dengan `SUPABASE_URL`, `SUPABASE_ANON_KEY`, dan `KODE_BACKUP` sudah terisi.

2. **Buka Apps Script**
   Buka <https://script.google.com>, pastikan yang masuk adalah **akun Gmail sekolah** (lihat foto profil di pojok kanan atas) → klik **Proyek baru**.

3. **Tempel script**
   Hapus semua isi editor (`function myFunction() {}`), lalu tempel (Ctrl+V).
   Klik judul "Proyek tanpa judul" → ganti menjadi **Backup Mini Bank** → klik ikon **💾 Simpan**.

4. **Atur zona waktu**
   Ikon **⚙ Setelan project** (kiri) → **Zona waktu** → pilih **(GMT+08:00) Makassar** → kembali ke ikon **< > Editor**.

5. **Uji koneksi & beri izin**
   Di bilah atas, pada pilihan fungsi, pilih **ujiKoneksi** → klik **▶ Jalankan**.
   Muncul "Otorisasi diperlukan" → **Tinjau izin** → pilih akun sekolah.
   Muncul "Google belum memverifikasi aplikasi ini" → klik **Lanjutan** → **Buka Backup Mini Bank (tidak aman)** → **Izinkan**.
   *Peringatan ini normal untuk script buatan sendiri; script hanya bisa mengakses Drive akun sekolah dan alamat Supabase sekolah.*

6. **Pastikan berhasil**
   Di **Log eksekusi** bawah harus tampil **Koneksi BERHASIL ✔** beserta nama sekolah dan jumlah nasabah.

7. **Pasang jadwal**
   Pilih fungsi **pasangJadwal** → **▶ Jalankan**. Log: "Jadwal terpasang: backup setiap JUMAT sekitar jam 20:00".

8. **Coba backup pertama**
   Pilih **backupSekarang** → **▶ Jalankan**. Buka Google Drive: ada folder **Backup Mini Bank PAUD Babussalam** berisi:
   - `Backup-MiniBank-2026-12-08_1011` — **Google Spreadsheet** (mudah dibaca: Nasabah, Transaksi, Tutup Kas, dll.)
   - `Backup-MiniBank-2026-12-08_1011.json` — data lengkap untuk **pemulihan**.

   Di aplikasi, menu Backup → **Riwayat backup otomatis** menampilkan status **Tersimpan di Drive**.

---

## B. Mengubah pengaturan

Ubah bagian `KONFIGURASI` di atas script, **Simpan**, lalu jalankan **pasangJadwal** sekali lagi.

| Pengaturan | Bawaan | Keterangan |
|---|---|---|
| `JADWAL` | `'mingguan'` | atau `'harian'` |
| `HARI` | `'JUMAT'` | SENIN … MINGGU (untuk mingguan) |
| `JAM` | `20` | 0–23, perkiraan jam (Google menjalankan dalam rentang 1 jam) |
| `SIMPAN_TERAKHIR` | `12` | backup lebih lama dipindah ke Sampah Drive (bisa dipulihkan 30 hari) |
| `BUAT_SPREADSHEET` | `true` | `false` = hanya file JSON |

Hentikan backup otomatis: jalankan fungsi **hapusJadwal**.

---

## C. Pemberitahuan & pemeliharaan

- **Backup gagal** → Google mengirim email "Summary of failures for Google Apps Script" ke akun sekolah. Isinya menyebut penyebabnya, misalnya kode backup salah.
- Aplikasi menampilkan peringatan di **Dashboard Super Admin** bila backup terakhir lebih dari 8 hari lalu.
- **Mengganti kode** (misalnya dicurigai bocor): menu Backup → **Ganti kode backup** → salin konfigurasi baru → ganti baris `KODE_BACKUP` di script → Simpan. Kode lama langsung tidak berlaku.
- **Mencabut kode**: menu Backup → **Cabut kode**. Backup berhenti sampai dibuat kode baru.

## D. Masalah umum

| Pesan di log | Penyebab & solusi |
|---|---|
| `SUPABASE_URL belum diisi` / `KODE_BACKUP belum benar` | Konfigurasi belum ditempel lengkap. Ulangi langkah A-1. |
| `Kode backup salah atau sudah dicabut` | Kode diganti/dicabut di aplikasi. Buat kode baru, perbarui script. |
| `Ditolak Supabase (401)` | `SUPABASE_ANON_KEY` salah. Salin ulang dari menu Backup. |
| `Fungsi fn_backup_data tidak ditemukan` | Migrasi database `20261208000007_backup_otomatis.sql` belum dijalankan. |
| `Batas 24 backup per hari tercapai` | Terlalu sering menjalankan backup manual. Tunggu besok. |

## E. Memulihkan data

File **Spreadsheet** bisa langsung dibuka untuk melihat data kapan saja, bahkan tanpa aplikasi.
File **JSON** berisi seluruh data (sekolah, kelas, nasabah, rekening, transaksi, tutup kas, kas bank, pembagian buku). Bila database rusak atau terhapus, berikan file JSON terbaru kepada teknisi untuk dimasukkan kembali ke database Supabase. Tidak ada PIN, password, atau kode rahasia di dalam file backup.

## F. Batas gratis Google (akun Gmail biasa)

Waktu jalan otomatis 90 menit/hari, 6 menit per eksekusi, 20.000 panggilan URL/hari, dan 50 MB per panggilan. Satu kali backup hanya memakai belasan detik dan ±10 panggilan, jauh di bawah batas.
