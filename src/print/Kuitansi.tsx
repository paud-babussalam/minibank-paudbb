import type { HasilTransaksi, Sekolah } from '../lib/types';
import { JENIS_LABEL } from '../lib/types';
import { rupiah, tanggalWaktu, terbilang } from '../lib/format';
import { cetak } from '../lib/print';
import { logoSekolah } from '../lib/logo';
import { barisKop, Kop, TtdRow } from './Kop';
import { fmtPersen, tanggal } from '../lib/format';

function Isi({ t, sekolah }: { t: HasilTransaksi; sekolah: Sekolah }) {
  const k = barisKop(sekolah);
  const masuk = Number(t.kredit) > 0;
  const nominal = masuk ? t.kredit : t.debit;
  return (
    <>
      <div className="s-center">
        <img src={logoSekolah(sekolah)} alt="" />
        <div className="s-title">{sekolah.nama.toUpperCase()}</div>
        <div>Unit Tabungan / Mini Bank Sekolah</div>
        {k.wilayah ? <div>{k.wilayah}</div> : null}
        {k.alamat ? <div>{k.alamat}</div> : null}
      </div>
      <div className="s-line" />
      <div className="s-center s-title">BUKTI {(t.status === 'menunggu' ? 'PENGAJUAN ' : '') + JENIS_LABEL[t.jenis].toUpperCase()}</div>
      <div className="s-line" />
      <div className="s-row"><span>No</span><span>{t.no_bukti}</span></div>
      <div className="s-row"><span>Waktu</span><span>{tanggalWaktu(t.waktu)}</span></div>
      <div className="s-row"><span>Nasabah</span><span style={{ textAlign: 'right' }}>{t.nasabah_nama}</span></div>
      <div className="s-row"><span>Rekening</span><span>{t.no_rekening}</span></div>
      {t.kelas_nama ? <div className="s-row"><span>Kelas</span><span>{t.kelas_nama}</span></div> : null}
      <div className="s-line" />
      <div className="s-row s-big"><span>{masuk ? 'SETOR' : 'TARIK'}</span><span>{rupiah(nominal)}</span></div>
      {!masuk && Number(t.potongan || 0) > 0 ? (
        <>
          <div className="s-row"><span>{namaPotongan(sekolah)}</span><span>- {rupiah(Number(t.potongan))}</span></div>
          <div className="s-row bold"><span>DITERIMA</span><span>{rupiah(nominal - Number(t.potongan))}</span></div>
        </>
      ) : null}
      <div style={{ fontStyle: 'italic' }}>({terbilang(!masuk && Number(t.potongan || 0) > 0 ? nominal - Number(t.potongan) : nominal)})</div>
      {t.status === 'sukses' ? <div className="s-row"><span>Saldo akhir</span><span className="bold">{rupiah(t.saldo_setelah)}</span></div> : <div className="bold">Status: MENUNGGU PERSETUJUAN</div>}
      {t.keterangan ? <div>Ket: {t.keterangan}</div> : null}
      <div className="s-line" />
      <div className="s-row"><span>Petugas</span><span>{t.petugas_nama || '-'}</span></div>
      <div className="s-center" style={{ marginTop: '2mm' }}>Terima kasih telah menabung</div>
      <div className="s-center">— simpan bukti ini —</div>
    </>
  );
}

/** Nama potongan + persen, mis. "Jasa pengelola 2,5%" */
function namaPotongan(s: Sekolah): string {
  return `${s.pengaturan.potongan_nama || 'Jasa pengelola'} ${fmtPersen(s.pengaturan.potongan_persen || 0)}`;
}

