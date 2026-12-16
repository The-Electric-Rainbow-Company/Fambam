#!/usr/bin/env node
// Private local check of a real GEDCOM file. Warning output contains line numbers only.
// Other diagnostics can contain input-derived values; review them locally before sharing.
//
//   node tools/check-gedcom.js path/to/tree.ged
import { readFileSync } from 'node:fs';
import { parseGedcom } from '../src/gedcom/parse.js';
import { serializeBytes } from '../src/gedcom/serialize.js';
import { Genealogy } from '../src/model/genealogy.js';
import { compatibilityReport } from '../src/model/report.js';

const path = process.argv[2];
if (!path) { console.error('usage: node tools/check-gedcom.js path/to/tree.ged'); process.exit(2); }
const bytes = new Uint8Array(readFileSync(path));
const t0 = performance.now();
const doc = parseGedcom(bytes);
const g = new Genealogy(doc);
const r = compatibilityReport(doc, g);
const ms = Math.round(performance.now() - t0);

const out = serializeBytes(doc);
const same = out.length === bytes.length && out.every((b, i) => b === bytes[i]);
let firstDiff = -1;
if (!same) for (let i = 0; i < Math.max(out.length, bytes.length); i++) if (out[i] !== bytes[i]) { firstDiff = i; break; }

// Relationship shapes, counted without identifying anyone.
const people = g.people();
let multiPartner = 0, noParents = 0, adoptedEtc = 0, maxDepth = 0;
const pedigrees = {};
for (const p of people) {
  if (g.partnerFamiliesOf(p.id).length > 1) multiPartner++;
  const pf = g.parentFamiliesOf(p.id);
  if (!pf.length) noParents++;
  for (const f of pf) { const k = f.pedigree ?? 'birth (unstated)'; pedigrees[k] = (pedigrees[k] ?? 0) + 1; if (f.pedigree && f.pedigree !== 'birth') adoptedEtc++; }
}
const sample = people.slice(0, 200);
let collapse = 0;
for (const p of sample) { const a = g.ancestors(p.id, 30); maxDepth = Math.max(maxDepth, a.generations.length); if (a.repeated.length) collapse++; }

console.log(`GEDCOM ${r.version ?? '(unstated)'} · declared charset ${r.charset ?? '(none)'} · read as ${r.encoding} · line ending ${r.lineEnding}`);
console.log(`${r.lines} lines · ${r.people} people · ${r.families} families · ${r.sources} sources · parsed in ${ms} ms`);
console.log(`records: ${JSON.stringify(r.records)}`);
console.log(`round trip (untouched export): ${same ? 'BYTE-IDENTICAL' : `DIFFERENT, first difference at byte ${firstDiff}`}`);
console.log(`relationships: ${multiPartner} people with more than one partner family · ${noParents} with no recorded parents · ${adoptedEtc} non-birth parent links`);
console.log(`pedigree values: ${JSON.stringify(pedigrees)}`);
console.log(`ancestry depth (first ${sample.length} people): up to ${maxDepth} generations · ${collapse} have shared ancestors`);
console.log(`custom tags: ${JSON.stringify(r.customTags)}`);
console.log(`kept but not yet shown: ${JSON.stringify(r.preservedOnly)}`);
console.log(`invalid lines kept verbatim: ${r.invalidLines}`);
console.log(`consistency issues: ${r.consistency.length}${r.consistency.length ? ' (kinds: ' + JSON.stringify(r.consistency.reduce((a, i) => (a[i.kind] = (a[i.kind] ?? 0) + 1, a), {})) + ')' : ''}`);
// Never echo warning messages: they can contain raw GEDCOM text.
for (const w of r.warnings) console.log(`warning: line ${w.line}`);
for (const n of r.notes) console.log(`note: ${n}`);
