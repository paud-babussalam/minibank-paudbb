import type { Sekolah } from '../lib/types';
import { angka, tanggalWaktu } from '../lib/format';
import { logoSekolah } from '../lib/logo';
import type { LapData, Nilai } from './LaporanSheet';

/** Kolom yang tidak perlu di struk thermal (terlalu panjang untuk kertas 58/80 mm) */
const BUANG = /^(No|No\. Bukti|NIS|No\. Rekening|Petugas|Status|L\/P|Jenis kelamin|HP Wali|Alamat)$/i;

function pilihKolom(d: LapData): { teks: number[]; angka: number[] } {
  if (d.struk) return d.struk;
  const teks: number[] = [];
  const ang: number[] = [];
  d.kol.forEach((k, i) => {
    if (k.t === 'rp' || k.t === 'n') ang.push(i);
    else if (!BUANG.test(k.h)) teks.push(i);
  });
  // Utamakan kolom setoran, penarikan, saldo akhir bila ada lebih dari 3 kolom angka
  const rank = (h: string) => (/setor|kredit/i.test(h) ? 1 : /tarik|penarikan|debit/i.test(h) ? 2 : /^saldo( akhir)?$|sld akhir|saldo akhir/i.test(h) ? 3 : 0);
  let pilih = ang;
  if (ang.length > 3) {
    const rp = ang.filter((i) => d.kol[i].t === 'rp');
    const utama = rp.filter((i) => rank(d.kol[i].h) > 0);
    if (utama.length >= 2) {
      const sisa = rp.filter((i) => !utama.includes(i)).reverse();
      while (utama.length < 3 && sisa.length) utama.push(sisa.shift() as number);
      pilih = utama.sort((a, b) => a - b).slice(0, 3);
    } else pilih = ang.slice(-3);
  }
  return { teks: teks.slice(0, 3), angka: pilih };
}

const fmt = (v: Nilai) => (v === null || v === undefined || v === '' ? '-' : typeof v === 'number' ? angka(v) : String(v));
const pendek = (h: string) => h.replace(/^Saldo /, 'Sld ').replace('Penarikan', 'Tarik').replace('Setoran', 'Setor').replace('Jml Nasabah', 'Siswa');

/** Satu laporan dalam format struk kertas gulung */
function Isi({ d, sekolah, petugas }: { d: LapData; sekolah: Sekolah; petugas?: string | null }) {
  const { teks, angka: ang } = pilihKolom(d);
  const grid = { display: 'grid', gridTemplateColumns: `repeat(${Math.max(1, ang.length)}, minmax(0, 1fr))`, gap: '1mm', textAlign: 'right' as const };
  return (
    <>
      <div className="s-center">
        <img src={logoSekolah(sekolah)} alt="" />
        <div className="s-title">{sekolah.nama.toUpperCase()}</div>
      </div>
      <div className="s-line" />
      <div className="s-center s-title">{d.judul.toUpperCase()}</div>
      <div className="s-center">{d.sub}</div>
      <div className="s-line" />
      {d.ringkasan?.length ? (
        <>
          {d.ringkasan.map((r) => <div key={r.label} className="s-row"><span>{r.label}</span><span className="bold">{r.value}</span></div>)}
          <div className="s-line" />
        </>
      ) : null}
      {d.rows.length ? (
        <>
          {ang.length ? <div style={{ ...grid, fontWeight: 700 }}>{ang.map((i) => <span key={i}>{pendek(d.kol[i].h)}</span>)}</div> : null}
          {d.rows.map((r, n) => (
            <div key={n} className="s-item">
              <div>{teks.map((i, j) => (r[i] === null || r[i] === undefined || r[i] === '' ? null : <span key={i} style={j === 0 ? { fontWeight: 700 } : undefined}>{j ? ' · ' : ''}{String(r[i])}</span>))}</div>
              {ang.length ? <div style={grid}>{ang.map((i) => <span key={i}>{fmt(r[i])}</span>)}</div> : null}
            </div>
          ))}
        </>
      ) : <div className="s-center">Tidak ada data</div>}
      {d.footer && ang.length ? (
        <>
          <div className="s-line" />
          <div className="bold">TOTAL / AKHIR</div>
          <div style={{ ...grid, fontWeight: 700 }}>{ang.map((i) => <span key={i}>{fmt(d.footer?.[i])}</span>)}</div>
        </>
      ) : null}
      {d.catatan ? <div style={{ marginTop: '1.5mm', fontStyle: 'italic' }}>{d.catatan}</div> : null}
      <div className="s-line" />
      <div className="s-row"><span>Dicetak</span><span>{tanggalWaktu(new Date().toISOString())}</span></div>
      <div className="s-row"><span>Oleh</span><span>{petugas || '-'}</span></div>
    </>
  );
}

/** Struk satu atau beberapa laporan (mis. rekening koran per siswa) dipisah garis potong */
export function StrukLaporan({ list, sekolah, petugas, ukuran }: { list: LapData[]; sekolah: Sekolah; petugas?: string | null; ukuran: '58' | '80' }) {
  return (
    <div className="sheet struk" style={{ width: ukuran + 'mm', fontSize: ukuran === '58' ? '7.5pt' : '8.5pt' }}>
      {list.map((d, i) => (
        <div key={i}>
          {i ? <div className="s-potong">✂ - - - - - - - - - - - - - -</div> : null}
          <Isi d={d} sekolah={sekolah} petugas={petugas} />
        </div>
      ))}
    </div>
  );
}
