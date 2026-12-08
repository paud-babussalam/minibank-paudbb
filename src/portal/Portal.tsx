import { useEffect, useState, type FormEvent, type ChangeEvent } from 'react';
import { rpc } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useLocation } from '../lib/router';
import { rupiah, tanggal, tanggalWaktu, errMsg, isoDate, awalBulan, akhirBulan, bulanTahun, BULAN_PENDEK, terbilang } from '../lib/format';
import { JENIS_LABEL, type JenisTrx } from '../lib/types';
import { cetak } from '../lib/print';
import { Alert, Button, Card, Empty, Field, Input, Loading, Modal, MoneyInput } from '../components/ui';
import { LineChart } from '../components/charts';
import { Icon } from '../components/Icon';
import { TombolPasang } from '../components/TombolPasang';
import { Kop } from '../print/Kop';
import { logoSekolah } from '../lib/logo';

const KEY = 'mb-portal-token';

function getToken(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
function setToken(t: string | null) {
  try {
    if (t) localStorage.setItem(KEY, t);
    else localStorage.removeItem(KEY);
  } catch {
    /* abaikan */
  }
}

interface PortalData {
  nama: string;
  panggilan: string | null;
  jk: string | null;
  nis: string | null;
  kelas: string | null;
  nama_wali: string | null;
  no_rekening: string;
  saldo: number;
  target: number | null;
  harus_ganti: boolean;
  dibuka_pada: string;
  status: string;
  total_setor: number;
  total_tarik: number;
  jumlah_trx: number;
  menunggu: number;
  grafik: { bulan: string; saldo: number; setor: number; tarik: number }[];
}

interface MutasiP { tanggal: string; waktu: string; no_bukti: string; jenis: JenisTrx; keterangan: string | null; debit: number; kredit: number; saldo: number }

function pinValid(p: string) {
  return /^\d{6}$/.test(p);
}

export function PortalApp() {
  const [token, setTok] = useState<string | null>(getToken);
  const keluar = async () => {
    if (token) await rpc('fn_portal_logout', { p_token: token }).catch(() => undefined);
    setToken(null);
    setTok(null);
  };
  return (
    <div className="portal">
      {token ? (
        <PortalHome token={token} onLogout={() => void keluar()} onExpired={() => { setToken(null); setTok(null); }} />
      ) : (
        <PortalLogin onLogin={(t) => { setToken(t); setTok(t); }} />
      )}
    </div>
  );
}

function PortalLogin({ onLogin }: { onLogin: (t: string) => void }) {
  const { sekolah } = useAuth();
  const loc = useLocation();
  const [rek, setRek] = useState(loc.query.get('rek') || '');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    setErr(null);
    if (!rek.trim()) return setErr('Masukkan nomor rekening.');
    if (!pinValid(pin)) return setErr('PIN terdiri dari 6 digit angka.');
    setBusy(true);
    try {
      const r = await rpc<{ ok: boolean; pesan?: string; token?: string }>('fn_portal_login', { p_no_rekening: rek.trim(), p_pin: pin });
      if (r.ok && r.token) onLogin(r.token);
      else setErr(r.pesan || 'Gagal masuk.');
    } catch (x) {
      setErr(errMsg(x));
    } finally {
      setBusy(false);
      setPin('');
    }
  };

  return (
    <>
      <div className="portal-head" style={{ paddingBottom: 90 }}>
        <div style={{ maxWidth: 640, margin: '0 auto' }} className="row nowrap-row">
          <div className="brand-logo" style={{ width: 46, height: 46 }}><img src={logoSekolah(sekolah)} alt="Logo" /></div>
          <div>
            <div className="bold">{sekolah.nama}</div>
            <div className="small" style={{ opacity: 0.85 }}>Portal Cek Tabungan Siswa</div>
          </div>
        </div>
      </div>
      <div className="portal-body" style={{ marginTop: -70 }}>
        <Card>
          <form className="stack" onSubmit={submit}>
            <div className="center">
              <div className="stat-ico tone-gold" style={{ margin: '0 auto 8px', width: 60, height: 60, borderRadius: 18 }}><Icon name="celengan" size={30} /></div>
              <h2>Cek Tabungan Ananda</h2>
              <p className="muted small mt-1">Masukkan nomor rekening (tertera di buku/kartu tabungan) dan PIN 6 digit.</p>
            </div>
            {err ? <Alert tone="error">{err}</Alert> : null}
            <Field label="Nomor rekening"><Input value={rek} onChange={(v) => setRek(v.toUpperCase())} placeholder="BSL-2026-TKA-0001" autoComplete="username" id="portal-rek" /></Field>
            <Field label="PIN" hint="PIN awal = tanggal lahir anak (DDMMYY), wajib diganti saat pertama masuk.">
              <Input value={pin} onChange={(v) => setPin(v.replace(/\D/g, '').slice(0, 6))} type="password" inputMode="numeric" placeholder="••••••" autoComplete="current-password" id="portal-pin" />
            </Field>
            <Button type="submit" size="lg" block loading={busy} icon="unlock">Lihat tabungan</Button>
            <div className="center small"><a href="#/login">Masuk sebagai petugas</a></div>
          </form>
        </Card>
        <p className="center xs muted mt-2">Lupa PIN? Hubungi petugas tabungan di sekolah untuk reset PIN.</p>
        <div className="mt-2"><TombolPasang block label="Pasang aplikasi di HP" /></div>
      </div>
    </>
  );
}

