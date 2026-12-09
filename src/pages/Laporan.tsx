import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { ambilSemua, getKelas, getTahunAjaran, rpc, run } from '../lib/api';
import { useData } from '../lib/useData';
import { useAuth } from '../lib/auth';
import { rupiah, angka, tanggal, tanggalWaktu, isoDate, awalBulan, akhirBulan, tambahHari, bulanTahun, errMsg, BULAN, terbilang } from '../lib/format';
import { JENIS_LABEL, STATUS_NASABAH_LABEL, type Nasabah, type Sekolah, type Transaksi } from '../lib/types';
import { unduhXlsx, type Cell } from '../lib/xlsx';
import { cetak } from '../lib/print';
import { toast } from '../lib/toast';
import { Alert, Button, Card, Field, Input, Loading, PageHead, Seg, Select } from '../components/ui';
import { NasabahPicker } from '../components/NasabahPicker';
import { BarChart } from '../components/charts';
import { LaporanSheet, type LapData } from '../print/LaporanSheet';
import { StrukLaporan } from '../print/StrukLaporan';
import { Icon, type IconName } from '../components/Icon';

type Jenis = 'harian' | 'kas' | 'mutasi' | 'koran_kelas' | 'rekap_kelas' | 'rekap_nasabah' | 'periode' | 'penarikan' | 'nasabah' | 'petugas' | 'tahunan' | 'rekonsiliasi' | 'jasa';

const DAFTAR: { v: Jenis; label: string; icon: IconName; desc: string }[] = [
  { v: 'harian', label: 'Transaksi Harian', icon: 'calendar', desc: 'Setoran & penarikan pada satu tanggal' },
  { v: 'kas', label: 'Buku Kas Debit–Kredit', icon: 'book', desc: 'Saldo awal, debit, kredit, saldo akhir per hari' },
  { v: 'mutasi', label: 'Rekening Koran', icon: 'user', desc: 'Mutasi satu nasabah' },
  { v: 'koran_kelas', label: 'Rekening Koran per Kelas', icon: 'users', desc: 'Satu halaman per siswa, untuk dibagikan ke wali' },
  { v: 'rekap_kelas', label: 'Rekap Saldo per Kelas', icon: 'school', desc: 'Jumlah nasabah & saldo tiap kelas' },
  { v: 'rekap_nasabah', label: 'Rekap Saldo Nasabah', icon: 'users', desc: 'Saldo awal, setor, tarik, saldo akhir per siswa' },
  { v: 'periode', label: 'Bulanan / Tahunan', icon: 'chart', desc: 'Ringkasan per hari (bulanan) atau per bulan (tahunan)' },
  { v: 'penarikan', label: 'Laporan Penarikan', icon: 'out', desc: 'Termasuk status persetujuan' },
  { v: 'jasa', label: 'Jasa Pengelola', icon: 'celengan', desc: 'Potongan penarikan & pembayarannya' },
  { v: 'nasabah', label: 'Laporan Nasabah', icon: 'list', desc: 'Aktif, baru, lulus, nonaktif' },
  { v: 'petugas', label: 'Laporan per Petugas', icon: 'shield', desc: 'Rekap transaksi tiap petugas' },
  { v: 'tahunan', label: 'Tutup Buku Tahun Ajaran', icon: 'graduation', desc: 'Rekap per kelas satu tahun ajaran' },
  { v: 'rekonsiliasi', label: 'Rekonsiliasi Kas Fisik', icon: 'bank', desc: 'Kas fisik vs saldo sistem & kas bank' },
];

interface Filter {
  dari: string;
  sampai: string;
  tanggal: string;
  kelas: string;
  status: string;
  satuan: 'hari' | 'bulan';
  tahun: string;
  bulan: string;
  tahunAjaran: string;
  nasabah: Nasabah | null;
  ukuran: 'A4' | 'A5';
}

const sumBy = <T,>(a: T[], f: (x: T) => number) => a.reduce((s, x) => s + (Number(f(x)) || 0), 0);

interface RekapSiswa { rekening_id: string; nama: string; nis: string | null; kelas_nama: string | null; no_rekening: string; nama_wali: string | null; saldo_awal: number; setor: number; tarik: number; saldo_akhir: number }
interface TrxKoran { rekening_id: string; tanggal: string; no_bukti: string; jenis: keyof typeof JENIS_LABEL; keterangan: string | null; debit: number; kredit: number; saldo_setelah: number }

