// The engraved tree: paints the layout's ribbons as one flat surface of bark lines, in the Stellar Sea's style.
//
// Technique (the canvas equivalent of FS_WAVE's lineAA on a distance field): every ribbon is filled at a series of
// shrinking widths, alternating line colour and paper colour. Because each pass fills ALL ribbons at the same inset,
// the result is the contour lines of their union, so where branches meet, the lines merge like the sea's waves.
// A bright foil crest runs along the outer edge, a little wobble gives the lines their bark grain, and glitter is
// scattered on top. Drawing only: the shapes come from src/render/ribbons.js, one ribbon per real link.
import { ribbons as buildRibbons, outline, halfWidth } from '../src/render/ribbons.js';

const PALETTES = {
  gold:   { crest: '#f0c071', line: ['#c9a25e', '#b07f9e', '#d6b56f', '#7fa9a4'], paper: '#0d1120', dim: ['#6f5f4a', '#5b4c62', '#69604c'], dimCrest: '#a0814f' },
  copper: { crest: '#e9955a', line: ['#c47d4e', '#a96f8f', '#d39561', '#7a9e9a'], paper: '#0e1020', dim: ['#6d5244', '#5a4658', '#6a5546'], dimCrest: '#9c6a46' },
  foil:   { crest: '#f3cf86', line: ['#d4a75d', '#b98ab8', '#6fb3b0', '#d58fa0', '#9fc27a'], paper: '#0c1020', dim: ['#5d5470', '#4f5a66', '#665a50'], dimCrest: '#8f7a52' },
};

export const BARK_DEFAULTS = { enabled: true, palette: 'gold', lines: 5, glitter: true, animate: true, tilt: false };

// Small deterministic noise, so the grain is the same every time the same tree is drawn.
const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = x => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i) * (1 - u) + hash(i + 1) * u; };
const seedOf = key => { let h = 0; for (const c of key) h = (h * 31 + c.charCodeAt(0)) | 0; return (h % 1000) / 7.3; };

