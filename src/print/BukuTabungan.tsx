import type { CetakBukuSetting, Nasabah, Sekolah, JenisTrx } from '../lib/types';
import { angka, tanggal } from '../lib/format';
import { QRCode, isiQRBuku } from '../components/QRCode';
import { Kop } from './Kop';

export interface BarisBuku {
  id: string;
  tanggal: string;
  jenis: JenisTrx;
  debit: number;
  kredit: number;
  saldo: number;
  petugas_nama: string | null;
}

export interface PosisiBaris { halaman: number; baris: number; item: BarisBuku }

const KODE: Record<JenisTrx, string> = { setor: 'SETOR', tarik: 'TARIK', koreksi: 'KOREKSI', saldo_awal: 'S.AWAL' };

/** Hitung posisi halaman/baris tiap transaksi mulai dari posisi cetak terakhir */
export function aturPosisi(items: BarisBuku[], halaman: number, baris: number, perHalaman: number): { posisi: PosisiBaris[]; halamanAkhir: number; barisAkhir: number } {
  let h = Math.max(1, halaman);
  let b = Math.max(0, baris);
  const posisi: PosisiBaris[] = [];
  for (const item of items) {
    if (b >= perHalaman) {
      h++;
      b = 0;
    }
    posisi.push({ halaman: h, baris: b, item });
    b++;
  }
  if (b >= perHalaman) {
    h++;
    b = 0;
  }
  return { posisi, halamanAkhir: h, barisAkhir: b };
}

export function yBaris(cb: CetakBukuSetting, baris: number): number {
  const lip = cb.lewati_baris_setelah > 0 && baris >= cb.lewati_baris_setelah ? cb.tinggi_lipatan_mm : 0;
  return cb.margin_atas_mm + baris * cb.tinggi_baris_mm + lip;
}

function tglPendek(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}`;
}

function paraf(nama: string | null): string {
  if (!nama) return '';
  return nama.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');
}

/** Satu halaman buku tabungan berisi baris-baris mutasi pada posisi presisi (mm) */
export function HalamanMutasi({ cb, rows, guide }: { cb: CetakBukuSetting; rows: PosisiBaris[]; guide?: boolean }) {
  const x = (k: keyof CetakBukuSetting['kolom']) => cb.margin_kiri_mm + cb.kolom[k];
  const lebarAngka = (k: keyof CetakBukuSetting['kolom'], next: keyof CetakBukuSetting['kolom']) => Math.max(10, cb.kolom[next] - cb.kolom[k] - 2);
  return (
    <div className="sheet passbook" style={{ width: cb.lebar_halaman_mm + 'mm', height: cb.tinggi_halaman_mm + 'mm' }}>
      {guide
        ? Array.from({ length: cb.baris_per_halaman }, (_, i) => (
            <div key={'g' + i} className="pb-guide" style={{ top: yBaris(cb, i) + cb.tinggi_baris_mm - 0.6 + 'mm' }}>
              <span style={{ position: 'absolute', left: '0.5mm', top: '-3.2mm', fontSize: '6pt', color: '#94a3b8' }}>{i + 1}</span>
            </div>
          ))
        : null}
      {rows.map((r) => (
        <div key={r.item.id} className="pb-line" style={{ top: yBaris(cb, r.baris) + 'mm', height: cb.tinggi_baris_mm + 'mm', lineHeight: cb.tinggi_baris_mm + 'mm' }}>
          <span className="pb-cell" style={{ left: x('tanggal') + 'mm' }}>{tglPendek(r.item.tanggal)}</span>
          <span className="pb-cell" style={{ left: x('kode') + 'mm' }}>{KODE[r.item.jenis]}</span>
          <span className="pb-cell" style={{ left: x('debit') + 'mm', width: lebarAngka('debit', 'kredit') + 'mm', textAlign: 'right' }}>{Number(r.item.debit) ? angka(r.item.debit) : ''}</span>
          <span className="pb-cell" style={{ left: x('kredit') + 'mm', width: lebarAngka('kredit', 'saldo') + 'mm', textAlign: 'right' }}>{Number(r.item.kredit) ? angka(r.item.kredit) : ''}</span>
          <span className="pb-cell" style={{ left: x('saldo') + 'mm', width: lebarAngka('saldo', 'paraf') + 'mm', textAlign: 'right', fontWeight: 700 }}>{angka(r.item.saldo)}</span>
          <span className="pb-cell" style={{ left: x('paraf') + 'mm' }}>{paraf(r.item.petugas_nama)}</span>
        </div>
      ))}
    </div>
  );
}

/** Lembar uji kalibrasi: garis bantu + contoh isi di semua baris */
export function HalamanKalibrasi({ cb }: { cb: CetakBukuSetting }) {
  const rows: PosisiBaris[] = Array.from({ length: cb.baris_per_halaman }, (_, i) => ({
    halaman: 1,
    baris: i,
    item: { id: 'k' + i, tanggal: '2026-12-31', jenis: i % 2 ? 'tarik' : 'setor', debit: i % 2 ? 5000 : 0, kredit: i % 2 ? 0 : 10000, saldo: 1234567, petugas_nama: 'Petugas Uji' },
  }));
  return <HalamanMutasi cb={cb} rows={rows} guide />;
}

/** Halaman identitas (halaman depan bagian dalam buku tabungan) */
export function HalamanIdentitas({ n, sekolah, cb }: { n: Nasabah; sekolah: Sekolah; cb: CetakBukuSetting }) {
  return (
    <div className="sheet" style={{ width: cb.lebar_halaman_mm + 'mm', height: cb.tinggi_halaman_mm + 'mm', padding: '8mm 7mm', display: 'flex', flexDirection: 'column', gap: '3mm' }}>
      <Kop sekolah={sekolah} kecil />
      <div style={{ textAlign: 'center', fontFamily: 'var(--font-head)', fontWeight: 800, fontSize: '14pt', letterSpacing: '0.08em', color: '#1d4489' }}>BUKU TABUNGAN</div>
      <table style={{ fontSize: '10pt', borderCollapse: 'collapse', width: '100%' }}>
        <tbody>
          {[
            ['Nama', n.nama],
            ['No. Rekening', n.no_rekening],
            ['NIS', n.nis || '-'],
            ['Kelas', n.kelas_nama || '-'],
            ['Nama Wali', n.nama_wali || '-'],
            ['Tanggal Buka', tanggal(n.dibuka_pada)],
          ].map(([k, v]) => (
            <tr key={k}><td style={{ width: '32mm', padding: '1.2mm 0' }}>{k}</td><td style={{ padding: '1.2mm 0' }}>: <b>{v}</b></td></tr>
          ))}
        </tbody>
      </table>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 'auto' }}>
        <div style={{ fontSize: '7.5pt', maxWidth: '60%' }}>
          Tunjukkan QR ini kepada petugas saat menabung. Cek saldo di portal tabungan dengan nomor rekening & PIN.
        </div>
        <div style={{ textAlign: 'center' }}>
          <QRCode value={isiQRBuku(n.qr_token)} size="26mm" />
          <div style={{ fontSize: '7pt', fontFamily: 'monospace' }}>{n.no_rekening}</div>
        </div>
      </div>
    </div>
  );
}
