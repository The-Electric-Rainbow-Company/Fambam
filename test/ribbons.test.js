import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseGedcom } from '../src/gedcom/parse.js';
import { Genealogy } from '../src/model/genealogy.js';
import { hourglass } from '../src/layout/hourglass.js';
import { ribbons, outline, halfWidth } from '../src/render/ribbons.js';

const g = new Genealogy(parseGedcom(new Uint8Array(readFileSync(new URL('./fixtures/classic-551.ged', import.meta.url)))));

test('every ribbon is exactly one link of the layout, and every knot sits on a real family junction', () => {
  for (const focus of g.people().map(p => p.id)) {
    const l = hourglass(g, focus), { ribbons: rs, discs } = ribbons(l);
    assert.equal(rs.length, l.links.length);
    assert.deepEqual(rs.map(r => r.key).sort(), l.links.map(x => x.key).sort());
    for (const r of rs) {
      const link = l.links.find(x => x.key === r.key);
      assert.deepEqual(r.points[0], link.from); assert.deepEqual(r.points.at(-1), link.to);
      assert.equal(r.sourced, link.sourced);
    }
    for (const d of discs) assert.ok(l.junctions.some(j => j.familyId === d.familyId && j.x === d.x && j.y === d.y));
  }
});

test('by default the page is flat: no branch width depends on its generation', () => {
  const { ribbons: rs } = ribbons(hourglass(g, '@I9@'));
  const trunks = rs.filter(r => r.kind === 'child'), limbs = rs.filter(r => r.kind === 'partner');
  assert.ok(trunks.length > 2 && limbs.length > 2);
  for (const r of trunks) assert.deepEqual(r.widths, trunks[0].widths, 'every trunk segment alike');
  for (const r of limbs) assert.deepEqual(r.widths, limbs[0].widths, 'every limb alike');
  assert.ok(limbs[0].widths[0] < limbs[0].widths.at(-1), 'a limb narrows toward its card, like a real branch');
  assert.ok(Math.max(...limbs[0].widths) < trunks[0].widths[0], 'limbs are thinner than the trunk they fork from');
});

test('tilted: branches taper away from the trunk', () => {
  const tilt = { taper: 0.8, trunk: 96 };
  for (let n = 0; n < 6; n++) assert.ok(halfWidth(n, { ...tilt, min: 22 }) >= halfWidth(n + 1, { ...tilt, min: 22 }));
  const l = hourglass(g, '@I9@'), { ribbons: rs } = ribbons(l, tilt);
  const own = rs.find(r => r.kind === 'child' && r.personId === '@I9@');            // Iris to her parents
  const far = rs.find(r => r.kind === 'partner' && r.personId === '@I1@');           // a great-grandparent's branch
  assert.ok(Math.max(...own.widths) > Math.max(...far.widths));
  assert.ok(own.widths[0] >= own.widths.at(-1), 'thicker at the person nearer the trunk');
});

test('an outline shrinks to nothing rather than inverting', () => {
  const l = hourglass(g, '@I9@'), r = ribbons(l).ribbons[0];
  const o = outline(r, Math.max(...r.widths) + 1);
  assert.ok(o.left.every(p => p === null));
});
