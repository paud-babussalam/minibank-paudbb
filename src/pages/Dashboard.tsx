import { ambilSemua, getKelas, rpc } from '../lib/api';
import { supabase } from '../lib/supabase';
import { useData } from '../lib/useData';
import { useAuth } from '../lib/auth';
import { rupiah, angka, tanggalHari, jam, isoDate, BULAN_PENDEK } from '../lib/format';
import { usePemberitahuan } from '../components/Layout';
import { judulTutupKas } from '../lib/periodeKas';
import { JENIS_LABEL, type JenisTrx, type StatusTrx } from '../lib/types';
import { Link } from '../lib/router';
import { Alert, Badge, Card, Empty, Loading, PageHead, Stat } from '../components/ui';
import { LineChart, BarList } from '../components/charts';
import { Icon } from '../components/Icon';

interface Dash {
  hari_ini: string;
  total_saldo: number;
  setor_hari_ini: number;
  tarik_hari_ini: number;
  trx_hari_ini: number;
  nasabah_aktif: number;
  nasabah_total: number;
  menunggu: number;
  kas_ditutup: boolean;
  kas_tangan: number;
  arus: { tanggal: string; setor: number; tarik: number }[];
  per_kelas: { kelas: string; saldo: number; jumlah: number }[];
  terakhir: { id: string; no_bukti: string; waktu: string; jenis: JenisTrx; debit: number; kredit: number; status: StatusTrx; nasabah_nama: string; kelas_nama: string | null; petugas_nama: string | null }[];
  top_penabung: { nama: string; kelas_nama: string | null; saldo: number }[];
}

/** Kartu "tugas hari ini" yang bisa diklik + tombol besar */
function TugasHariIni({ menunggu }: { menunggu: number }) {
  const { profile, sekolah } = useAuth();
  const p = sekolah.pengaturan;
  const ops = profile?.peran === 'super_admin' || profile?.peran === 'petugas';
  const notif = usePemberitahuan();
  const hari = isoDate();
  const modeTulis = p.fitur.cetak_buku && p.mode_buku !== 'cetak';
  const info = useData(async () => {
    if (!ops) return null;
    const [kelas, setor, belumTulis] = await Promise.all([
      getKelas(),
      ambilSemua<{ kelas_id: string | null }>((a, b) => supabase.from('transaksi').select('kelas_id').eq('tanggal', hari).eq('status', 'sukses').eq('jenis', 'setor').range(a, b), 20000),
      modeTulis ? ambilSemua<{ rekening_id: string }>((a, b) => supabase.from('transaksi').select('rekening_id').eq('status', 'sukses').eq('dicetak', false).range(a, b), 100000) : Promise.resolve([]),
    ]);
    const sudah = new Set(setor.map((x) => x.kelas_id));
    return { kelas: kelas.length, belumSetor: kelas.filter((k) => !sudah.has(k.id)).map((k) => k.nama), bukuBelum: new Set(belumTulis.map((x) => x.rekening_id)).size };
  }, [ops, hari, modeTulis]);

  const akhir = notif.akhirBerikut;
  const sisaHari = akhir ? Math.round((new Date(akhir + 'T00:00:00').getTime() - new Date(hari + 'T00:00:00').getTime()) / 86400000) : null;
  const d = info.data;
  const kartu: { id: string; label: string; nilai: string; aksi: string; to: string; icon: Parameters<typeof Icon>[0]['name']; tone: string; sorot?: boolean }[] = [];
  if (ops && d && d.kelas) {
    kartu.push(d.belumSetor.length
      ? { id: 'kelas', label: 'Kelas belum setor hari ini', nilai: d.belumSetor.slice(0, 2).join(', ') + (d.belumSetor.length > 2 ? ` +${d.belumSetor.length - 2}` : ''), aksi: 'Buka setoran kolektif →', to: '/kolektif', icon: 'layers', tone: 'tone-primary' }
      : { id: 'kelas', label: 'Setoran hari ini', nilai: 'Semua kelas ✓', aksi: 'Lihat riwayat →', to: '/riwayat', icon: 'layers', tone: 'tone-green' });
  }
  if (ops && modeTulis && d) kartu.push({ id: 'buku', label: 'Buku belum ditulis', nilai: d.bukuBelum ? `${d.bukuBelum} siswa` : 'Lengkap ✓', aksi: d.bukuBelum ? 'Lihat daftar →' : 'Buka buku tabungan →', to: '/cetak-buku', icon: 'book', tone: d.bukuBelum ? 'tone-gold' : 'tone-green' });
  if (p.fitur.persetujuan) kartu.push({ id: 'tarik', label: 'Penarikan menunggu', nilai: menunggu ? `${menunggu} pengajuan` : 'Tidak ada', aksi: menunggu ? 'Proses sekarang →' : 'Buka persetujuan →', to: '/persetujuan', icon: 'out', tone: menunggu ? 'tone-red' : 'tone-sky' });
  if (p.mode_tutup_kas === 'periode' && p.periode_tutup_kas !== 'bebas') {
    kartu.push(notif.jatuhTempo
      ? { id: 'kas', label: judulTutupKas(p), nilai: 'Sudah waktunya', aksi: 'Tutup kas sekarang →', to: '/tutup-kas', icon: 'lock', tone: 'tone-gold', sorot: true }
      : { id: 'kas', label: judulTutupKas(p), nilai: akhir ? tanggalHari(akhir).split(' ').slice(0, 3).join(' ') : '-', aksi: sisaHari === 0 ? 'Hari ini →' : sisaHari ? `${sisaHari} hari lagi →` : 'Buka tutup kas →', to: '/tutup-kas', icon: 'lock', tone: 'tone-primary', sorot: true });
  } else {
    kartu.push({ id: 'kas', label: 'Tutup kas harian', nilai: 'Hari ini', aksi: 'Buka tutup kas →', to: '/tutup-kas', icon: 'lock', tone: 'tone-primary', sorot: true });
  }

  return (
    <div className="stack" style={{ gap: 14 }} id="tugas-hari-ini">
      <div className="tugas-grid">
        {kartu.map((k) => (
          <Link key={k.id} to={k.to} className={'tugas-kartu' + (k.sorot ? ' sorot' : '')} id={'tugas-' + k.id}>
            <span className={'stat-ico ' + k.tone} style={{ width: 38, height: 38, borderRadius: 11 }}><Icon name={k.icon} size={18} /></span>
            <span className="xs muted">{k.label}</span>
            <span className="tugas-nilai">{k.nilai}</span>
            <span className="xs tugas-aksi">{k.aksi}</span>
          </Link>
        ))}
      </div>
      {ops ? (
        <div className="aksi-besar">
          <Link to="/scan" className="btn btn-lg aksi-utama" id="aksi-scan"><Icon name="scan" size={22} /> Scan buku &amp; setor</Link>
          <Link to="/kolektif" className="btn btn-secondary btn-lg"><Icon name="layers" size={22} /> Setoran satu kelas</Link>
          <Link to="/transaksi?mode=tarik" className="btn btn-secondary btn-lg"><Icon name="out" size={22} /> Penarikan</Link>
        </div>
      ) : null}
    </div>
  );
}

