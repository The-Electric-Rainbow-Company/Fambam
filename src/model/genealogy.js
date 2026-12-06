// The genealogy model: people, families, events, relationships and sources.
//
// It is a view over the GedcomDocument, not a copy of it. Reads come from the preserved lines; edits change only the
// lines they must, so everything the app doesn't model is kept. Nothing here guesses: a missing date, parent or
// relationship stays missing, and inconsistencies in the file are reported, not repaired.

export const EVENT_TAGS = {
  BIRT: 'Birth', CHR: 'Christening', BAPM: 'Baptism', BARM: 'Bar mitzvah', BASM: 'Bat mitzvah', BLES: 'Blessing',
  ADOP: 'Adoption', CONF: 'Confirmation', FCOM: 'First communion', ORDN: 'Ordination', NATU: 'Naturalization',
  EMIG: 'Emigration', IMMI: 'Immigration', CENS: 'Census', PROB: 'Probate', WILL: 'Will', GRAD: 'Graduation',
  RETI: 'Retirement', DEAT: 'Death', BURI: 'Burial', CREM: 'Cremation', EVEN: 'Event',
  RESI: 'Residence', OCCU: 'Occupation', EDUC: 'Education', RELI: 'Religion', NATI: 'Nationality', TITL: 'Title',
  MARR: 'Marriage', MARB: 'Marriage banns', MARC: 'Marriage contract', MARL: 'Marriage licence', MARS: 'Marriage settlement',
  ENGA: 'Engagement', DIV: 'Divorce', DIVF: 'Divorce filed', ANUL: 'Annulment',
};
const PEDIGREES = ['birth', 'adopted', 'foster', 'sealing', 'other', 'unknown'];

// "John Paul /Smith/ Jr." -> { given: "John Paul", surname: "Smith", suffix: "Jr." }
export function splitName(value) {
  const v = value ?? '';
  const m = /^(.*?)\/(.*?)\/(.*)$/.exec(v);
  if (!m) return { given: v.trim(), surname: '', suffix: '' };
  return { given: m[1].trim(), surname: m[2].trim(), suffix: m[3].trim() };
}

export class Genealogy {
  constructor(doc) {
    this.doc = doc;
  }

  // ---------- reading ----------
  people() { return this.doc.recordsOf('INDI').map(r => this.person(r.xref)); }
  families() { return this.doc.recordsOf('FAM').map(r => this.family(r.xref)); }

  person(id) {
    const r = this.doc.record(id);
    if (!r || r.tag !== 'INDI') return null;
    const names = r.all('NAME').map(n => {
      const s = splitName(n.value);
      return { full: n.value ?? '', given: n.child('GIVN')?.value ?? s.given, surname: n.child('SURN')?.value ?? s.surname, suffix: n.child('NSFX')?.value ?? s.suffix, type: n.child('TYPE')?.value ?? null, line: n };
    });
    const primary = names[0] ?? null;
    return {
      id, record: r, names,
      name: primary ? [primary.given, primary.surname, primary.suffix].filter(Boolean).join(' ') : '',
      given: primary?.given ?? '', surname: primary?.surname ?? '',
      sex: r.child('SEX')?.value ?? null,
      events: this.#events(r),
      parentFamilies: r.all('FAMC').map(f => ({ familyId: f.pointer(), pedigree: normPedigree(f.child('PEDI')?.value), line: f })).filter(x => x.familyId),
      partnerFamilies: r.all('FAMS').map(f => f.pointer()).filter(Boolean),
      notes: this.#notes(r), sources: this.#citations(r), media: this.#media(r),
    };
  }

