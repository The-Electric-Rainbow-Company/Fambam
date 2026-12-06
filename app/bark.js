// The tree's lines: draws every strand from src/render/strands.js as a clean, uniform vector line, the way Verdigris
// draws ink strokes (a Catmull-Rom curve through the points, round caps and joins). Six lanes per branch; the two
// outer lanes are the bright crest, as on the Stellar Sea's waves, the four inside take the palette's colours.
// Branches backed by a cited source are drawn at full strength, unsourced ones faint. Drawing only.
import { strands as buildStrands } from '../src/render/strands.js';

const PALETTES = {
  gold:   { crest: '#f0c071', lanes: ['#c9a25e', '#b07f9e', '#7fa9a4', '#d6b56f'] },
  copper: { crest: '#e9955a', lanes: ['#c47d4e', '#a96f8f', '#7a9e9a', '#d39561'] },
  foil:   { crest: '#f3cf86', lanes: ['#b98ab8', '#6fb3b0', '#d58fa0', '#9fc27a'] },
};
export const BARK_DEFAULTS = { enabled: true, palette: 'gold', glitter: true, animate: true };

const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

export class BarkPainter {
  constructor(canvas) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.geo = null; this.flash = new Map(); this.settings = { ...BARK_DEFAULTS }; this.raf = 0; this.t = { x: 0, y: 0, k: 1 };
  }

  setLayout(layout) {
    this.geo = buildStrands(layout);
    for (const s of this.geo.segments) {
      const xs = s.points.map(p => p.x), ys = s.points.map(p => p.y);
      s.box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    }
    this.request();
  }

  setTransform(t) { this.t = { ...t }; this.request(); }
  setSettings(s) { this.settings = { ...this.settings, ...s }; this.request(); }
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
    if (!this.geo || !s.enabled) return;
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * x, dpr * y);
    const view = [-x / k, -y / k, (canvas.width / dpr - x) / k, (canvas.height / dpr - y) / k];
    const pad = 4;
    const visible = g => g.box[2] >= view[0] - pad && g.box[0] <= view[2] + pad && g.box[3] >= view[1] - pad && g.box[1] <= view[3] + pad;
    const lanes = this.geo.lanes;
    const width = Math.max(1.25, 0.9 / k);   // constant on the tree, never thinner than about a pixel on screen
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const colour = lane => (lane === 0 || lane === lanes - 1) ? pal.crest : pal.lanes[(lane - 1) % pal.lanes.length];

    // Unsourced first and faint, then sourced at full strength on top.
    for (const sourced of [false, true]) {
      ctx.globalAlpha = sourced ? 1 : 0.42;
      for (const g of this.geo.segments) {
        if (g.sourced !== sourced || !visible(g)) continue;
        ctx.strokeStyle = colour(g.lane);
        ctx.lineWidth = (g.lane === 0 || g.lane === lanes - 1) ? width * 1.35 : width;
        ctx.beginPath(); tracePath(ctx, g.points); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    // Light-up: citing a source makes that family's lines flare and settle (Luna's idea).
    const now = performance.now();
    let animating = false;
    for (const [fam, t0] of this.flash) {
      const p = (now - t0) / 1800;
      if (p >= 1) { this.flash.delete(fam); continue; }
      animating = true;
      const a = (1 - p) * (1 - p);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = `rgba(255, 226, 160, ${0.8 * a})`; ctx.lineWidth = width * (1 + 2.5 * a);
      for (const g of this.geo.segments) if (g.familyId === fam) { ctx.beginPath(); tracePath(ctx, g.points); ctx.stroke(); }
      ctx.restore();
    }

    if (s.glitter) animating = this.#glitter(view, k, now) || animating;
    if (animating) this.request();
  }

  // Sparse four-pointed glints fixed in tree space, twinkling if animation is on.
  #glitter(view, k, now) {
    const { ctx } = this, cell = Math.max(46, 70 / k), twinkle = this.settings.animate;
    for (let gx = Math.floor(view[0] / cell); gx <= Math.ceil(view[2] / cell); gx++) {
      for (let gy = Math.floor(view[1] / cell); gy <= Math.ceil(view[3] / cell); gy++) {
        const h = hash(gx * 157.3 + gy * 31.7);
        if (h > 0.22) continue;
        const px = (gx + hash(gx * 3.1 + gy * 7.7)) * cell, py = (gy + hash(gx * 5.3 + gy * 1.9)) * cell;
        const tw = twinkle ? 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(now / 900 * (0.6 + h) + h * 40), 3) : 0.7;
        const size = (0.8 + 1.5 * hash(gx + gy * 13.1)) / k;
        const hue = ['255,240,210', '190,220,255', '255,190,230', '200,255,220'][Math.floor(hash(gx * 9.1 + gy) * 4)];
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

// Verdigris's stroke tracing: a Catmull-Rom curve through the points, as cubic Béziers.
function tracePath(ctx, pts) {
  if (pts.length < 2) return;
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 2) { ctx.lineTo(pts[1].x, pts[1].y); return; }
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    ctx.bezierCurveTo(p1.x + (p2.x - p0.x) / 6, p1.y + (p2.y - p0.y) / 6, p2.x - (p3.x - p1.x) / 6, p2.y - (p3.y - p1.y) / 6, p2.x, p2.y);
  }
}
