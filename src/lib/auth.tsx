import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase, supabaseConfigured } from './supabase';
import type { Profile, Sekolah, Pengaturan, Fitur } from './types';
import { navigate } from './router';
import { setZona } from './format';
import { setTemaSekolah } from './tema';

export const DEFAULT_FITUR: Fitur = {
  slip_setoran: true,
  total_kontrol: true,
  tanggal_terima: true,
  batal_petugas: true,
  peringatan_nominal: true,
  rekap_wa: true,
  persetujuan: true,
  portal: true,
  kas_bank: true,
  cetak_buku: true,
  kartu: true,
  amplop: true,
  bendahara: false,
  potongan: false,
  pembagian: true,
};

export const DEFAULT_PENGATURAN: Pengaturan = {
  fitur: DEFAULT_FITUR,
  mode_tutup_kas: 'periode',
  periode_tutup_kas: 'mingguan',
  hari_tutup_kas: 5,
  maks_hari_mundur: 7,
  batas_peringatan: 100000,
  auto_logout_menit: 30,
  batas_kas_tangan: 1000000,
  zona_waktu: 'Asia/Makassar',
  prefix_rekening: 'BSL',
  batas_tarik_persetujuan: 100000,
  saldo_minimal: 0,
  nominal_cepat: [2000, 5000, 10000, 20000, 50000],
  ukuran_struk: '58',
  pesan_amplop: 'Terima kasih telah rajin menabung. Semoga menjadi bekal yang penuh berkah.',
  ukuran_amplop: 'DL',
  amplop_kustom: { lebar: 220, tinggi: 110 },
  periode_pembagian: '',
  kota: '',
  url_portal: '',
  kop_judul: 'PENDIDIKAN ANAK USIA DINI ( PAUD ) PAUD BABUSSALAM',
  kop_wilayah: 'Desa Senggigi Kecamatan Batulayar Kabupaten Lombok Barat',
  mode_buku: 'tulis',
  tema: 'tosca',
  potongan_persen: 2.5,
  potongan_nama: 'Jasa pengelola',
  urutan_nasabah: 'nama',
  cetak_buku: {
    margin_atas_mm: 22,
    margin_kiri_mm: 8,
    tinggi_baris_mm: 5,
    baris_per_halaman: 24,
    lebar_halaman_mm: 150,
    tinggi_halaman_mm: 200,
    kolom: { tanggal: 0, kode: 22, debit: 36, kredit: 66, saldo: 96, paraf: 128 },
    lewati_baris_setelah: 0,
    tinggi_lipatan_mm: 0,
  },
};

export function mergePengaturan(p: Partial<Pengaturan> | null | undefined): Pengaturan {
  const src = p || {};
  return {
    ...DEFAULT_PENGATURAN,
    ...src,
    fitur: { ...DEFAULT_FITUR, ...(src.fitur || {}) },
    amplop_kustom: { ...DEFAULT_PENGATURAN.amplop_kustom, ...(src.amplop_kustom || {}) },
    cetak_buku: {
      ...DEFAULT_PENGATURAN.cetak_buku,
      ...(src.cetak_buku || {}),
      kolom: { ...DEFAULT_PENGATURAN.cetak_buku.kolom, ...(src.cetak_buku?.kolom || {}) },
    },
    nominal_cepat: Array.isArray(src.nominal_cepat) && src.nominal_cepat.length ? src.nominal_cepat.map(Number) : DEFAULT_PENGATURAN.nominal_cepat,
  };
}

export const SEKOLAH_KOSONG: Sekolah = {
  id: 1,
  nama: 'PAUD Babussalam',
  npsn: null,
  alamat: 'Jl. Raya Senggigi Dusun Mangsit Rt: 02 Kode Pos:83355',
  telepon: '087805777230',
  email: 'paudbabussalam2@gmail.com',
  kota: 'Senggigi',
  kepsek: null,
  nip_kepsek: null,
  bendahara: null,
  logo_url: null,
  ttd_kepsek_url: null,
  ttd_bendahara_url: null,
  pengaturan: DEFAULT_PENGATURAN,
};

interface AuthCtx {
  ready: boolean;
  userId: string | null;
  email: string | null;
  profile: Profile | null;
  sekolah: Sekolah;
  recovery: boolean;
  setRecovery: (v: boolean) => void;
  refreshProfile: () => Promise<void>;
  refreshSekolah: () => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);

export function useAuth(): AuthCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth harus di dalam AuthProvider');
  return c;
}

export function useSekolah(): Sekolah {
  return useAuth().sekolah;
}

export function useFitur(): Fitur {
  return useAuth().sekolah.pengaturan.fitur;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [sekolah, setSekolah] = useState<Sekolah>(SEKOLAH_KOSONG);
  const [recovery, setRecovery] = useState(false);
  useEffect(() => setZona(sekolah.pengaturan.zona_waktu), [sekolah.pengaturan.zona_waktu]);
  useEffect(() => setTemaSekolah(sekolah.pengaturan.tema), [sekolah.pengaturan.tema]);

  const loadSekolahPublik = useCallback(async () => {
    const { data } = await supabase.rpc('fn_info_sekolah');
    if (data) {
      setSekolah((s) => ({ ...s, ...(data as Partial<Sekolah>), pengaturan: mergePengaturan((data as Sekolah).pengaturan) }));
    }
  }, []);

  const refreshSekolah = useCallback(async () => {
    const { data, error } = await supabase.from('sekolah').select('*').eq('id', 1).maybeSingle();
    if (!error && data) {
      setSekolah({ ...SEKOLAH_KOSONG, ...(data as Sekolah), pengaturan: mergePengaturan((data as Sekolah).pengaturan) });
    } else {
      await loadSekolahPublik();
    }
  }, [loadSekolahPublik]);

  const loadProfile = useCallback(async (uid: string | null) => {
    if (!uid) {
      setProfile(null);
      return;
    }
    const { data } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle();
    setProfile((data as Profile) || null);
    if (data && (data as Profile).aktif) await refreshSekolah();
  }, [refreshSekolah]);

  useEffect(() => {
    if (!supabaseConfigured) {
      setReady(true);
      return;
    }
    let alive = true;
    loadSekolahPublik().catch(() => undefined);
    supabase.auth.getSession().then(async ({ data }) => {
      const s = data.session;
      if (!alive) return;
      setUserId(s?.user.id ?? null);
      setEmail(s?.user.email ?? null);
      await loadProfile(s?.user.id ?? null).catch(() => undefined);
      if (alive) setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setRecovery(true);
        navigate('/reset-password', true);
      }
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') {
        const uid = session?.user.id ?? null;
        setUserId(uid);
        setEmail(session?.user.email ?? null);
        // jangan await di dalam callback auth (hindari deadlock supabase-js)
        window.setTimeout(() => {
          loadProfile(uid).catch(() => undefined);
        }, 0);
      }
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile, loadSekolahPublik]);

  const refreshProfile = useCallback(() => loadProfile(userId), [loadProfile, userId]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setProfile(null);
    setUserId(null);
    navigate('/login', true);
  }, []);

  return (
    <Ctx.Provider value={{ ready, userId, email, profile, sekolah, recovery, setRecovery, refreshProfile, refreshSekolah, signOut }}>
      {children}
    </Ctx.Provider>
  );
}
