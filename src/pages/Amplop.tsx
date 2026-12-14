import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { ambilSemua, getKelas, getTahunAktif, rpc, run } from '../lib/api';
import { useData } from '../lib/useData';
import { useAuth } from '../lib/auth';
import { rupiah, angka, tanggal, terbilang, isoDate, errMsg, BULAN_PENDEK, tanggalWaktu, hitungPotongan, fmtPersen } from '../lib/format';
import { toast } from '../lib/toast';
import type { Sekolah, Transaksi } from '../lib/types';
import { cetak, UKURAN_AMPLOP } from '../lib/print';
import { Alert, Badge, Button, Card, Checkbox, Empty, Field, Input, Loading, PageHead, Select, Tabs, Textarea } from '../components/ui';
import { QRCode, urlPortal } from '../components/QRCode';
import { Kop, TtdRow } from '../print/Kop';

export interface RekapRow {
  nasabah_id: string;
  rekening_id: string;
  nis: string | null;
  nama: string;
  jk: string | null;
  kelas_id: string | null;
  kelas_nama: string | null;
  nama_wali: string | null;
  hp_wali: string | null;
  no_rekening: string;
  qr_token: string;
  status: string;
  saldo_awal: number;
  setor: number;
  tarik: number;
  saldo_akhir: number;
  jumlah_trx: number;
}

interface Opsi { periode: string; dari: string; sampai: string; pesan: string; w: number; h: number; urlPortal: string; potongan: boolean; persen: number; namaPot: string; bebas: Set<string> }

/** Potongan jasa pengelola bila seluruh saldo diambil saat pembagian */
function potDari(o: Opsi, r: { saldo_akhir: number; rekening_id: string }): number {
  return o.potongan && !o.bebas.has(r.rekening_id) ? hitungPotongan(Number(r.saldo_akhir), o.persen, true) : 0;
}

