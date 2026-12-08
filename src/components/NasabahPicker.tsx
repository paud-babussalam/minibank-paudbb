import { useEffect, useRef, useState, type KeyboardEvent, type ChangeEvent, type MouseEvent as RMouseEvent } from 'react';
import { cariNasabah, rpc } from '../lib/api';
import { useDebounce } from '../lib/useData';
import { rupiah } from '../lib/format';
import type { Nasabah } from '../lib/types';
import { Avatar } from './ui';
import { Icon } from './Icon';

interface Props {
  onSelect: (n: Nasabah) => void;
  hanyaAktif?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
  id?: string;
}

/** Kolom pencarian nasabah dengan saran; Enter pada kode QR/no. rekening langsung memilih */
export function NasabahPicker({ onSelect, hanyaAktif = false, autoFocus, placeholder, id }: Props) {
  const [q, setQ] = useState('');
  const [list, setList] = useState<Nasabah[]>([]);
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(0);
  const [loading, setLoading] = useState(false);
  const dq = useDebounce(q, 250);
  const wrap = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let alive = true;
    if (!dq.trim() || /^MBPB:/i.test(dq.trim())) {
      setList([]);
      return;
    }
    setLoading(true);
    cariNasabah(dq, hanyaAktif)
      .then((r) => {
        if (alive) {
          setList(r);
          setIdx(0);
        }
      })
      .catch(() => alive && setList([]))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [dq, hanyaAktif]);

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const pilih = (n: Nasabah) => {
    onSelect(n);
    setQ('');
    setList([]);
    setOpen(false);
  };

  const onKey = async (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIdx((i) => Math.min(i + 1, list.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const v = q.trim();
      if (!v) return;
      // kode QR / no rekening / NIS persis
      if (/^MBPB:/i.test(v) || /^[A-Z]+-\d{4}-/i.test(v) || /^\d{5,}$/.test(v)) {
        const r = await rpc<Nasabah[]>('fn_cari_qr', { p_kode: v }).catch(() => []);
        if (r.length) return pilih(r[0]);
      }
      if (list[idx]) pilih(list[idx]);
    } else if (e.key === 'Escape') setOpen(false);
  };

  return (
    <div className="rel" ref={wrap}>
      <div className="rel">
        <span style={{ position: 'absolute', left: 12, top: 0, bottom: 0, display: 'flex', alignItems: 'center', color: 'var(--muted)' }}>
          <Icon name="search" />
        </span>
        <input
          id={id}
          className="input input-lg"
          style={{ paddingLeft: 40, fontSize: '1rem', fontWeight: 500 }}
          value={q}
          autoFocus={autoFocus}
          placeholder={placeholder || 'Cari nama siswa, no. rekening, NIS, atau scan QR…'}
          onChange={(e: ChangeEvent<HTMLInputElement>) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => void onKey(e)}
          autoComplete="off"
        />
      </div>
      {open && q.trim() && !/^MBPB:/i.test(q.trim()) ? (
        <div className="search-results">
          {loading && !list.length ? <div className="search-item muted">Mencari…</div> : null}
          {!loading && !list.length ? <div className="search-item muted">Tidak ditemukan</div> : null}
          {list.map((n, i) => (
            <div key={n.id} className={'search-item' + (i === idx ? ' active' : '')} onMouseDown={(e: RMouseEvent<HTMLDivElement>) => { e.preventDefault(); pilih(n); }} onMouseEnter={() => setIdx(i)}>
              <Avatar nama={n.nama} />
              <div className="grow">
                <div className="bold">{n.nama}</div>
                <div className="xs muted">{n.no_rekening} · {n.kelas_nama || 'Tanpa kelas'}{n.status !== 'aktif' ? ' · ' + n.status : ''}</div>
              </div>
              <div className="small bold">{rupiah(n.saldo)}</div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
