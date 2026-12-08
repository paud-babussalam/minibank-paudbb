import { useState, type ReactNode, type FormEvent } from 'react';
import { supabase, supabaseConfigured } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { Link, navigate } from '../lib/router';
import { pesanError } from '../lib/api';
import { Alert, Button, Field, Input } from '../components/ui';
import { Icon } from '../components/Icon';
import { logoSekolah } from '../lib/logo';
import { TombolPasang } from '../components/TombolPasang';

function AuthShell({ children, title, desc }: { children: ReactNode; title: string; desc?: string }) {
  const { sekolah } = useAuth();
  return (
    <div className="auth-wrap">
      <div className="auth-side">
        <div className="row nowrap-row" style={{ position: 'relative', zIndex: 1 }}>
          <div className="brand-logo" style={{ width: 52, height: 52 }}>
            <img src={logoSekolah(sekolah)} alt="Logo" />
          </div>
          <div>
            <div className="brand-title" style={{ fontSize: '1.1rem' }}>Mini Bank</div>
            <div style={{ opacity: 0.85, fontSize: '0.85rem' }}>{sekolah.nama}</div>
          </div>
        </div>
        <div style={{ position: 'relative', zIndex: 1 }}>
          <h1 className="auth-slogan">Menabung sejak dini,<br />bekal masa depan.</h1>
          <p className="auth-desc" style={{ opacity: 0.85, maxWidth: 420 }}>
            Aplikasi tabungan siswa {sekolah.nama}: pencatatan setoran & penarikan, scan buku tabungan, laporan, dan portal cek saldo untuk wali murid.
          </p>
          <div className="row mt-3 auth-fitur" style={{ gap: 18, opacity: 0.9 }}>
            <span className="row" style={{ gap: 6 }}><Icon name="shield" /> Aman</span>
            <span className="row" style={{ gap: 6 }}><Icon name="scan" /> Scan QR</span>
            <span className="row" style={{ gap: 6 }}><Icon name="report" /> Laporan lengkap</span>
          </div>
        </div>
        <div className="auth-copy" style={{ opacity: 0.7, fontSize: '0.8rem', position: 'relative', zIndex: 1 }}>© {new Date().getFullYear()} {sekolah.nama}</div>
      </div>
      <div className="auth-form">
        <div className="auth-card">
          <h2 style={{ fontSize: '1.6rem' }}>{title}</h2>
          {desc ? <p className="muted mt-1 mb-3">{desc}</p> : <div className="mb-3" />}
          {!supabaseConfigured ? (
            <div className="mb-2">
              <Alert tone="warn">
                Supabase belum dikonfigurasi. Isi <b>VITE_SUPABASE_URL</b> dan <b>VITE_SUPABASE_ANON_KEY</b> di file <code>.env</code> (lihat README).
              </Alert>
            </div>
          ) : null}
          {children}
        </div>
        <div className="auth-pasang"><TombolPasang block /></div>
        <div className="auth-copy-hp">© {new Date().getFullYear()} {sekolah.nama} · Mini Bank Tabungan Siswa</div>
      </div>
    </div>
  );
}

export function LoginPage() {
  const { sekolah } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    setErr(null);
    if (!email.trim() || !password) {
      setErr('Email dan kata sandi wajib diisi.');
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setErr(pesanError(error.message));
    else navigate('/', true);
  };

  return (
    <AuthShell title="Masuk Petugas" desc="Gunakan akun petugas yang telah diaktifkan oleh Super Admin.">
      <form className="stack" onSubmit={submit}>
        {err ? <Alert tone="error">{err}</Alert> : null}
        <Field label="Email">
          <Input value={email} onChange={setEmail} type="email" placeholder="nama@sekolah.sch.id" autoFocus autoComplete="username" id="login-email" />
        </Field>
        <Field label="Kata sandi">
          <Input value={password} onChange={setPassword} type="password" placeholder="••••••••" autoComplete="current-password" id="login-password" />
        </Field>
        <Button type="submit" size="lg" block loading={busy} icon="arrowRight">Masuk</Button>
        <div className="row between small">
          <Link to="/lupa-password">Lupa kata sandi?</Link>
          <Link to="/daftar">Daftar akun petugas</Link>
        </div>
        {sekolah.pengaturan.fitur.portal ? (
          <>
            <div className="divider" />
            <Link to="/portal" className="btn btn-secondary btn-block">
              <Icon name="celengan" /> Portal Cek Tabungan (Siswa / Wali)
            </Link>
          </>
        ) : null}
      </form>
    </AuthShell>
  );
}

