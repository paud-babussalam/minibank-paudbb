import type { ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';

let root: Root | null = null;
let timerBersih = 0;
let antrian: Promise<void> = Promise.resolve();

function pageStyle(css: string) {
  let el = document.getElementById('print-page-style');
  if (!el) {
    el = document.createElement('style');
    el.id = 'print-page-style';
    document.head.appendChild(el);
  }
  el.textContent = css;
}

async function tungguGambar(container: HTMLElement) {
  const imgs = Array.from(container.querySelectorAll('img'));
  await Promise.all(
    imgs.map((img) =>
      img.complete
        ? Promise.resolve()
        : new Promise<void>((r) => {
            img.onload = () => r();
            img.onerror = () => r();
            window.setTimeout(r, 3000);
          }),
    ),
  );
  if (document.fonts?.ready) await Promise.race([document.fonts.ready, new Promise((r) => window.setTimeout(r, 1500))]);
}

export interface PrintOpts {
  /** ukuran halaman CSS, mis. "A4", "A4 landscape", "58mm auto", "220mm 110mm" */
  size: string;
  /** margin halaman CSS, default 10mm */
  margin?: string;
  title?: string;
}

/**
 * Cetak komponen React: dirender ke #print-root, lalu window.print().
 * Pengguna dapat memilih "Simpan sebagai PDF" pada dialog cetak.
 */
export function cetak(node: ReactNode, opts: PrintOpts): Promise<void> {
  // antrekan agar cetakan beruntun tidak saling menimpa
  antrian = antrian.then(() => cetakSekarang(node, opts)).catch(() => undefined);
  return antrian;
}

async function cetakSekarang(node: ReactNode, opts: PrintOpts): Promise<void> {
  window.clearTimeout(timerBersih);
  const el = document.getElementById('print-root');
  if (!el) return;
  if (!root) root = createRoot(el);
  pageStyle(`@page { size: ${opts.size.replace(' auto', ' 297mm')}; margin: ${opts.margin ?? '10mm'}; }`);
  flushSync(() => root?.render(node));
  await tungguGambar(el);
  if (/ auto$/.test(opts.size)) {
    // kertas gulung (thermal): tinggi halaman mengikuti isi
    el.style.display = 'block';
    const tinggiMm = Math.ceil((el.scrollHeight * 25.4) / 96) + 6;
    el.style.display = '';
    pageStyle(`@page { size: ${opts.size.replace(' auto', ` ${tinggiMm}mm`)}; margin: ${opts.margin ?? '0'}; }`);
  }
  const judulLama = document.title;
  if (opts.title) document.title = opts.title;
  await new Promise((r) => window.setTimeout(r, 120));
  try {
    window.print();
  } finally {
    document.title = judulLama;
    timerBersih = window.setTimeout(() => root?.render(null), 500);
  }
}

/** Ukuran amplop yang umum di Indonesia (mm) */
export const UKURAN_AMPLOP: Record<string, { label: string; w: number; h: number }> = {
  DL: { label: 'DL (220 × 110 mm)', w: 220, h: 110 },
  A90: { label: 'Amplop 90 / Panjang (230 × 105 mm)', w: 230, h: 105 },
  C5: { label: 'C5 (229 × 162 mm)', w: 229, h: 162 },
  C6: { label: 'C6 / Kecil (162 × 114 mm)', w: 162, h: 114 },
  KUSTOM: { label: 'Ukuran kustom', w: 220, h: 110 },
};
