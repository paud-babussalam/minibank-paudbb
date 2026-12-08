import { useSyncExternalStore, type ReactNode, type MouseEvent } from 'react';

/** Router berbasis hash (#/path?query) — aman untuk GitHub Pages. */
function currentHash(): string {
  const h = window.location.hash.replace(/^#/, '');
  return h.startsWith('/') ? h : '/' + h;
}

function subscribe(cb: () => void): () => void {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
}

export interface Loc {
  path: string;
  query: URLSearchParams;
  full: string;
}

let cacheKey = '';
let cacheLoc: Loc = { path: '/', query: new URLSearchParams(), full: '/' };

function snapshot(): Loc {
  const full = currentHash();
  if (full !== cacheKey) {
    const [p, q] = full.split('?');
    cacheKey = full;
    cacheLoc = { path: p.replace(/\/+$/, '') || '/', query: new URLSearchParams(q || ''), full };
  }
  return cacheLoc;
}

export function useLocation(): Loc {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

export function navigate(to: string, replace = false): void {
  const target = '#' + (to.startsWith('/') ? to : '/' + to);
  if (replace) {
    const url = window.location.href.split('#')[0] + target;
    window.history.replaceState(null, '', url);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    window.location.hash = target;
  }
}

/** Mencocokkan pola seperti "/nasabah/:id" dengan path. */
export function matchPath(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split('/').filter(Boolean);
  const b = path.split('/').filter(Boolean);
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(':')) params[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}

interface LinkProps {
  to: string;
  className?: string;
  children?: ReactNode;
  title?: string;
  onClick?: () => void;
  id?: string;
}

export function Link({ to, className, children, title, onClick, id }: LinkProps) {
  const href = '#' + (to.startsWith('/') ? to : '/' + to);
  return (
    <a
      href={href}
      id={id}
      className={className}
      title={title}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        if (onClick) onClick();
        if (e.metaKey || e.ctrlKey) return;
      }}
    >
      {children}
    </a>
  );
}
