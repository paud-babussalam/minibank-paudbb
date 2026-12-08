import { Suspense, lazy, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { AuthProvider, useAuth } from './lib/auth';
import { ToastHost } from './lib/toast';
import { matchPath, navigate, useLocation } from './lib/router';
import { bolehAkses, fiturAktif } from './lib/menu';
import { Alert, ConfirmHost, Loading } from './components/ui';
import { Layout } from './components/Layout';
import { sudahTerpasang } from './lib/pasang';
import { DaftarPage, LoginPage, LupaPasswordPage, MenungguAktivasi, ResetPasswordPage } from './pages/Auth';
// Halaman dimuat sesuai kebutuhan (tidak sekaligus) agar aplikasi lebih ringan
type Halaman = ComponentType<Record<string, unknown>>;
const muat = <T,>(f: () => Promise<T>, nama: keyof T) => lazy(() => f().then((m) => ({ default: m[nama] as unknown as Halaman })));
const DashboardPage = muat(() => import('./pages/Dashboard'), 'DashboardPage');
const NasabahListPage = muat(() => import('./pages/Nasabah'), 'NasabahListPage');
const NasabahDetailPage = muat(() => import('./pages/NasabahDetail'), 'NasabahDetailPage');
const KelasPage = muat(() => import('./pages/Kelas'), 'KelasPage');
const NaikKelasPage = muat(() => import('./pages/Kelas'), 'NaikKelasPage');
const ProfilPage = muat(() => import('./pages/Profil'), 'ProfilPage');
const TransaksiPage = muat(() => import('./pages/Transaksi'), 'TransaksiPage');
const KolektifPage = muat(() => import('./pages/Transaksi'), 'KolektifPage');
const RiwayatPage = muat(() => import('./pages/Riwayat'), 'RiwayatPage');
const PersetujuanPage = muat(() => import('./pages/Riwayat'), 'PersetujuanPage');
const ScanBeruntunPage = muat(() => import('./pages/Scan'), 'ScanBeruntunPage');
const ScanModal = muat(() => import('./pages/Scan'), 'ScanModal');
const LaporanPage = muat(() => import('./pages/Laporan'), 'LaporanPage');
const CetakBukuPage = muat(() => import('./pages/CetakBuku'), 'CetakBukuPage');
const KartuPage = muat(() => import('./pages/Kartu'), 'KartuPage');
const AmplopPage = muat(() => import('./pages/Amplop'), 'AmplopPage');
const KasBankPage = muat(() => import('./pages/Kas'), 'KasBankPage');
const TutupKasPage = muat(() => import('./pages/Kas'), 'TutupKasPage');
const AuditPage = muat(() => import('./pages/Sistem'), 'AuditPage');
const BackupPage = muat(() => import('./pages/Sistem'), 'BackupPage');
const PengaturanPage = muat(() => import('./pages/Sistem'), 'PengaturanPage');
const PenggunaPage = muat(() => import('./pages/Sistem'), 'PenggunaPage');
const TutupBukuPage = muat(() => import('./pages/Sistem'), 'TutupBukuPage');
const PortalApp = muat(() => import('./portal/Portal'), 'PortalApp');
const SlipPage = muat(() => import('./pages/Slip'), 'SlipPage');
const RekapWAPage = muat(() => import('./pages/RekapWA'), 'RekapWAPage');
const PembagianPage = muat(() => import('./pages/Pembagian'), 'PembagianPage');

const Memuat = () => <div style={{ padding: 40, display: 'grid', placeItems: 'center' }}><Loading /></div>;

function halaman(path: string): ReactNode {
  const det = matchPath('/nasabah/:id', path);
  if (det) return <NasabahDetailPage key={det.id} id={det.id} />;
  switch (path) {
    case '/': return <DashboardPage />;
    case '/nasabah': return <NasabahListPage />;
    case '/kelas': return <KelasPage />;
    case '/naik-kelas': return <NaikKelasPage />;
    case '/profil': return <ProfilPage />;
    case '/transaksi': return <TransaksiPage />;
    case '/kolektif': return <KolektifPage />;
    case '/riwayat': return <RiwayatPage />;
    case '/persetujuan': return <PersetujuanPage />;
    case '/scan': return <ScanBeruntunPage />;
    case '/laporan': return <LaporanPage />;
    case '/cetak-buku': return <CetakBukuPage />;
    case '/kartu': return <KartuPage />;
    case '/amplop': return <AmplopPage />;
    case '/slip': return <SlipPage />;
    case '/rekap-wa': return <RekapWAPage />;
    case '/pembagian': return <PembagianPage />;
    case '/tutup-kas': return <TutupKasPage />;
    case '/kas-bank': return <KasBankPage />;
    case '/pengguna': return <PenggunaPage />;
    case '/pengaturan': return <PengaturanPage />;
    case '/tutup-buku': return <TutupBukuPage />;
    case '/audit': return <AuditPage />;
    case '/backup': return <BackupPage />;
    default: return null;
  }
}

function Router() {
  const { ready, userId, profile, sekolah } = useAuth();
  const loc = useLocation();
  const p = loc.path;
  const [scanOpen, setScanOpen] = useState(false);

  const bolehScan = profile?.aktif && (profile.peran === 'super_admin' || profile.peran === 'petugas');
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'F2' && bolehScan) {
        e.preventDefault();
        setScanOpen(true);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [bolehScan]);

  useEffect(() => {
    if (userId && profile?.aktif && (p === '/login' || p === '/daftar' || p === '/lupa-password')) navigate('/', true);
  }, [userId, profile, p]);

  // Aplikasi terpasang dibuka oleh wali (sudah pernah masuk portal, bukan petugas): langsung ke portal
  useEffect(() => {
    if (!ready || userId || (p !== '/' && p !== '/login')) return;
    let wali = false;
    try {
      wali = !!localStorage.getItem('mb-portal-token') || localStorage.getItem('mb-terakhir') === 'portal';
    } catch {
      /* abaikan */
    }
    if (wali && sudahTerpasang()) navigate('/portal', true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, userId]);

  useEffect(() => {
    try {
      if (p === '/portal' || p.startsWith('/portal/')) localStorage.setItem('mb-terakhir', 'portal');
      else if (userId) localStorage.setItem('mb-terakhir', 'petugas');
    } catch {
      /* abaikan */
    }
  }, [p, userId]);

  if (p === '/portal' || p.startsWith('/portal/')) return ready ? <Suspense fallback={<Memuat />}><PortalApp /></Suspense> : null;
  if (!ready) return <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}><Loading text="Menyiapkan aplikasi…" /></div>;
  if (p === '/reset-password') return <ResetPasswordPage />;
  if (!userId) {
    if (p === '/daftar') return <DaftarPage />;
    if (p === '/lupa-password') return <LupaPasswordPage />;
    return <LoginPage />;
  }
  if (!profile || !profile.aktif) return <MenungguAktivasi />;

  let isi: ReactNode;
  if (!bolehAkses(p, profile.peran)) isi = <Alert tone="error">Anda tidak memiliki akses ke halaman ini.</Alert>;
  else if (!fiturAktif(p, sekolah.pengaturan.fitur)) isi = <Alert tone="info">Fitur ini sedang dinonaktifkan. Super Admin dapat menyalakannya di Pengaturan → Fitur.</Alert>;
  else isi = halaman(p) ?? <Alert tone="warn">Halaman tidak ditemukan.</Alert>;

  return (
    <Layout onScan={() => setScanOpen(true)}>
      <Suspense fallback={<Memuat />}>{isi}</Suspense>
      {scanOpen ? <Suspense fallback={null}><ScanModal open={scanOpen} onClose={() => setScanOpen(false)} /></Suspense> : null}
    </Layout>
  );
}

export function App() {
  return (
    <AuthProvider>
      <Router />
      <ToastHost />
      <ConfirmHost />
    </AuthProvider>
  );
}
