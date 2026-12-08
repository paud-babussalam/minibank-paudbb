const rupiahFmt = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
const angkaFmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

export function rupiah(n: number | string | null | undefined): string {
  const v = Number(n ?? 0);
  return rupiahFmt.format(Number.isFinite(v) ? v : 0).replace(/ /g, ' ');
}

export function angka(n: number | string | null | undefined): string {
  const v = Number(n ?? 0);
  return angkaFmt.format(Number.isFinite(v) ? v : 0);
}

/** "50.000" / "Rp 50.000" / "50000" -> 50000 */
export function parseAngka(s: string): number {
  const digits = String(s).replace(/[^0-9]/g, '');
  return digits ? parseInt(digits, 10) : 0;
}

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', "Jum'at", 'Sabtu'];

export { BULAN, BULAN_PENDEK };

/** Zona waktu sekolah (diatur dari Pengaturan) — semua tampilan tanggal/jam memakai zona ini */
let ZONA = 'Asia/Makassar';
export function setZona(z: string | null | undefined): void {
  if (!z) return;
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: z });
    ZONA = z;
  } catch {
    /* zona tidak valid: abaikan */
  }
}
/** Offset UTC zona sekolah, mis. "+08:00" (Indonesia tanpa musim panas) */
export function offsetZona(): string {
  const m: Record<string, string> = { 'Asia/Jakarta': '+07:00', 'Asia/Pontianak': '+07:00', 'Asia/Makassar': '+08:00', 'Asia/Jayapura': '+09:00' };
  return m[ZONA] || '+08:00';
}
export function getZona(): string {
  return ZONA;
}

interface Parts { y: number; m: number; d: number; h: number; mi: number; wd: number }

function parts(v: string | Date | null | undefined): Parts | null {
  if (!v) return null;
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const [y, m, d] = v.split('-').map(Number);
    return { y, m, d, h: 0, mi: 0, wd: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
  }
  const x = v instanceof Date ? v : new Date(v);
  if (Number.isNaN(x.getTime())) return null;
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(x);
  const g = (t: string) => Number(f.find((p) => p.type === t)?.value ?? 0);
  const y = g('year'), m = g('month'), d = g('day');
  return { y, m, d, h: g('hour') % 24, mi: g('minute'), wd: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
}

const p2 = (n: number) => String(n).padStart(2, '0');

export function tanggal(v: string | Date | null | undefined): string {
  const x = parts(v);
  return x ? `${x.d} ${BULAN[x.m - 1]} ${x.y}` : '-';
}

export function tanggalPendek(v: string | Date | null | undefined): string {
  const x = parts(v);
  return x ? `${p2(x.d)}/${p2(x.m)}/${x.y}` : '-';
}

export function tanggalHari(v: string | Date | null | undefined): string {
  const x = parts(v);
  return x ? `${HARI[x.wd]}, ${x.d} ${BULAN[x.m - 1]} ${x.y}` : '-';
}

export function jam(v: string | Date | null | undefined): string {
  const x = parts(v);
  return x ? `${p2(x.h)}:${p2(x.mi)}` : '-';
}

export function tanggalWaktu(v: string | Date | null | undefined): string {
  const x = parts(v);
  return x ? `${p2(x.d)}/${p2(x.m)}/${x.y} ${p2(x.h)}:${p2(x.mi)}` : '-';
}

export function bulanTahun(v: string | Date | null | undefined): string {
  const x = parts(v);
  return x ? `${BULAN[x.m - 1]} ${x.y}` : '-';
}

/** Tanggal YYYY-MM-DD menurut zona sekolah (default: hari ini) */
export function isoDate(d: Date = new Date()): string {
  const x = parts(d) as Parts;
  return `${x.y}-${p2(x.m)}-${p2(x.d)}`;
}

export function awalBulan(iso: string = isoDate()): string {
  return iso.slice(0, 8) + '01';
}

export function akhirBulan(iso: string = isoDate()): string {
  const [y, m] = iso.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${y}-${p2(m)}-${p2(last)}`;
}

export function tambahHari(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const x = new Date(Date.UTC(y, m - 1, d + n));
  return `${x.getUTCFullYear()}-${p2(x.getUTCMonth() + 1)}-${p2(x.getUTCDate())}`;
}

export function tambahBulan(iso: string, n: number): string {
  const [y, m] = iso.split('-').map(Number);
  const x = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${x.getUTCFullYear()}-${p2(x.getUTCMonth() + 1)}-01`;
}

/** Tanggal terima yang terakhir dipilih petugas (bertahan selama sesi, agar mencatat tumpukan slip lebih cepat) */
export function tglTerimaTersimpan(maksMundur: number): string {
  const hari = isoDate();
  try {
    const v = sessionStorage.getItem('mb-tgl-terima');
    if (v && v <= hari && v >= tambahHari(hari, -maksMundur)) return v;
  } catch {
    /* abaikan */
  }
  return hari;
}
export function simpanTglTerima(v: string): void {
  try {
    sessionStorage.setItem('mb-tgl-terima', v);
  } catch {
    /* abaikan */
  }
}

const SATUAN = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];