function Amplop({ r, s, o }: { r: RekapRow; s: Sekolah; o: Opsi }) {
  const besar = o.h >= 140;
  return (
    <div className="sheet amplop" style={{ width: o.w + 'mm', height: o.h + 'mm', padding: besar ? '10mm 14mm' : '5mm 9mm 5mm 9mm' }}>
      <Kop sekolah={s} kecil={!besar} />
      <div style={{ flex: 1, display: 'flex', gap: '6mm', alignItems: 'stretch', fontFamily: "'Times New Roman', Times, serif", color: '#000' }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', fontSize: besar ? '12pt' : '10pt', lineHeight: 1.35 }}>
          {o.periode ? <div style={{ fontSize: besar ? '10pt' : '8pt' }}>Perihal : Pembagian Buku Tabungan {o.periode}</div> : null}
          <div style={{ marginTop: '1.5mm' }}>Kepada Yth.</div>
          <div style={{ fontWeight: 700 }}>Wali Peserta Didik {s.nama}</div>
          <div>Ananda <b>{r.nama}</b>{r.kelas_nama ? ` — ${r.kelas_nama}` : ''}</div>
          <div>di</div>
          <div style={{ paddingLeft: '8mm' }}>Tempat</div>
        </div>
        <div className="amp-saldo-box" style={{ width: besar ? '62mm' : '52mm' }}>
          <div style={{ fontSize: '7pt', fontFamily: 'var(--font)' }}>No. Rek <b style={{ fontFamily: 'monospace' }}>{r.no_rekening}</b></div>
          {potDari(o, r) > 0 ? (
            <div className="amp-potongan">
              <div className="amp-per">Per {tanggal(o.sampai)}</div>
              <div><span>Saldo tabungan</span><span>{rupiah(r.saldo_akhir)}</span></div>
              <div><span>{o.namaPot} {fmtPersen(o.persen)}</span><span>- {rupiah(potDari(o, r))}</span></div>
              <div className="amp-terima-lbl">Uang yang diterima</div>
              <div className="amp-saldo">{rupiah(Number(r.saldo_akhir) - potDari(o, r))}</div>
            </div>
          ) : (
            <>
              <div style={{ fontSize: '7pt', fontFamily: 'var(--font)' }}>Saldo per {tanggal(o.sampai)}</div>
              <div className="amp-saldo">{rupiah(r.saldo_akhir)}</div>
            </>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: '2mm', marginTop: '1mm' }}>
            <QRCode value={urlPortal(r.no_rekening, o.urlPortal)} size={besar ? '17mm' : '13mm'} />
            <div style={{ fontSize: '6pt', fontFamily: 'var(--font)', lineHeight: 1.25 }}>Scan untuk cek saldo online (PIN dari sekolah)</div>
          </div>
        </div>
      </div>
      {o.pesan ? <div className="amp-msg" style={{ fontFamily: "'Times New Roman', Times, serif" }}>{o.pesan}</div> : null}
    </div>
  );
}

function Rincian({ r, s, o, bulanan }: { r: RekapRow; s: Sekolah; o: Opsi; bulanan: { bulan: string; setor: number; tarik: number }[] }) {
  return (
    <div className="sheet" style={{ width: '128mm' }}>
      <Kop sekolah={s} kecil />
      <div className="doc-title" style={{ fontSize: '11pt' }}>Rincian Tabungan{o.periode ? ' · ' + o.periode : ''}</div>
      <table style={{ fontSize: '9pt', width: '100%', marginBottom: '3mm' }}>
        <tbody>
          <tr><td style={{ width: '30mm' }}>Nama</td><td>: <b>{r.nama}</b></td></tr>
          <tr><td>Kelas</td><td>: {r.kelas_nama || '-'}</td></tr>
          <tr><td>No. Rekening</td><td>: {r.no_rekening}</td></tr>
          <tr><td>Periode</td><td>: {tanggal(o.dari)} s.d. {tanggal(o.sampai)}</td></tr>
        </tbody>
      </table>
      <table className="ptable">
        <tbody>
          <tr><td>Saldo awal ({tanggal(o.dari)})</td><td className="num">{rupiah(r.saldo_awal)}</td></tr>
          <tr><td>Total setoran ({angka(r.jumlah_trx)} transaksi)</td><td className="num">{rupiah(r.setor)}</td></tr>
          <tr><td>Total penarikan</td><td className="num">{rupiah(r.tarik)}</td></tr>
        </tbody>
        <tfoot>
          <tr><td>SALDO AKHIR ({tanggal(o.sampai)})</td><td className="num">{rupiah(r.saldo_akhir)}</td></tr>
          {potDari(o, r) > 0 ? (
            <>
              <tr><td style={{ fontWeight: 400 }}>{o.namaPot} {fmtPersen(o.persen)}</td><td className="num" style={{ fontWeight: 400 }}>- {rupiah(potDari(o, r))}</td></tr>
              <tr><td>DITERIMA</td><td className="num">{rupiah(Number(r.saldo_akhir) - potDari(o, r))}</td></tr>
            </>
          ) : null}
        </tfoot>
      </table>
      <div style={{ fontSize: '8pt', fontStyle: 'italic', margin: '1.5mm 0 3mm' }}>Terbilang: {terbilang(Number(r.saldo_akhir) - potDari(o, r))}</div>
      {bulanan.length ? (
        <table className="ptable">
          <thead><tr><th>Bulan</th><th className="num">Setoran</th><th className="num">Penarikan</th></tr></thead>
          <tbody>{bulanan.map((b) => <tr key={b.bulan}><td>{BULAN_PENDEK[Number(b.bulan.slice(5, 7)) - 1]} {b.bulan.slice(0, 4)}</td><td className="num">{angka(b.setor)}</td><td className="num">{angka(b.tarik)}</td></tr>)}</tbody>
        </table>
      ) : null}
      <div style={{ fontSize: '8.5pt', marginTop: '3mm', fontStyle: 'italic' }}>{o.pesan}</div>
      <TtdRow kota={s.kota} tanggal={tanggal(new Date())} items={[{ jabatan: 'Wali Murid' }, s.pengaturan.fitur.bendahara ? { jabatan: 'Bendahara', nama: s.bendahara, ttdUrl: s.ttd_bendahara_url } : { jabatan: 'Kepala Sekolah', nama: s.kepsek, nip: s.nip_kepsek, ttdUrl: s.ttd_kepsek_url }]} />
    </div>
  );
}

function Label({ r, s, kecil, o }: { r: RekapRow; s: Sekolah; kecil: boolean; o: Opsi }) {
  return (
    <div className="label-cell" style={{ height: kecil ? '33.9mm' : '42.3mm' }}>
      <div style={{ flex: 1, minWidth: 0, lineHeight: 1.25 }}>
        <div style={{ fontSize: '6.5pt', color: '#1d4489', fontWeight: 700 }}>{s.nama}</div>
        <div style={{ fontWeight: 800, fontSize: kecil ? '8.5pt' : '10pt', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.nama}</div>
        <div style={{ fontSize: '7pt' }}>{r.kelas_nama || '-'} · {r.no_rekening}</div>
        {potDari(o, r) > 0 ? (
          <>
            <div style={{ fontSize: '6.5pt', marginTop: '0.5mm' }}>Saldo {rupiah(r.saldo_akhir)} · jasa - {rupiah(potDari(o, r))}</div>
            <div style={{ fontSize: '6.5pt', fontWeight: 700 }}>Diterima</div>
            <div style={{ fontWeight: 800, fontSize: kecil ? '10pt' : '12pt', lineHeight: 1.1 }}>{rupiah(Number(r.saldo_akhir) - potDari(o, r))}</div>
          </>
        ) : <div style={{ fontWeight: 800, fontSize: kecil ? '9pt' : '11pt', marginTop: '1mm' }}>{rupiah(r.saldo_akhir)}</div>}
      </div>
    </div>
  );
}

export function AmplopPage() {
  const { sekolah, profile } = useAuth();
  const p = sekolah.pengaturan;
  const kelas = useData(() => getKelas(), []);
  const tahun = useData(() => getTahunAktif(), []);
  const [tab, setTab] = useState<'amplop' | 'rincian' | 'label' | 'terima' | 'status'>('amplop');
  const [kelasId, setKelasId] = useState('');
  const [status, setStatus] = useState('aktif');
  const [periode, setPeriode] = useState(p.periode_pembagian || '');
  const [dari, setDari] = useState('');
  const [sampai, setSampai] = useState(isoDate());
  const [pesan, setPesan] = useState(p.pesan_amplop);
  const [ukuran, setUkuran] = useState(p.ukuran_amplop || 'DL');
  const [kw, setKw] = useState(String(p.amplop_kustom.lebar));
  const [kh, setKh] = useState(String(p.amplop_kustom.tinggi));
  const [labelKecil, setLabelKecil] = useState(false);
  const potAktif = !!p.fitur.potongan && Number(p.potongan_persen) > 0;
  const [tampilPot, setTampilPot] = useState(true);
  // Rekening yang bebas potongan (aturan kelas / pengecualian nasabah)
  const bebasPot = useData(async () => (potAktif ? (await ambilSemua<{ rekening_id: string }>((a, b) => supabase.from('v_nasabah').select('rekening_id').eq('bebas_potongan', true).range(a, b))).map((x) => x.rekening_id) : []), [potAktif]);
  const setBebas = useMemo(() => new Set(bebasPot.data || []), [bebasPot.data]);
  const [pilih, setPilih] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (tahun.data && !dari) {
      setDari(tahun.data.mulai);
      if (!periode) setPeriode(`Tahun Ajaran ${tahun.data.nama}`);
    } else if (tahun.loading === false && !tahun.data && !dari) setDari(isoDate().slice(0, 4) + '-01-01');
  }, [tahun.data, tahun.loading, dari, periode]);

  const rekap = useData(async () => (dari ? rpc<RekapRow[]>('fn_rekap_nasabah', { p_dari: dari, p_sampai: sampai, p_kelas: kelasId || null, p_status: status || null }) : []), [dari, sampai, kelasId, status]);
  useEffect(() => setPilih(Object.fromEntries((rekap.data || []).map((r) => [r.nasabah_id, true]))), [rekap.data]);
  const terpilih = useMemo(() => (rekap.data || []).filter((r) => pilih[r.nasabah_id]), [rekap.data, pilih]);

  const ukr = UKURAN_AMPLOP[ukuran] || UKURAN_AMPLOP.DL;
  const w = ukuran === 'KUSTOM' ? Number(kw) || 220 : ukr.w;
  const h = ukuran === 'KUSTOM' ? Number(kh) || 110 : ukr.h;
  const opsi: Opsi = { periode, dari, sampai, pesan, w, h, urlPortal: p.url_portal, potongan: potAktif && tampilPot, persen: Number(p.potongan_persen) || 0, namaPot: p.potongan_nama || 'Jasa pengelola', bebas: setBebas };

  const cetakAmplop = () =>
    cetak(<>{terpilih.map((r, i) => <div key={r.nasabah_id} className={i < terpilih.length - 1 ? 'page-break' : ''}><Amplop r={r} s={sekolah} o={opsi} /></div>)}</>, { size: `${w}mm ${h}mm`, margin: '0', title: 'Amplop-Tabungan' });

  const cetakRincian = async () => {
    try {
      const ids = terpilih.map((r) => r.rekening_id);
      const trx: Transaksi[] = [];
      for (let i = 0; i < ids.length; i += 100) {
        const part = ids.slice(i, i + 100);
        trx.push(...(await ambilSemua<Transaksi>((a, b) => supabase.from('v_transaksi').select('rekening_id,tanggal,kredit,debit').eq('status', 'sukses').in('rekening_id', part).gte('tanggal', dari).lte('tanggal', sampai).range(a, b))));
      }
      const per = new Map<string, Map<string, { setor: number; tarik: number }>>();
      for (const t of trx) {
        const m = per.get(t.rekening_id) || new Map();
        const k = t.tanggal.slice(0, 7);
        const v = m.get(k) || { setor: 0, tarik: 0 };
        v.setor += Number(t.kredit);
        v.tarik += Number(t.debit);
        m.set(k, v);
        per.set(t.rekening_id, m);
      }
      await cetak(
        <>{terpilih.map((r, i) => {
          const m = per.get(r.rekening_id) || new Map<string, { setor: number; tarik: number }>();
          const bulanan = Array.from(m.entries()).sort(([a], [b]) => a.localeCompare(b)).slice(-12).map(([bulan, v]) => ({ bulan, ...v }));
          return <div key={r.nasabah_id} className={i < terpilih.length - 1 ? 'page-break' : ''}><Rincian r={r} s={sekolah} o={opsi} bulanan={bulanan} /></div>;
        })}</>,
        { size: 'A5', margin: '10mm', title: 'Rincian-Tabungan' },
      );
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const cetakLabel = () => {
    const per = labelKecil ? 24 : 12;
    const pages: RekapRow[][] = [];
    for (let i = 0; i < terpilih.length; i += per) pages.push(terpilih.slice(i, i + per));
    return cetak(
      <>{pages.map((pg, i) => (
        <div key={i} className={'sheet label-grid' + (i < pages.length - 1 ? ' page-break' : '')} style={{ width: '200mm', gridTemplateColumns: labelKecil ? 'repeat(3, 63.5mm)' : 'repeat(2, 99.1mm)', columnGap: labelKecil ? '2.5mm' : '1.8mm', justifyContent: 'center' }}>
          {pg.map((r) => <Label key={r.nasabah_id} r={r} s={sekolah} kecil={labelKecil} o={opsi} />)}
        </div>
      ))}</>,
      { size: 'A4', margin: labelKecil ? '13mm 5mm' : '12mm 5mm', title: 'Label-Tabungan' },
    );
  };

  const cetakTandaTerima = () => {
    const grup = new Map<string, RekapRow[]>();
    terpilih.forEach((r) => grup.set(r.kelas_nama || 'Tanpa kelas', [...(grup.get(r.kelas_nama || 'Tanpa kelas') || []), r]));
    const entries = Array.from(grup.entries());
    return cetak(
      <>{entries.map(([k, rows], gi) => (
        <div key={k} className={'sheet' + (gi < entries.length - 1 ? ' page-break' : '')} style={{ width: '190mm' }}>
          <Kop sekolah={sekolah} />
          <div className="doc-title">Daftar Tanda Terima Buku Tabungan</div>
          <div className="doc-sub">Kelas {k}{periode ? ' · ' + periode : ''} · Saldo per {tanggal(sampai)}</div>
          <table className="ptable">
            <thead><tr><th style={{ width: '8mm' }}>No</th><th>Nama Siswa</th><th>No. Rekening</th><th className="num">Saldo</th>{opsi.potongan ? <><th className="num">{opsi.namaPot} {fmtPersen(opsi.persen)}</th><th className="num">Diterima</th></> : null}<th colSpan={2} style={{ width: '50mm' }}>Tanda Tangan Wali</th></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.nasabah_id} style={{ height: '10mm' }}>
                  <td style={{ textAlign: 'center' }}>{i + 1}</td><td>{r.nama}</td><td>{r.no_rekening}</td><td className="num">{rupiah(r.saldo_akhir)}</td>
                  {opsi.potongan ? <><td className="num">{rupiah(potDari(opsi, r))}</td><td className="num" style={{ fontWeight: 700 }}>{rupiah(Number(r.saldo_akhir) - potDari(opsi, r))}</td></> : null}
                  <td style={{ width: '25mm', verticalAlign: 'top', fontSize: '7pt' }}>{i % 2 === 0 ? `${i + 1}.` : ''}</td>
                  <td style={{ width: '25mm', verticalAlign: 'top', fontSize: '7pt' }}>{i % 2 === 1 ? `${i + 1}.` : ''}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td colSpan={3}>JUMLAH ({rows.length} siswa)</td><td className="num">{rupiah(rows.reduce((a, r) => a + Number(r.saldo_akhir), 0))}</td>{opsi.potongan ? <><td className="num">{rupiah(rows.reduce((a, r) => a + potDari(opsi, r), 0))}</td><td className="num">{rupiah(rows.reduce((a, r) => a + Number(r.saldo_akhir) - potDari(opsi, r), 0))}</td></> : null}<td colSpan={2} /></tr></tfoot>
          </table>
          <TtdRow kota={sekolah.kota} tanggal={tanggal(new Date())} items={[{ jabatan: 'Wali Kelas', nama: kelas.data?.find((x) => x.nama === k)?.wali_kelas }, { jabatan: 'Petugas', nama: profile?.nama }]} />
        </div>
      ))}</>,
      { size: 'A4', title: 'Tanda-Terima-Buku-Tabungan' },
    );
  };

  const catatPembagian = async () => {
    if (!periode.trim()) return toast.error('Isi nama periode pembagian terlebih dahulu.');
    try {
      const n = await rpc<number>('fn_catat_pembagian', { p_rekening: terpilih.map((r) => r.rekening_id), p_periode: periode.trim() });
      toast.success(`${n} buku dicatat untuk periode "${periode.trim()}"`);
      setTab('status');
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <>
      <PageHead title="Amplop & Pembagian Buku" desc="Cetak amplop, lembar rincian, label, dan daftar tanda terima saat pembagian buku tabungan." />
      <Card>
        <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
          <Field label="Kelas"><Select value={kelasId} onChange={setKelasId} placeholder="Semua kelas" options={(kelas.data || []).map((k) => ({ value: k.id, label: k.nama }))} id="amp-kelas" /></Field>
          <Field label="Status siswa"><Select value={status} onChange={setStatus} placeholder="Semua" options={[{ value: 'aktif', label: 'Aktif' }, { value: 'lulus', label: 'Lulus' }]} /></Field>
          <Field label="Nama periode"><Input value={periode} onChange={setPeriode} placeholder="mis. Semester 1 2026/2027" id="amp-periode" /></Field>
          <Field label="Rincian dari"><Input type="date" value={dari} onChange={setDari} /></Field>
          <Field label="Saldo per tanggal"><Input type="date" value={sampai} onChange={setSampai} /></Field>
        </div>
        {potAktif ? (
          <div className="mt-2" id="amp-potongan">
            <Checkbox checked={tampilPot} onChange={setTampilPot} label={<span>Tampilkan potongan {p.potongan_nama || 'jasa pengelola'} {fmtPersen(Number(p.potongan_persen))} dan uang yang <b>diterima</b> (untuk pembagian akhir tahun, saat seluruh saldo diambil)</span>} />
          </div>
        ) : null}
      </Card>
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: 'amplop', label: 'Amplop' },
          { value: 'rincian', label: 'Lembar Rincian' },
          { value: 'label', label: 'Label Stiker' },
          { value: 'terima', label: 'Tanda Terima' },
          { value: 'status', label: 'Status Pembagian' },
        ]}
      />
      {tab === 'status' ? <StatusPembagian periode={periode.trim()} /> : (
        <div className="grid grid-12">
          <div className="stack">
            {tab === 'amplop' ? (
              <Card title="Opsi amplop">
                <div className="stack">
                  <Field label="Ukuran amplop"><Select value={ukuran} onChange={setUkuran} options={Object.entries(UKURAN_AMPLOP).map(([v, u]) => ({ value: v, label: u.label }))} id="amp-ukuran" /></Field>
                  {ukuran === 'KUSTOM' ? (
                    <div className="form-grid">
                      <Field label="Lebar (mm)"><Input value={kw} onChange={setKw} inputMode="numeric" /></Field>
                      <Field label="Tinggi (mm)"><Input value={kh} onChange={setKh} inputMode="numeric" /></Field>
                    </div>
                  ) : null}
                  <Field label="Pesan / ucapan"><Textarea value={pesan} onChange={setPesan} rows={3} /></Field>
                  <div className="xs muted">Pada dialog cetak, pilih ukuran kertas yang sama dengan amplop dan atur printer ke "Envelope". Satu amplop per halaman.</div>
                </div>
              </Card>
            ) : null}
            {tab === 'label' ? (
              <Card title="Opsi label">
                <Checkbox checked={labelKecil} onChange={setLabelKecil} label="Label kecil 24 per A4 (63,5 × 33,9 mm). Tanpa centang: 12 per A4 (99,1 × 42,3 mm)." />
              </Card>
            ) : null}
            {tab === 'terima' ? (
              <Card title="Pencatatan">
                <div className="stack small">
                  <div>Cetak daftar tanda terima per kelas, lalu catat pembagian agar status "diterima" dapat ditandai di tab <b>Status Pembagian</b>.</div>
                  <Button variant="secondary" icon="check" disabled={!terpilih.length} onClick={() => void catatPembagian()} id="btn-catat-pembagian">Catat pembagian {terpilih.length} buku</Button>
                </div>
              </Card>
            ) : null}
            <Card noBody title={`${terpilih.length} dari ${rekap.data?.length || 0} siswa`} actions={
              <>
                <Button size="sm" variant="ghost" onClick={() => setPilih(Object.fromEntries((rekap.data || []).map((r) => [r.nasabah_id, true])))}>Semua</Button>
                <Button size="sm" variant="ghost" onClick={() => setPilih({})}>Kosong</Button>
              </>
            }>
              {rekap.loading && !rekap.data ? <Loading /> : null}
              {rekap.data && !rekap.data.length ? <Empty text="Tidak ada siswa" /> : null}
              <div style={{ maxHeight: 360, overflowY: 'auto' }}>
                {(rekap.data || []).map((r) => (
                  <div key={r.nasabah_id} className="search-item">
                    <Checkbox checked={!!pilih[r.nasabah_id]} onChange={(v) => setPilih({ ...pilih, [r.nasabah_id]: v })} label={<span>{r.nama} <span className="xs muted">{r.kelas_nama}</span></span>} />
                    <span className="grow" />
                    <span className="small bold">{rupiah(r.saldo_akhir)}</span>
                  </div>
                ))}
              </div>
            </Card>
            <Button
              size="lg"
              icon="printer"
              disabled={!terpilih.length}
              id="btn-cetak-amplop"
              onClick={() => void (tab === 'amplop' ? cetakAmplop() : tab === 'rincian' ? cetakRincian() : tab === 'label' ? cetakLabel() : cetakTandaTerima())}
            >
              Cetak {tab === 'amplop' ? 'amplop' : tab === 'rincian' ? 'rincian' : tab === 'label' ? 'label' : 'tanda terima'} ({terpilih.length})
            </Button>
          </div>
          <div>
            <div className="small bold mb-1">Pratinjau</div>
            <div className="print-preview">
              {terpilih[0] ? (
                tab === 'amplop' ? <Amplop r={terpilih[0]} s={sekolah} o={opsi} />
                  : tab === 'rincian' ? <div className="sheet" style={{ width: '148mm', padding: '10mm' }}><Rincian r={terpilih[0]} s={sekolah} o={opsi} bulanan={[]} /></div>
                  : tab === 'label' ? (
                    <div className="sheet label-grid" style={{ width: '210mm', padding: '12mm 5mm', gridTemplateColumns: labelKecil ? 'repeat(3, 63.5mm)' : 'repeat(2, 99.1mm)', justifyContent: 'center' }}>
                      {terpilih.slice(0, labelKecil ? 9 : 6).map((r) => <Label key={r.nasabah_id} r={r} s={sekolah} kecil={labelKecil} o={opsi} />)}
                    </div>
                  ) : <Alert tone="info">Daftar tanda terima dicetak per kelas di kertas A4 dengan kolom tanda tangan wali murid.</Alert>
              ) : <Empty text="Pilih minimal satu siswa" />}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

interface Pembagian { id: string; rekening_id: string; periode: string; saldo: number; diterima: boolean; diterima_oleh: string | null; diterima_pada: string | null }

function StatusPembagian({ periode }: { periode: string }) {
  const [per, setPer] = useState(periode);
  const daftarPeriode = useData(async () => {
    const rows = await run<{ periode: string }[]>(supabase.from('pembagian_buku').select('periode').order('created_at', { ascending: false }).limit(1000));
    return Array.from(new Set(rows.map((r) => r.periode)));
  }, []);
  useEffect(() => {
    if (!per && daftarPeriode.data?.length) setPer(daftarPeriode.data[0]);
  }, [daftarPeriode.data, per]);
  const list = useData(async () => {
    if (!per) return [] as (Pembagian & { nama: string; kelas: string | null; no_rekening: string })[];
    const rows = await ambilSemua<Pembagian>((a, b) => supabase.from('pembagian_buku').select('*').eq('periode', per).range(a, b));
    if (!rows.length) return [];
    const ns = await ambilSemua<{ rekening_id: string; nama: string; kelas_nama: string | null; no_rekening: string; urut: string }>((a, b) => supabase.from('v_nasabah').select('rekening_id,nama,kelas_nama,no_rekening,urut').in('rekening_id', rows.map((r) => r.rekening_id)).range(a, b));
    const m = new Map(ns.map((x) => [x.rekening_id, x]));
    return rows.map((r) => ({ ...r, nama: m.get(r.rekening_id)?.nama || '-', kelas: m.get(r.rekening_id)?.kelas_nama || null, no_rekening: m.get(r.rekening_id)?.no_rekening || '', urut: m.get(r.rekening_id)?.urut || '' })).sort((a, b) => (a.kelas || '').localeCompare(b.kelas || '') || (a.urut < b.urut ? -1 : a.urut > b.urut ? 1 : 0));
  }, [per]);
  const [oleh, setOleh] = useState<Record<string, string>>({});

  const tandai = async (id: string, v: boolean) => {
    try {
      await rpc('fn_terima_pembagian', { p_id: id, p_diterima: v, p_oleh: oleh[id] || null });
      list.reload();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  const sudah = (list.data || []).filter((x) => x.diterima).length;
  return (
    <Card noBody title={<div className="row"><h3>Status pembagian</h3><Select value={per} onChange={setPer} options={(daftarPeriode.data || []).map((x) => ({ value: x, label: x }))} placeholder="- pilih periode -" /></div>} actions={<Badge tone="green">{sudah} / {list.data?.length || 0} diterima</Badge>}>
      {list.loading && !list.data ? <Loading /> : null}
      {list.data && !list.data.length ? <Empty text="Belum ada pembagian tercatat untuk periode ini. Catat dari tab Tanda Terima." icon="mail" /> : null}
      {list.data && list.data.length ? (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Nama</th><th>Kelas</th><th className="num">Saldo saat dibagi</th><th>Diterima oleh</th><th>Status</th><th /></tr></thead>
            <tbody>
              {list.data.map((x) => (
                <tr key={x.id}>
                  <td><div className="bold">{x.nama}</div><div className="xs muted mono">{x.no_rekening}</div></td>
                  <td>{x.kelas || '-'}</td>
                  <td className="num">{rupiah(x.saldo)}</td>
                  <td>{x.diterima ? <span>{x.diterima_oleh || '-'}<div className="xs muted">{tanggalWaktu(x.diterima_pada)}</div></span> : <Input value={oleh[x.id] || ''} onChange={(v) => setOleh({ ...oleh, [x.id]: v })} placeholder="Nama penerima" />}</td>
                  <td>{x.diterima ? <Badge tone="green">Diterima</Badge> : <Badge tone="gold">Belum</Badge>}</td>
                  <td className="right">{x.diterima ? <Button size="sm" variant="ghost" onClick={() => void tandai(x.id, false)}>Batalkan</Button> : <Button size="sm" variant="success" icon="check" onClick={() => void tandai(x.id, true)}>Diterima</Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </Card>
  );
}
