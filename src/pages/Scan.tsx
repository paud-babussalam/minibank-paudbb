import { useCallback, useRef, useState } from 'react';
import { rpc } from '../lib/api';
import { useAuth } from '../lib/auth';
import { navigate } from '../lib/router';
import { rupiah, errMsg, jam, terbilang, isoDate, tambahHari, tanggal as fmtTanggal, tglTerimaTersimpan, simpanTglTerima } from '../lib/format';
import { cekSebelumSetor } from '../lib/cekSetoran';
import { toast } from '../lib/toast';
import type { HasilTransaksi, Nasabah } from '../lib/types';
import { Alert, Badge, Button, Card, Checkbox, Empty, Field, Input, Modal, MoneyInput, PageHead, Seg } from '../components/ui';
import { ScanInput, beep } from '../components/Scanner';
import { tandaiDitulis } from '../components/TulisBuku';
import { FormTransaksi, KartuNasabahMini, type ModeTrx } from '../components/FormTransaksi';
import { cetakKuitansi } from '../print/Kuitansi';
import { Icon } from '../components/Icon';

async function cariKode(kode: string): Promise<Nasabah | null> {
  const r = await rpc<Nasabah[]>('fn_cari_qr', { p_kode: kode });
  return r[0] || null;
}

/** Modal scan cepat (tombol "Scan Buku" / F2) */
export function ScanModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [n, setN] = useState<Nasabah | null>(null);
  const [mode, setMode] = useState<ModeTrx>('setor');
  const [err, setErr] = useState<string | null>(null);
  const busy = useRef(false);

  const onResult = useCallback(async (kode: string) => {
    if (busy.current) return;
    busy.current = true;
    setErr(null);
    try {
      const x = await cariKode(kode);
      if (!x) {
        beep(false);
        setErr(`Kode "${kode}" tidak dikenali.`);
      } else {
        beep(true);
        setN(x);
      }
    } catch (e) {
      beep(false);
      setErr(errMsg(e));
    } finally {
      busy.current = false;
    }
  }, []);

  const tutup = () => {
    setN(null);
    setErr(null);
    onClose();
  };

  return (
    <Modal open={open} onClose={tutup} size="lg" title={n ? 'Transaksi cepat' : 'Scan buku tabungan'} closeOnBackdrop={false}>
      {n ? (
        <div className="stack">
          <FormTransaksi
            nasabah={n}
            mode={mode}
            onMode={setMode}
            onDone={(h) => setN((s) => (s ? { ...s, saldo: h.saldo } : s))}
            onBaru={() => setN(null)}
          />
          <div className="row between">
            <Button variant="ghost" icon="scan" onClick={() => setN(null)}>Scan buku lain</Button>
            <Button variant="ghost" icon="user" onClick={() => { tutup(); navigate('/nasabah/' + n.id); }}>Buka detail nasabah</Button>
          </div>
        </div>
      ) : (
        <div className="stack">
          {err ? <Alert tone="error">{err}</Alert> : null}
          <ScanInput onResult={(k) => void onResult(k)} />
        </div>
      )}
    </Modal>
  );
}

interface LogItem { urut: number; id: string; waktu: string; nama: string; nominal: number; jenis: 'setor' | 'tarik'; status: string; no_bukti: string; hasil: HasilTransaksi }

