import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { ambilSemua, getKelas } from '../lib/api';
import { useData } from '../lib/useData';
import { useAuth } from '../lib/auth';
import { useLocation } from '../lib/router';
import type { Nasabah, Sekolah } from '../lib/types';
import { cetak } from '../lib/print';
import { Alert, Button, Card, Checkbox, Empty, Field, Loading, PageHead, Seg, Select } from '../components/ui';
import { QRCode, isiQRBuku } from '../components/QRCode';
import { logoSekolah } from '../lib/logo';

export function KartuNasabah({ n, sekolah }: { n: Nasabah; sekolah: Sekolah }) {
  return (
    <div className="kartu">
      <div className="kartu-head">
        <img src={logoSekolah(sekolah)} alt="" />
        <div style={{ lineHeight: 1.15 }}>
          <div style={{ fontWeight: 800, fontSize: '8pt', fontFamily: 'var(--font-head)' }}>{sekolah.nama.toUpperCase()}</div>
          <div style={{ fontSize: '6pt' }}>KARTU TABUNGAN SISWA</div>
        </div>
      </div>
      <div className="kartu-gold" />
      <div className="kartu-body">
        <div style={{ flex: 1, minWidth: 0, lineHeight: 1.3 }}>
          <div style={{ fontWeight: 800, fontSize: '9.5pt', fontFamily: 'var(--font-head)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.nama}</div>
          <div style={{ fontSize: '7pt' }}>Kelas: {n.kelas_nama || '-'}</div>
          <div style={{ fontSize: '7pt' }}>NIS: {n.nis || '-'}</div>
          <div style={{ fontSize: '8pt', fontFamily: 'monospace', fontWeight: 700, marginTop: '1.5mm' }}>{n.no_rekening}</div>
          <div style={{ fontSize: '5.5pt', marginTop: '1.5mm', color: '#475569' }}>Tunjukkan kartu ini saat menabung</div>
        </div>
        <QRCode value={isiQRBuku(n.qr_token)} size="24mm" />
      </div>
    </div>
  );
}

export function LembarKartu({ list, sekolah }: { list: Nasabah[]; sekolah: Sekolah }) {
  const pages: Nasabah[][] = [];
  for (let i = 0; i < list.length; i += 10) pages.push(list.slice(i, i + 10));
  return (
    <>
      {pages.map((p, i) => (
        <div key={i} className={'sheet' + (i < pages.length - 1 ? ' page-break' : '')} style={{ width: '190mm', display: 'grid', gridTemplateColumns: 'repeat(2, 85.6mm)', gap: '4mm 8mm', justifyContent: 'center', alignContent: 'start' }}>
          {p.map((n) => <KartuNasabah key={n.id} n={n} sekolah={sekolah} />)}
        </div>
      ))}
    </>
  );
}

/** Stiker kecil QR untuk ditempel di sampul buku tabungan cetak sekolah (24 per A4: 3 kolom × 8 baris). */
export function StikerBuku({ n, sekolah }: { n: Nasabah; sekolah: Sekolah }) {
  return (
    <div className="stiker">
      <QRCode value={isiQRBuku(n.qr_token)} size="24mm" />
      <div style={{ flex: 1, minWidth: 0, lineHeight: 1.25 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1.2mm' }}>
          <img src={logoSekolah(sekolah)} alt="" style={{ width: '4.5mm', height: '4.5mm', objectFit: 'contain' }} />
          <span style={{ fontSize: '5.5pt', fontWeight: 700 }}>{sekolah.nama.toUpperCase()}</span>
        </div>
        <div style={{ fontWeight: 800, fontSize: '8pt', marginTop: '1mm', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{n.nama}</div>
        <div style={{ fontSize: '6.5pt' }}>{n.kelas_nama || '-'}</div>
        <div style={{ fontSize: '6.5pt', fontFamily: 'monospace', fontWeight: 700 }}>{n.no_rekening}</div>
      </div>
    </div>
  );
}

export function LembarStiker({ list, sekolah }: { list: Nasabah[]; sekolah: Sekolah }) {
  const pages: Nasabah[][] = [];
  for (let i = 0; i < list.length; i += 24) pages.push(list.slice(i, i + 24));
  return (
    <>
      {pages.map((p, i) => (
        <div key={i} className={'sheet' + (i < pages.length - 1 ? ' page-break' : '')} style={{ width: '192mm', display: 'grid', gridTemplateColumns: 'repeat(3, 64mm)', gridAutoRows: '33.9mm', alignContent: 'start' }}>
          {p.map((n) => <StikerBuku key={n.id} n={n} sekolah={sekolah} />)}
        </div>
      ))}
    </>
  );
}

export function KartuPage() {
  const { sekolah } = useAuth();
  const loc = useLocation();
  const ids = loc.query.get('ids');
  const kelas = useData(() => getKelas(), []);
  const [kelasId, setKelasId] = useState('');
  const [pilih, setPilih] = useState<Record<string, boolean>>({});
  const [jenis, setJenis] = useState<'kartu' | 'stiker'>(() => (loc.query.get('jenis') === 'stiker' ? 'stiker' : 'kartu'));
  const perLembar = jenis === 'stiker' ? 24 : 10;
  const Lembar = jenis === 'stiker' ? LembarStiker : LembarKartu;
  const list = useData(async () => {
    if (ids) return ambilSemua<Nasabah>((a, b) => supabase.from('v_nasabah').select('*').in('id', ids.split(',')).order('nama').range(a, b));
    if (!kelasId) return [] as Nasabah[];
    return ambilSemua<Nasabah>((a, b) => supabase.from('v_nasabah').select('*').eq('kelas_id', kelasId).eq('status', 'aktif').order('nama').range(a, b));
  }, [ids, kelasId]);

  useEffect(() => setPilih(Object.fromEntries((list.data || []).map((n) => [n.id, true]))), [list.data]);
  const terpilih = useMemo(() => (list.data || []).filter((n) => pilih[n.id] && n.rekening_id), [list.data, pilih]);

  return (
    <>
      <PageHead
        title="Kartu & Stiker QR"
        desc={jenis === 'stiker' ? 'Stiker QR (64 × 34 mm) untuk ditempel di sampul buku tabungan cetak sekolah, agar buku bisa di-scan. 24 stiker per lembar A4 — cetak di kertas stiker A4 polos lalu gunting.' : 'Kartu ukuran ATM (85,6 × 54 mm) berisi QR untuk scan cepat. 10 kartu per lembar A4.'}
        actions={<Button icon="printer" disabled={!terpilih.length} onClick={() => void cetak(<Lembar list={terpilih} sekolah={sekolah} />, { size: 'A4', margin: jenis === 'stiker' ? '10mm 9mm' : '10mm', title: jenis === 'stiker' ? 'Stiker-QR-Buku' : 'Kartu-Nasabah' })} id="btn-cetak-kartu">Cetak {terpilih.length} {jenis}</Button>}
      />
      <div className="mb-2"><Seg value={jenis} onChange={setJenis} items={[{ value: 'kartu', label: 'Kartu nasabah' }, { value: 'stiker', label: 'Stiker QR untuk buku' }]} /></div>
      {!ids ? (
        <Card>
          <Field label="Kelas"><Select value={kelasId} onChange={setKelasId} placeholder="- pilih kelas -" options={(kelas.data || []).map((k) => ({ value: k.id, label: k.nama }))} id="kartu-kelas" /></Field>
        </Card>
      ) : <Alert tone="info">Mencetak kartu untuk nasabah terpilih. <a href="#/kartu">Pilih per kelas</a></Alert>}
      {list.loading && !list.data ? <Loading /> : null}
      {list.data && list.data.length ? (
        <div className="grid grid-12 mt-2">
          <Card noBody title={`${terpilih.length} dari ${list.data.length} dipilih`}>
            {list.data.map((n) => (
              <div key={n.id} className="search-item"><Checkbox checked={!!pilih[n.id]} onChange={(v) => setPilih({ ...pilih, [n.id]: v })} label={n.nama} /></div>
            ))}
          </Card>
          <div className="print-preview">
            <div className="sheet" style={{ width: '210mm', padding: '10mm' }}>
              <Lembar list={terpilih.slice(0, perLembar)} sekolah={sekolah} />
            </div>
            {terpilih.length > perLembar ? <div className="small muted center">Pratinjau {perLembar} {jenis} pertama dari {terpilih.length}</div> : null}
          </div>
        </div>
      ) : list.data && (kelasId || ids) ? <Empty text="Tidak ada nasabah" /> : null}
    </>
  );
}
