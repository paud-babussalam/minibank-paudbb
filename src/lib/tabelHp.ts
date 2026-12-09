/**
 * Di layar HP, tabel lebar (lebih dari 3 kolom) ditampilkan sebagai kartu per baris.
 * Fungsi ini memberi tiap sel label dari judul kolomnya (data-label) dan menandai
 * sel judul, sel tanpa label (tombol/centang) dan kolom nomor urut.
 * CSS-nya ada di app.css (.tbl-kartu), hanya aktif pada lebar ≤ 640px.
 * Tabel bisa dikecualikan dengan class "table-tetap".
 */
const NOMOR = /^(no\.?|urut|#)$/i;

function labelTabel(t: HTMLTableElement) {
  const ths = t.tHead?.rows[0]?.cells;
  if (!ths || t.classList.contains('table-tetap') || t.closest('.print-preview, .sheet')) return;
  const label: string[] = [];
  for (const th of Array.from(ths)) {
    const s = (th.textContent || '').trim();
    for (let k = 0; k < (th.colSpan || 1); k++) label.push(s);
  }
  if (label.length <= 3) { t.classList.remove('tbl-kartu'); return; }
  t.classList.add('tbl-kartu');
  const kunci = label.join('|');
  const baris = [...Array.from(t.tBodies).flatMap((b) => Array.from(b.rows)), ...(t.tFoot ? Array.from(t.tFoot.rows) : [])];
  for (const tr of baris) {
    const sidik = kunci + '#' + tr.cells.length + '#' + (tr.textContent || '').length;
    if (tr.dataset.lbl === sidik) continue;
    tr.dataset.lbl = sidik;
    let i = 0;
    let judul = false;
    for (const td of Array.from(tr.cells)) {
      const span = td.colSpan || 1;
      const l = span > 1 && tr.cells.length === 1 ? '' : label[i] || '';
      td.classList.remove('k-judul', 'k-nolabel', 'k-nomor', 'k-penuh', 'k-kosong');
      const isi = (td.textContent || '').trim();
      if ((isi === '' || isi === '-' || isi === '—') && !td.querySelector('input, button, select, img, svg, a')) td.classList.add('k-kosong');
      if (span > 1 && tr.cells.length === 1) td.classList.add('k-penuh');
      else if (NOMOR.test(l)) td.classList.add('k-nomor');
      else if (!l) td.classList.add('k-nolabel');
      else if (!judul) { td.classList.add('k-judul'); judul = true; }
      if (l) td.setAttribute('data-label', l); else td.removeAttribute('data-label');
      i += span;
    }
  }
}

export function pasangTabelHp(root: HTMLElement): () => void {
  let raf = 0;
  const jalan = () => { raf = 0; root.querySelectorAll<HTMLTableElement>('table.table').forEach(labelTabel); };
  const mo = new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(jalan); });
  mo.observe(root, { childList: true, subtree: true });
  jalan();
  return () => { mo.disconnect(); if (raf) cancelAnimationFrame(raf); };
}
