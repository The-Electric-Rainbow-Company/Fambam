# Fambam

A local-first family tree for Crash and Luna: an interactive, editable tree drawn in the Stellar Sea's engraved-gold style. Your data stays on your device; there is no server and no account.

**Status:** step 3 of 5. Import/export, the model, the interactive tree with editing, and the engraved bark renderer are built.

**Open it:** https://the-electric-rainbow-company.github.io/Fambam/ (capital F: Pages addresses are case-sensitive). The root page forwards to `app/`. The site is only the app and an invented sample family; your own tree stays in your browser.

## Run it
From the repository root: `python3 -m http.server 8000`, then open `http://localhost:8000/app/`. (Modules need a web server; opening the file directly won't work.) Try the sample family, or import your own GEDCOM; it stays in your browser.

## The tree (step 2)
- An hourglass around one person: ancestors above, descendants and partners below. Two partners sit on either side, each partnership with its own junction.
- Drag to pan, pinch or Ctrl-scroll to zoom, tap to select, tap again (or "Centre tree here") to recentre. Search by name, accents ignored.
- The person panel shows events with their sources, parents, partners and children, notes and media links, and lets you edit names, sex and events, add parents, partners, children, family events, notes, and cite sources.
- **Evidence:** links backed by a cited source are solid gold; unsourced links are faint and dotted. Citing a source makes the relationship light up (Luna's idea).
- Your working copy autosaves in this browser. **Export** downloads a GEDCOM in the original encoding and line endings; that is your backup.
- **The tree lines:** every branch is a bundle of six clean, constant-width vector lines, drawn like Verdigris's ink strokes. At each crotch every line splits in two and continues into both limbs (and into each child, below the focus), and lines carry on behind each card, so each line runs unbroken from the trunk to every tip. That is what will let a line light up later to show a connection. The outer two lines are the gold crest; the four inside take the palette's colours. Sourced branches are drawn at full strength, unsourced ones faint. The ✦ button sets the metal (gold, copper, rainbow foil), glitter and animation, or switches to plain single lines.
- Not yet: linking an *existing* person as a parent/partner/child (new people only), deleting people, images.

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
