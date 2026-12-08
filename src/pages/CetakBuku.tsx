import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { ambilSemua, getKelas, rpc, run } from '../lib/api';
import { useData } from '../lib/useData';
import { useAuth } from '../lib/auth';
import { navigate, useLocation } from '../lib/router';
import { errMsg, rupiah, tanggalWaktu } from '../lib/format';
import { toast } from '../lib/toast';
import { JENIS_LABEL, type Nasabah, type JenisTrx } from '../lib/types';
import { cetak } from '../lib/print';
import { Alert, Badge, Button, Card, Checkbox, Empty, Field, Input, Loading, Modal, PageHead, Select, confirmDialog } from '../components/ui';
import { NasabahPicker } from '../components/NasabahPicker';
import { TulisBuku, tandaiDitulis } from '../components/TulisBuku';
import { HalamanIdentitas, HalamanKalibrasi, HalamanMutasi, aturPosisi, type BarisBuku } from '../print/BukuTabungan';

interface TrxBuku extends BarisBuku { no_bukti: string; waktu: string; dicetak: boolean }

export function CetakBukuPage() {
  const { sekolah } = useAuth();
  if (sekolah.pengaturan.mode_buku !== 'cetak') return <BukuTulisPage />;
  return <BukuCetakPage />;
}

interface Antrian { rekening_id: string; nama: string; kelas: string; no_rekening: string; jumlah: number }

