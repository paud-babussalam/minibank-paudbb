import { useEffect, useState, type ChangeEvent } from 'react';
import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from '../lib/supabase';
import { ambilSemua, acak, getTahunAktif, perkecilGambar, rpc, run, runCount, unggah, urlPublik } from '../lib/api';
import { useData } from '../lib/useData';
import { useAuth, mergePengaturan } from '../lib/auth';
import { useLocation } from '../lib/router';
import { rupiah, tanggal, tanggalWaktu, errMsg, isoDate, angka, getZona, hitungPotongan } from '../lib/format';
import { toast } from '../lib/toast';
import { PERAN_LABEL, type Fitur, type Pengaturan, type Peran, type Profile, type Sekolah } from '../lib/types';
import { unduh, unduhXlsx, type Cell } from '../lib/xlsx';
import { UKURAN_AMPLOP, cetak } from '../lib/print';
import { Alert, Badge, Button, Card, Checkbox, Empty, Field, Input, Loading, Modal, MoneyInput, PageHead, Select, Tabs, Textarea, confirmDialog } from '../components/ui';
import { HalamanKalibrasi } from '../print/BukuTabungan';
import { Icon } from '../components/Icon';
import { LABEL_JANGKA, NAMA_HARI } from '../lib/periodeKas';
import { Kop } from '../print/Kop';
import { LOGO_DEFAULT } from '../lib/logo';
import { DAFTAR_TEMA } from '../lib/tema';