/** Kuitansi resmi setengah A4 (A5 mendatar) untuk printer biasa: kop surat + tanda tangan */
function KuitansiA5({ t, sekolah }: { t: HasilTransaksi; sekolah: Sekolah }) {
  const masuk = Number(t.kredit) > 0;
  const nominal = masuk ? t.kredit : t.debit;
  const judul = (t.status === 'menunggu' ? 'BUKTI PENGAJUAN ' : 'KUITANSI ') + JENIS_LABEL[t.jenis].toUpperCase() + ' TABUNGAN';
  return (
    <div className="sheet kuitansi-a5" style={{ width: '190mm' }}>
      <Kop sekolah={sekolah} kecil />
      <div className="doc-title" style={{ fontSize: '12pt', margin: '1mm 0 3mm' }}>{judul}</div>
      <table className="ka5-tabel">
        <tbody>
          <tr><td>No. bukti</td><td>: <b>{t.no_bukti}</b></td><td>Tanggal</td><td>: {tanggalWaktu(t.waktu)}</td></tr>
          <tr><td>Nama siswa</td><td>: <b>{t.nasabah_nama}</b></td><td>No. rekening</td><td>: {t.no_rekening}</td></tr>
          <tr><td>Kelas</td><td>: {t.kelas_nama || '-'}</td><td>{t.tanggal ? 'Tgl terima' : ''}</td><td>{t.tanggal ? ': ' + tanggal(t.tanggal) : ''}</td></tr>
        </tbody>
      </table>
      <div className="ka5-nominal">
        <span>{masuk ? 'Jumlah setoran' : 'Jumlah penarikan'}</span>
        <b>{rupiah(nominal)}</b>
      </div>
      {!masuk && Number(t.potongan || 0) > 0 ? (
        <div className="ka5-potongan">
          <span>{namaPotongan(sekolah)}: <b>− {rupiah(Number(t.potongan))}</b></span>
          <span>Uang diterima: <b>{rupiah(nominal - Number(t.potongan))}</b></span>
        </div>
      ) : null}
      <div className="ka5-terbilang">Terbilang{!masuk && Number(t.potongan || 0) > 0 ? ' (uang diterima)' : ''}: <i>{terbilang(!masuk && Number(t.potongan || 0) > 0 ? nominal - Number(t.potongan) : nominal)}</i></div>
      <div className="ka5-bawah">
        <span>{t.status === 'sukses' ? <>Saldo setelah transaksi: <b>{rupiah(t.saldo_setelah)}</b></> : <b>Status: menunggu persetujuan</b>}</span>
        {t.keterangan ? <span>Ket: {t.keterangan}</span> : null}
      </div>
      <TtdRow
        kota={sekolah.kota}
        tanggal={tanggal(t.waktu)}
        items={[{ jabatan: masuk ? 'Penyetor (wali/siswa)' : 'Penerima (wali/siswa)' }, { jabatan: 'Petugas', nama: t.petugas_nama }]}
      />
    </div>
  );
}

export type UkuranKuitansi = '58' | '80' | 'A6' | 'A5';

export function KuitansiSheet({ t, sekolah, ukuran }: { t: HasilTransaksi; sekolah: Sekolah; ukuran: UkuranKuitansi }) {
  if (ukuran === 'A5') return <KuitansiA5 t={t} sekolah={sekolah} />;
  const w = ukuran === 'A6' ? '105mm' : ukuran + 'mm';
  return (
    <div className="sheet struk" style={{ width: w, fontSize: ukuran === '58' ? '8pt' : '9pt', padding: ukuran === 'A6' ? '6mm 8mm' : '2mm 3mm' }}>
      <Isi t={t} sekolah={sekolah} />
    </div>
  );
}

/** Format kuitansi terakhir yang dipilih di perangkat ini (bawaan: pengaturan sekolah) */
export function ukuranKuitansi(sekolah: Sekolah): UkuranKuitansi {
  try {
    const v = localStorage.getItem('mb-kuitansi');
    if (v === '58' || v === '80' || v === 'A6' || v === 'A5') return v;
  } catch {
    /* abaikan */
  }
  return sekolah.pengaturan.ukuran_struk || '58';
}

export function cetakKuitansi(t: HasilTransaksi, sekolah: Sekolah, ukuran?: UkuranKuitansi) {
  const u = ukuran || ukuranKuitansi(sekolah);
  if (ukuran) {
    try {
      localStorage.setItem('mb-kuitansi', ukuran);
    } catch {
      /* abaikan */
    }
  }
  return cetak(<KuitansiSheet t={t} sekolah={sekolah} ukuran={u} />, {
    size: u === 'A5' ? 'A5 landscape' : u === 'A6' ? 'A6' : `${u}mm auto`,
    margin: u === 'A5' ? '8mm 10mm' : '0',
    title: t.no_bukti,
  });
}