/** Rekening koran semua siswa satu kelas: satu LapData per siswa. */
async function buatKoranKelas(f: Filter, kelasNama: string, sek: Sekolah): Promise<LapData[]> {
  if (!f.kelas) throw new Error('Pilih kelas terlebih dahulu.');
  const siswa = await rpc<RekapSiswa[]>('fn_rekap_nasabah', { p_dari: f.dari, p_sampai: f.sampai, p_kelas: f.kelas, p_status: f.status || null });
  const ids = siswa.map((x) => x.rekening_id);
  const trx: TrxKoran[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const part = ids.slice(i, i + 100);
    trx.push(...(await ambilSemua<TrxKoran>((a, b) => supabase.from('transaksi').select('rekening_id,tanggal,no_bukti,jenis,keterangan,debit,kredit,saldo_setelah').eq('status', 'sukses').in('rekening_id', part).gte('tanggal', f.dari).lte('tanggal', f.sampai).order('waktu').order('urut').range(a, b))));
  }
  const per = new Map<string, TrxKoran[]>();
  for (const t of trx) per.set(t.rekening_id, [...(per.get(t.rekening_id) || []), t]);
  const kecil = f.ukuran === 'A5';
  return siswa.map((x) => {
    const rows = per.get(x.rekening_id) || [];
    const awal = Number(x.saldo_awal), k = Number(x.setor), d = Number(x.tarik);
    const baris = rows.map((r, i) => kecil
      ? [i + 1, tanggal(r.tanggal), r.keterangan || JENIS_LABEL[r.jenis], Number(r.debit) || null, Number(r.kredit) || null, Number(r.saldo_setelah)]
      : [i + 1, tanggal(r.tanggal), r.no_bukti, r.keterangan || JENIS_LABEL[r.jenis], Number(r.debit) || null, Number(r.kredit) || null, Number(r.saldo_setelah)]);
    const kosong = kecil ? ['', tanggal(f.dari), 'Saldo awal', null, null, awal] : ['', tanggal(f.dari), '', 'Saldo awal', null, null, awal];
    return {
      judul: 'Rekening Koran Tabungan',
      sub: `${x.nama} · ${x.no_rekening} · ${x.kelas_nama || kelasNama || '-'} · ${tanggal(f.dari)} s.d. ${tanggal(f.sampai)}`,
      kol: kecil
        ? [{ h: 'No', w: '6mm' }, { h: 'Tanggal' }, { h: 'Keterangan' }, { h: 'Debit', t: 'rp' }, { h: 'Kredit', t: 'rp' }, { h: 'Saldo', t: 'rp' }]
        : [{ h: 'No', w: '8mm' }, { h: 'Tanggal' }, { h: 'No. Bukti' }, { h: 'Keterangan' }, { h: 'Debit', t: 'rp' }, { h: 'Kredit', t: 'rp' }, { h: 'Saldo', t: 'rp' }],
      rows: [kosong, ...baris],
      footer: kecil ? ['', '', 'JUMLAH / SALDO AKHIR', d, k, Number(x.saldo_akhir)] : ['', '', '', 'JUMLAH / SALDO AKHIR', d, k, Number(x.saldo_akhir)],
      ringkasan: [
        { label: 'Saldo awal', value: rupiah(awal) },
        { label: 'Setoran', value: rupiah(k) },
        { label: 'Penarikan', value: rupiah(d) },
        { label: 'Saldo akhir', value: rupiah(x.saldo_akhir) },
      ],
      catatan: `Terbilang saldo akhir: ${terbilang(Number(x.saldo_akhir))}`,
      kecil,
      rapat: true,
      ttd: [{ jabatan: 'Wali Murid (penerima)', nama: x.nama_wali }, { jabatan: 'Kepala Sekolah', nama: sek.kepsek, nip: sek.nip_kepsek, ttdUrl: sek.ttd_kepsek_url }],
    } as LapData;
  });
}

let namaJasa = 'Jasa Pengelola';
const sekolahPengaturanNama = () => namaJasa;

