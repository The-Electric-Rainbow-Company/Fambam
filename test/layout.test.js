import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseGedcom } from '../src/gedcom/parse.js';
import { Genealogy } from '../src/model/genealogy.js';
import { hourglass } from '../src/layout/hourglass.js';

const load = name => new Genealogy(parseGedcom(new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)))));
const full = l => l.nodes.filter(n => !n.repeatOf);
const at = (l, id) => l.nodes.find(n => n.key === id);

test('the focus sits at the origin, ancestors above, descendants below', () => {
  const l = hourglass(load('classic-551.ged'), '@I4@');   // Dora: parents above, child below, two husbands' worth of family nearby
  assert.deepEqual([at(l, '@I4@').x, at(l, '@I4@').y], [0, 0]);
  for (const n of l.nodes) if (n.side === 'anc') assert.ok(n.y < 0); else if (n.side === 'desc') assert.ok(n.y > 0); else if (n.side === 'partner') assert.ok(n.y >= 0); else assert.equal(n.y, 0);
});

test('layout is deterministic', () => {
  const g = load('classic-551.ged');
  assert.deepEqual(JSON.stringify(hourglass(g, '@I9@')), JSON.stringify(hourglass(g, '@I9@')));
});

test('shared ancestors are drawn once in full; the second appearance is a repeat that is not expanded', () => {
  const l = hourglass(load('classic-551.ged'), '@I9@');   // Iris: first cousins' child
  const arthur = l.nodes.filter(n => n.personId === '@I1@');
  assert.equal(arthur.length, 2);
  assert.equal(arthur.filter(n => n.repeatOf).length, 1);
  assert.equal(arthur.find(n => n.repeatOf).repeatOf, '@I1@');
  // Every full person appears once.
  const ids = full(l).map(n => n.personId);
  assert.equal(new Set(ids).size, ids.length);
});

test('every link joins real data: a family junction and a person in that family', () => {
  const g = load('classic-551.ged');
  for (const focus of g.people().map(p => p.id)) {
    const l = hourglass(g, focus);
    for (const link of l.links) {
      const fam = g.family(link.familyId);
      assert.ok(fam, `${link.key} names a real family`);
      const members = link.kind === 'child' ? fam.children.map(c => c.personId) : fam.partners.map(p => p.personId);
      assert.ok(members.includes(link.personId), `${link.key}: ${link.personId} really is a ${link.kind} in ${link.familyId}`);
    }
    for (const j of l.junctions) assert.ok(l.links.some(x => x.familyId === j.familyId), 'no junction without a link');
  }
});

test('an unknown parent draws nothing; a single known parent draws one line', () => {
  const l = hourglass(load('classic-551.ged'), '@I5@');   // Elsie: mother Lark known, father unknown
  const up = l.links.filter(x => x.kind === 'partner' && l.nodes.find(n => n.personId === x.personId)?.side === 'anc');
  assert.deepEqual(up.map(x => x.personId), ['@I12@']);
});

test('two partnerships put both partners beside the person, with each family\'s children under its own couple', () => {
  const l = hourglass(load('classic-551.ged'), '@I6@');   // Felix: Dora, then Juniper
  const partners = l.nodes.filter(n => n.side === 'partner' && n.y === 0).map(n => n.personId);
  assert.deepEqual(partners, ['@I4@', '@I10@']);
  assert.ok(at(l, '@I4@').x < 0 && at(l, '@I10@').x > 0, 'two partners sit on either side, earliest on the left');
  for (const j of l.junctions.filter(j => ['@F3@', '@F5@'].includes(j.familyId))) {
    const partner = at(l, j.familyId === '@F3@' ? '@I4@' : '@I10@');
    const lo = Math.min(0, partner.x), hi = Math.max(0, partner.x);
    for (const other of l.nodes.filter(n => n.y === 0 && n !== partner && n.personId !== '@I6@')) assert.ok(other.x < lo || other.x > hi, `${j.familyId}'s line does not pass under ${other.personId}`);
  }
  const hazel = at(l, '@I8@'), kit = at(l, '@I11@');
  assert.ok(hazel.x < kit.x, 'first family\'s children on the left');
  const junctionOf = fam => l.junctions.find(j => j.familyId === fam).x;
  assert.equal(at(l, '@I9@').x, junctionOf('@F4@'), 'where there is room, a child sits right under its couple');
  assert.ok(kit.x >= junctionOf('@F5@'), 'where there is not, the block moves right instead of overlapping');
  const adopted = l.links.find(x => x.kind === 'child' && x.personId === '@I11@');
  assert.equal(adopted.pedigree, 'adopted');
});

test('people do not overlap', () => {
  const g = load('classic-551.ged');
  for (const focus of g.people().map(p => p.id)) {
    const l = hourglass(g, focus);
    for (const a of l.nodes) for (const b of l.nodes) if (a !== b && a.y === b.y) assert.ok(Math.abs(a.x - b.x) >= l.options.nodeW, `${focus}: ${a.key} and ${b.key} overlap`);
  }
});

test('adding a relative extends the tree without moving the focus', () => {
  const g = load('classic-551.ged');
  const before = hourglass(g, '@I9@');
  const p = g.addPerson({ given: 'Oren', surname: 'Pike' });
  const f = g.addFamily([{ personId: p, role: 'HUSB' }, { personId: '@I9@', role: 'WIFE' }]);
  const c = g.addPerson({ given: 'Pip', surname: 'Pike' });
  g.addChild(f, c);
  const after = hourglass(g, '@I9@');
  assert.deepEqual([at(after, '@I9@').x, at(after, '@I9@').y], [0, 0]);
  assert.ok(at(after, c).y > 0);
  assert.equal(after.links.filter(x => x.familyId === f).length, 3);
  // The ancestor side is unchanged by a new descendant.
  const anc = l => l.nodes.filter(n => n.side === 'anc').map(n => [n.key, n.x, n.y]);
  assert.deepEqual(anc(after), anc(before));
});

test('links know whether a source backs them', () => {
  const g = load('classic-551.ged');
  let l = hourglass(g, '@I3@');   // Cedric, son of Arthur and Beatrix; no citations on that link yet
  assert.equal(l.links.find(x => x.kind === 'child' && x.personId === '@I3@').sourced, false);
  g.cite('@F1@', '@S1@', { page: 'Marriage register, 1874' });
  l = hourglass(g, '@I3@');
  assert.ok(l.links.filter(x => x.familyId === '@F1@').every(x => x.sourced), 'citing the family lights up its links');
  // Arthur's birth is cited, which backs his link to his own parents (none recorded), not his children's links.
  assert.equal(g.childLinkSourced('@F2@', '@I7@'), false);
});
