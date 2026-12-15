# Mini Bank PAUD Babussalam

Aplikasi tabungan siswa (mini bank sekolah) berbasis web untuk **PAUD Babussalam**.
Dibangun dengan **React + TypeScript + Vite**, backend **Supabase** (PostgreSQL, Auth, Storage, RLS), dan di-deploy gratis ke **GitHub Pages**.

## Fitur

| Modul | Isi |
|---|---|
| **Dashboard** | Total saldo, setoran/penarikan hari ini, nasabah aktif, grafik arus kas 30 hari, saldo per kelas, 10 transaksi terakhir, penabung teladan |
| **Nasabah** | Data siswa + foto, buka rekening otomatis (`BSL-2026-TKA-0001`), QR unik, impor Excel/CSV, ekspor Excel, reset PIN portal, tutup rekening |
| **Transaksi** | Setor, tarik, tombol nominal cepat (bisa diatur), **setoran kolektif per kelas**, penarikan besar butuh **persetujuan Kepala Sekolah**, koreksi dengan jurnal balik, kuitansi pilih format **struk 58/80 mm, A5, atau A6**, kirim/salin pesan WhatsApp |
| **Potongan jasa pengelola** | Potongan **2,5%** (bisa diubah) pada setiap penarikan dan pembagian akhir tahun, dibulatkan ke ratusan; saldo berkurang penuh, wali menerima sisanya. Bisa dibebaskan **per kelas** dan dikecualikan **per nasabah**. Uang jasa tercatat di Kas Bank dan Laporan Jasa Pengelola |
| **Pembagian akhir tahun** | Tarik saldo satu kelas sekaligus (bisa menyisakan saldo), dengan potongan jasa, lalu cetak daftar tanda terima |
| **Scan buku tabungan** | Kamera HP/laptop (pilih kamera, mirror, putar) atau scanner barcode USB, tombol **F2** di mana saja, **mode scan beruntun** untuk antrean |
| **Laporan** (cetak/PDF + Excel + struk thermal) | Transaksi harian, buku kas debit–kredit, rekening koran, **rekening koran per kelas (satu halaman per siswa)**, rekap per kelas, rekap per nasabah, bulanan/tahunan + grafik, penarikan, **jasa pengelola**, nasabah, per petugas, tutup buku tahunan, rekonsiliasi kas fisik. Pratinjau bisa gaya **struk** (bawaan di HP) atau **kertas A4** |
| **Cetak** | Buku tabungan **ditulis tangan** (daftar transaksi yang belum ditulis) atau dicetak printer (passbook + kalibrasi), kartu nasabah ukuran ATM, stiker QR untuk sampul buku, **surat akses portal berisi PIN** untuk wali |
| **Pembagian buku** | Amplop DL/Amplop 90/C5/C6/kustom, lembar rincian A5, label stiker 12/24, daftar tanda terima, status "sudah diterima"; menampilkan potongan jasa dan **uang yang diterima** |
| **Pencatatan anti-salah** | Slip setoran ber-QR + bukti titip untuk wali, lembar isian harian, **total kontrol** (uang fisik harus sama dengan jumlah isian), **tanggal terima uang** untuk setoran yang dicatat belakangan, peringatan nominal besar & dobel input, isi nominal terakhir, petugas bisa membatalkan transaksinya hari itu |
| **Kas** | Tutup kas **harian atau per periode: mingguan (pilih harinya), bulanan, triwulan, atau bebas** — tanggal periode terisi otomatis dan muncul pengingat bila periode sudah berakhir; dengan hitung pecahan uang + berita acara Guru & Kepala Sekolah, serah terima ke Kepala Sekolah/brankas/bank, pengingat batas uang tunai di tangan guru. Minggu/periode **tanpa transaksi dilewati otomatis** |
| **Rekap WA** | Rekap setoran mingguan per kelas untuk grup WA wali + kirim pribadi ke tiap wali |
| **Saklar fitur** | *Pengaturan → Fitur*: semua fitur di atas bisa dinyalakan/dimatikan sesuai kondisi sekolah (dimatikan = hilang dari menu **dan** ditolak server). Ada tombol rekomendasi "1 guru + Kepala Sekolah" |
| **Sistem** | Pengguna & peran, pengaturan sekolah/logo/tanda tangan, **urutan nasabah (nama A–Z atau nomor urut/NIS)**, tutup buku tahun ajaran, naik kelas/kelulusan (pindah banyak nasabah sekaligus), audit log, backup Excel/JSON, data contoh yang bisa dihapus |
| **Tampilan** | Beberapa **tema warna** + mode gelap, menu ringkas, tampilan HP dengan navigasi bawah, tabel menjadi kartu di layar kecil, **bisa dipasang sebagai aplikasi** di HP Android/iPhone dan komputer (PWA) |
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
   (Isinya sama dengan 15 file di `supabase/migrations/`. Aman dijalankan ulang.)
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
4. **Data Nasabah**: tambah satu per satu atau **Impor** dari Excel (unduh template; kolom wajib hanya `nama`, saldo lama diisi di `saldo_awal`). **Unduh daftar PIN awal** yang muncul setelah impor, karena PIN tidak bisa dilihat lagi.
   Ingin mencoba dulu? *Backup Data → Isi data contoh* (20 siswa DM-…), lalu *Hapus data contoh* sebelum memasukkan data asli.
