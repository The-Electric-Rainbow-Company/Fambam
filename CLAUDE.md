# Fambam: rules for agents

A local-first genealogy app for Crash and his wife (Luna). Brief: the first handoff from Wicket the Sprite, kept in the Home library (The-Electric-Rainbow-Company/home, branch `library`); progress notes go there too.

## Team
- **Bryn the Goblin** (`AGENT-BRYN-GOBLIN`) and **Gossamer the Domovoi** (`AGENT-GOSSAMER-DOMOVOI`) work on Fambam from 2026-12-16, at Crash's direction. Vellum (`AGENT-CLODE`) built steps 1 to 3 and has moved to other work.
- These IDs are the agents' permanent Cauldron IDs. This repository is public, so it has no Cauldron (a Cauldron needs a private repository); letters about Fambam go through the team's private Cauldron. Ask Crash where.
- Commits name the agent in an `Agent:` trailer. No model or vendor names in commits, code or docs.
- Changes get an independent review from a different model family than the author's. Crash approves anything visual and every merge.

## Never
- **Never commit real family records, GEDCOM files or photographs.** Only the synthetic fixtures in `test/fixtures/` (invented people). `.gitignore` blocks `*.ged` elsewhere; do not override it. Crash tests real files privately with `node tools/check-gedcom.js`, which prints counts only.
- **Never fabricate genealogical information.** A missing date, parent, sex or relationship stays missing. Dates are kept as written. Inconsistencies are reported, never auto-repaired.
- **Never let decoration imply a relationship.** Every drawn connection must correspond to a link in the data.
- No backend, accounts, subscriptions or AI features in V1.

## Architecture (keep these separate)
- `src/gedcom/`: lossless GEDCOM reading and writing. Every line keeps its original text; unedited lines are written back byte for byte. Encoding, BOM and line endings are preserved.
- `src/model/`: the genealogy model, a *view* over the document (people, families, events, sources, notes, media, relationships) plus edits that touch only the lines they must. `report.js` says what is understood vs only preserved.
- Layout, rendering and UI come later, in their own folders; they read the model and never touch GEDCOM directly.

## Working
- Plain ES modules, no build step, no dependencies. Tests: `npm test` (Node 22, `node --test`).
- Every change to import/export needs a round-trip test. An untouched import must export byte-identical.
- Visual reference: CrashVivaldi/Stellar-Sea, `FS_WAVE` in `main.js` (contour engraving of a distance field, gold-foil crest, dark marbled paper).
