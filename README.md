# Fambam

A local-first family tree for Crash and Luna: an interactive, editable tree drawn in the Stellar Sea's engraved-gold style. Your data stays on your device; there is no server and no account.

**Status:** step 1 of 5. The GEDCOM import/export and the genealogy model are built and tested; the interactive tree comes next.

## What works now
- **Import** GEDCOM 5.5, 5.5.1, 5.5.5 and 7.0 (the version is detected from the header). UTF-8 (with or without BOM), UTF-16, and older one-byte encodings such as ANSEL are read; nothing is dropped.
- **Lossless export.** An untouched file exports byte-identical. Edits change only the lines they touch, so fields this app doesn't understand (other programs' custom tags, repositories, submitters, anything unknown) survive.
- **The model:** people, names, sex, events with dates and places, families with multiple partnerships, adoption and other pedigrees, unknown parents, shared ancestors (listed once, with every path counted), sources and citations, notes, media links.
- **Edits:** add people, families, partners and children (with pedigree); change names and sex; add or edit events; add notes; remove links. Both sides of every link are written.
- **Honest reporting:** a report of what was understood, what is only preserved, encoding problems, invalid lines and one-sided links. Nothing is auto-repaired or invented.

## Check your real file privately
```sh
node tools/check-gedcom.js path/to/your-tree.ged
```
It prints counts, findings and whether the export is byte-identical. No names, dates or places, so the output is safe to share with an agent. Never commit the file itself.

## Develop
Node 22, no dependencies, no build step. `npm test` runs the suite against synthetic families in `test/fixtures/` (invented people with first cousins who married, two marriages, an adoption, an unknown father, custom tags, CRLF and BOM, a 7.0 file, and a deliberately messy ANSEL file).

See `CLAUDE.md` for the rules agents follow here.
