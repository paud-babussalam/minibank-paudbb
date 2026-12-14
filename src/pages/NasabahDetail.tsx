import { useEffect, useState } from 'react';
import { getKelas, getNasabah, rpc, urlPrivat } from '../lib/api';
import { useData } from '../lib/useData';
import { useAuth } from '../lib/auth';
import { Link, navigate } from '../lib/router';
import { rupiah, tanggal, tanggalWaktu, errMsg, isoDate, tambahHari } from '../lib/format';
import { PesanWA } from '../components/PesanWA';
import { toast } from '../lib/toast';
import { JENIS_LABEL, STATUS_NASABAH_LABEL, type JenisTrx } from '../lib/types';
import { Alert, Avatar, Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageHead, confirmDialog } from '../components/ui';
import { QRCode, isiQRBuku } from '../components/QRCode';
import { NasabahForm, statusTone } from './Nasabah';
import { unduhXlsx } from '../lib/xlsx';

interface Mutasi {
  id: string;
  tanggal: string;
  waktu: string;
  no_bukti: string;
  jenis: JenisTrx;
  keterangan: string | null;
  debit: number;
  kredit: number;
  saldo: number;
  petugas_nama: string | null;
  dicetak: boolean;
  dikoreksi: boolean;
}

export function NasabahDetailPage({ id }: { id: string }) {
  const { profile, sekolah } = useAuth();
  const ops = profile?.peran === 'super_admin' || profile?.peran === 'petugas';
  const admin = profile?.peran === 'super_admin';
  const n = useData(() => getNasabah(id), [id]);
  const kelas = useData(() => getKelas(), []);
  const [dari, setDari] = useState(tambahHari(isoDate(), -90));
  const [sampai, setSampai] = useState(isoDate());
  const [foto, setFoto] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [pinBaru, setPinBaru] = useState<string | null>(null);
  const rekId = n.data?.rekening_id;
  const mutasi = useData(async () => (rekId ? rpc<Mutasi[]>('fn_mutasi', { p_rekening: rekId, p_dari: dari, p_sampai: sampai }) : []), [rekId, dari, sampai]);

  useEffect(() => {
    urlPrivat(n.data?.foto_path).then(setFoto);
  }, [n.data?.foto_path]);

  if (n.loading && !n.data) return <Loading />;
  if (n.error) return <Alert tone="error">{n.error}</Alert>;
  const d = n.data;
  if (!d) return <Empty text="Nasabah tidak ditemukan" icon="users" />;

  const resetPin = async () => {
    const r = await confirmDialog({ title: 'Reset PIN portal', message: `Buat PIN baru untuk ${d.nama}? PIN lama tidak berlaku lagi dan semua sesi portal akan keluar.`, okText: 'Reset PIN' });
    if (!r.ok || !rekId) return;
    try {
      setPinBaru(await rpc<string>('fn_reset_pin', { p_rekening: rekId }));
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const tutupRek = async () => {
    const r = await confirmDialog({ title: 'Tutup rekening', message: 'Rekening hanya bisa ditutup bila saldo Rp 0. Lanjutkan?', danger: true, okText: 'Tutup rekening' });
    if (!r.ok || !rekId) return;
    try {
      await rpc('fn_tutup_rekening', { p_rekening: rekId });
      toast.success('Rekening ditutup');
      n.reload();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const bukaRek = async () => {
    if (!rekId) return;
    try {
      await rpc('fn_buka_kembali_rekening', { p_rekening: rekId });
      toast.success('Rekening dibuka kembali');
      n.reload();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const hapus = async () => {
    const r = await confirmDialog({ title: 'Hapus nasabah', message: `Hapus ${d.nama} secara permanen? Hanya bisa jika belum pernah bertransaksi.`, danger: true, okText: 'Hapus' });
    if (!r.ok) return;
    try {
      await rpc('fn_hapus_nasabah', { p_id: d.id });
      toast.success('Nasabah dihapus');
      navigate('/nasabah', true);
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const pesanSaldo = (
    `Assalamu'alaikum ${d.nama_wali || 'Bapak/Ibu'},\nInformasi tabungan ananda *${d.nama}* (${d.no_rekening}) di ${sekolah.nama}:\nSaldo per ${tanggal(new Date())}: *${rupiah(d.saldo)}*\n\nTerima kasih.`
  );

  const ekspor = () => {
    const rows = mutasi.data || [];
    unduhXlsx(`Mutasi-${d.no_rekening}-${dari}-${sampai}`, [{
      name: 'Mutasi',
      title: [`REKENING KORAN — ${d.nama}`, `No. Rekening ${d.no_rekening} · Periode ${tanggal(dari)} s.d. ${tanggal(sampai)}`],
      header: ['Tanggal', 'No. Bukti', 'Keterangan', 'Debit', 'Kredit', 'Saldo'],
      rows: rows.map((m) => [m.tanggal, m.no_bukti, m.keterangan || JENIS_LABEL[m.jenis], Number(m.debit) || null, Number(m.kredit) || null, Number(m.saldo)]),
    }]);
  };

  const totalK = (mutasi.data || []).reduce((a, m) => a + Number(m.kredit), 0);
  const totalD = (mutasi.data || []).reduce((a, m) => a + Number(m.debit), 0);
  const rekAktif = d.status_rekening === 'aktif';

  return (
    <>
      <PageHead
        title={d.nama}
        desc={<Link to="/nasabah">← Kembali ke daftar nasabah</Link>}
        actions={
          ops ? (
            <>
              <Button variant="secondary" icon="edit" onClick={() => setEditOpen(true)}>Ubah</Button>
              {rekAktif ? <Link to={`/transaksi?mode=setor&rek=${d.rekening_id}`} className="btn btn-success">Setor</Link> : null}
              {rekAktif ? <Link to={`/transaksi?mode=tarik&rek=${d.rekening_id}`} className="btn btn-danger">Tarik</Link> : null}
            </>
          ) : null
        }
      />
      <div className="grid grid-12">
        <div className="stack">
          <Card>
            <div className="row nowrap-row" style={{ alignItems: 'flex-start' }}>
              <Avatar nama={d.nama} src={foto} size="lg" />
              <div className="grow">
                <h3>{d.nama}</h3>
                <div className="small muted">{d.kelas_nama || 'Tanpa kelas'} · NIS {d.nis || '-'}</div>
                <div className="row mt-1" style={{ gap: 6 }}>
                  <Badge tone={statusTone(d.status)}>{STATUS_NASABAH_LABEL[d.status]}</Badge>
                  {!rekAktif ? <Badge tone="red">Rekening ditutup</Badge> : null}
                  {d.pin_harus_ganti ? <Badge tone="gold">PIN belum diganti</Badge> : null}
                  {d.bebas_potongan && sekolah?.pengaturan.fitur.potongan ? <Badge tone="sky">Bebas potongan</Badge> : null}
                </div>
              </div>
            </div>
            <div className="saldo-hero mt-2">
              <div className="label">Saldo tabungan</div>
              <div className="value" id="detail-saldo">{rupiah(d.saldo)}</div>
              <div className="small mono" style={{ opacity: 0.85, position: 'relative', zIndex: 1 }}>{d.no_rekening}</div>
            </div>
            <div className="row mt-2" style={{ alignItems: 'center' }}>
              <QRCode value={isiQRBuku(d.qr_token)} size={96} />
              <div className="small muted grow">QR ini dicetak di buku & kartu tabungan. Petugas cukup scan untuk membuka rekening ini.</div>
            </div>
          </Card>
          <Card title="Data diri">
            <dl className="kv">
              <dt>Panggilan</dt><dd>{d.panggilan || '-'}</dd>
              <dt>Jenis kelamin</dt><dd>{d.jk === 'L' ? 'Laki-laki' : d.jk === 'P' ? 'Perempuan' : '-'}</dd>
              <dt>TTL</dt><dd>{[d.tempat_lahir, d.tgl_lahir ? tanggal(d.tgl_lahir) : null].filter(Boolean).join(', ') || '-'}</dd>
              <dt>Wali</dt><dd>{d.nama_wali || '-'}</dd>
              <dt>HP wali</dt><dd>{d.hp_wali || '-'}</dd>
              <dt>Alamat</dt><dd>{d.alamat || '-'}</dd>
              <dt>Dibuka</dt><dd>{tanggal(d.dibuka_pada)}</dd>
              {d.catatan ? (<><dt>Catatan</dt><dd>{d.catatan}</dd></>) : null}
            </dl>
          </Card>
          {ops ? (
            <Card title="Aksi">
              <div className="stack" style={{ gap: 8 }}>
                <Link to={`/cetak-buku?rek=${d.rekening_id}`} className="btn btn-secondary btn-block">Cetak buku tabungan</Link>
                <Link to={`/kartu?ids=${d.id}`} className="btn btn-secondary btn-block">Cetak kartu nasabah</Link>
                <PesanWA hp={d.hp_wali} pesan={pesanSaldo} labelKirim="Kirim saldo via WhatsApp" block />
                <Button variant="secondary" block icon="key" onClick={() => void resetPin()}>Reset PIN portal</Button>
                {admin && rekAktif ? <Button variant="ghost" block icon="lock" onClick={() => void tutupRek()}>Tutup rekening</Button> : null}
                {admin && !rekAktif ? <Button variant="ghost" block icon="unlock" onClick={() => void bukaRek()}>Buka kembali rekening</Button> : null}
                {admin ? <Button variant="ghost" block icon="trash" onClick={() => void hapus()}>Hapus nasabah</Button> : null}
              </div>
            </Card>
          ) : null}
        </div>
        <Card
          noBody
          title="Mutasi rekening"
          actions={
            <>
              <Input type="date" value={dari} onChange={setDari} />
              <span className="muted">s.d.</span>
              <Input type="date" value={sampai} onChange={setSampai} />
              <Button size="sm" variant="secondary" icon="download" onClick={ekspor} title="Ekspor Excel" />
            </>
          }
        >
          {mutasi.error ? <div className="card-body"><Alert tone="error">{mutasi.error}</Alert></div> : null}
          {mutasi.loading && !mutasi.data ? <Loading /> : null}
          {mutasi.data && !mutasi.data.length ? <Empty text="Tidak ada transaksi pada periode ini" icon="history" /> : null}
          {mutasi.data && mutasi.data.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Tanggal</th><th>Keterangan</th><th className="num">Debit</th><th className="num">Kredit</th><th className="num">Saldo</th></tr></thead>
                <tbody>
                  {[...mutasi.data].reverse().map((m) => (
                    <tr key={m.id}>
                      <td className="nowrap"><div>{tanggalWaktu(m.waktu)}</div><div className="xs muted mono">{m.no_bukti}</div></td>
                      <td>
                        <div>{m.keterangan || JENIS_LABEL[m.jenis]}</div>
                        <div className="xs muted">
                          {JENIS_LABEL[m.jenis]}{m.petugas_nama ? ' · ' + m.petugas_nama : ''}
                          {m.dikoreksi ? ' · dikoreksi' : ''}{m.dicetak ? ' · tercetak' : ''}
                        </div>
                      </td>
                      <td className="num text-red">{Number(m.debit) ? rupiah(m.debit) : ''}</td>
                      <td className="num text-green">{Number(m.kredit) ? rupiah(m.kredit) : ''}</td>
                      <td className="num bold">{rupiah(m.saldo)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr><td colSpan={2}>Total periode</td><td className="num">{rupiah(totalD)}</td><td className="num">{rupiah(totalK)}</td><td /></tr>
                </tfoot>
              </table>
            </div>
          ) : null}
        </Card>
      </div>
      <NasabahForm open={editOpen} onClose={() => setEditOpen(false)} kelas={kelas.data || []} edit={d} onSaved={() => { setEditOpen(false); n.reload(); }} />
      <Modal open={!!pinBaru} onClose={() => setPinBaru(null)} title="PIN baru" footer={<Button onClick={() => setPinBaru(null)}>Selesai</Button>}>
        <div className="stack">
          <Field label={`PIN portal baru untuk ${d.nama}`}>
            <div className="mono" style={{ fontSize: '2rem', letterSpacing: 8, fontWeight: 800 }} id="pin-baru">{pinBaru}</div>
          </Field>
          <Alert tone="warn">Berikan PIN ini kepada wali murid. Wali wajib menggantinya saat pertama masuk.</Alert>
        </div>
      </Modal>
    </>
  );
}
