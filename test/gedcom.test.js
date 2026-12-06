import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseGedcom } from '../src/gedcom/parse.js';
import { serializeBytes, serializeText } from '../src/gedcom/serialize.js';
import { Genealogy } from '../src/model/genealogy.js';
import { compatibilityReport } from '../src/model/report.js';

const fixture = name => new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));
const FIXTURES = ['classic-551.ged', 'modern-70.ged', 'messy-55.ged'];
const load = name => { const doc = parseGedcom(fixture(name)); return { doc, g: new Genealogy(doc) }; };
const byName = (g, name) => g.people().find(p => p.name === name);
const changedLines = (a, b) => {
  const x = new TextDecoder().decode(a).split(/\r\n|\r|\n/), y = new TextDecoder().decode(b).split(/\r\n|\r|\n/);
  const removed = x.filter(l => !y.includes(l)), added = y.filter(l => !x.includes(l));
  return { removed, added };
};

// ---------- lossless round trip ----------
for (const name of FIXTURES) {
  test(`${name}: an untouched import exports byte-identical`, () => {
    const bytes = fixture(name);
    assert.deepEqual(serializeBytes(parseGedcom(bytes)), bytes);
  });
}

test('version, encoding, BOM and line endings are detected', () => {
  const c = parseGedcom(fixture('classic-551.ged'));
  assert.equal(c.version, '5.5.1'); assert.equal(c.encoding, 'utf-8'); assert.equal(c.bom, true); assert.equal(c.eol, '\r\n');
  const m = parseGedcom(fixture('modern-70.ged'));
  assert.equal(m.version, '7.0'); assert.equal(m.bom, false); assert.equal(m.eol, '\n'); assert.ok(m.isV7());
  const x = parseGedcom(fixture('messy-55.ged'));
  assert.equal(x.version, '5.5'); assert.equal(x.encoding, 'bytes'); assert.equal(x.charset, 'ANSEL');
});

test('messy input is kept, and every problem is reported', () => {
  const { doc } = load('messy-55.ged');
  const msgs = doc.warnings.map(w => w.message).join('\n');
  assert.match(msgs, /not UTF-8/);
  assert.match(msgs, /not valid GEDCOM/);
  assert.match(msgs, /jumps from level 1 to 3/);
  assert.ok(!serializeText(doc).endsWith('\n'), 'a missing final line ending stays missing');
});

// ---------- reading the family ----------
test('names, including non-ASCII ones, are read from the file', () => {
  const { g } = load('classic-551.ged');
  const j = g.person('@I10@');
  assert.equal(j.given, 'Juniper Zoë'); assert.equal(j.surname, 'Núñez');
  assert.equal(byName(g, 'Iris Fennick').sex, 'F');
});

test('multiple partnerships', () => {
  const { g } = load('classic-551.ged');
  const felix = g.partnerFamiliesOf('@I6@');
  assert.deepEqual(felix.map(f => f.partner).sort(), ['@I10@', '@I4@']);
  const divorced = felix.find(f => f.partner === '@I4@').family;
  assert.equal(divorced.events.find(e => e.tag === 'DIV').date, '1925');
});

test('adoption keeps its pedigree, and per-parent types from other programs are visible', () => {
  const { g } = load('classic-551.ged');
  const [fam] = g.parentFamiliesOf('@I11@');
  assert.equal(fam.pedigree, 'adopted'); assert.equal(fam.fatherRel, 'Adopted'); assert.equal(fam.motherRel, 'Adopted');
  const { g: g7 } = load('modern-70.ged');
  assert.equal(g7.parentFamiliesOf('@I2@')[0].pedigree, 'adopted');
});

test('an unknown parent stays unknown', () => {
  const { g } = load('classic-551.ged');
  assert.deepEqual(g.parentsOf('@I5@'), ['@I12@']);
  assert.deepEqual(g.parentsOf('@I1@'), []);
  const { g: g7 } = load('modern-70.ged');
  assert.deepEqual(g7.parentsOf('@I2@'), ['@I1@'], '@VOID@ is not a person');
});

