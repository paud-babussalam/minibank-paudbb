import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { rpc, run } from '../lib/api';
import { useData } from '../lib/useData';
import { useAuth } from '../lib/auth';
import { errMsg, rupiah, tanggal } from '../lib/format';
import { toast } from '../lib/toast';
import { aturPosisi, type BarisBuku } from '../print/BukuTabungan';
import { Alert, Button, Empty, Loading } from './ui';
import { Icon } from './Icon';

interface BarisTulis extends BarisBuku { no_bukti: string; dicetak: boolean; keterangan: string | null }
interface Posisi { baris_cetak: number | null; halaman_cetak: number | null }

/** Ambil transaksi yang belum ditulis/dicetak di buku beserta posisi baris berikutnya. */
export async function muatBelumDitulis(rekeningId: string, perHalaman: number) {
  const [pos, rows] = await Promise.all([
    run<Posisi | null>(supabase.from('rekening').select('baris_cetak,halaman_cetak').eq('id', rekeningId).maybeSingle()),
    rpc<BarisTulis[]>('fn_mutasi', { p_rekening: rekeningId, p_dari: '2000-01-01', p_sampai: '2999-12-31' }),
  ]);
  const belum = rows.filter((r) => !r.dicetak);
  const plan = aturPosisi(belum, pos?.halaman_cetak || 1, pos?.baris_cetak || 0, perHalaman);
  return { belum, plan };
}

/** Tandai semua transaksi yang belum ditulis sebagai "sudah ditulis di buku" dan majukan posisi baris. */
export async function tandaiDitulis(rekeningId: string, perHalaman: number): Promise<number> {
  const { belum, plan } = await muatBelumDitulis(rekeningId, perHalaman);
  if (!belum.length) return 0;
  await rpc('fn_tandai_cetak', { p_rekening: rekeningId, p_trx: belum.map((b) => b.id), p_baris: plan.barisAkhir, p_halaman: plan.halamanAkhir });
  return belum.length;
}

function sandi(b: BarisTulis): string {
  if (b.jenis === 'saldo_awal') return 'Saldo awal';
  if (b.jenis === 'koreksi') return 'Koreksi';
  return Number(b.kredit) > 0 ? 'Setor' : 'Tarik';
}

/** Daftar baris yang harus ditulis tangan di buku tabungan + tombol "sudah ditulis". */
export function TulisBuku({ rekeningId, onDitulis, ringkas }: { rekeningId: string; onDitulis?: () => void; ringkas?: boolean }) {
  const { sekolah } = useAuth();
  const per = sekolah.pengaturan.cetak_buku.baris_per_halaman;
  const data = useData(() => muatBelumDitulis(rekeningId, per), [rekeningId, per]);
  const [busy, setBusy] = useState(false);

  const tandai = async () => {
    setBusy(true);
    try {
      const n = await tandaiDitulis(rekeningId, per);
      toast.success(`${n} baris ditandai sudah ditulis di buku`);
      data.reload();
      onDitulis?.();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  if (data.loading && !data.data) return <Loading text="Memuat baris buku…" />;
  if (data.error) return <Alert tone="error">{data.error}</Alert>;
  const d = data.data;
  if (!d) return null;
  if (!d.belum.length) {
    return ringkas ? (
      <div className="small muted row" style={{ gap: 6 }} id="buku-lengkap"><Icon name="check" size={15} /> Buku tabungan sudah lengkap ditulis.</div>
    ) : <Empty text="Semua transaksi sudah ditulis di buku" icon="book" />;
  }
  const awal = d.plan.posisi[0];
  const tampil = ringkas ? d.plan.posisi.slice(-5) : d.plan.posisi;
  return (
    <div className="stack tulis-buku" style={{ gap: 10 }}>
      <div className="row between" style={{ gap: 8 }}>
        <div className="bold"><Icon name="book" size={16} /> Tulis di buku: mulai <span id="tulis-mulai">halaman {awal.halaman}, baris {awal.baris + 1}</span></div>
        <span className="badge badge-gold">{d.belum.length} baris belum ditulis</span>
      </div>
      <div className="table-wrap">
        <table className="table table-sm" id="tabel-tulis">
          <thead><tr><th>Hal/Baris</th><th>Tanggal</th><th>Sandi</th><th className="num">Debit (keluar)</th><th className="num">Kredit (masuk)</th><th className="num">Saldo</th></tr></thead>
          <tbody>
            {ringkas && d.plan.posisi.length > tampil.length ? (
              <tr><td colSpan={6} className="small muted">… {d.plan.posisi.length - tampil.length} baris sebelumnya juga belum ditulis (lihat menu Buku Tabungan)</td></tr>
            ) : null}
            {tampil.map((p) => {
              const b = p.item as BarisTulis;
              return (
                <tr key={b.id}>
                  <td className="mono small">{p.halaman}/{p.baris + 1}</td>
                  <td>{tanggal(b.tanggal)}</td>
                  <td>{sandi(b)}</td>
                  <td className="num">{Number(b.debit) > 0 ? rupiah(b.debit) : ''}</td>
                  <td className="num">{Number(b.kredit) > 0 ? rupiah(b.kredit) : ''}</td>
                  <td className="num bold">{rupiah(b.saldo)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="row">
        <Button variant="success" icon="check" loading={busy} onClick={() => void tandai()} id="btn-sudah-ditulis">Sudah ditulis di buku ({d.belum.length} baris)</Button>
      </div>
    </div>
  );
}