export class BarkPainter {
  constructor(canvas) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.shapes = null; this.flash = new Map(); this.settings = { ...BARK_DEFAULTS }; this.raf = 0; this.t = { x: 0, y: 0, k: 1 };
  }

  setLayout(layout) {
    this.layout = layout;
    this.shapes = buildRibbons(layout, this.settings.tilt ? { taper: 0.8, trunk: 96 } : {});
    for (const r of this.shapes.ribbons) {
      const xs = r.points.map(p => p.x), ys = r.points.map(p => p.y), w = Math.max(...r.widths);
      r.box = [Math.min(...xs) - w, Math.min(...ys) - w, Math.max(...xs) + w, Math.max(...ys) + w];
      r.seed = seedOf(r.key);
    }
    this.request();
  }

  setTransform(t) { this.t = { ...t }; this.request(); }
  setSettings(s) { const tiltChanged = s.tilt !== undefined && s.tilt !== this.settings.tilt; this.settings = { ...this.settings, ...s }; if (tiltChanged && this.layout) this.setLayout(this.layout); else this.request(); }
  lightUp(familyId) { if (this.settings.animate) { this.flash.set(familyId, performance.now()); this.request(); } }

  request() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(); }); }

  resize() {
    const r = this.canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(r.width * dpr); this.canvas.height = Math.round(r.height * dpr);
    this.dpr = dpr; this.request();
  }

  draw() {
    const { ctx, canvas } = this, s = this.settings, dpr = this.dpr ?? 1, { x, y, k } = this.t;
    const pal = PALETTES[s.palette] ?? PALETTES.gold;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0a0b12'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (!this.shapes || !s.enabled) return;
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * x, dpr * y);
    // The visible area in tree coordinates, for culling.
    const view = [-x / k, -y / k, (canvas.width / dpr - x) / k, (canvas.height / dpr - y) / k];
    const visible = r => r.box[2] >= view[0] && r.box[0] <= view[2] && r.box[3] >= view[1] && r.box[1] <= view[3];

    const px = 1 / k;                                   // one screen pixel in tree units
    // Line spacing is fixed on the tree, not on screen: the trunk always carries the same number of lines, thinner
    // branches fewer, and zooming only enlarges them, so no lines appear or vanish as you zoom.
    const trunk = this.settings.tilt ? halfWidth(0, { trunk: 96, taper: 0.8, min: 22 }) : halfWidth(0), lines = Math.max(1, s.lines ?? 5);
    const crestW = Math.min(2.4 * px, trunk * 0.08);
    const spacing = (trunk - crestW) / (lines + 0.5);
    const lw = Math.min(1.1 * px, spacing * 0.35);
    const now = performance.now();

    for (const sourced of [false, true]) {
      const rs = this.shapes.ribbons.filter(r => r.sourced === sourced && visible(r));
      const ds = this.shapes.discs.filter(d => d.sourced === sourced);
      if (!rs.length) continue;
      const maxW = Math.max(...rs.map(r => Math.max(...r.widths)), ...ds.map(d => d.r));
      const step = spacing;   // unsourced bark has the same lines, in quieter colours
      const levels = Math.min(lines + 1, Math.ceil(maxW / step));
      // Each shape is filled on its own: one combined path could cancel itself where shapes of opposite winding overlap.
      const fillAll = (inset, color, level) => {
        ctx.fillStyle = color;
        for (const r of rs) {
          const amp = step * 0.1 * Math.min(1, level / 2);   // a gentle grain, never enough to make stray fragments
          const wob = level > 0 ? t => (noise(t * 4 + r.seed + level * 1.7) - 0.5) * 2 * amp : null;
          ctx.beginPath(); path(ctx, outline(r, inset, wob)); ctx.fill();
        }
        for (const d of ds) { const rr = d.r - inset; if (rr > 0) { ctx.beginPath(); ctx.arc(d.x, d.y, rr, 0, Math.PI * 2); ctx.fill(); } }
      };
      // Crest: a soft glow, then the foil edge.
      fillAll(0, sourced ? pal.crest : pal.dimCrest, 0);
      fillAll(crestW, pal.paper, 0);
      for (let i = 1; i <= levels; i++) {
        const inset = crestW + i * step;
        const col = sourced ? pal.line[i % pal.line.length] : pal.dim[i % pal.dim.length];
        fillAll(inset - lw, col, i);
        fillAll(inset, pal.paper, i);
      }
    }

    // Light-up: a citation makes its family's branches flare and settle (Luna's idea).
    let animating = false;
    for (const [fam, t0] of this.flash) {
      const p = (now - t0) / 1800;
      if (p >= 1) { this.flash.delete(fam); continue; }
      animating = true;
      const a = (1 - p) * (1 - p);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.shadowColor = '#ffd98a'; ctx.shadowBlur = 24 * dpr * a;
      ctx.fillStyle = `rgba(255, 222, 150, ${0.55 * a})`;
      for (const r of this.shapes.ribbons.filter(r => r.familyId === fam)) { ctx.beginPath(); path(ctx, outline(r, -3 * px * a)); ctx.fill(); }
      ctx.restore();
    }

    if (s.glitter) animating = this.#glitter(view, k, dpr, now) || animating;
    if (animating) this.request();
  }

  // Four-pointed glints fixed in tree space, a few per cell, twinkling if animation is on.
  #glitter(view, k, dpr, now) {
    const { ctx } = this, cell = Math.max(46, 70 / k);
    const twinkle = this.settings.animate;
    for (let gx = Math.floor(view[0] / cell); gx <= Math.ceil(view[2] / cell); gx++) {
      for (let gy = Math.floor(view[1] / cell); gy <= Math.ceil(view[3] / cell); gy++) {
        const h = hash(gx * 157.3 + gy * 31.7);
        if (h > 0.22) continue;
        const px = (gx + hash(gx * 3.1 + gy * 7.7)) * cell, py = (gy + hash(gx * 5.3 + gy * 1.9)) * cell;
        const tw = twinkle ? 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(now / 900 * (0.6 + h) + h * 40), 3) : 0.7;
        const size = (0.8 + 1.5 * hash(gx + gy * 13.1)) / k;
        const hue = [`255,240,210`, `190,220,255`, `255,190,230`, `200,255,220`][Math.floor(hash(gx * 9.1 + gy) * 4)];
        ctx.fillStyle = `rgba(${hue},${0.6 * tw})`;
        ctx.beginPath();
        ctx.moveTo(px, py - size * 2.2); ctx.lineTo(px + size * 0.35, py); ctx.lineTo(px, py + size * 2.2); ctx.lineTo(px - size * 0.35, py); ctx.closePath();
        ctx.moveTo(px - size * 2.2, py); ctx.lineTo(px, py + size * 0.35); ctx.lineTo(px + size * 2.2, py); ctx.lineTo(px, py - size * 0.35); ctx.closePath();
        ctx.fill();
      }
    }
    return twinkle;
  }
}

// Append a ribbon outline (possibly broken where it narrows to nothing) to the current path.
function path(ctx, { left, right }) {
  let run = [];
  const flush = () => {
    if (run.length < 2) { run = []; return; }
    ctx.moveTo(left[run[0]].x, left[run[0]].y);
    for (const i of run) ctx.lineTo(left[i].x, left[i].y);
    for (let j = run.length - 1; j >= 0; j--) ctx.lineTo(right[run[j]].x, right[run[j]].y);
    ctx.closePath(); run = [];
  };
  for (let i = 0; i < left.length; i++) { if (left[i]) run.push(i); else flush(); }
  flush();
}