test('shared ancestors (first cousins who married) are listed once, with both paths counted', () => {
  const { g } = load('classic-551.ged');
  const { generations, repeated } = g.ancestors('@I9@');
  assert.deepEqual(generations[0].sort(), ['@I7@', '@I8@']);
  assert.deepEqual(generations[2].sort(), ['@I12@', '@I1@', '@I2@']);
  assert.deepEqual(repeated.map(r => [r.id, r.paths]).sort(), [['@I1@', 2], ['@I2@', 2]]);
  const d = g.descendants('@I1@');
  assert.ok(d.generations.flat().includes('@I9@'));
  assert.deepEqual(d.repeated.map(r => r.id), ['@I9@']);
});

test('events, sources, notes and media are read', () => {
  const { g } = load('classic-551.ged');
  const arthur = g.person('@I1@');
  const birth = arthur.events.find(e => e.tag === 'BIRT');
  assert.equal(birth.date, '12 MAR 1850'); assert.equal(birth.place, 'Little Wending, Northshire, England');
  assert.equal(birth.sources[0].title, 'Parish register of Little Wending (a fictional parish)');
  assert.equal(birth.sources[0].page, 'Baptisms, folio 14');
  assert.equal(arthur.events.find(e => e.tag === 'DEAT').date, 'ABT 1921', 'dates are kept as written, never "corrected"');
  assert.equal(g.person('@I9@').notes[0].text, 'Iris kept the family bible. This note is long enough that the exporting program split it across lines,\nand it also has a second paragraph.');
  assert.match(g.person('@I2@').notes[0].text, /Lowe in one register and Law in another; both spellings/);
  assert.equal(g.person('@I8@').media[0].file, 'photos/hazel-wedding.jpg');
  assert.equal(g.person('@I6@').events.find(e => e.tag === 'OCCU').value, 'Lighthouse keeper');
  const { g: g7 } = load('modern-70.ged');
  assert.equal(g7.person('@I2@').notes[0].text, "Nell's adoption papers were filed twice.\nThe second filing corrected her birth year.");
});

test('consistency: a clean file has no issues; a one-sided link is reported, not repaired', () => {
  assert.deepEqual(load('classic-551.ged').g.consistency(), []);
  const { g } = load('messy-55.ged');
  const issues = g.consistency();
  assert.equal(issues.length, 1); assert.equal(issues[0].kind, 'one-sided-child');
  assert.deepEqual(g.parentsOf('@I1@'), ['@I2@'], 'the link one side asserts is still shown');
});

// ---------- editing ----------
test('editing a name changes only that name', () => {
  const bytes = fixture('classic-551.ged');
  const doc = parseGedcom(bytes), g = new Genealogy(doc);
  g.setName('@I9@', { given: 'Iris May' });
  const out = serializeBytes(doc);
  assert.deepEqual(changedLines(bytes, out), { removed: ['1 NAME Iris /Fennick/', '2 GIVN Iris'], added: ['1 NAME Iris May /Fennick/', '2 GIVN Iris May'] });
  assert.equal(new Genealogy(parseGedcom(out)).person('@I9@').name, 'Iris May Fennick');
});

test('adding relatives writes both sides of every link and survives a round trip', () => {
  const doc = parseGedcom(fixture('classic-551.ged')), g = new Genealogy(doc);
  const iris = '@I9@';
  const partner = g.addPerson({ given: 'Oren', surname: 'Pike', sex: 'M' });
  const fam = g.addFamily([{ personId: partner, role: 'HUSB' }, { personId: iris, role: 'WIFE' }]);
  const born = g.addPerson({ given: 'Pip', surname: 'Pike' });
  const adopted = g.addPerson({ given: 'Wren', surname: 'Pike' });
  g.addChild(fam, born); g.addChild(fam, adopted, 'adopted');
  g.setEvent(born, 'BIRT', { date: '2 FEB 1960' });
  const again = new Genealogy(parseGedcom(serializeBytes(doc)));
  assert.deepEqual(again.childrenOf(iris).sort(), [born, adopted].sort());
  assert.deepEqual(again.parentsOf(adopted).sort(), [iris, partner].sort());
  assert.equal(again.parentFamiliesOf(adopted)[0].pedigree, 'adopted');
  assert.equal(again.parentFamiliesOf(born)[0].pedigree, null, 'birth is the default and is not written');
  assert.equal(again.person(born).events[0].date, '2 FEB 1960');
  assert.equal(again.person(born).sex, null, 'an unknown sex is left unknown');
  assert.deepEqual(again.consistency(), []);
  assert.equal(new TextDecoder().decode(serializeBytes(doc)).trimEnd().split('\r\n').at(-1), '0 TRLR', 'new records go before the trailer');
  assert.ok(new TextDecoder().decode(serializeBytes(doc)).includes('\r\n0 @I13@ INDI\r\n'), 'new lines use the file\'s line endings');
});

