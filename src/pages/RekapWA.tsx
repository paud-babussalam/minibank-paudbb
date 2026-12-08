import { useMemo, useState } from 'react';
import { getKelas, rpc } from '../lib/api';
import { useData } from '../lib/useData';
import { useAuth } from '../lib/auth';
import { rupiah, tanggal, isoDate, tambahHari, waLink } from '../lib/format';
import { toast } from '../lib/toast';
import { Alert, Button, Card, Checkbox, Empty, Field, Input, Loading, PageHead, Select } from '../components/ui';
import { Icon } from '../components/Icon';
import type { RekapRow } from './Amplop';

function senin(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return tambahHari(iso, -((wd + 6) % 7));
}

export function RekapWAPage() {
  const { sekolah } = useAuth();
  const kelas = useData(() => getKelas(), []);
  const hari = isoDate();
  const [kelasId, setKelasId] = useState('');
  const [dari, setDari] = useState(senin(hari));
  const [sampai, setSampai] = useState(hari);
  const [hanyaMenabung, setHanyaMenabung] = useState(true);
  const [tampilSaldo, setTampilSaldo] = useState(false);
  const [panggilan, setPanggilan] = useState(true);
  const data = useData(async () => (dari && sampai ? rpc<(RekapRow & { panggilan?: string })[]>('fn_rekap_nasabah', { p_dari: dari, p_sampai: sampai, p_kelas: kelasId || null, p_status: 'aktif' }) : []), [dari, sampai, kelasId]);
  const namaKelas = kelas.data?.find((k) => k.id === kelasId)?.nama || 'Semua Kelas';

  const baris = useMemo(() => (data.data || []).filter((r) => !hanyaMenabung || Number(r.setor) > 0 || Number(r.tarik) > 0), [data.data, hanyaMenabung]);
  const totalSetor = baris.reduce((a, r) => a + Number(r.setor), 0);
  const nama = (r: RekapRow) => (panggilan ? r.nama.split(' ').slice(0, 2).join(' ') : r.nama);

  const teks = useMemo(() => {
    const lines = [
      `*Rekap Tabungan ${namaKelas}*`,
      `${sekolah.nama}`,
      `Periode: ${tanggal(dari)}${dari !== sampai ? ' – ' + tanggal(sampai) : ''}`,
      '',
      ...baris.map((r, i) => {
        const parts = [`${i + 1}. ${nama(r)}`];
        if (Number(r.setor)) parts.push(`setor ${rupiah(r.setor)}`);
        if (Number(r.tarik)) parts.push(`ambil ${rupiah(r.tarik)}`);
        if (!Number(r.setor) && !Number(r.tarik)) parts.push('belum menabung');
        if (tampilSaldo) parts.push(`saldo ${rupiah(r.saldo_akhir)}`);
        return parts.join(' — ');
      }),
      '',
      `Total setoran: *${rupiah(totalSetor)}* (${baris.filter((r) => Number(r.setor) > 0).length} siswa)`,
      '',
      'Mohon Bapak/Ibu mencocokkan dengan bukti titip. Bila ada setoran yang belum tercatat, silakan hubungi guru dengan menunjukkan bukti titipnya. Terima kasih 🙏',
    ];
    return lines.join('\n');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baris, namaKelas, dari, sampai, tampilSaldo, panggilan, sekolah.nama, totalSetor]);

  const salin = async () => {
    try {
      await navigator.clipboard.writeText(teks);
      toast.success('Teks rekap disalin. Tempel di grup WhatsApp wali murid.');
    } catch {
      toast.error('Gagal menyalin otomatis. Blok teks lalu salin manual.');
    }
  };

  const pesanPribadi = (r: RekapRow) =>
    `Assalamu'alaikum ${r.nama_wali || 'Bapak/Ibu'},\nRekap tabungan ananda *${r.nama}* (${r.no_rekening}) periode ${tanggal(dari)} – ${tanggal(sampai)}:\n` +
    `Setoran: ${rupiah(r.setor)}${Number(r.tarik) ? `\nPengambilan: ${rupiah(r.tarik)}` : ''}\nSaldo per ${tanggal(sampai)}: *${rupiah(r.saldo_akhir)}*\n\nMohon dicocokkan dengan bukti titip. Terima kasih.\n${sekolah.nama}`;

  return (
    <>
      <PageHead title="Rekap WhatsApp untuk Wali" desc="Kirim rekap setoran mingguan ke grup kelas atau ke tiap wali, agar wali ikut mengecek bahwa titipan sudah tercatat." />
      <Card>
        <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
          <Field label="Kelas"><Select value={kelasId} onChange={setKelasId} placeholder="Semua kelas" options={(kelas.data || []).map((k) => ({ value: k.id, label: k.nama }))} id="wa-kelas" /></Field>
          <Field label="Dari"><Input type="date" value={dari} onChange={setDari} /></Field>
          <Field label="Sampai"><Input type="date" value={sampai} onChange={setSampai} /></Field>
        </div>
        <div className="row mt-2">
          <Checkbox checked={hanyaMenabung} onChange={setHanyaMenabung} label="Hanya siswa yang bertransaksi" />
          <Checkbox checked={panggilan} onChange={setPanggilan} label="Nama singkat" />
          <Checkbox checked={tampilSaldo} onChange={setTampilSaldo} label="Tampilkan saldo di pesan grup" />
        </div>
        {tampilSaldo ? <div className="mt-2"><Alert tone="warn">Saldo tiap anak akan terlihat oleh semua anggota grup. Pertimbangkan mengirim saldo lewat pesan pribadi saja (daftar di bawah).</Alert></div> : null}
      </Card>
      {data.loading && !data.data ? <Loading /> : null}
      {data.data ? (
        <div className="grid grid-2 mt-2">
          <Card title="Pesan untuk grup kelas" actions={
            <>
              <Button size="sm" variant="secondary" icon="file" onClick={() => void salin()} id="wa-salin">Salin teks</Button>
              <a className="btn btn-sm btn-success" href={`https://wa.me/?text=${encodeURIComponent(teks)}`} target="_blank" rel="noreferrer" id="wa-buka"><Icon name="whatsapp" /> Buka WhatsApp</a>
            </>
          }>
            <pre id="wa-teks" style={{ whiteSpace: 'pre-wrap', fontFamily: 'var(--font)', fontSize: '0.88rem', background: 'var(--bg)', padding: 14, borderRadius: 12, margin: 0, maxHeight: 460, overflow: 'auto' }}>{teks}</pre>
          </Card>
          <Card noBody title="Kirim pribadi ke tiap wali">
            {!(data.data || []).length ? <Empty text="Tidak ada siswa" /> : (
              <div className="table-wrap" style={{ maxHeight: 520 }}>
                <table className="table">
                  <thead><tr><th>Siswa</th><th className="num">Setor</th><th className="num">Saldo</th><th /></tr></thead>
                  <tbody>
                    {(data.data || []).map((r) => {
                      const link = waLink(r.hp_wali, pesanPribadi(r));
                      return (
                        <tr key={r.nasabah_id}>
                          <td><div className="bold">{r.nama}</div><div className="xs muted">{r.nama_wali || '-'} · {r.hp_wali || 'tanpa HP'}</div></td>
                          <td className="num">{rupiah(r.setor)}</td>
                          <td className="num">{rupiah(r.saldo_akhir)}</td>
                          <td className="right">{link ? <a className="btn btn-sm btn-secondary" href={link} target="_blank" rel="noreferrer"><Icon name="whatsapp" /> Kirim</a> : <span className="xs muted">-</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      ) : null}
    </>
  );
}
