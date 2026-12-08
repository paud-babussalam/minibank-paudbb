import { useEffect, useState, type ChangeEvent } from 'react';
import { Icon } from './Icon';
import { useAuth } from '../lib/auth';
import { TombolPasang } from './TombolPasang';
import { DAFTAR_TEMA, menuRingkas, modeGelap, pilihTema, setMenuRingkas, setModeGelap, temaAktif, temaPerangkat } from '../lib/tema';

/** Pilihan tema warna, mode terang/gelap, dan menu ringkas (berlaku untuk perangkat ini) */
export function TemaPicker() {
  const { profile } = useAuth();
  const peran = profile?.peran;
  const [, setVer] = useState(0);
  useEffect(() => {
    const h = () => setVer((v) => v + 1);
    window.addEventListener('mb-tema', h);
    return () => window.removeEventListener('mb-tema', h);
  }, []);
  const ringkas = menuRingkas();
  const gelap = modeGelap();
  const tema = temaAktif();
  return (
    <>
      <div className="bold small mb-1">Tema warna</div>
      <div className="tema-grid">
        {DAFTAR_TEMA.map((t) => (
          <button key={t.id} type="button" className={'tema-item' + (tema === t.id ? ' aktif' : '')} onClick={() => pilihTema(t.id)} title={t.ket} id={'tema-' + t.id}>
            <span className="tema-contoh" aria-hidden="true">
              <span style={{ background: t.warna[1], borderColor: t.warna[1] === '#ffffff' ? '#e2e8f0' : t.warna[1] }} />
              <span style={{ background: t.warna[0] }} />
              <span style={{ background: t.warna[2] }} />
            </span>
            <span className="xs bold">{t.nama}</span>
          </button>
        ))}
      </div>
      {temaPerangkat() ? <button type="button" className="link-btn xs mt-1" onClick={() => pilihTema('')}>Ikuti tema bawaan sekolah</button> : null}
      <div className="bold small mt-2 mb-1">Mode</div>
      <div className="seg seg-sm">
        <button type="button" className={!gelap ? 'active' : ''} onClick={() => setModeGelap(false)} id="mode-terang"><Icon name="sun" size={14} /> Terang</button>
        <button type="button" className={gelap ? 'active' : ''} onClick={() => setModeGelap(true)} id="mode-gelap"><Icon name="moon" size={14} /> Gelap</button>
      </div>
      <label className="row nowrap-row small mt-2" style={{ gap: 8, cursor: 'pointer' }}>
        <input type="checkbox" checked={ringkas} onChange={(e: ChangeEvent<HTMLInputElement>) => setMenuRingkas(e.target.checked)} id="cek-menu-ringkas" /> Menu ringkas
      </label>
      <div className="mt-2"><TombolPasang block kecil label="Pasang aplikasi di perangkat ini" /></div>
      <div className="xs muted mt-1">Pilihan ini hanya untuk perangkat ini.{peran === 'super_admin' ? <> Tema bawaan sekolah: <a href="#/pengaturan">Pengaturan</a>.</> : null}</div>
    </>
  );
}
