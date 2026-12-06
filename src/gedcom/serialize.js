// Write a GedcomDocument back to text or bytes. Unedited lines are emitted exactly as read.

export function formatLine(line, level) {
  const value = line.value === '' ? null : line.value;
  return [String(level), line.xref, line.tag, value].filter(x => x !== null && x !== undefined).join(' ');
}

export function serializeText(doc) {
  const out = [];
  const walk = (line, depth) => {
    let text;
    if (line.invalid) text = line.raw;
    else if (line.raw !== null && line.readDepth === depth) text = line.raw;
    else { line.level = depth; text = formatLine(line, depth); }
    out.push([text, line.eol]);
    for (const c of line.children) walk(c, depth + 1);
  };
  for (const r of doc.records) walk(r, 0);
  let s = '';
  for (let i = 0; i < out.length; i++) {
    const [text, eol] = out[i];
    const last = i === out.length - 1;
    // A line read without an ending keeps none only if it is still last; new lines use the file's dominant ending.
    s += text + (eol === null || (eol === '' && !last) ? doc.eol : eol);
  }
  return s;
}

// Encode to the bytes the file came in. Throws, naming the character, if new text can't be stored in that encoding.
export function serializeBytes(doc) {
  const text = serializeText(doc);
  if (doc.encoding === 'utf-8') {
    const body = new TextEncoder().encode(text);
    if (!doc.bom) return body;
    const out = new Uint8Array(body.length + 3); out.set([0xef, 0xbb, 0xbf]); out.set(body, 3); return out;
  }
  if (doc.encoding === 'utf-16le' || doc.encoding === 'utf-16be') {
    const le = doc.encoding === 'utf-16le';
    const out = new Uint8Array(2 + text.length * 2);
    out.set(le ? [0xff, 0xfe] : [0xfe, 0xff]);
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      out[2 + i * 2] = le ? c & 0xff : c >> 8; out[3 + i * 2] = le ? c >> 8 : c & 0xff;
    }
    return out;
  }
  if (doc.encoding === 'bytes') {
    const out = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      if (c > 0xff) throw new Error(`"${text[i]}" cannot be saved in this file's original encoding (not UTF-8). Export as UTF-8 instead.`);
      out[i] = c;
    }
    return out;
  }
  throw new Error(`Unknown encoding ${doc.encoding}`);
}
