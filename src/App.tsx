import { useEffect, useState, type ReactNode } from 'react';
import { AuthProvider, useAuth } from './lib/auth';
import { ToastHost } from './lib/toast';
import { matchPath, navigate, useLocation } from './lib/router';
import { bolehAkses, fiturAktif } from './lib/menu';
import { Alert, ConfirmHost, Loading } from './components/ui';
import { Layout } from './components/Layout';
import { sudahTerpasang } from './lib/pasang';
import { DaftarPage, LoginPage, LupaPasswordPage, MenungguAktivasi, ResetPasswordPage } from './pages/Auth';
import { DashboardPage } from './pages/Dashboard';
import { NasabahListPage } from './pages/Nasabah';
import { NasabahDetailPage } from './pages/NasabahDetail';
import { KelasPage, NaikKelasPage } from './pages/Kelas';
import { ProfilPage } from './pages/Profil';
import { KolektifPage, TransaksiPage } from './pages/Transaksi';
import { PersetujuanPage, RiwayatPage } from './pages/Riwayat';
import { ScanBeruntunPage, ScanModal } from './pages/Scan';
import { LaporanPage } from './pages/Laporan';
import { CetakBukuPage } from './pages/CetakBuku';
import { KartuPage } from './pages/Kartu';
import { AmplopPage } from './pages/Amplop';
import { KasBankPage, TutupKasPage } from './pages/Kas';
import { AuditPage, BackupPage, PengaturanPage, PenggunaPage, TutupBukuPage } from './pages/Sistem';
import { PortalApp } from './portal/Portal';
import { SlipPage } from './pages/Slip';
import { RekapWAPage } from './pages/RekapWA';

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

  if (p === '/portal' || p.startsWith('/portal/')) return ready ? <PortalApp /> : null;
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
      {isi}
      <ScanModal open={scanOpen} onClose={() => setScanOpen(false)} />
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