  family(id) {
    const r = this.doc.record(id);
    if (!r || r.tag !== 'FAM') return null;
    return {
      id, record: r,
      partners: [...r.all('HUSB').map(l => ({ role: 'HUSB', personId: l.pointer() })), ...r.all('WIFE').map(l => ({ role: 'WIFE', personId: l.pointer() }))].filter(p => p.personId && p.personId !== '@VOID@'),
      children: r.all('CHIL').map(c => ({ personId: c.pointer(), fatherRel: c.child('_FREL')?.value ?? null, motherRel: c.child('_MREL')?.value ?? null })).filter(c => c.personId && c.personId !== '@VOID@'),
      events: this.#events(r), notes: this.#notes(r), sources: this.#citations(r), media: this.#media(r),
    };
  }

  source(id) {
    const r = this.doc.record(id);
    if (!r || r.tag !== 'SOUR') return null;
    return { id, title: r.child('TITL')?.text() ?? '', author: r.child('AUTH')?.text() ?? '', publication: r.child('PUBL')?.text() ?? '', text: r.child('TEXT')?.text() ?? '', notes: this.#notes(r), record: r };
  }

  #events(r) {
    return r.children.filter(c => c.tag in EVENT_TAGS).map(e => ({
      tag: e.tag, label: e.tag === 'EVEN' && e.child('TYPE') ? e.child('TYPE').value : EVENT_TAGS[e.tag],
      value: e.value, date: e.child('DATE')?.value ?? null, place: e.child('PLAC')?.value ?? null,
      sources: this.#citations(e), notes: this.#notes(e), line: e,
    }));
  }

