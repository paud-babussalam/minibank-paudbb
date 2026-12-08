# Mini Bank PAUD Babussalam

Aplikasi tabungan siswa (mini bank sekolah) berbasis web untuk **PAUD Babussalam**.
Dibangun dengan **React + TypeScript + Vite**, backend **Supabase** (PostgreSQL, Auth, Storage, RLS), dan di-deploy gratis ke **GitHub Pages**.

## Fitur

| Modul | Isi |
|---|---|
| **Dashboard** | Total saldo, setoran/penarikan hari ini, nasabah aktif, grafik arus kas 30 hari, saldo per kelas, 10 transaksi terakhir, penabung teladan |
| **Nasabah** | Data siswa + foto, buka rekening otomatis (`BSL-2026-TKA-0001`), QR unik, impor Excel/CSV, ekspor Excel, reset PIN portal, tutup rekening |
| **Transaksi** | Setor, tarik, nominal cepat, **setoran kolektif per kelas**, penarikan besar butuh **persetujuan Kepala Sekolah**, koreksi dengan jurnal balik, kuitansi thermal 58/80 mm atau A6, kirim info via WhatsApp |
| **Scan buku tabungan** | Kamera HP/laptop atau scanner barcode USB, tombol **F2** di mana saja, **mode scan beruntun** untuk antrean |
| **Laporan** (cetak/PDF + Excel) | Transaksi harian, buku kas debit–kredit, rekening koran, rekap per kelas, rekap per nasabah, bulanan/tahunan + grafik, penarikan, nasabah, per petugas, tutup buku tahunan, rekonsiliasi kas fisik |
| **Cetak** | Buku tabungan (passbook) yang melanjutkan baris terakhir + kalibrasi, halaman identitas, kartu nasabah ukuran ATM |
| **Pembagian buku** | Amplop DL/Amplop 90/C5/C6/kustom, lembar rincian A5, label stiker 12/24, daftar tanda terima, status "sudah diterima" |
| **Pencatatan anti-salah** | Slip setoran ber-QR + bukti titip untuk wali, lembar isian harian, **total kontrol** (uang fisik harus sama dengan jumlah isian), **tanggal terima uang** untuk setoran yang dicatat belakangan, peringatan nominal besar & dobel input, isi nominal terakhir, petugas bisa membatalkan transaksinya hari itu |
| **Kas** | Tutup kas **harian atau per periode: mingguan (pilih harinya), bulanan, triwulan, atau bebas** — tanggal periode terisi otomatis dan muncul pengingat bila periode sudah berakhir; dengan hitung pecahan uang + berita acara Guru & Kepala Sekolah, serah terima ke Kepala Sekolah/brankas/bank, pengingat batas uang tunai di tangan guru |
| **Rekap WA** | Rekap setoran mingguan per kelas untuk grup WA wali + kirim pribadi ke tiap wali |
| **Saklar fitur** | *Pengaturan → Fitur*: semua fitur di atas bisa dinyalakan/dimatikan sesuai kondisi sekolah (dimatikan = hilang dari menu **dan** ditolak server). Ada tombol rekomendasi "1 guru + Kepala Sekolah" |
| **Sistem** | Pengguna & peran, pengaturan sekolah/logo/tanda tangan, tutup buku tahun ajaran, naik kelas/kelulusan, audit log, backup Excel/JSON |
| **Backup otomatis ke Google Drive** | Gratis lewat Google Apps Script di akun Gmail sekolah: jadwal mingguan/harian, Spreadsheet + JSON, simpan N backup terakhir, riwayat & peringatan di aplikasi. Tanpa password Gmail — memakai kode backup yang bisa dicabut. Panduan: [`docs/PANDUAN-BACKUP-GOOGLE-DRIVE.md`](docs/PANDUAN-BACKUP-GOOGLE-DRIVE.md) |
| **Portal nasabah** | Wali murid masuk dengan **no. rekening + PIN 6 digit**: saldo, grafik 12 bulan, riwayat, e-statement PDF, target tabungan, ganti PIN. Bisa dipasang di layar HP (PWA) |

