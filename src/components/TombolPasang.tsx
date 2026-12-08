import { useEffect, useState } from 'react';
import { Button, Modal } from './ui';
import { Icon } from './Icon';
import { bisaPasang, isIOS, pasangSekarang, sudahTerpasang } from '../lib/pasang';
import { toast } from '../lib/toast';

/** Tombol "Pasang aplikasi": dialog pasang bawaan (Chrome/Edge/Android) atau petunjuk (iPhone & browser lain) */
export function TombolPasang({ block, kecil, label = 'Pasang aplikasi' }: { block?: boolean; kecil?: boolean; label?: string }) {
  const [, setVer] = useState(0);
  const [petunjuk, setPetunjuk] = useState(false);
  useEffect(() => {
    const h = () => setVer((v) => v + 1);
    window.addEventListener('mb-pasang', h);
    return () => window.removeEventListener('mb-pasang', h);
  }, []);
  if (sudahTerpasang()) return null;

  const klik = async () => {
    if (bisaPasang()) {
      const r = await pasangSekarang();
      if (r === 'accepted') toast.success('Aplikasi sedang dipasang. Buka dari layar utama / menu aplikasi.');
      return;
    }
    setPetunjuk(true);
  };
  const ios = isIOS();
  return (
    <>
      <Button variant="secondary" icon="download" block={block} size={kecil ? 'sm' : undefined} onClick={() => void klik()} id="btn-pasang">{label}</Button>
      <Modal open={petunjuk} onClose={() => setPetunjuk(false)} title="Pasang aplikasi" footer={<Button onClick={() => setPetunjuk(false)}>Mengerti</Button>}>
        {ios ? (
          <ol className="stack" style={{ paddingLeft: 18, margin: 0, gap: 8 }}>
            <li>Buka halaman ini dengan <b>Safari</b>.</li>
            <li>Ketuk tombol <b>Bagikan</b> <Icon name="upload" size={15} /> di bawah layar.</li>
            <li>Pilih <b>Tambahkan ke Layar Utama</b> (Add to Home Screen), lalu <b>Tambah</b>.</li>
            <li>Ikon <b>Mini Bank</b> muncul di layar utama seperti aplikasi biasa.</li>
          </ol>
        ) : (
          <div className="stack" style={{ gap: 10 }}>
            <div><b>Android (Chrome):</b> ketuk menu <b>⋮</b> di kanan atas, lalu <b>Instal aplikasi</b> / <b>Tambahkan ke layar utama</b>.</div>
            <div><b>Laptop (Chrome / Edge):</b> klik ikon <b>pasang</b> <Icon name="download" size={15} /> di ujung kanan kolom alamat, atau menu <b>⋮ → Simpan dan bagikan → Instal halaman sebagai aplikasi</b>.</div>
            <div className="small muted">Bila pilihan itu belum muncul, muat ulang halaman sekali lalu coba lagi. Browser seperti Firefox di laptop belum mendukung pemasangan; gunakan Chrome atau Edge.</div>
          </div>
        )}
      </Modal>
    </>
  );
}
