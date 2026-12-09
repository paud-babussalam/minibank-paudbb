import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { rpc, run } from '../lib/api';
import { useData } from '../lib/useData';
import { useAuth } from '../lib/auth';
import { rupiah, angka, tanggal, tanggalWaktu, isoDate, errMsg, terbilang, tambahHari, fmtPersen } from '../lib/format';
import { toast } from '../lib/toast';
import { cetak } from '../lib/print';
import { Alert, Badge, Button, Card, Empty, Field, Input, Loading, MoneyInput, PageHead, Select, Stat, Textarea, confirmDialog } from '../components/ui';
import { Kop, TtdRow, ttdDokumen } from '../print/Kop';
import { judulTutupKas, saranPeriode, type SaranPeriode } from '../lib/periodeKas';

interface TutupKas {
  id: string; tanggal: string; dari: string | null; jumlah_trx: number; total_kredit: number; total_debit: number; kas_sistem: number; kas_fisik: number;
  selisih: number; catatan: string | null; dibuka_kembali: boolean; created_at: string; petugas_id: string | null;
}

const PECAHAN = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100];

function labelPeriode(t: { dari: string | null; tanggal: string }): string {
  return t.dari && t.dari !== t.tanggal ? `${tanggal(t.dari)} – ${tanggal(t.tanggal)}` : tanggal(t.tanggal);
}