export function DaftarPage() {
  const [nama, setNama] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    setErr(null);
    if (!nama.trim() || !email.trim()) return setErr('Nama dan email wajib diisi.');
    if (password.length < 8) return setErr('Kata sandi minimal 8 karakter.');
    if (password !== password2) return setErr('Konfirmasi kata sandi tidak sama.');
    setBusy(true);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { nama: nama.trim() }, emailRedirectTo: window.location.origin + window.location.pathname },
    });
    setBusy(false);
    if (error) return setErr(pesanError(error.message));
    if (data.session) await supabase.auth.signOut();
    setOk(true);
  };

  if (ok) {
    return (
      <AuthShell title="Pendaftaran terkirim">
        <div className="stack">
          <Alert tone="success">
            Akun berhasil dibuat. Jika diminta, konfirmasi email Anda terlebih dulu. Setelah itu <b>Super Admin perlu mengaktifkan akun</b> dan menentukan peran Anda sebelum dapat digunakan.
          </Alert>
          <Link to="/login" className="btn btn-block">Kembali ke halaman masuk</Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Daftar Akun Petugas" desc="Akun pertama yang mendaftar otomatis menjadi Super Admin.">
      <form className="stack" onSubmit={submit}>
        {err ? <Alert tone="error">{err}</Alert> : null}
        <Field label="Nama lengkap"><Input value={nama} onChange={setNama} autoFocus id="daftar-nama" /></Field>
        <Field label="Email"><Input value={email} onChange={setEmail} type="email" autoComplete="username" id="daftar-email" /></Field>
        <Field label="Kata sandi" hint="Minimal 8 karakter"><Input value={password} onChange={setPassword} type="password" autoComplete="new-password" id="daftar-password" /></Field>
        <Field label="Ulangi kata sandi"><Input value={password2} onChange={setPassword2} type="password" autoComplete="new-password" id="daftar-password2" /></Field>
        <Button type="submit" size="lg" block loading={busy}>Daftar</Button>
        <div className="center small"><Link to="/login">Sudah punya akun? Masuk</Link></div>
      </form>
    </AuthShell>
  );
}

export function LupaPasswordPage() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!email.trim()) return setMsg({ tone: 'error', text: 'Email wajib diisi.' });
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: window.location.origin + window.location.pathname,
    });
    setBusy(false);
    setMsg(error ? { tone: 'error', text: pesanError(error.message) } : { tone: 'success', text: 'Jika email terdaftar, tautan atur ulang kata sandi telah dikirim. Periksa kotak masuk/spam.' });
  };
  return (
    <AuthShell title="Lupa Kata Sandi" desc="Kami akan mengirim tautan untuk mengatur ulang kata sandi.">
      <form className="stack" onSubmit={submit}>
        {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}
        <Field label="Email"><Input value={email} onChange={setEmail} type="email" autoFocus /></Field>
        <Button type="submit" size="lg" block loading={busy}>Kirim tautan</Button>
        <div className="center small"><Link to="/login">Kembali ke halaman masuk</Link></div>
      </form>
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const { userId, setRecovery } = useAuth();
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    setErr(null);
    if (p1.length < 8) return setErr('Kata sandi minimal 8 karakter.');
    if (p1 !== p2) return setErr('Konfirmasi kata sandi tidak sama.');
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: p1 });
    setBusy(false);
    if (error) return setErr(pesanError(error.message));
    setRecovery(false);
    navigate('/', true);
  };
  return (
    <AuthShell title="Atur Kata Sandi Baru">
      {!userId ? (
        <Alert tone="warn">Tautan tidak valid atau sudah kedaluwarsa. Minta tautan baru di halaman <Link to="/lupa-password">lupa kata sandi</Link>.</Alert>
      ) : (
        <form className="stack" onSubmit={submit}>
          {err ? <Alert tone="error">{err}</Alert> : null}
          <Field label="Kata sandi baru"><Input value={p1} onChange={setP1} type="password" autoFocus autoComplete="new-password" /></Field>
          <Field label="Ulangi kata sandi baru"><Input value={p2} onChange={setP2} type="password" autoComplete="new-password" /></Field>
          <Button type="submit" size="lg" block loading={busy}>Simpan kata sandi</Button>
        </form>
      )}
    </AuthShell>
  );
}

export function MenungguAktivasi() {
  const { signOut, email, refreshProfile, profile } = useAuth();
  return (
    <AuthShell title="Menunggu Aktivasi" desc={email || undefined}>
      <div className="stack">
        <Alert tone="info">
          {profile
            ? 'Akun Anda belum diaktifkan. Hubungi Super Admin agar akun diaktifkan dan diberi peran.'
            : 'Profil akun belum tersedia. Pastikan migrasi database sudah dijalankan, lalu hubungi Super Admin.'}
        </Alert>
        <Button variant="secondary" icon="refresh" onClick={() => void refreshProfile()}>Periksa lagi</Button>
        <Button variant="ghost" icon="logout" onClick={() => void signOut()}>Keluar</Button>
      </div>
    </AuthShell>
  );
}