export function DashboardPage() {
  const { profile } = useAuth();
  const { data, loading, error } = useData(() => rpc<Dash>('fn_dashboard'), []);
  const ops = profile?.peran === 'super_admin' || profile?.peran === 'petugas';
  const backup = useData(async () => {
    if (profile?.peran !== 'super_admin') return null;
    const { data: k } = await supabase.from('backup_kunci').select('id').eq('dicabut', false).maybeSingle();
    if (!k) return { aktif: false, hari: null as number | null };
    const { data: l } = await supabase.from('backup_log').select('waktu').eq('status', 'tersimpan').order('waktu', { ascending: false }).limit(1).maybeSingle();
    const w = (l as { waktu: string } | null)?.waktu;
    return { aktif: true, hari: w ? Math.floor((Date.now() - new Date(w).getTime()) / 86400000) : null };
  }, [profile?.peran]);

  const contoh = useData(async () => {
    if (profile?.peran !== 'super_admin') return 0;
    return (await rpc<{ nasabah: number }>('fn_status_data_contoh')).nasabah;
  }, [profile?.peran]);

  return (
    <>
      <PageHead
        title={`Assalamu'alaikum, ${profile?.nama?.split(' ')[0] ?? ''}`}
        desc={`${tanggalHari(new Date())}${ops ? ' · ini yang perlu dikerjakan hari ini' : ''}`}
      />
      {contoh.data ? (
        <div style={{ marginBottom: 14 }}>
          <Alert tone="warn">Data contoh sedang aktif ({contoh.data} siswa, NIS diawali DM-). Hapus di <Link to="/backup">Backup Data → Data contoh</Link> sebelum memasukkan data asli.</Alert>
        </div>
      ) : null}
      {error ? <Alert tone="error">{error}</Alert> : null}
      {loading && !data ? <Loading /> : null}
      {data ? (
        <div className="stack" style={{ gap: 18 }}>
          <TugasHariIni menunggu={data.menunggu} />
          {backup.data && backup.data.aktif && (backup.data.hari === null || backup.data.hari > 8) ? (
            <Alert tone="warn">
              {backup.data.hari === null ? 'Backup otomatis ke Google Drive belum pernah berhasil.' : `Backup otomatis terakhir berhasil ${backup.data.hari} hari lalu.`} <Link to="/backup">Periksa backup →</Link>
            </Alert>
          ) : null}
          {data.kas_ditutup ? <Alert tone="info">Kas hari ini sudah ditutup. Transaksi baru tidak dapat dicatat sampai kas dibuka kembali.</Alert> : null}
          <div className="grid grid-4">
            <Stat label="Total Saldo Tabungan" value={rupiah(data.total_saldo)} icon="wallet" tone="primary" sub={`Kas di tangan ${rupiah(data.kas_tangan)}`} />
            <Stat label="Setoran Hari Ini" value={rupiah(data.setor_hari_ini)} icon="in" tone="green" sub={`${angka(data.trx_hari_ini)} transaksi hari ini`} />
            <Stat label="Penarikan Hari Ini" value={rupiah(data.tarik_hari_ini)} icon="out" tone="red" />
            <Stat label="Nasabah Aktif" value={angka(data.nasabah_aktif)} icon="users" tone="gold" sub={`dari ${angka(data.nasabah_total)} terdaftar`} />
          </div>
          <div className="grid grid-21">
            <Card title="Arus kas 30 hari terakhir">
              <LineChart
                labels={data.arus.map((a) => {
                  const d = new Date(a.tanggal + 'T00:00:00');
                  return `${d.getDate()} ${BULAN_PENDEK[d.getMonth()]}`;
                })}
                series={[
                  { name: 'Setoran', color: '#059669', values: data.arus.map((a) => Number(a.setor)) },
                  { name: 'Penarikan', color: '#E11D48', values: data.arus.map((a) => Number(a.tarik)) },
                ]}
              />
            </Card>
            <Card title="Saldo per kelas">
              {data.per_kelas.length ? (
                <BarList items={data.per_kelas.map((k) => ({ label: k.kelas, value: Number(k.saldo), sub: `${k.jumlah} siswa` }))} />
              ) : (
                <Empty text="Belum ada kelas di tahun ajaran aktif" icon="school" />
              )}
            </Card>
          </div>
          <div className="grid grid-21">
            <Card title="10 transaksi terakhir" actions={<Link to="/riwayat" className="small">Lihat semua →</Link>} noBody>
              {data.terakhir.length ? (
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Waktu</th><th>Nasabah</th><th>Jenis</th><th className="num">Nominal</th></tr></thead>
                    <tbody>
                      {data.terakhir.map((t) => (
                        <tr key={t.id}>
                          <td className="nowrap"><div>{jam(t.waktu)}</div><div className="xs muted">{t.no_bukti}</div></td>
                          <td><div className="bold">{t.nasabah_nama}</div><div className="xs muted">{t.kelas_nama || '-'}</div></td>
                          <td>
                            <Badge tone={t.kredit > 0 ? 'green' : 'red'}>{JENIS_LABEL[t.jenis]}</Badge>{' '}
                            {t.status === 'menunggu' ? <Badge tone="gold">Menunggu</Badge> : t.status === 'ditolak' ? <Badge tone="gray">Ditolak</Badge> : null}
                          </td>
                          <td className={'num bold ' + (t.kredit > 0 ? 'text-green' : 'text-red')}>
                            {t.kredit > 0 ? '+' : '−'}{rupiah(t.kredit > 0 ? t.kredit : t.debit)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <Empty text="Belum ada transaksi" icon="history" />}
            </Card>
            <Card title="Penabung teladan">
              {data.top_penabung.length ? (
                <div className="stack">
                  {data.top_penabung.map((p, i) => (
                    <div key={p.nama + i} className="row nowrap-row">
                      <div className="avatar" style={{ background: i === 0 ? 'var(--gold-50)' : undefined, color: i === 0 ? '#a67c00' : undefined }}>{i + 1}</div>
                      <div className="grow">
                        <div className="bold small">{p.nama}</div>
                        <div className="xs muted">{p.kelas_nama || '-'}</div>
                      </div>
                      <div className="bold small">{rupiah(p.saldo)}</div>
                    </div>
                  ))}
                </div>
              ) : <Empty text="Belum ada data" icon="target" />}
            </Card>
          </div>
        </div>
      ) : null}
    </>
  );
}
