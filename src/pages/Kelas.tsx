import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { getKelas, getTahunAjaran, rpc, run } from '../lib/api';
import { useData } from '../lib/useData';
import { useAuth } from '../lib/auth';
import { tanggal, errMsg, rupiah } from '../lib/format';
import { toast } from '../lib/toast';
import type { Kelas, Nasabah, TahunAjaran } from '../lib/types';
import { Alert, Badge, Button, Card, Checkbox, Empty, Field, Input, Loading, Modal, PageHead, Select, confirmDialog } from '../components/ui';

export function KelasPage() {
  const ta = useData(() => getTahunAjaran(), []);
  const [tahunId, setTahunId] = useState('');
  const [taForm, setTaForm] = useState<Partial<TahunAjaran> | null>(null);
  const [kForm, setKForm] = useState<Partial<Kelas> | null>(null);

  useEffect(() => {
    if (!tahunId && ta.data?.length) setTahunId((ta.data.find((t) => t.aktif) || ta.data[0]).id);
  }, [ta.data, tahunId]);

  const kelas = useData(async () => (tahunId ? getKelas(tahunId) : []), [tahunId]);
  const jumlah = useData(async () => {
    if (!tahunId) return {} as Record<string, number>;
    const rows = await run<{ kelas_id: string }[]>(supabase.from('v_nasabah').select('kelas_id').eq('tahun_ajaran_id', tahunId).eq('status', 'aktif'));
    const m: Record<string, number> = {};
    rows.forEach((r) => (m[r.kelas_id] = (m[r.kelas_id] || 0) + 1));
    return m;
  }, [tahunId, kelas.data]);

  const tahunTerpilih = ta.data?.find((t) => t.id === tahunId);

  const aktifkan = async (t: TahunAjaran) => {
    try {
      await run(supabase.from('tahun_ajaran').update({ aktif: false }).eq('aktif', true));
      await run(supabase.from('tahun_ajaran').update({ aktif: true }).eq('id', t.id));
      toast.success(`Tahun ajaran ${t.nama} diaktifkan`);
      ta.reload();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const hapusKelas = async (k: Kelas) => {
    const r = await confirmDialog({ title: 'Hapus kelas', message: `Hapus kelas ${k.nama}? Siswa di kelas ini akan menjadi "tanpa kelas".`, danger: true, okText: 'Hapus' });
    if (!r.ok) return;
    try {
      await run(supabase.from('kelas').delete().eq('id', k.id));
      toast.success('Kelas dihapus');
      kelas.reload();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <>
      <PageHead title="Kelas & Tahun Ajaran" desc="Atur tahun ajaran aktif dan kelompok/kelas" actions={<Button icon="plus" onClick={() => setTaForm({})}>Tahun Ajaran</Button>} />
      <div className="grid grid-12">
        <Card title="Tahun ajaran" noBody>
          {ta.loading && !ta.data ? <Loading /> : null}
          {ta.data && !ta.data.length ? <Empty text="Belum ada tahun ajaran. Tambahkan dulu." icon="calendar" /> : null}
          {ta.data?.map((t) => (
            <div key={t.id} className={'search-item' + (t.id === tahunId ? ' active' : '')} onClick={() => setTahunId(t.id)}>
              <div className="grow">
                <div className="bold">{t.nama}</div>
                <div className="xs muted">{tanggal(t.mulai)} – {tanggal(t.selesai)}</div>
              </div>
              {t.aktif ? <Badge tone="green">Aktif</Badge> : null}
              {t.ditutup ? <Badge tone="gray">Ditutup</Badge> : null}
            </div>
          ))}
        </Card>
        <Card
          title={tahunTerpilih ? `Kelas — ${tahunTerpilih.nama}` : 'Kelas'}
          actions={tahunTerpilih ? (
            <>
              {!tahunTerpilih.aktif && !tahunTerpilih.ditutup ? <Button size="sm" variant="secondary" onClick={() => void aktifkan(tahunTerpilih)}>Jadikan aktif</Button> : null}
              <Button size="sm" variant="secondary" icon="edit" onClick={() => setTaForm(tahunTerpilih)}>Ubah tahun</Button>
              <Button size="sm" icon="plus" onClick={() => setKForm({ tahun_ajaran_id: tahunTerpilih.id, urutan: (kelas.data?.length || 0) + 1 })}>Kelas</Button>
            </>
          ) : null}
          noBody
        >
          {kelas.loading && !kelas.data ? <Loading /> : null}
          {kelas.data && !kelas.data.length ? <Empty text="Belum ada kelas di tahun ajaran ini" icon="school" /> : null}
          {kelas.data && kelas.data.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Urut</th><th>Kode</th><th>Nama kelas</th><th>Wali kelas</th><th className="num">Siswa aktif</th><th /></tr></thead>
                <tbody>
                  {kelas.data.map((k) => (
                    <tr key={k.id}>
                      <td>{k.urutan}</td>
                      <td className="mono bold">{k.kode}</td>
                      <td>{k.nama}{k.bebas_potongan ? <> <Badge tone="sky">Bebas potongan</Badge></> : null}</td>
                      <td>{k.wali_kelas || '-'}</td>
                      <td className="num">{jumlah.data?.[k.id] || 0}</td>
                      <td className="right nowrap">
                        <Button size="sm" variant="ghost" icon="edit" title="Ubah" onClick={() => setKForm(k)} />
                        <Button size="sm" variant="ghost" icon="trash" title="Hapus" onClick={() => void hapusKelas(k)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </Card>
      </div>
      <TahunForm data={taForm} onClose={() => setTaForm(null)} onSaved={() => { setTaForm(null); ta.reload(); }} />
      <KelasForm data={kForm} onClose={() => setKForm(null)} onSaved={() => { setKForm(null); kelas.reload(); }} />
    </>
  );
}

function TahunForm({ data, onClose, onSaved }: { data: Partial<TahunAjaran> | null; onClose: () => void; onSaved: () => void }) {
  const [nama, setNama] = useState('');
  const [mulai, setMulai] = useState('');
  const [selesai, setSelesai] = useState('');
  const [aktif, setAktif] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!data) return;
    const y = new Date().getMonth() >= 6 ? new Date().getFullYear() : new Date().getFullYear() - 1;
    setNama(data.nama || `${y}/${y + 1}`);
    setMulai(data.mulai || `${y}-07-01`);
    setSelesai(data.selesai || `${y + 1}-06-30`);
    setAktif(data.id ? !!data.aktif : true);
    setErr(null);
  }, [data]);
  const simpan = async () => {
    setErr(null);
    if (!nama.trim() || !mulai || !selesai) return setErr('Semua kolom wajib diisi.');
    if (selesai <= mulai) return setErr('Tanggal selesai harus setelah tanggal mulai.');
    setBusy(true);
    try {
      if (aktif && !data?.aktif) await run(supabase.from('tahun_ajaran').update({ aktif: false }).eq('aktif', true));
      if (data?.id) await run(supabase.from('tahun_ajaran').update({ nama: nama.trim(), mulai, selesai, aktif }).eq('id', data.id));
      else await run(supabase.from('tahun_ajaran').insert({ nama: nama.trim(), mulai, selesai, aktif }));
      toast.success('Tahun ajaran disimpan');
      onSaved();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={!!data} onClose={onClose} title={data?.id ? 'Ubah tahun ajaran' : 'Tambah tahun ajaran'} footer={<><Button variant="secondary" onClick={onClose}>Batal</Button><Button loading={busy} onClick={() => void simpan()}>Simpan</Button></>}>
      <div className="stack">
        {err ? <Alert tone="error">{err}</Alert> : null}
        <Field label="Nama (mis. 2026/2027)"><Input value={nama} onChange={setNama} id="ta-nama" /></Field>
        <div className="form-grid">
          <Field label="Mulai"><Input type="date" value={mulai} onChange={setMulai} /></Field>
          <Field label="Selesai"><Input type="date" value={selesai} onChange={setSelesai} /></Field>
        </div>
        {!data?.ditutup ? <Checkbox checked={aktif} onChange={setAktif} label="Jadikan tahun ajaran aktif" /> : null}
      </div>
    </Modal>
  );
}

function KelasForm({ data, onClose, onSaved }: { data: Partial<Kelas> | null; onClose: () => void; onSaved: () => void }) {
  const [kode, setKode] = useState('');
  const [nama, setNama] = useState('');
  const [wali, setWali] = useState('');
  const [urutan, setUrutan] = useState('1');
  const [bebasPot, setBebasPot] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!data) return;
    setKode(data.kode || '');
    setNama(data.nama || '');
    setWali(data.wali_kelas || '');
    setUrutan(String(data.urutan ?? 1));
    setBebasPot(!!data.bebas_potongan);
    setErr(null);
  }, [data]);
  const simpan = async () => {
    setErr(null);
    const k = kode.trim().toUpperCase();
    if (!/^[A-Z0-9]{1,8}$/.test(k)) return setErr('Kode kelas 1–8 karakter huruf/angka tanpa spasi (mis. KB, TKA, TKB).');
    if (!nama.trim()) return setErr('Nama kelas wajib diisi.');
    setBusy(true);
    try {
      const payload = { kode: k, nama: nama.trim(), wali_kelas: wali.trim() || null, urutan: parseInt(urutan, 10) || 0, bebas_potongan: bebasPot };
      if (data?.id) await run(supabase.from('kelas').update(payload).eq('id', data.id));
      else await run(supabase.from('kelas').insert({ ...payload, tahun_ajaran_id: data?.tahun_ajaran_id }));
      toast.success('Kelas disimpan');
      onSaved();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={!!data} onClose={onClose} title={data?.id ? 'Ubah kelas' : 'Tambah kelas'} footer={<><Button variant="secondary" onClick={onClose}>Batal</Button><Button loading={busy} onClick={() => void simpan()}>Simpan</Button></>}>
      <div className="stack">
        {err ? <Alert tone="error">{err}</Alert> : null}
        <div className="form-grid">
          <Field label="Kode" hint="Dipakai di nomor rekening"><Input value={kode} onChange={(v) => setKode(v.toUpperCase())} maxLength={8} id="k-kode" /></Field>
          <Field label="Urutan"><Input value={urutan} onChange={setUrutan} inputMode="numeric" /></Field>
        </div>
        <Field label="Nama kelas"><Input value={nama} onChange={setNama} placeholder="mis. TK A" id="k-nama" /></Field>
        <Field label="Wali kelas"><Input value={wali} onChange={setWali} /></Field>
        <div id="k-bebas-potongan">
          <Checkbox checked={bebasPot} onChange={setBebasPot} label={<span>Kelas ini <b>bebas potongan jasa pengelola</b> (mis. Masyarakat Umum). Pengecualian per nasabah tetap bisa diatur di data nasabah.</span>} />
        </div>
      </div>
    </Modal>
  );
}

/* ------------------ Naik kelas / kelulusan ------------------ */
export function NaikKelasPage() {
  const { profile } = useAuth();
  const ta = useData(() => getTahunAjaran(), []);
  const semuaKelas = useData(async () => run<Kelas[]>(supabase.from('kelas').select('*').order('urutan')), []);
  const [asal, setAsal] = useState('');
  const [tujuan, setTujuan] = useState('');
  const [pilih, setPilih] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const siswa = useData(async () => (asal ? run<Nasabah[]>(supabase.from('v_nasabah').select('*').eq('kelas_id', asal).eq('status', 'aktif').order('urut')) : []), [asal]);

  useEffect(() => {
    const m: Record<string, boolean> = {};
    (siswa.data || []).forEach((s) => (m[s.id] = true));
    setPilih(m);
  }, [siswa.data]);

  const opsiKelas = useMemo(() => {
    const taMap = new Map((ta.data || []).map((t) => [t.id, t]));
    return (semuaKelas.data || [])
      .filter((k) => !taMap.get(k.tahun_ajaran_id)?.ditutup)
      .map((k) => ({ value: k.id, label: `${k.nama} (${taMap.get(k.tahun_ajaran_id)?.nama || '-'})` }));
  }, [ta.data, semuaKelas.data]);

  const ids = Object.entries(pilih).filter(([, v]) => v).map(([k]) => k);

  const proses = async () => {
    if (!ids.length || !tujuan) return;
    const label = tujuan.startsWith('status:') ? `menandai ${ids.length} siswa sebagai ${tujuan.slice(7).toUpperCase()}` : `memindahkan ${ids.length} siswa ke ${opsiKelas.find((o) => o.value === tujuan)?.label}`;
    const r = await confirmDialog({ title: 'Konfirmasi', message: `Anda akan ${label}. Lanjutkan?` });
    if (!r.ok) return;
    setBusy(true);
    try {
      if (tujuan.startsWith('status:')) await rpc('fn_set_status_nasabah', { p_ids: ids, p_status: tujuan.slice(7) });
      else await rpc('fn_pindah_kelas', { p_ids: ids, p_kelas: tujuan });
      toast.success('Berhasil diproses');
      siswa.reload();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  if (profile?.peran !== 'super_admin') return <Alert tone="error">Hanya Super Admin.</Alert>;

  return (
    <>
      <PageHead title="Naik Kelas / Kelulusan" desc="Pindahkan siswa antarkelas atau tandai lulus/pindah secara massal" />
      <Card>
        <div className="form-grid">
          <Field label="Kelas asal"><Select value={asal} onChange={setAsal} placeholder="- pilih kelas asal -" options={opsiKelas} id="nk-asal" /></Field>
          <Field label="Tujuan">
            <Select
              value={tujuan}
              onChange={setTujuan}
              placeholder="- pilih tujuan -"
              id="nk-tujuan"
              options={[...opsiKelas.filter((o) => o.value !== asal), { value: 'status:lulus', label: '🎓 Lulus' }, { value: 'status:pindah', label: 'Pindah sekolah' }, { value: 'status:nonaktif', label: 'Nonaktif' }]}
            />
          </Field>
        </div>
        <Alert tone="info">Saldo siswa tetap tersimpan. Siswa yang lulus tetap bisa menarik saldo dan melihat portal; setoran baru hanya untuk siswa aktif.</Alert>
      </Card>
      {asal ? (
        <Card className="mt-2" noBody title={`${siswa.data?.length || 0} siswa aktif`} actions={
          <>
            <Button size="sm" variant="secondary" onClick={() => setPilih(Object.fromEntries((siswa.data || []).map((s) => [s.id, true])))}>Pilih semua</Button>
            <Button size="sm" variant="secondary" onClick={() => setPilih({})}>Kosongkan</Button>
            <Button size="sm" disabled={!ids.length || !tujuan} loading={busy} onClick={() => void proses()} icon="arrowRight">Proses {ids.length} siswa</Button>
          </>
        }>
          {siswa.loading && !siswa.data ? <Loading /> : null}
          {siswa.data && !siswa.data.length ? <Empty text="Tidak ada siswa aktif di kelas ini" /> : null}
          {siswa.data && siswa.data.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th style={{ width: 40 }} /><th>Nama</th><th>No. Rekening</th><th className="num">Saldo</th></tr></thead>
                <tbody>
                  {siswa.data.map((s) => (
                    <tr key={s.id}>
                      <td><Checkbox checked={!!pilih[s.id]} onChange={(v) => setPilih({ ...pilih, [s.id]: v })} /></td>
                      <td className="bold">{s.nama}</td>
                      <td className="mono small">{s.no_rekening}</td>
                      <td className="num">{rupiah(s.saldo)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </Card>
      ) : null}
    </>
  );
}
