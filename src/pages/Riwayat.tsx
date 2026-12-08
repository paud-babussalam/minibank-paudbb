import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { ambilSemua, getKelas, rpc, run, runCount } from '../lib/api';
import { useData, useDebounce } from '../lib/useData';
import { useAuth } from '../lib/auth';
import { rupiah, angka, errMsg, isoDate, tanggalWaktu, tanggal, offsetZona } from '../lib/format';
import { toast } from '../lib/toast';
import { JENIS_LABEL, type HasilTransaksi, type Profile, type Transaksi } from '../lib/types';
import { unduhXlsx } from '../lib/xlsx';
import { cetakKuitansi } from '../print/Kuitansi';
import { TombolKuitansi } from '../components/TombolKuitansi';
import { Alert, Badge, Button, Card, Empty, Input, Loading, PageHead, Select, confirmDialog } from '../components/ui';

const PER = 30;

function keHasil(t: Transaksi, saldo: number): HasilTransaksi {
  return {
    id: t.id, no_bukti: t.no_bukti, jenis: t.jenis, status: t.status, debit: t.debit, kredit: t.kredit, saldo_setelah: t.saldo_setelah,
    saldo, waktu: t.waktu, keterangan: t.keterangan, nasabah_nama: t.nasabah_nama, no_rekening: t.no_rekening, kelas_nama: t.kelas_nama,
    petugas_nama: t.petugas_nama, hp_wali: null, rekening_id: t.rekening_id, potongan: Number(t.potongan || 0),
    diterima: Number(t.debit) - Number(t.potongan || 0),
  };
}

export function StatusBadge({ t }: { t: Pick<Transaksi, 'status' | 'dikoreksi'> }) {
  if (t.status === 'menunggu') return <Badge tone="gold">Menunggu</Badge>;
  if (t.status === 'ditolak') return <Badge tone="gray">Ditolak</Badge>;
  if (t.dikoreksi) return <Badge tone="gray">Dikoreksi</Badge>;
  return <Badge tone="green">Sukses</Badge>;
}