/** Mode buku tulis tangan: daftar baris yang harus disalin guru ke buku tabungan cetak sekolah. */
function BukuTulisPage() {
  const { sekolah } = useAuth();
  const per = sekolah.pengaturan.cetak_buku.baris_per_halaman;
  const loc = useLocation();
  const rekQ = loc.query.get('rek');
  const [n, setN] = useState<Nasabah | null>(null);
  const [kelasId, setKelasId] = useState('');
  const [posOpen, setPosOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const kelas = useData(() => getKelas(), []);

  useEffect(() => {
    if (!rekQ) return;
    supabase.from('v_nasabah').select('*').eq('rekening_id', rekQ).maybeSingle().then(({ data }) => data && setN(data as Nasabah));
  }, [rekQ]);

  const antrian = useData(async () => {
    const trx = await ambilSemua<{ rekening_id: string }>((a, b) => supabase.from('transaksi').select('rekening_id').eq('status', 'sukses').eq('dicetak', false).range(a, b), 100000);
    const hit = new Map<string, number>();
    for (const t of trx) hit.set(t.rekening_id, (hit.get(t.rekening_id) || 0) + 1);
    if (!hit.size) return [] as Antrian[];
    let q = supabase.from('v_nasabah').select('rekening_id,nama,kelas_nama,kelas_id,no_rekening').in('rekening_id', Array.from(hit.keys()));
    if (kelasId) q = q.eq('kelas_id', kelasId);
    const ns = await run<{ rekening_id: string; nama: string; kelas_nama: string | null; no_rekening: string }[]>(q.order('nama'));
    return ns.map((x) => ({ rekening_id: x.rekening_id, nama: x.nama, kelas: x.kelas_nama || '-', no_rekening: x.no_rekening, jumlah: hit.get(x.rekening_id) || 0 }));
  }, [kelasId]);

  const reloadN = async () => {
    if (!n?.rekening_id) return;
    const d = await run<Nasabah | null>(supabase.from('v_nasabah').select('*').eq('rekening_id', n.rekening_id).maybeSingle());
    if (d) setN(d);
  };

  const tandaiSemua = async () => {
    const list = antrian.data || [];
    if (!list.length) return;
    const r = await confirmDialog({
      title: 'Tandai semua sudah ditulis?',
      message: <>Semua {list.reduce((a, x) => a + x.jumlah, 0)} baris milik {list.length} siswa{kelasId ? ' di kelas ini' : ''} akan dianggap <b>sudah ditulis</b> di buku. Pakai ini saat mulai memakai aplikasi bila riwayat lama sudah tertulis di buku.</>,
      okText: 'Tandai semua',
    });
    if (!r.ok) return;
    setBusy(true);
    try {
      let total = 0;
      for (const x of list) total += await tandaiDitulis(x.rekening_id, per);
      toast.success(`${total} baris ditandai sudah ditulis`);
      antrian.reload();
      await reloadN();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHead
        title="Buku Tabungan (tulis tangan)"
        desc="Aplikasi mencatat transaksi; guru menyalin baris yang ditampilkan ke buku tabungan cetak sekolah, lalu klik “Sudah ditulis”. Posisi halaman & baris berikutnya diingat otomatis."
        actions={<Button variant="ghost" icon="settings" onClick={() => navigate('/pengaturan?tab=cetak')}>Ganti ke mode cetak printer</Button>}
      />
      <div className="grid grid-12">
        <div className="stack">
          <Card>
            <Field label="Cari siswa"><NasabahPicker onSelect={setN} id="tb-picker" /></Field>
          </Card>
          <Card noBody title={`Buku yang perlu ditulis${antrian.data ? ` (${antrian.data.length})` : ''}`} actions={antrian.data?.length ? <Button size="sm" variant="ghost" loading={busy} onClick={() => void tandaiSemua()} id="btn-tandai-semua">Tandai semua</Button> : null}>
            <div style={{ padding: '10px 14px' }}>
              <Select value={kelasId} onChange={setKelasId} placeholder="Semua kelas" options={(kelas.data || []).map((k) => ({ value: k.id, label: k.nama }))} id="tb-kelas" />
            </div>
            {antrian.loading && !antrian.data ? <Loading /> : !antrian.data?.length ? <Empty text="Semua buku sudah lengkap ditulis" icon="book" /> : (
              <div style={{ maxHeight: 420, overflowY: 'auto' }} id="antrian-buku">
                {antrian.data.map((x) => (
                  <button key={x.rekening_id} type="button" className={'antrian-item' + (n?.rekening_id === x.rekening_id ? ' aktif' : '')}
                    onClick={() => void supabase.from('v_nasabah').select('*').eq('rekening_id', x.rekening_id).maybeSingle().then(({ data }) => data && setN(data as Nasabah))}>
                    <span><span className="bold">{x.nama}</span><br /><span className="xs muted">{x.kelas} · {x.no_rekening}</span></span>
                    <Badge tone="gold">{x.jumlah} baris</Badge>
                  </button>
                ))}
              </div>
            )}
          </Card>
        </div>
        <Card title={n ? n.nama : 'Baris yang harus ditulis'} actions={n ? <Button size="sm" variant="ghost" icon="edit" onClick={() => setPosOpen(true)} id="btn-atur-posisi">Atur halaman/baris</Button> : null}>
          {!n?.rekening_id ? <Empty text="Pilih siswa dari daftar atau cari namanya" icon="book" /> : (
            <div className="stack">
              <div className="small muted">{n.kelas_nama || '-'} · {n.no_rekening} · Saldo {rupiah(n.saldo)} · halaman buku diisi {per} baris</div>
              <TulisBuku key={n.rekening_id + ':' + (n.baris_cetak ?? 0) + ':' + (n.halaman_cetak ?? 1)} rekeningId={n.rekening_id} onDitulis={() => { antrian.reload(); void reloadN(); }} />
              <Alert tone="info">Tulis setiap baris di buku sesuai urutan, lalu klik <b>Sudah ditulis</b>. Jika posisi di buku berbeda (buku baru, halaman rusak), klik <b>Atur halaman/baris</b>.</Alert>
            </div>
          )}
        </Card>
      </div>
      {n ? <PosisiModal open={posOpen} onClose={() => setPosOpen(false)} n={n} perHalaman={per} onSaved={() => { setPosOpen(false); void reloadN(); }} /> : null}
    </>
  );
}

function BukuCetakPage() {
  const { sekolah } = useAuth();
  const cb = sekolah.pengaturan.cetak_buku;
  const loc = useLocation();
  const rekQ = loc.query.get('rek');
  const [n, setN] = useState<Nasabah | null>(null);
  const [posOpen, setPosOpen] = useState(false);
  const [ulangOpen, setUlangOpen] = useState(false);

  useEffect(() => {
    if (!rekQ) return;
    supabase.from('v_nasabah').select('*').eq('rekening_id', rekQ).maybeSingle().then(({ data }) => data && setN(data as Nasabah));
  }, [rekQ]);

  const trx = useData(async () => {
    if (!n?.rekening_id) return [] as TrxBuku[];
    const rows = await rpc<(TrxBuku & { saldo: number })[]>('fn_mutasi', { p_rekening: n.rekening_id, p_dari: '2000-01-01', p_sampai: '2999-12-31' });
    return rows;
  }, [n?.rekening_id]);

  const reloadN = async () => {
    if (!n?.rekening_id) return;
    const d = await run<Nasabah | null>(supabase.from('v_nasabah').select('*').eq('rekening_id', n.rekening_id).maybeSingle());
    if (d) setN(d);
  };

  const belum = useMemo(() => (trx.data || []).filter((t) => !t.dicetak), [trx.data]);
  const plan = useMemo(() => aturPosisi(belum, n?.halaman_cetak || 1, n?.baris_cetak || 0, cb.baris_per_halaman), [belum, n?.halaman_cetak, n?.baris_cetak, cb.baris_per_halaman]);
  const halamanList = useMemo(() => Array.from(new Set(plan.posisi.map((p) => p.halaman))), [plan]);

  const cetakMutasi = async () => {
    if (!n?.rekening_id || !belum.length) return;
    await cetak(
      <>
        {halamanList.map((h, i) => (
          <div key={h} className={i < halamanList.length - 1 ? 'page-break' : ''}>
            <HalamanMutasi cb={cb} rows={plan.posisi.filter((p) => p.halaman === h)} />
          </div>
        ))}
      </>,
      { size: `${cb.lebar_halaman_mm}mm ${cb.tinggi_halaman_mm}mm`, margin: '0', title: 'Buku-' + n.no_rekening },
    );
    const r = await confirmDialog({
      title: 'Konfirmasi hasil cetak',
      message: <>Apakah {belum.length} baris sudah tercetak dengan benar di buku? Jika ya, posisi berikutnya disimpan: <b>halaman {plan.halamanAkhir}, baris {plan.barisAkhir + 1}</b>.</>,
      okText: 'Ya, sudah benar',
    });
    if (!r.ok) return;
    try {
      await rpc('fn_tandai_cetak', { p_rekening: n.rekening_id, p_trx: belum.map((b) => b.id), p_baris: plan.barisAkhir, p_halaman: plan.halamanAkhir });
      toast.success('Status cetak disimpan');
      await reloadN();
      trx.reload();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const cetakIdentitas = () => {
    if (!n) return;
    void cetak(<HalamanIdentitas n={n} sekolah={sekolah} cb={cb} />, { size: `${cb.lebar_halaman_mm}mm ${cb.tinggi_halaman_mm}mm`, margin: '0', title: 'Identitas-' + n.no_rekening });
  };

  const kalibrasi = () => void cetak(<HalamanKalibrasi cb={cb} />, { size: `${cb.lebar_halaman_mm}mm ${cb.tinggi_halaman_mm}mm`, margin: '0', title: 'Kalibrasi buku tabungan' });

  return (
    <>
      <PageHead
        title="Cetak Buku Tabungan"
        desc="Cetak mutasi melanjutkan baris terakhir di buku fisik (passbook), halaman identitas, dan uji kalibrasi printer."
        actions={<><Button variant="secondary" icon="printer" onClick={kalibrasi}>Cetak uji kalibrasi</Button><Button variant="ghost" icon="settings" onClick={() => navigate('/pengaturan?tab=cetak')}>Atur posisi kolom</Button></>}
      />
      <div className="grid grid-12">
        <div className="stack">
          <Card>
            {n ? (
              <div className="stack">
                <div className="row between">
                  <div><div className="bold">{n.nama}</div><div className="small muted mono">{n.no_rekening}</div></div>
                  <Button size="sm" variant="ghost" onClick={() => { setN(null); navigate('/cetak-buku', true); }}>Ganti</Button>
                </div>
                <dl className="kv">
                  <dt>Saldo</dt><dd>{rupiah(n.saldo)}</dd>
                  <dt>Posisi berikut</dt><dd id="posisi">Halaman {n.halaman_cetak || 1}, baris {(n.baris_cetak || 0) + 1}</dd>
                  <dt>Belum dicetak</dt><dd>{belum.length} transaksi</dd>
                </dl>
                <Button icon="printer" disabled={!belum.length} onClick={() => void cetakMutasi()} id="btn-cetak-mutasi">Cetak {belum.length} baris mutasi</Button>
                <Button variant="secondary" icon="book" onClick={cetakIdentitas} id="btn-identitas">Cetak halaman identitas</Button>
                <div className="row">
                  <Button size="sm" variant="ghost" icon="edit" onClick={() => setPosOpen(true)}>Atur posisi</Button>
                  <Button size="sm" variant="ghost" icon="refresh" onClick={() => setUlangOpen(true)}>Cetak ulang baris</Button>
                </div>
              </div>
            ) : (
              <Field label="Pilih nasabah"><NasabahPicker onSelect={setN} autoFocus id="cb-picker" /></Field>
            )}
          </Card>
          {n && halamanList.length > 1 ? <Alert tone="warn">Mutasi akan tercetak di {halamanList.length} halaman ({halamanList.join(', ')}). Siapkan buku dan balik halaman saat printer meminta.</Alert> : null}
          <Alert tone="info">Ukuran halaman buku: {cb.lebar_halaman_mm} × {cb.tinggi_halaman_mm} mm, {cb.baris_per_halaman} baris/halaman. Lakukan uji kalibrasi pada kertas biasa lalu tempelkan pada buku untuk mencocokkan posisi.</Alert>
        </div>
        <Card title={n ? 'Pratinjau cetak' : 'Pratinjau'} noBody>
          {!n ? <Empty text="Pilih nasabah untuk melihat pratinjau" icon="book" /> : trx.loading && !trx.data ? <Loading /> : !belum.length ? (
            <Empty text="Semua transaksi sudah tercetak di buku" icon="checkCircle" />
          ) : (
            <div className="print-preview" style={{ borderRadius: 0 }}>
              {halamanList.map((h) => (
                <div key={h}>
                  <div className="small bold mb-1">Halaman {h}</div>
                  <HalamanMutasi cb={cb} rows={plan.posisi.filter((p) => p.halaman === h)} guide />
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
      {n ? <PosisiModal open={posOpen} onClose={() => setPosOpen(false)} n={n} perHalaman={cb.baris_per_halaman} onSaved={() => { setPosOpen(false); void reloadN(); }} /> : null}
      {n ? <UlangModal open={ulangOpen} onClose={() => setUlangOpen(false)} n={n} trx={(trx.data || []).filter((t) => t.dicetak)} onSaved={() => { setUlangOpen(false); trx.reload(); }} /> : null}
    </>
  );
}

function PosisiModal({ open, onClose, n, perHalaman, onSaved }: { open: boolean; onClose: () => void; n: Nasabah; perHalaman: number; onSaved: () => void }) {
  const [hal, setHal] = useState('1');
  const [baris, setBaris] = useState('1');
  useEffect(() => {
    if (open) {
      setHal(String(n.halaman_cetak || 1));
      setBaris(String((n.baris_cetak || 0) + 1));
    }
  }, [open, n]);
  const simpan = async () => {
    const h = parseInt(hal, 10), b = parseInt(baris, 10);
    if (!(h >= 1) || !(b >= 1 && b <= perHalaman)) return toast.error(`Baris harus 1–${perHalaman}`);
    try {
      await rpc('fn_atur_posisi_cetak', { p_rekening: n.rekening_id, p_baris: b - 1, p_halaman: h, p_tandai_belum: null });
      toast.success('Posisi cetak disimpan');
      onSaved();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  return (
    <Modal open={open} onClose={onClose} title="Atur posisi cetak berikutnya" footer={<><Button variant="secondary" onClick={onClose}>Batal</Button><Button onClick={() => void simpan()}>Simpan</Button></>}>
      <div className="stack">
        <Alert tone="info">Gunakan bila buku baru dibagikan, halaman rusak, atau posisi tidak sesuai dengan buku fisik.</Alert>
        <div className="form-grid">
          <Field label="Halaman"><Input value={hal} onChange={setHal} inputMode="numeric" /></Field>
          <Field label={`Baris (1–${perHalaman})`}><Input value={baris} onChange={setBaris} inputMode="numeric" /></Field>
        </div>
      </div>
    </Modal>
  );
}

function UlangModal({ open, onClose, n, trx, onSaved }: { open: boolean; onClose: () => void; n: Nasabah; trx: { id: string; no_bukti: string; waktu: string; jenis: JenisTrx; debit: number; kredit: number }[]; onSaved: () => void }) {
  const [pilih, setPilih] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (open) setPilih({});
  }, [open]);
  const ids = Object.entries(pilih).filter(([, v]) => v).map(([k]) => k);
  const simpan = async () => {
    try {
      await rpc('fn_atur_posisi_cetak', { p_rekening: n.rekening_id, p_baris: n.baris_cetak || 0, p_halaman: n.halaman_cetak || 1, p_tandai_belum: ids });
      toast.success(`${ids.length} baris ditandai untuk dicetak ulang`);
      onSaved();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  const list = [...trx].reverse().slice(0, 60);
  return (
    <Modal open={open} onClose={onClose} size="lg" title="Cetak ulang baris" footer={<><Button variant="secondary" onClick={onClose}>Batal</Button><Button disabled={!ids.length} onClick={() => void simpan()}>Tandai {ids.length} baris</Button></>}>
      {!list.length ? <Empty text="Belum ada baris yang tercetak" /> : (
        <div className="table-wrap" style={{ maxHeight: 380 }}>
          <table className="table">
            <thead><tr><th /><th>Waktu</th><th>No. Bukti</th><th>Jenis</th><th className="num">Nominal</th></tr></thead>
            <tbody>
              {list.map((t) => (
                <tr key={t.id}>
                  <td><Checkbox checked={!!pilih[t.id]} onChange={(v) => setPilih({ ...pilih, [t.id]: v })} /></td>
                  <td>{tanggalWaktu(t.waktu)}</td>
                  <td className="mono small">{t.no_bukti}</td>
                  <td><Badge tone={Number(t.kredit) > 0 ? 'green' : 'red'}>{JENIS_LABEL[t.jenis]}</Badge></td>
                  <td className="num">{rupiah(Number(t.kredit) || t.debit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}
