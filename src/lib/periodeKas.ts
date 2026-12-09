import { tambahHari, akhirBulan, tanggal } from './format';
import type { Pengaturan } from './types';

export type JangkaPeriode = 'mingguan' | 'bulanan' | 'triwulan' | 'bebas';

export const LABEL_JANGKA: Record<JangkaPeriode, string> = {
  mingguan: 'Mingguan',
  bulanan: 'Bulanan',
  triwulan: 'Triwulan (3 bulan)',
  bebas: 'Bebas (pilih tanggal sendiri)',
};

export const NAMA_HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', "Jum'at", 'Sabtu'];

function hariKe(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function akhirTriwulan(iso: string): string {
  const [y, m] = iso.split('-').map(Number);
  const mAkhir = Math.ceil(m / 3) * 3;
  return akhirBulan(`${y}-${String(mAkhir).padStart(2, '0')}-01`);
}

/** Tanggal akhir periode pertama yang jatuh pada/sesudah `dari` */
export function akhirPeriodeDari(dari: string, jangka: JangkaPeriode, hariTutup: number): string | null {
  switch (jangka) {
    case 'mingguan':
      return tambahHari(dari, (hariTutup - hariKe(dari) + 7) % 7);
    case 'bulanan':
      return akhirBulan(dari);
    case 'triwulan':
      return akhirTriwulan(dari);
    default:
      return null;
  }
}

/** Judul halaman/berita acara sesuai pengaturan */
export function judulTutupKas(p: Pengaturan): string {
  if (p.mode_tutup_kas === 'harian') return 'Tutup Kas Harian';
  const j = p.periode_tutup_kas;
  return j === 'bebas' ? 'Tutup Kas Periode' : `Tutup Kas ${LABEL_JANGKA[j].split(' ')[0]}`;
}

export interface SaranPeriode {
  dari: string;
  sampai: string;
  /** periode sudah berakhir dan belum ditutup */
  jatuhTempo: boolean;
  /** jumlah periode yang terlewat (≥2 berarti menunggak) */
  terlewat: number;
  keterangan: string;
  /** jumlah periode tanpa transaksi yang dilewati (digabung ke periode ini) */
  dilewati?: number;
  /** tidak ada transaksi sama sekali sejak tutup kas terakhir */
  kosong?: boolean;
}

/**
 * Saran periode tutup kas berikutnya.
 * - Periode yang sudah lewat ditutup satu per satu (satu berita acara per periode).
 * - Bila periode berjalan belum selesai, disarankan sampai hari ini (boleh tutup lebih awal).
 */
export function saranPeriode(dariAuto: string, hariIni: string, p: Pengaturan, aktif?: string[]): SaranPeriode {
  const jangka = p.periode_tutup_kas;
  const hariTutup = p.hari_tutup_kas;
  if (p.mode_tutup_kas === 'harian') return { dari: hariIni, sampai: hariIni, jatuhTempo: false, terlewat: 0, keterangan: '' };
  const akhir = akhirPeriodeDari(dariAuto, jangka, hariTutup);
  if (!akhir) return { dari: dariAuto, sampai: hariIni, jatuhTempo: false, terlewat: 0, keterangan: '' };

  // Daftar periode yang sudah berakhir sejak tutup kas terakhir
  const selesai: { mulai: string; akhir: string }[] = [];
  let mulai = dariAuto;
  let a: string | null = akhir;
  while (a && a <= hariIni && selesai.length < 120) {
    selesai.push({ mulai, akhir: a });
    mulai = tambahHari(a, 1);
    a = akhirPeriodeDari(mulai, jangka, hariTutup);
  }
  const akhirBerjalan = a;

  // Tanpa data aktivitas: perilaku lama (semua periode wajib ditutup)
  if (!aktif) {
    if (selesai.length) {
      return {
        dari: dariAuto, sampai: akhir, jatuhTempo: true, terlewat: selesai.length,
        keterangan: akhir === hariIni ? 'Hari ini waktunya tutup kas.' : `Periode berakhir ${tanggal(akhir)} dan belum ditutup.`,
      };
    }
    return { dari: dariAuto, sampai: hariIni, jatuhTempo: false, terlewat: 0, keterangan: `Periode berjalan sampai ${tanggal(akhir)}. Boleh ditutup lebih awal.` };
  }

  // Periode tanpa transaksi sama sekali dilewati: digabung ke periode berikutnya yang ada transaksinya
  const ada = (x: { mulai: string; akhir: string }) => aktif.some((d) => d >= x.mulai && d <= x.akhir);
  const berisi = selesai.filter(ada);
  if (berisi.length) {
    const pertama = berisi[0];
    const dilewati = selesai.indexOf(pertama);
    return {
      dari: dariAuto,
      sampai: pertama.akhir,
      jatuhTempo: true,
      terlewat: berisi.length,
      dilewati,
      keterangan: (pertama.akhir === hariIni ? 'Hari ini waktunya tutup kas.' : `Periode berakhir ${tanggal(pertama.akhir)} dan belum ditutup.`)
        + (dilewati > 0 ? ` ${dilewati} periode sebelumnya tanpa transaksi ikut digabung.` : ''),
    };
  }
  if (!aktif.length) {
    return {
      dari: dariAuto, sampai: hariIni, jatuhTempo: false, terlewat: 0, kosong: true,
      keterangan: `Belum ada transaksi sejak ${tanggal(dariAuto)}, jadi belum perlu tutup kas. Periode tanpa transaksi dilewati otomatis.`,
    };
  }
  return {
    dari: dariAuto, sampai: hariIni, jatuhTempo: false, terlewat: 0, dilewati: selesai.length,
    keterangan: `Periode berjalan sampai ${tanggal(akhirBerjalan || hariIni)}. Boleh ditutup lebih awal.`
      + (selesai.length ? ` ${selesai.length} periode sebelumnya tanpa transaksi ikut digabung.` : ''),
  };
}