export function TutupKasPage() {
  const { profile, sekolah } = useAuth();
  const admin = profile?.peran === 'super_admin';
  const periode = sekolah.pengaturan.mode_tutup_kas === 'periode';
  const p = sekolah.pengaturan;
  const [sampaiManual, setSampaiManual] = useState('');
  const [dariManual, setDariManual] = useState('');

  const [hitung, setHitung] = useState<Record<number, string>>({});
  const [manual, setManual] = useState(0);
  const [pakaiPecahan, setPakaiPecahan] = useState(true);
  const [catatan, setCatatan] = useState('');
  const [busy, setBusy] = useState(false);

  const ring = useData(async () => {
    const hari = isoDate();
    let sampai = sampaiManual;
    let saran: SaranPeriode | null = null;
    if (!sampai) {
      const terakhir = await run<{ tanggal: string } | null>(supabase.from('tutup_kas').select('tanggal').eq('dibuka_kembali', false).lte('tanggal', hari).order('tanggal', { ascending: false }).limit(1).maybeSingle());
      if (terakhir && terakhir.tanggal === hari) sampai = hari;
    }
    // tanggal awal otomatis = sehari setelah tutup kas terakhir sebelum tanggal akhir
    const acuan = sampai || tambahHari(hari, 1);
    const last = await run<{ tanggal: string } | null>(supabase.from('tutup_kas').select('tanggal').eq('dibuka_kembali', false).lt('tanggal', acuan).order('tanggal', { ascending: false }).limit(1).maybeSingle());
    let dariAuto: string;
    if (last) dariAuto = tambahHari(last.tanggal, 1);
    else {
      const first = await run<{ tanggal: string } | null>(supabase.from('transaksi').select('tanggal').order('tanggal').limit(1).maybeSingle());
      dariAuto = first && first.tanggal < acuan ? first.tanggal : sampai || hari;
    }
    let dari: string;
    if (!periode) {
      sampai = sampai || hari;
      dari = sampai;
    } else {
      if (!sampai) {
        const aktif = await rpc<string[]>('fn_tanggal_aktif_kas', { p_dari: dariAuto, p_sampai: hari }).catch(() => undefined);
        saran = saranPeriode(dariAuto, hari, p, aktif);
        sampai = saran.sampai;
      }
      dari = dariManual && dariManual <= sampai ? dariManual : dariAuto;
      if (dari > sampai) dari = sampai;
    }
    const rows = await run<{ kredit: number; debit: number }[]>(supabase.from('transaksi').select('kredit,debit').gte('tanggal', dari).lte('tanggal', sampai).eq('status', 'sukses'));
    const sistem = await rpc<number>('fn_kas_sistem', { p_sampai: sampai });
    const menunggu = await run<{ id: string }[]>(supabase.from('transaksi').select('id').eq('status', 'menunggu').lte('tanggal', sampai));
    const tk = await run<TutupKas | null>(supabase.from('tutup_kas').select('*').eq('tanggal', sampai).maybeSingle());
    return { dari, sampai, saran, n: rows.length, k: rows.reduce((a, r) => a + Number(r.kredit), 0), d: rows.reduce((a, r) => a + Number(r.debit), 0), sistem: Number(sistem), menunggu: menunggu.length, tk };
  }, [sampaiManual, dariManual, periode, p.periode_tutup_kas, p.hari_tutup_kas]);
  const riwayat = useData(() => run<TutupKas[]>(supabase.from('tutup_kas').select('*').order('tanggal', { ascending: false }).limit(60)), [ring.data]);

  const totalPecahan = PECAHAN.reduce((a, p) => a + p * (parseInt(hitung[p] || '0', 10) || 0), 0);
  const fisik = pakaiPecahan ? totalPecahan : manual;
  const selisih = ring.data ? fisik - ring.data.sistem : 0;
  const sudahTutup = !!ring.data?.tk && !ring.data.tk.dibuka_kembali;
  const tgl = ring.data?.sampai || isoDate();
  const lbl = ring.data ? labelPeriode({ dari: ring.data.dari, tanggal: tgl }) : '';

  const tutup = async () => {
    const r = await confirmDialog({
      title: 'Tutup kas',
      message: <>Tutup kas <b>{lbl}</b> dengan kas fisik <b>{rupiah(fisik)}</b> (selisih {rupiah(selisih)})? Setelah ditutup, transaksi pada periode ini tidak dapat ditambahkan.</>,
      okText: 'Tutup kas',
    });
    if (!r.ok) return;
    setBusy(true);
    try {
      await rpc('fn_tutup_kas', {
        p_tanggal: tgl,
        p_kas_fisik: fisik,
        p_catatan: [catatan, pakaiPecahan ? 'Pecahan: ' + PECAHAN.filter((p) => parseInt(hitung[p] || '0', 10) > 0).map((p) => `${angka(p)}×${hitung[p]}`).join(', ') : ''].filter(Boolean).join(' · ') || null,
        p_dari: periode ? ring.data?.dari : null,
      });
      toast.success('Kas ditutup');
      ring.reload();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const buka = async (t: string) => {
    const r = await confirmDialog({ title: 'Buka kembali kas', message: `Buka kembali kas yang berakhir ${tanggal(t)}? Transaksi dapat dicatat lagi dan kas harus ditutup ulang.`, danger: true, okText: 'Buka kas' });
    if (!r.ok) return;
    try {
      await rpc('fn_buka_kas', { p_tanggal: t });
      toast.success('Kas dibuka kembali');
      ring.reload();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const beritaAcara = (t: TutupKas) =>
    cetak(
      <div className="sheet" style={{ width: '190mm' }}>
        <Kop sekolah={sekolah} />
        <div className="doc-title">Berita Acara {judulTutupKas(sekolah.pengaturan)} Tabungan</div>
        <div className="doc-sub">Periode {labelPeriode(t)}</div>
        <p style={{ fontSize: '10pt' }}>Pada hari ini telah dilakukan penghitungan uang kas tabungan siswa secara bersama-sama dengan hasil sebagai berikut:</p>
        <table className="ptable">
          <tbody>
            <tr><td>Jumlah transaksi</td><td className="num">{angka(t.jumlah_trx)}</td></tr>
            <tr><td>Total setoran (kredit)</td><td className="num">{rupiah(t.total_kredit)}</td></tr>
            <tr><td>Total penarikan (debit)</td><td className="num">{rupiah(t.total_debit)}</td></tr>
            <tr><td>Kas tunai menurut sistem</td><td className="num">{rupiah(t.kas_sistem)}</td></tr>
            <tr><td>Kas fisik dihitung</td><td className="num">{rupiah(t.kas_fisik)}</td></tr>
          </tbody>
          <tfoot><tr><td>SELISIH (fisik − sistem)</td><td className="num">{rupiah(t.selisih)}</td></tr></tfoot>
        </table>
        <div style={{ fontSize: '9pt', marginTop: '3mm' }}>Terbilang kas fisik: <i>{terbilang(t.kas_fisik)}</i></div>
        {t.catatan ? <div style={{ fontSize: '9pt', marginTop: '2mm' }}>Catatan: {t.catatan}</div> : null}
        <TtdRow kota={sekolah.kota} tanggal={tanggal(t.tanggal)} items={ttdDokumen(sekolah, profile?.nama, 'Guru / Petugas', profile?.peran)} />
      </div>,
      { size: 'A4', title: 'Berita-Acara-Tutup-Kas-' + t.tanggal },
    );

  return (
    <>
      <PageHead
        title={judulTutupKas(p)}
        desc={periode ? 'Hitung uang fisik bersama Kepala Sekolah (mis. tiap Jumat), bandingkan dengan sistem, lalu kunci periode itu.' : 'Hitung uang fisik, bandingkan dengan saldo sistem, lalu kunci transaksi hari itu.'}
        actions={
          <>
            {periode ? <><span className="small muted">Dari</span><Input type="date" value={ring.data?.dari || ''} onChange={setDariManual} max={tgl} id="tk-dari" /></> : null}
            <span className="small muted">{periode ? 's.d.' : 'Tanggal'}</span>
            <Input type="date" value={ring.data?.sampai || ''} onChange={(v) => { setSampaiManual(v); setDariManual(''); }} max={isoDate()} id="tk-sampai" />
            {sampaiManual ? <Button size="sm" variant="ghost" onClick={() => { setSampaiManual(''); setDariManual(''); }}>Periode otomatis</Button> : null}
          </>
        }
      />
      {ring.loading && !ring.data ? <Loading /> : null}
      {ring.data ? (
        <div className="stack">
          <div className="grid grid-4">
            <Stat label={periode ? 'Transaksi periode ini' : 'Transaksi'} value={angka(ring.data.n)} icon="list" sub={periode ? lbl : undefined} />
            <Stat label="Setoran" value={rupiah(ring.data.k)} icon="in" tone="green" />
            <Stat label="Penarikan" value={rupiah(ring.data.d)} icon="out" tone="red" />
            <Stat label="Kas tunai menurut sistem" value={rupiah(ring.data.sistem)} icon="wallet" tone="gold" sub="Total tabungan − yang sudah diserahkan/di bank" />
          </div>
          {ring.data.saran?.jatuhTempo && !sudahTutup ? (
            <Alert tone="warn">
              <b>{ring.data.saran.keterangan}</b>
              {ring.data.saran.terlewat > 1 ? <> Ada {ring.data.saran.terlewat} periode yang belum ditutup — tutup satu per satu mulai dari yang terlama (yang ditampilkan sekarang).</> : null}
            </Alert>
          ) : ring.data.saran?.keterangan && !sudahTutup ? <Alert tone="info">{ring.data.saran.keterangan}</Alert> : null}
          {ring.data.menunggu ? <Alert tone="warn">Masih ada {ring.data.menunggu} penarikan menunggu persetujuan. Proses dahulu sebelum tutup kas.</Alert> : null}
          {sudahTutup && ring.data.tk ? (
            <Alert tone="success">
              Kas {labelPeriode(ring.data.tk)} sudah ditutup pada {tanggalWaktu(ring.data.tk.created_at)} · kas fisik {rupiah(ring.data.tk.kas_fisik)} · selisih <b>{rupiah(ring.data.tk.selisih)}</b>.{' '}
              <Button size="sm" variant="secondary" icon="printer" onClick={() => ring.data?.tk && void beritaAcara(ring.data.tk)}>Berita acara</Button>
              {admin ? <> <Button size="sm" variant="ghost" icon="unlock" onClick={() => void buka(tgl)}>Buka kembali</Button></> : null}
            </Alert>
          ) : (
            <Card title="Hitung kas fisik" actions={<Select value={pakaiPecahan ? 'p' : 'm'} onChange={(v) => setPakaiPecahan(v === 'p')} options={[{ value: 'p', label: 'Hitung per pecahan' }, { value: 'm', label: 'Isi total langsung' }]} />}>
              <div className="grid grid-21">
                <div>
                  {pakaiPecahan ? (
                    <div className="table-wrap">
                      <table className="table">
                        <thead><tr><th>Pecahan</th><th style={{ width: 120 }}>Lembar/keping</th><th className="num">Jumlah</th></tr></thead>
                        <tbody>
                          {PECAHAN.map((p) => (
                            <tr key={p}>
                              <td className="bold">{rupiah(p)}</td>
                              <td><Input value={hitung[p] || ''} onChange={(v) => setHitung({ ...hitung, [p]: v.replace(/\D/g, '') })} inputMode="numeric" id={'pec-' + p} /></td>
                              <td className="num">{rupiah(p * (parseInt(hitung[p] || '0', 10) || 0))}</td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot><tr><td colSpan={2}>Total kas fisik</td><td className="num">{rupiah(totalPecahan)}</td></tr></tfoot>
                      </table>
                    </div>
                  ) : (
                    <Field label="Total kas fisik"><MoneyInput value={manual} onChange={setManual} id="kas-fisik" /></Field>
                  )}
                </div>
                <div className="stack">
                  {periode ? <Alert tone="info">Sebaiknya uang dihitung oleh <b>Kepala Sekolah</b>, disaksikan guru, lalu berita acara ditandatangani berdua.</Alert> : null}
                  <dl className="kv">
                    <dt>Periode</dt><dd>{lbl}</dd>
                    <dt>Kas sistem</dt><dd>{rupiah(ring.data.sistem)}</dd>
                    <dt>Kas fisik</dt><dd>{rupiah(fisik)}</dd>
                    <dt>Selisih</dt><dd className={selisih === 0 ? 'text-green' : 'text-red'} id="kas-selisih">{rupiah(selisih)}{selisih === 0 ? ' ✓' : selisih > 0 ? ' (lebih)' : ' (kurang)'}</dd>
                  </dl>
                  <Field label="Catatan"><Textarea value={catatan} onChange={setCatatan} rows={2} placeholder="Wajib dijelaskan bila ada selisih" /></Field>
                  <Button size="lg" icon="lock" loading={busy} disabled={!!ring.data.menunggu || tgl > isoDate()} onClick={() => void tutup()} id="btn-tutup-kas">Tutup kas {lbl}</Button>
                </div>
              </div>
            </Card>
          )}
        </div>
      ) : null}
      <Card noBody title="Riwayat tutup kas" className="mt-3">
        {riwayat.data && !riwayat.data.length ? <Empty text="Belum ada riwayat" icon="lock" /> : null}
        {riwayat.data?.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Periode</th><th className="num">Trx</th><th className="num">Kredit</th><th className="num">Debit</th><th className="num">Kas sistem</th><th className="num">Kas fisik</th><th className="num">Selisih</th><th>Status</th><th /></tr></thead>
              <tbody>
                {riwayat.data.map((t) => (
                  <tr key={t.id}>
                    <td>{labelPeriode(t)}</td><td className="num">{t.jumlah_trx}</td><td className="num">{rupiah(t.total_kredit)}</td><td className="num">{rupiah(t.total_debit)}</td>
                    <td className="num">{rupiah(t.kas_sistem)}</td><td className="num">{rupiah(t.kas_fisik)}</td>
                    <td className={'num bold ' + (Number(t.selisih) === 0 ? 'text-green' : 'text-red')}>{rupiah(t.selisih)}</td>
                    <td>{t.dibuka_kembali ? <Badge tone="gold">Dibuka</Badge> : <Badge tone="green">Ditutup</Badge>}</td>
                    <td className="right nowrap">
                      <Button size="sm" variant="ghost" icon="printer" title="Berita acara" onClick={() => void beritaAcara(t)} />
                      {admin && !t.dibuka_kembali ? <Button size="sm" variant="ghost" icon="unlock" title="Buka kembali" onClick={() => void buka(t.tanggal)} /> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Card>
    </>
  );
}

type JenisKas = 'setor_bank' | 'tarik_bank' | 'bayar_jasa';
interface KasBank { id: string; tanggal: string; jenis: JenisKas; nominal: number; keterangan: string | null; created_at: string }

export function KasBankPage() {
  const { profile, sekolah } = useAuth();
  const ops = profile?.peran === 'super_admin' || profile?.peran === 'petugas';
  const admin = profile?.peran === 'super_admin';
  const [tgl, setTgl] = useState(isoDate());
  const [jenis, setJenis] = useState<JenisKas>('setor_bank');
  const p = sekolah.pengaturan;
  const [nominal, setNominal] = useState(0);
  const [ket, setKet] = useState('');
  const [busy, setBusy] = useState(false);
  const list = useData(() => run<KasBank[]>(supabase.from('kas_bank').select('*').order('tanggal', { ascending: false }).order('created_at', { ascending: false }).limit(200)), []);
  const posisi = useData(async () => {
    const [tangan, jasa, all] = await Promise.all([
      rpc<number>('fn_kas_sistem', { p_sampai: isoDate() }),
      rpc<number>('fn_saldo_jasa', {}),
      run<{ saldo: number }[]>(supabase.from('rekening').select('saldo')),
    ]);
    const total = all.reduce((a, r) => a + Number(r.saldo), 0);
    // kas di tangan + bank = saldo tabungan + jasa pengelola yang belum dibayarkan
    return { tangan: Number(tangan), total, jasa: Number(jasa), bank: total + Number(jasa) - Number(tangan) };
  }, [list.data]);

  const simpan = async () => {
    if (nominal <= 0) return toast.error('Isi nominal');
    setBusy(true);
    try {
      await rpc('fn_catat_kas_bank', { p_tanggal: tgl, p_jenis: jenis, p_nominal: nominal, p_keterangan: ket || null });
      toast.success('Tercatat');
      setNominal(0);
      setKet('');
      list.reload();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const hapus = async (k: KasBank) => {
    if (!(await confirmDialog({ title: 'Hapus catatan', message: 'Hapus catatan kas bank ini?', danger: true, okText: 'Hapus' })).ok) return;
    try {
      await rpc('fn_hapus_kas_bank', { p_id: k.id });
      list.reload();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <>
      <PageHead title="Kas Bank / Brankas" desc="Catat uang tunai yang diserahkan guru ke Kepala Sekolah, brankas, atau rekening bank sekolah — agar uang yang dipegang guru selalu jelas." />
      <div className="grid grid-3">
        <Stat label="Total saldo tabungan siswa" value={rupiah(posisi.data?.total ?? 0)} icon="wallet" />
        <Stat label="Kas di tangan (tunai)" value={rupiah(posisi.data?.tangan ?? 0)} icon="celengan" tone="gold" />
        <Stat label="Disimpan di bank/brankas" value={rupiah(posisi.data?.bank ?? 0)} icon="bank" tone="sky" />
      </div>
      {p.fitur.potongan || (posisi.data?.jasa ?? 0) > 0 ? (
        <div className="mt-2" id="info-jasa">
          <Alert tone="info">
            <b>{p.potongan_nama} terkumpul (belum dibayarkan): {rupiah(posisi.data?.jasa ?? 0)}</b> — dari potongan {fmtPersen(p.potongan_persen)} setiap penarikan. Uang ini termasuk dalam kas di tangan. Saat dibayarkan ke pengelola, catat di bawah dengan jenis <b>Bayar {p.potongan_nama.toLowerCase()}</b>.
          </Alert>
        </div>
      ) : null}
      <div className="grid grid-12 mt-2">
        {ops ? (
          <Card title="Catat mutasi kas bank">
            <div className="stack">
              <Field label="Jenis"><Select value={jenis} onChange={(v) => setJenis(v as JenisKas)} options={[{ value: 'setor_bank', label: 'Serahkan ke bank / brankas / Kepala Sekolah' }, { value: 'tarik_bank', label: 'Ambil kembali dari bank / brankas' }, ...(p.fitur.potongan || (posisi.data?.jasa ?? 0) > 0 ? [{ value: 'bayar_jasa', label: `Bayar ${p.potongan_nama.toLowerCase()} (dari potongan)` }] : [])]} id="kas-jenis" /></Field>
              <Field label="Tanggal"><Input type="date" value={tgl} onChange={setTgl} /></Field>
              <Field label="Nominal"><MoneyInput value={nominal} onChange={setNominal} big={false} id="kb-nominal" /></Field>
              <Field label="Keterangan"><Input value={ket} onChange={setKet} placeholder="mis. Setor ke BSI no. rek ..." /></Field>
              <Button loading={busy} onClick={() => void simpan()} icon="check" id="kb-simpan">Simpan</Button>
            </div>
          </Card>
        ) : <div />}
        <Card noBody title="Riwayat">
          {list.data && !list.data.length ? <Empty text="Belum ada catatan" icon="bank" /> : null}
          {list.data?.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Tanggal</th><th>Jenis</th><th className="num">Nominal</th><th>Keterangan</th><th /></tr></thead>
                <tbody>
                  {list.data.map((k) => (
                    <tr key={k.id}>
                      <td>{tanggal(k.tanggal)}</td>
                      <td>{k.jenis === 'setor_bank' ? <Badge tone="sky">Diserahkan</Badge> : k.jenis === 'bayar_jasa' ? <Badge tone="green">Bayar jasa</Badge> : <Badge tone="gold">Diambil kembali</Badge>}</td>
                      <td className="num bold">{rupiah(k.nominal)}</td>
                      <td>{k.keterangan || '-'}</td>
                      <td className="right">{admin ? <Button size="sm" variant="ghost" icon="trash" title="Hapus" onClick={() => void hapus(k)} /> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </Card>
      </div>
    </>
  );
}
