// Read GEDCOM bytes or text into a lossless GedcomDocument.
import { Line, GedcomDocument } from './document.js';

const LINE = /^\s*(\d+) +(?:(@[^@\s][^@]*@) +)?([A-Za-z0-9_]+)(?: (.*))?$/;

// Bytes in, text out, remembering how to write the bytes back.
// A file that is not valid UTF-8 or UTF-16 (typically ANSEL or a Windows code page) is read one byte per character,
// so its bytes survive export exactly; non-ASCII characters in it may display wrongly, and the reader says so.
export function decode(input) {
  if (typeof input === 'string') return { text: input, encoding: 'utf-8', bom: input.charCodeAt(0) === 0xfeff, warnings: [] };
  const b = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return { text: new TextDecoder('utf-8').decode(b.subarray(3)), encoding: 'utf-8', bom: true, warnings: [] };
  if (b[0] === 0xff && b[1] === 0xfe) return { text: new TextDecoder('utf-16le').decode(b.subarray(2)), encoding: 'utf-16le', bom: true, warnings: [] };
  if (b[0] === 0xfe && b[1] === 0xff) return { text: new TextDecoder('utf-16be').decode(b.subarray(2)), encoding: 'utf-16be', bom: true, warnings: [] };
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(b), encoding: 'utf-8', bom: false, warnings: [] };
  } catch {
    let text = ''; for (const x of b) text += String.fromCharCode(x);
    return { text, encoding: 'bytes', bom: false, warnings: [{ line: 0, message: 'The file is not UTF-8 (probably ANSEL or a Windows code page). It is kept byte for byte, so export is exact, but accented and other non-ASCII characters may display incorrectly, and new text can only use characters that fit one byte.' }] };
  }
}

export function parseGedcom(input) {
  const { text, encoding, bom, warnings } = decode(input);
  const body = typeof input === 'string' && bom ? text.slice(1) : text;
  const records = [];
  const stack = [];
  const eolCount = { '\r\n': 0, '\n': 0, '\r': 0 };
  let n = 0;
  const re = /([^\r\n]*)(\r\n|\r|\n|$)/g;
  let m;
  while ((m = re.exec(body)) !== null) {
    if (m[0] === '') break;                      // end of input
    n++;
    const [, content, eol] = m;
    if (eol) eolCount[eol]++;
    const p = LINE.exec(content);
    let line;
    if (!p) {
      const top = stack[stack.length - 1];
      line = new Line({ level: top ? top.level + 1 : 0, tag: null, raw: content, eol, invalid: true });
      if (content.trim() !== '' || !isTail(body, re.lastIndex)) warnings.push({ line: n, message: `Line ${n} is not valid GEDCOM and is kept unchanged: ${JSON.stringify(content.slice(0, 80))}` });
      if (top) { line.parent = top; top.children.push(line); } else records.push(line);
      continue;
    }
    const level = Number(p[1]);
    line = new Line({ level, xref: p[2] ?? null, tag: p[3], value: p[4] ?? null, raw: content, eol });
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
    if (level === 0) { records.push(line); stack.length = 0; stack.push(line); continue; }
    const parent = stack[stack.length - 1];
    if (!parent) { warnings.push({ line: n, message: `Line ${n} has level ${level} but no record above it; kept as its own entry.` }); records.push(line); stack.push(line); continue; }
    if (level > parent.level + 1) warnings.push({ line: n, message: `Line ${n} jumps from level ${parent.level} to ${level}; kept under the line above it.` });
    line.parent = parent; parent.children.push(line); stack.push(line);
  }
  setDepths(records, 0);
  const eol = Object.entries(eolCount).sort((a, b) => b[1] - a[1])[0][1] > 0 ? Object.entries(eolCount).sort((a, b) => b[1] - a[1])[0][0] : '\n';
  const doc = new GedcomDocument({ records, encoding, bom, eol, warnings });
  const head = doc.head();
  doc.version = head?.child('GEDC')?.child('VERS')?.value ?? null;
  doc.charset = head?.child('CHAR')?.value ?? null;
  if (!head) warnings.push({ line: 1, message: 'No HEAD record: the GEDCOM version is unknown.' });
  else if (!doc.version) warnings.push({ line: 1, message: 'The header does not state a GEDCOM version (HEAD.GEDC.VERS).' });
  if (doc.version && !/^(5\.5(\.1|\.5)?|7\.0(\.\d+)?)$/.test(doc.version)) warnings.push({ line: 1, message: `GEDCOM version ${doc.version} is not one this app has been tested with (5.5, 5.5.1, 5.5.5, 7.0).` });
  return doc;
}

// The depth each line was read at. An unedited line is written verbatim as long as it still sits at that depth, which
// also keeps lines whose level jumped in the original file exactly as they were.
function setDepths(lines, d) { for (const l of lines) { l.readDepth = d; setDepths(l.children, d + 1); } }

function isTail(s, from) { return s.slice(from).trim() === ''; }
