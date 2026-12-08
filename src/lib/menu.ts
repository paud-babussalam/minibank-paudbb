import type { IconName } from '../components/Icon';
import type { Fitur, Peran } from './types';

export interface MenuItem {
  path: string;
  label: string;
  icon: IconName;
  roles: Peran[];
  badgeKey?: 'persetujuan';
  /** menu disembunyikan bila fitur ini dimatikan */
  fitur?: keyof Fitur;
  /** tampil di menu ringkas */
  utama?: boolean;
}

export interface MenuGroup {
  label: string;
  items: MenuItem[];
}

const ALL: Peran[] = ['super_admin', 'petugas', 'kepsek'];
const OPS: Peran[] = ['super_admin', 'petugas'];
const ADMIN: Peran[] = ['super_admin'];

export const MENU: MenuGroup[] = [
  {
    label: 'Utama',
    items: [
      { path: '/', label: 'Beranda', icon: 'home', roles: ALL, utama: true },
      { path: '/scan', label: 'Scan Buku Tabungan', icon: 'scan', roles: OPS, utama: true },
    ],
  },
  {
    label: 'Transaksi',
    items: [
      { path: '/transaksi', label: 'Setor & Tarik', icon: 'wallet', roles: OPS, utama: true },
      { path: '/kolektif', label: 'Setoran Kolektif', icon: 'layers', roles: OPS, utama: true },
      { path: '/riwayat', label: 'Riwayat Transaksi', icon: 'history', roles: ALL, utama: true },
      { path: '/persetujuan', label: 'Persetujuan Penarikan', icon: 'checkCircle', roles: ALL, badgeKey: 'persetujuan', fitur: 'persetujuan' },
      { path: '/pembagian', label: 'Pembagian Akhir Tahun', icon: 'out', roles: ['super_admin'], fitur: 'pembagian' },
    ],
  },
  {
    label: 'Nasabah',
    items: [
      { path: '/nasabah', label: 'Data Nasabah', icon: 'users', roles: ALL, utama: true },
      { path: '/kelas', label: 'Kelas & Tahun Ajaran', icon: 'school', roles: ADMIN },
      { path: '/naik-kelas', label: 'Naik Kelas / Kelulusan', icon: 'graduation', roles: ADMIN },
    ],
  },
  {
    label: 'Cetak',
    items: [
      { path: '/slip', label: 'Slip Setoran', icon: 'tag', roles: OPS, fitur: 'slip_setoran' },
      { path: '/cetak-buku', label: 'Buku Tabungan', icon: 'book', roles: OPS, fitur: 'cetak_buku', utama: true },
      { path: '/kartu', label: 'Kartu & Stiker QR', icon: 'card', roles: OPS, fitur: 'kartu' },
      { path: '/amplop', label: 'Amplop & Pembagian', icon: 'mail', roles: OPS, fitur: 'amplop' },
    ],
  },
  {
    label: 'Laporan & Kas',
    items: [
      { path: '/laporan', label: 'Laporan', icon: 'report', roles: ALL, utama: true },
      { path: '/rekap-wa', label: 'Rekap WA Wali', icon: 'whatsapp', roles: ALL, fitur: 'rekap_wa' },
      { path: '/tutup-kas', label: 'Tutup Kas', icon: 'lock', roles: ALL },
      { path: '/kas-bank', label: 'Kas Bank / Brankas', icon: 'bank', roles: ALL, fitur: 'kas_bank' },
    ],
  },
  {
    label: 'Sistem',
    items: [
      { path: '/pengguna', label: 'Pengguna', icon: 'shield', roles: ADMIN },
      { path: '/pengaturan', label: 'Pengaturan', icon: 'settings', roles: ADMIN },
      { path: '/tutup-buku', label: 'Tutup Buku Tahunan', icon: 'calendar', roles: ADMIN },
      { path: '/audit', label: 'Audit Log', icon: 'eye', roles: ['super_admin', 'kepsek'] },
      { path: '/backup', label: 'Backup Data', icon: 'database', roles: ADMIN },
    ],
  },
];

/** Halaman yang tidak tampil di menu tetapi tetap butuh pengecekan peran */
const EXTRA: { prefix: string; roles: Peran[] }[] = [
  { prefix: '/nasabah/', roles: ALL },
  { prefix: '/profil', roles: ALL },
];

/** false bila halaman ini milik fitur yang sedang dimatikan */
export function fiturAktif(path: string, fitur: Fitur): boolean {
  for (const g of MENU) for (const it of g.items) if (it.path === path && it.fitur) return !!fitur[it.fitur];
  return true;
}

export function bolehAkses(path: string, peran: Peran | null | undefined): boolean {
  if (!peran) return false;
  for (const g of MENU) {
    for (const it of g.items) {
      if (it.path === path) return it.roles.includes(peran);
    }
  }
  for (const e of EXTRA) {
    if (path.startsWith(e.prefix)) return e.roles.includes(peran);
  }
  return true;
}