function PortalHome({ token, onLogout, onExpired }: { token: string; onLogout: () => void; onExpired: () => void }) {
  const { sekolah } = useAuth();
  const [d, setD] = useState<PortalData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [bulan, setBulan] = useState(isoDate().slice(0, 7));
  const [mutasi, setMutasi] = useState<MutasiP[] | null>(null);
  const [pinOpen, setPinOpen] = useState(false);
  const [targetOpen, setTargetOpen] = useState(false);
  const [tick, setTick] = useState(0);

  const tangani = (e: unknown) => {
    const m = errMsg(e);
    if (/Sesi berakhir/i.test(m)) onExpired();
    else setErr(m);
  };

  useEffect(() => {
    rpc<PortalData>('fn_portal_data', { p_token: token }).then((x) => {
      setD(x);
      if (x.harus_ganti) setPinOpen(true);
    }).catch(tangani);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, tick]);

  useEffect(() => {
    setMutasi(null);
    const dari = awalBulan(bulan + '-01');
    rpc<MutasiP[]>('fn_portal_mutasi', { p_token: token, p_dari: dari, p_sampai: akhirBulan(dari) }).then(setMutasi).catch(tangani);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, bulan, tick]);

  const statement = async () => {
    if (!d || !mutasi) return;
    const dari = bulan + '-01';
    const sampai = akhirBulan(dari);
    const awal = await rpc<number>('fn_portal_saldo_awal', { p_token: token, p_tanggal: dari }).catch(() => 0);
    const rows = [...mutasi].reverse();
    const k = rows.reduce((a, r) => a + Number(r.kredit), 0);
    const db = rows.reduce((a, r) => a + Number(r.debit), 0);
    void cetak(
      <div className="sheet" style={{ width: '190mm' }}>
        <Kop sekolah={sekolah} sub="E-Statement Tabungan Siswa" />
        <div className="doc-title">Rekening Koran {bulanTahun(dari)}</div>
        <table style={{ fontSize: '9.5pt', marginBottom: '3mm' }}>
          <tbody>
            <tr><td style={{ width: '35mm' }}>Nama</td><td>: <b>{d.nama}</b></td></tr>
            <tr><td>No. Rekening</td><td>: {d.no_rekening}</td></tr>
            <tr><td>Kelas</td><td>: {d.kelas || '-'}</td></tr>
            <tr><td>Periode</td><td>: {tanggal(dari)} s.d. {tanggal(sampai)}</td></tr>
          </tbody>
        </table>
        <table className="ptable">
          <thead><tr><th>Tanggal</th><th>No. Bukti</th><th>Keterangan</th><th className="num">Debit</th><th className="num">Kredit</th><th className="num">Saldo</th></tr></thead>
          <tbody>
            <tr><td>{tanggal(dari)}</td><td /><td>Saldo awal</td><td /><td /><td className="num">{rupiah(awal)}</td></tr>
            {rows.map((r) => (
              <tr key={r.no_bukti}><td>{tanggal(r.tanggal)}</td><td>{r.no_bukti}</td><td>{r.keterangan || JENIS_LABEL[r.jenis]}</td><td className="num">{Number(r.debit) ? rupiah(r.debit) : ''}</td><td className="num">{Number(r.kredit) ? rupiah(r.kredit) : ''}</td><td className="num">{rupiah(r.saldo)}</td></tr>
            ))}
          </tbody>
          <tfoot><tr><td colSpan={3}>JUMLAH / SALDO AKHIR</td><td className="num">{rupiah(db)}</td><td className="num">{rupiah(k)}</td><td className="num">{rupiah(Number(awal) + k - db)}</td></tr></tfoot>
        </table>
        <div style={{ fontSize: '8.5pt', marginTop: '3mm', fontStyle: 'italic' }}>Terbilang saldo akhir: {terbilang(Number(awal) + k - db)}</div>
        <div style={{ fontSize: '7.5pt', marginTop: '6mm', color: '#475569' }}>Dokumen ini dicetak dari Portal Tabungan pada {tanggalWaktu(new Date())} dan sah tanpa tanda tangan.</div>
      </div>,
      { size: 'A4', title: `E-Statement-${d.no_rekening}-${bulan}` },
    );
  };

  if (err) return <div className="portal-body" style={{ marginTop: 20 }}><Alert tone="error">{err}</Alert><div className="mt-2"><Button onClick={onLogout}>Keluar</Button></div></div>;
  if (!d) return <Loading />;

  const progress = d.target ? Math.min(100, (Number(d.saldo) / Number(d.target)) * 100) : 0;
  const bulanOpsi = Array.from({ length: 12 }, (_, i) => {
    const [y, m] = isoDate().split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1 - i, 1));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
  });

  return (
    <>
      <div className="portal-head">
        <div style={{ maxWidth: 640, margin: '0 auto' }} className="row between nowrap-row">
          <div className="row nowrap-row">
            <div className="brand-logo" style={{ width: 46, height: 46 }}><img src={logoSekolah(sekolah)} alt="Logo" /></div>
            <div>
              <div className="small" style={{ opacity: 0.85 }}>Assalamu'alaikum,</div>
              <div className="bold" style={{ fontSize: '1.1rem' }} id="portal-nama">{d.panggilan || d.nama}</div>
            </div>
          </div>
          <div className="portal-nav">
            <button className="btn btn-sm" style={{ background: 'rgba(255,255,255,.15)' }} onClick={() => setPinOpen(true)} title="Ganti PIN"><Icon name="key" /></button>
            <button className="btn btn-sm" style={{ background: 'rgba(255,255,255,.15)' }} onClick={onLogout} title="Keluar" id="portal-keluar"><Icon name="logout" /></button>
          </div>
        </div>
      </div>
      <div className="portal-body stack">
        <div className="saldo-hero" style={{ boxShadow: 'var(--shadow-lg)' }}>
          <div className="label">Saldo tabungan {d.nama}</div>
          <div className="value" id="portal-saldo">{rupiah(d.saldo)}</div>
          <div className="small mono" style={{ opacity: 0.85, position: 'relative', zIndex: 1 }}>{d.no_rekening} · {d.kelas || '-'}</div>
          {Number(d.menunggu) > 0 ? <div className="small mt-1" style={{ position: 'relative', zIndex: 1 }}>Penarikan menunggu persetujuan: {rupiah(d.menunggu)}</div> : null}
        </div>
        <div className="grid grid-3" style={{ gridTemplateColumns: 'repeat(3, minmax(0,1fr))' }}>
          <div className="card" style={{ padding: 12 }}><div className="xs muted">Total menabung</div><div className="bold text-green small">{rupiah(d.total_setor)}</div></div>
          <div className="card" style={{ padding: 12 }}><div className="xs muted">Total diambil</div><div className="bold text-red small">{rupiah(d.total_tarik)}</div></div>
          <div className="card" style={{ padding: 12 }}><div className="xs muted">Transaksi</div><div className="bold small">{d.jumlah_trx}x</div></div>
        </div>
        <Card>
          <div className="row between mb-1">
            <div className="row" style={{ gap: 8 }}><Icon name="target" /><b>Target tabungan</b></div>
            <Button size="sm" variant="ghost" onClick={() => setTargetOpen(true)}>{d.target ? 'Ubah' : 'Atur target'}</Button>
          </div>
          {d.target ? (
            <div className="row nowrap-row" style={{ gap: 16 }} id="celengan-target">
              <Celengan persen={progress} />
              <div className="grow stack" style={{ gap: 4 }}>
                <div className="bold" style={{ fontSize: '1.1rem' }}>{progress.toFixed(0)}%</div>
                <div className="small">{rupiah(d.saldo)} dari {rupiah(d.target)}</div>
                {progress >= 100 ? (
                  <div className="small text-green bold celengan-pesan">MasyaAllah, target tercapai! 🎉</div>
                ) : (
                  <div className="small bold celengan-pesan">Tinggal {rupiah(Math.max(0, Number(d.target) - Number(d.saldo)))} lagi, semangat menabung!</div>
                )}
              </div>
            </div>
          ) : <div className="small muted">Tentukan target (misal untuk beli sepatu baru) agar ananda semangat menabung.</div>}
        </Card>
        <Card title="Perkembangan 12 bulan">
          <LineChart
            width={400}
            height={200}
            labels={d.grafik.map((g) => BULAN_PENDEK[Number(g.bulan.slice(5, 7)) - 1])}
            series={[{ name: 'Saldo', color: '#1D4489', values: d.grafik.map((g) => Number(g.saldo)) }, { name: 'Setoran', color: '#F0A124', values: d.grafik.map((g) => Number(g.setor)) }]}
          />
        </Card>
        <Card noBody title="Riwayat transaksi" actions={
          <>
            <select className="select" style={{ width: 'auto' }} value={bulan} onChange={(e: ChangeEvent<HTMLSelectElement>) => setBulan(e.target.value)} id="portal-bulan">
              {bulanOpsi.map((b) => <option key={b} value={b}>{bulanTahun(b + '-01')}</option>)}
            </select>
            <Button size="sm" variant="secondary" icon="download" onClick={() => void statement()} title="Unduh e-statement (PDF)" id="portal-statement" />
          </>
        }>
          <div style={{ padding: '4px 20px 12px' }}>
            {!mutasi ? <Loading /> : !mutasi.length ? <Empty text="Tidak ada transaksi bulan ini" icon="history" /> : mutasi.map((m) => {
              const masuk = Number(m.kredit) > 0;
              return (
                <div key={m.no_bukti} className="tx-item">
                  <div className={'tx-ico ' + (masuk ? 'tone-green' : 'tone-red')}><Icon name={masuk ? 'in' : 'out'} /></div>
                  <div className="grow">
                    <div className="bold small">{m.keterangan || JENIS_LABEL[m.jenis]}</div>
                    <div className="xs muted">{tanggalWaktu(m.waktu)}</div>
                  </div>
                  <div className="right">
                    <div className={'bold small ' + (masuk ? 'text-green' : 'text-red')}>{masuk ? '+' : '−'}{rupiah(masuk ? m.kredit : m.debit)}</div>
                    <div className="xs muted">Saldo {rupiah(m.saldo)}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
        <p className="center xs muted">Tabungan dibuka {tanggal(d.dibuka_pada)} · {sekolah.nama}</p>
      </div>
      <GantiPin open={pinOpen} wajib={d.harus_ganti} token={token} onClose={() => setPinOpen(false)} onDone={() => { setPinOpen(false); setTick((t) => t + 1); }} />
      <div className="portal-body" style={{ paddingTop: 0 }}><TombolPasang block label="Pasang aplikasi di HP" /></div>
      <TargetModal open={targetOpen} token={token} awal={Number(d.target || 0)} onClose={() => setTargetOpen(false)} onDone={() => { setTargetOpen(false); setTick((t) => t + 1); }} />
    </>
  );
}

function GantiPin({ open, wajib, token, onClose, onDone }: { open: boolean; wajib: boolean; token: string; onClose: () => void; onDone: () => void }) {
  const [lama, setLama] = useState('');
  const [baru, setBaru] = useState('');
  const [baru2, setBaru2] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) { setLama(''); setBaru(''); setBaru2(''); setErr(null); }
  }, [open]);
  const simpan = async () => {
    setErr(null);
    if (!pinValid(lama) || !pinValid(baru)) return setErr('PIN harus 6 digit angka.');
    if (baru !== baru2) return setErr('Konfirmasi PIN baru tidak sama.');
    setBusy(true);
    try {
      const r = await rpc<{ ok: boolean; pesan: string }>('fn_portal_ganti_pin', { p_token: token, p_pin_lama: lama, p_pin_baru: baru });
      if (r.ok) onDone();
      else setErr(r.pesan);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const d = (f: (v: string) => void) => (v: string) => f(v.replace(/\D/g, '').slice(0, 6));
  return (
    <Modal open={open} onClose={() => (wajib ? undefined : onClose())} closeOnBackdrop={!wajib} title={wajib ? 'Ganti PIN awal' : 'Ganti PIN'} footer={<>{!wajib ? <Button variant="secondary" onClick={onClose}>Batal</Button> : null}<Button loading={busy} onClick={() => void simpan()} id="pin-simpan">Simpan PIN</Button></>}>
      <div className="stack">
        {wajib ? <Alert tone="warn">Demi keamanan, ganti PIN awal sebelum melanjutkan.</Alert> : null}
        {err ? <Alert tone="error">{err}</Alert> : null}
        <Field label="PIN lama"><Input value={lama} onChange={d(setLama)} type="password" inputMode="numeric" id="pin-lama" /></Field>
        <Field label="PIN baru (6 digit)"><Input value={baru} onChange={d(setBaru)} type="password" inputMode="numeric" id="pin-baru1" /></Field>
        <Field label="Ulangi PIN baru"><Input value={baru2} onChange={d(setBaru2)} type="password" inputMode="numeric" id="pin-baru2" /></Field>
      </div>
    </Modal>
  );
}

function TargetModal({ open, token, awal, onClose, onDone }: { open: boolean; token: string; awal: number; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState(awal);
  useEffect(() => { if (open) setV(awal); }, [open, awal]);
  const simpan = async () => {
    await rpc('fn_portal_target', { p_token: token, p_target: v || null }).catch(() => undefined);
    onDone();
  };
  return (
    <Modal open={open} onClose={onClose} title="Target tabungan" footer={<><Button variant="secondary" onClick={onClose}>Batal</Button><Button onClick={() => void simpan()}>Simpan</Button></>}>
      <Field label="Nominal target" hint="Kosongkan untuk menghapus target"><MoneyInput value={v} onChange={setV} /></Field>
    </Modal>
  );
}


/** Cincin kemajuan target dengan gambar celengan berkubah di tengah */
function Celengan({ persen }: { persen: number }) {
  const r = 40;
  const kel = 2 * Math.PI * r;
  const isi = Math.max(0, Math.min(100, persen)) / 100 * kel;
  return (
    <svg width="96" height="96" viewBox="0 0 96 96" role="img" aria-label={`Target tercapai ${persen.toFixed(0)} persen`} style={{ flex: 'none' }}>
      <circle cx="48" cy="48" r={r} fill="none" stroke="var(--primary-50)" strokeWidth="9" />
      <circle cx="48" cy="48" r={r} fill="none" stroke="var(--primary)" strokeWidth="9" strokeLinecap="round" strokeDasharray={`${isi} ${kel}`} transform="rotate(-90 48 48)" />
      <g transform="translate(27.6 27.6) scale(1.7)" fill="none" stroke="var(--primary)" strokeWidth="1.45" strokeLinejoin="round" strokeLinecap="round">
        <path d="M12 2.5v1.8M7 10a5 5 0 0 1 10 0M4.5 10h15M5.5 10v9.5a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V10M10.2 12.8h3.6M9.5 20.5v-2a2.5 2.5 0 0 1 5 0v2" />
      </g>
    </svg>
  );
}
