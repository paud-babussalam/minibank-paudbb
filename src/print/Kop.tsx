import type { Peran, Sekolah } from '../lib/types';
import { logoSekolah } from '../lib/logo';

/** Baris-baris kop surat resmi sesuai kop PAUD Babussalam */
export function barisKop(s: Sekolah): { judul: string; wilayah: string; alamat: string; email: string } {
  const p = s.pengaturan;
  const alamat = [s.alamat, s.telepon ? `Hp: ${s.telepon}` : null].filter(Boolean).join(' ');
  return {
    judul: (p.kop_judul || `PENDIDIKAN ANAK USIA DINI ( PAUD ) ${s.nama}`).toUpperCase(),
    wilayah: p.kop_wilayah || '',
    alamat,
    email: s.email || '',
  };
}

/** Kop surat: logo kiri, teks tengah (serif), garis ganda tebal-tipis */
export function Kop({ sekolah, kecil }: { sekolah: Sekolah; sub?: string; kecil?: boolean }) {
  const k = barisKop(sekolah);
  return (
    <div className={'kop' + (kecil ? ' kop-kecil' : '')}>
      <div className="kop-isi">
        <img className="kop-logo-img" src={logoSekolah(sekolah)} alt="Logo" />
        <div className="kop-text">
          <div className="kop-name">{k.judul}</div>
          {k.wilayah ? <div className="kop-sub">{k.wilayah}</div> : null}
          {k.alamat ? <div className="kop-sub">{k.alamat}</div> : null}
          {k.email ? <div className="kop-sub kop-email">email: <u>{k.email}</u></div> : null}
        </div>
      </div>
      <div className="kop-garis" />
    </div>
  );
}

export interface TtdItem {
  jabatan: string;
  nama?: string | null;
  nip?: string | null;
  ttdUrl?: string | null;
}

/** Kolom tanda tangan standar: Petugas, (Bendahara bila fitur aktif), Kepala Sekolah */
export function ttdDokumen(s: Sekolah, pencetak?: string | null, labelPetugas = 'Petugas', peranPencetak?: Peran | null): TtdItem[] {
  // Bila yang mencetak Kepala Sekolah, namanya masuk ke kolom Kepala Sekolah (bukan kolom petugas)
  const olehKepsek = peranPencetak === 'kepsek';
  const items: TtdItem[] = [{ jabatan: labelPetugas, nama: olehKepsek ? null : pencetak }];
  if (s.pengaturan.fitur.bendahara) items.push({ jabatan: 'Bendahara', nama: s.bendahara, ttdUrl: s.ttd_bendahara_url });
  items.push({ jabatan: 'Kepala Sekolah', nama: s.kepsek || (olehKepsek ? pencetak : null), nip: s.nip_kepsek, ttdUrl: s.ttd_kepsek_url });
  return items;
}

export function TtdRow({ items, kota, tanggal }: { items: TtdItem[]; kota?: string | null; tanggal: string }) {
  return (
    <div className="ttd-row">
      {items.map((it, i) => (
        <div className="ttd-box" key={i}>
          <div>{i === items.length - 1 ? `${kota ? kota + ', ' : ''}${tanggal}` : ' '}</div>
          <div>{it.jabatan}</div>
          <div className="ttd-space">{it.ttdUrl ? <img src={it.ttdUrl} alt="ttd" /> : null}</div>
          <div className="ttd-name">{it.nama || '(.................................)'}</div>
          {it.nip ? <div>NIP. {it.nip}</div> : null}
        </div>
      ))}
    </div>
  );
}