5. Guru lain mendaftar sendiri, lalu Super Admin mengaktifkan di menu **Pengguna**.
6. **Kartu Nasabah / Buku Tabungan**: cetak kartu ber-QR atau halaman identitas buku, lalu mulai menabung.
7. **Backup Data → Buat kode backup**, lalu pasang Google Apps Script (±10 menit) sesuai [panduan backup](docs/PANDUAN-BACKUP-GOOGLE-DRIVE.md).

---

## Panduan singkat

### Transaksi harian
- **Setor cepat:** tekan **F2** → scan QR di buku/kartu → ketik nominal (atau klik tombol nominal cepat) → **Enter**.
- **Antrean banyak siswa:** menu **Scan Buku Tabungan** (mode beruntun) atau **Setoran Kolektif** (satu tabel per kelas, Enter pindah baris).
- **Scanner USB:** berperilaku seperti keyboard. Klik kolom scan lalu tembakkan scanner.
- **Kamera:** butuh HTTPS (GitHub Pages sudah HTTPS) dan izin kamera di browser. Di layar scan bisa memilih kamera depan/belakang, membalik (mirror), dan memutar gambar.
- **Tombol nominal cepat:** diatur di *Pengaturan → Transaksi → Tombol nominal cepat*, pisahkan dengan koma (mis. `2000, 5000, 10000, 20000, 50000, 100000`). Tombol mengganti isi nominal, bukan menjumlahkan.
- **Kuitansi:** setelah transaksi (atau di *Riwayat*), klik panah di tombol **Cetak kuitansi** untuk memilih **struk 58 mm / 80 mm** (printer thermal) atau **A5 / A6** (printer biasa). Pilihan terakhir diingat di perangkat itu.
- **Wali tanpa HP / nomor belum lengkap:** pakai tombol **Salin pesan**, lalu tempel di WhatsApp mana saja.
- **Salah input hari itu?** Buka *Riwayat* → tombol ✕ **Batalkan**. Transaksi lama dikoreksi oleh Super Admin.

### Potongan jasa pengelola (2,5%)
- Berlaku untuk **setiap penarikan** dan **pembagian akhir tahun**. Contoh: tarik Rp 100.000 → saldo berkurang Rp 100.000, wali menerima **Rp 97.500**, jasa Rp 2.500 (dibulatkan ke ratusan terdekat).
- Sebelum disimpan, form Setor & Tarik menampilkan potongan dan **uang yang diterima wali**. Kuitansi, struk, dan pesan WA mencantumkan **DITERIMA**.
- **Atur siapa yang dipotong:**
  - per kelas: *Kelas & Tahun Ajaran* → **Ubah** kelas → centang **Kelas ini bebas potongan jasa pengelola**;
  - per nasabah: *Data Nasabah* → **Ubah** → **Potongan jasa pengelola**: *Ikut aturan kelas* / *Selalu bebas potongan* / *Selalu dipotong*.
- Besar persen & nama potongan: *Pengaturan → Transaksi*. Menyalakan/mematikan: *Pengaturan → Fitur*.
- **Uang jasa** tetap terhitung sebagai kas sampai dibayarkan: catat di *Kas Bank / Brankas* dengan jenis **Bayar jasa pengelola**. Rekapnya di *Laporan → Jasa Pengelola*.

### Akhir tahun
- **Pembagian Akhir Tahun** (Super Admin): pilih kelas → periksa daftar (bisa menyisakan saldo, bisa melewati siswa) → **Cetak daftar** (rencana) untuk dicek → **Proses pembagian** → cetak **Daftar Tanda Terima** untuk ditandatangani wali.
- **Amplop & Pembagian:** amplop, lembar rincian, label, dan tanda terima menampilkan saldo, potongan, dan **uang yang diterima** (angka terbesar). Matikan centang *Tampilkan potongan…* bila amplop dipakai untuk pembagian buku di tengah tahun (uang tidak diambil).
- **Tutup Buku Tahunan** → lalu **Naik Kelas / Kelulusan**.

### Nasabah & kelas
- **Pindah banyak nasabah ke kelas lain:** *Naik Kelas / Kelulusan* → pilih kelas asal → centang nasabah yang dipindah → pilih kelas tujuan (atau *Lulus / Pindah sekolah / Nonaktif*) → **Proses … siswa**. Saldo, riwayat, nomor rekening, dan PIN tidak berubah.
- **Urutan daftar & laporan:** *Pengaturan → Transaksi → Urutan nasabah*: **Nama (A–Z)** atau **Nomor urut / NIS** (dibaca sebagai angka: 1, 2, … 10).
- **Lupa PIN portal:** buka nasabah di *Data Nasabah* → **Reset PIN portal**, atau cetak ulang lewat *Kartu & Stiker QR → Surat akses portal (PIN)*.

