// Ribbon geometry for the engraved tree. Pure functions: layout in, shapes out.
//
// Every ribbon is exactly one link of the layout (one person to one family junction), and every disc sits on a real
// family junction, so the drawing can never show a relationship the data doesn't have. Ribbons taper with distance
// from the focus person: the focus is the trunk, ancestors spread upward like a canopy, descendants downward like roots.

// taper 1 is a flat page: every branch the same width. Below 1, branches thin with each generation from the focus,
// which the eye reads as depth (a tilted page), so it is an option, not the default.
export const RIBBON_DEFAULTS = { trunk: 40, taper: 1, min: 22, samples: 32 };

// Half-width of a branch at a given generation distance from the focus.
export function halfWidth(genDistance, o = RIBBON_DEFAULTS) {
  return Math.max(o.min, o.trunk * Math.pow(o.taper, genDistance)) / 2;
}

export function ribbons(layout, options = {}) {
  const o = { ...RIBBON_DEFAULTS, ...options };
  const out = [], discs = [];
  for (const l of layout.links) {
    // The person's end sits at its generation's distance from the focus; the junction half a generation nearer or
    // farther. A child link above the focus and a partner link at or below it reach outward from the trunk.
    const g = Math.abs(l.gen);
    let wPerson, wJunction;
    if (o.taper < 1) {
      // Tilted: branches thin with each generation from the focus.
      const outward = l.kind === 'child' ? l.gen <= 0 : l.gen >= 0;
      wPerson = halfWidth(g, o); wJunction = halfWidth(Math.max(0, g + (outward ? 0.5 : -0.5)), o);
    } else {
      // Flat: like a real tree at every fork. The trunk (a child's link up to its parents' fork, or down from a
      // couple's fork to a child) keeps its width; the two limbs between a fork and the couple start a little thinner
      // and narrow toward the card. Widths reset each generation, so nothing recedes toward a horizon.
      const W = o.trunk / 2;
      const trunk = l.kind === 'child';
      wPerson = trunk ? W : W * 0.6; wJunction = trunk ? W : W * 0.82;
    }
    const pts = [], widths = [];
    const c = branchCurve(l.from, l.to);
    for (let i = 0; i <= o.samples; i++) {
      const t = i / o.samples, u = 1 - t;
      pts.push({
        x: u * u * u * c[0].x + 3 * u * u * t * c[1].x + 3 * u * t * t * c[2].x + t * t * t * c[3].x,
        y: u * u * u * c[0].y + 3 * u * u * t * c[1].y + 3 * u * t * t * c[2].y + t * t * t * c[3].y,
      });
      const s = t * t * (3 - 2 * t);   // smooth taper between the two ends
      widths.push(wPerson + (wJunction - wPerson) * s);
    }
    out.push({ key: l.key, familyId: l.familyId, personId: l.personId, kind: l.kind, pedigree: l.pedigree, sourced: l.sourced, points: pts, widths });
  }
  for (const j of layout.junctions) {
    const touching = out.filter(r => r.familyId === j.familyId && Math.hypot(r.points.at(-1).x - j.x, r.points.at(-1).y - j.y) < 1e-6);
    if (!touching.length) continue;
    discs.push({ key: j.key, familyId: j.familyId, x: j.x, y: j.y, r: Math.max(...touching.map(r => r.widths.at(-1))) * 1.08, sourced: touching.some(r => r.sourced) });
  }
  return { ribbons: out, discs };
}

// The shape of one branch: it leaves the card vertically and leaves the fork on a diagonal, like a limb that rises
// from the fork and bends up into the card, instead of an S-curve that runs sideways.
export function branchCurve(from, to) {
  const dy = to.y - from.y;
  return [from, { x: from.x, y: from.y + dy * 0.55 }, { x: to.x + (from.x - to.x) * 0.35, y: to.y - dy * 0.42 }, to];
}

// The outline of a ribbon whose half-width is shrunk by `inset` (plus an optional wobble), as a closed polygon.
// Painting all ribbons at a series of insets draws the contour lines of their union, like the engraved sea.
export function outline(r, inset, wobble = null) {
  const left = [], right = [];
  const n = r.points.length;
  for (let i = 0; i < n; i++) {
    const p = r.points[i], a = r.points[Math.max(0, i - 1)], b = r.points[Math.min(n - 1, i + 1)];
    let tx = b.x - a.x, ty = b.y - a.y; const len = Math.hypot(tx, ty) || 1; tx /= len; ty /= len;
    const w = r.widths[i] - inset + (wobble ? wobble(i / (n - 1)) : 0);
    if (w <= 0) { left.push(null); right.push(null); continue; }
    left.push({ x: p.x - ty * w, y: p.y + tx * w });
    right.push({ x: p.x + ty * w, y: p.y - tx * w });
  }
  return { left, right };
}