**Peran:** Super Admin (semua), Petugas/Teller (transaksi & cetak), Kepala Sekolah (laporan & persetujuan), Nasabah (portal, hanya lihat).
Untuk sekolah dengan **1 guru + Kepala Sekolah**: guru = Petugas, Kepala Sekolah = Super Admin (pemeriksa: menghitung uang saat tutup kas, menyetujui penarikan besar, koreksi). Wali murid ikut mengawasi lewat bukti titip, rekap WA, dan portal.

**Keamanan:** saldo hanya berubah lewat fungsi database yang terkunci (aman dari transaksi bersamaan, saldo tak bisa minus), Row Level Security di semua tabel, PIN di-hash (bcrypt), portal dikunci 15 menit setelah 5x PIN salah, semua perubahan tercatat di audit log.

---

## Langkah pemasangan (±20 menit)

### 1. Buat project Supabase
1. Daftar/masuk di <https://supabase.com> → **New project** (region: Singapore).
2. Buka **SQL Editor** → **New query** → tempel **seluruh isi** `supabase/setup_lengkap.sql` → **Run**.
   (Isinya sama dengan 7 file di `supabase/migrations/`. Aman dijalankan ulang.)
3. *(Opsional, untuk mencoba)* jalankan juga `supabase/seed.sql` → 20 siswa contoh. **Jangan** jalankan seed di data asli.
4. **Authentication → Sign In / Providers → Email**: pastikan *Email* aktif. Untuk sekolah kecil, *Confirm email* boleh dimatikan agar petugas tidak perlu konfirmasi email.
5. **Authentication → URL Configuration**:
   - *Site URL*: `https://<akun-github>.github.io/<nama-repo>/`
   - *Redirect URLs*: tambahkan URL yang sama (dan `http://localhost:5173/` untuk uji lokal).
6. **Project Settings → API**: salin **Project URL** dan **anon public key**.

> Jangan pernah menaruh `service_role key` di aplikasi atau GitHub.

### 2. Unggah ke GitHub
```bash
git init
git add .
git commit -m "Mini Bank PAUD Babussalam"
git branch -M main
git remote add origin https://github.com/<akun>/<nama-repo>.git
git push -u origin main
```
Lalu di repo GitHub:
1. **Settings → Secrets and variables → Actions → New repository secret**:
   - `VITE_SUPABASE_URL` = Project URL
   - `VITE_SUPABASE_ANON_KEY` = anon public key
2. **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Buka tab **Actions** → jalankan ulang workflow *Deploy ke GitHub Pages* (atau push perubahan apa saja).
4. Aplikasi tersedia di `https://<akun>.github.io/<nama-repo>/`.

Memakai domain sendiri? Buat variabel repo `VITE_BASE` bernilai `/`.

### 3. Penggunaan pertama
1. Buka aplikasi → **Daftar akun petugas**. **Akun pertama otomatis menjadi Super Admin aktif.**
2. **Pengaturan**: logo resmi & kop surat PAUD Babussalam (Senggigi, Lombok Barat) sudah terpasang bawaan dan bisa diubah di *Pengaturan → Sekolah* (ada pratinjau kop). Lengkapi nama kepala sekolah & bendahara, tanda tangan, dan batas penarikan.
3. **Kelas & Tahun Ajaran**: buat tahun ajaran aktif dan kelas (kode mis. `KB`, `TKA`, `TKB`).
4. **Data Nasabah**: tambah satu per satu atau **Impor** dari Excel (unduh template). Catat PIN awal untuk wali murid.
5. Guru lain mendaftar sendiri, lalu Super Admin mengaktifkan di menu **Pengguna**.
6. **Kartu Nasabah / Buku Tabungan**: cetak kartu ber-QR atau halaman identitas buku, lalu mulai menabung.
7. **Backup Data → Buat kode backup**, lalu pasang Google Apps Script (±10 menit) sesuai [panduan backup](docs/PANDUAN-BACKUP-GOOGLE-DRIVE.md).

---

## Panduan singkat

