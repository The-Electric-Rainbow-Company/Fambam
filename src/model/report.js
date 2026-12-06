// What this app understands in a file, and what it only preserves. Shown to the user after import, so nothing is
// silently dropped or silently ignored.
import { EVENT_TAGS } from './genealogy.js';

// Tags the app reads, shows or edits. Everything else is preserved exactly but not shown.
const UNDERSTOOD = new Set([
  'HEAD', 'TRLR', 'GEDC', 'VERS', 'CHAR', 'SOUR', 'INDI', 'FAM', 'NAME', 'GIVN', 'SURN', 'NSFX', 'TYPE', 'SEX',
  'FAMC', 'FAMS', 'PEDI', 'HUSB', 'WIFE', 'CHIL', 'DATE', 'PLAC', 'NOTE', 'SNOTE', 'CONT', 'CONC', 'PAGE', 'QUAY',
  'TITL', 'AUTH', 'PUBL', 'TEXT', 'OBJE', 'FILE', 'FORM', '_FREL', '_MREL', ...Object.keys(EVENT_TAGS),
]);

export function compatibilityReport(doc, model) {
  const tags = new Map(), custom = new Map(), records = new Map();
  let lines = 0, invalid = 0;
  const walk = l => {
    lines++;
    if (l.invalid) invalid++;
    else {
      tags.set(l.tag, (tags.get(l.tag) ?? 0) + 1);
      if (l.tag.startsWith('_')) custom.set(l.tag, (custom.get(l.tag) ?? 0) + 1);
    }
    l.children.forEach(walk);
  };
  doc.records.forEach(r => { if (!r.invalid) records.set(r.tag, (records.get(r.tag) ?? 0) + 1); walk(r); });
  const preservedOnly = [...tags].filter(([t]) => !UNDERSTOOD.has(t)).sort((a, b) => b[1] - a[1]);
  const notes = [];
  if (doc.encoding === 'bytes') notes.push(`Encoding: the file declares ${doc.charset ?? 'no character set'} and is not UTF-8. It is kept byte for byte; non-ASCII characters may display incorrectly.`);
  if (custom.size) notes.push(`${custom.size} custom tag type(s) from the exporting program are kept but not shown: ${[...custom.keys()].slice(0, 12).join(', ')}${custom.size > 12 ? ', …' : ''}.`);
  if (preservedOnly.length) notes.push(`${preservedOnly.length} tag type(s) are kept exactly but not yet shown or editable in this app.`);
  if ((tags.get('_FREL') ?? 0) + (tags.get('_MREL') ?? 0)) notes.push('Per-parent relationship types (_FREL/_MREL, written by Family Tree Maker and Ancestry) are shown as read; edits use the standard PEDI field.');
  const consistency = model ? model.consistency() : [];
  return {
    version: doc.version, charset: doc.charset ?? null, encoding: doc.encoding, lineEnding: JSON.stringify(doc.eol),
    lines, invalidLines: invalid, records: Object.fromEntries(records),
    people: records.get('INDI') ?? 0, families: records.get('FAM') ?? 0, sources: records.get('SOUR') ?? 0,
    customTags: Object.fromEntries(custom), preservedOnly: Object.fromEntries(preservedOnly),
    warnings: doc.warnings, consistency, notes,
  };
}
