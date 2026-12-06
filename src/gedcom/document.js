// GEDCOM document: a lossless tree of lines.
//
// Every line keeps its original text and line ending. A line that nobody edits is written back exactly as it was read,
// so an export of an untouched file is byte-identical to the import, and fields this app does not understand survive
// any edit made elsewhere in the file. Editing a line clears its `raw` text; only that line is regenerated.

export class Line {
  constructor({ level, xref = null, tag, value = null, raw = null, eol = '\n', invalid = false }) {
    this.level = level;      // level as read (or as it should be written, once edited)
    this.xref = xref;        // "@I1@" on level-0 records, else null
    this.tag = tag;          // e.g. "INDI", "NAME", "_CUSTOM"; null for an unparseable line
    this.value = value;      // the value after the tag, or null
    this.raw = raw;          // original text without its line ending; null once edited or for new lines
    this.eol = eol;          // original line ending ("\r\n", "\n", "\r" or "" for an unterminated last line)
    this.invalid = invalid;  // an unparseable line kept verbatim
    this.children = [];
    this.parent = null;
  }

  // ---- reading ----
  child(tag) { return this.children.find(c => c.tag === tag) ?? null; }
  all(tag) { return this.children.filter(c => c.tag === tag); }
  pointer() { const m = /^@[^@]+@$/.exec(this.value ?? ''); return m ? this.value : null; }

  // The full text of a value, joining CONT (new line) and CONC (no separator) continuation lines.
  text() {
    let s = this.value ?? '';
    for (const c of this.children) {
      if (c.tag === 'CONT') s += '\n' + (c.value ?? '');
      else if (c.tag === 'CONC') s += c.value ?? '';
    }
    return s;
  }

  // ---- editing (each edit marks only the lines it touches) ----
  setValue(value) {
    if (this.value === value) return this;
    this.value = value; this.raw = null; return this;
  }

  // Replace the value with multi-line text. Existing CONT/CONC lines are replaced by CONT lines; other children stay.
  setText(text) {
    const [first, ...rest] = String(text).split('\n');
    if (this.text() === text) return this;
    this.setValue(first === '' && rest.length === 0 ? null : first);
    const keep = this.children.filter(c => c.tag !== 'CONT' && c.tag !== 'CONC');
    const conts = rest.map(v => { const l = new Line({ level: this.level + 1, tag: 'CONT', value: v === '' ? null : v }); l.parent = this; return l; });
    this.children = [...conts, ...keep];
    return this;
  }

  add(tag, value = null, { before = null } = {}) {
    const l = new Line({ level: this.level + 1, tag, value, eol: null });
    l.parent = this;
    const i = before ? this.children.indexOf(before) : -1;
    if (i >= 0) this.children.splice(i, 0, l); else this.children.push(l);
    return l;
  }

  remove() {
    if (!this.parent) return;
    this.parent.children = this.parent.children.filter(c => c !== this);
    this.parent = null;
  }
}

export class GedcomDocument {
  constructor({ records = [], encoding = 'utf-8', bom = false, eol = '\n', version = null, warnings = [] } = {}) {
    this.records = records;    // level-0 lines in file order (HEAD first, TRLR last, if present)
    this.encoding = encoding;  // "utf-8", "utf-16le", "utf-16be" or "bytes" (see decode())
    this.bom = bom;
    this.eol = eol;            // the file's dominant line ending, used for new lines
    this.version = version;    // e.g. "5.5.1", "7.0", or null if the header doesn't say
    this.warnings = warnings;  // things the reader noticed; never silently dropped
  }

  head() { return this.records.find(r => r.tag === 'HEAD') ?? null; }
  record(xref) { return this.records.find(r => r.xref === xref) ?? null; }
  recordsOf(tag) { return this.records.filter(r => r.tag === tag); }
  isV7() { return /^7\./.test(this.version ?? ''); }

  // Insert a new level-0 record before the trailer.
  addRecord(tag, xref) {
    const r = new Line({ level: 0, xref, tag, eol: null });
    const t = this.records.findIndex(x => x.tag === 'TRLR');
    if (t >= 0) this.records.splice(t, 0, r); else this.records.push(r);
    return r;
  }

  removeRecord(record) { this.records = this.records.filter(r => r !== record); }

  // A new cross-reference ID with the given prefix that no record uses yet.
  newXref(prefix) {
    const used = new Set(this.records.map(r => r.xref));
    let n = 1;
    for (const r of this.records) {
      const m = new RegExp(`^@${prefix}(\\d+)@$`).exec(r.xref ?? '');
      if (m) n = Math.max(n, Number(m[1]) + 1);
    }
    while (used.has(`@${prefix}${n}@`)) n++;
    return `@${prefix}${n}@`;
  }
}
