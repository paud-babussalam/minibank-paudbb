import { useState } from 'react';
import { rupiah } from '../lib/format';

function niceMax(v: number): number {
  if (v <= 0) return 1000;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  const s = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return s * p;
}

function singkat(v: number): string {
  if (v >= 1e9) return (v / 1e9).toFixed(v % 1e9 ? 1 : 0).replace('.', ',') + ' M';
  if (v >= 1e6) return (v / 1e6).toFixed(v % 1e6 ? 1 : 0).replace('.', ',') + ' jt';
  if (v >= 1e3) return Math.round(v / 1e3) + ' rb';
  return String(Math.round(v));
}

export interface Series {
  name: string;
  color: string;
  values: number[];
}

interface LineProps {
  labels: string[];
  series: Series[];
  height?: number;
  area?: boolean;
  /** lebar koordinat SVG; kecilkan untuk layar sempit agar teks lebih besar */
  width?: number;
}

/** Grafik garis SVG ringan dengan tooltip */
export function LineChart({ labels, series, height = 240, area = true, width = 720 }: LineProps) {
  const [hover, setHover] = useState<number | null>(null);
  const W = width;
  const H = height;
  const L = 52, R = 12, T = 12, B = 28;
  const n = labels.length;
  const max = niceMax(Math.max(0, ...series.flatMap((s) => s.values)));
  const x = (i: number) => L + (n <= 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1));
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const step = Math.max(1, Math.ceil(n / 8));
  return (
    <div className="rel">
      <svg className="chart-svg" viewBox={`0 0 ${W} ${H}`} onMouseLeave={() => setHover(null)} role="img" aria-label="grafik">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeDasharray={t ? '3 4' : undefined} />
            <text x={L - 8} y={y(t) + 4} textAnchor="end">{singkat(t)}</text>
          </g>
        ))}
        {labels.map((lb, i) => ((i % step === 0 && (i === n - 1 || n - 1 - i >= step / 2)) || i === n - 1 ? <text key={i} x={x(i)} y={H - 8} textAnchor="middle">{lb}</text> : null))}
        {series.map((s) => {
          if (!n) return null;
          const pts = s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ');
          return (
            <g key={s.name}>
              {area ? <polygon points={`${x(0)},${y(0)} ${pts} ${x(n - 1)},${y(0)}`} fill={s.color} opacity={0.08} /> : null}
              <polyline points={pts} fill="none" stroke={s.color} strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round" />
            </g>
          );
        })}
        {hover !== null ? <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="var(--border-strong)" /> : null}
        {hover !== null ? series.map((s) => <circle key={s.name} cx={x(hover)} cy={y(s.values[hover] ?? 0)} r={4} fill={s.color} stroke="#fff" strokeWidth={2} />) : null}
        {labels.map((_, i) => (
          <rect key={i} x={x(i) - (W - L - R) / Math.max(1, n - 1) / 2} y={T} width={(W - L - R) / Math.max(1, n - 1)} height={H - T - B} fill="transparent" onMouseEnter={() => setHover(i)} />
        ))}
      </svg>
      {hover !== null ? (
        <div className="card" style={{ position: 'absolute', top: 6, left: `${Math.min(70, (x(hover) / W) * 100)}%`, padding: '8px 12px', pointerEvents: 'none', fontSize: 12, boxShadow: 'var(--shadow-lg)' }}>
          <div className="bold">{labels[hover]}</div>
          {series.map((s) => (
            <div key={s.name} className="row nowrap-row" style={{ gap: 6 }}>
              <i style={{ width: 8, height: 8, borderRadius: 2, background: s.color, display: 'inline-block' }} />
              {s.name}: <b>{rupiah(s.values[hover] ?? 0)}</b>
            </div>
          ))}
        </div>
      ) : null}
      <div className="legend mt-1">
        {series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>)}
      </div>
    </div>
  );
}

/** Grafik batang horizontal sederhana */
export function BarList({ items, color = 'var(--primary)', format = rupiah }: { items: { label: string; value: number; sub?: string }[]; color?: string; format?: (v: number) => string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="stack" style={{ gap: 14 }}>
      {items.map((it) => (
        <div key={it.label}>
          <div className="row between small mb-1">
            <span className="bold">{it.label}{it.sub ? <span className="muted" style={{ fontWeight: 500 }}> · {it.sub}</span> : null}</span>
            <span className="bold">{format(it.value)}</span>
          </div>
          <div className="progress"><div style={{ width: `${(it.value / max) * 100}%`, background: color }} /></div>
        </div>
      ))}
    </div>
  );
}

/** Grafik batang vertikal (dua seri) */
export function BarChart({ labels, series, height = 240 }: { labels: string[]; series: Series[]; height?: number }) {
  const W = 720, H = height, L = 52, R = 12, T = 12, B = 28;
  const n = labels.length;
  const max = niceMax(Math.max(0, ...series.flatMap((s) => s.values)));
  const slot = (W - L - R) / Math.max(1, n);
  const bw = Math.min(28, (slot * 0.7) / Math.max(1, series.length));
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  return (
    <div>
      <svg className="chart-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="grafik batang">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeDasharray={t ? '3 4' : undefined} />
            <text x={L - 8} y={y(t) + 4} textAnchor="end">{singkat(t)}</text>
          </g>
        ))}
        {labels.map((lb, i) => {
          const cx = L + slot * i + slot / 2;
          return (
            <g key={i}>
              {series.map((s, j) => {
                const v = s.values[i] ?? 0;
                const bx = cx - (bw * series.length) / 2 + j * bw;
                return (
                  <rect key={s.name} x={bx + 1} y={y(v)} width={bw - 2} height={Math.max(0, y(0) - y(v))} rx={3} fill={s.color}>
                    <title>{`${lb} — ${s.name}: ${rupiah(v)}`}</title>
                  </rect>
                );
              })}
              <text x={cx} y={H - 8} textAnchor="middle">{lb}</text>
            </g>
          );
        })}
      </svg>
      <div className="legend mt-1">
        {series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>)}
      </div>
    </div>
  );
}
