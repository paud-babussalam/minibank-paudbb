import { useEffect, useState } from 'react';
import { getKelas, rpc, run } from '../lib/api';
import { supabase } from '../lib/supabase';
import { useData } from '../lib/useData';
import { useAuth } from '../lib/auth';
import { navigate, useLocation } from '../lib/router';
import { rupiah, angka, errMsg, tanggalHari, isoDate, tanggal, tambahHari, tglTerimaTersimpan, simpanTglTerima } from '../lib/format';
import { cekSebelumSetor } from '../lib/cekSetoran';
import { toast } from '../lib/toast';
import type { Nasabah } from '../lib/types';
import { Alert, Button, Card, Empty, Field, Input, Loading, MoneyInput, PageHead, Select, confirmDialog } from '../components/ui';
import { NasabahPicker } from '../components/NasabahPicker';
import { FormTransaksi, type ModeTrx } from '../components/FormTransaksi';
import { Icon } from '../components/Icon';
import { cetak } from '../lib/print';
import { Kop, TtdRow } from '../print/Kop';

export function TransaksiPage() {
  const loc = useLocation();
  const [mode, setMode] = useState<ModeTrx>(loc.query.get('mode') === 'tarik' ? 'tarik' : 'setor');
  const [nasabah, setNasabah] = useState<Nasabah | null>(null);
  const rek = loc.query.get('rek');

  useEffect(() => {
    if (!rek) return;
    supabase.from('v_nasabah').select('*').eq('rekening_id', rek).maybeSingle().then(({ data }) => {
      if (data) setNasabah(data as Nasabah);
    });
  }, [rek]);

  const pilih = (n: Nasabah) => {
    setNasabah(n);
    if (rek) navigate('/transaksi?mode=' + mode, true);
  };

  return (
    <>
      <PageHead title="Setor & Tarik" desc="Cari nasabah atau scan QR buku tabungan, lalu masukkan nominal." />
      <div className="grid grid-21">
        <Card>
          <div className="stack">
            <NasabahPicker onSelect={pilih} autoFocus={!nasabah} id="picker" />
            {nasabah ? (
              <FormTransaksi
                key={nasabah.id}
                nasabah={nasabah}
                mode={mode}
                onMode={setMode}
                onDone={(h) => setNasabah((n) => (n ? { ...n, saldo: h.saldo } : n))}
                onBaru={() => {
                  setNasabah(null);
                  window.setTimeout(() => document.getElementById('picker')?.focus(), 30);
                }}
              />
            ) : (
              <Empty text="Pilih nasabah terlebih dahulu" icon="user" />
            )}
          </div>
        </Card>
        <div className="stack">
          <Card title="Tips cepat">
            <div className="stack small">
              <div className="row nowrap-row"><Icon name="scan" /><span>Tekan <span className="kbd">F2</span> di mana saja untuk scan buku tabungan.</span></div>
              <div className="row nowrap-row"><Icon name="keyboard" /><span>Scanner USB: arahkan ke QR saat kolom pencarian aktif.</span></div>
              <div className="row nowrap-row"><Icon name="layers" /><span>Banyak siswa sekaligus? Gunakan <a href="#/kolektif">Setoran Kolektif</a> atau <a href="#/scan">Scan Beruntun</a>.</span></div>
            </div>
          </Card>
          <RingkasanHariIni />
        </div>
      </div>
    </>
  );
}

function RingkasanHariIni() {
  const { data } = useData(async () => {
    const hari = isoDate();
    const rows = await run<{ kredit: number; debit: number; status: string }[]>(
      supabase.from('transaksi').select('kredit,debit,status').eq('tanggal', hari).eq('status', 'sukses'),
    );
    return { setor: rows.reduce((a, r) => a + Number(r.kredit), 0), tarik: rows.reduce((a, r) => a + Number(r.debit), 0), n: rows.length };
  }, []);
  return (
    <Card title="Hari ini">
      <dl className="kv">
        <dt>Transaksi</dt><dd>{angka(data?.n ?? 0)}</dd>
        <dt>Setoran</dt><dd className="text-green">{rupiah(data?.setor ?? 0)}</dd>
        <dt>Penarikan</dt><dd className="text-red">{rupiah(data?.tarik ?? 0)}</dd>
      </dl>
    </Card>
  );
}

