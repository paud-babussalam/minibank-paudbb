import { useEffect, useState, type ChangeEvent } from 'react';
import { supabase } from '../lib/supabase';
import { ambilSemua, getKelas, rpc, runCount, run, perkecilGambar, unggah, acak, urlPrivat } from '../lib/api';
import { useData, useDebounce } from '../lib/useData';
import { useAuth } from '../lib/auth';
import { navigate, useLocation } from '../lib/router';
import { rupiah, angka, tanggal, errMsg, isoDate } from '../lib/format';
import { bacaTabel, normalTanggal, unduhXlsx } from '../lib/xlsx';
import { toast } from '../lib/toast';
import { STATUS_NASABAH_LABEL, type Kelas, type Nasabah, type StatusNasabah } from '../lib/types';
import { Alert, Avatar, Badge, Button, Card, Empty, Field, Input, Loading, Modal, MoneyInput, PageHead, Select, Textarea } from '../components/ui';
import { Icon } from '../components/Icon';

const PER_HAL = 25;

export function statusTone(s: StatusNasabah): 'green' | 'gray' | 'sky' | 'gold' {
  return s === 'aktif' ? 'green' : s === 'lulus' ? 'sky' : s === 'pindah' ? 'gold' : 'gray';
}

export function NasabahListPage() {
  const { profile } = useAuth();
  const loc = useLocation();
  const ops = profile?.peran === 'super_admin' || profile?.peran === 'petugas';
  const [cari, setCari] = useState(loc.query.get('q') || '');
  const [kelasId, setKelasId] = useState(loc.query.get('kelas') || '');
  const [status, setStatus] = useState('aktif');
  const [hal, setHal] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const [imporOpen, setImporOpen] = useState(false);
  const [hasilBaru, setHasilBaru] = useState<{ no_rekening: string; pin_awal: string; nama: string; nasabah_id: string } | null>(null);
  const q = useDebounce(cari, 300);
  const kelas = useData(() => getKelas(), []);

  useEffect(() => setHal(0), [q, kelasId, status]);

  const build = () => {
    let b = supabase.from('v_nasabah').select('*', { count: 'exact' });
    if (status) b = b.eq('status', status);
    if (kelasId === '-') b = b.is('kelas_id', null);
    else if (kelasId) b = b.eq('kelas_id', kelasId);
    const k = q.trim().replace(/[%,()]/g, ' ').trim();
    if (k) b = b.or(`nama.ilike.%${k}%,no_rekening.ilike.%${k}%,nis.ilike.%${k}%,nama_wali.ilike.%${k}%`);
    return b.order('urut');
  };

  const list = useData(() => runCount<Nasabah[]>(build().range(hal * PER_HAL, hal * PER_HAL + PER_HAL - 1)), [q, kelasId, status, hal]);

  const ekspor = async () => {
    try {
      const rows = await ambilSemua<Nasabah>((a, b) => build().range(a, b));
      unduhXlsx(`Data-Nasabah-${isoDate()}`, [{
        name: 'Nasabah',
        title: ['DATA NASABAH TABUNGAN', `Dicetak ${tanggal(new Date())}`],
        header: ['No', 'NIS', 'Nama', 'L/P', 'Tempat Lahir', 'Tanggal Lahir', 'Kelas', 'No. Rekening', 'Nama Wali', 'HP Wali', 'Alamat', 'Status', 'Saldo'],
        rows: rows.map((n, i) => [i + 1, n.nis, n.nama, n.jk, n.tempat_lahir, n.tgl_lahir, n.kelas_nama, n.no_rekening, n.nama_wali, n.hp_wali, n.alamat, STATUS_NASABAH_LABEL[n.status], Number(n.saldo)]),
        footer: ['', '', 'TOTAL', '', '', '', '', '', '', '', '', '', rows.reduce((a, n) => a + Number(n.saldo), 0)],
      }]);
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const total = list.data?.count ?? 0;
  const halMax = Math.max(0, Math.ceil(total / PER_HAL) - 1);

  return (
    <>
      <PageHead
        title="Data Nasabah"
        desc="Siswa yang memiliki rekening tabungan"
        actions={
          <>
            <Button variant="secondary" icon="download" onClick={() => void ekspor()}>Ekspor Excel</Button>
            {ops ? <Button variant="secondary" icon="upload" onClick={() => setImporOpen(true)}>Impor</Button> : null}
            {ops ? <Button icon="plus" onClick={() => setFormOpen(true)}>Tambah Nasabah</Button> : null}
          </>
        }
      />
      <Card noBody>
        <div className="card-head">
          <div className="row grow">
            <div className="rel grow" style={{ minWidth: 220, maxWidth: 360 }}>
              <Input value={cari} onChange={setCari} placeholder="Cari nama, no. rekening, NIS, wali…" id="cari-nasabah" />
            </div>
            <Select value={kelasId} onChange={setKelasId} placeholder="Semua kelas" options={[...(kelas.data || []).map((k) => ({ value: k.id, label: k.nama })), { value: '-', label: 'Tanpa kelas' }]} className="" />
            <Select value={status} onChange={setStatus} placeholder="Semua status" options={Object.entries(STATUS_NASABAH_LABEL).map(([v, l]) => ({ value: v, label: l }))} />
          </div>
          <div className="small muted">{angka(total)} nasabah</div>
        </div>
        {list.error ? <div className="card-body"><Alert tone="error">{list.error}</Alert></div> : null}
        {list.loading && !list.data ? <Loading /> : null}
        {list.data && list.data.data.length === 0 ? <Empty text="Tidak ada nasabah yang cocok" icon="users" /> : null}
        {list.data && list.data.data.length > 0 ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Nasabah</th><th>No. Rekening</th><th>Kelas</th><th>Wali</th><th>Status</th><th className="num">Saldo</th></tr>
              </thead>
              <tbody>
                {list.data.data.map((n) => (
                  <tr key={n.id} className="clickable" onClick={() => navigate('/nasabah/' + n.id)}>
                    <td>
                      <div className="row nowrap-row">
                        <Avatar nama={n.nama} />
                        <div>
                          <div className="bold">{n.nama}</div>
                          <div className="xs muted">NIS {n.nis || '-'} · {n.jk === 'P' ? 'Perempuan' : n.jk === 'L' ? 'Laki-laki' : '-'}</div>
                        </div>
                      </div>
                    </td>
                    <td className="mono small">{n.no_rekening || '-'}</td>
                    <td>{n.kelas_nama || <span className="muted">-</span>}</td>
                    <td><div>{n.nama_wali || '-'}</div><div className="xs muted">{n.hp_wali || ''}</div></td>
                    <td><Badge tone={statusTone(n.status)}>{STATUS_NASABAH_LABEL[n.status]}</Badge></td>
                    <td className="num bold">{rupiah(n.saldo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {total > PER_HAL ? (
          <div className="card-foot row between">
            <span className="small muted">Halaman {hal + 1} dari {halMax + 1}</span>
            <div className="row">
              <Button size="sm" variant="secondary" icon="chevronLeft" disabled={hal === 0} onClick={() => setHal(hal - 1)}>Sebelumnya</Button>
              <Button size="sm" variant="secondary" disabled={hal >= halMax} onClick={() => setHal(hal + 1)}>Berikutnya</Button>
            </div>
          </div>
        ) : null}
      </Card>
      <NasabahForm
        open={formOpen}
        onClose={() => setFormOpen(false)}
        kelas={kelas.data || []}
        onSaved={(r) => {
          setFormOpen(false);
          list.reload();
          if (r) setHasilBaru(r);
        }}
      />
      <ImporModal open={imporOpen} onClose={() => setImporOpen(false)} onDone={() => list.reload()} />
      <InfoRekeningBaru data={hasilBaru} onClose={() => setHasilBaru(null)} />
    </>
  );
}

export function InfoRekeningBaru({ data, onClose }: { data: { no_rekening: string; pin_awal: string; nama: string; nasabah_id: string } | null; onClose: () => void }) {
  return (
    <Modal
      open={!!data}
      onClose={onClose}
      title="Rekening berhasil dibuka"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Tutup</Button>
          {data ? <Button icon="card" onClick={() => navigate('/kartu?ids=' + data.nasabah_id)}>Cetak kartu</Button> : null}
          {data ? <Button icon="user" onClick={() => navigate('/nasabah/' + data.nasabah_id)}>Lihat nasabah</Button> : null}
        </>
      }
    >
      {data ? (
        <div className="stack">
          <Alert tone="success">Rekening untuk <b>{data.nama}</b> sudah aktif.</Alert>
          <dl className="kv">
            <dt>No. Rekening</dt><dd className="mono">{data.no_rekening}</dd>
            <dt>PIN portal awal</dt><dd className="mono" style={{ fontSize: '1.4rem', letterSpacing: 4 }}>{data.pin_awal}</dd>
          </dl>
          <Alert tone="warn">Catat PIN ini dan berikan kepada wali murid. PIN tidak dapat dilihat lagi (hanya bisa direset). Wali wajib mengganti PIN saat pertama masuk portal.</Alert>
        </div>
      ) : null}
    </Modal>
  );
}

interface FormProps {
  open: boolean;
  onClose: () => void;
  kelas: Kelas[];
  edit?: Nasabah | null;
  onSaved: (r?: { no_rekening: string; pin_awal: string; nama: string; nasabah_id: string }) => void;
}

const KOSONG = { nis: '', nama: '', panggilan: '', jk: '', tempat_lahir: '', tgl_lahir: '', kelas_id: '', nama_wali: '', hp_wali: '', alamat: '', catatan: '', status: 'aktif', potongan_mode: 'ikut' };

export function NasabahForm({ open, onClose, kelas, edit, onSaved }: FormProps) {
  const [f, setF] = useState<Record<string, string>>(KOSONG);
  const { sekolah: sekPot } = useAuth();
  const potAktif = !!sekPot?.pengaturan.fitur.potongan;
  const [setoran, setSetoran] = useState(0);
  const [foto, setFoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErr(null);
    setFoto(null);
    setSetoran(0);
    if (edit) {
      setF({
        nis: edit.nis || '', nama: edit.nama, panggilan: edit.panggilan || '', jk: edit.jk || '', tempat_lahir: edit.tempat_lahir || '',
        tgl_lahir: edit.tgl_lahir || '', kelas_id: edit.kelas_id || '', nama_wali: edit.nama_wali || '', hp_wali: edit.hp_wali || '',
        alamat: edit.alamat || '', catatan: edit.catatan || '', status: edit.status, potongan_mode: edit.potongan_mode || 'ikut',
      });
      urlPrivat(edit.foto_path).then(setPreview);
    } else {
      setF(KOSONG);
      setPreview(null);
    }
  }, [open, edit]);

  const set = (k: string) => (v: string) => setF((s) => ({ ...s, [k]: v }));

  const pilihFoto = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) return setErr('File foto harus berupa gambar.');
    setFoto(file);
    setPreview(URL.createObjectURL(file));
  };

  const simpan = async () => {
    setErr(null);
    if (!f.nama.trim()) return setErr('Nama wajib diisi.');
    if (f.hp_wali && !/^[0-9+\-\s]{8,16}$/.test(f.hp_wali)) return setErr('Nomor HP wali tidak valid.');
    setBusy(true);
    try {
      let foto_path: string | undefined;
      if (foto) {
        const blob = await perkecilGambar(foto, 600);
        foto_path = await unggah('privat', `foto/${acak(10)}.jpg`, blob);
      }
      const payload: Record<string, string | null> = {
        nis: f.nis.trim() || null, nama: f.nama.trim(), panggilan: f.panggilan.trim() || null, jk: f.jk || null,
        tempat_lahir: f.tempat_lahir.trim() || null, tgl_lahir: f.tgl_lahir || null, kelas_id: f.kelas_id || null,
        nama_wali: f.nama_wali.trim() || null, hp_wali: f.hp_wali.trim() || null, alamat: f.alamat.trim() || null, catatan: f.catatan.trim() || null,
      };
      if (foto_path) payload.foto_path = foto_path;
      if (edit) {
        await run(supabase.from('nasabah').update({ ...payload, status: f.status, potongan_mode: f.potongan_mode || 'ikut' }).eq('id', edit.id));
        toast.success('Data nasabah diperbarui');
        onSaved();
      } else {
        const r = await rpc<{ no_rekening: string; pin_awal: string; nama: string; nasabah_id: string }>('fn_tambah_nasabah', { p_data: payload, p_setoran_awal: setoran });
        if (f.potongan_mode && f.potongan_mode !== 'ikut' && r?.nasabah_id) await run(supabase.from('nasabah').update({ potongan_mode: f.potongan_mode }).eq('id', r.nasabah_id));
        toast.success('Nasabah & rekening berhasil dibuat');
        onSaved(r);
      }
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={edit ? 'Ubah Data Nasabah' : 'Tambah Nasabah & Buka Rekening'}
      closeOnBackdrop={false}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Batal</Button>
          <Button onClick={() => void simpan()} loading={busy} icon="check">Simpan</Button>
        </>
      }
    >
      <div className="stack">
        {err ? <Alert tone="error">{err}</Alert> : null}
        <div className="row nowrap-row form-foto-baris" style={{ alignItems: 'flex-start', gap: 18 }}>
          <label style={{ cursor: 'pointer', textAlign: 'center' }} title="Unggah foto">
            <div className="avatar lg" style={{ width: 88, height: 88 }}>
              {preview ? <img src={preview} alt="foto" /> : <Icon name="camera" size={26} />}
            </div>
            <div className="xs muted mt-1">Foto (opsional)</div>
            <input type="file" accept="image/*" hidden onChange={pilihFoto} />
          </label>
          <div className="form-grid grow">
            <Field label="Nama lengkap *" className="full"><Input value={f.nama} onChange={set('nama')} autoFocus id="f-nama" /></Field>
            <Field label="Nama panggilan"><Input value={f.panggilan} onChange={set('panggilan')} /></Field>
            <Field label="NIS"><Input value={f.nis} onChange={set('nis')} id="f-nis" /></Field>
          </div>
        </div>
        <div className="form-grid">
          <Field label="Jenis kelamin">
            <Select value={f.jk} onChange={set('jk')} placeholder="- pilih -" options={[{ value: 'L', label: 'Laki-laki' }, { value: 'P', label: 'Perempuan' }]} id="f-jk" />
          </Field>
          <Field label="Kelas">
            <Select value={f.kelas_id} onChange={set('kelas_id')} placeholder="- pilih kelas -" options={kelas.map((k) => ({ value: k.id, label: k.nama }))} id="f-kelas" />
          </Field>
          <Field label="Tempat lahir"><Input value={f.tempat_lahir} onChange={set('tempat_lahir')} /></Field>
          <Field label="Tanggal lahir" hint={edit ? undefined : 'Dipakai sebagai PIN awal portal (DDMMYY)'}>
            <Input value={f.tgl_lahir} onChange={set('tgl_lahir')} type="date" id="f-tgl" />
          </Field>
          <Field label="Nama wali"><Input value={f.nama_wali} onChange={set('nama_wali')} id="f-wali" /></Field>
          <Field label="No. HP / WhatsApp wali"><Input value={f.hp_wali} onChange={set('hp_wali')} inputMode="tel" placeholder="08xxxxxxxxxx" id="f-hp" /></Field>
          <Field label="Alamat" className="full"><Textarea value={f.alamat} onChange={set('alamat')} rows={2} /></Field>
          {edit ? (
            <Field label="Status">
              <Select value={f.status} onChange={set('status')} options={Object.entries(STATUS_NASABAH_LABEL).map(([v, l]) => ({ value: v, label: l }))} />
            </Field>
          ) : (
            <Field label="Setoran awal (opsional)"><MoneyInput value={setoran} onChange={setSetoran} big={false} id="f-setoran" /></Field>
          )}
          <Field label="Catatan"><Input value={f.catatan} onChange={set('catatan')} /></Field>
          {potAktif ? (
            <Field label="Potongan jasa pengelola" hint={(() => { const k = kelas.find((x) => x.id === f.kelas_id); return k ? `Aturan kelas ${k.nama}: ${k.bebas_potongan ? 'bebas potongan' : 'dipotong'}` : undefined; })()}>
              <Select value={f.potongan_mode || 'ikut'} onChange={set('potongan_mode')} id="f-potongan" options={[{ value: 'ikut', label: 'Ikut aturan kelas' }, { value: 'bebas', label: 'Selalu bebas potongan' }, { value: 'wajib', label: 'Selalu dipotong' }]} />
            </Field>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}

function ImporModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [hasil, setHasil] = useState<{ nama: string; no_rekening: string; pin_awal: string }[] | null>(null);

  useEffect(() => {
    if (open) {
      setRows([]);
      setErr(null);
      setHasil(null);
    }
  }, [open]);

  const template = () => {
    unduhXlsx('Template-Impor-Nasabah', [{
      name: 'Nasabah',
      header: ['nama', 'panggilan', 'nis', 'jk', 'tempat_lahir', 'tgl_lahir', 'kelas_kode', 'nama_wali', 'hp_wali', 'alamat', 'saldo_awal'],
      rows: [['Aisyah Putri', 'Aisyah', '2026001', 'P', 'Makassar', '2021-03-15', 'TKA', 'Bpk. Hasan', '081234567890', 'Jl. Contoh No. 1', 0]],
    }]);
  };

  const pilih = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErr(null);
    try {
      const data = await bacaTabel(file);
      const bersih = data
        .filter((r) => (r.nama || '').trim())
        .map((r) => ({ ...r, tgl_lahir: normalTanggal(r.tgl_lahir || r.tanggal_lahir || ''), jk: (r.jk || r.jenis_kelamin || '').slice(0, 1).toUpperCase(), kelas_kode: (r.kelas_kode || r.kelas || '').toUpperCase() }));
      if (!bersih.length) throw new Error('Tidak ada baris data. Pastikan baris pertama berisi judul kolom (nama, kelas_kode, ...).');
      setRows(bersih);
    } catch (x) {
      setErr(errMsg(x));
    }
  };

  const proses = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await rpc<{ jumlah: number; items: { nama: string; no_rekening: string; pin_awal: string }[] }>('fn_impor_nasabah', { p_rows: rows });
      setHasil(r.items);
      toast.success(`${r.jumlah} nasabah berhasil diimpor`);
      onDone();
    } catch (x) {
      setErr(errMsg(x));
    } finally {
      setBusy(false);
    }
  };

  const unduhPin = () => {
    if (!hasil) return;
    unduhXlsx(`PIN-Nasabah-Impor-${isoDate()}`, [{ name: 'PIN Awal', header: ['No', 'Nama', 'No. Rekening', 'PIN Awal'], rows: hasil.map((h, i) => [i + 1, h.nama, h.no_rekening, h.pin_awal]) }]);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Impor Nasabah dari Excel / CSV"
      footer={
        hasil ? (
          <>
            <Button variant="secondary" icon="download" onClick={unduhPin}>Unduh daftar PIN</Button>
            <Button onClick={onClose}>Selesai</Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>Batal</Button>
            <Button disabled={!rows.length} loading={busy} icon="upload" onClick={() => void proses()}>Impor {rows.length ? `${rows.length} baris` : ''}</Button>
          </>
        )
      }
    >
      <div className="stack">
        {err ? <Alert tone="error">{err}</Alert> : null}
        {hasil ? (
          <>
            <Alert tone="success">{hasil.length} rekening dibuat. Unduh daftar PIN awal untuk dibagikan ke wali murid.</Alert>
            <div className="table-wrap" style={{ maxHeight: 320 }}>
              <table className="table">
                <thead><tr><th>Nama</th><th>No. Rekening</th><th>PIN</th></tr></thead>
                <tbody>{hasil.map((h) => <tr key={h.no_rekening}><td>{h.nama}</td><td className="mono">{h.no_rekening}</td><td className="mono">{h.pin_awal}</td></tr>)}</tbody>
              </table>
            </div>
          </>
        ) : (
          <>
            <Alert tone="info">
              Kolom yang dikenali: <b>nama</b> (wajib), panggilan, nis, jk (L/P), tempat_lahir, tgl_lahir, <b>kelas_kode</b> (mis. KB, TKA, TKB), nama_wali, hp_wali, alamat, saldo_awal.
              Jika ada satu baris yang salah, seluruh impor dibatalkan sehingga data tetap rapi.
            </Alert>
            <div className="row">
              <Button variant="secondary" icon="download" onClick={template}>Unduh template</Button>
              <label className="btn">
                <Icon name="upload" /> Pilih file (.xlsx / .csv)
                <input type="file" accept=".xlsx,.csv" hidden onChange={(e: ChangeEvent<HTMLInputElement>) => void pilih(e)} id="impor-file" />
              </label>
            </div>
            {rows.length ? (
              <div className="table-wrap" style={{ maxHeight: 320 }}>
                <table className="table">
                  <thead><tr><th>#</th><th>Nama</th><th>NIS</th><th>JK</th><th>Tgl Lahir</th><th>Kelas</th><th>Wali</th><th className="num">Saldo awal</th></tr></thead>
                  <tbody>
                    {rows.slice(0, 200).map((r, i) => (
                      <tr key={i}><td>{i + 1}</td><td>{r.nama}</td><td>{r.nis}</td><td>{r.jk}</td><td>{r.tgl_lahir}</td><td>{r.kelas_kode}</td><td>{r.nama_wali}</td><td className="num">{r.saldo_awal}</td></tr>
                    ))}
                  </tbody>
                </table>
                {rows.length > 200 ? <div className="small muted center mt-1">…dan {rows.length - 200} baris lainnya</div> : null}
              </div>
            ) : null}
          </>
        )}
      </div>
    </Modal>
  );
}