function terbilangInt(n: number): string {
  if (n < 12) return SATUAN[n];
  if (n < 20) return terbilangInt(n - 10) + ' belas';
  if (n < 100) return (terbilangInt(Math.floor(n / 10)) + ' puluh ' + terbilangInt(n % 10)).trim();
  if (n < 200) return ('seratus ' + terbilangInt(n - 100)).trim();
  if (n < 1000) return (terbilangInt(Math.floor(n / 100)) + ' ratus ' + terbilangInt(n % 100)).trim();
  if (n < 2000) return ('seribu ' + terbilangInt(n - 1000)).trim();
  if (n < 1e6) return (terbilangInt(Math.floor(n / 1000)) + ' ribu ' + terbilangInt(n % 1000)).trim();
  if (n < 1e9) return (terbilangInt(Math.floor(n / 1e6)) + ' juta ' + terbilangInt(n % 1e6)).trim();
  if (n < 1e12) return (terbilangInt(Math.floor(n / 1e9)) + ' miliar ' + terbilangInt(n % 1e9)).trim();
  return (terbilangInt(Math.floor(n / 1e12)) + ' triliun ' + terbilangInt(n % 1e12)).trim();
}

/** 50000 -> "Lima puluh ribu rupiah" */
export function terbilang(n: number | string | null | undefined): string {
  const v = Math.floor(Math.abs(Number(n ?? 0)));
  if (!v) return 'Nol rupiah';
  const s = terbilangInt(v).replace(/\s+/g, ' ') + ' rupiah';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function inisial(nama: string | null | undefined): string {
  if (!nama) return '?';
  const p = nama.trim().split(/\s+/);
  return ((p[0]?.[0] ?? '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
}

export function waLink(hp: string | null | undefined, pesan: string): string | null {
  if (!hp) return null;
  let d = hp.replace(/[^0-9]/g, '');
  if (!d) return null;
  if (d.startsWith('0')) d = '62' + d.slice(1);
  else if (!d.startsWith('62')) d = '62' + d;
  return `https://wa.me/${d}?text=${encodeURIComponent(pesan)}`;
}

export function errMsg(e: unknown): string {
  if (!e) return 'Terjadi kesalahan';
  if (typeof e === 'string') return e;
  if (e instanceof Error) return e.message;
  const o = e as { message?: string; error_description?: string };
  return o.message || o.error_description || 'Terjadi kesalahan';
}

/** Potongan jasa pengelola untuk penarikan: dibulatkan ke ratusan terdekat (sama dengan server) */
export function hitungPotongan(nominal: number, persen: number, aktif: boolean): number {
  if (!aktif || !persen || nominal <= 0) return 0;
  return Math.min(nominal, Math.round((nominal * persen) / 100 / 100) * 100);
}

export function fmtPersen(p: number): string {
  return String(Math.round(p * 100) / 100).replace('.', ',') + '%';
}