async function buat(j: Jenis, f: Filter, kelasNama: string): Promise<LapData> {
  const kelasLbl = f.kelas ? ` · Kelas ${kelasNama}` : '';
  const periode = `Periode ${tanggal(f.dari)} s.d. ${tanggal(f.sampai)}${kelasLbl}`;
  switch (j) {
    case 'koran_kelas':
      throw new Error('Gunakan buatKoranKelas');
    case 'harian': {
      let b = supabase.from('v_transaksi').select('*').eq('tanggal', f.tanggal).eq('status', 'sukses');
      if (f.kelas) b = b.eq('kelas_id', f.kelas);
      const rows = await ambilSemua<Transaksi>((a, z) => b.order('waktu').range(a, z));
      const k = sumBy(rows, (r) => r.kredit), d = sumBy(rows, (r) => r.debit);
      return {
        judul: 'Laporan Transaksi Harian',
        sub: `${tanggal(f.tanggal)}${kelasLbl}`,
        kol: [{ h: 'No', w: '8mm' }, { h: 'Jam' }, { h: 'No. Bukti' }, { h: 'Nama Nasabah' }, { h: 'Kelas' }, { h: 'Jenis' }, { h: 'Debit', t: 'rp' }, { h: 'Kredit', t: 'rp' }, { h: 'Petugas' }],
        rows: rows.map((r, i) => [i + 1, tanggalWaktu(r.waktu).slice(11), r.no_bukti, r.nasabah_nama, r.kelas_nama, JENIS_LABEL[r.jenis], Number(r.debit) || null, Number(r.kredit) || null, r.petugas_nama]),
        footer: ['', '', '', 'TOTAL', '', '', d, k, ''],
        ringkasan: [
          { label: 'Jumlah transaksi', value: angka(rows.length) },
          { label: 'Total kredit (setoran)', value: rupiah(k) },
          { label: 'Total debit (penarikan)', value: rupiah(d) },
          { label: 'Kas bersih hari ini', value: rupiah(k - d) },
        ],
        landscape: false,
      };
    }
    case 'kas': {
      const rows = await rpc<{ tanggal: string; saldo_awal: number; kredit: number; debit: number; saldo_akhir: number; jumlah: number }[]>('fn_lap_kas', { p_dari: f.dari, p_sampai: f.sampai, p_kelas: f.kelas || null });
      const awal = await rpc<number>('fn_saldo_per', { p_tanggal: tambahHari(f.dari, -1), p_kelas: f.kelas || null });
      const k = sumBy(rows, (r) => r.kredit), d = sumBy(rows, (r) => r.debit);
      return {
        judul: 'Buku Kas Tabungan (Debit – Kredit)',
        sub: periode,
        kol: [{ h: 'No', w: '8mm' }, { h: 'Tanggal' }, { h: 'Jml Trx', t: 'n' }, { h: 'Saldo Awal', t: 'rp' }, { h: 'Kredit (Masuk)', t: 'rp' }, { h: 'Debit (Keluar)', t: 'rp' }, { h: 'Saldo Akhir', t: 'rp' }],
        rows: rows.map((r, i) => [i + 1, tanggal(r.tanggal), r.jumlah, Number(r.saldo_awal), Number(r.kredit), Number(r.debit), Number(r.saldo_akhir)]),
        footer: ['', 'JUMLAH', sumBy(rows, (r) => r.jumlah), Number(awal), k, d, Number(awal) + k - d],
        ringkasan: [
          { label: 'Saldo awal', value: rupiah(awal) },
          { label: 'Total kredit', value: rupiah(k) },
          { label: 'Total debit', value: rupiah(d) },
          { label: 'Saldo akhir', value: rupiah(Number(awal) + k - d) },
        ],
        catatan: 'Saldo awal + Kredit − Debit = Saldo akhir. Kelas mengikuti kelas siswa pada saat transaksi.',
      };
    }
    case 'mutasi': {
      const n = f.nasabah;
      if (!n?.rekening_id) throw new Error('Pilih nasabah terlebih dahulu.');
      const rows = await rpc<{ tanggal: string; waktu: string; no_bukti: string; jenis: keyof typeof JENIS_LABEL; keterangan: string | null; debit: number; kredit: number; saldo: number }[]>('fn_mutasi', { p_rekening: n.rekening_id, p_dari: f.dari, p_sampai: f.sampai });
      const awal = await rpc<number>('fn_saldo_rekening_per', { p_rekening: n.rekening_id, p_tanggal: tambahHari(f.dari, -1) });
      const k = sumBy(rows, (r) => r.kredit), d = sumBy(rows, (r) => r.debit);
      return {
        judul: 'Rekening Koran Tabungan',
        sub: `${n.nama} · ${n.no_rekening} · ${n.kelas_nama || '-'} · ${tanggal(f.dari)} s.d. ${tanggal(f.sampai)}`,
        kol: [{ h: 'No', w: '8mm' }, { h: 'Tanggal' }, { h: 'No. Bukti' }, { h: 'Keterangan' }, { h: 'Debit', t: 'rp' }, { h: 'Kredit', t: 'rp' }, { h: 'Saldo', t: 'rp' }],
        rows: [['', tanggal(f.dari), '', 'Saldo awal', null, null, Number(awal)], ...rows.map((r, i) => [i + 1, tanggal(r.tanggal), r.no_bukti, r.keterangan || JENIS_LABEL[r.jenis], Number(r.debit) || null, Number(r.kredit) || null, Number(r.saldo)])],
        footer: ['', '', '', 'JUMLAH / SALDO AKHIR', d, k, Number(awal) + k - d],
        ringkasan: [
          { label: 'Saldo awal', value: rupiah(awal) },
          { label: 'Total setoran', value: rupiah(k) },
          { label: 'Total penarikan', value: rupiah(d) },
          { label: 'Saldo akhir', value: rupiah(Number(awal) + k - d) },
        ],
      };
    }
    case 'rekap_kelas': {
      const rows = await rpc<{ kelas_nama: string; jumlah_nasabah: number; saldo_awal: number; setor: number; tarik: number; saldo_akhir: number }[]>('fn_rekap_kelas', { p_dari: f.dari, p_sampai: f.sampai });
      return {
        judul: 'Rekap Saldo Tabungan per Kelas',
        sub: `Periode ${tanggal(f.dari)} s.d. ${tanggal(f.sampai)}`,
        kol: [{ h: 'No', w: '8mm' }, { h: 'Kelas' }, { h: 'Jml Nasabah', t: 'n' }, { h: 'Saldo Awal', t: 'rp' }, { h: 'Setoran', t: 'rp' }, { h: 'Penarikan', t: 'rp' }, { h: 'Saldo Akhir', t: 'rp' }],
        rows: rows.map((r, i) => [i + 1, r.kelas_nama, r.jumlah_nasabah, Number(r.saldo_awal), Number(r.setor), Number(r.tarik), Number(r.saldo_akhir)]),
        footer: ['', 'TOTAL', sumBy(rows, (r) => r.jumlah_nasabah), sumBy(rows, (r) => r.saldo_awal), sumBy(rows, (r) => r.setor), sumBy(rows, (r) => r.tarik), sumBy(rows, (r) => r.saldo_akhir)],
        catatan: 'Pengelompokan memakai kelas siswa saat ini.',
      };
    }
    case 'rekap_nasabah': {
      const rows = await rpc<{ nis: string; nama: string; kelas_nama: string; no_rekening: string; status: keyof typeof STATUS_NASABAH_LABEL; saldo_awal: number; setor: number; tarik: number; saldo_akhir: number }[]>('fn_rekap_nasabah', { p_dari: f.dari, p_sampai: f.sampai, p_kelas: f.kelas || null, p_status: f.status || null });
      return {
        judul: 'Rekap Saldo Tabungan Nasabah',
        sub: periode,
        kol: [{ h: 'No', w: '8mm' }, { h: 'No. Rekening' }, { h: 'Nama' }, { h: 'Kelas' }, { h: 'Saldo Awal', t: 'rp' }, { h: 'Setoran', t: 'rp' }, { h: 'Penarikan', t: 'rp' }, { h: 'Saldo Akhir', t: 'rp' }],
        rows: rows.map((r, i) => [i + 1, r.no_rekening, r.nama, r.kelas_nama, Number(r.saldo_awal), Number(r.setor), Number(r.tarik), Number(r.saldo_akhir)]),
        footer: ['', '', 'TOTAL', `${rows.length} nasabah`, sumBy(rows, (r) => r.saldo_awal), sumBy(rows, (r) => r.setor), sumBy(rows, (r) => r.tarik), sumBy(rows, (r) => r.saldo_akhir)],
        landscape: false,
      };
    }
    case 'periode': {
      const dari = f.satuan === 'bulan' ? `${f.tahun}-01-01` : `${f.bulan}-01`;
      const sampai = f.satuan === 'bulan' ? `${f.tahun}-12-31` : akhirBulan(`${f.bulan}-01`);
      const rows = await rpc<{ periode: string; setor: number; tarik: number; jumlah: number; saldo_akhir: number }[]>('fn_lap_periode', { p_dari: dari, p_sampai: sampai, p_satuan: f.satuan });
      const labelOf = (p: string) => (f.satuan === 'bulan' ? BULAN[Number(p.slice(5, 7)) - 1] : String(Number(p.slice(8, 10))));
      return {
        judul: f.satuan === 'bulan' ? `Laporan Tahunan ${f.tahun}` : `Laporan Bulanan ${bulanTahun(dari)}`,
        sub: `${tanggal(dari)} s.d. ${tanggal(sampai)}`,
        kol: [{ h: f.satuan === 'bulan' ? 'Bulan' : 'Tanggal' }, { h: 'Jml Trx', t: 'n' }, { h: 'Setoran', t: 'rp' }, { h: 'Penarikan', t: 'rp' }, { h: 'Bersih', t: 'rp' }, { h: 'Saldo Akhir', t: 'rp' }],
        rows: rows.map((r) => [f.satuan === 'bulan' ? BULAN[Number(r.periode.slice(5, 7)) - 1] : tanggal(r.periode), r.jumlah, Number(r.setor), Number(r.tarik), Number(r.setor) - Number(r.tarik), Number(r.saldo_akhir)]),
        footer: ['TOTAL', sumBy(rows, (r) => r.jumlah), sumBy(rows, (r) => r.setor), sumBy(rows, (r) => r.tarik), sumBy(rows, (r) => r.setor) - sumBy(rows, (r) => r.tarik), rows.length ? Number(rows[rows.length - 1].saldo_akhir) : 0],
        ekstra: (
          <div style={{ marginBottom: '4mm' }}>
            <BarChart height={200} labels={rows.map((r) => labelOf(r.periode).slice(0, 3))} series={[{ name: 'Setoran', color: '#059669', values: rows.map((r) => Number(r.setor)) }, { name: 'Penarikan', color: '#E11D48', values: rows.map((r) => Number(r.tarik)) }]} />
          </div>
        ),
      };
    }
    case 'penarikan': {
      let b = supabase.from('v_transaksi').select('*').eq('jenis', 'tarik').gte('tanggal', f.dari).lte('tanggal', f.sampai);
      if (f.kelas) b = b.eq('kelas_id', f.kelas);
      const rows = await ambilSemua<Transaksi>((a, z) => b.order('waktu').range(a, z));
      const st = (t: Transaksi) => (t.status === 'menunggu' ? 'Menunggu' : t.status === 'ditolak' ? 'Ditolak' : t.dikoreksi ? 'Dikoreksi' : t.disetujui_oleh_nama ? 'Disetujui' : 'Sukses');
      return {
        judul: 'Laporan Penarikan Tabungan',
        sub: periode,
        kol: [{ h: 'No', w: '8mm' }, { h: 'Tanggal' }, { h: 'No. Bukti' }, { h: 'Nama' }, { h: 'Kelas' }, { h: 'Nominal', t: 'rp' }, { h: 'Potongan', t: 'rp' }, { h: 'Diterima', t: 'rp' }, { h: 'Status' }, { h: 'Disetujui oleh' }],
        rows: rows.map((r, i) => [i + 1, tanggal(r.tanggal), r.no_bukti, r.nasabah_nama, r.kelas_nama, Number(r.debit), Number(r.potongan || 0) || null, Number(r.debit) - Number(r.potongan || 0), st(r), r.disetujui_oleh_nama]),
        footer: ['', '', '', 'TOTAL SUKSES', '', sumBy(rows.filter((r) => r.status === 'sukses'), (r) => r.debit), sumBy(rows.filter((r) => r.status === 'sukses'), (r) => Number(r.potongan || 0)), sumBy(rows.filter((r) => r.status === 'sukses'), (r) => Number(r.debit) - Number(r.potongan || 0)), '', ''],
        landscape: true,
      };
    }
    case 'jasa': {
      const trx = await ambilSemua<Transaksi>((a, z) => supabase.from('v_transaksi').select('*').eq('status', 'sukses').neq('potongan', 0).gte('tanggal', f.dari).lte('tanggal', f.sampai).order('waktu').range(a, z));
      const bayar = await run<{ tanggal: string; nominal: number; keterangan: string | null; created_at: string }[]>(supabase.from('kas_bank').select('tanggal,nominal,keterangan,created_at').eq('jenis', 'bayar_jasa').gte('tanggal', f.dari).lte('tanggal', f.sampai).order('tanggal'));
      const awal = Number(await rpc<number>('fn_saldo_jasa', { p_sampai: tambahHari(f.dari, -1) }));
      type B = { tgl: string; urut: string; uraian: string; masuk: number; keluar: number };
      const list: B[] = [
        ...trx.map((t) => ({ tgl: t.tanggal, urut: t.waktu, uraian: `${t.no_bukti} · ${t.nasabah_nama}${Number(t.potongan) < 0 ? ' (koreksi)' : ''} · tarik ${rupiah(t.debit || t.kredit)}`, masuk: Number(t.potongan) > 0 ? Number(t.potongan) : 0, keluar: Number(t.potongan) < 0 ? -Number(t.potongan) : 0 })),
        ...bayar.map((k) => ({ tgl: k.tanggal, urut: k.created_at, uraian: 'Dibayarkan ke pengelola' + (k.keterangan ? ' · ' + k.keterangan : ''), masuk: 0, keluar: Number(k.nominal) })),
      ].sort((a, b) => (a.tgl + a.urut).localeCompare(b.tgl + b.urut));
      let sal = awal;
      const masuk = list.reduce((a, b) => a + b.masuk, 0), keluar = list.reduce((a, b) => a + b.keluar, 0);
      return {
        judul: `Laporan ${sekolahPengaturanNama()}`,
        sub: periode,
        kol: [{ h: 'No', w: '8mm' }, { h: 'Tanggal' }, { h: 'Uraian' }, { h: 'Masuk (potongan)', t: 'rp' }, { h: 'Keluar', t: 'rp' }, { h: 'Saldo jasa', t: 'rp' }],
        rows: [['', tanggal(f.dari), 'Saldo awal', null, null, awal], ...list.map((b, i) => { sal += b.masuk - b.keluar; return [i + 1, tanggal(b.tgl), b.uraian, b.masuk || null, b.keluar || null, sal]; })],
        footer: ['', '', 'JUMLAH / SALDO AKHIR', masuk, keluar, awal + masuk - keluar],
        ringkasan: [
          { label: 'Saldo awal', value: rupiah(awal) },
          { label: 'Potongan terkumpul', value: rupiah(masuk) },
          { label: 'Dibayarkan / koreksi', value: rupiah(keluar) },
          { label: 'Belum dibayarkan', value: rupiah(awal + masuk - keluar) },
        ],
      };
    }
    case 'nasabah': {
      let b = supabase.from('v_nasabah').select('*');
      if (f.kelas) b = b.eq('kelas_id', f.kelas);
      if (f.status) b = b.eq('status', f.status);
      const rows = await ambilSemua<Nasabah>((a, z) => b.order('nama').range(a, z));
      const baru = rows.filter((r) => r.dibuka_pada && isoDate(new Date(r.dibuka_pada)) >= f.dari && isoDate(new Date(r.dibuka_pada)) <= f.sampai).length;
      const cnt = (s: string) => rows.filter((r) => r.status === s).length;
      return {
        judul: 'Laporan Data Nasabah',
        sub: `${f.status ? 'Status ' + STATUS_NASABAH_LABEL[f.status as keyof typeof STATUS_NASABAH_LABEL] : 'Semua status'}${kelasLbl}`,
        kol: [{ h: 'No', w: '8mm' }, { h: 'NIS' }, { h: 'Nama' }, { h: 'L/P' }, { h: 'Kelas' }, { h: 'No. Rekening' }, { h: 'Wali' }, { h: 'Dibuka' }, { h: 'Status' }, { h: 'Saldo', t: 'rp' }],
        rows: rows.map((r, i) => [i + 1, r.nis, r.nama, r.jk, r.kelas_nama, r.no_rekening, r.nama_wali, r.dibuka_pada ? tanggal(new Date(r.dibuka_pada)) : '', STATUS_NASABAH_LABEL[r.status], Number(r.saldo)]),
        footer: ['', '', 'TOTAL', '', '', '', '', '', `${rows.length} org`, sumBy(rows, (r) => r.saldo)],
        ringkasan: [
          { label: 'Aktif', value: angka(cnt('aktif')) },
          { label: `Baru (${tanggal(f.dari)} – ${tanggal(f.sampai)})`, value: angka(baru) },
          { label: 'Lulus', value: angka(cnt('lulus')) },
          { label: 'Pindah', value: angka(cnt('pindah')) },
          { label: 'Nonaktif', value: angka(cnt('nonaktif')) },
        ],
        landscape: true,
      };
    }
    case 'petugas': {
      const rows = await rpc<{ petugas_nama: string; jml_setor: number; total_setor: number; jml_tarik: number; total_tarik: number; jml_koreksi: number }[]>('fn_lap_petugas', { p_dari: f.dari, p_sampai: f.sampai });
      return {
        judul: 'Laporan Transaksi per Petugas',
        sub: `Periode ${tanggal(f.dari)} s.d. ${tanggal(f.sampai)}`,
        kol: [{ h: 'No', w: '8mm' }, { h: 'Petugas' }, { h: 'Jml Setor', t: 'n' }, { h: 'Total Setor', t: 'rp' }, { h: 'Jml Tarik', t: 'n' }, { h: 'Total Tarik', t: 'rp' }, { h: 'Koreksi', t: 'n' }, { h: 'Kas Bersih', t: 'rp' }],
        rows: rows.map((r, i) => [i + 1, r.petugas_nama, r.jml_setor, Number(r.total_setor), r.jml_tarik, Number(r.total_tarik), r.jml_koreksi, Number(r.total_setor) - Number(r.total_tarik)]),
        footer: ['', 'TOTAL', sumBy(rows, (r) => r.jml_setor), sumBy(rows, (r) => r.total_setor), sumBy(rows, (r) => r.jml_tarik), sumBy(rows, (r) => r.total_tarik), sumBy(rows, (r) => r.jml_koreksi), sumBy(rows, (r) => r.total_setor) - sumBy(rows, (r) => r.total_tarik)],
        catatan: 'Kas bersih = uang yang seharusnya diterima/dipegang petugas pada periode ini.',
      };
    }
    case 'tahunan': {
      const tas = await getTahunAjaran();
      const ta = tas.find((t) => t.id === f.tahunAjaran);
      if (!ta) throw new Error('Pilih tahun ajaran.');
      const rows = await rpc<{ kelas_nama: string; jumlah_nasabah: number; saldo_awal: number; setor: number; tarik: number; saldo_akhir: number }[]>('fn_rekap_kelas', { p_dari: ta.mulai, p_sampai: ta.selesai });
      return {
        judul: `Laporan Tutup Buku Tahun Ajaran ${ta.nama}`,
        sub: `${tanggal(ta.mulai)} s.d. ${tanggal(ta.selesai)}${ta.ditutup ? ' · Status: DITUTUP' : ' · Status: berjalan'}`,
        kol: [{ h: 'No', w: '8mm' }, { h: 'Kelas' }, { h: 'Jml Nasabah', t: 'n' }, { h: 'Saldo Awal Tahun', t: 'rp' }, { h: 'Setoran', t: 'rp' }, { h: 'Penarikan', t: 'rp' }, { h: 'Saldo Akhir / Dibawa', t: 'rp' }],
        rows: rows.map((r, i) => [i + 1, r.kelas_nama, r.jumlah_nasabah, Number(r.saldo_awal), Number(r.setor), Number(r.tarik), Number(r.saldo_akhir)]),
        footer: ['', 'TOTAL', sumBy(rows, (r) => r.jumlah_nasabah), sumBy(rows, (r) => r.saldo_awal), sumBy(rows, (r) => r.setor), sumBy(rows, (r) => r.tarik), sumBy(rows, (r) => r.saldo_akhir)],
        catatan: 'Saldo akhir dibawa ke tahun ajaran berikutnya. Kelas mengikuti kelas siswa saat ini.',
      };
    }
    case 'rekonsiliasi': {
      const { data: tk, error } = await supabase.from('tutup_kas').select('*').gte('tanggal', f.dari).lte('tanggal', f.sampai).order('tanggal');
      if (error) throw new Error(error.message);
      const { data: kb } = await supabase.from('kas_bank').select('*').gte('tanggal', f.dari).lte('tanggal', f.sampai);
      const rows = (tk || []) as { tanggal: string; jumlah_trx: number; total_kredit: number; total_debit: number; kas_sistem: number; kas_fisik: number; selisih: number; catatan: string | null; dibuka_kembali: boolean }[];
      const bank = ((kb || []) as { jenis: string; nominal: number }[]);
      return {
        judul: 'Rekonsiliasi Kas Fisik',
        sub: `Periode ${tanggal(f.dari)} s.d. ${tanggal(f.sampai)}`,
        kol: [{ h: 'No', w: '8mm' }, { h: 'Tanggal' }, { h: 'Jml Trx', t: 'n' }, { h: 'Kredit', t: 'rp' }, { h: 'Debit', t: 'rp' }, { h: 'Kas Sistem', t: 'rp' }, { h: 'Kas Fisik', t: 'rp' }, { h: 'Selisih', t: 'rp' }, { h: 'Catatan' }],
        rows: rows.map((r, i) => [i + 1, tanggal(r.tanggal) + (r.dibuka_kembali ? ' (dibuka)' : ''), r.jumlah_trx, Number(r.total_kredit), Number(r.total_debit), Number(r.kas_sistem), Number(r.kas_fisik), Number(r.selisih), r.catatan]),
        footer: ['', 'TOTAL', sumBy(rows, (r) => r.jumlah_trx), sumBy(rows, (r) => r.total_kredit), sumBy(rows, (r) => r.total_debit), '', '', sumBy(rows, (r) => r.selisih), ''],
        ringkasan: [
          { label: 'Hari ditutup', value: angka(rows.length) },
          { label: 'Hari ada selisih', value: angka(rows.filter((r) => Number(r.selisih) !== 0).length) },
          { label: 'Disetor ke bank', value: rupiah(sumBy(bank.filter((b) => b.jenis === 'setor_bank'), (b) => b.nominal)) },
          { label: 'Ditarik dari bank', value: rupiah(sumBy(bank.filter((b) => b.jenis === 'tarik_bank'), (b) => b.nominal)) },
        ],
        landscape: true,
        catatan: 'Kas sistem = total saldo tabungan − uang yang disetor ke bank + uang yang ditarik dari bank. Selisih = kas fisik − kas sistem.',
      };
    }
  }
}

