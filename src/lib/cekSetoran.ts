import { createElement as h } from 'react';
import { supabase } from './supabase';
import { rupiah, tanggal as fmtTanggal } from './format';
import type { Pengaturan } from './types';
import { confirmDialog } from '../components/ui';

export interface ItemCek {
  rekening_id: string;
  nominal: number;
  nama: string;
}

/**
 * Pemeriksaan sebelum menyimpan setoran untuk mencegah salah input:
 *  1. nominal di atas batas peringatan (salah ketik nol)
 *  2. kemungkinan dobel input (siswa, nominal, dan tanggal terima sama sudah tercatat)
 * Mengembalikan true bila aman / petugas sudah mengonfirmasi.
 */
export async function cekSebelumSetor(items: ItemCek[], tanggal: string, p: Pengaturan): Promise<boolean> {
  if (!p.fitur.peringatan_nominal || !items.length) return true;
  const besar = p.batas_peringatan > 0 ? items.filter((i) => i.nominal > p.batas_peringatan) : [];
  let dobel: (ItemCek & { no_bukti: string })[] = [];
  try {
    const ids = Array.from(new Set(items.map((i) => i.rekening_id)));
    const { data } = await supabase
      .from('transaksi')
      .select('rekening_id,kredit,no_bukti')
      .in('rekening_id', ids)
      .eq('tanggal', tanggal)
      .eq('status', 'sukses')
      .eq('jenis', 'setor')
      .eq('dikoreksi', false);
    const ada = (data || []) as { rekening_id: string; kredit: number; no_bukti: string }[];
    dobel = items
      .map((i) => {
        const m = ada.find((a) => a.rekening_id === i.rekening_id && Number(a.kredit) === i.nominal);
        return m ? { ...i, no_bukti: m.no_bukti } : null;
      })
      .filter((x): x is ItemCek & { no_bukti: string } => !!x);
  } catch {
    dobel = [];
  }
  if (!besar.length && !dobel.length) return true;
  const isi = h(
    'div',
    { className: 'stack', id: 'dialog-peringatan' },
    besar.length
      ? h(
          'div',
          { className: 'alert alert-warn' },
          h('div', null,
            h('b', null, `Nominal besar (di atas ${rupiah(p.batas_peringatan)}):`),
            h('ul', { style: { margin: '6px 0 0', paddingLeft: 18 } }, besar.map((b) => h('li', { key: 'b' + b.rekening_id }, `${b.nama}: ${rupiah(b.nominal)}`))),
          ),
        )
      : null,
    dobel.length
      ? h(
          'div',
          { className: 'alert alert-error' },
          h('div', null,
            h('b', null, `Kemungkinan dobel input — sudah ada setoran yang sama pada ${fmtTanggal(tanggal)}:`),
            h('ul', { style: { margin: '6px 0 0', paddingLeft: 18 } }, dobel.map((d) => h('li', { key: 'd' + d.rekening_id }, `${d.nama}: ${rupiah(d.nominal)} (${d.no_bukti})`))),
          ),
        )
      : null,
    h('div', null, 'Periksa kembali slip/catatan. Lanjutkan menyimpan?'),
  );
  const r = await confirmDialog({ title: 'Periksa sebelum menyimpan', message: isi, okText: 'Ya, data sudah benar', danger: dobel.length > 0 });
  return r.ok;
}
