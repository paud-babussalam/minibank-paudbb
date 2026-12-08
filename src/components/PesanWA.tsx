import { waLink } from '../lib/format';
import { toast } from '../lib/toast';
import { Icon } from './Icon';

/** Salin teks ke clipboard; cadangan untuk browser lama / tanpa izin clipboard. */
export async function salinTeks(teks: string, pesanOk = 'Pesan disalin. Tempel di WhatsApp/SMS.'): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(teks);
      toast.success(pesanOk);
      return true;
    }
  } catch {
    /* coba cara cadangan */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = teks;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    if (ok) {
      toast.success(pesanOk);
      return true;
    }
  } catch {
    /* gagal */
  }
  toast.error('Gagal menyalin otomatis. Blok teks lalu salin manual.');
  return false;
}

/** Tautan WhatsApp tanpa nomor: WhatsApp terbuka dan pengguna memilih kontak/grup sendiri. */
export function waTanpaNomor(pesan: string): string {
  return `https://wa.me/?text=${encodeURIComponent(pesan)}`;
}

/**
 * Tombol kirim WhatsApp + salin pesan.
 * Bila nomor HP wali kosong, tombol kirim membuka WhatsApp untuk memilih kontak sendiri.
 */
export function PesanWA({ hp, pesan, kecil, block, labelKirim = 'Kirim', id }: {
  hp: string | null | undefined; pesan: string; kecil?: boolean; block?: boolean; labelKirim?: string; id?: string;
}) {
  const link = waLink(hp, pesan);
  const cls = 'btn btn-secondary' + (kecil ? ' btn-sm' : '') + (block ? ' btn-block' : '');
  return (
    <span className="pesan-wa" style={block ? { display: 'flex', gap: 8, width: '100%' } : undefined}>
      <a className={cls} style={block ? { flex: 1 } : undefined} href={link || waTanpaNomor(pesan)} target="_blank" rel="noreferrer"
        title={link ? 'Kirim ke nomor wali' : 'Nomor HP belum ada — WhatsApp terbuka, pilih kontak sendiri'}>
        <Icon name="whatsapp" /> {link ? labelKirim : 'Pilih kontak'}
      </a>
      <button type="button" className={'btn btn-ghost' + (kecil ? ' btn-sm' : '')} onClick={() => void salinTeks(pesan)} title="Salin pesan" aria-label="Salin pesan" id={id}>
        <Icon name="copy" />{kecil ? null : ' Salin pesan'}
      </button>
    </span>
  );
}