### Buku tabungan
- **Buku cetak sekolah yang ditulis tangan** (*Pengaturan → Cetak & Buku → Ditulis tangan oleh guru*): menu **Buku Tabungan** menampilkan transaksi yang **belum ditulis** per siswa. Salin ke buku, lalu klik **Sudah ditulis di buku**. Bila buku hilang/salah tulis, klik **Tulis ulang**.
- **Passbook dicetak printer:** atur ukuran halaman & posisi kolom di *Pengaturan → Cetak & Buku*, cetak **uji kalibrasi** di kertas biasa, tempelkan ke buku, lalu sesuaikan margin. Aplikasi mengingat baris terakhir per rekening.
- **Stiker QR** untuk sampul buku: *Kartu & Stiker QR → Stiker QR untuk buku* (24 per A4).

### Cetak & laporan
- **PDF:** semua tombol *Cetak* membuka dialog cetak browser. Pilih **Simpan sebagai PDF** untuk menyimpan file.
- **Laporan di printer thermal:** di halaman *Laporan* klik **Cetak struk 58 mm** (ukuran diatur di *Pengaturan → Transaksi*). Tombol **Cetak A4 / PDF** tetap tersedia untuk dokumen resmi. Di HP, pratinjau bawaan bergaya struk; ganti ke *Kertas A4* lewat tombol di atas pratinjau.
- **Rekening koran per kelas:** *Laporan → Rekening Koran per Kelas* mencetak satu halaman per siswa, berguna saat pembagian tabungan.
- **Amplop:** pada dialog cetak pilih ukuran kertas sesuai amplop (mis. DL 220×110 mm) dan *margin: none*.

### Kas
- **Alur titip uang (disarankan untuk 1 guru):**
  1. Cetak **Slip Setoran** (menu Cetak) dan bagikan ke wali. *(Fitur ini bisa dimatikan di Pengaturan → Fitur bila boros kertas.)*
  2. Wali memasukkan uang + slip (tanggal & nominal ditulis) ke kantong tabungan. Guru memaraf dan menyobek **bukti titip** untuk wali.
  3. Saat senggang, buka **Scan Buku Tabungan** → pilih *tanggal uang diterima* → scan QR slip → ketik nominal → Enter. Atau salin dari **lembar isian harian** di *Setoran Kolektif* dan isi **total uang fisik** sebelum menyimpan.
- **Setiap akhir periode (bawaan: tiap Jumat; bisa diganti bulanan/triwulan di Pengaturan → Fitur):** menu **Tutup Kas** → **Kepala Sekolah menghitung uang** → tutup → cetak berita acara, tanda tangan berdua → serahkan uang ke Kepala Sekolah/brankas/bank dan catat di **Kas Bank** → kirim **Rekap WA** ke grup wali.
- **Periode tanpa transaksi sama sekali dilewati otomatis.** Minggu-minggu kosong (mis. libur) digabung ke tutup kas berikutnya yang ada transaksinya.
- **Uang yang disimpan di bank** dicatat di *Kas Bank* dengan jenis *Serahkan ke bank / brankas / Kepala Sekolah*, supaya "uang di tangan" sesuai uang fisik dan pengingat batas uang tunai tidak muncul terus.

### Portal wali & aplikasi
- **Portal wali:** `https://…/#/portal`. QR di amplop/surat akses langsung membuka portal dengan nomor rekening terisi. PIN awal = tanggal lahir anak (DDMMYY), atau acak bila tanggal lahir kosong.
- **Pasang sebagai aplikasi:** klik ikon palet (tema) di bilah atas → **Pasang aplikasi di perangkat ini**. Di iPhone: Safari → *Bagikan* → *Tambah ke Layar Utama*. Portal wali juga punya tombol **Pasang aplikasi di HP**.
- **Tema & tampilan:** ikon palet di bilah atas: pilih tema warna, mode gelap, dan menu ringkas. Tersimpan per perangkat; tema bawaan sekolah diatur Super Admin.

### Data pindahan dari aplikasi lama (Desember 2026)
- Data dari aplikasi Google Apps Script sudah dipindahkan: 93 nasabah, saldo awal per **15 November 2026**, dan 688 mutasi **16 November – 11 Desember 2026** dengan tanggal aslinya (keterangan *"pindahan aplikasi lama"*).
- Satu **tutup kas pindahan** (15 November – 14 Desember 2026) mengunci data tersebut. Transaksi pindahan tidak bisa dikoreksi langsung kecuali tutup kas itu dibuka kembali.
- Mulai 15 Desember 2026 semua transaksi dicatat **hanya di aplikasi ini**.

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
  migrations/   01 skema · 02 fungsi transaksi · 03 laporan & portal · 04 RLS & storage · 05 identitas & kop sekolah
                06 fitur sekolah kecil & saklar fitur · 07 backup otomatis · 08 data contoh · 09 surat akses portal
                10 tema · 11 performa · 12 potongan jasa & pembagian · 13 tanggal aktif kas (lewati periode kosong)
                14 urutan nasabah · 15 potongan per kelas & nasabah
  setup_lengkap.sql   gabungan semua migrasi (untuk SQL Editor; buat ulang setiap menambah migrasi)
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
