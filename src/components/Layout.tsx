import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import { Alert, Badge, Button } from './ui';
import { Link, navigate, useLocation } from '../lib/router';
import { MENU, type MenuItem } from '../lib/menu';
import { NasabahPicker } from './NasabahPicker';
import { menuRingkas } from '../lib/tema';
import { TemaPicker } from './TemaPicker';
import { useAuth } from '../lib/auth';
import { PERAN_LABEL } from '../lib/types';
import { rupiah, isoDate, tambahHari } from '../lib/format';
import { toast } from '../lib/toast';
import { akhirPeriodeDari, judulTutupKas, saranPeriode, type SaranPeriode } from '../lib/periodeKas';
import { supabase } from '../lib/supabase';
import { logoSekolah } from '../lib/logo';
import { pasangTabelHp } from '../lib/tabelHp';
import { pasangSkalaPratinjau } from '../lib/skalaPratinjau';

/** Pemberitahuan yang dipakai lonceng dan beranda */
export interface Pemberitahuan {
  jatuhTempo: SaranPeriode | null;
  /** tanggal akhir periode tutup kas yang sedang berjalan */
  akhirBerikut: string | null;
  kasTangan: number;
  pending: number;
}
const PemberitahuanCtx = createContext<Pemberitahuan>({ jatuhTempo: null, akhirBerikut: null, kasTangan: 0, pending: 0 });
export const usePemberitahuan = () => useContext(PemberitahuanCtx);

/** Tutup dropdown bila klik di luar */
function useLuar(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    return () => {
      document.removeEventListener('mousedown', h);
      document.removeEventListener('keydown', k);
    };
  }, [open, close]);
  return ref;
}

interface LayoutProps {
  children: ReactNode;
  onScan: () => void;
}

