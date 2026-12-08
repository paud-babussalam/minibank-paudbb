import { useMemo } from 'react';
import { qrPath } from '../lib/qr';

interface Props {
  value: string;
  /** ukuran sisi, angka = px, string = satuan CSS (mis. "22mm") */
  size?: number | string;
  className?: string;
}

/** QR Code SVG tajam untuk layar maupun cetak */
export function QRCode({ value, size = 120, className }: Props) {
  const q = useMemo(() => {
    try {
      return qrPath(value);
    } catch {
      return null;
    }
  }, [value]);
  if (!q) return <div className={className} style={{ width: size, height: size }} />;
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox={`0 0 ${q.size} ${q.size}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={'QR ' + value}
      style={{ display: 'block', background: '#fff' }}
    >
      <rect width={q.size} height={q.size} fill="#fff" />
      <path d={q.path} fill="#000" />
    </svg>
  );
}

/** Isi QR pada buku tabungan / kartu */
export function isiQRBuku(qrToken: string | null | undefined): string {
  return 'MBPB:' + (qrToken || '');
}

/** URL portal nasabah (untuk QR di amplop) */
export function urlPortal(noRek: string | null | undefined, base?: string): string {
  const root = (base && base.trim()) || window.location.origin + window.location.pathname;
  return root.replace(/#.*$/, '').replace(/\?.*$/, '').replace(/index\.html$/, '').replace(/\/?$/, '/') + '#/portal?rek=' + encodeURIComponent(noRek || '');
}
