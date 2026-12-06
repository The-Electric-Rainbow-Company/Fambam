// Hourglass layout: a focus person in the middle, ancestors above, descendants (with partners) below.
//
// Deterministic: the same model and focus always give the same coordinates. Order comes from the file (parent families
// in FAMC order, partners in FAMS order, children in CHIL order). Every drawn link is a link in the data: a family
// junction exists only where a family record does, and nothing is drawn for a parent who isn't recorded.
// A person who appears twice (shared ancestors, cousin marriages) is drawn once in full; later appearances are
// "repeat" nodes that point back to the first and are not expanded again.

export const DEFAULTS = { nodeW: 176, nodeH: 60, gapX: 22, genH: 128, ancestors: 4, descendants: 3 };

export function hourglass(model, focusId, options = {}) {
  const o = { ...DEFAULTS, ...options };
  const unit = o.nodeW + o.gapX;
  const first = new Map();      // personId -> key of its first (full) node
  const nodes = [], junctions = [], links = [];

  const addNode = (personId, x, y, gen, side) => {
    const repeatOf = first.get(personId) ?? null;
    const key = repeatOf ? `${personId}~${nodes.length}` : personId;
    if (!repeatOf) first.set(personId, key);
    const n = { key, personId, x, y, gen, side, repeatOf };
    nodes.push(n);
    return n;
  };
  const shift = (from, dx) => {
    for (const n of nodes.slice(from.n)) n.x += dx;
    for (const j of junctions.slice(from.j)) j.x += dx;
    for (const l of links.slice(from.l)) { l.from.x += dx; l.to.x += dx; }
  };
  const mark = () => ({ n: nodes.length, j: junctions.length, l: links.length });
  const childLink = (familyId, node, j, pedigree) => ({
    key: `C:${familyId}:${node.key}`, kind: 'child', familyId, personId: node.personId, gen: node.gen, pedigree: pedigree ?? 'birth',
    sourced: model.childLinkSourced(familyId, node.personId), from: { x: node.x, y: node.y - o.nodeH / 2 }, to: { x: j.x, y: j.y } });
  const partnerLink = (familyId, node, j) => ({
    key: `P:${familyId}:${node.key}`, kind: 'partner', familyId, personId: node.personId, gen: node.gen,
    sourced: model.partnershipSourced(familyId), from: { x: node.x, y: node.y + o.nodeH / 2 }, to: { x: j.x, y: j.y } });

  // ---------- ancestors (upwards) ----------
  const seenAnc = new Set([focusId]);
  const buildAnc = (personId, gen, stop = false) => {
    const t = { personId, gen, groups: [], width: unit };
    if (stop || gen >= o.ancestors) return t;
    for (const fam of model.parentFamiliesOf(personId)) {
      const parents = fam.parents.map(p => { const rep = seenAnc.has(p.personId); seenAnc.add(p.personId); return buildAnc(p.personId, gen + 1, rep); });
      t.groups.push({ familyId: fam.familyId, pedigree: fam.pedigree, parents });
    }
    t.width = Math.max(unit, t.groups.reduce((s, g) => s + g.parents.reduce((a, p) => a + p.width, 0), 0));
    return t;
  };
  // Parents are placed first (depth first, left to right), then the person centred beneath them.
  const placeAnc = (t, left) => {
    const y = 0 - t.gen * o.genH;
    let x = left;
    const groups = t.groups.map(g => ({ g, ps: g.parents.map(p => { const n = placeAnc(p, x); x += p.width; return n; }) }));
    const cx = x > left ? (left + x) / 2 : left + t.width / 2;
    const self = addNode(t.personId, cx, y, 0 - t.gen, t.gen === 0 ? 'focus' : 'anc');
    for (const { g, ps } of groups) {
      if (!ps.length) continue;   // a parent family with no recorded parents draws nothing
      const j = { key: `J:${g.familyId}:${self.key}`, familyId: g.familyId, x: ps.reduce((s, n) => s + n.x, 0) / ps.length, y: y - o.genH / 2 };
      junctions.push(j);
      links.push(childLink(g.familyId, self, j, g.pedigree));
      for (const p of ps) links.push(partnerLink(g.familyId, p, j));
    }
    return self;
  };
  const anc = buildAnc(focusId, 0);
  const focus = placeAnc(anc, -anc.width / 2);
  shift({ n: 0, j: 0, l: 0 }, -focus.x);

  // ---------- descendants (downwards) ----------
  // A row is a person followed by their partners. Each partnership's children form a block centred under that
  // couple's junction where there is room, and pushed right just enough not to overlap the block before it.
  // Positions are first worked out relative to the person (x = 0), so each subtree knows its exact width.
  const seenDesc = new Set([focusId]);
  const buildDesc = (personId, gen, stop = false) => {
    const t = { personId, gen, fams: [], width: unit, offset: unit / 2 };
    if (stop) return t;
    // Partners sit beside the person: one partner on the right; two or more alternate left and right, earliest on
    // the left, so no partnership's line runs beneath another partner.
    const fams = model.partnerFamiliesOf(personId);
    const nPartners = fams.filter(f => f.partner).length;
    let slot = 0;
    const sideX = () => { slot++; if (nPartners === 1) return unit; const k = Math.ceil(slot / 2); return (slot % 2 ? -k : k) * unit; };
    for (const f of fams) {
      const show = gen < o.descendants;
      const kids = show ? f.children.map(c => { const rep = seenDesc.has(c); seenDesc.add(c); return buildDesc(c, gen + 1, rep); }) : [];
      const partnerX = f.partner ? sideX() : null;
      t.fams.push({ familyId: f.familyId, partner: f.partner, partnerX, jx: partnerX === null ? 0 : partnerX / 2, kids, blockLeft: null, hidden: show ? 0 : f.children.length });
    }
    // Children's blocks, left to right in the order of their junctions, centred where there is room.
    let prevRight = -Infinity;
    for (const f of [...t.fams].sort((a, b) => a.jx - b.jx)) {
      if (!f.kids.length) continue;
      const blockW = f.kids.reduce((a, k) => a + k.width, 0);
      f.blockLeft = Math.max(f.jx - blockW / 2, prevRight);
      prevRight = f.blockLeft + blockW;
    }
    const xsP = [0, ...t.fams.filter(f => f.partner).map(f => f.partnerX)];
    const lefts = [Math.min(...xsP) - unit / 2, ...t.fams.filter(f => f.kids.length).map(f => f.blockLeft)];
    const rights = [Math.max(...xsP) + unit / 2, prevRight];
    const minL = Math.min(...lefts), maxR = Math.max(...rights);
    t.width = maxR - minL; t.offset = -minL;
    return t;
  };
  const placeDesc = (t, left, existing = null) => {
    const y = t.gen * o.genH;
    const selfX = left + t.offset;
    const self = existing ?? addNode(t.personId, selfX, y, t.gen, 'desc');
    const at = { ...self, x: selfX };   // where this person sits on the descendant side
    const partners = t.fams.map(f => f.partner ? addNode(f.partner, selfX + f.partnerX, y, t.gen, 'partner') : null);
    t.fams.forEach((f, i) => {
      let x = selfX + (f.blockLeft ?? 0);
      const kids = f.kids.map(k => { const n = placeDesc(k, x).self; x += k.width; return n; });
      const partner = partners[i];
      if (!partner && !kids.length && !f.hidden) return;   // an empty family record draws nothing
      const j = { key: `J:${f.familyId}:${self.key}`, familyId: f.familyId, x: selfX + f.jx, y: y + o.genH / 2, hiddenChildren: f.hidden };
      junctions.push(j);
      links.push(partnerLink(f.familyId, at, j));
      if (partner) links.push(partnerLink(f.familyId, partner, j));
      for (const k of kids) links.push(childLink(f.familyId, k, j, model.parentFamiliesOf(k.personId).find(p => p.familyId === f.familyId)?.pedigree));
    });
    return { self, selfX };
  };
  const desc = buildDesc(focusId, 0);
  const m = mark();
  const { selfX } = placeDesc(desc, 0, focus);
  shift(m, -selfX);   // line the focus's descendant-side position up with x = 0

  const xs = nodes.map(n => n.x), ys = nodes.map(n => n.y);
  const bounds = { minX: Math.min(...xs) - o.nodeW / 2, maxX: Math.max(...xs) + o.nodeW / 2, minY: Math.min(...ys) - o.nodeH / 2, maxY: Math.max(...ys) + o.nodeH / 2 };
  return { focusId, nodes, junctions, links, bounds, options: o };
}