- **Setor cepat:** tekan **F2** → scan QR di buku/kartu → ketik nominal → **Enter**.
- **Antrean banyak siswa:** menu **Scan Buku Tabungan** (mode beruntun) atau **Setoran Kolektif** (satu tabel per kelas, Enter pindah baris).
- **Scanner USB:** berperilaku seperti keyboard. Klik kolom scan lalu tembakkan scanner.
- **Kamera:** butuh HTTPS (GitHub Pages sudah HTTPS) dan izin kamera di browser.
- **PDF:** semua tombol *Cetak* membuka dialog cetak browser. Pilih **Simpan sebagai PDF** untuk menyimpan file.
- **Buku tabungan (passbook):** atur ukuran halaman & posisi kolom di *Pengaturan → Cetak & Buku*, cetak **uji kalibrasi** di kertas biasa, tempelkan ke buku, lalu sesuaikan margin. Aplikasi mengingat baris terakhir per rekening.
- **Amplop:** pada dialog cetak pilih ukuran kertas sesuai amplop (mis. DL 220×110 mm) dan *margin: none*.
- **Alur titip uang (disarankan untuk 1 guru):**
  1. Cetak **Slip Setoran** (menu Cetak) dan bagikan ke wali.
  2. Wali memasukkan uang + slip (tanggal & nominal ditulis) ke kantong tabungan. Guru memaraf dan menyobek **bukti titip** untuk wali.
  3. Saat senggang, buka **Scan Buku Tabungan** → pilih *tanggal uang diterima* → scan QR slip → ketik nominal → Enter. Atau salin dari **lembar isian harian** di *Setoran Kolektif* dan isi **total uang fisik** sebelum menyimpan.
  4. Salah input hari itu? Buka *Riwayat* → tombol ✕ **Batalkan**. Transaksi lama dikoreksi oleh Super Admin.
- **Setiap akhir periode (bawaan: tiap Jumat; bisa diganti bulanan/triwulan di Pengaturan → Fitur):** menu **Tutup Kas** → **Kepala Sekolah menghitung uang** → tutup → cetak berita acara, tanda tangan berdua → serahkan uang ke Kepala Sekolah/brankas/bank dan catat di **Kas Bank** → kirim **Rekap WA** ke grup wali.
- **Akhir tahun ajaran:** **Tutup Buku Tahunan** → lalu **Naik Kelas / Kelulusan**.
- **Portal wali:** `https://…/#/portal`. QR di amplop langsung membuka portal dengan nomor rekening terisi. PIN awal = tanggal lahir anak (DDMMYY), atau acak bila tanggal lahir kosong.

---

## Pengembangan lokal
```bash
npm install
cp .env.example .env      # isi URL & anon key
npm run dev               # http://localhost:5173
npm run build             # hasil di folder dist/
npm run typecheck
```
Setelah `npm install` pertama, commit file `package-lock.json` agar build GitHub konsisten.

**Supabase CLI (alternatif SQL Editor):**
```bash
npx supabase login
npx supabase link --project-ref <ref-project>
npx supabase db push                 # menjalankan supabase/migrations
npx supabase db dump --data-only -f backup.sql   # backup data
```

## Struktur
```
supabase/
  migrations/   01 skema · 02 fungsi transaksi · 03 laporan & portal · 04 RLS & storage · 05 identitas & kop sekolah · 06 fitur sekolah kecil & saklar fitur · 07 backup otomatis
  setup_lengkap.sql   gabungan semua migrasi (untuk SQL Editor)
  seed.sql            data contoh
src/
  lib/          supabase, router, format (rupiah, terbilang, zona waktu), qr, xlsx, print
  components/   UI, layout, grafik, QR, scanner, form transaksi
  pages/        halaman petugas
  portal/       portal nasabah
  print/        template cetak (kop, kuitansi, laporan, buku tabungan)
```

## Catatan teknis
- Dependensi sengaja minimal (`react`, `react-dom`, `@supabase/supabase-js`, `html5-qrcode`). QR code, grafik, router, dan ekspor/impor Excel ditulis sendiri.
- Scan kamera memakai `BarcodeDetector` bawaan browser bila tersedia (Android/macOS), dan `html5-qrcode` untuk browser lain (mis. Chrome Windows).
- Router berbasis hash (`#/…`) sehingga semua halaman aman di GitHub Pages.
- Tambah fungsi database baru? Buat file migrasi baru. File `04_keamanan` mencabut hak eksekusi semua fungsi dari publik, jadi berikan `grant execute` secara eksplisit untuk fungsi baru.

## Lisensi
Bebas digunakan dan dimodifikasi untuk keperluan PAUD Babussalam.
