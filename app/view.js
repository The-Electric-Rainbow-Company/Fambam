// Draws a layout into the SVG and handles pan, pinch-zoom and taps. Knows nothing about GEDCOM.
import { branchCurve } from '../src/render/ribbons.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, text = null) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) e.setAttribute(k, v);
  if (text !== null) e.textContent = text;
  return e;
};

export class TreeView {
  constructor(svg, { onSelect, onTransform = null }) {
    this.svg = svg; this.g = svg.querySelector('#viewport');
    this.onSelect = onSelect; this.onTransform = onTransform;
    this.t = { x: 0, y: 0, k: 1 };
    this.#gestures();
  }

  // ---------- drawing ----------
  draw(layout, { label, selectedId }) {
    const { nodeW: w, nodeH: h } = layout.options;
    this.g.replaceChildren();
    const links = el('g', { class: 'links' }), cards = el('g', { class: 'cards' });
    for (const l of layout.links) {
      // A soft S-curve from the card edge to the family junction.
      const [, c1, c2] = branchCurve(l.from, l.to);
      const my = (l.from.y + l.to.y) / 2;
      const d = `M${l.from.x},${l.from.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${l.to.x},${l.to.y}`;
      const cls = ['link', l.kind, l.sourced ? 'sourced' : 'unsourced', l.kind === 'child' && l.pedigree !== 'birth' ? 'pedigree' : ''].join(' ');
      const p = el('path', { d, class: cls }); p.dataset.family = l.familyId;
      p.append(el('title', {}, `${l.kind === 'child' ? `Child (${l.pedigree})` : 'Partner'} · ${l.sourced ? 'a source is cited' : 'no source cited yet'}`));
      links.append(p);
      if (l.kind === 'child' && l.pedigree !== 'birth') links.append(el('text', { x: (l.from.x + l.to.x) / 2 + 6, y: my, class: 'link-label' }, l.pedigree));
    }
    for (const j of layout.junctions) {
      const sourced = layout.links.some(l => l.familyId === j.familyId && l.sourced);
      links.append(el('circle', { cx: j.x, cy: j.y, r: 4, class: `junction ${sourced ? 'sourced' : 'unsourced'}` }));
      if (j.hiddenChildren) links.append(el('text', { x: j.x + 8, y: j.y + 4, class: 'hidden-kids' }, `+${j.hiddenChildren} more`));
    }
    for (const n of layout.nodes) {
      const g = el('g', { class: ['card', n.side === 'focus' ? 'focus' : '', n.repeatOf ? 'repeat' : '', n.personId === selectedId ? 'selected' : ''].join(' '), transform: `translate(${n.x - w / 2},${n.y - h / 2})`, tabindex: 0, role: 'button' });
      g.dataset.person = n.personId;
      const { name, years } = label(n.personId);
      g.append(el('rect', { width: w, height: h, rx: 9, class: 'paper' }));
      g.append(el('rect', { x: 4, y: 4, width: w - 8, height: h - 8, rx: 6, class: 'inner' }));
      g.append(el('text', { x: 12, y: 25, class: 'name' }, clip(name || '(no name recorded)', 22)));
      g.append(el('text', { x: 12, y: 44, class: 'years' }, years));
      if (n.repeatOf) g.append(el('text', { x: w - 10, y: 16, class: 'tag', 'text-anchor': 'end' }, 'also above'));
      g.setAttribute('aria-label', `${name}${years ? ', ' + years : ''}${n.repeatOf ? ', appears again' : ''}`);
      cards.append(g);
    }
    this.g.append(links, cards);
    this.#apply();
  }

  centreOn(x, y, k = this.t.k) {
    const r = this.svg.getBoundingClientRect();
    this.t = { k, x: r.width / 2 - x * k, y: r.height / 2 - y * k };
    this.#apply();
  }

  fit(bounds) {
    const r = this.svg.getBoundingClientRect();
    const k = Math.min(1.1, Math.max(0.3, Math.min(r.width / (bounds.maxX - bounds.minX + 80), r.height / (bounds.maxY - bounds.minY + 80))));
    this.centreOn(0, (bounds.minY + bounds.maxY) / 2, k);
  }

  #apply() { this.g.setAttribute('transform', `translate(${this.t.x},${this.t.y}) scale(${this.t.k})`); this.onTransform?.(this.t); }

  zoomAt(px, py, factor) {
    const k = Math.min(3, Math.max(0.15, this.t.k * factor));
    const f = k / this.t.k;
    this.t = { k, x: px - (px - this.t.x) * f, y: py - (py - this.t.y) * f };
    this.#apply();
  }

  // ---------- gestures: one finger pans, two fingers pinch, a short tap selects ----------
  #gestures() {
    const pts = new Map();
    let start = null, pinch = null, moved = false;
    const local = e => { const r = this.svg.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    this.svg.addEventListener('pointerdown', e => {
      try { this.svg.setPointerCapture(e.pointerId); } catch { /* capture is a nicety, not a requirement */ }
      pts.set(e.pointerId, local(e));
      if (pts.size === 1) { start = { ...local(e), t: { ...this.t }, target: e.target.closest('.card') }; moved = false; }
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: this.t.k }; moved = true; }
    });
    this.svg.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, local(e));
      if (pts.size === 2 && pinch) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        this.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, (pinch.k * d / pinch.d) / this.t.k);
      } else if (pts.size === 1 && start) {
        const p = local(e);
        if (Math.hypot(p.x - start.x, p.y - start.y) > 6) { moved = true; this.svg.classList.add('dragging'); }
        if (moved) { this.t = { ...start.t, x: start.t.x + p.x - start.x, y: start.t.y + p.y - start.y }; this.#apply(); }
      }
    });
    const end = e => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      // A pinch that ends with one finger still down carries on as a pan from where the zoom left off,
      // instead of snapping back to the scale the gesture started at.
      if (pts.size === 1) { const [p] = [...pts.values()]; start = { ...p, t: { ...this.t }, target: null }; moved = true; }
      if (pts.size === 0) {
        this.svg.classList.remove('dragging');
        if (!moved && start?.target) this.onSelect(start.target.dataset.person);
        start = null;
      }
    };
    this.svg.addEventListener('pointerup', end);
    this.svg.addEventListener('pointercancel', end);
    this.svg.addEventListener('wheel', e => {
      e.preventDefault();
      const p = local(e);
      // A trackpad pinch arrives as a wheel event with ctrlKey; ordinary scrolling pans.
      if (e.ctrlKey || e.metaKey) this.zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.01));
      else { this.t = { ...this.t, x: this.t.x - e.deltaX, y: this.t.y - e.deltaY }; this.#apply(); }
    }, { passive: false });
    this.svg.addEventListener('keydown', e => {
      const card = e.target.closest?.('.card');
      if (card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); this.onSelect(card.dataset.person); }
    });
  }
}

function clip(s, n) { return s.length > n ? s.slice(0, n - 1) + '…' : s; }