export function Layout({ children, onScan }: LayoutProps) {
  const { profile, sekolah, signOut } = useAuth();
  const loc = useLocation();
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('mb-collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [, setVer] = useState(0);
  const [segar, setSegar] = useState(0);
  const terakhirMuat = useRef(Date.now());
  const [pending, setPending] = useState(0);
  const [akhirBerikut, setAkhirBerikut] = useState<string | null>(null);
  const [bellOpen, setBellOpen] = useState(false);
  const [temaOpen, setTemaOpen] = useState(false);
  const [lainnyaOpen, setLainnyaOpen] = useState(false);
  const bellRef = useLuar(bellOpen, () => setBellOpen(false));
  const temaRef = useLuar(temaOpen, () => setTemaOpen(false));
  const [kasTangan, setKasTangan] = useState(0);
  const [jatuhTempo, setJatuhTempo] = useState<SaranPeriode | null>(null);
  const peran = profile?.peran;
  const p = sekolah.pengaturan;
  const fitur = p.fitur;

  // Uang tunai di tangan petugas (untuk pengingat batas)
  useEffect(() => {
    if (!p.batas_kas_tangan) return;
    let alive = true;
    supabase.rpc('fn_kas_sistem', { p_sampai: isoDate() }).then(({ data }) => {
      if (alive && data !== null && data !== undefined) setKasTangan(Number(data));
    });
    return () => {
      alive = false;
    };
  }, [segar, p.batas_kas_tangan]);

  // Pengingat tutup kas bila periode (mingguan/bulanan/triwulan) sudah berakhir
  useEffect(() => {
    if (p.mode_tutup_kas !== 'periode' || p.periode_tutup_kas === 'bebas') {
      setJatuhTempo(null);
      setAkhirBerikut(null);
      return;
    }
    let alive = true;
    (async () => {
      const hari = isoDate();
      const { data: last } = await supabase.from('tutup_kas').select('tanggal').eq('dibuka_kembali', false).order('tanggal', { ascending: false }).limit(1).maybeSingle();
      let dari: string | null = last ? tambahHari((last as { tanggal: string }).tanggal, 1) : null;
      if (!dari) {
        const { data: first } = await supabase.from('transaksi').select('tanggal').order('tanggal').limit(1).maybeSingle();
        dari = first ? (first as { tanggal: string }).tanggal : null;
      }
      if (!alive) return;
      setAkhirBerikut(akhirPeriodeDari(dari && dari <= hari ? dari : hari, p.periode_tutup_kas, p.hari_tutup_kas));
      if (!dari || dari > hari) return setJatuhTempo(null);
      const { data: aktif, error: eAktif } = await supabase.rpc('fn_tanggal_aktif_kas', { p_dari: dari, p_sampai: hari });
      if (!alive) return;
      const s = saranPeriode(dari, hari, p, eAktif ? undefined : ((aktif as string[] | null) || []));
      setJatuhTempo(s.jatuhTempo ? s : null);
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segar, p.mode_tutup_kas, p.periode_tutup_kas, p.hari_tutup_kas]);

  // Keluar otomatis bila tidak ada aktivitas
  useEffect(() => {
    const menit = Number(p.auto_logout_menit) || 0;
    if (menit <= 0) return;
    const KEY = 'mb-aktivitas';
    const tandai = () => {
      try {
        localStorage.setItem(KEY, String(Date.now()));
      } catch {
        /* abaikan */
      }
    };
    tandai();
    const ev = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    let last = 0;
    const onAct = () => {
      const now = Date.now();
      if (now - last > 15000) {
        last = now;
        tandai();
      }
    };
    ev.forEach((e) => window.addEventListener(e, onAct, { passive: true }));
    const t = window.setInterval(() => {
      let terakhir = Date.now();
      try {
        terakhir = Number(localStorage.getItem(KEY)) || Date.now();
      } catch {
        /* abaikan */
      }
      if (Date.now() - terakhir > menit * 60000) {
        toast.info(`Anda keluar otomatis karena tidak ada aktivitas selama ${menit} menit.`);
        void signOut();
      }
    }, 20000);
    return () => {
      ev.forEach((e) => window.removeEventListener(e, onAct));
      window.clearInterval(t);
    };
  }, [p.auto_logout_menit, signOut]);

  // Tabel lebar → kartu di layar HP
  const kontenRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = kontenRef.current;
    if (!el) return undefined;
    const a = pasangTabelHp(el);
    const b = pasangSkalaPratinjau(el);
    return () => { a(); b(); };
  }, []);

  // Perubahan tema / mode gelap / menu ringkas dari mana pun
  useEffect(() => {
    const h = () => setVer((v) => v + 1);
    window.addEventListener('mb-tema', h);
    return () => window.removeEventListener('mb-tema', h);
  }, []);

  // Tombol "/" untuk langsung mencari siswa
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const el = document.getElementById('cari-global') as HTMLInputElement | null;
      if (el) {
        e.preventDefault();
        el.focus();
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
    setBellOpen(false);
    setTemaOpen(false);
  }, [loc.path]);

  // Buka otomatis "Lainnya" saat masuk halaman yang ada di dalamnya (tetap bisa ditutup)
  useEffect(() => {
    if (lainnyaAktif) setLainnyaOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loc.path]);

  useEffect(() => {
    let alive = true;
    const load = () =>
      supabase
        .from('transaksi')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'menunggu')
        .then(({ count }) => {
          if (alive) setPending(count ?? 0);
        });
    load();
    return () => {
      alive = false;
    };
  }, [segar]);

  // Ringkasan lonceng dimuat ulang hanya bila perlu: data berubah, jendela dibuka lagi, tiap 2 menit,
  // atau pindah halaman setelah lebih dari 1 menit (bukan pada setiap klik menu)
  useEffect(() => {
    const muat = () => {
      terakhirMuat.current = Date.now();
      setSegar((x) => x + 1);
    };
    const fokus = () => {
      if (document.visibilityState === 'visible' && Date.now() - terakhirMuat.current > 30000) muat();
    };
    window.addEventListener('mb-data-berubah', muat);
    document.addEventListener('visibilitychange', fokus);
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') muat();
    }, 120000);
    return () => {
      window.removeEventListener('mb-data-berubah', muat);
      document.removeEventListener('visibilitychange', fokus);
      window.clearInterval(t);
    };
  }, []);
  useEffect(() => {
    if (Date.now() - terakhirMuat.current > 60000) {
      terakhirMuat.current = Date.now();
      setSegar((x) => x + 1);
    }
  }, [loc.path]);

  const toggleCollapse = () => {
    const v = !collapsed;
    setCollapsed(v);
    try {
      localStorage.setItem('mb-collapsed', v ? '1' : '0');
    } catch {
      /* abaikan */
    }
  };

  const isActive = (p: string) => (p === '/' ? loc.path === '/' : loc.path === p || loc.path.startsWith(p + '/'));
  const bisaScan = peran === 'super_admin' || peran === 'petugas';
  const ringkas = menuRingkas();
  const boleh = (it: MenuItem) => !!peran && it.roles.includes(peran) && (!it.fitur || fitur[it.fitur]);
  const tampilUtama = (it: MenuItem) => it.utama || (it.badgeKey === 'persetujuan' && pending > 0);
  const lainnyaAktif = ringkas && MENU.some((g) => g.items.some((it) => boleh(it) && !tampilUtama(it) && isActive(it.path)));
  const bukaLainnya = lainnyaOpen;

  const kasLebih = p.batas_kas_tangan > 0 && kasTangan > p.batas_kas_tangan;
  const notif: { id: string; tone: 'warn' | 'error' | 'info'; judul: string; isi: string; to: string }[] = [];
  if (jatuhTempo) notif.push({ id: 'tutup-kas', tone: 'warn', judul: `Waktunya ${judulTutupKas(p).toLowerCase()}`, isi: jatuhTempo.keterangan + (jatuhTempo.terlewat > 1 ? ` (${jatuhTempo.terlewat} periode belum ditutup)` : ''), to: '/tutup-kas' });
  if (kasLebih) notif.push({ id: 'kas-tangan', tone: 'error', judul: `Uang di tangan ${rupiah(kasTangan)}`, isi: `Melebihi batas ${rupiah(p.batas_kas_tangan)} · setor ke bank / Kepala Sekolah`, to: '/kas-bank' });
  if (pending > 0 && fitur.persetujuan) notif.push({ id: 'persetujuan', tone: 'info', judul: `${pending} penarikan menunggu persetujuan`, isi: 'Buka halaman persetujuan', to: '/persetujuan' });

  const navItem = (it: MenuItem) => (
    <Link key={it.path} to={it.path} className={isActive(it.path) ? 'active' : ''} title={it.label}>
      <Icon name={it.icon} />
      <span>{it.path === '/tutup-kas' ? judulTutupKas(p) : it.label}</span>
      {it.badgeKey === 'persetujuan' && pending > 0 ? <Badge tone="red">{pending}</Badge> : null}
    </Link>
  );

  const bawah: { to: string; label: string; icon: Parameters<typeof Icon>[0]['name'] }[] = bisaScan
    ? [{ to: '/', label: 'Beranda', icon: 'home' }, { to: '/kolektif', label: 'Kolektif', icon: 'layers' }, { to: '/riwayat', label: 'Riwayat', icon: 'history' }]
    : [{ to: '/', label: 'Beranda', icon: 'home' }, { to: '/riwayat', label: 'Riwayat', icon: 'history' }, { to: '/laporan', label: 'Laporan', icon: 'report' }];

  return (
    <PemberitahuanCtx.Provider value={{ jatuhTempo, akhirBerikut, kasTangan, pending }}>
    <div className={'app' + (collapsed ? ' collapsed' : '') + (mobileOpen ? ' mobile-open' : '')}>
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="brand-logo"><img src={logoSekolah(sekolah)} alt="Logo PAUD Babussalam" /></div>
          <div className="brand-text">
            <div className="brand-title">Mini Bank</div>
            <div className="brand-sub">{sekolah.nama}</div>
          </div>
        </div>
        <nav className="nav">
          {ringkas ? (
            <>
              {MENU.flatMap((g) => g.items).filter((it) => boleh(it) && tampilUtama(it)).map(navItem)}
              <button type="button" className="nav-lainnya" onClick={() => setLainnyaOpen(!bukaLainnya)} aria-expanded={bukaLainnya} id="btn-menu-lainnya" title="Menu lainnya">
                <Icon name="more" />
                <span>{bukaLainnya ? 'Sembunyikan menu lainnya' : 'Lainnya (cetak, kas, pengaturan)'}</span>
              </button>
              {bukaLainnya ? MENU.map((g) => {
                const items = g.items.filter((it) => boleh(it) && !tampilUtama(it));
                if (!items.length) return null;
                return (
                  <div key={g.label}>
                    <div className="nav-group">{g.label}</div>
                    {items.map(navItem)}
                  </div>
                );
              }) : null}
            </>
          ) : MENU.map((g) => {
            const items = g.items.filter(boleh);
            if (!items.length) return null;
            return (
              <div key={g.label}>
                <div className="nav-group">{g.label}</div>
                {items.map(navItem)}
              </div>
            );
          })}
        </nav>
        <div className="sidebar-user">
          <Link to="/profil" className="row nowrap-row" title="Profil saya">
            <div className="avatar" style={{ width: 34, height: 34, fontSize: 13 }}>
              {(profile?.nama || '?').slice(0, 1).toUpperCase()}
            </div>
            <div className="brand-text grow" style={{ minWidth: 0 }}>
              <div className="small bold nama" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{profile?.nama}</div>
              <div className="xs sub">{peran ? PERAN_LABEL[peran] : ''}</div>
            </div>
          </Link>
          <button type="button" className="btn btn-ghost btn-sm show-mobile mt-1 sidebar-keluar" onClick={() => void signOut()}><Icon name="logout" /> Keluar</button>
        </div>
      </aside>
      <div className="overlay" onClick={() => setMobileOpen(false)} />
      <div className="main">
        <header className="topbar">
          <Button variant="ghost" icon="menu" title="Menu" onClick={() => (window.innerWidth <= 900 ? setMobileOpen(!mobileOpen) : toggleCollapse())} />
          <div className="topbar-cari grow">
            <NasabahPicker onSelect={(n) => navigate('/nasabah/' + n.id)} placeholder="Cari siswa… (tekan /)" id="cari-global" />
          </div>
          <div className="rel" ref={bellRef}>
            <button type="button" className="btn btn-ghost btn-icon lonceng" title="Pemberitahuan" aria-label={`Pemberitahuan, ${notif.length} baru`} aria-expanded={bellOpen} onClick={() => { setBellOpen(!bellOpen); setTemaOpen(false); }} id="btn-lonceng">
              <Icon name="bell" />
              {notif.length ? <span className="lonceng-angka">{notif.length}</span> : null}
            </button>
            {bellOpen ? (
              <div className="dropdown" id="daftar-pemberitahuan">
                <div className="bold small mb-1">Perlu perhatian</div>
                {!notif.length ? <div className="small muted" style={{ padding: '8px 2px' }}>Tidak ada pemberitahuan. Semua beres.</div> : notif.map((n) => (
                  <Link key={n.id} to={n.to} className={'notif notif-' + n.tone} id={'notif-' + n.id}>
                    <span className="notif-titik" />
                    <span><b>{n.judul}</b><br /><span className="xs">{n.isi}</span></span>
                  </Link>
                ))}
              </div>
            ) : null}
          </div>
          {bisaScan ? (
            <Button icon="scan" onClick={onScan} title="Scan buku tabungan (F2)" className="hide-mobile">
              Scan Buku
            </Button>
          ) : null}
          <div className="rel" ref={temaRef}>
            <Button variant="ghost" icon="palette" title="Tampilan & tema" onClick={() => { setTemaOpen(!temaOpen); setBellOpen(false); }} id="btn-tampilan" />
            {temaOpen ? (
              <div className="dropdown dropdown-tema" id="pilih-tema">
                <TemaPicker />
              </div>
            ) : null}
          </div>
          <Button variant="ghost" icon="logout" title="Keluar" onClick={() => void signOut()} className="hide-mobile" />
        </header>
        <main className="content" ref={kontenRef}>
          {loc.path === '/' && jatuhTempo ? (
            <div className="mb-2" id="pengingat-tutup-kas">
              <Alert tone="warn">
                <b>Waktunya {judulTutupKas(p).toLowerCase()}.</b> {jatuhTempo.keterangan}
                {jatuhTempo.terlewat > 1 ? ` (${jatuhTempo.terlewat} periode belum ditutup)` : ''} <a href="#/tutup-kas">Buka Tutup Kas →</a>
              </Alert>
            </div>
          ) : null}
          {loc.path === '/' && kasLebih ? (
            <div className="mb-2" id="peringatan-kas-tangan">
              <Alert tone="warn">
                Uang tunai tabungan yang dipegang saat ini <b>{rupiah(kasTangan)}</b>, melebihi batas {rupiah(p.batas_kas_tangan)}.
                Serahkan ke Kepala Sekolah / bank, lalu catat di <a href="#/kas-bank">Kas Bank / Brankas</a>.
              </Alert>
            </div>
          ) : null}
          {children}
        </main>
      </div>
      <nav className="nav-bawah" aria-label="Navigasi bawah">
        <Link to={bawah[0].to} className={isActive(bawah[0].to) ? 'active' : ''}><Icon name={bawah[0].icon} /><span>{bawah[0].label}</span></Link>
        <Link to={bawah[1].to} className={isActive(bawah[1].to) ? 'active' : ''}><Icon name={bawah[1].icon} /><span>{bawah[1].label}</span></Link>
        {bisaScan ? (
          <button type="button" className="nav-bawah-scan" onClick={onScan} aria-label="Scan buku tabungan" id="btn-scan-bawah"><span className="bulat"><Icon name="scan" /></span><span>Scan</span></button>
        ) : (
          <Link to="/persetujuan" className={isActive('/persetujuan') ? 'active' : ''}><Icon name="checkCircle" /><span>Persetujuan</span></Link>
        )}
        <Link to={bawah[2].to} className={isActive(bawah[2].to) ? 'active' : ''}><Icon name={bawah[2].icon} /><span>{bawah[2].label}</span></Link>
        <button type="button" onClick={() => setMobileOpen(true)}><Icon name="menu" /><span>Menu</span></button>
      </nav>
    </div>
    </PemberitahuanCtx.Provider>
  );
}
