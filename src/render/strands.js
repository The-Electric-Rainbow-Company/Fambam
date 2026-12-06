// Strand geometry: every branch of the tree is a bundle of LANES parallel lines of constant width.
//
// Each lane runs unbroken from the bottom of the trunk to the tip of every branch. At each crotch (a family junction)
// every lane splits in two, lane i of the trunk continuing as lane i of both limbs; below the focus, roots split the
// same way into each child. Lanes also pass behind each person's card, so a lane is one continuous path through the
// generations, and later it can light up to show a connection.
//
// Pure functions: layout in, polylines out. Every segment belongs to one real link of the layout (or to a person's
// own card), so the drawing can never show a relationship the data doesn't have.

export const LANES = 6;
export const STRAND_DEFAULTS = { lanes: LANES, gap: 4.2, samples: 28 };

// Lane i's offset from the bundle's centre line; lane 0 is the leftmost when the bundle runs upward.
export const laneOffset = (i, o = STRAND_DEFAULTS) => (i - (o.lanes - 1) / 2) * o.gap;

// A branch leaves both ends vertically, so at every crotch all bundles share one horizontal cross-section and their
// lanes meet exactly. Always built from the lower end to the upper end, so lane order never mirrors.
export function branchCurve(a, b) {
  const [lo, hi] = a.y >= b.y ? [a, b] : [b, a];
  const dy = hi.y - lo.y;
  return [lo, { x: lo.x, y: lo.y + dy * 0.5 }, { x: hi.x, y: hi.y - dy * 0.5 }, hi];
}

function sample(c, n) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    pts.push({ x: u * u * u * c[0].x + 3 * u * u * t * c[1].x + 3 * u * t * t * c[2].x + t * t * t * c[3].x,
               y: u * u * u * c[0].y + 3 * u * u * t * c[1].y + 3 * u * t * t * c[2].y + t * t * t * c[3].y });
  }
  return pts;
}

// Offset a centre line sideways. The normal is the upward tangent turned to the right, so +offset is to the right.
function offsetLine(pts, off) {
  const last = pts.length - 1;
  return pts.map((p, i) => {
    // Both ends of a branch are vertical by construction, so lanes meet exactly at every crotch and card edge.
    if (i === 0 || i === last) return { x: p.x + off, y: p.y };
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let tx = b.x - a.x, ty = b.y - a.y; const len = Math.hypot(tx, ty) || 1; tx /= len; ty /= len;
    return { x: p.x - ty * off, y: p.y + tx * off };
  });
}

export function strands(layout, options = {}) {
  const o = { ...STRAND_DEFAULTS, ...options };
  const h = layout.options.nodeH;
  const segments = [];
  // Branches: one bundle per link, person edge to family junction.
  for (const l of layout.links) {
    const centre = sample(branchCurve(l.from, l.to), o.samples);
    for (let lane = 0; lane < o.lanes; lane++) {
      segments.push({ key: `${l.key}#${lane}`, link: l.key, lane, kind: l.kind, familyId: l.familyId, personId: l.personId,
        sourced: l.sourced, points: offsetLine(centre, laneOffset(lane, o)) });
    }
  }
  // Behind each card that has branches on both sides, the lanes carry straight on through it.
  for (const n of layout.nodes) {
    if (n.repeatOf) continue;
    const top = { x: n.x, y: n.y - h / 2 }, bottom = { x: n.x, y: n.y + h / 2 };
    const at = p => layout.links.some(l => l.personId === n.personId && Math.abs(l.from.x - p.x) < 1e-6 && Math.abs(l.from.y - p.y) < 1e-6);
    if (!at(top) || !at(bottom)) continue;
    for (let lane = 0; lane < o.lanes; lane++) {
      const off = laneOffset(lane, o);
      segments.push({ key: `card:${n.key}#${lane}`, link: null, lane, kind: 'card', familyId: null, personId: n.personId, sourced: true,
        points: [{ x: bottom.x + off, y: bottom.y }, { x: top.x + off, y: top.y }] });
    }
  }
  return { segments, lanes: o.lanes };
}