export function RiwayatPage() {
  const { profile, sekolah, userId } = useAuth();
  const admin = profile?.peran === 'super_admin';
  const bolehBatal = sekolah.pengaturan.fitur.batal_petugas && (profile?.peran === 'petugas' || admin);
  const [dari, setDari] = useState(isoDate());
  const [sampai, setSampai] = useState(isoDate());
  const [jenis, setJenis] = useState('');
  const [status, setStatus] = useState('');
  const [kelasId, setKelasId] = useState('');
  const [petugas, setPetugas] = useState('');
  const [cari, setCari] = useState('');
  const [dasar, setDasar] = useState<'tanggal' | 'waktu'>('tanggal');
  const [hal, setHal] = useState(0);
  const q = useDebounce(cari, 300);
  const kelas = useData(() => getKelas(), []);
  const staf = useData(() => run<Profile[]>(supabase.from('profiles').select('*').order('nama')), []);

  useEffect(() => setHal(0), [dari, sampai, jenis, status, kelasId, petugas, q, dasar]);

  const build = () => {
    const off = offsetZona();
    let b = supabase.from('v_transaksi').select('*', { count: 'exact' });
    b = dasar === 'tanggal' ? b.gte('tanggal', dari).lte('tanggal', sampai) : b.gte('waktu', `${dari}T00:00:00${off}`).lte('waktu', `${sampai}T23:59:59.999${off}`);
    if (jenis) b = b.eq('jenis', jenis);
    if (status === 'dikoreksi') b = b.eq('dikoreksi', true);
    else if (status) b = b.eq('status', status);
    if (kelasId) b = b.eq('kelas_id', kelasId);
    if (petugas) b = b.eq('petugas_id', petugas);
    const k = q.trim().replace(/[%,()]/g, ' ').trim();
    if (k) b = b.or(`nasabah_nama.ilike.%${k}%,no_bukti.ilike.%${k}%,no_rekening.ilike.%${k}%`);
    return b.order('waktu', { ascending: false });
  };
  const list = useData(() => runCount<Transaksi[]>(build().range(hal * PER, hal * PER + PER - 1)), [dari, sampai, jenis, status, kelasId, petugas, q, hal, dasar]);

  const koreksi = async (t: Transaksi) => {
    const r = await confirmDialog({
      title: 'Koreksi transaksi',
      message: <>Buat jurnal balik untuk <b>{t.no_bukti}</b> ({JENIS_LABEL[t.jenis]} {rupiah(t.kredit || t.debit)} — {t.nasabah_nama})? Data asli tetap tersimpan.</>,
      input: { label: 'Alasan koreksi', placeholder: 'mis. salah input nominal', required: true },
      danger: true,
      okText: 'Buat koreksi',
    });
    if (!r.ok) return;
    try {
      const h = await rpc<HasilTransaksi>('fn_koreksi', { p_id: t.id, p_alasan: r.value });
      toast.success(`Koreksi ${h.no_bukti} dibuat`);
      list.reload();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const batal = async (t: Transaksi) => {
    const r = await confirmDialog({
      title: 'Batalkan transaksi',
      message: <>Batalkan <b>{t.no_bukti}</b> ({JENIS_LABEL[t.jenis]} {rupiah(Number(t.kredit) || t.debit)} — {t.nasabah_nama})? Saldo dikembalikan dan pembatalan tercatat di riwayat.</>,
      input: { label: 'Alasan pembatalan', placeholder: 'mis. salah pilih siswa / salah ketik', required: true },
      danger: true,
      okText: 'Batalkan transaksi',
    });
    if (!r.ok) return;
    try {
      await rpc<HasilTransaksi>('fn_batal_petugas', { p_id: t.id, p_alasan: r.value });
      toast.success(`${t.no_bukti} dibatalkan`);
      list.reload();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  const bisaBatal = (t: Transaksi) =>
    bolehBatal && t.petugas_id === userId && t.jenis !== 'koreksi' && !t.dikoreksi && (t.status === 'sukses' || t.status === 'menunggu') && isoDate(new Date(t.diajukan_pada)) === isoDate();

  const hasilUntukCetak = async (t: Transaksi) => {
    const { data } = await supabase.from('rekening').select('saldo').eq('id', t.rekening_id).maybeSingle();
    return keHasil(t, Number((data as { saldo: number } | null)?.saldo ?? t.saldo_setelah ?? 0));
  };

  const ekspor = async () => {
    try {
      const rows = await ambilSemua<Transaksi>((a, b) => build().range(a, b));
      unduhXlsx(`Riwayat-Transaksi-${dari}-sd-${sampai}`, [{
        name: 'Transaksi',
        title: ['RIWAYAT TRANSAKSI', `Periode ${tanggal(dari)} s.d. ${tanggal(sampai)}`],
        header: ['Waktu', 'No. Bukti', 'Nasabah', 'No. Rekening', 'Kelas', 'Jenis', 'Status', 'Debit', 'Kredit', 'Saldo', 'Keterangan', 'Petugas'],
        rows: rows.map((t) => [tanggalWaktu(t.waktu), t.no_bukti, t.nasabah_nama, t.no_rekening, t.kelas_nama, JENIS_LABEL[t.jenis], t.dikoreksi ? 'dikoreksi' : t.status, Number(t.debit) || null, Number(t.kredit) || null, t.saldo_setelah === null ? null : Number(t.saldo_setelah), t.keterangan, t.petugas_nama]),
        footer: ['', '', '', '', '', '', 'TOTAL', rows.filter((t) => t.status === 'sukses').reduce((a, t) => a + Number(t.debit), 0), rows.filter((t) => t.status === 'sukses').reduce((a, t) => a + Number(t.kredit), 0)],
      }]);
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const total = list.data?.count ?? 0;
  const halMax = Math.max(0, Math.ceil(total / PER) - 1);

  return (
    <>
      <PageHead title="Riwayat Transaksi" desc="Semua setoran, penarikan, dan koreksi" actions={<Button variant="secondary" icon="download" onClick={() => void ekspor()}>Ekspor Excel</Button>} />
      <Card noBody>
        <div className="card-head">
          <div className="row grow">
            <Select value={dasar} onChange={(v) => setDasar(v as 'tanggal' | 'waktu')} options={[{ value: 'tanggal', label: 'Tgl terima uang' }, { value: 'waktu', label: 'Tgl dicatat' }]} />
            <Input type="date" value={dari} onChange={setDari} />
            <span className="muted">s.d.</span>
            <Input type="date" value={sampai} onChange={setSampai} />
            <Select value={jenis} onChange={setJenis} placeholder="Semua jenis" options={Object.entries(JENIS_LABEL).map(([v, l]) => ({ value: v, label: l }))} />
            <Select value={status} onChange={setStatus} placeholder="Semua status" options={[{ value: 'sukses', label: 'Sukses' }, { value: 'menunggu', label: 'Menunggu' }, { value: 'ditolak', label: 'Ditolak' }, { value: 'dikoreksi', label: 'Dikoreksi' }]} />
            <Select value={kelasId} onChange={setKelasId} placeholder="Semua kelas" options={(kelas.data || []).map((k) => ({ value: k.id, label: k.nama }))} />
            <Select value={petugas} onChange={setPetugas} placeholder="Semua petugas" options={(staf.data || []).map((p) => ({ value: p.id, label: p.nama }))} />
            <div style={{ minWidth: 200 }} className="grow"><Input value={cari} onChange={setCari} placeholder="Cari nama / no. bukti…" id="cari-riwayat" /></div>
          </div>
        </div>
        {list.error ? <div className="card-body"><Alert tone="error">{list.error}</Alert></div> : null}
        {list.loading && !list.data ? <Loading /> : null}
        {list.data && !list.data.data.length ? <Empty text="Tidak ada transaksi" icon="history" /> : null}
        {list.data && list.data.data.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Waktu</th><th>Nasabah</th><th>Jenis</th><th className="num">Debit</th><th className="num">Kredit</th><th className="num">Saldo</th><th>Petugas</th><th /></tr></thead>
              <tbody>
                {list.data.data.map((t) => (
                  <tr key={t.id}>
                    <td className="nowrap"><div>{tanggalWaktu(t.waktu)}</div>{t.tanggal !== isoDate(new Date(t.waktu)) ? <div className="xs text-gold bold">terima {tanggal(t.tanggal)}</div> : null}<div className="xs muted mono">{t.no_bukti}</div></td>
                    <td><div className="bold">{t.nasabah_nama}</div><div className="xs muted">{t.kelas_nama || '-'} · {t.no_rekening}</div></td>
                    <td><div className="row" style={{ gap: 4 }}><Badge tone={Number(t.kredit) > 0 ? 'green' : 'red'}>{JENIS_LABEL[t.jenis]}</Badge><StatusBadge t={t} /></div>{t.keterangan ? <div className="xs muted">{t.keterangan}</div> : null}</td>
                    <td className="num text-red">{Number(t.debit) ? rupiah(t.debit) : ''}{Number(t.potongan || 0) > 0 ? <div className="xs muted">jasa {rupiah(Number(t.potongan))}</div> : null}</td>
                    <td className="num text-green">{Number(t.kredit) ? rupiah(t.kredit) : ''}</td>
                    <td className="num">{t.saldo_setelah === null ? '-' : rupiah(t.saldo_setelah)}</td>
                    <td className="small">{t.petugas_nama || '-'}</td>
                    <td className="right nowrap">
                      <TombolKuitansi kecil ambil={() => hasilUntukCetak(t)} />
                      {bisaBatal(t) ? <Button size="sm" variant="ghost" icon="x" title="Batalkan (transaksi saya hari ini)" onClick={() => void batal(t)} /> : null}
                      {admin && !bisaBatal(t) && t.status === 'sukses' && !t.dikoreksi && t.jenis !== 'koreksi' ? <Button size="sm" variant="ghost" icon="undo" title="Koreksi" onClick={() => void koreksi(t)} /> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <div className="card-foot row between">
          <span className="small muted">{angka(total)} transaksi{total > PER ? ` · halaman ${hal + 1}/${halMax + 1}` : ''}</span>
          {total > PER ? (
            <div className="row">
              <Button size="sm" variant="secondary" disabled={hal === 0} onClick={() => setHal(hal - 1)}>Sebelumnya</Button>
              <Button size="sm" variant="secondary" disabled={hal >= halMax} onClick={() => setHal(hal + 1)}>Berikutnya</Button>
            </div>
          ) : null}
        </div>
      </Card>
    </>
  );
}

/* ------------------ Persetujuan penarikan ------------------ */
export function PersetujuanPage() {
  const { profile, sekolah } = useAuth();
  const bisa = profile?.peran === 'super_admin' || profile?.peran === 'kepsek';
  const menunggu = useData(() => run<Transaksi[]>(supabase.from('v_transaksi').select('*').eq('status', 'menunggu').order('diajukan_pada')), []);
  const riwayat = useData(() => run<Transaksi[]>(supabase.from('v_transaksi').select('*').not('disetujui_oleh', 'is', null).order('disetujui_pada', { ascending: false }).limit(30)), [menunggu.data]);
  const saldo = useData(async () => {
    const ids = (menunggu.data || []).map((t) => t.rekening_id);
    if (!ids.length) return {} as Record<string, number>;
    const rows = await run<{ id: string; saldo: number }[]>(supabase.from('rekening').select('id,saldo').in('id', ids));
    return Object.fromEntries(rows.map((r) => [r.id, Number(r.saldo)]));
  }, [menunggu.data]);

  const proses = async (t: Transaksi, setuju: boolean) => {
    const r = await confirmDialog({
      title: setuju ? 'Setujui penarikan' : 'Tolak penarikan',
      message: <>{setuju ? 'Setujui' : 'Tolak'} penarikan <b>{rupiah(t.debit)}</b> oleh <b>{t.nasabah_nama}</b>?</>,
      input: { label: 'Catatan (opsional)', required: !setuju, placeholder: setuju ? '' : 'Alasan penolakan' },
      danger: !setuju,
      okText: setuju ? 'Setujui' : 'Tolak',
    });
    if (!r.ok) return;
    try {
      const h = await rpc<HasilTransaksi>('fn_proses_penarikan', { p_id: t.id, p_setuju: setuju, p_catatan: r.value || null });
      toast.success(setuju ? 'Penarikan disetujui' : 'Penarikan ditolak');
      if (setuju && (await confirmDialog({ title: 'Cetak kuitansi', message: 'Cetak bukti penarikan sekarang?', okText: 'Cetak' })).ok) void cetakKuitansi(h, sekolah);
      menunggu.reload();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <>
      <PageHead title="Persetujuan Penarikan" desc={`Penarikan di atas ${rupiah(sekolah.pengaturan.batas_tarik_persetujuan)} memerlukan persetujuan Kepala Sekolah / Super Admin.`} />
      {!bisa ? <Alert tone="info">Anda dapat melihat daftar ini, tetapi hanya Kepala Sekolah atau Super Admin yang dapat menyetujui.</Alert> : null}
      <Card noBody title={`Menunggu (${menunggu.data?.length || 0})`} className="mt-2">
        {menunggu.loading && !menunggu.data ? <Loading /> : null}
        {menunggu.data && !menunggu.data.length ? <Empty text="Tidak ada pengajuan yang menunggu" icon="checkCircle" /> : null}
        {menunggu.data && menunggu.data.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Diajukan</th><th>Nasabah</th><th className="num">Nominal</th><th className="num">Saldo saat ini</th><th>Keterangan</th><th>Petugas</th><th /></tr></thead>
              <tbody>
                {menunggu.data.map((t) => (
                  <tr key={t.id}>
                    <td className="nowrap"><div>{tanggalWaktu(t.diajukan_pada)}</div><div className="xs muted mono">{t.no_bukti}</div></td>
                    <td><div className="bold">{t.nasabah_nama}</div><div className="xs muted">{t.kelas_nama || '-'} · {t.no_rekening}</div></td>
                    <td className="num bold text-red">{rupiah(t.debit)}{Number(t.potongan || 0) > 0 ? <div className="xs muted">diterima {rupiah(Number(t.debit) - Number(t.potongan))}</div> : null}</td>
                    <td className="num">{saldo.data?.[t.rekening_id] !== undefined ? rupiah(saldo.data[t.rekening_id]) : '…'}</td>
                    <td>{t.keterangan}</td>
                    <td className="small">{t.petugas_nama}</td>
                    <td className="right nowrap">
                      {bisa ? (
                        <>
                          <Button size="sm" variant="success" icon="check" onClick={() => void proses(t, true)}>Setujui</Button>{' '}
                          <Button size="sm" variant="secondary" icon="x" onClick={() => void proses(t, false)}>Tolak</Button>
                        </>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Card>
      <Card noBody title="Riwayat keputusan terakhir" className="mt-2">
        {riwayat.data && !riwayat.data.length ? <Empty text="Belum ada riwayat" /> : null}
        {riwayat.data && riwayat.data.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Diputuskan</th><th>Nasabah</th><th className="num">Nominal</th><th>Status</th><th>Oleh</th><th>Catatan</th></tr></thead>
              <tbody>
                {riwayat.data.map((t) => (
                  <tr key={t.id}>
                    <td className="nowrap">{tanggalWaktu(t.disetujui_pada)}</td>
                    <td>{t.nasabah_nama}</td>
                    <td className="num">{rupiah(t.debit)}</td>
                    <td>{t.status === 'sukses' ? <Badge tone="green">Disetujui</Badge> : <Badge tone="gray">Ditolak</Badge>}</td>
                    <td className="small">{t.disetujui_oleh_nama}</td>
                    <td className="small">{t.catatan_persetujuan || '-'}</td>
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
