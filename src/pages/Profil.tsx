import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { rpc, pesanError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { errMsg } from '../lib/format';
import { toast } from '../lib/toast';
import { PERAN_LABEL } from '../lib/types';
import { Alert, Button, Card, Field, Input, PageHead } from '../components/ui';
import { TemaPicker } from '../components/TemaPicker';

export function ProfilPage() {
  const { profile, email, refreshProfile } = useAuth();
  const [nama, setNama] = useState(profile?.nama || '');
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => setNama(profile?.nama || ''), [profile?.nama]);

  const simpanNama = async () => {
    try {
      await rpc('fn_ubah_profil', { p_nama: nama });
      await refreshProfile();
      toast.success('Nama diperbarui');
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const gantiSandi = async () => {
    setErr(null);
    if (p1.length < 8) return setErr('Kata sandi minimal 8 karakter.');
    if (p1 !== p2) return setErr('Konfirmasi kata sandi tidak sama.');
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: p1 });
    setBusy(false);
    if (error) return setErr(pesanError(error.message));
    setP1('');
    setP2('');
    toast.success('Kata sandi diganti');
  };

  return (
    <>
      <PageHead title="Profil Saya" desc={`${email || ''} · ${profile ? PERAN_LABEL[profile.peran] : ''}`} />
      <div className="grid grid-2">
        <Card title="Tampilan (perangkat ini)">
          <div style={{ maxWidth: 420 }}><TemaPicker /></div>
        </Card>
        <Card title="Data akun">
          <div className="stack">
            <Field label="Nama tampilan"><Input value={nama} onChange={setNama} /></Field>
            <div><Button onClick={() => void simpanNama()} icon="check">Simpan nama</Button></div>
          </div>
        </Card>
        <Card title="Ganti kata sandi">
          <div className="stack">
            {err ? <Alert tone="error">{err}</Alert> : null}
            <Field label="Kata sandi baru"><Input type="password" value={p1} onChange={setP1} autoComplete="new-password" /></Field>
            <Field label="Ulangi kata sandi baru"><Input type="password" value={p2} onChange={setP2} autoComplete="new-password" /></Field>
            <div><Button loading={busy} onClick={() => void gantiSandi()} icon="key">Ganti kata sandi</Button></div>
          </div>
        </Card>
      </div>
    </>
  );
}
