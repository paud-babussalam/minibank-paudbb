import { useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { getKelas, rpc, run } from '../lib/api';
import { useData } from '../lib/useData';
import { useAuth } from '../lib/auth';
import { errMsg, fmtPersen, hitungPotongan, rupiah, tanggal, isoDate } from '../lib/format';
import { toast } from '../lib/toast';
import { cetak } from '../lib/print';
import { Alert, Button, Card, Checkbox, Empty, Field, Input, Loading, MoneyInput, PageHead, Select, confirmDialog } from '../components/ui';
import { LaporanSheet, type LapData } from '../print/LaporanSheet';

interface Siswa { id: string; rekening_id: string; nama: string; no_rekening: string; saldo: number; nama_wali: string | null; kelas_nama: string | null; bebas_potongan?: boolean }
interface Baris { rekening_id: string; nama: string; no_rekening: string; nominal: number; potongan: number; diterima: number; no_bukti?: string }
interface HasilPembagian { jumlah: number; total: number; total_potongan: number; total_diterima: number; items: Baris[] }

/** Pembagian tabungan akhir tahun: tarik saldo banyak siswa sekaligus dengan potongan jasa pengelola */
export function PembagianPage() {
  const { sekolah, profile } = useAuth();
  const p = sekolah.pengaturan;
  const kelas = useData(() => getKelas(), []);
  const [kelasId, setKelasId] = useState('');
  const [sisa, setSisa] = useState(0);
  const [ket, setKet] = useState('Pembagian tabungan akhir tahun');
  const [lewati, setLewati] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [hasil, setHasil] = useState<HasilPembagian | null>(null);
  const kelasNama = (kelas.data || []).find((k) => k.id === kelasId)?.nama || '';

  const siswa = useData(async () => {
    if (!kelasId) return [] as Siswa[];
    return run<Siswa[]>(supabase.from('v_nasabah').select('id,rekening_id,nama,no_rekening,saldo,nama_wali,kelas_nama,bebas_potongan').eq('kelas_id', kelasId).eq('status_rekening', 'aktif').gt('saldo', 0).order('urut'));
  }, [kelasId, hasil]);

  const rencana: Baris[] = useMemo(() => (siswa.data || [])
    .filter((x) => !lewati[x.rekening_id] && Number(x.saldo) - sisa > 0)
    .map((x) => {
      const nominal = Number(x.saldo) - sisa;
      const potongan = hitungPotongan(nominal, p.potongan_persen, p.fitur.potongan && !x.bebas_potongan);
      return { rekening_id: x.rekening_id, nama: x.nama, no_rekening: x.no_rekening, nominal, potongan, diterima: nominal - potongan };
    }), [siswa.data, lewati, sisa, p.potongan_persen, p.fitur.potongan]);
  const tot = rencana.reduce((a, b) => ({ n: a.n + b.nominal, p: a.p + b.potongan, d: a.d + b.diterima }), { n: 0, p: 0, d: 0 });
  const labelPot = p.fitur.potongan ? `${p.potongan_nama} ${fmtPersen(p.potongan_persen)}` : 'Potongan';

  const daftar = (rows: Baris[], judulSub: string): LapData => ({
    judul: 'Daftar Tanda Terima Pembagian Tabungan',
    sub: judulSub,
    kol: [{ h: 'No', w: '8mm' }, { h: 'Nama siswa' }, { h: 'No. rekening' }, { h: 'Dibagikan', t: 'rp' }, { h: labelPot, t: 'rp' }, { h: 'Diterima', t: 'rp' }, { h: 'Tanda tangan wali', w: '34mm' }],
    rows: rows.map((b, i) => [i + 1, b.nama, b.no_rekening, b.nominal, b.potongan || null, b.diterima, `${i + 1}. ...............`]),
    footer: ['', 'JUMLAH', '', rows.reduce((a, b) => a + b.nominal, 0), rows.reduce((a, b) => a + b.potongan, 0), rows.reduce((a, b) => a + b.diterima, 0), ''],
    ringkasan: [
      { label: 'Jumlah siswa', value: String(rows.length) },
      { label: 'Total dibagikan', value: rupiah(rows.reduce((a, b) => a + b.nominal, 0)) },
      { label: labelPot, value: rupiah(rows.reduce((a, b) => a + b.potongan, 0)) },
      { label: 'Total uang diterima wali', value: rupiah(rows.reduce((a, b) => a + b.diterima, 0)) },
    ],
    landscape: true,
    rapat: true,
  });
  const cetakDaftar = (rows: Baris[], status: string) =>
    void cetak(<LaporanSheet d={daftar(rows, `${kelasNama || '-'} · ${tanggal(isoDate())} · ${status}`)} sekolah={sekolah} petugas={profile?.nama} peran={profile?.peran} />, { size: 'A4 landscape', margin: '10mm', title: 'Tanda-Terima-Pembagian-' + kelasNama });

  const proses = async () => {
    if (!rencana.length) return;
    const r = await confirmDialog({
      title: 'Proses pembagian tabungan?',
      danger: true,
      okText: `Proses ${rencana.length} siswa`,
      message: (
        <div className="stack" style={{ gap: 6 }}>
          <div>Saldo <b>{rencana.length} siswa</b> kelas {kelasNama} akan ditarik{sisa ? <> (disisakan {rupiah(sisa)} per siswa)</> : ' seluruhnya'}.</div>
          <div>Total dibagikan <b>{rupiah(tot.n)}</b>{tot.p ? <> · {labelPot} <b>{rupiah(tot.p)}</b></> : null} · uang diterima wali <b>{rupiah(tot.d)}</b>.</div>
          <div className="small muted">Setiap siswa tercatat sebagai penarikan di riwayat. Bila keliru, transaksi bisa dikoreksi satu per satu oleh Super Admin.</div>
        </div>
      ),
    });
    if (!r.ok) return;
    setBusy(true);
    try {
      const h = await rpc<HasilPembagian>('fn_pembagian_tabungan', { p_rekening: rencana.map((b) => b.rekening_id), p_sisa: sisa, p_keterangan: ket || null });
      setHasil(h);
      setLewati({});
      toast.success(`Pembagian selesai: ${h.jumlah} siswa, uang diterima ${rupiah(Number(h.total_diterima))}`);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHead
        title="Pembagian Tabungan Akhir Tahun"
        desc={`Tarik saldo seluruh siswa satu kelas sekaligus.${p.fitur.potongan ? ` Setiap siswa dipotong ${p.potongan_nama.toLowerCase()} ${fmtPersen(p.potongan_persen)} (dibulatkan ke ratusan).` : ''} Cetak daftar tanda terima untuk ditandatangani wali.`}
      />
      {hasil ? (
        <div className="mb-2" id="hasil-pembagian">
          <Alert tone="success">
            <b>Pembagian selesai.</b> {hasil.jumlah} siswa · dibagikan {rupiah(Number(hasil.total))}{Number(hasil.total_potongan) ? <> · {labelPot} {rupiah(Number(hasil.total_potongan))}</> : null} · uang diterima wali <b>{rupiah(Number(hasil.total_diterima))}</b>.{' '}
            <Button size="sm" icon="printer" onClick={() => cetakDaftar(hasil.items.map((b) => ({ ...b, nominal: Number(b.nominal), potongan: Number(b.potongan), diterima: Number(b.diterima) })), 'sudah diproses')} id="btn-cetak-hasil">Cetak daftar tanda terima</Button>{' '}
            <Button size="sm" variant="ghost" onClick={() => setHasil(null)}>Tutup</Button>
          </Alert>
        </div>
      ) : null}
      <Card>
        <div className="form-grid">
          <Field label="Kelas"><Select value={kelasId} onChange={(v) => { setKelasId(v); setLewati({}); }} placeholder="Pilih kelas" options={(kelas.data || []).map((k) => ({ value: k.id, label: k.nama }))} id="pb-kelas" /></Field>
          <Field label="Sisakan saldo per siswa" hint="0 = semua saldo dibagikan"><MoneyInput value={sisa} onChange={setSisa} big={false} id="pb-sisa" /></Field>
          <Field label="Keterangan" className="full"><Input value={ket} onChange={setKet} id="pb-ket" /></Field>
        </div>
      </Card>
      <Card noBody className="mt-2" title={kelasId ? `Siswa ${kelasNama} dengan saldo` : 'Daftar siswa'} actions={rencana.length ? (
        <div className="row" style={{ gap: 8 }}>
          <Button variant="secondary" icon="printer" onClick={() => cetakDaftar(rencana, 'rencana (belum diproses)')} id="btn-cetak-rencana">Cetak daftar</Button>
          <Button variant="danger" icon="out" loading={busy} onClick={() => void proses()} id="btn-proses-pembagian">Proses pembagian ({rencana.length})</Button>
        </div>
      ) : null}>
        {!kelasId ? <Empty text="Pilih kelas untuk melihat saldo siswa" icon="users" /> : siswa.loading && !siswa.data ? <Loading /> : !(siswa.data || []).length ? <Empty text="Tidak ada siswa bersaldo di kelas ini" icon="wallet" /> : (
          <div className="table-wrap">
            <table className="table" id="tabel-pembagian">
              <thead><tr><th style={{ width: 36 }} /><th>Nama</th><th>No. rekening</th><th className="num">Saldo</th><th className="num">Dibagikan</th><th className="num">{labelPot}</th><th className="num">Diterima wali</th></tr></thead>
              <tbody>
                {(siswa.data || []).map((x) => {
                  const b = rencana.find((r) => r.rekening_id === x.rekening_id);
                  return (
                    <tr key={x.rekening_id} className={b ? '' : 'muted'}>
                      <td><Checkbox checked={!lewati[x.rekening_id]} onChange={(v) => setLewati((l) => ({ ...l, [x.rekening_id]: !v }))} label="" /></td>
                      <td><div className="bold">{x.nama}</div><div className="xs muted">{x.nama_wali || ''}</div></td>
                      <td className="mono small">{x.no_rekening}</td>
                      <td className="num">{rupiah(x.saldo)}</td>
                      <td className="num">{b ? rupiah(b.nominal) : '-'}</td>
                      <td className="num text-red">{b && b.potongan ? '− ' + rupiah(b.potongan) : '-'}</td>
                      <td className="num bold text-green">{b ? rupiah(b.diterima) : '-'}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot><tr><td /><td>Jumlah ({rencana.length} siswa)</td><td /><td /><td className="num">{rupiah(tot.n)}</td><td className="num">{tot.p ? '− ' + rupiah(tot.p) : '-'}</td><td className="num" id="pb-total-diterima">{rupiah(tot.d)}</td></tr></tfoot>
            </table>
          </div>
        )}
      </Card>
      <div className="small muted mt-2">Pastikan uang tunai tersedia. Bila sebagian tabungan disimpan di bank/brankas, catat pengambilannya di <a href="#/kas-bank">Kas Bank</a> (jenis “Ambil kembali”).</div>
    </>
  );
}
