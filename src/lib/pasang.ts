/** Pemasangan aplikasi (PWA): tombol "Pasang aplikasi" di browser & Android, petunjuk untuk iPhone. */
interface PromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let tertunda: PromptEvent | null = null;

export function sudahTerpasang(): boolean {
  try {
    return window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
  } catch {
    return false;
  }
}

export function isIOS(): boolean {
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && 'ontouchend' in document);
}

/** true bila browser siap menampilkan dialog pasang */
export function bisaPasang(): boolean {
  return !!tertunda;
}

export async function pasangSekarang(): Promise<'accepted' | 'dismissed' | 'tidak-tersedia'> {
  if (!tertunda) return 'tidak-tersedia';
  const ev = tertunda;
  tertunda = null;
  await ev.prompt();
  const r = await ev.userChoice;
  window.dispatchEvent(new Event('mb-pasang'));
  return r.outcome;
}

/** Dipanggil sekali saat aplikasi dimuat */
export function siapkanPasang() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    tertunda = e as PromptEvent;
    window.dispatchEvent(new Event('mb-pasang'));
  });
  window.addEventListener('appinstalled', () => {
    tertunda = null;
    window.dispatchEvent(new Event('mb-pasang'));
  });
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register(((import.meta.env.BASE_URL as string | undefined) || '/') + 'sw.js').catch(() => undefined);
    });
  }
}
