import { useEffect, useRef, useState } from 'react';
import { rpc, urlPrivat } from '../lib/api';
import { useAuth } from '../lib/auth';
import { rupiah, terbilang, errMsg, tanggalWaktu, isoDate, tambahHari, tanggal as fmtTanggal, tglTerimaTersimpan, simpanTglTerima, hitungPotongan, fmtPersen } from '../lib/format';
import { cekSebelumSetor } from '../lib/cekSetoran';
import { toast } from '../lib/toast';
import { JENIS_LABEL, type HasilTransaksi, type JenisTrx, type Nasabah } from '../lib/types';
import { Alert, Avatar, Badge, Button, Field, Input, MoneyInput, Seg } from './ui';
import { Icon } from './Icon';
import { TulisBuku } from './TulisBuku';
import { PesanWA } from './PesanWA';
import { TombolKuitansi } from './TombolKuitansi';

export type ModeTrx = 'setor' | 'tarik';

interface Mutasi { id: string; waktu: string; jenis: JenisTrx; debit: number; kredit: number; saldo: number }

export function KartuNasabahMini({ n, foto }: { n: Nasabah; foto?: string | null }) {
  return (
    <div className="row nowrap-row kartu-mini" style={{ alignItems: 'center' }}>
      <Avatar nama={n.nama} src={foto} size="lg" />
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="bold" style={{ fontSize: '1.1rem' }}>{n.nama}</div>
        <div className="small muted">{n.kelas_nama || 'Tanpa kelas'} · <span className="mono">{n.no_rekening}</span></div>
        <div className="row mt-1" style={{ gap: 6 }}>
          {n.status !== 'aktif' ? <Badge tone="gold">{n.status}</Badge> : null}
          {n.status_rekening !== 'aktif' ? <Badge tone="red">Rekening ditutup</Badge> : null}
        </div>
      </div>
      <div className="right kartu-mini-saldo">
        <div className="xs muted">Saldo</div>
        <div className="bold" style={{ fontFamily: 'var(--font-head)', fontSize: '1.35rem' }} id="saldo-nasabah">{rupiah(n.saldo)}</div>
      </div>
    </div>
  );
}

interface Props {
  nasabah: Nasabah;
  mode: ModeTrx;
  onMode?: (m: ModeTrx) => void;
  onDone?: (h: HasilTransaksi) => void;
  onBaru?: () => void;
  showMutasi?: boolean;
}

