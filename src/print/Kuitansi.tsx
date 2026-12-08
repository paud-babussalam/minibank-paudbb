import type { HasilTransaksi, Sekolah } from '../lib/types';
import { JENIS_LABEL } from '../lib/types';
import { rupiah, tanggalWaktu, terbilang } from '../lib/format';
import { cetak } from '../lib/print';
import { logoSekolah } from '../lib/logo';
import { barisKop } from './Kop';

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
      <div style={{ fontStyle: 'italic' }}>({terbilang(nominal)})</div>
      {t.status === 'sukses' ? <div className="s-row"><span>Saldo akhir</span><span className="bold">{rupiah(t.saldo_setelah)}</span></div> : <div className="bold">Status: MENUNGGU PERSETUJUAN</div>}
      {t.keterangan ? <div>Ket: {t.keterangan}</div> : null}
      <div className="s-line" />
      <div className="s-row"><span>Petugas</span><span>{t.petugas_nama || '-'}</span></div>
      <div className="s-center" style={{ marginTop: '2mm' }}>Terima kasih telah menabung</div>
      <div className="s-center">— simpan bukti ini —</div>
    </>
  );
}

export function KuitansiSheet({ t, sekolah, ukuran }: { t: HasilTransaksi; sekolah: Sekolah; ukuran: '58' | '80' | 'A6' }) {
  const w = ukuran === 'A6' ? '105mm' : ukuran + 'mm';
  return (
    <div className="sheet struk" style={{ width: w, fontSize: ukuran === '58' ? '8pt' : '9pt', padding: ukuran === 'A6' ? '6mm 8mm' : '2mm 3mm' }}>
      <Isi t={t} sekolah={sekolah} />
    </div>
  );
}

export function cetakKuitansi(t: HasilTransaksi, sekolah: Sekolah, ukuran?: '58' | '80' | 'A6') {
  const u = ukuran || sekolah.pengaturan.ukuran_struk || '58';
  return cetak(<KuitansiSheet t={t} sekolah={sekolah} ukuran={u} />, {
    size: u === 'A6' ? 'A6' : `${u}mm auto`,
    margin: u === 'A6' ? '0' : '0',
    title: t.no_bukti,
  });
}
