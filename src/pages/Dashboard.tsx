import { rpc } from '../lib/api';
import { supabase } from '../lib/supabase';
import { useData } from '../lib/useData';
import { useAuth } from '../lib/auth';
import { rupiah, angka, tanggalHari, jam, BULAN_PENDEK } from '../lib/format';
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
        desc={tanggalHari(new Date())}
        actions={ops ? (
          <>
            <Link to="/transaksi?mode=setor" className="btn btn-success"><Icon name="in" /> Setoran</Link>
            <Link to="/transaksi?mode=tarik" className="btn btn-danger"><Icon name="out" /> Penarikan</Link>
            <Link to="/kolektif" className="btn btn-secondary"><Icon name="layers" /> Kolektif</Link>
          </>
        ) : null}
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
          {data.menunggu > 0 ? (
            <Alert tone="warn">
              Ada <b>{data.menunggu}</b> penarikan menunggu persetujuan. <Link to="/persetujuan">Lihat sekarang →</Link>
            </Alert>
          ) : null}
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