/** Form setor/tarik untuk satu nasabah + hasil (cetak kuitansi, WhatsApp) */
export function FormTransaksi({ nasabah, mode, onMode, onDone, onBaru, showMutasi = true }: Props) {
  const { sekolah } = useAuth();
  const p = sekolah.pengaturan;
  const [nominal, setNominal] = useState(0);
  const [ket, setKet] = useState('');
  const hariIni = isoDate();
  const [tgl, setTglState] = useState(() => tglTerimaTersimpan(p.maks_hari_mundur));
  const setTgl = (v: string) => {
    setTglState(v);
    simpanTglTerima(v);
  };
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [hasil, setHasil] = useState<HasilTransaksi | null>(null);
  const [foto, setFoto] = useState<string | null>(null);
  const [mutasi, setMutasi] = useState<Mutasi[]>([]);
  const nominalRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setNominal(0);
    setKet('');
    setErr(null);
    setHasil(null);
    urlPrivat(nasabah.foto_path).then(setFoto);
    if (showMutasi && nasabah.rekening_id) {
      const d = new Date();
      const dari = new Date(d.getFullYear(), d.getMonth() - 6, 1).toISOString().slice(0, 10);
      rpc<Mutasi[]>('fn_mutasi', { p_rekening: nasabah.rekening_id, p_dari: dari, p_sampai: '2999-12-31' })
        .then((r) => setMutasi(r.slice(-5).reverse()))
        .catch(() => setMutasi([]));
    }
    window.setTimeout(() => nominalRef.current?.querySelector('input')?.focus(), 50);
  }, [nasabah.id, nasabah.rekening_id, nasabah.foto_path, showMutasi]);

  const simpan = async () => {
    setErr(null);
    if (!nasabah.rekening_id) return setErr('Nasabah belum memiliki rekening.');
    if (nominal <= 0) return setErr('Masukkan nominal.');
    if (mode === 'tarik' && nominal > Number(nasabah.saldo) - Number(p.saldo_minimal || 0)) {
      return setErr(`Saldo tidak mencukupi. Maksimal penarikan ${rupiah(Math.max(0, Number(nasabah.saldo) - Number(p.saldo_minimal || 0)))}.`);
    }
    const tglTerima = mode === 'setor' && p.fitur.tanggal_terima ? tgl : hariIni;
    if (mode === 'setor' && !(await cekSebelumSetor([{ rekening_id: nasabah.rekening_id, nominal, nama: nasabah.nama }], tglTerima, p))) return;
    setBusy(true);
    try {
      const h = await rpc<HasilTransaksi>(
        mode === 'setor' ? 'fn_setor' : 'fn_tarik',
        mode === 'setor'
          ? { p_rekening_id: nasabah.rekening_id, p_nominal: nominal, p_keterangan: ket || null, p_tanggal: tglTerima === hariIni ? null : tglTerima }
          : { p_rekening_id: nasabah.rekening_id, p_nominal: nominal, p_keterangan: ket || null },
      );
      setHasil(h);
      if (h.status === 'menunggu') toast.info('Penarikan melebihi batas — menunggu persetujuan Kepala Sekolah');
      else toast.success(`${JENIS_LABEL[h.jenis]} ${rupiah(nominal)} berhasil`);
      onDone?.(h);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  if (hasil) {
    const masuk = Number(hasil.kredit) > 0;
    const pot = Number(hasil.potongan || 0);
    const infoPot = !masuk && pot > 0 ? `\nUang diterima: *${rupiah(Number(hasil.debit) - pot)}* (${p.potongan_nama.toLowerCase()} ${fmtPersen(p.potongan_persen)}: ${rupiah(pot)}).` : '';
    const pesanWa = (
      `Assalamu'alaikum ${nasabah.nama_wali || 'Bapak/Ibu'},\n` +
        (hasil.status === 'menunggu'
          ? `Pengajuan penarikan tabungan ananda *${hasil.nasabah_nama}* sebesar *${rupiah(hasil.debit)}* sedang menunggu persetujuan.`
          : `Telah diterima ${masuk ? 'setoran' : 'penarikan'} tabungan ananda *${hasil.nasabah_nama}* sebesar *${rupiah(masuk ? hasil.kredit : hasil.debit)}* (${hasil.no_bukti}).${infoPot}\nSaldo saat ini: *${rupiah(hasil.saldo_setelah)}*.`) +
        `\n\n${sekolah.nama}`
    );
    return (
      <div className="stack flash-ok" style={{ borderRadius: 14 }}>
        <Alert tone={hasil.status === 'menunggu' ? 'warn' : 'success'}>
          {hasil.status === 'menunggu' ? (
            <>Pengajuan penarikan <b>{rupiah(hasil.debit)}</b> dicatat ({hasil.no_bukti}) dan <b>menunggu persetujuan</b>. Saldo belum berkurang.</>
          ) : (
            <><b>{JENIS_LABEL[hasil.jenis]} berhasil.</b> {hasil.no_bukti} · dicatat {tanggalWaktu(hasil.waktu)}{hasil.tanggal && hasil.tanggal !== hariIni ? <> · <b>tanggal terima {fmtTanggal(hasil.tanggal)}</b></> : null}</>
          )}
        </Alert>
        <div className="grid grid-2">
          <div className="card stat">
            <div className={'stat-ico ' + (masuk ? 'tone-green' : 'tone-red')}><Icon name={masuk ? 'in' : 'out'} /></div>
            <div>
              <div className="stat-label">{masuk ? 'Setoran' : 'Penarikan'}</div>
              <div className="stat-value">{rupiah(masuk ? hasil.kredit : hasil.debit)}</div>
              {!masuk && pot > 0 ? <div className="small" id="hasil-diterima">Diterima wali <b>{rupiah(Number(hasil.debit) - pot)}</b> · {p.potongan_nama.toLowerCase()} {rupiah(pot)}</div> : null}
            </div>
          </div>
          <div className="card stat">
            <div className="stat-ico tone-primary"><Icon name="wallet" /></div>
            <div><div className="stat-label">Saldo sekarang</div><div className="stat-value" id="saldo-hasil">{rupiah(hasil.saldo)}</div></div>
          </div>
        </div>
        {hasil.status === 'sukses' && p.fitur.cetak_buku && p.mode_buku !== 'cetak' && hasil.rekening_id ? (
          <TulisBuku rekeningId={hasil.rekening_id} ringkas />
        ) : null}
        <div className="row">
          <TombolKuitansi ambil={() => hasil} label="Cetak kuitansi" id="btn-cetak-kuitansi" />
          <PesanWA hp={nasabah.hp_wali} pesan={pesanWa} labelKirim="WhatsApp wali" id="btn-salin-pesan" />
          {onBaru ? <Button variant="secondary" icon="plus" onClick={onBaru} id="btn-trx-baru">Transaksi baru</Button> : null}
          <Button variant="ghost" onClick={() => { setHasil(null); setNominal(0); }}>Lagi untuk {nasabah.panggilan || nasabah.nama.split(' ')[0]}</Button>
        </div>
      </div>
    );
  }

  const potPrev = mode === 'tarik' ? hitungPotongan(nominal, p.potongan_persen, p.fitur.potongan && !nasabah.bebas_potongan) : 0;
  const bisa = nasabah.status_rekening === 'aktif' && (mode === 'tarik' || nasabah.status === 'aktif');
  return (
    <div className="stack">
      <KartuNasabahMini n={nasabah} foto={foto} />
      {onMode ? (
        <Seg value={mode} onChange={onMode} items={[{ value: 'setor', label: <span className="row" style={{ gap: 6 }}><Icon name="in" size={15} /> Setor</span> }, { value: 'tarik', label: <span className="row" style={{ gap: 6 }}><Icon name="out" size={15} /> Tarik</span> }]} />
      ) : null}
      {!bisa ? (
        <Alert tone="warn">{nasabah.status_rekening !== 'aktif' ? 'Rekening sudah ditutup.' : `Nasabah berstatus ${nasabah.status}; hanya penarikan yang dapat dilakukan.`}</Alert>
      ) : (
        <>
          {err ? <Alert tone="error">{err}</Alert> : null}
          <div ref={nominalRef}>
            <Field label={mode === 'setor' ? 'Nominal setoran' : 'Nominal penarikan'} hint={nominal ? terbilang(nominal) : undefined}>
              <MoneyInput value={nominal} onChange={setNominal} onEnter={() => void simpan()} id="nominal" />
            </Field>
          </div>
          <div className="chip-row">
            {p.nominal_cepat.map((v) => (
              <button key={v} type="button" className="chip" onClick={() => setNominal(v)}>{rupiah(v)}</button>
            ))}
            {mode === 'tarik' ? <button type="button" className="chip" onClick={() => setNominal(Math.max(0, Number(nasabah.saldo) - Number(p.saldo_minimal || 0)))}>Semua saldo</button> : null}
          </div>
          {mode === 'setor' && p.fitur.tanggal_terima ? (
            <Field label="Tanggal uang diterima" hint={tgl !== hariIni ? 'Setoran dicatat untuk tanggal ini (uang dititipkan sebelumnya).' : 'Ubah bila uang dititipkan pada hari sebelumnya.'}>
              <Input type="date" value={tgl} onChange={(v) => setTgl(v || hariIni)} min={tambahHari(hariIni, -p.maks_hari_mundur)} max={hariIni} id="tgl-terima" />
            </Field>
          ) : null}
          {mode === 'tarik' && p.fitur.potongan && nasabah.bebas_potongan ? (
            <div className="xs muted" id="info-bebas-potongan">Nasabah ini <b>bebas {p.potongan_nama.toLowerCase()}</b>, uang diterima utuh.</div>
          ) : null}
          {mode === 'tarik' && potPrev > 0 ? (
            <div className="potongan-info" id="info-potongan">
              <div className="row between"><span>Saldo berkurang</span><b>{rupiah(nominal)}</b></div>
              <div className="row between"><span>{p.potongan_nama} {fmtPersen(p.potongan_persen)}</span><b>− {rupiah(potPrev)}</b></div>
              <div className="row between potongan-terima"><span>Uang diterima wali</span><b>{rupiah(nominal - potPrev)}</b></div>
            </div>
          ) : null}
          {mode === 'tarik' && p.fitur.persetujuan && p.batas_tarik_persetujuan > 0 && nominal > p.batas_tarik_persetujuan ? (
            <Alert tone="info">Penarikan di atas {rupiah(p.batas_tarik_persetujuan)} memerlukan persetujuan Kepala Sekolah.</Alert>
          ) : null}
          <Field label="Keterangan (opsional)"><Input value={ket} onChange={setKet} placeholder={mode === 'setor' ? 'Setoran tunai' : 'Penarikan tunai'} onEnter={() => void simpan()} /></Field>
          <Button size="lg" variant={mode === 'setor' ? 'success' : 'danger'} icon={mode === 'setor' ? 'in' : 'out'} loading={busy} onClick={() => void simpan()} block id="btn-simpan-trx">
            Simpan {mode === 'setor' ? 'setoran' : 'penarikan'} {nominal ? rupiah(nominal) : ''}
          </Button>
          <div className="xs muted center">Tekan <span className="kbd">Enter</span> untuk menyimpan</div>
        </>
      )}
      {showMutasi && mutasi.length ? (
        <div>
          <div className="small bold mb-1">Transaksi terakhir</div>
          {mutasi.map((m) => (
            <div key={m.id} className="row between small" style={{ padding: '6px 0', borderBottom: '1px dashed var(--border)' }}>
              <span className="muted">{tanggalWaktu(m.waktu)} · {JENIS_LABEL[m.jenis]}</span>
              <span className={Number(m.kredit) > 0 ? 'text-green bold' : 'text-red bold'}>{Number(m.kredit) > 0 ? '+' : '−'}{rupiah(Number(m.kredit) || m.debit)}</span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
