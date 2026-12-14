export type Peran = 'super_admin' | 'petugas' | 'kepsek';
export type StatusNasabah = 'aktif' | 'lulus' | 'pindah' | 'nonaktif';
export type JenisTrx = 'setor' | 'tarik' | 'koreksi' | 'saldo_awal';
export type StatusTrx = 'sukses' | 'menunggu' | 'ditolak';

export const PERAN_LABEL: Record<Peran, string> = {
  super_admin: 'Super Admin',
  petugas: 'Petugas / Teller',
  kepsek: 'Kepala Sekolah',
};

export const JENIS_LABEL: Record<JenisTrx, string> = {
  setor: 'Setoran',
  tarik: 'Penarikan',
  koreksi: 'Koreksi',
  saldo_awal: 'Saldo Awal',
};

export const STATUS_NASABAH_LABEL: Record<StatusNasabah, string> = {
  aktif: 'Aktif',
  lulus: 'Lulus',
  pindah: 'Pindah',
  nonaktif: 'Nonaktif',
};

export interface CetakBukuSetting {
  margin_atas_mm: number;
  margin_kiri_mm: number;
  tinggi_baris_mm: number;
  baris_per_halaman: number;
  lebar_halaman_mm: number;
  tinggi_halaman_mm: number;
  /** posisi x (mm) tiap kolom dihitung dari margin kiri */
  kolom: { tanggal: number; kode: number; debit: number; kredit: number; saldo: number; paraf: number };
  /** baris kosong di tengah halaman (lipatan buku), 0 = tidak ada */
  lewati_baris_setelah: number;
  tinggi_lipatan_mm: number;
}

/** Saklar fitur — bisa dinyalakan/dimatikan di Pengaturan → Fitur */
export interface Fitur {
  slip_setoran: boolean;
  total_kontrol: boolean;
  tanggal_terima: boolean;
  batal_petugas: boolean;
  peringatan_nominal: boolean;
  rekap_wa: boolean;
  persetujuan: boolean;
  portal: boolean;
  kas_bank: boolean;
  cetak_buku: boolean;
  kartu: boolean;
  amplop: boolean;
  bendahara: boolean;
  /** potongan jasa pengelola saat penarikan */
  potongan: boolean;
  /** pembagian tabungan akhir tahun (penarikan massal) */
  pembagian: boolean;
}

export interface Pengaturan {
  fitur: Fitur;
  mode_tutup_kas: 'harian' | 'periode';
  /** jangka periode tutup kas bila mode = periode */
  periode_tutup_kas: 'mingguan' | 'bulanan' | 'triwulan' | 'bebas';
  /** hari tutup untuk periode mingguan, 0 = Minggu … 6 = Sabtu */
  hari_tutup_kas: number;
  maks_hari_mundur: number;
  batas_peringatan: number;
  auto_logout_menit: number;
  batas_kas_tangan: number;
  zona_waktu: string;
  prefix_rekening: string;
  batas_tarik_persetujuan: number;
  saldo_minimal: number;
  nominal_cepat: number[];
  ukuran_struk: '58' | '80' | 'A6' | 'A5';
  pesan_amplop: string;
  ukuran_amplop: string;
  amplop_kustom: { lebar: number; tinggi: number };
  periode_pembagian: string;
  cetak_buku: CetakBukuSetting;
  /** cara mengisi buku tabungan fisik: ditulis tangan guru atau dicetak printer */
  mode_buku: 'tulis' | 'cetak';
  /** tema warna bawaan sekolah (tiap perangkat boleh memilih sendiri) */
  tema: string;
  /** persen potongan jasa pengelola tiap penarikan (mis. 2.5) */
  potongan_persen: number;
  potongan_nama: string;
  /** urutan daftar nasabah: nama (A-Z) atau nomor urut/NIS */
  urutan_nasabah: 'nama' | 'nis';
  kota: string;
  url_portal: string;
  /** baris 1 kop surat */
  kop_judul: string;
  /** baris 2 kop surat (desa/kecamatan/kabupaten) */
  kop_wilayah: string;
}

