import { supabase } from './supabase';
import type { Kelas, Nasabah, TahunAjaran } from './types';

/** Terjemahkan pesan error teknis menjadi bahasa yang mudah dipahami */
export function pesanError(msg: string | undefined | null): string {
  const m = msg || 'Terjadi kesalahan';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Tidak dapat terhubung ke server. Periksa koneksi internet.';
  if (/JWT expired|invalid JWT/i.test(m)) return 'Sesi login berakhir. Silakan masuk kembali.';
  if (/permission denied|row-level security/i.test(m)) return 'Akses ditolak untuk aksi ini.';
  if (/Invalid login credentials/i.test(m)) return 'Email atau kata sandi salah.';
  if (/Email not confirmed/i.test(m)) return 'Email belum dikonfirmasi. Periksa kotak masuk email Anda.';
  if (/User already registered/i.test(m)) return 'Email sudah terdaftar.';
  if (/Password should be at least/i.test(m)) return 'Kata sandi minimal 6 karakter.';
  if (/duplicate key value.*kelas_tahun_ajaran_id_kode/i.test(m)) return 'Kode kelas sudah dipakai di tahun ajaran ini.';
  if (/duplicate key value.*tahun_ajaran_nama/i.test(m)) return 'Nama tahun ajaran sudah ada.';
  if (/duplicate key value.*nis/i.test(m)) return 'NIS sudah dipakai nasabah lain.';
  if (/kelas_kode_check/i.test(m)) return 'Kode kelas hanya huruf besar/angka, maksimal 8 karakter.';
  if (/violates foreign key constraint/i.test(m)) return 'Data masih dipakai oleh data lain sehingga tidak dapat dihapus.';
  return m;
}

type Resp = { data: unknown; error: { message: string } | null; count?: number | null };

/** Panggil fungsi RPC; lempar Error berbahasa Indonesia bila gagal */
/** Fungsi yang mengubah data kas/transaksi: setelah berhasil, ringkasan (lonceng, beranda) dimuat ulang */
const MENGUBAH = new Set([
  'fn_setor', 'fn_tarik', 'fn_setor_kolektif', 'fn_proses_penarikan', 'fn_koreksi', 'fn_batal_petugas',
  'fn_tutup_kas', 'fn_buka_kas', 'fn_catat_kas_bank', 'fn_hapus_kas_bank', 'fn_tambah_nasabah', 'fn_impor_nasabah',
  'fn_isi_data_contoh', 'fn_hapus_data_contoh', 'fn_tandai_cetak', 'fn_atur_posisi_cetak',
]);

export async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = (await supabase.rpc(fn, args)) as Resp;
  if (error) throw new Error(pesanError(error.message));
  if (MENGUBAH.has(fn)) window.dispatchEvent(new Event('mb-data-berubah'));
  return data as T;
}

/** Jalankan query builder; lempar Error bila gagal */
export async function run<T>(b: PromiseLike<Resp>): Promise<T> {
  const { data, error } = await b;
  if (error) throw new Error(pesanError(error.message));
  return data as T;
}

export async function runCount<T>(b: PromiseLike<Resp>): Promise<{ data: T; count: number }> {
  const { data, error, count } = await b;
  if (error) throw new Error(pesanError(error.message));
  return { data: data as T, count: count ?? 0 };
}

export async function getTahunAjaran(): Promise<TahunAjaran[]> {
  return run<TahunAjaran[]>(supabase.from('tahun_ajaran').select('*').order('mulai', { ascending: false }));
}

export async function getTahunAktif(): Promise<TahunAjaran | null> {
  return run<TahunAjaran | null>(supabase.from('tahun_ajaran').select('*').eq('aktif', true).maybeSingle());
}

/** Kelas pada tahun ajaran aktif (atau tahun tertentu) */
export async function getKelas(tahunId?: string | null): Promise<Kelas[]> {
  let tid = tahunId;
  if (!tid) {
    const ta = await getTahunAktif();
    if (!ta) return [];
    tid = ta.id;
  }
  return run<Kelas[]>(supabase.from('kelas').select('*').eq('tahun_ajaran_id', tid).order('urutan').order('nama'));
}

export async function getNasabah(id: string): Promise<Nasabah | null> {
  return run<Nasabah | null>(supabase.from('v_nasabah').select('*').eq('id', id).maybeSingle());
}

/** Cari nasabah untuk kolom pencarian (nama, no rekening, NIS) */
export async function cariNasabah(kata: string, hanyaAktif = true, limit = 8): Promise<Nasabah[]> {
  const k = kata.trim().replace(/[%,()]/g, ' ').trim();
  if (!k) return [];
  let b = supabase
    .from('v_nasabah')
    .select('*')
    .or(`nama.ilike.%${k}%,no_rekening.ilike.%${k}%,nis.ilike.%${k}%,panggilan.ilike.%${k}%`)
    .order('nama')
    .limit(limit);
  if (hanyaAktif) b = b.eq('status', 'aktif');
  return run<Nasabah[]>(b);
}

/** Ambil semua baris (paging otomatis, batas PostgREST 1000 per permintaan) */
export async function ambilSemua<T>(make: (from: number, to: number) => PromiseLike<Resp>, max = 20000): Promise<T[]> {
  const out: T[] = [];
  const step = 1000;
  for (let from = 0; from < max; from += step) {
    const rows = await run<T[]>(make(from, from + step - 1));
    out.push(...rows);
    if (rows.length < step) break;
  }
  return out;
}

/** Perkecil gambar sebelum diunggah (hemat penyimpanan) */
export async function perkecilGambar(file: File, maxSisi = 600, mime = 'image/jpeg', kualitas = 0.85): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('File gambar tidak valid'));
      i.src = url;
    });
    const skala = Math.min(1, maxSisi / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * skala));
    c.height = Math.max(1, Math.round(img.height * skala));
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('Canvas tidak tersedia');
    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
    }
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('Gagal memproses gambar'))), mime, kualitas));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function unggah(bucket: 'sekolah' | 'privat', path: string, blob: Blob): Promise<string> {
  const { error } = await supabase.storage.from(bucket).upload(path, blob, { upsert: true, contentType: blob.type || 'image/png', cacheControl: '3600' });
  if (error) throw new Error(pesanError(error.message));
  return path;
}

export function urlPublik(path: string): string {
  return supabase.storage.from('sekolah').getPublicUrl(path).data.publicUrl;
}

const cacheSigned = new Map<string, { url: string; exp: number }>();
export async function urlPrivat(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  const c = cacheSigned.get(path);
  if (c && c.exp > Date.now()) return c.url;
  const { data, error } = await supabase.storage.from('privat').createSignedUrl(path, 3600);
  if (error || !data) return null;
  cacheSigned.set(path, { url: data.signedUrl, exp: Date.now() + 50 * 60 * 1000 });
  return data.signedUrl;
}

export function acak(n = 8): string {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return Array.from(a, (x) => x.toString(16).padStart(2, '0')).join('');
}
