import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Icon } from './Icon';
import { useAuth } from '../lib/auth';
import type { HasilTransaksi } from '../lib/types';
import { cetakKuitansi, ukuranKuitansi, type UkuranKuitansi } from '../print/Kuitansi';

const PILIHAN: { u: UkuranKuitansi; label: string; ket: string }[] = [
  { u: '58', label: 'Struk thermal 58 mm', ket: 'Printer struk kecil' },
  { u: '80', label: 'Struk thermal 80 mm', ket: 'Printer struk lebar' },
  { u: 'A5', label: 'Kuitansi A5 (printer biasa)', ket: 'Setengah A4, kop surat & tanda tangan' },
  { u: 'A6', label: 'Kuitansi A6 (printer biasa)', ket: 'Seperempat A4, model struk' },
];

/**
 * Tombol cetak kuitansi + pilihan format. Klik ikon = cetak dengan format terakhir;
 * panah = pilih format lain (thermal atau printer biasa). Pilihan diingat per perangkat.
 */
export function TombolKuitansi({ ambil, kecil, label, id }: { ambil: () => HasilTransaksi | Promise<HasilTransaksi>; kecil?: boolean; label?: string; id?: string }) {
  const { sekolah } = useAuth();
  const [buka, setBuka] = useState(false);
  const [posisi, setPosisi] = useState<CSSProperties>({});
  const [, setVer] = useState(0);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!buka) return;
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setBuka(false);
    };
    const tutup = () => setBuka(false);
    document.addEventListener('mousedown', h);
    window.addEventListener('resize', tutup);
    window.addEventListener('scroll', tutup, true);
    return () => {
      document.removeEventListener('mousedown', h);
      window.removeEventListener('resize', tutup);
      window.removeEventListener('scroll', tutup, true);
    };
  }, [buka]);

  /** Menu melayang di atas halaman (tidak terpotong tabel), di bawah atau di atas tombol */
  const bukaMenu = () => {
    if (buka) return setBuka(false);
    const r = ref.current?.getBoundingClientRect();
    if (r) {
      const vw = window.innerWidth;
      if (vw <= 640) {
        // HP: tampil sebagai lembar dari bawah layar
        setPosisi({ position: 'fixed', left: 8, right: 8, bottom: 8, top: 'auto', width: 'auto', maxWidth: 'none' });
      } else {
        const lebar = Math.min(280, vw - 16);
        const tinggi = 330;
        const kiri = Math.min(Math.max(8, r.right - lebar), vw - lebar - 8);
        setPosisi(r.bottom + tinggi > window.innerHeight && r.top > tinggi
          ? { position: 'fixed', left: kiri, right: 'auto', width: lebar, bottom: window.innerHeight - r.top + 6, top: 'auto' }
          : { position: 'fixed', left: kiri, right: 'auto', width: lebar, top: r.bottom + 6 });
      }
    }
    setBuka(true);
  };
  const sekarang = ukuranKuitansi(sekolah);
  const cetak = async (u?: UkuranKuitansi) => {
    setBuka(false);
    const t = await ambil();
    await cetakKuitansi(t, sekolah, u);
    setVer((v) => v + 1);
  };
  const nama = PILIHAN.find((p) => p.u === sekarang)?.label || '';
  const sz = kecil ? ' btn-sm' : '';
  return (
    <div className="rel tombol-kuitansi" ref={ref}>
      <div className="btn-gabung">
        <button type="button" className={'btn' + (kecil ? ' btn-ghost btn-icon' : '') + sz} onClick={() => void cetak()} title={`Cetak kuitansi (${nama})`} aria-label={`Cetak kuitansi, ${nama}`} id={id}>
          <Icon name="printer" />{label ? <span>{label}</span> : null}
        </button>
        <button type="button" className={'btn btn-panah' + (kecil ? ' btn-ghost' : '') + sz} onClick={bukaMenu} title="Pilih format kuitansi" aria-label="Pilih format kuitansi" aria-expanded={buka}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </button>
      </div>
      {buka ? (
        <>
        <div className="lembar-latar" onMouseDown={() => setBuka(false)} aria-hidden="true" />
        <div className="dropdown menu-kuitansi" style={{ width: 280, ...posisi }}>
          <div className="bold small">Cetak kuitansi sebagai</div>
          {PILIHAN.map((p) => (
            <button key={p.u} type="button" className={'menu-pilih' + (p.u === sekarang ? ' aktif' : '')} onClick={() => void cetak(p.u)} id={'kuitansi-' + p.u}>
              <span className="small bold">{p.label}{p.u === sekarang ? ' ✓' : ''}</span>
              <span className="xs muted">{p.ket}</span>
            </button>
          ))}
          <div className="xs muted">Pilihan terakhir diingat di perangkat ini.</div>
        </div>
        </>
      ) : null}
    </div>
  );
}