export interface Sekolah {
  id: number;
  nama: string;
  npsn: string | null;
  alamat: string | null;
  telepon: string | null;
  email: string | null;
  kota: string | null;
  kepsek: string | null;
  nip_kepsek: string | null;
  bendahara: string | null;
  logo_url: string | null;
  ttd_kepsek_url: string | null;
  ttd_bendahara_url: string | null;
  pengaturan: Pengaturan;
}

export interface Profile {
  id: string;
  nama: string;
  email: string | null;
  peran: Peran;
  aktif: boolean;
  created_at: string;
}

export interface TahunAjaran {
  id: string;
  nama: string;
  mulai: string;
  selesai: string;
  aktif: boolean;
  ditutup: boolean;
  ditutup_pada: string | null;
}

export interface Kelas {
  id: string;
  kode: string;
  nama: string;
  tahun_ajaran_id: string;
  wali_kelas: string | null;
  urutan: number;
  /** kelas ini bebas potongan jasa pengelola */
  bebas_potongan?: boolean;
}

/** Baris dari view v_nasabah */
export interface Nasabah {
  id: string;
  nis: string | null;
  /** kunci urut dari server (ikut pengaturan urutan_nasabah) */
  urut?: string;
  /** 'ikut' = ikut aturan kelas, 'bebas' = selalu bebas, 'wajib' = selalu dipotong */
  potongan_mode?: 'ikut' | 'bebas' | 'wajib';
  /** hasil akhir: nasabah ini bebas potongan jasa */
  bebas_potongan?: boolean;
  nama: string;
  panggilan: string | null;
  jk: 'L' | 'P' | null;
  tempat_lahir: string | null;
  tgl_lahir: string | null;
  kelas_id: string | null;
  nama_wali: string | null;
  hp_wali: string | null;
  alamat: string | null;
  foto_path: string | null;
  status: StatusNasabah;
  catatan: string | null;
  created_at: string;
  kelas_kode: string | null;
  kelas_nama: string | null;
  tahun_ajaran_id: string | null;
  rekening_id: string | null;
  no_rekening: string | null;
  qr_token: string | null;
  saldo: number;
  status_rekening: string | null;
  pin_harus_ganti: boolean | null;
  baris_cetak: number | null;
  halaman_cetak: number | null;
  dibuka_pada: string | null;
}

/** Baris dari view v_transaksi */
export interface Transaksi {
  id: string;
  no_bukti: string;
  rekening_id: string;
  tanggal: string;
  waktu: string;
  jenis: JenisTrx;
  debit: number;
  kredit: number;
  saldo_setelah: number | null;
  keterangan: string | null;
  status: StatusTrx;
  petugas_id: string | null;
  petugas_nama: string | null;
  ref_id: string | null;
  dikoreksi: boolean;
  dicetak: boolean;
  diajukan_pada: string;
  disetujui_oleh_nama: string | null;
  disetujui_pada: string | null;
  catatan_persetujuan: string | null;
  nasabah_id: string;
  nasabah_nama: string;
  no_rekening: string;
  kelas_nama: string | null;
  kelas_id: string | null;
  potongan?: number;
}

/** Hasil RPC transaksi (untuk kuitansi) */
export interface HasilTransaksi {
  id: string;
  no_bukti: string;
  jenis: JenisTrx;
  status: StatusTrx;
  debit: number;
  kredit: number;
  saldo_setelah: number | null;
  saldo: number;
  waktu: string;
  tanggal?: string;
  keterangan: string | null;
  nasabah_nama: string;
  no_rekening: string;
  kelas_nama: string | null;
  petugas_nama: string | null;
  hp_wali: string | null;
  rekening_id?: string;
  nasabah_id?: string;
  potongan?: number;
  diterima?: number;
}