test('GEDCOM 7 uses its own pedigree spelling', () => {
  const doc = parseGedcom(fixture('modern-70.ged')), g = new Genealogy(doc);
  const kid = g.addPerson({ given: 'Ovid', surname: 'Vance' });
  g.addChild('@F1@', kid, 'foster');
  assert.match(serializeText(doc), /1 FAMC @F1@\n2 PEDI FOSTER\n/);
});

test('a family holds one partner per role, and @VOID@ slots can be filled', () => {
  const doc = parseGedcom(fixture('modern-70.ged')), g = new Genealogy(doc);
  assert.throws(() => g.addPartner('@F1@', '@I2@', 'HUSB'), /already has a HUSB/);
  const p = g.addPerson({ given: 'Quinn', surname: 'Vance' });
  g.addPartner('@F1@', p, 'WIFE');
  assert.match(serializeText(doc), /1 WIFE @I3@/);
  assert.doesNotMatch(serializeText(doc), /@VOID@/);
});

test('removing a link removes both sides', () => {
  const doc = parseGedcom(fixture('classic-551.ged')), g = new Genealogy(doc);
  g.removeChild('@F5@', '@I11@');
  assert.deepEqual(g.parentsOf('@I11@'), []);
  assert.deepEqual(g.consistency(), []);
});

test('notes: multi-line text round-trips', () => {
  const doc = parseGedcom(fixture('classic-551.ged')), g = new Genealogy(doc);
  const text = 'Line one.\nLine two, after a break.\n\nAfter an empty line.';
  g.addNote('@I1@', text);
  assert.equal(new Genealogy(parseGedcom(serializeBytes(doc))).person('@I1@').notes.at(-1).text, text);
});

test('the original encoding is kept on export, and text that cannot fit is refused, not mangled', () => {
  const bytes = fixture('messy-55.ged');
  const doc = parseGedcom(bytes), g = new Genealogy(doc);
  g.setName('@I2@', { given: 'Sólveig' });
  const out = serializeBytes(doc);
  assert.ok(out.includes(0xf3), 'ó stored as the single byte it would be in Latin-1');
  assert.ok(out.includes(0xe9), 'the untouched Renée line keeps its original byte');
  g.setName('@I2@', { given: 'Sol ☀' });
  assert.throws(() => serializeBytes(doc), /cannot be saved in this file's original encoding/);
});

test('an export is stable: exporting it again changes nothing', () => {
  const doc = parseGedcom(fixture('classic-551.ged')), g = new Genealogy(doc);
  g.setName('@I3@', { surname: 'Fenwick' });
  g.addPerson({ given: 'Una', surname: 'Fenwick', sex: 'F' });
  const once = serializeBytes(doc);
  assert.deepEqual(serializeBytes(parseGedcom(once)), once);
});

// ---------- report ----------
test('the report lists what is understood, what is only preserved, and what is wrong', () => {
  const { doc, g } = load('classic-551.ged');
  const r = compatibilityReport(doc, g);
  assert.equal(r.version, '5.5.1'); assert.equal(r.people, 12); assert.equal(r.families, 6);
  assert.equal(r.customTags._UID, 1); assert.equal(r.customTags._HME_CUSTOM, 1);
  assert.ok('REPO' in r.preservedOnly && 'SUBM' in r.preservedOnly);
  assert.ok(r.notes.some(n => /_FREL\/_MREL/.test(n)));
  const m = load('messy-55.ged');
  const rm = compatibilityReport(m.doc, m.g);
  assert.equal(rm.invalidLines, 1); assert.equal(rm.consistency.length, 1); assert.ok(rm.notes.some(n => /ANSEL/.test(n)));
});