/* ------------------ Setoran kolektif per kelas ------------------ */
export function KolektifPage() {
  const { sekolah, profile } = useAuth();
  const p = sekolah.pengaturan;
  const kelas = useData(() => getKelas(), []);
  const hariIni = isoDate();
  const [kelasId, setKelasId] = useState('');
  const [nilai, setNilai] = useState<Record<string, number>>({});
  const [isiSemua, setIsiSemua] = useState(0);
  const [ket, setKet] = useState('');
  const [tgl, setTglState] = useState(() => tglTerimaTersimpan(p.maks_hari_mundur));
  const setTgl = (v: string) => { setTglState(v); simpanTglTerima(v); };
  const [totalFisik, setTotalFisik] = useState(0);
  const [busy, setBusy] = useState(false);
  const [hasil, setHasil] = useState<{ jumlah: number; total: number; tanggal: string; items: { rekening_id: string; nominal: number; saldo_setelah: number; no_bukti: string }[] } | null>(null);
  const siswa = useData(async () => (kelasId ? run<Nasabah[]>(supabase.from('v_nasabah').select('*').eq('kelas_id', kelasId).eq('status', 'aktif').eq('status_rekening', 'aktif').order('nama')) : []), [kelasId]);

  useEffect(() => {
    setNilai({});
    setHasil(null);
    setTotalFisik(0);
  }, [kelasId]);

  const items = (siswa.data || []).filter((s) => (nilai[s.id] || 0) > 0 && s.rekening_id);
  const total = items.reduce((a, s) => a + (nilai[s.id] || 0), 0);
  const kelasObj = kelas.data?.find((k) => k.id === kelasId);
  const namaKelas = kelasObj?.nama || '';
  const pakaiKontrol = p.fitur.total_kontrol;
  const selisih = totalFisik - total;
  const kontrolOk = !pakaiKontrol || (totalFisik > 0 && selisih === 0);
  const tglTerima = p.fitur.tanggal_terima ? tgl : hariIni;

  const isiTerakhir = async () => {
    const ids = (siswa.data || []).map((s) => s.rekening_id).filter(Boolean) as string[];
    if (!ids.length) return;
    try {
      const rows = await rpc<{ rekening_id: string; nominal: number }[]>('fn_setoran_terakhir', { p_rekening: ids });
      const m = new Map(rows.map((r) => [r.rekening_id, Number(r.nominal)]));
      setNilai(Object.fromEntries((siswa.data || []).map((s) => [s.id, m.get(s.rekening_id as string) || 0])));
      toast.info('Nominal diisi dari setoran terakhir tiap siswa. Ubah yang tidak menabung / berbeda.');
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const simpan = async () => {
    if (!items.length) return;
    if (!kontrolOk) {
      toast.error(totalFisik ? `Total uang fisik berbeda ${rupiah(Math.abs(selisih))} dari jumlah isian. Periksa kembali.` : 'Hitung uang fisik dan isi total kontrol terlebih dahulu.');
      document.getElementById('kol-total-fisik')?.focus();
      return;
    }
    if (!(await cekSebelumSetor(items.map((s) => ({ rekening_id: s.rekening_id as string, nominal: nilai[s.id], nama: s.nama })), tglTerima, p))) return;
    const r = await confirmDialog({ title: 'Simpan setoran kolektif', message: <>Simpan <b>{items.length}</b> setoran, total <b>{rupiah(total)}</b>, kelas {namaKelas}, tanggal terima <b>{tanggal(tglTerima)}</b>?</>, okText: 'Simpan' });
    if (!r.ok) return;
    setBusy(true);
    try {
      const h = await rpc<NonNullable<typeof hasil>>('fn_setor_kolektif', {
        p_items: items.map((s) => ({ rekening_id: s.rekening_id, nominal: nilai[s.id] })),
        p_keterangan: ket || null,
        p_tanggal: tglTerima === hariIni ? null : tglTerima,
        p_total_kontrol: pakaiKontrol ? totalFisik : null,
      });
      setHasil(h);
      toast.success(`${h.jumlah} setoran tersimpan (${rupiah(h.total)})`);
      siswa.reload();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  /** Lembar isian kosong: guru menulis nominal di kertas, urutan sama dengan layar ini */
  const cetakLembar = () => {
    const rows = siswa.data || [];
    void cetak(
      <div className="sheet" style={{ width: '190mm' }}>
        <Kop sekolah={sekolah} />
        <div className="doc-title">Lembar Setoran Tabungan Harian</div>
        <div className="doc-sub">Kelas {namaKelas} · Tanggal: ............................................</div>
        <table className="ptable">
          <thead><tr><th style={{ width: '8mm' }}>No</th><th>Nama Siswa</th><th>No. Rekening</th><th style={{ width: '38mm' }}>Nominal (Rp)</th><th style={{ width: '22mm' }}>Paraf Wali</th><th style={{ width: '18mm' }}>✓ Input</th></tr></thead>
          <tbody>
            {rows.map((s, i) => (
              <tr key={s.id} style={{ height: '8.5mm' }}><td className="center">{i + 1}</td><td>{s.nama}</td><td>{s.no_rekening}</td><td /><td /><td /></tr>
            ))}
          </tbody>
          <tfoot><tr><td colSpan={3}>JUMLAH (hitung uang fisik)</td><td /><td colSpan={2} /></tr></tfoot>
        </table>
        <div style={{ fontSize: '8.5pt', marginTop: '2mm' }}>Saat mencatat di aplikasi, isi kolom "Total uang fisik" dengan JUMLAH di atas. Beri centang ✓ setelah baris diinput.</div>
        <TtdRow kota={sekolah.kota} tanggal="........................" items={[{ jabatan: 'Guru / Petugas', nama: profile?.nama }, { jabatan: 'Kepala Sekolah', nama: sekolah.kepsek }]} />
      </div>,
      { size: 'A4', title: 'Lembar-Setoran-' + namaKelas },
    );
  };

  const cetakRekap = () => {
    if (!hasil) return;
    const byRek = new Map(hasil.items.map((i) => [i.rekening_id, i]));
    const rows = (siswa.data || []).filter((s) => s.rekening_id && byRek.has(s.rekening_id));
    void cetak(
      <div className="sheet" style={{ width: '190mm' }}>
        <Kop sekolah={sekolah} />
        <div className="doc-title">Rekap Setoran Kolektif</div>
        <div className="doc-sub">Kelas {namaKelas} · Tanggal terima {tanggalHari(hasil.tanggal || hariIni)}{ket ? ' · ' + ket : ''}</div>
        <table className="ptable">
          <thead><tr><th>No</th><th>Nama Siswa</th><th>No. Rekening</th><th>No. Bukti</th><th className="num">Setoran</th><th className="num">Saldo</th><th>Paraf</th></tr></thead>
          <tbody>
            {rows.map((s, i) => {
              const it = byRek.get(s.rekening_id as string);
              return (
                <tr key={s.id}><td className="center">{i + 1}</td><td>{s.nama}</td><td>{s.no_rekening}</td><td>{it?.no_bukti}</td><td className="num">{rupiah(it?.nominal)}</td><td className="num">{rupiah(it?.saldo_setelah)}</td><td style={{ width: '18mm' }} /></tr>
              );
            })}
          </tbody>
          <tfoot><tr><td colSpan={4}>TOTAL ({hasil.jumlah} siswa)</td><td className="num">{rupiah(hasil.total)}</td><td colSpan={2} /></tr></tfoot>
        </table>
        <TtdRow kota={sekolah.kota} tanggal={tanggal(new Date())} items={[{ jabatan: 'Wali Kelas', nama: kelasObj?.wali_kelas }, { jabatan: 'Petugas', nama: profile?.nama }]} />
      </div>,
      { size: 'A4', title: 'Rekap-Kolektif-' + namaKelas },
    );
  };

  return (
    <>
      <PageHead title="Setoran Kolektif" desc="Catat setoran banyak siswa satu kelas sekaligus — cocok untuk menyalin dari lembar/slip setoran." />
      <Card>
        <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
          <Field label="Kelas"><Select value={kelasId} onChange={setKelasId} placeholder="- pilih kelas -" options={(kelas.data || []).map((k) => ({ value: k.id, label: k.nama }))} id="kol-kelas" /></Field>
          {p.fitur.tanggal_terima ? (
            <Field label="Tanggal uang diterima" hint={tgl !== hariIni ? 'Dicatat mundur sesuai tanggal titip' : undefined}>
              <Input type="date" value={tgl} onChange={(v) => setTgl(v || hariIni)} min={tambahHari(hariIni, -p.maks_hari_mundur)} max={hariIni} id="kol-tgl" />
            </Field>
          ) : null}
          <Field label="Keterangan"><Input value={ket} onChange={setKet} placeholder="mis. Menabung hari Senin" /></Field>
        </div>
      </Card>
      {hasil ? (
        <div className="mt-2">
          <Alert tone="success">
            <b>{hasil.jumlah} setoran</b> tersimpan, total <b>{rupiah(hasil.total)}</b>, tanggal terima {tanggal(hasil.tanggal || hariIni)}.{' '}
            <Button size="sm" variant="secondary" icon="printer" onClick={cetakRekap}>Cetak rekap</Button>{' '}
            <Button size="sm" variant="ghost" onClick={() => { setHasil(null); setNilai({}); setTotalFisik(0); }}>Input lagi</Button>
          </Alert>
        </div>
      ) : null}
      {kelasId && !hasil ? (
        <Card className="mt-2" noBody title={`${siswa.data?.length || 0} siswa aktif · ${namaKelas}`} actions={
          <>
            <Button size="sm" variant="ghost" icon="printer" onClick={cetakLembar} title="Cetak lembar isian kosong untuk ditulis tangan">Lembar isian</Button>
            <Button size="sm" variant="secondary" icon="history" onClick={() => void isiTerakhir()} id="kol-terakhir">Isi nominal terakhir</Button>
            <span className="small muted">Isi semua:</span>
            <div style={{ width: 120 }}><MoneyInput value={isiSemua} onChange={setIsiSemua} big={false} /></div>
            <Button size="sm" variant="secondary" onClick={() => setNilai(Object.fromEntries((siswa.data || []).map((s) => [s.id, isiSemua])))}>Terapkan</Button>
            <Button size="sm" variant="ghost" onClick={() => setNilai({})}>Kosongkan</Button>
          </>
        }>
          {siswa.loading && !siswa.data ? <Loading /> : null}
          {siswa.data && !siswa.data.length ? <Empty text="Tidak ada siswa aktif di kelas ini" /> : null}
          {siswa.data && siswa.data.length ? (
            <>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>No</th><th>Nama</th><th>No. Rekening</th><th className="num">Saldo</th><th style={{ width: 200 }}>Setoran</th></tr></thead>
                  <tbody>
                    {siswa.data.map((s, i) => (
                      <tr key={s.id} style={p.fitur.peringatan_nominal && p.batas_peringatan > 0 && (nilai[s.id] || 0) > p.batas_peringatan ? { background: 'var(--gold-50)' } : undefined}>
                        <td>{i + 1}</td>
                        <td className="bold">{s.nama}</td>
                        <td className="mono small">{s.no_rekening}</td>
                        <td className="num">{rupiah(s.saldo)}</td>
                        <td>
                          <MoneyInput
                            value={nilai[s.id] || 0}
                            big={false}
                            onChange={(v) => setNilai((m) => ({ ...m, [s.id]: v }))}
                            onEnter={() => {
                              const next = document.getElementById('kol-' + (i + 1)) || document.getElementById(pakaiKontrol ? 'kol-total-fisik' : 'kol-simpan');
                              next?.focus();
                            }}
                            id={'kol-' + i}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="card-foot">
                <div className="row between" style={{ alignItems: 'flex-end' }}>
                  <div className="row" style={{ alignItems: 'flex-end', gap: 18 }}>
                    <div><div className="xs muted">Jumlah isian ({items.length} siswa)</div><b style={{ fontSize: '1.25rem' }} id="kol-jumlah">{rupiah(total)}</b></div>
                    {pakaiKontrol ? (
                      <div style={{ width: 210 }}>
                        <Field label="Total uang fisik dihitung *" error={totalFisik > 0 && selisih !== 0 ? `Selisih ${rupiah(Math.abs(selisih))} — ${selisih > 0 ? 'uang lebih' : 'uang kurang'} dari isian` : null} hint={totalFisik > 0 && selisih === 0 ? '✓ Cocok dengan jumlah isian' : 'Hitung uang di kantong tabungan'}>
                          <MoneyInput value={totalFisik} onChange={setTotalFisik} big={false} id="kol-total-fisik" onEnter={() => document.getElementById('kol-simpan')?.focus()} />
                        </Field>
                      </div>
                    ) : null}
                  </div>
                  <Button size="lg" variant="success" icon="check" disabled={!items.length || !kontrolOk} loading={busy} onClick={() => void simpan()} id="kol-simpan">Simpan semua setoran</Button>
                </div>
              </div>
            </>
          ) : null}
        </Card>
      ) : null}
    </>
  );
}
