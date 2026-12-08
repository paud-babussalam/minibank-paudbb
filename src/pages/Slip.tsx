import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { ambilSemua, getKelas } from '../lib/api';
import { useData } from '../lib/useData';
import { useAuth } from '../lib/auth';
import type { Nasabah, Sekolah } from '../lib/types';
import { cetak } from '../lib/print';
import { logoSekolah } from '../lib/logo';
import { Alert, Button, Card, Checkbox, Empty, Field, Loading, PageHead, Select } from '../components/ui';
import { QRCode, isiQRBuku } from '../components/QRCode';

/** Satu slip setoran: bagian atas disimpan guru (di-scan saat mencatat), bagian bawah disobek untuk wali */
export function SlipSetoran({ n, s }: { n: Nasabah; s: Sekolah }) {
  const garis = { borderBottom: '0.25mm dotted #555', flex: 1, minWidth: '10mm' };
  return (
    <div className="slip">
      <div className="slip-atas">
        <div className="slip-head">
          <img src={logoSekolah(s)} alt="" />
          <div style={{ flex: 1, lineHeight: 1.15 }}>
            <div style={{ fontWeight: 800, fontSize: '8pt' }}>{s.nama.toUpperCase()}</div>
            <div style={{ fontSize: '7.5pt', fontWeight: 700, color: '#1d4489' }}>SLIP SETORAN TABUNGAN</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '2.5mm' }}>
          <div style={{ flex: 1, minWidth: 0, fontSize: '8pt', lineHeight: 1.55 }}>
            <div style={{ fontWeight: 800, fontSize: '9.5pt', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{n.nama}</div>
            <div>{n.kelas_nama || '-'} · <span style={{ fontFamily: 'monospace' }}>{n.no_rekening}</span></div>
            <div style={{ display: 'flex', gap: '1mm', alignItems: 'flex-end' }}>Tanggal <span style={garis} /></div>
            <div style={{ display: 'flex', gap: '1mm', alignItems: 'flex-end', fontWeight: 700, fontSize: '9pt' }}>Rp <span style={{ ...garis, borderBottomWidth: '0.35mm' }} /></div>
          </div>
          <div style={{ textAlign: 'center' }}>
            <QRCode value={isiQRBuku(n.qr_token)} size="19mm" />
          </div>
        </div>
        <div style={{ display: 'flex', gap: '3mm', fontSize: '7pt', marginTop: '1.2mm' }}>
          <div style={{ flex: 1, display: 'flex', gap: '1mm', alignItems: 'flex-end' }}>Paraf wali <span style={garis} /></div>
          <div style={{ flex: 1, display: 'flex', gap: '1mm', alignItems: 'flex-end' }}>Paraf guru <span style={garis} /></div>
        </div>
      </div>
      <div className="slip-potong">✂ potong — bagian bawah untuk wali murid</div>
      <div className="slip-bawah">
        <div style={{ fontWeight: 700, fontSize: '7pt', color: '#1d4489' }}>BUKTI TITIP TABUNGAN · {s.nama}</div>
        <div style={{ fontSize: '7.5pt', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{n.nama} · {n.no_rekening}</div>
        <div style={{ display: 'flex', gap: '2mm', fontSize: '7.5pt', marginTop: '0.8mm' }}>
          <div style={{ flex: 1, display: 'flex', gap: '1mm', alignItems: 'flex-end' }}>Tgl <span style={garis} /></div>
          <div style={{ flex: 1.3, display: 'flex', gap: '1mm', alignItems: 'flex-end', fontWeight: 700 }}>Rp <span style={garis} /></div>
          <div style={{ flex: 1, display: 'flex', gap: '1mm', alignItems: 'flex-end' }}>Paraf guru <span style={garis} /></div>
        </div>
      </div>
    </div>
  );
}

export function LembarSlip({ list, s }: { list: Nasabah[]; s: Sekolah }) {
  const pages: Nasabah[][] = [];
  for (let i = 0; i < list.length; i += 8) pages.push(list.slice(i, i + 8));
  return (
    <>
      {pages.map((p, i) => (
        <div key={i} className={'sheet slip-grid' + (i < pages.length - 1 ? ' page-break' : '')}>
          {p.map((n, j) => <SlipSetoran key={n.id + '-' + j} n={n} s={s} />)}
        </div>
      ))}
    </>
  );
}

export function SlipPage() {
  const { sekolah } = useAuth();
  const kelas = useData(() => getKelas(), []);
  const [kelasId, setKelasId] = useState('');
  const [rangkap, setRangkap] = useState('4');
  const [pilih, setPilih] = useState<Record<string, boolean>>({});
  const list = useData(async () => {
    let b = supabase.from('v_nasabah').select('*').eq('status', 'aktif').eq('status_rekening', 'aktif');
    if (kelasId) b = b.eq('kelas_id', kelasId);
    return ambilSemua<Nasabah>((a, z) => b.order('kelas_nama').order('nama').range(a, z));
  }, [kelasId]);
  useEffect(() => setPilih(Object.fromEntries((list.data || []).map((n) => [n.id, true]))), [list.data]);
  const terpilih = useMemo(() => (list.data || []).filter((n) => pilih[n.id]), [list.data, pilih]);
  const jumlah = Math.max(1, parseInt(rangkap, 10) || 1);
  // urutkan per siswa: slip siswa yang sama berdampingan agar mudah dibagikan
  const daftarCetak = useMemo(() => terpilih.flatMap((n) => Array.from({ length: jumlah }, () => n)), [terpilih, jumlah]);
  const halaman = Math.ceil(daftarCetak.length / 8);

  return (
    <>
      <PageHead
        title="Slip Setoran ber-QR"
        desc="Bagikan slip ke wali. Saat menitip uang, wali menulis tanggal & nominal; guru memaraf dan menyobek bukti titip untuk wali. Saat mencatat, guru cukup scan QR slip."
        actions={<Button icon="printer" disabled={!daftarCetak.length} onClick={() => void cetak(<LembarSlip list={daftarCetak} s={sekolah} />, { size: 'A4', margin: '8mm', title: 'Slip-Setoran' })} id="btn-cetak-slip">Cetak {daftarCetak.length} slip ({halaman} lembar A4)</Button>}
      />
      <Card>
        <div className="form-grid">
          <Field label="Kelas"><Select value={kelasId} onChange={setKelasId} placeholder="Semua kelas" options={(kelas.data || []).map((k) => ({ value: k.id, label: k.nama }))} id="slip-kelas" /></Field>
          <Field label="Jumlah slip per siswa" hint="Mis. 4 slip = persediaan 4 kali menabung">
            <Select value={rangkap} onChange={setRangkap} options={['1', '2', '4', '8'].map((v) => ({ value: v, label: v + ' slip' }))} id="slip-rangkap" />
          </Field>
        </div>
        <div className="mt-2"><Alert tone="info">Alur: wali memasukkan uang + slip ke kantong tabungan → guru memaraf & menyobek bukti titip untuk wali → saat senggang buka <b>Scan Buku Tabungan</b> (mode beruntun), scan QR slip, ketik nominal, Enter. Simpan slip sebagai arsip.</Alert></div>
      </Card>
      {list.loading && !list.data ? <Loading /> : null}
      {list.data && !list.data.length ? <Empty text="Tidak ada siswa aktif" /> : null}
      {list.data && list.data.length ? (
        <div className="grid grid-12 mt-2">
          <Card noBody title={`${terpilih.length} dari ${list.data.length} siswa`} actions={<><Button size="sm" variant="ghost" onClick={() => setPilih(Object.fromEntries((list.data || []).map((n) => [n.id, true])))}>Semua</Button><Button size="sm" variant="ghost" onClick={() => setPilih({})}>Kosong</Button></>}>
            <div style={{ maxHeight: 460, overflowY: 'auto' }}>
              {list.data.map((n) => (
                <div key={n.id} className="search-item"><Checkbox checked={!!pilih[n.id]} onChange={(v) => setPilih({ ...pilih, [n.id]: v })} label={<span>{n.nama} <span className="xs muted">{n.kelas_nama}</span></span>} /></div>
              ))}
            </div>
          </Card>
          <div>
            <div className="small bold mb-1">Pratinjau lembar pertama</div>
            <div className="print-preview">
              <div className="sheet" style={{ width: '210mm', padding: '8mm' }}>
                <LembarSlip list={daftarCetak.slice(0, 8)} s={sekolah} />
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
