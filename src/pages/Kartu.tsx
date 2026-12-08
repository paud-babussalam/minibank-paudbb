import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { ambilSemua, getKelas } from '../lib/api';
import { useData } from '../lib/useData';
import { useAuth } from '../lib/auth';
import { useLocation } from '../lib/router';
import type { Nasabah, Sekolah } from '../lib/types';
import { cetak } from '../lib/print';
import { Alert, Button, Card, Checkbox, Empty, Field, Loading, PageHead, Select } from '../components/ui';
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

export function KartuPage() {
  const { sekolah } = useAuth();
  const loc = useLocation();
  const ids = loc.query.get('ids');
  const kelas = useData(() => getKelas(), []);
  const [kelasId, setKelasId] = useState('');
  const [pilih, setPilih] = useState<Record<string, boolean>>({});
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
        title="Kartu Nasabah"
        desc="Kartu ukuran ATM (85,6 × 54 mm) berisi QR untuk scan cepat. 10 kartu per lembar A4."
        actions={<Button icon="printer" disabled={!terpilih.length} onClick={() => void cetak(<LembarKartu list={terpilih} sekolah={sekolah} />, { size: 'A4', margin: '10mm', title: 'Kartu-Nasabah' })} id="btn-cetak-kartu">Cetak {terpilih.length} kartu</Button>}
      />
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
              <LembarKartu list={terpilih.slice(0, 10)} sekolah={sekolah} />
            </div>
            {terpilih.length > 10 ? <div className="small muted center">Pratinjau 10 kartu pertama dari {terpilih.length}</div> : null}
          </div>
        </div>
      ) : list.data && (kelasId || ids) ? <Empty text="Tidak ada nasabah" /> : null}
    </>
  );
}
