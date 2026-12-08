import type { ReactNode } from 'react';
import type { Peran, Sekolah } from '../lib/types';
import { angka, tanggal } from '../lib/format';
import { Kop, TtdRow, ttdDokumen, type TtdItem } from './Kop';

export type TipeKol = 'teks' | 'rp' | 'n';
export interface Kol { h: string; t?: TipeKol; w?: string }
export type Nilai = string | number | null | undefined;

export interface LapData {
  judul: string;
  sub: string;
  kol: Kol[];
  rows: Nilai[][];
  footer?: Nilai[];
  ringkasan?: { label: string; value: string }[];
  landscape?: boolean;
  catatan?: string;
  /** konten tambahan (mis. grafik) di atas tabel, hanya untuk tampilan cetak */
  ekstra?: ReactNode;
  /** ukuran A5 (lebar 128 mm, kop kecil) */
  kecil?: boolean;
  /** baris tabel rapat (muat lebih banyak transaksi per halaman) */
  rapat?: boolean;
  /** kolom tanda tangan pengganti bawaan */
  ttd?: TtdItem[];
  /** kolom untuk struk thermal: indeks kolom teks & angka (bawaan: dipilih otomatis) */
  struk?: { teks: number[]; angka: number[] };
}

function fmt(v: Nilai, t?: TipeKol): string {
  if (v === null || v === undefined || v === '') return '';
  if (t === 'rp' || t === 'n') return angka(v);
  return String(v);
}

export function LaporanSheet({ d, sekolah, petugas, peran }: { d: LapData; sekolah: Sekolah; petugas?: string | null; peran?: Peran | null }) {
  return (
    <div className={'sheet' + (d.kecil ? ' lap-kecil' : '') + (d.rapat ? ' lap-rapat' : '')} style={{ width: d.kecil ? '128mm' : d.landscape ? '277mm' : '190mm', padding: 0 }}>
      <Kop sekolah={sekolah} kecil={d.kecil} />
      <div className="doc-title">{d.judul}</div>
      <div className="doc-sub">{d.sub}</div>
      {d.ringkasan?.length ? (
        <table className="ptable" style={{ marginBottom: '4mm' }}>
          <tbody>
            <tr>
              {d.ringkasan.map((r) => (
                <td key={r.label} style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: '7.5pt' }}>{r.label}</div>
                  <div style={{ fontWeight: 800, fontSize: '10.5pt' }}>{r.value}</div>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      ) : null}
      {d.ekstra}
      <table className="ptable">
        <thead>
          <tr>{d.kol.map((k, i) => <th key={i} className={k.t && k.t !== 'teks' ? 'num' : ''} style={k.w ? { width: k.w } : undefined}>{k.h}</th>)}</tr>
        </thead>
        <tbody>
          {d.rows.length ? d.rows.map((r, i) => (
            <tr key={i}>{d.kol.map((k, j) => <td key={j} className={k.t && k.t !== 'teks' ? 'num' : ''}>{fmt(r[j], k.t)}</td>)}</tr>
          )) : (
            <tr><td colSpan={d.kol.length} style={{ textAlign: 'center', padding: '6mm' }}>Tidak ada data</td></tr>
          )}
        </tbody>
        {d.footer ? (
          <tfoot>
            <tr>{d.kol.map((k, j) => <td key={j} className={k.t && k.t !== 'teks' ? 'num' : ''}>{fmt(d.footer?.[j], k.t)}</td>)}</tr>
          </tfoot>
        ) : null}
      </table>
      {d.catatan ? <div style={{ fontSize: '8pt', marginTop: '2mm', fontStyle: 'italic' }}>{d.catatan}</div> : null}
      <div style={{ fontSize: '7.5pt', marginTop: '2mm', color: '#475569' }}>Dicetak {tanggal(new Date())} oleh {petugas || '-'} · Nominal dalam Rupiah</div>
      <TtdRow
        kota={sekolah.kota}
        tanggal={tanggal(new Date())}
        items={d.ttd || ttdDokumen(sekolah, petugas, 'Petugas', peran)}
      />
    </div>
  );
}