/** Mode scan beruntun: scan → nominal → Enter → scan berikutnya */
export function ScanBeruntunPage() {
  const { sekolah } = useAuth();
  const p = sekolah.pengaturan;
  const hariIni = isoDate();
  const [tgl, setTglState] = useState(() => tglTerimaTersimpan(p.maks_hari_mundur));
  const setTgl = (v: string) => { setTglState(v); simpanTglTerima(v); };
  const [mode, setMode] = useState<ModeTrx>('setor');
  const [n, setN] = useState<Nasabah | null>(null);
  const [nominal, setNominal] = useState(0);
  const [ingat, setIngat] = useState(true);
  const [autoCetak, setAutoCetak] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<LogItem[]>([]);
  const lastNominal = useRef(0);
  const urutRef = useRef(0);
  const modeTulis = p.fitur.cetak_buku && p.mode_buku !== 'cetak';
  const [ditulis, setDitulis] = useState<Record<string, number>>({});
  const tulis = async (l: LogItem) => {
    const rek = l.hasil.rekening_id;
    if (!rek) return;
    try {
      const jml = await tandaiDitulis(rek, p.cetak_buku.baris_per_halaman);
      setDitulis((d) => ({ ...d, [rek]: urutRef.current }));
      toast.success(`${l.nama}: ${jml} baris ditandai sudah ditulis di buku`);
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  const sibuk = useRef(false);

  const onResult = useCallback(async (kode: string) => {
    if (sibuk.current) return;
    sibuk.current = true;
    setErr(null);
    try {
      const x = await cariKode(kode);
      if (!x) {
        beep(false);
        setErr(`Kode "${kode}" tidak dikenali.`);
        return;
      }
      if (x.status_rekening !== 'aktif') {
        beep(false);
        setErr(`Rekening ${x.nama} sudah ditutup.`);
        return;
      }
      beep(true);
      setN(x);
      setNominal(ingat ? lastNominal.current : 0);
      window.setTimeout(() => document.getElementById('nominal-beruntun')?.focus(), 60);
    } catch (e) {
      beep(false);
      setErr(errMsg(e));
    } finally {
      sibuk.current = false;
    }
  }, [ingat]);

  const simpan = async () => {
    if (!n || !n.rekening_id || nominal <= 0 || busy) return;
    const tglTerima = mode === 'setor' && p.fitur.tanggal_terima ? tgl : hariIni;
    if (mode === 'setor' && !(await cekSebelumSetor([{ rekening_id: n.rekening_id, nominal, nama: n.nama }], tglTerima, p))) return;
    setBusy(true);
    setErr(null);
    try {
      const h = await rpc<HasilTransaksi>(
        mode === 'setor' ? 'fn_setor' : 'fn_tarik',
        mode === 'setor'
          ? { p_rekening_id: n.rekening_id, p_nominal: nominal, p_keterangan: 'Setoran (scan)', p_tanggal: tglTerima === hariIni ? null : tglTerima }
          : { p_rekening_id: n.rekening_id, p_nominal: nominal, p_keterangan: 'Penarikan (scan)' },
      );
      lastNominal.current = nominal;
      setLog((l) => [{ urut: ++urutRef.current, id: h.id, waktu: h.waktu, nama: n.nama, nominal, jenis: mode, status: h.status, no_bukti: h.no_bukti, hasil: h }, ...l]);
      beep(true);
      toast.success(`${n.nama}: ${mode === 'setor' ? '+' : '−'}${rupiah(nominal)} · saldo ${rupiah(h.saldo)}`);
      if (autoCetak) void cetakKuitansi(h, sekolah);
      setN(null);
      setNominal(0);
      window.setTimeout(() => document.getElementById('usb-scan')?.focus(), 60);
    } catch (e) {
      beep(false);
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const total = log.filter((l) => l.status === 'sukses').reduce((a, l) => a + (l.jenis === 'setor' ? l.nominal : -l.nominal), 0);

  return (
    <>
      <PageHead
        title="Scan Buku Tabungan"
        desc="Mode beruntun: scan buku → masukkan nominal → Enter → lanjut buku berikutnya."
        actions={<Seg value={mode} onChange={setMode} items={[{ value: 'setor', label: 'Setoran' }, { value: 'tarik', label: 'Penarikan' }]} />}
      />
      <div className="grid grid-2">
        <Card title="Pemindai">
          <div className="stack">
            {mode === 'setor' && p.fitur.tanggal_terima ? (
              <Field label="Tanggal uang diterima (berlaku untuk semua scan di sesi ini)" hint={tgl !== hariIni ? `Semua setoran dicatat untuk ${fmtTanggal(tgl)}` : undefined}>
                <Input type="date" value={tgl} onChange={(v) => setTgl(v || hariIni)} min={tambahHari(hariIni, -p.maks_hari_mundur)} max={hariIni} id="scan-tgl" />
              </Field>
            ) : null}
            <ScanInput onResult={(k) => void onResult(k)} paused={!!n} />
            <div className="row">
              <Checkbox checked={ingat} onChange={setIngat} label="Isi otomatis nominal terakhir" />
              <Checkbox checked={autoCetak} onChange={setAutoCetak} label="Cetak kuitansi otomatis" />
            </div>
          </div>
        </Card>
        <Card title={n ? 'Nasabah terpindai' : 'Menunggu scan…'}>
          {err ? <div className="mb-2"><Alert tone="error">{err}</Alert></div> : null}
          {n ? (
            <div className="stack">
              <KartuNasabahMini n={n} />
              <Field label={mode === 'setor' ? 'Nominal setoran' : 'Nominal penarikan'} hint={nominal ? terbilang(nominal) : undefined}>
                <MoneyInput value={nominal} onChange={setNominal} onEnter={() => void simpan()} id="nominal-beruntun" autoFocus />
              </Field>
              <div className="chip-row">
                {sekolah.pengaturan.nominal_cepat.map((v) => <button key={v} type="button" className="chip" onClick={() => setNominal(v)}>{rupiah(v)}</button>)}
              </div>
              <div className="row">
                <Button size="lg" variant={mode === 'setor' ? 'success' : 'danger'} loading={busy} disabled={nominal <= 0} onClick={() => void simpan()} id="btn-simpan-beruntun">
                  Simpan & lanjut (Enter)
                </Button>
                <Button size="lg" variant="ghost" onClick={() => { setN(null); setErr(null); }}>Lewati</Button>
              </div>
            </div>
          ) : (
            <Empty text="Scan QR pada buku/kartu tabungan untuk memulai" icon="qr" />
          )}
        </Card>
      </div>
      <Card className="mt-2" noBody title={`Sesi ini: ${log.length} transaksi`} actions={<span className="bold">Bersih: {rupiah(total)}</span>}>
        {!log.length ? <Empty text="Belum ada transaksi di sesi ini" icon="history" /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Jam</th><th>Nasabah</th><th>No. Bukti</th><th className="num">Nominal</th><th className="num">Saldo</th><th>Status</th>{modeTulis ? <th>Buku</th> : null}<th /></tr></thead>
              <tbody>
                {log.map((l) => (
                  <tr key={l.id}>
                    <td>{jam(l.waktu)}</td>
                    <td className="bold">{l.nama}</td>
                    <td className="mono small">{l.no_bukti}</td>
                    <td className={'num bold ' + (l.jenis === 'setor' ? 'text-green' : 'text-red')}>{l.jenis === 'setor' ? '+' : '−'}{rupiah(l.nominal)}</td>
                    <td className="num">{l.status === 'sukses' ? rupiah(l.hasil.saldo_setelah ?? l.hasil.saldo) : '-'}</td>
                    <td>{l.status === 'sukses' ? <Badge tone="green">Sukses</Badge> : <Badge tone="gold">Menunggu</Badge>}</td>
                    {modeTulis ? (
                      <td>
                        {l.status !== 'sukses' || !l.hasil.rekening_id ? null : ditulis[l.hasil.rekening_id] && ditulis[l.hasil.rekening_id] >= l.urut ? (
                          <Badge tone="green">Ditulis</Badge>
                        ) : (
                          <Button size="sm" variant="secondary" icon="book" onClick={() => void tulis(l)} title="Tandai transaksi siswa ini sudah ditulis di buku tabungan">Sudah ditulis</Button>
                        )}
                      </td>
                    ) : null}
                    <td className="right"><Button size="sm" variant="ghost" icon="printer" title="Cetak kuitansi" onClick={() => void cetakKuitansi(l.hasil, sekolah)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <div className="xs muted mt-2 row" style={{ gap: 6 }}><Icon name="info" size={14} /> Kamera memerlukan alamat HTTPS. Di GitHub Pages sudah otomatis HTTPS.</div>
    </>
  );
}
