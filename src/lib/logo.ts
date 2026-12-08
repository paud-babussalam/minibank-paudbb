import logoDefault from '../assets/logo-babussalam.png';
import type { Sekolah } from './types';

/** Logo resmi PAUD Babussalam (bawaan). Bisa diganti di Pengaturan → Sekolah. */
export const LOGO_DEFAULT: string = logoDefault;

export function logoSekolah(s: Pick<Sekolah, 'logo_url'> | null | undefined): string {
  return s?.logo_url || LOGO_DEFAULT;
}
