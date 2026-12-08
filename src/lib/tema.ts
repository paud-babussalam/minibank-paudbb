/** Tema warna aplikasi. Pilihan per perangkat; bila belum dipilih memakai tema bawaan sekolah. */
export interface TemaInfo { id: string; nama: string; ket: string; warna: [string, string, string] }

export const DAFTAR_TEMA: TemaInfo[] = [
  { id: 'tosca', nama: 'Hijau Tosca', ket: 'Flat, menu putih (bawaan)', warna: ['#0f766e', '#ffffff', '#e7f4f2'] },
  { id: 'babussalam', nama: 'Biru Babussalam', ket: 'Warna logo, menu biru tua', warna: ['#1d4489', '#13306a', '#f0a124'] },
  { id: 'langit', nama: 'Biru Langit', ket: 'Tenang dan segar', warna: ['#0369a1', '#ffffff', '#e6f3fb'] },
  { id: 'daun', nama: 'Hijau Daun', ket: 'Cerah alami', warna: ['#15803d', '#ffffff', '#e8f6ec'] },
  { id: 'ungu', nama: 'Ungu Lembut', ket: 'Ceria untuk PAUD', warna: ['#6d28d9', '#ffffff', '#f1ebfd'] },
  { id: 'senja', nama: 'Oranye Senja', ket: 'Hangat', warna: ['#c2410c', '#ffffff', '#fff0e6'] },
  { id: 'merah', nama: 'Merah Bata', ket: 'Tegas', warna: ['#be123c', '#ffffff', '#fde8ee'] },
];

const KUNCI = 'mb-tema';
let temaSekolah = 'tosca';

function valid(id: string | null | undefined): id is string {
  return !!id && DAFTAR_TEMA.some((t) => t.id === id);
}

/** Pilihan tema perangkat ini ('' = ikuti bawaan sekolah) */
export function temaPerangkat(): string {
  try {
    const v = localStorage.getItem(KUNCI);
    return valid(v) ? v : '';
  } catch {
    return '';
  }
}

export function temaAktif(): string {
  return temaPerangkat() || temaSekolah;
}

export function terapkanTema() {
  const id = temaAktif();
  document.documentElement.setAttribute('data-tema', id);
  // warna bilah judul aplikasi terpasang / browser HP mengikuti tema
  const meta = document.querySelector('meta[name="theme-color"]');
  const t = DAFTAR_TEMA.find((x) => x.id === id);
  if (meta && t) meta.setAttribute('content', id === 'babussalam' ? '#13306a' : t.warna[0]);
}

export function setTemaSekolah(id: string | null | undefined) {
  temaSekolah = valid(id) ? id : 'tosca';
  terapkanTema();
}

export function pilihTema(id: string) {
  try {
    if (id) localStorage.setItem(KUNCI, id);
    else localStorage.removeItem(KUNCI);
  } catch {
    /* abaikan */
  }
  terapkanTema();
  window.dispatchEvent(new Event('mb-tema'));
}

/** Mode gelap/terang (atribut data-theme, sudah ada sebelumnya) */
export function modeGelap(): boolean {
  try {
    return localStorage.getItem('mb-theme') === 'dark';
  } catch {
    return false;
  }
}

export function setModeGelap(gelap: boolean) {
  document.documentElement.setAttribute('data-theme', gelap ? 'dark' : 'light');
  try {
    localStorage.setItem('mb-theme', gelap ? 'dark' : 'light');
  } catch {
    /* abaikan */
  }
  window.dispatchEvent(new Event('mb-tema'));
}

/** Menu ringkas (bawaan: aktif) */
export function menuRingkas(): boolean {
  try {
    return localStorage.getItem('mb-menu-ringkas') !== '0';
  } catch {
    return true;
  }
}

export function setMenuRingkas(v: boolean) {
  try {
    localStorage.setItem('mb-menu-ringkas', v ? '1' : '0');
  } catch {
    /* abaikan */
  }
  window.dispatchEvent(new Event('mb-tema'));
}