export function LaporanPage() {
  const { sekolah, profile } = useAuth();
  const kelas = useData(() => getKelas(), []);
  const tahunAjaran = useData(() => getTahunAjaran(), []);
  const [jenis, setJenis] = useState<Jenis>('harian');
  const today = isoDate();
  const [f, setF] = useState<Filter>({
    dari: awalBulan(), sampai: today, tanggal: today, kelas: '', status: '', satuan: 'bulan',
    tahun: today.slice(0, 4), bulan: today.slice(0, 7), tahunAjaran: '', nasabah: null, ukuran: 'A4',
  });
  const [koran, setKoran] = useState<LapData[] | null>(null);
  const [data, setData] = useState<LapData | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // Gaya pratinjau: struk thermal (bawaan di HP) atau lembar kertas A4
  const [mode, setModeState] = useState<'struk' | 'kertas'>(() => {
    try { const m = localStorage.getItem('mb-pratinjau'); if (m === 'struk' || m === 'kertas') return m; } catch { /* abaikan */ }
    return typeof window !== 'undefined' && window.matchMedia('(max-width: 700px)').matches ? 'struk' : 'kertas';
  });
  const setMode = (m: 'struk' | 'kertas') => { setModeState(m); try { localStorage.setItem('mb-pratinjau', m); } catch { /* abaikan */ } };

  useEffect(() => {
    if (!f.tahunAjaran && tahunAjaran.data?.length) setF((s) => ({ ...s, tahunAjaran: (tahunAjaran.data?.find((t) => t.aktif) || tahunAjaran.data?.[0])?.id || '' }));
  }, [tahunAjaran.data, f.tahunAjaran]);

  const set = <K extends keyof Filter>(k: K) => (v: Filter[K]) => setF((s) => ({ ...s, [k]: v }));
  const kelasNama = kelas.data?.find((k) => k.id === f.kelas)?.nama || '';

  const reqRef = useRef(0);
  const tampilkan = async () => {
    const id = ++reqRef.current;
    setErr(null);
    setLoading(true);
    try {
      if (jenis === 'koran_kelas') {
        const list = await buatKoranKelas(f, kelasNama, sekolah);
        if (id !== reqRef.current) return;
        setKoran(list);
        setData(list[0] || null);
        if (!list.length) setErr('Tidak ada siswa di kelas ini.');
      } else {
        namaJasa = sekolah.pengaturan.potongan_nama || 'Jasa Pengelola';
        const d = await buat(jenis, f, kelasNama);
        if (id !== reqRef.current) return;
        setKoran(null);
        setData(d);
      }
    } catch (e) {
      if (id !== reqRef.current) return;
      setErr(errMsg(e));
      setData(null);
      setKoran(null);
    } finally {
      if (id === reqRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    if ((jenis !== 'mutasi' || f.nasabah) && (jenis !== 'koran_kelas' || f.kelas)) void tampilkan();
    else { reqRef.current++; setLoading(false); setData(null); setKoran(null); setErr(null); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jenis, f]);

  const doCetak = () => {
    if (!data) return;
    if (jenis === 'koran_kelas' && koran) {
      void cetak(
        <>{koran.map((d, i) => <div key={i} className={i < koran.length - 1 ? 'page-break' : ''}><LaporanSheet d={d} sekolah={sekolah} petugas={profile?.nama} peran={profile?.peran} /></div>)}</>,
        { size: f.ukuran, margin: '10mm', title: `Rekening-Koran-${kelasNama}` },
      );
      return;
    }
    void cetak(<LaporanSheet d={data} sekolah={sekolah} petugas={profile?.nama} peran={profile?.peran} />, { size: data.landscape ? 'A4 landscape' : 'A4', title: data.judul });
  };

  const ukStruk: '58' | '80' = sekolah.pengaturan.ukuran_struk === '80' ? '80' : '58';
  const doStruk = () => {
    const list = jenis === 'koran_kelas' && koran ? koran : data ? [data] : [];
    if (!list.length) return;
    void cetak(<StrukLaporan list={list} sekolah={sekolah} petugas={profile?.nama} ukuran={ukStruk} />, { size: `${ukStruk}mm auto`, margin: '0', title: 'Struk-' + list[0].judul });
  };

  const doExcel = () => {
    if (!data) return;
    const toCell = (v: unknown): Cell => (typeof v === 'number' ? v : v === null || v === undefined ? '' : String(v));
    if (jenis === 'koran_kelas' && koran) {
      const dipakai = new Set<string>();
      unduhXlsx(`Rekening-Koran-${kelasNama}-${isoDate()}`, koran.map((d) => {
        let nm = d.sub.split(' · ')[0].replace(/[\\/?*[\]:]/g, '').slice(0, 28) || 'Siswa';
        let k = 2;
        while (dipakai.has(nm)) nm = nm.slice(0, 25) + ' ' + k++;
        dipakai.add(nm);
        return { name: nm, title: [sekolah.nama.toUpperCase(), d.judul.toUpperCase(), d.sub], header: d.kol.map((c) => c.h), rows: d.rows.map((r) => r.map(toCell)), footer: d.footer?.map(toCell) };
      }));
      toast.success(`File Excel diunduh (${koran.length} sheet, satu per siswa)`);
      return;
    }
    unduhXlsx(`${data.judul}-${isoDate()}`, [{
      name: data.judul.slice(0, 31),
      title: [sekolah.nama.toUpperCase(), data.judul.toUpperCase(), data.sub],
      header: data.kol.map((k) => k.h),
      rows: data.rows.map((r) => r.map(toCell)),
      footer: data.footer?.map(toCell),
    }]);
    toast.success('File Excel diunduh');
  };

  const pakaiPeriode = ['jasa', 'kas', 'mutasi', 'koran_kelas', 'rekap_kelas', 'rekap_nasabah', 'penarikan', 'nasabah', 'petugas', 'rekonsiliasi'].includes(jenis);
  const pakaiKelas = ['harian', 'kas', 'koran_kelas', 'rekap_nasabah', 'penarikan', 'nasabah'].includes(jenis);

  return (
    <>
      <PageHead
        title="Laporan"
        desc="Pilih jenis laporan, atur filter, lalu cetak (Simpan sebagai PDF) atau ekspor ke Excel."
        actions={
          <>
            <Button variant="secondary" icon="sheet" onClick={doExcel} disabled={!data} id="btn-excel">Ekspor Excel</Button>
            <Button variant={mode === 'struk' ? 'primary' : 'secondary'} icon="printer" onClick={doStruk} disabled={!data} id="btn-struk" title={`Cetak di printer thermal ${ukStruk} mm (ukuran diatur di Pengaturan > Transaksi)`}>Cetak struk {ukStruk} mm</Button>
            <Button variant={mode === 'struk' ? 'secondary' : 'primary'} icon="printer" onClick={doCetak} disabled={!data} id="btn-cetak">Cetak A4 / PDF</Button>
          </>
        }
      />
      <div className="grid lap-grid">
        <div className="stack">
          <Card className="lap-jenis-hp">
            <Field label="Jenis laporan">
              <Select value={jenis} onChange={(v) => setJenis(v as Jenis)} options={DAFTAR.map((d) => ({ value: d.v, label: d.label }))} id="lap-jenis-hp" />
            </Field>
            <div className="xs muted mt-1">{DAFTAR.find((d) => d.v === jenis)?.desc}</div>
          </Card>
          <Card noBody className="lap-daftar">
            {DAFTAR.map((d) => (
              <div key={d.v} className={'search-item' + (jenis === d.v ? ' active' : '')} onClick={() => setJenis(d.v)} id={'lap-' + d.v}>
                <div className="stat-ico tone-primary" style={{ width: 34, height: 34, borderRadius: 10 }}><Icon name={d.icon} size={16} /></div>
                <div className="grow">
                  <div className="bold small">{d.label}</div>
                  <div className="xs muted">{d.desc}</div>
                </div>
              </div>
            ))}
          </Card>
        </div>
        <div className="stack">
          <Card>
            <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
              {jenis === 'harian' ? <Field label="Tanggal"><Input type="date" value={f.tanggal} onChange={set('tanggal')} /></Field> : null}
              {pakaiPeriode ? (
                <>
                  <Field label="Dari"><Input type="date" value={f.dari} onChange={set('dari')} id="lap-dari" /></Field>
                  <Field label="Sampai"><Input type="date" value={f.sampai} onChange={set('sampai')} id="lap-sampai" /></Field>
                </>
              ) : null}
              {pakaiKelas ? <Field label="Kelas"><Select value={f.kelas} onChange={set('kelas')} placeholder="Semua kelas" options={(kelas.data || []).map((k) => ({ value: k.id, label: k.nama }))} /></Field> : null}
              {jenis === 'koran_kelas' ? (
                <Field label="Ukuran kertas"><Select value={f.ukuran} onChange={(v) => set('ukuran')(v as Filter['ukuran'])} options={[{ value: 'A4', label: 'A4 (lengkap)' }, { value: 'A5', label: 'A5 (hemat kertas)' }]} id="lap-ukuran" /></Field>
              ) : null}
              {jenis === 'rekap_nasabah' || jenis === 'nasabah' || jenis === 'koran_kelas' ? (
                <Field label="Status nasabah"><Select value={f.status} onChange={set('status')} placeholder="Semua status" options={Object.entries(STATUS_NASABAH_LABEL).map(([v, l]) => ({ value: v, label: l }))} /></Field>
              ) : null}
              {jenis === 'periode' ? (
                <>
                  <Field label="Jenis"><Select value={f.satuan} onChange={(v) => set('satuan')(v as 'hari' | 'bulan')} options={[{ value: 'bulan', label: 'Tahunan (per bulan)' }, { value: 'hari', label: 'Bulanan (per hari)' }]} /></Field>
                  {f.satuan === 'bulan' ? (
                    <Field label="Tahun"><Input value={f.tahun} onChange={(v) => /^\d{0,4}$/.test(v) && set('tahun')(v)} inputMode="numeric" /></Field>
                  ) : (
                    <Field label="Bulan"><Input type="month" value={f.bulan} onChange={set('bulan')} /></Field>
                  )}
                </>
              ) : null}
              {jenis === 'tahunan' ? (
                <Field label="Tahun ajaran"><Select value={f.tahunAjaran} onChange={set('tahunAjaran')} options={(tahunAjaran.data || []).map((t) => ({ value: t.id, label: t.nama + (t.ditutup ? ' (ditutup)' : t.aktif ? ' (aktif)' : '') }))} /></Field>
              ) : null}
            </div>
            {jenis === 'mutasi' ? (
              <div className="mt-2">
                <Field label="Nasabah">
                  {f.nasabah ? (
                    <div className="row"><b>{f.nasabah.nama}</b><span className="muted mono small">{f.nasabah.no_rekening}</span><Button size="sm" variant="ghost" onClick={() => set('nasabah')(null)}>Ganti</Button></div>
                  ) : (
                    <NasabahPicker onSelect={(n) => set('nasabah')(n)} id="lap-picker" />
                  )}
                </Field>
              </div>
            ) : null}
          </Card>
          {err ? <Alert tone="error">{err}</Alert> : null}
          {loading ? <Loading /> : null}
          {!loading && koran && koran.length ? (
            <Alert tone="info"><b>{koran.length} siswa</b> · {koran.reduce((a, d) => a + d.rows.length - 1, 0)} transaksi. Pratinjau menampilkan siswa pertama; saat dicetak setiap siswa mendapat halaman sendiri dengan kolom tanda tangan wali sebagai bukti terima. Ekspor Excel menghasilkan satu sheet per siswa.</Alert>
          ) : null}
          {!loading && data ? (
            <>
              <div className="pratinjau-mode">
                <span className="small bold">Pratinjau</span>
                <Seg value={mode} onChange={setMode} items={[{ value: 'struk', label: `Struk ${ukStruk} mm` }, { value: 'kertas', label: 'Kertas A4' }]} />
              </div>
              {mode === 'struk' ? (
                <div key="struk" className="print-preview pratinjau-struk" id="lap-preview" data-skala-maks={ukStruk === '58' ? 1.35 : 1}>
                  <div className="struk-wadah">
                    <StrukLaporan list={koran && koran.length ? [koran[0]] : [data]} sekolah={sekolah} petugas={profile?.nama} ukuran={ukStruk} />
                  </div>
                </div>
              ) : (
                <div key="kertas" className="print-preview" id="lap-preview">
                  <div className="sheet" style={{ width: data.kecil ? '148mm' : data.landscape ? '297mm' : '210mm', padding: '10mm', minHeight: '120mm' }}>
                    <LaporanSheet d={data} sekolah={sekolah} petugas={profile?.nama} peran={profile?.peran} />
                  </div>
                </div>
              )}
            </>
          ) : null}
          {!loading && !data && jenis === 'mutasi' ? <Alert tone="info">Pilih nasabah untuk menampilkan rekening koran.</Alert> : null}
          {!loading && !data && jenis === 'koran_kelas' && !f.kelas ? <Alert tone="info">Pilih kelas untuk menyiapkan rekening koran semua siswanya.</Alert> : null}
        </div>
      </div>
    </>
  );
}
