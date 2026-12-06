import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseGedcom } from '../src/gedcom/parse.js';
import { Genealogy } from '../src/model/genealogy.js';
import { hourglass } from '../src/layout/hourglass.js';
import { strands, LANES, laneOffset } from '../src/render/strands.js';

const g = new Genealogy(parseGedcom(new Uint8Array(readFileSync(new URL('./fixtures/classic-551.ged', import.meta.url)))));
const close = (a, b) => Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6;
const ends = s => [s.points[0], s.points.at(-1)];

test('six lanes per branch, each lane one real link', () => {
  for (const focus of g.people().map(p => p.id)) {
    const l = hourglass(g, focus), { segments } = strands(l);
    const linkSegs = segments.filter(s => s.link);
    assert.equal(linkSegs.length, l.links.length * LANES);
    for (const s of linkSegs) assert.ok(l.links.some(x => x.key === s.link && x.familyId === s.familyId && x.personId === s.personId));
  }
});

test('constant width: lanes stay a fixed distance apart along every branch', () => {
  const l = hourglass(g, '@I9@'), { segments } = strands(l);
  for (const link of l.links) {
    const lanes = segments.filter(s => s.link === link.key).sort((a, b) => a.lane - b.lane);
    for (const i of [0, Math.floor(lanes[0].points.length / 2), lanes[0].points.length - 1]) {
      const w = Math.hypot(lanes[LANES - 1].points[i].x - lanes[0].points[i].x, lanes[LANES - 1].points[i].y - lanes[0].points[i].y);
      assert.ok(Math.abs(w - (laneOffset(LANES - 1) - laneOffset(0))) < 0.6, `${link.key} keeps its width (${w.toFixed(2)})`);
    }
  }
});

test('at every crotch, lane i of the trunk continues as lane i of each limb', () => {
  const l = hourglass(g, '@I9@'), { segments } = strands(l);
  for (const j of l.junctions) {
    const here = l.links.filter(x => x.familyId === j.familyId && close(x.to, j));
    assert.ok(here.length >= 2);
    for (let lane = 0; lane < LANES; lane++) {
      const pts = here.map(x => { const s = segments.find(s => s.link === x.key && s.lane === lane); return ends(s).find(p => Math.abs(p.y - j.y) < 1e-6); });
      for (const p of pts) assert.ok(close(p, pts[0]), `${j.familyId} lane ${lane} meets at one point`);
    }
  }
});

test('lanes carry on behind each card, so a lane runs unbroken from the trunk to the tips', () => {
  const l = hourglass(g, '@I9@'), { segments } = strands(l);
  // Follow lane 2 from Iris up through Gideon to Gideon's grandparents: every hop must share an end point.
  const path = ['C:@F4@:@I9@', 'P:@F4@:@I7@', 'card:@I7@', 'C:@F2@:@I7@', 'P:@F2@:@I3@', 'card:@I3@', 'C:@F1@:@I3@', 'P:@F1@:@I1@'];
  const seg = key => segments.find(s => (s.link ?? s.key.split('#')[0]) === key && s.lane === 2);
  for (let i = 0; i < path.length - 1; i++) {
    const a = seg(path[i]), b = seg(path[i + 1]);
    assert.ok(a && b, `${path[i]} → ${path[i + 1]} exist`);
    assert.ok(ends(a).some(p => ends(b).some(q => close(p, q))), `${path[i]} joins ${path[i + 1]}`);
  }
});

test('lane order never mirrors: lane 0 is always on the left', () => {
  const l = hourglass(g, '@I6@'), { segments } = strands(l);
  for (const link of l.links) {
    const a = segments.find(s => s.link === link.key && s.lane === 0), b = segments.find(s => s.link === link.key && s.lane === LANES - 1);
    assert.ok(a.points[0].x < b.points[0].x && a.points.at(-1).x < b.points.at(-1).x);
  }
});