/* ------------------ Pengguna ------------------ */
export function PenggunaPage() {
  const { userId } = useAuth();
  const list = useData(() => run<Profile[]>(supabase.from('profiles').select('*').order('created_at')), []);
  const atur = async (p: Profile, peran: Peran, aktif: boolean) => {
    try {
      await rpc('fn_atur_pengguna', { p_id: p.id, p_peran: peran, p_aktif: aktif });
      toast.success(`${p.nama}: ${PERAN_LABEL[peran]}, ${aktif ? 'aktif' : 'nonaktif'}`);
      list.reload();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  const menunggu = (list.data || []).filter((p) => !p.aktif).length;
  return (
    <>
      <PageHead title="Pengguna" desc="Aktifkan akun petugas dan atur perannya." />
      <Alert tone="info">
        Petugas baru mendaftar sendiri lewat halaman <b>Daftar akun petugas</b> (atau dibuat di Supabase → Authentication → Add user), lalu Super Admin mengaktifkan di sini.
        Peran: <b>Super Admin</b> (semua fitur), <b>Petugas/Teller</b> (transaksi & cetak), <b>Kepala Sekolah</b> (lihat laporan & menyetujui penarikan besar).
      </Alert>
      {menunggu ? <div className="mt-2"><Alert tone="warn">{menunggu} akun menunggu aktivasi.</Alert></div> : null}
      <Card noBody className="mt-2">
        {list.loading && !list.data ? <Loading /> : null}
        {list.data?.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Nama</th><th>Email</th><th>Terdaftar</th><th>Peran</th><th>Status</th><th /></tr></thead>
              <tbody>
                {list.data.map((p) => (
                  <tr key={p.id}>
                    <td className="bold">{p.nama}{p.id === userId ? <span className="xs muted"> (Anda)</span> : null}</td>
                    <td className="small">{p.email}</td>
                    <td className="small">{tanggal(p.created_at)}</td>
                    <td style={{ width: 200 }}>
                      <Select value={p.peran} disabled={p.id === userId} onChange={(v) => void atur(p, v as Peran, p.aktif)} options={Object.entries(PERAN_LABEL).map(([v, l]) => ({ value: v, label: l }))} />
                    </td>
                    <td>{p.aktif ? <Badge tone="green">Aktif</Badge> : <Badge tone="gold">Menunggu / nonaktif</Badge>}</td>
                    <td className="right">
                      {p.id === userId ? null : p.aktif ? (
                        <Button size="sm" variant="ghost" icon="lock" onClick={() => void atur(p, p.peran, false)}>Nonaktifkan</Button>
                      ) : (
                        <Button size="sm" variant="success" icon="check" onClick={() => void atur(p, p.peran, true)} id={'aktifkan-' + p.email}>Aktifkan</Button>
                      )}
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

/* ------------------ Pengaturan ------------------ */
type SekolahForm = Omit<Sekolah, 'pengaturan' | 'id'>;

export function PengaturanPage() {
  const { sekolah, refreshSekolah } = useAuth();
  const loc = useLocation();
  const [tab, setTab] = useState<'sekolah' | 'fitur' | 'transaksi' | 'cetak' | 'portal'>((loc.query.get('tab') as 'cetak') || 'sekolah');
  const [s, setS] = useState<SekolahForm>(sekolah);
  const [p, setP] = useState<Pengaturan>(sekolah.pengaturan);
  const [nominalTxt, setNominalTxt] = useState(sekolah.pengaturan.nominal_cepat.join(', '));
  const [persenTxt, setPersenTxt] = useState(String(sekolah.pengaturan.potongan_persen ?? 0).replace('.', ','));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setS(sekolah);
    setP(sekolah.pengaturan);
    setNominalTxt(sekolah.pengaturan.nominal_cepat.join(', '));
  }, [sekolah]);

  const setF = (k: keyof SekolahForm) => (v: string) => setS((x) => ({ ...x, [k]: v }));
  const setPg = <K extends keyof Pengaturan>(k: K, v: Pengaturan[K]) => setP((x) => ({ ...x, [k]: v }));
  const setCb = (k: string, v: number) => setP((x) => ({ ...x, cetak_buku: { ...x.cetak_buku, [k]: v } }));
  const setKol = (k: string, v: number) => setP((x) => ({ ...x, cetak_buku: { ...x.cetak_buku, kolom: { ...x.cetak_buku.kolom, [k]: v } } }));
  const num = (v: string) => (v === '' ? 0 : Number(v.replace(',', '.')) || 0);

  const upload = async (e: ChangeEvent<HTMLInputElement>, field: 'logo_url' | 'ttd_kepsek_url' | 'ttd_bendahara_url') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const blob = await perkecilGambar(file, field === 'logo_url' ? 400 : 600, 'image/png');
      const path = await unggah('sekolah', `${field.replace('_url', '')}-${acak(6)}.png`, blob);
      setS((x) => ({ ...x, [field]: urlPublik(path) }));
      toast.info('Gambar diunggah. Klik Simpan untuk menerapkan.');
    } catch (x) {
      toast.error(errMsg(x));
    }
  };

  const simpan = async () => {
    const nominal = nominalTxt.split(/[,;\s]+/).map((x) => parseInt(x.replace(/\D/g, ''), 10)).filter((x) => x > 0).slice(0, 8);
    try {
      new Intl.DateTimeFormat('id', { timeZone: p.zona_waktu });
    } catch {
      return toast.error('Zona waktu tidak valid (contoh: Asia/Makassar, Asia/Jakarta, Asia/Jayapura).');
    }
    if (!/^[A-Z0-9]{1,6}$/.test(p.prefix_rekening)) return toast.error('Prefix rekening 1–6 huruf/angka kapital.');
    setBusy(true);
    try {
      const pengaturan = mergePengaturan({ ...p, nominal_cepat: nominal.length ? nominal : p.nominal_cepat });
      const { nama, npsn, alamat, telepon, email, kota, kepsek, nip_kepsek, bendahara, logo_url, ttd_kepsek_url, ttd_bendahara_url } = s;
      await run(supabase.from('sekolah').update({ nama, npsn, alamat, telepon, email, kota, kepsek, nip_kepsek, bendahara, logo_url, ttd_kepsek_url, ttd_bendahara_url, pengaturan }).eq('id', 1));
      await refreshSekolah();
      toast.success('Pengaturan disimpan');
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const cb = p.cetak_buku;
  const Gambar = ({ label, field }: { label: string; field: 'logo_url' | 'ttd_kepsek_url' | 'ttd_bendahara_url' }) => (
    <Field label={label}>
      <div className="row">
        <div style={{ width: 90, height: 60, border: '1px dashed var(--border-strong)', borderRadius: 10, display: 'grid', placeItems: 'center', background: '#fff', overflow: 'hidden' }}>
          {s[field] || field === 'logo_url' ? <img src={(s[field] as string) || LOGO_DEFAULT} alt="" style={{ maxWidth: '100%', maxHeight: '100%' }} /> : <span className="xs muted">kosong</span>}
        </div>
        <label className="btn btn-secondary btn-sm">Unggah<input type="file" accept="image/*" hidden onChange={(e: ChangeEvent<HTMLInputElement>) => void upload(e, field)} /></label>
        {s[field] ? <Button size="sm" variant="ghost" onClick={() => setS((x) => ({ ...x, [field]: null }))}>{field === 'logo_url' ? 'Pakai logo bawaan' : 'Hapus'}</Button> : null}
      </div>
    </Field>
  );

  return (
    <>
      <PageHead title="Pengaturan" desc="Identitas sekolah, aturan transaksi, dan tata letak cetak." actions={<Button icon="check" loading={busy} onClick={() => void simpan()} id="btn-simpan-pengaturan">Simpan pengaturan</Button>} />
      <Tabs value={tab} onChange={setTab} items={[{ value: 'sekolah', label: 'Sekolah' }, { value: 'fitur', label: 'Fitur' }, { value: 'transaksi', label: 'Transaksi' }, { value: 'cetak', label: 'Cetak & Buku' }, { value: 'portal', label: 'Amplop & Portal' }]} />
      {tab === 'sekolah' ? (
        <Card>
          <div className="form-grid">
            <Field label="Nama sekolah" className="full"><Input value={s.nama} onChange={setF('nama')} id="set-nama" /></Field>
            <Field label="Tema warna bawaan sekolah" hint="Dipakai semua perangkat yang belum memilih tema sendiri, juga halaman login & portal orang tua" className="full">
              <Select value={p.tema} onChange={(v) => setPg('tema', v)} options={DAFTAR_TEMA.map((t) => ({ value: t.id, label: `${t.nama} — ${t.ket}` }))} id="set-tema" />
            </Field>
            <Field label="Kop surat — baris 1" className="full"><Input value={p.kop_judul} onChange={(v) => setPg('kop_judul', v)} id="set-kop1" /></Field>
            <Field label="Kop surat — baris 2 (desa, kecamatan, kabupaten)" className="full"><Input value={p.kop_wilayah} onChange={(v) => setPg('kop_wilayah', v)} id="set-kop2" /></Field>
            <Field label="NPSN"><Input value={s.npsn || ''} onChange={setF('npsn')} /></Field>
            <Field label="Telepon"><Input value={s.telepon || ''} onChange={setF('telepon')} /></Field>
            <Field label="Alamat (baris 3 kop, diikuti Hp)" className="full"><Input value={s.alamat || ''} onChange={setF('alamat')} /></Field>
            <Field label="Kota (untuk tanda tangan)"><Input value={s.kota || ''} onChange={setF('kota')} /></Field>
            <Field label="Email (baris 4 kop)"><Input value={s.email || ''} onChange={setF('email')} /></Field>
            <Field label="Nama Kepala Sekolah"><Input value={s.kepsek || ''} onChange={setF('kepsek')} /></Field>
            <Field label="NIP Kepala Sekolah"><Input value={s.nip_kepsek || ''} onChange={setF('nip_kepsek')} /></Field>
            <Field label="Nama Bendahara"><Input value={s.bendahara || ''} onChange={setF('bendahara')} /></Field>
            <div />
            <Gambar label="Logo sekolah" field="logo_url" />
            <div />
            <Gambar label="Tanda tangan Kepala Sekolah (PNG transparan)" field="ttd_kepsek_url" />
            <Gambar label="Tanda tangan Bendahara" field="ttd_bendahara_url" />
          </div>
          <div className="divider" />
          <div className="small bold mb-1">Pratinjau kop surat (dipakai di semua laporan, amplop, rincian, berita acara)</div>
          <div className="print-preview"><div className="sheet" style={{ width: '210mm', padding: '10mm' }}><Kop sekolah={{ ...sekolah, ...s, pengaturan: p }} /></div></div>
        </Card>
      ) : null}
      {tab === 'fitur' ? <FiturTab p={p} setP={setP} /> : null}
      {tab === 'transaksi' ? (
        <Card>
          <div className="form-grid">
            <Field label="Batas penarikan tanpa persetujuan" hint="Penarikan di atas nilai ini wajib disetujui Kepala Sekolah. 0 = tanpa batas."><MoneyInput value={p.batas_tarik_persetujuan} onChange={(v) => setPg('batas_tarik_persetujuan', v)} big={false} id="set-batas" /></Field>
            <Field label="Saldo minimal mengendap" hint="Saldo yang harus tersisa setelah penarikan."><MoneyInput value={p.saldo_minimal} onChange={(v) => setPg('saldo_minimal', v)} big={false} /></Field>
            <Field label="Potongan tiap penarikan (%)" hint={p.fitur.potongan ? `Contoh: tarik Rp 100.000 → diterima ${rupiah(100000 - hitungPotongan(100000, p.potongan_persen, true))}. Dibulatkan ke ratusan.` : 'Nyalakan "Potongan jasa pengelola" di tab Fitur agar berlaku.'}>
              <Input value={persenTxt} onChange={(v) => { setPersenTxt(v.replace(/[^0-9.,]/g, '')); const n = parseFloat(v.replace(',', '.').replace(/[^0-9.]/g, '')); setPg('potongan_persen', Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0); }} inputMode="decimal" id="set-potongan" />
            </Field>
            <Field label="Nama potongan" hint="Tampil di kuitansi, struk & laporan"><Input value={p.potongan_nama} onChange={(v) => setPg('potongan_nama', v)} maxLength={40} id="set-potongan-nama" /></Field>
            <Field label="Tombol nominal cepat" hint="Pisahkan dengan koma"><Input value={nominalTxt} onChange={setNominalTxt} /></Field>
            <Field label="Urutan nasabah di daftar & laporan" hint="Berlaku untuk Data Nasabah, laporan, rekap, kartu, slip, amplop & pembagian">
              <Select value={p.urutan_nasabah || 'nama'} onChange={(v) => setPg('urutan_nasabah', v as Pengaturan['urutan_nasabah'])} options={[{ value: 'nama', label: 'Nama siswa (A–Z)' }, { value: 'nis', label: 'Nomor urut / NIS (1, 2, 3, …)' }]} id="set-urutan" />
            </Field>
            <Field label="Prefix nomor rekening" hint="Contoh hasil: BSL-2026-TKA-0001"><Input value={p.prefix_rekening} onChange={(v) => setPg('prefix_rekening', v.toUpperCase())} maxLength={6} /></Field>
            <Field label="Zona waktu" hint={`Aktif: ${getZona()}`}>
              <Select value={p.zona_waktu} onChange={(v) => setPg('zona_waktu', v)} options={[{ value: 'Asia/Jakarta', label: 'WIB — Asia/Jakarta' }, { value: 'Asia/Makassar', label: 'WITA — Asia/Makassar' }, { value: 'Asia/Jayapura', label: 'WIT — Asia/Jayapura' }]} />
            </Field>
            <Field label="Ukuran kuitansi">
              <Select value={p.ukuran_struk} onChange={(v) => setPg('ukuran_struk', v as Pengaturan['ukuran_struk'])} options={[{ value: '58', label: 'Thermal 58 mm' }, { value: '80', label: 'Thermal 80 mm' }, { value: 'A5', label: 'Kuitansi A5 resmi (printer biasa)' }, { value: 'A6', label: 'A6 model struk (printer biasa)' }]} />
            </Field>
          </div>
        </Card>
      ) : null}
      {tab === 'cetak' ? (
        <div className="grid grid-2">
          <Card title="Cara mengisi buku tabungan" className="span-2">
            <div className="stack">
              <Select value={p.mode_buku} onChange={(v) => setPg('mode_buku', v as Pengaturan['mode_buku'])} options={[{ value: 'tulis', label: 'Ditulis tangan oleh guru (buku tabungan cetak sekolah)' }, { value: 'cetak', label: 'Dicetak printer langsung ke buku (passbook)' }]} id="set-mode-buku" />
              <div className="small muted">{p.mode_buku === 'tulis' ? 'Aplikasi menampilkan baris yang harus disalin ke buku (tanggal, setor/tarik, saldo) dan mengingat halaman/baris berikutnya. Isi “Baris per halaman” di bawah sesuai jumlah baris di buku Anda.' : 'Aplikasi mencetak lanjutan mutasi tepat di baris berikutnya pada buku. Atur posisi kolom di bawah dan lakukan uji kalibrasi.'}</div>
            </div>
          </Card>
          <Card title={p.mode_buku === 'tulis' ? 'Ukuran buku tabungan' : 'Posisi cetak buku tabungan (mm)'}>
            <div className="form-grid">
              <Field label="Lebar halaman"><Input value={String(cb.lebar_halaman_mm)} onChange={(v) => setCb('lebar_halaman_mm', num(v))} /></Field>
              <Field label="Tinggi halaman"><Input value={String(cb.tinggi_halaman_mm)} onChange={(v) => setCb('tinggi_halaman_mm', num(v))} /></Field>
              <Field label="Margin atas (baris 1)"><Input value={String(cb.margin_atas_mm)} onChange={(v) => setCb('margin_atas_mm', num(v))} id="set-margin-atas" /></Field>
              <Field label="Margin kiri"><Input value={String(cb.margin_kiri_mm)} onChange={(v) => setCb('margin_kiri_mm', num(v))} /></Field>
              <Field label="Tinggi per baris"><Input value={String(cb.tinggi_baris_mm)} onChange={(v) => setCb('tinggi_baris_mm', num(v))} /></Field>
              <Field label="Baris per halaman"><Input value={String(cb.baris_per_halaman)} onChange={(v) => setCb('baris_per_halaman', Math.max(1, Math.round(num(v))))} /></Field>
              <Field label="Lipatan setelah baris ke-" hint="0 = tidak ada lipatan"><Input value={String(cb.lewati_baris_setelah)} onChange={(v) => setCb('lewati_baris_setelah', Math.round(num(v)))} /></Field>
              <Field label="Tinggi lipatan"><Input value={String(cb.tinggi_lipatan_mm)} onChange={(v) => setCb('tinggi_lipatan_mm', num(v))} /></Field>
            </div>
            <div className="divider" />
            <div className="small bold mb-1">Posisi kolom dari margin kiri</div>
            <div className="form-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0,1fr))' }}>
              {(['tanggal', 'kode', 'debit', 'kredit', 'saldo', 'paraf'] as const).map((k) => (
                <Field key={k} label={k[0].toUpperCase() + k.slice(1)}><Input value={String(cb.kolom[k])} onChange={(v) => setKol(k, num(v))} /></Field>
              ))}
            </div>
            <div className="row mt-2">
              <Button variant="secondary" icon="printer" onClick={() => void cetak(<HalamanKalibrasi cb={cb} />, { size: `${cb.lebar_halaman_mm}mm ${cb.tinggi_halaman_mm}mm`, margin: '0', title: 'Kalibrasi' })}>Cetak uji kalibrasi</Button>
            </div>
          </Card>
          <Card title="Pratinjau tata letak">
            <div className="print-preview"><HalamanKalibrasi cb={cb} /></div>
          </Card>
        </div>
      ) : null}
      {tab === 'portal' ? (
        <Card>
          <div className="form-grid">
            <Field label="Ukuran amplop bawaan"><Select value={p.ukuran_amplop} onChange={(v) => setPg('ukuran_amplop', v)} options={Object.entries(UKURAN_AMPLOP).map(([v, u]) => ({ value: v, label: u.label }))} /></Field>
            <Field label="Nama periode pembagian bawaan"><Input value={p.periode_pembagian} onChange={(v) => setPg('periode_pembagian', v)} placeholder="mis. Semester 1 2026/2027" /></Field>
            {p.ukuran_amplop === 'KUSTOM' ? (
              <>
                <Field label="Lebar amplop (mm)"><Input value={String(p.amplop_kustom.lebar)} onChange={(v) => setPg('amplop_kustom', { ...p.amplop_kustom, lebar: num(v) })} /></Field>
                <Field label="Tinggi amplop (mm)"><Input value={String(p.amplop_kustom.tinggi)} onChange={(v) => setPg('amplop_kustom', { ...p.amplop_kustom, tinggi: num(v) })} /></Field>
              </>
            ) : null}
            <Field label="Pesan pada amplop" className="full"><Textarea value={p.pesan_amplop} onChange={(v) => setPg('pesan_amplop', v)} /></Field>
            <Field label="Alamat portal nasabah (URL)" className="full" hint="Dipakai pada QR amplop. Kosongkan untuk memakai alamat aplikasi ini. Contoh: https://namaakun.github.io/minibank-paud-babussalam/">
              <Input value={p.url_portal} onChange={(v) => setPg('url_portal', v.trim())} placeholder={window.location.origin + window.location.pathname} />
            </Field>
          </div>
        </Card>
      ) : null}
    </>
  );
}

/* ------------------ Saklar fitur ------------------ */
const DAFTAR_FITUR: { grup: string; items: { k: keyof Fitur; label: string; desc: string }[] }[] = [
  {
    grup: 'Pencatatan setoran (mencegah salah input)',
    items: [
      { k: 'slip_setoran', label: 'Slip setoran ber-QR', desc: 'Cetak slip untuk wali + bukti titip yang disobek. Guru mencatat dengan scan QR slip.' },
      { k: 'total_kontrol', label: 'Total kontrol setoran kolektif', desc: 'Wajib mengisi total uang fisik; sistem menolak bila tidak sama dengan jumlah isian.' },
      { k: 'tanggal_terima', label: 'Tanggal terima uang', desc: 'Setoran yang dicatat belakangan memakai tanggal uang dititipkan (maks. beberapa hari ke belakang).' },
      { k: 'peringatan_nominal', label: 'Peringatan nominal besar & dobel input', desc: 'Minta konfirmasi bila nominal di atas batas atau siswa+nominal+tanggal sudah pernah dicatat.' },
      { k: 'batal_petugas', label: 'Petugas boleh membatalkan transaksinya hari itu', desc: 'Pembatalan tercatat sebagai jurnal balik. Transaksi lama tetap hanya bisa dikoreksi Super Admin.' },
    ],
  },
  {
    grup: 'Pengawasan',
    items: [
      { k: 'persetujuan', label: 'Persetujuan penarikan besar', desc: 'Penarikan di atas batas harus disetujui Kepala Sekolah.' },
      { k: 'potongan', label: 'Potongan jasa pengelola', desc: 'Setiap penarikan & pembagian dipotong persen tertentu (atur di tab Transaksi). Uang diterima wali = penarikan − potongan.' },
      { k: 'pembagian', label: 'Pembagian tabungan akhir tahun', desc: 'Tarik saldo banyak siswa sekaligus + daftar tanda terima (khusus Super Admin).' },
      { k: 'rekap_wa', label: 'Rekap WhatsApp untuk wali', desc: 'Kirim rekap setoran mingguan ke grup kelas / tiap wali.' },
      { k: 'bendahara', label: 'Ada bendahara', desc: 'Menampilkan kolom tanda tangan Bendahara di laporan & berita acara. Matikan bila hanya Guru + Kepala Sekolah.' },
    ],
  },
  {
    grup: 'Modul lain',
    items: [
      { k: 'portal', label: 'Portal cek tabungan wali', desc: 'Wali bisa melihat saldo dengan nomor rekening + PIN.' },
      { k: 'kas_bank', label: 'Kas bank / brankas', desc: 'Catat uang yang diserahkan ke Kepala Sekolah, brankas, atau bank.' },
      { k: 'cetak_buku', label: 'Cetak buku tabungan (passbook)', desc: 'Cetak mutasi ke buku fisik dengan printer.' },
      { k: 'kartu', label: 'Kartu nasabah', desc: 'Kartu ukuran ATM ber-QR.' },
      { k: 'amplop', label: 'Amplop & pembagian buku', desc: 'Amplop, rincian, label, tanda terima pembagian.' },
    ],
  },
];

function FiturTab({ p, setP }: { p: Pengaturan; setP: (f: (x: Pengaturan) => Pengaturan) => void }) {
  const setF = (k: keyof Fitur, v: boolean) => setP((x) => ({ ...x, fitur: { ...x.fitur, [k]: v } }));
  const setN = <K extends keyof Pengaturan>(k: K, v: Pengaturan[K]) => setP((x) => ({ ...x, [k]: v }));
  const presetKecil = () =>
    setP((x) => ({
      ...x,
      mode_tutup_kas: 'periode',
      periode_tutup_kas: 'mingguan',
      hari_tutup_kas: 5,
      fitur: { ...x.fitur, slip_setoran: true, total_kontrol: true, tanggal_terima: true, peringatan_nominal: true, batal_petugas: true, persetujuan: true, rekap_wa: true, bendahara: false },
    }));
  return (
    <div className="stack">
      <Alert tone="info">
        Nyalakan hanya fitur yang dipakai sekolah. Fitur yang dimatikan disembunyikan dari menu <b>dan</b> ditolak oleh server. Klik <b>Simpan pengaturan</b> setelah mengubah.{' '}
        <Button size="sm" variant="secondary" onClick={presetKecil}>Terapkan rekomendasi: 1 guru + Kepala Sekolah</Button>
      </Alert>
      <div className="grid grid-2">
        {DAFTAR_FITUR.map((g) => (
          <Card key={g.grup} title={g.grup}>
            <div className="stack" style={{ gap: 14 }}>
              {g.items.map((it) => (
                <div key={it.k} className="row nowrap-row" style={{ alignItems: 'flex-start' }}>
                  <label className="saklar" title={it.label}>
                    <input type="checkbox" checked={!!p.fitur[it.k]} onChange={(e: ChangeEvent<HTMLInputElement>) => setF(it.k, e.target.checked)} id={'fitur-' + it.k} />
                    <span />
                  </label>
                  <div className="grow">
                    <div className="bold small">{it.label}</div>
                    <div className="xs muted">{it.desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        ))}
        <Card title="Angka & batas">
          <div className="form-grid">
            <Field label="Cara tutup kas">
              <Select value={p.mode_tutup_kas} onChange={(v) => setN('mode_tutup_kas', v as Pengaturan['mode_tutup_kas'])} options={[{ value: 'periode', label: 'Per periode' }, { value: 'harian', label: 'Setiap hari' }]} id="set-mode-kas" />
            </Field>
            {p.mode_tutup_kas === 'periode' ? (
              <Field label="Jangka periode tutup kas" hint="Tanggal akhir terisi otomatis + pengingat saat periode berakhir">
                <Select value={p.periode_tutup_kas} onChange={(v) => setN('periode_tutup_kas', v as Pengaturan['periode_tutup_kas'])} options={Object.entries(LABEL_JANGKA).map(([v, l]) => ({ value: v, label: l }))} id="set-jangka-kas" />
              </Field>
            ) : null}
            {p.mode_tutup_kas === 'periode' && p.periode_tutup_kas === 'mingguan' ? (
              <Field label="Hari tutup kas mingguan">
                <Select value={String(p.hari_tutup_kas)} onChange={(v) => setN('hari_tutup_kas', Number(v))} options={[1, 2, 3, 4, 5, 6, 0].map((d) => ({ value: String(d), label: NAMA_HARI[d] }))} id="set-hari-kas" />
              </Field>
            ) : null}
            <Field label="Keluar otomatis (menit)" hint="0 = tidak pernah"><Input value={String(p.auto_logout_menit)} onChange={(v) => setN('auto_logout_menit', Math.max(0, parseInt(v.replace(/\D/g, '') || '0', 10)))} inputMode="numeric" id="set-logout" /></Field>
            <Field label="Batas uang tunai di tangan guru" hint="Muncul pengingat bila terlampaui. 0 = mati"><MoneyInput value={p.batas_kas_tangan} onChange={(v) => setN('batas_kas_tangan', v)} big={false} id="set-batas-kas" /></Field>
            <Field label="Batas peringatan nominal" hint="Setoran di atas ini minta konfirmasi"><MoneyInput value={p.batas_peringatan} onChange={(v) => setN('batas_peringatan', v)} big={false} /></Field>
            <Field label="Tanggal terima maks. mundur (hari)"><Input value={String(p.maks_hari_mundur)} onChange={(v) => setN('maks_hari_mundur', Math.min(31, Math.max(0, parseInt(v.replace(/\D/g, '') || '0', 10))))} inputMode="numeric" /></Field>
            <Field label="Batas penarikan tanpa persetujuan"><MoneyInput value={p.batas_tarik_persetujuan} onChange={(v) => setN('batas_tarik_persetujuan', v)} big={false} /></Field>
          </div>
        </Card>
      </div>
    </div>
  );
}

/* ------------------ Tutup buku tahunan ------------------ */
export function TutupBukuPage() {
  const ta = useData(() => getTahunAktif(), []);
  const rekap = useData(async () => (ta.data ? rpc<{ kelas_nama: string; jumlah_nasabah: number; saldo_akhir: number; setor: number; tarik: number }[]>('fn_rekap_kelas', { p_dari: ta.data.mulai, p_sampai: ta.data.selesai }) : []), [ta.data]);
  const [nama, setNama] = useState('');
  const [mulai, setMulai] = useState('');
  const [selesai, setSelesai] = useState('');
  const [ketik, setKetik] = useState('');
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState(false);

  useEffect(() => {
    if (!ta.data) return;
    const y = Number(ta.data.selesai.slice(0, 4));
    setNama(`${y}/${y + 1}`);
    setMulai(`${y}-07-01`);
    setSelesai(`${y + 1}-06-30`);
  }, [ta.data]);

  const proses = async () => {
    if (!ta.data) return;
    setBusy(true);
    try {
      await rpc('fn_tutup_tahun', { p_tahun: ta.data.id, p_baru_nama: nama, p_mulai: mulai, p_selesai: selesai });
      toast.success('Tutup buku berhasil. Tahun ajaran baru aktif.');
      setOk(true);
      ta.reload();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  if (ta.loading && !ta.data) return <Loading />;
  return (
    <>
      <PageHead title="Tutup Buku Tahunan" desc="Akhiri tahun ajaran: periode dikunci, saldo dibawa ke tahun baru, kelas disalin." />
      {ok ? <Alert tone="success">Tutup buku selesai. Lanjutkan dengan <a href="#/naik-kelas">Naik Kelas / Kelulusan</a> untuk memindahkan siswa ke kelas berikutnya, lalu cetak <a href="#/laporan">Laporan Tutup Buku</a>.</Alert> : null}
      {!ta.data ? <Alert tone="warn">Tidak ada tahun ajaran aktif. Buat di menu Kelas & Tahun Ajaran.</Alert> : (
        <div className="grid grid-2 mt-2">
          <Card title={`Tahun ajaran aktif: ${ta.data.nama}`}>
            <div className="small muted mb-2">{tanggal(ta.data.mulai)} – {tanggal(ta.data.selesai)}</div>
            {rekap.data?.length ? (
              <table className="table">
                <thead><tr><th>Kelas</th><th className="num">Siswa</th><th className="num">Saldo</th></tr></thead>
                <tbody>{rekap.data.map((r) => <tr key={r.kelas_nama}><td>{r.kelas_nama}</td><td className="num">{r.jumlah_nasabah}</td><td className="num">{rupiah(r.saldo_akhir)}</td></tr>)}</tbody>
                <tfoot><tr><td>Total</td><td className="num">{rekap.data.reduce((a, r) => a + r.jumlah_nasabah, 0)}</td><td className="num">{rupiah(rekap.data.reduce((a, r) => a + Number(r.saldo_akhir), 0))}</td></tr></tfoot>
              </table>
            ) : <Empty text="Belum ada data" />}
          </Card>
          <Card title="Proses tutup buku">
            <div className="stack">
              <Alert tone="warn">
                Yang terjadi: (1) transaksi sampai {tanggal(ta.data.selesai < isoDate() ? ta.data.selesai : isoDate())} dikunci, (2) tahun ajaran baru dibuat & diaktifkan, (3) kelas disalin dan siswa aktif dipindahkan ke kelas dengan kode sama.
                Saldo siswa <b>tidak berubah</b>. Lakukan di akhir hari setelah tutup kas. Proses ini tidak dapat dibatalkan.
              </Alert>
              <Field label="Nama tahun ajaran baru"><Input value={nama} onChange={setNama} id="tb-nama" /></Field>
              <div className="form-grid">
                <Field label="Mulai"><Input type="date" value={mulai} onChange={setMulai} /></Field>
                <Field label="Selesai"><Input type="date" value={selesai} onChange={setSelesai} /></Field>
              </div>
              <Field label='Ketik "TUTUP BUKU" untuk konfirmasi'><Input value={ketik} onChange={setKetik} id="tb-konfirmasi" /></Field>
              <Button variant="danger" icon="lock" disabled={ketik.trim().toUpperCase() !== 'TUTUP BUKU' || !nama || !mulai || !selesai} loading={busy} onClick={() => void proses()} id="tb-proses">Tutup buku {ta.data.nama}</Button>
            </div>
          </Card>
        </div>
      )}
    </>
  );
}

/* ------------------ Audit log ------------------ */
interface Audit { id: number; user_nama: string | null; aksi: string; tabel: string; rec_id: string | null; data_lama: Record<string, unknown> | null; data_baru: Record<string, unknown> | null; waktu: string }
const AKSI: Record<string, string> = { INSERT: 'Tambah', UPDATE: 'Ubah', DELETE: 'Hapus' };

export function AuditPage() {
  const [tabel, setTabel] = useState('');
  const [hal, setHal] = useState(0);
  const [detail, setDetail] = useState<Audit | null>(null);
  const list = useData(() => {
    let b = supabase.from('audit_log').select('*', { count: 'exact' });
    if (tabel) b = b.eq('tabel', tabel);
    return runCount<Audit[]>(b.order('waktu', { ascending: false }).range(hal * 50, hal * 50 + 49));
  }, [tabel, hal]);
  const ringkas = (a: Audit) => {
    if (a.aksi === 'UPDATE' && a.data_lama && a.data_baru) {
      const ch = Object.keys(a.data_baru).filter((k) => JSON.stringify(a.data_baru?.[k]) !== JSON.stringify(a.data_lama?.[k]) && !['updated_at'].includes(k));
      return ch.slice(0, 4).map((k) => `${k}: ${String(a.data_lama?.[k] ?? '-')} → ${String(a.data_baru?.[k] ?? '-')}`).join('; ');
    }
    const d = a.data_baru || a.data_lama || {};
    return String(d.no_bukti || d.nama || d.no_rekening || d.tanggal || d.pin || '');
  };
  const total = list.data?.count ?? 0;
  return (
    <>
      <PageHead title="Audit Log" desc="Jejak siapa melakukan apa dan kapan." actions={<Select value={tabel} onChange={(v) => { setTabel(v); setHal(0); }} placeholder="Semua tabel" options={['transaksi', 'nasabah', 'rekening', 'kelas', 'tahun_ajaran', 'profiles', 'sekolah', 'tutup_kas', 'kas_bank', 'pembagian_buku'].map((t) => ({ value: t, label: t }))} />} />
      <Card noBody>
        {list.loading && !list.data ? <Loading /> : null}
        {list.data && !list.data.data.length ? <Empty text="Belum ada catatan" /> : null}
        {list.data?.data.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Waktu</th><th>Pengguna</th><th>Aksi</th><th>Tabel</th><th>Ringkasan</th></tr></thead>
              <tbody>
                {list.data.data.map((a) => (
                  <tr key={a.id} className="clickable" onClick={() => setDetail(a)}>
                    <td className="nowrap small">{tanggalWaktu(a.waktu)}</td>
                    <td className="small">{a.user_nama || '(sistem)'}</td>
                    <td><Badge tone={a.aksi === 'DELETE' ? 'red' : a.aksi === 'INSERT' ? 'green' : 'sky'}>{AKSI[a.aksi] || a.aksi}</Badge></td>
                    <td className="mono small">{a.tabel}</td>
                    <td className="small" style={{ maxWidth: 480, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ringkas(a)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <div className="card-foot row between">
          <span className="small muted">{angka(total)} catatan</span>
          <div className="row">
            <Button size="sm" variant="secondary" disabled={hal === 0} onClick={() => setHal(hal - 1)}>Sebelumnya</Button>
            <Button size="sm" variant="secondary" disabled={(hal + 1) * 50 >= total} onClick={() => setHal(hal + 1)}>Berikutnya</Button>
          </div>
        </div>
      </Card>
      <Modal open={!!detail} onClose={() => setDetail(null)} size="lg" title={detail ? `${AKSI[detail.aksi] || detail.aksi} · ${detail.tabel}` : ''}>
        {detail ? (
          <div className="grid grid-2">
            <div><div className="small bold mb-1">Sebelum</div><pre className="small" style={{ whiteSpace: 'pre-wrap', background: 'var(--bg)', padding: 12, borderRadius: 10, maxHeight: 400, overflow: 'auto' }}>{detail.data_lama ? JSON.stringify(detail.data_lama, null, 2) : '-'}</pre></div>
            <div><div className="small bold mb-1">Sesudah</div><pre className="small" style={{ whiteSpace: 'pre-wrap', background: 'var(--bg)', padding: 12, borderRadius: 10, maxHeight: 400, overflow: 'auto' }}>{detail.data_baru ? JSON.stringify(detail.data_baru, null, 2) : '-'}</pre></div>
          </div>
        ) : null}
      </Modal>
    </>
  );
}

/* ------------------ Backup ------------------ */
const TABEL_BACKUP = ['sekolah', 'tahun_ajaran', 'kelas', 'v_nasabah', 'v_transaksi', 'tutup_kas', 'kas_bank', 'pembagian_buku', 'profiles'];

interface KunciBackup { id: string; petunjuk: string; dibuat: string; dicabut: boolean; dipakai_terakhir: string | null }
interface LogBackup { id: number; waktu: string; status: 'diambil' | 'tersimpan' | 'gagal' | 'ditolak'; ukuran_kb: number | null; nama_file: string | null; pesan: string | null }

async function salinTeks(t: string, pesan: string) {
  try {
    await navigator.clipboard.writeText(t);
    toast.success(pesan);
  } catch {
    toast.error('Gagal menyalin otomatis. Blok teks lalu salin manual (Ctrl+C).');
  }
}

function urlScript(): string {
  const base = (import.meta.env.BASE_URL as string | undefined) || '/';
  return base.replace(/\/?$/, '/') + 'apps-script/BackupMiniBank.gs';
}

function BackupGDrive() {
  const kunci = useData(() => run<KunciBackup | null>(supabase.from('backup_kunci').select('id,petunjuk,dibuat,dicabut,dipakai_terakhir').eq('dicabut', false).maybeSingle()), []);
  const log = useData(() => run<LogBackup[]>(supabase.from('backup_log').select('*').order('waktu', { ascending: false }).limit(20)), [kunci.data]);
  const [kodeBaru, setKodeBaru] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const terakhir = (log.data || []).find((l) => l.status === 'tersimpan');
  const hariSejak = terakhir ? Math.floor((Date.now() - new Date(terakhir.waktu).getTime()) / 86400000) : null;

  const konfig = (kode: string) =>
    `  SUPABASE_URL: '${SUPABASE_URL}',\n  SUPABASE_ANON_KEY: '${SUPABASE_ANON_KEY}',\n  KODE_BACKUP: '${kode}',`;

  const buat = async () => {
    if (kunci.data) {
      const r = await confirmDialog({ title: 'Ganti kode backup', message: 'Kode lama langsung tidak berlaku. Setelah ini, perbarui KODE_BACKUP di Apps Script dengan kode baru.', okText: 'Buat kode baru' });
      if (!r.ok) return;
    }
    setBusy(true);
    try {
      setKodeBaru(await rpc<string>('fn_buat_kunci_backup'));
      kunci.reload();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const cabut = async () => {
    const r = await confirmDialog({ title: 'Cabut kode backup', message: 'Backup otomatis ke Google Drive akan berhenti sampai dibuat kode baru. Lanjutkan?', danger: true, okText: 'Cabut kode' });
    if (!r.ok) return;
    try {
      await rpc('fn_cabut_kunci_backup');
      toast.success('Kode backup dicabut');
      kunci.reload();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const salinScript = async (kode: string) => {
    try {
      const res = await fetch(urlScript());
      if (!res.ok) throw new Error('File script tidak ditemukan');
      let src = await res.text();
      src = src
        .replace(/  SUPABASE_URL: '[^']*',/, `  SUPABASE_URL: '${SUPABASE_URL}',`)
        .replace(/  SUPABASE_ANON_KEY: '[^']*',/, `  SUPABASE_ANON_KEY: '${SUPABASE_ANON_KEY}',`)
        .replace(/  KODE_BACKUP: '[^']*',/, `  KODE_BACKUP: '${kode}',`);
      await salinTeks(src, 'Seluruh script (konfigurasi sudah terisi) disalin. Tempel di editor Apps Script.');
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const tone: Record<LogBackup['status'], 'green' | 'red' | 'gray' | 'sky'> = { tersimpan: 'green', gagal: 'red', ditolak: 'red', diambil: 'sky' };
  const label: Record<LogBackup['status'], string> = { tersimpan: 'Tersimpan di Drive', gagal: 'Gagal', ditolak: 'Kode ditolak', diambil: 'Data diambil' };

  return (
    <>
      <Card title="Backup otomatis ke Google Drive (gratis)" className="mt-3" actions={kunci.data ? <Badge tone="green">Kode aktif …{kunci.data.petunjuk}</Badge> : <Badge tone="gray">Belum aktif</Badge>}>
        <div className="grid grid-2">
          <div className="stack">
            {hariSejak !== null && hariSejak > 8 ? <Alert tone="warn">Backup terakhir berhasil <b>{hariSejak} hari lalu</b>. Periksa Apps Script (mungkin kode diganti atau jadwal terhapus).</Alert> : null}
            {terakhir ? <Alert tone="success">Backup terakhir tersimpan {tanggalWaktu(terakhir.waktu)}{terakhir.nama_file ? ` · ${terakhir.nama_file}` : ''}.</Alert> : null}
            <div className="small">
              Backup dibuat oleh <b>Google Apps Script</b> di akun Gmail sekolah, lalu disimpan ke folder Google Drive sekolah sesuai jadwal.
              <b> Password Gmail tidak pernah dimasukkan ke aplikasi ini.</b> Script memakai <b>kode backup</b> yang hanya bisa membaca data untuk backup, dan bisa dicabut kapan saja.
            </div>
            {kunci.data ? (
              <dl className="kv">
                <dt>Kode aktif</dt><dd className="mono">mbpb-…{kunci.data.petunjuk}</dd>
                <dt>Dibuat</dt><dd>{tanggalWaktu(kunci.data.dibuat)}</dd>
                <dt>Terakhir dipakai</dt><dd>{kunci.data.dipakai_terakhir ? tanggalWaktu(kunci.data.dipakai_terakhir) : 'belum pernah'}</dd>
              </dl>
            ) : null}
            <div className="row">
              <Button icon="key" loading={busy} onClick={() => void buat()} id="btn-buat-kode">{kunci.data ? 'Ganti kode backup' : 'Buat kode backup'}</Button>
              {kunci.data ? <Button variant="ghost" icon="lock" onClick={() => void cabut()} id="btn-cabut-kode">Cabut kode</Button> : null}
              <a className="btn btn-secondary" href={urlScript()} download="BackupMiniBank.gs"><Icon name="download" /> Unduh file Apps Script</a>
            </div>
          </div>
          <div>
            <div className="small bold mb-1">Langkah pemasangan (sekali saja, ±10 menit)</div>
            <ol className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
              <li>Klik <b>Buat kode backup</b>, lalu <b>Salin seluruh script</b> (konfigurasi otomatis terisi).</li>
              <li>Masuk ke <a href="https://script.google.com" target="_blank" rel="noreferrer">script.google.com</a> dengan <b>akun Gmail sekolah</b> → <b>Proyek baru</b>.</li>
              <li>Hapus isi editor, <b>tempel</b> script, beri nama proyek "Backup Mini Bank", klik 💾 Simpan.</li>
              <li>Ikon ⚙ <b>Setelan project</b> → Zona waktu: <b>(GMT+08:00) Makassar</b>.</li>
              <li>Di daftar fungsi pilih <b>ujiKoneksi</b> → ▶ <b>Jalankan</b> → <b>Tinjau izin</b> → pilih akun sekolah → "Lanjutan" → "Buka Backup Mini Bank (tidak aman)" → <b>Izinkan</b>. (Peringatan ini normal untuk script buatan sendiri.)</li>
              <li>Pastikan log menampilkan <b>Koneksi BERHASIL</b>.</li>
              <li>Pilih <b>pasangJadwal</b> → ▶ Jalankan. Selesai. Coba juga <b>backupSekarang</b> sekali, lalu cek folder <i>Backup Mini Bank PAUD Babussalam</i> di Google Drive.</li>
            </ol>
            <div className="xs muted mt-1">Jadwal bawaan: tiap Jumat jam 20.00, menyimpan 12 backup terakhir. Ubah di bagian KONFIGURASI script, lalu jalankan pasangJadwal lagi.</div>
          </div>
        </div>
      </Card>
      <Card noBody title="Riwayat backup otomatis" className="mt-2">
        {log.data && !log.data.length ? <Empty text="Belum ada backup otomatis" icon="database" /> : null}
        {log.data?.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Waktu</th><th>Status</th><th>File</th><th>Keterangan</th></tr></thead>
              <tbody>
                {log.data.map((l) => (
                  <tr key={l.id}>
                    <td className="nowrap small">{tanggalWaktu(l.waktu)}</td>
                    <td><Badge tone={tone[l.status]}>{label[l.status]}</Badge></td>
                    <td className="small mono">{l.nama_file || (l.ukuran_kb !== null ? `${l.ukuran_kb} KB` : '-')}</td>
                    <td className="small">{l.pesan || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Card>
      <Modal
        open={!!kodeBaru}
        onClose={() => setKodeBaru(null)}
        size="lg"
        title="Kode backup baru"
        closeOnBackdrop={false}
        footer={
          <>
            <Button variant="secondary" onClick={() => kodeBaru && void salinTeks(konfig(kodeBaru), 'Bagian KONFIGURASI disalin')}>Salin konfigurasi saja</Button>
            <Button icon="file" onClick={() => kodeBaru && void salinScript(kodeBaru)} id="btn-salin-script">Salin seluruh script</Button>
            <Button variant="ghost" onClick={() => setKodeBaru(null)}>Selesai</Button>
          </>
        }
      >
        {kodeBaru ? (
          <div className="stack">
            <Alert tone="warn">Kode ini <b>hanya ditampilkan sekali</b>. Salin sekarang. Jangan dibagikan ke siapa pun selain yang memasang script.</Alert>
            <Field label="Kode backup">
              <div className="row nowrap-row">
                <code className="mono grow" style={{ background: 'var(--bg)', padding: '10px 12px', borderRadius: 10, wordBreak: 'break-all' }} id="kode-backup">{kodeBaru}</code>
                <Button variant="secondary" icon="file" onClick={() => void salinTeks(kodeBaru, 'Kode backup disalin')}>Salin</Button>
              </div>
            </Field>
            <Field label="Bagian KONFIGURASI untuk Apps Script">
              <pre className="small" style={{ background: 'var(--bg)', padding: 12, borderRadius: 10, whiteSpace: 'pre-wrap', wordBreak: 'break-all', margin: 0 }}>{konfig(kodeBaru)}</pre>
            </Field>
            {!SUPABASE_URL ? <Alert tone="error">Alamat Supabase belum terbaca dari pengaturan aplikasi (.env). Isi SUPABASE_URL dan SUPABASE_ANON_KEY di script secara manual.</Alert> : null}
          </div>
        ) : null}
      </Modal>
    </>
  );
}

/* ------------------ Data contoh (dummy) ------------------ */
interface StatusContoh { nasabah: number; transaksi: number; nasabah_asli: number; tutup_kas_lain: number; kas_bank_lain: number }

function DataContoh() {
  const st = useData(() => rpc<StatusContoh>('fn_status_data_contoh'), []);
  const [busy, setBusy] = useState(false);
  const s = st.data;
  const ada = !!s && s.nasabah > 0;

  const isi = async () => {
    const r = await confirmDialog({
      title: 'Isi data contoh?',
      message: 'Akan dibuat 20 siswa contoh (NIS diawali DM-) di kelas KB, TK A, TK B beserta transaksi setoran ±6 minggu terakhir, setor bank dan tutup kas mingguan. Semua bisa dihapus sekali klik nanti.',
      okText: 'Isi data contoh',
    });
    if (!r.ok) return;
    setBusy(true);
    try {
      const h = await rpc<{ nasabah: number; transaksi: number; contoh_portal: { no_rekening: string; pin_awal: string } }>('fn_isi_data_contoh');
      toast.success(`Data contoh dibuat: ${h.nasabah} siswa, ${angka(h.transaksi)} transaksi. Coba portal: ${h.contoh_portal.no_rekening} / PIN ${h.contoh_portal.pin_awal}`);
      st.reload();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const hapus = async () => {
    if (!s) return;
    const adaKasLain = s.tutup_kas_lain > 0 || s.kas_bank_lain > 0;
    const r = await confirmDialog({
      title: 'Hapus semua data contoh?',
      danger: true,
      okText: 'Hapus data contoh',
      message: (
        <div className="stack" style={{ gap: 8 }}>
          <div>{s.nasabah} siswa contoh dan {angka(s.transaksi)} transaksinya (termasuk transaksi uji coba Anda pada siswa contoh) akan dihapus permanen. Data siswa asli tidak disentuh.</div>
          {adaKasLain ? (
            <Alert tone="warn">Ada {s.tutup_kas_lain} catatan tutup kas dan {s.kas_bank_lain} catatan kas bank yang Anda buat sendiri. Bila semuanya hasil uji coba, ketik <b>KAS</b> di bawah agar ikut dihapus (angkanya ikut terhitung dari data contoh). Kosongkan bila sudah ada catatan kas asli.</Alert>
          ) : null}
        </div>
      ),
      input: adaKasLain ? { label: 'Ketik KAS untuk ikut menghapus semua tutup kas & kas bank (opsional)', placeholder: '' } : undefined,
    });
    if (!r.ok) return;
    setBusy(true);
    try {
      const h = await rpc<{ nasabah: number; transaksi: number; tutup_kas: number; kas_bank: number }>('fn_hapus_data_contoh', { p_hapus_kas: r.value.trim().toUpperCase() === 'KAS' });
      toast.success(`Terhapus: ${h.nasabah} siswa, ${angka(h.transaksi)} transaksi, ${h.tutup_kas} tutup kas, ${h.kas_bank} kas bank.`);
      st.reload();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Data contoh (dummy) untuk latihan" className="mt-3">
      {st.loading && !s ? <Loading /> : st.error ? <Alert tone="error">{st.error}</Alert> : s ? (
        <div className="stack">
          {ada ? (
            <Alert tone="warn">Data contoh <b>sedang aktif</b>: {s.nasabah} siswa (NIS diawali DM-) dengan {angka(s.transaksi)} transaksi. Hapus sebelum mulai memakai data asli.</Alert>
          ) : (
            <div className="small muted">Isi data contoh untuk mencoba semua fitur (scan, setoran, laporan, cetak, portal orang tua) sebelum data asli dimasukkan. Data contoh ditandai dan bisa dihapus sekali klik tanpa menyentuh data asli.</div>
          )}
          <div className="row">
            {ada ? (
              <Button variant="danger" icon="trash" loading={busy} onClick={() => void hapus()} id="btn-hapus-contoh">Hapus data contoh</Button>
            ) : (
              <Button icon="database" loading={busy} onClick={() => void isi()} id="btn-isi-contoh">Isi data contoh</Button>
            )}
          </div>
        </div>
      ) : null}
    </Card>
  );
}

export function BackupPage() {
  const { profile } = useAuth();
  const [busy, setBusy] = useState(false);
  const [sertakanAudit, setSertakanAudit] = useState(false);
  const [status, setStatus] = useState('');

  const ambil = async () => {
    const out: Record<string, Record<string, unknown>[]> = {};
    for (const t of [...TABEL_BACKUP, ...(sertakanAudit ? ['audit_log'] : [])]) {
      setStatus(`Mengambil ${t}…`);
      out[t] = await ambilSemua<Record<string, unknown>>((a, b) => supabase.from(t).select('*').range(a, b), 200000);
    }
    setStatus('');
    return out;
  };

  const excel = async () => {
    setBusy(true);
    try {
      const data = await ambil();
      const sheets = Object.entries(data).map(([name, rows]) => {
        const header = rows.length ? Object.keys(rows[0]) : ['(kosong)'];
        const toCell = (v: unknown): Cell => (v === null || v === undefined ? '' : typeof v === 'number' ? v : typeof v === 'object' ? JSON.stringify(v) : String(v));
        return { name, header, rows: rows.map((r) => header.map((h) => toCell(r[h]))) };
      });
      unduhXlsx(`Backup-MiniBank-${isoDate()}`, sheets);
      toast.success('Backup Excel diunduh');
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const json = async () => {
    setBusy(true);
    try {
      const data = await ambil();
      unduh(new Blob([JSON.stringify({ dibuat: new Date().toISOString(), aplikasi: 'minibank-paud-babussalam', data }, null, 1)], { type: 'application/json' }), `Backup-MiniBank-${isoDate()}.json`);
      toast.success('Backup JSON diunduh');
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHead title="Backup Data" desc="Backup otomatis ke Google Drive, atau unduh salinan manual kapan saja." />
      <div className="grid grid-2">
        <Card title="Unduh backup manual">
          <div className="stack">
            <Checkbox checked={sertakanAudit} onChange={setSertakanAudit} label="Sertakan audit log" />
            <div className="row">
              <Button icon="sheet" loading={busy} onClick={() => void excel()} id="btn-backup-excel">Backup ke Excel</Button>
              <Button variant="secondary" icon="download" loading={busy} onClick={() => void json()} id="btn-backup-json">Backup ke JSON</Button>
            </div>
            {status ? <div className="small muted">{status}</div> : null}
          </div>
        </Card>
        <Card title="Lapisan cadangan yang disarankan">
          <ol className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
            <li><b>Otomatis mingguan ke Google Drive</b> (di bawah) — gratis.</li>
            <li><b>Unduh manual</b> tiap akhir bulan, simpan di flashdisk / laptop sekolah.</li>
            <li>Opsional: paket Supabase Pro memiliki backup harian bawaan untuk pemulihan penuh.</li>
          </ol>
        </Card>
      </div>
      {profile?.peran === 'super_admin' ? <BackupGDrive /> : null}
      {profile?.peran === 'super_admin' ? <DataContoh /> : null}
    </>
  );
}
