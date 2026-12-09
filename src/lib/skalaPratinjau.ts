/**
 * Memperkecil lembar pratinjau cetak (.print-preview .sheet) agar pas selebar layar.
 * Memakai transform: scale yang diukur dengan JavaScript, bukan CSS zoom, karena
 * Safari (iPhone) menata ulang isi lembar saat zoom sehingga tampak terpotong.
 * Batas pembesaran bisa diatur lewat atribut data-skala-maks pada .print-preview
 * (mis. pratinjau struk boleh diperbesar 1,35×).
 */
function lembarDi(p: HTMLElement): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (const c of Array.from(p.children) as HTMLElement[]) {
    if (c.classList.contains('sheet')) out.push(c);
    else for (const g of Array.from(c.children) as HTMLElement[]) if (g.classList.contains('sheet')) out.push(g);
  }
  return out;
}

function bersihkan(el: HTMLElement) {
  delete el.dataset.skala;
  for (const k of ['transform', 'transformOrigin', 'marginLeft', 'marginRight', 'marginTop', 'marginBottom'] as const) el.style[k] = '';
}

function skalakan(p: HTMLElement) {
  const maks = Number(p.dataset.skalaMaks) || 1;
  const lembar = lembarDi(p);
  // Elemen yang dulu diskalakan tapi kini bukan lembar (dipakai ulang oleh React) dikembalikan
  p.querySelectorAll<HTMLElement>('[data-skala]').forEach((el) => { if (!lembar.includes(el)) bersihkan(el); });
  for (const s of lembar) {
    const induk = s.parentElement as HTMLElement;
    const cs = getComputedStyle(induk);
    const cw = induk.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const w = s.offsetWidth;
    const h = s.offsetHeight;
    if (!w || !cw) continue;
    const k = Math.min(maks, cw / w);
    const ks = Math.round(k * 1000) / 1000;
    s.dataset.skala = String(ks);
    s.style.transformOrigin = 'top left';
    s.style.transform = ks === 1 ? '' : `scale(${ks})`;
    s.style.marginLeft = `${Math.max(0, (cw - w * ks) / 2)}px`;
    s.style.marginRight = `${-(w * (1 - ks))}px`;
    s.style.marginTop = '0';
    s.style.marginBottom = `${16 - h * (1 - ks)}px`;
  }
}

export function pasangSkalaPratinjau(root: HTMLElement): () => void {
  const diamati = new WeakSet<Element>();
  let antre = new Set<HTMLElement>();
  let raf = 0;
  const jadwal = (p: HTMLElement) => { antre.add(p); if (!raf) raf = requestAnimationFrame(proses); };
  const proses = () => { raf = 0; const a = antre; antre = new Set(); a.forEach((p) => p.isConnected && skalakan(p)); };
  const ro = new ResizeObserver((ents) => {
    for (const e of ents) {
      const p = (e.target as HTMLElement).closest('.print-preview') as HTMLElement | null;
      if (p) jadwal(p);
    }
  });
  const pindai = () => {
    root.querySelectorAll<HTMLElement>('.print-preview').forEach((p) => {
      if (!diamati.has(p)) { diamati.add(p); ro.observe(p); }
      for (const s of lembarDi(p)) if (!diamati.has(s)) { diamati.add(s); ro.observe(s); }
      jadwal(p);
    });
  };
  let rafPindai = 0;
  const mo = new MutationObserver(() => { if (!rafPindai) rafPindai = requestAnimationFrame(() => { rafPindai = 0; pindai(); }); });
  mo.observe(root, { childList: true, subtree: true });
  pindai();
  return () => { mo.disconnect(); ro.disconnect(); if (raf) cancelAnimationFrame(raf); if (rafPindai) cancelAnimationFrame(rafPindai); };
}