  #notes(r) {
    return [...r.all('NOTE'), ...r.all('SNOTE')].map(n => {
      const target = n.pointer() ? this.doc.record(n.pointer()) : null;
      return { id: target ? n.pointer() : null, text: target ? target.text() : n.text(), line: n };
    });
  }

  #citations(r) {
    return r.all('SOUR').map(s => {
      const id = s.pointer();
      return { sourceId: id, title: id ? (this.doc.record(id)?.child('TITL')?.text() ?? '') : s.text(), page: s.child('PAGE')?.value ?? null, quality: s.child('QUAY')?.value ?? null, line: s };
    });
  }

  #media(r) {
    return r.all('OBJE').map(o => {
      const target = o.pointer() ? this.doc.record(o.pointer()) : o;
      const file = target?.child('FILE');
      return { id: o.pointer(), file: file?.value ?? null, title: file?.child('TITL')?.value ?? target?.child('TITL')?.value ?? null, format: file?.child('FORM')?.value ?? null, line: o };
    });
  }

  // ---------- relationships ----------
  // Parent links are asserted from both sides in GEDCOM (INDI.FAMC and FAM.CHIL). We show a link if either side
  // asserts it, and consistency() lists one-sided links instead of fixing them.
  parentFamiliesOf(personId) {
    const p = this.person(personId); if (!p) return [];
    const ids = new Map(p.parentFamilies.map(f => [f.familyId, f.pedigree]));
    for (const f of this.doc.recordsOf('FAM')) if (f.all('CHIL').some(c => c.pointer() === personId) && !ids.has(f.xref)) ids.set(f.xref, null);
    return [...ids].map(([familyId, pedigree]) => {
      const fam = this.family(familyId);
      const chil = fam?.children.find(c => c.personId === personId);
      return { familyId, pedigree, fatherRel: chil?.fatherRel ?? null, motherRel: chil?.motherRel ?? null, parents: fam ? fam.partners : [] };
    });
  }

  partnerFamiliesOf(personId) {
    const p = this.person(personId); if (!p) return [];
    const ids = new Set(p.partnerFamilies);
    for (const f of this.doc.recordsOf('FAM')) if ([...f.all('HUSB'), ...f.all('WIFE')].some(l => l.pointer() === personId)) ids.add(f.xref);
    return [...ids].map(id => this.family(id)).filter(Boolean).map(f => ({
      familyId: f.id, partner: f.partners.find(x => x.personId !== personId)?.personId ?? null, children: f.children.map(c => c.personId), family: f,
    }));
  }

  parentsOf(personId) { return [...new Set(this.parentFamiliesOf(personId).flatMap(f => f.parents.map(p => p.personId)))]; }
  childrenOf(personId) { return [...new Set(this.partnerFamiliesOf(personId).flatMap(f => f.children))]; }

  // Generations of ancestors. A person reached by more than one path (shared ancestors, "pedigree collapse") is
  // listed once, at the nearest generation, with every path counted.
  ancestors(personId, maxGenerations = 10) { return this.#walk(personId, id => this.parentsOf(id), maxGenerations); }
  descendants(personId, maxGenerations = 10) { return this.#walk(personId, id => this.childrenOf(id), maxGenerations); }

  #walk(start, next, max) {
    const seen = new Map([[start, { generation: 0, paths: 1 }]]);
    let frontier = [start];
    const generations = [];
    for (let g = 1; g <= max && frontier.length; g++) {
      const level = [];
      const nextFrontier = [];
      for (const id of frontier) for (const n of next(id)) {
        if (seen.has(n)) { seen.get(n).paths++; continue; }
        seen.set(n, { generation: g, paths: 1 }); level.push(n); nextFrontier.push(n);
      }
      if (level.length) generations.push(level);
      frontier = nextFrontier;
    }
    const repeated = [...seen].filter(([id, v]) => id !== start && v.paths > 1).map(([id, v]) => ({ id, paths: v.paths, generation: v.generation }));
    return { generations, repeated };
  }

  // One-sided or dangling links, reported for the user to resolve. Never auto-repaired.
  consistency() {
    const issues = [];
    const exists = id => !!this.doc.record(id);
    for (const r of this.doc.recordsOf('INDI')) {
      for (const f of r.all('FAMC')) { const id = f.pointer(); if (!id) continue; if (!exists(id)) issues.push({ kind: 'dangling', person: r.xref, family: id, message: `${r.xref} names parent family ${id}, which does not exist.` }); else if (!this.doc.record(id).all('CHIL').some(c => c.pointer() === r.xref)) issues.push({ kind: 'one-sided-child', person: r.xref, family: id, message: `${r.xref} lists ${id} as a parent family, but ${id} does not list ${r.xref} as a child.` }); }
      for (const f of r.all('FAMS')) { const id = f.pointer(); if (!id) continue; if (!exists(id)) issues.push({ kind: 'dangling', person: r.xref, family: id, message: `${r.xref} names partner family ${id}, which does not exist.` }); else if (![...this.doc.record(id).all('HUSB'), ...this.doc.record(id).all('WIFE')].some(l => l.pointer() === r.xref)) issues.push({ kind: 'one-sided-partner', person: r.xref, family: id, message: `${r.xref} lists ${id} as a partner family, but ${id} does not name ${r.xref} as a partner.` }); }
    }
    for (const f of this.doc.recordsOf('FAM')) {
      for (const l of [...f.all('HUSB'), ...f.all('WIFE'), ...f.all('CHIL')]) {
        const id = l.pointer(); if (!id || id === '@VOID@') continue;
        if (!exists(id)) { issues.push({ kind: 'dangling', person: id, family: f.xref, message: `${f.xref} names ${id}, who does not exist.` }); continue; }
        const back = l.tag === 'CHIL' ? 'FAMC' : 'FAMS';
        if (!this.doc.record(id).all(back).some(x => x.pointer() === f.xref)) issues.push({ kind: l.tag === 'CHIL' ? 'one-sided-child' : 'one-sided-partner', person: id, family: f.xref, message: `${f.xref} names ${id} as ${l.tag === 'CHIL' ? 'a child' : 'a partner'}, but ${id} does not list ${f.xref}.` });
      }
    }
    // Duplicates from both directions describe the same problem once.
    const seen = new Set();
    return issues.filter(i => { const k = `${i.kind}|${i.person}|${i.family}`; if (seen.has(k)) return false; seen.add(k); return true; });
  }

  // ---------- for display ----------
  // Life years as written, for a label: "1850–c. 1921", "b. 1850", "" when nothing is known. Only a four-digit year
  // actually present in the date is shown; qualifiers (ABT, EST, CAL, BET, BEF, AFT) become "c.", "<" or ">".
  lifeYears(personId) {
    const p = this.person(personId); if (!p) return '';
    const pick = tags => p.events.find(e => tags.includes(e.tag) && e.date)?.date ?? null;
    const y = d => {
      if (!d) return null;
      const m = /\b(\d{4})\b/.exec(d); if (!m) return null;
      const q = /^\s*(ABT|EST|CAL|BET)\b/i.test(d) ? 'c. ' : /^\s*BEF\b/i.test(d) ? '< ' : /^\s*AFT\b/i.test(d) ? '> ' : '';
      return q + m[1];
    };
    const b = y(pick(['BIRT', 'CHR', 'BAPM'])), d = y(pick(['DEAT', 'BURI', 'CREM']));
    if (b && d) return `${b}–${d}`;
    if (b) return `b. ${b}`;
    if (d) return `d. ${d}`;
    return '';
  }

  // Is there a source behind this link? A parent–child link counts as sourced if the family, the child's FAMC line,
  // or the child's birth, christening, baptism or adoption cites a source. A partnership counts as sourced if the
  // family or one of its events (marriage, divorce…) cites a source. This only reports what the file cites.
  childLinkSourced(familyId, childId) {
    const f = this.doc.record(familyId), c = this.doc.record(childId);
    if (!f || !c) return false;
    if (f.all('SOUR').length) return true;
    if (c.all('FAMC').some(l => l.pointer() === familyId && l.all('SOUR').length)) return true;
    if (f.all('CHIL').some(l => l.pointer() === childId && l.all('SOUR').length)) return true;
    return c.children.some(e => ['BIRT', 'CHR', 'BAPM', 'ADOP'].includes(e.tag) && e.all('SOUR').length);
  }

  partnershipSourced(familyId) {
    const f = this.doc.record(familyId);
    if (!f) return false;
    return f.all('SOUR').length > 0 || f.children.some(e => e.tag in EVENT_TAGS && e.all('SOUR').length);
  }

  // Attach a citation of an existing source to a record or a line (e.g. a family, or a person's FAMC line).
  cite(target, sourceId, { page = null } = {}) {
    const line = typeof target === 'string' ? this.doc.record(target) : target;
    if (!line) throw new Error('Nothing to cite on');
    if (!this.doc.record(sourceId)) throw new Error(`No source ${sourceId}`);
    const s = line.add('SOUR', sourceId);
    if (page) s.add('PAGE', page);
    return s;
  }

  addSource({ title, author = null }) {
    const id = this.doc.newXref('S');
    const r = this.doc.addRecord('SOUR', id);
    r.add('TITL').setText(title);
    if (author) r.add('AUTH').setText(author);
    return id;
  }

  sources() { return this.doc.recordsOf('SOUR').map(r => this.source(r.xref)); }

  // ---------- editing ----------
  #indi(id) { const r = this.doc.record(id); if (!r || r.tag !== 'INDI') throw new Error(`No person ${id}`); return r; }
  #fam(id) { const r = this.doc.record(id); if (!r || r.tag !== 'FAM') throw new Error(`No family ${id}`); return r; }

  addPerson({ given = '', surname = '', sex = null } = {}) {
    const id = this.doc.newXref('I');
    const r = this.doc.addRecord('INDI', id);
    const name = r.add('NAME', formatName(given, surname));
    if (given) name.add('GIVN', given);
    if (surname) name.add('SURN', surname);
    if (sex) r.add('SEX', sex);
    return id;
  }

  // Change the primary name. GIVN/SURN are updated only if the file already has them, so nothing new is invented.
  setName(id, { given, surname }) {
    const r = this.#indi(id);
    let name = r.child('NAME');
    if (!name) name = r.add('NAME', null, { before: r.children[0] ?? null });
    const cur = splitName(name.value);
    const g = given ?? cur.given, s = surname ?? cur.surname;
    name.setValue(formatName(g, s, cur.suffix));
    name.child('GIVN')?.setValue(g || null);
    name.child('SURN')?.setValue(s || null);
  }

  setSex(id, sex) {
    const r = this.#indi(id);
    const l = r.child('SEX');
    if (!sex) { l?.remove(); return; }
    if (l) l.setValue(sex); else r.add('SEX', sex);
  }

  // Add or edit an event. `line` (from person().events) edits that exact event; otherwise a new one is added.
  setEvent(id, tag, { date, place, line = null } = {}) {
    const r = this.doc.record(id);
    if (!r) throw new Error(`No record ${id}`);
    if (!(tag in EVENT_TAGS)) throw new Error(`${tag} is not a supported event`);
    const e = line ?? r.add(tag);
    for (const [k, v] of [['DATE', date], ['PLAC', place]]) {
      if (v === undefined) continue;
      const l = e.child(k);
      if (v === null || v === '') l?.remove();
      else if (l) l.setValue(v); else e.add(k, v);
    }
    return e;
  }

  addNote(id, text) {
    const r = this.doc.record(id);
    if (!r) throw new Error(`No record ${id}`);
    return r.add('NOTE').setText(text);
  }

  addFamily(partners = []) {
    const id = this.doc.newXref('F');
    this.doc.addRecord('FAM', id);
    for (const p of partners) this.addPartner(id, p.personId, p.role);
    return id;
  }

  // Role is 'HUSB' or 'WIFE', as GEDCOM requires; a family holds at most one of each.
  addPartner(familyId, personId, role) {
    const f = this.#fam(familyId), p = this.#indi(personId);
    if (role !== 'HUSB' && role !== 'WIFE') throw new Error('Partner role must be HUSB or WIFE');
    const existing = f.child(role);
    if (existing && existing.pointer() !== '@VOID@') throw new Error(`${familyId} already has a ${role}`);
    if (existing) existing.setValue(personId);
    else { const firstChild = f.children.find(c => c.tag === 'CHIL') ?? null; f.add(role, personId, { before: role === 'HUSB' ? (f.child('WIFE') ?? firstChild) : firstChild }); }
    if (!p.all('FAMS').some(l => l.pointer() === familyId)) p.add('FAMS', familyId);
  }

  addChild(familyId, childId, pedigree = 'birth') {
    const f = this.#fam(familyId), c = this.#indi(childId);
    if (!PEDIGREES.includes(pedigree)) throw new Error(`Unknown pedigree ${pedigree}`);
    if (!f.all('CHIL').some(l => l.pointer() === childId)) f.add('CHIL', childId);
    let famc = c.all('FAMC').find(l => l.pointer() === familyId);
    if (!famc) famc = c.add('FAMC', familyId);
    const pedi = famc.child('PEDI');
    if (pedigree === 'birth' && !pedi) return;
    const value = this.doc.isV7() ? pedigree.toUpperCase() : pedigree;
    if (pedi) pedi.setValue(value); else famc.add('PEDI', value);
  }

  removeChild(familyId, childId) {
    const f = this.#fam(familyId), c = this.#indi(childId);
    for (const l of f.all('CHIL')) if (l.pointer() === childId) l.remove();
    for (const l of c.all('FAMC')) if (l.pointer() === familyId) l.remove();
  }

  removePartner(familyId, personId) {
    const f = this.#fam(familyId), p = this.#indi(personId);
    for (const l of [...f.all('HUSB'), ...f.all('WIFE')]) if (l.pointer() === personId) l.remove();
    for (const l of p.all('FAMS')) if (l.pointer() === familyId) l.remove();
  }
}

function formatName(given, surname, suffix = '') {
  return [given, `/${surname ?? ''}/`, suffix].filter(x => x !== '' && x !== null && x !== undefined).join(' ');
}

function normPedigree(v) {
  if (!v) return null;
  return v.toLowerCase();   // unknown values are kept as written, lower-cased for comparison
}
