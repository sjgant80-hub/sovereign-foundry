// ingest.mjs — the user's own files become notes the organs can read. Text, markdown, code, CSV and JSON are read as they are; a Word file (.docx) is read from its
// zip; a PDF is read from its text layer; a picture of text (a scan, a photo) is named as such and not guessed at, because reading it needs an OCR model and this
// workbench never downloads one. Every file gets a content address (SHA-256 of its bytes) that the receipts cite. Inflating is injected (`inflate(bytes, 'raw'|'zlib')`),
// so the same code runs in Node (zlib) and in a browser (DecompressionStream). Pure and total apart from the injected inflate: a file that cannot be read says why, never throws.
import { shaBytes } from './canon.mjs';

export const MIN_ITEM = 24, MAX_ITEM = 1200, PIECE = 1000, MAX_FILE = 64 * 1024 * 1024, MAX_ROWS = 20000, MAX_TOPICS = 24;
const utf8 = new TextDecoder('utf-8', { fatal: false });
const lat1 = (b) => { let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return s; };
const startsWith = (b, sig) => sig.every((x, i) => b[i] === x);
const ext = (name) => { const m = /\.([a-z0-9]+)$/i.exec(String(name || '')); return m ? m[1].toLowerCase() : ''; };
const CODE = new Set(['js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'py', 'rb', 'go', 'rs', 'java', 'c', 'h', 'cpp', 'hpp', 'cs', 'php', 'sh', 'ps1', 'sql', 'css', 'html', 'xml', 'yml', 'yaml', 'toml', 'ini', 'cfg', 'swift', 'kt', 'lua', 'r']);

/** detect(name, bytes) → 'pdf' | 'docx' | 'zip' | 'image' | 'csv' | 'json' | 'code' | 'text' | 'binary' */
export function detect(name, bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(0), e = ext(name);
  if (startsWith(b, [0x25, 0x50, 0x44, 0x46])) return 'pdf';
  if (startsWith(b, [0x50, 0x4b, 0x03, 0x04])) return e === 'docx' || e === 'docm' ? 'docx' : 'zip';
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47]) || startsWith(b, [0xff, 0xd8, 0xff]) || startsWith(b, [0x49, 0x49, 0x2a, 0x00]) || startsWith(b, [0x4d, 0x4d, 0x00, 0x2a]) || startsWith(b, [0x47, 0x49, 0x46, 0x38]) || (startsWith(b, [0x52, 0x49, 0x46, 0x46]) && lat1(b.subarray(8, 12)) === 'WEBP')) return 'image';
  const head = b.subarray(0, 4096);
  const bad = Array.from(head).filter((x) => x === 0 || x < 9 || (x > 13 && x < 32 && x !== 27)).length;
  if (head.length && bad / head.length >= 0.02) return 'binary';
  if (e === 'csv' || e === 'tsv') return 'csv';
  if (e === 'json' || e === 'jsonl' || e === 'ndjson') return 'json';
  if (CODE.has(e)) return 'code';
  return 'text';
}

// ---- Word: the zip's central directory, then word/document.xml -------------------------------------------------------------------------------------------------
const u16 = (b, o) => b[o] | (b[o + 1] << 8), u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
/** zipEntries(bytes) → [{ name, method, csize, usize, offset }] from the central directory, or null when the zip is not whole */
export function zipEntries(b) {
  if (!(b instanceof Uint8Array) || b.length < 22) return null;
  let e = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) if (b[i] === 0x50 && b[i + 1] === 0x4b && b[i + 2] === 5 && b[i + 3] === 6) { e = i; break; }
  if (e < 0) return null;
  const n = u16(b, e + 10); let p = u32(b, e + 16);
  const out = [];
  for (let k = 0; k < n; k++) {
    if (u32(b, p) !== 0x02014b50) return null;
    const nl = u16(b, p + 28), xl = u16(b, p + 30), cl = u16(b, p + 32);
    out.push({ name: utf8.decode(b.subarray(p + 46, p + 46 + nl)), method: u16(b, p + 10), csize: u32(b, p + 20), usize: u32(b, p + 24), offset: u32(b, p + 42) });
    p += 46 + nl + xl + cl;
  }
  return out;
}
/** zipRead(bytes, entry, inflate) → the entry's bytes (stored or deflated), or null */
export async function zipRead(b, ent, inflate) {
  if (!ent || u32(b, ent.offset) !== 0x04034b50) return null;
  const start = ent.offset + 30 + u16(b, ent.offset + 26) + u16(b, ent.offset + 28), raw = b.subarray(start, start + ent.csize);
  if (raw.length !== ent.csize) return null;
  if (ent.method === 0) return raw;
  if (ent.method === 8) { try { return await inflate(raw, 'raw'); } catch { return null; } }
  return null;
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const unxml = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, k) => { const x = k.toLowerCase(); if (x[0] !== '#') return ENT[x]; const c = x[1] === 'x' ? parseInt(x.slice(2), 16) : parseInt(x.slice(1), 10); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ''; });
/** wordText(xml) → the paragraphs of a document.xml, one per line (tabs and breaks kept as spaces and line ends) */
export function wordText(xml) {
  const paras = String(xml || '').split(/<\/w:p>/);
  const out = [];
  for (const p of paras) {
    let t = '';
    for (const m of p.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\s*\/>|<w:br\s*\/>/g)) t += m[1] !== undefined ? unxml(m[1]) : m[0].startsWith('<w:tab') ? ' ' : '\n';
    if (t.trim()) out.push(t.replace(/[ \t]+/g, ' ').trim());
  }
  return out.join('\n\n');
}
async function readDocx(b, inflate) {
  const ents = zipEntries(b);
  if (!ents) return { status: 'unreadable', text: '', note: 'this Word file is damaged: its zip directory cannot be read' };
  const doc = ents.find((x) => x.name === 'word/document.xml');
  if (!doc) return { status: 'unreadable', text: '', note: 'this zip has no word/document.xml, so it is not a Word document' };
  const raw = await zipRead(b, doc, inflate);
  if (!raw) return { status: 'unreadable', text: '', note: 'the document body could not be inflated' };
  const text = wordText(utf8.decode(raw));
  return text ? { status: 'read', text, note: '' } : { status: 'empty', text: '', note: 'this Word file holds no text' };
}

// ---- PDF: the text layer of every content stream ---------------------------------------------------------------------------------------------------------------
const unescapePdf = (s) => s.replace(/\\([nrtbf()\\]|[0-7]{1,3}|\r?\n)/g, (m, k) => (k === 'n' ? '\n' : k === 'r' ? '\r' : k === 't' ? '\t' : k === 'b' ? '\b' : k === 'f' ? '\f' : /^[0-7]/.test(k) ? String.fromCharCode(parseInt(k, 8) & 255) : /^\r?\n$/.test(k) ? '' : k));
/** pdfStreams(text) → the [dict, rawBytesStart, rawBytesEnd] of every stream in a PDF read as Latin-1 text */
export function pdfStreams(s) {
  const out = [];
  for (const m of s.matchAll(/stream\r?\n/g)) {
    const start = m.index + m[0].length, end = s.indexOf('endstream', start);
    if (end === -1) break;
    const dict = s.slice(Math.max(0, s.lastIndexOf('obj', m.index)), m.index);
    out.push([dict, start, end]);
  }
  return out;
}
/** contentText(stream) → the text a page content stream draws: strings in (…) and <…> shown by Tj, TJ, ' and ", a space for a kern of more than 200 units back, a line end at each move or text object end */
export function contentText(c) {
  const src = String(c), tok = /\(|<<|<[0-9A-Fa-f\s]*>|-?\d*\.\d+|-?\d+|[A-Za-z'"*]+/g;
  let out = '';
  for (let m = tok.exec(src); m !== null; m = tok.exec(src)) {
    const t = m[0];
    if (t === '(') {   // a string, with its nesting and escapes
      let depth = 1, raw = '', j = tok.lastIndex;
      for (; j < src.length && depth > 0; j++) {
        const ch = src[j];
        if (ch === '\\') { raw += ch + (src[j + 1] ?? ''); j++; continue; }
        depth += ch === '(' ? 1 : ch === ')' ? -1 : 0;
        if (depth > 0) raw += ch;
      }
      out += unescapePdf(raw); tok.lastIndex = j;
    } else if (t === '<<') { const e = src.indexOf('>>', tok.lastIndex); tok.lastIndex = e === -1 ? src.length : e + 2; }
    else if (t[0] === '<') { const h = t.slice(1).replace(/[>\s]/g, ''); for (let k = 0; k + 1 < h.length; k += 2) out += String.fromCharCode(parseInt(h.slice(k, k + 2), 16)); }
    else if (/^[-\d.]/.test(t)) { if (parseFloat(t) < -200 && out !== '' && !/\s$/.test(out)) out += ' '; }
    else if (['Td', 'TD', 'T*', 'Tm', 'ET', "'", '"'].includes(t) && !out.endsWith('\n') && out !== '') out += '\n';
  }
  return out.replace(/[ \t]+\n/g, '\n');
}
const printable = (s) => { if (!s) return 0; let ok = 0; for (const ch of s) if (/[\p{L}\p{N}\s.,;:!?'"()\-–—%/&@#£$€]/u.test(ch)) ok++; return ok / [...s].length; };
async function readPdf(b, inflate) {
  const s = lat1(b), texts = [];
  let images = 0, streams = 0;
  for (const [dict, a, e] of pdfStreams(s)) {
    streams++;
    if (/\/Subtype\s*\/Image/.test(dict)) { images++; continue; }
    if (/\/Type\s*\/(XRef|ObjStm|Metadata|Font|FontDescriptor|EmbeddedFile)\b|\/Length1|\/FunctionType|\/ShadingType/.test(dict)) continue;
    let raw = b.subarray(a, e);
    if (/\/FlateDecode/.test(dict)) { try { raw = await inflate(raw, 'zlib'); } catch { continue; } }
    else if (/\/Filter/.test(dict)) continue;
    const c = lat1(raw);
    if (!/\bBT\b/.test(c)) continue;
    const t = contentText(c);
    if (t.trim()) texts.push(t.trim());
  }
  const text = texts.join('\n\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n');
  if (!text.trim()) return images ? { status: 'scan', text: '', note: 'this PDF is made of page pictures with no text layer; reading it needs OCR, which this workbench does not carry' } : { status: 'empty', text: '', note: `this PDF holds no text (${streams} streams read)` };
  if (printable(text) < 0.8) return { status: 'unreadable', text: '', note: 'this PDF draws its text through an embedded font encoding the workbench cannot map back to letters' };
  return { status: 'read', text, note: '' };
}

// ---- tables and JSON -------------------------------------------------------------------------------------------------------------------------------------------
/** parseCsv(text, delimiter) → rows of cells (quotes, doubled quotes, and line ends inside quotes handled) */
export function parseCsv(text, d = ',') {
  const rows = []; let row = [], cell = '', q = false;
  const s = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"' && cell === '') q = true;
    else if (ch === d) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { row.push(cell); cell = ''; if (row.some((x) => x !== '')) rows.push(row); row = []; if (rows.length >= MAX_ROWS + 1) break; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); if (row.some((x) => x !== '')) rows.push(row); }
  return rows;
}
/** table(text, name) → { header, rows } for a CSV or TSV */
export function table(text, name) {
  const d = ext(name) === 'tsv' ? '\t' : ',';
  const rows = parseCsv(text, d);
  return rows.length ? { header: rows[0].map((h, i) => h.trim() || `column ${i + 1}`), rows: rows.slice(1) } : { header: [], rows: [] };
}
/** numericColumns(table) → [{ name, values }] for each column whose every non-empty cell is a number (and at least 8 of them) */
export function numericColumns(t) {
  const out = [];
  (t.header || []).forEach((h, c) => {
    const vals = []; let ok = true;
    for (const r of t.rows) { const x = (r[c] ?? '').trim(); if (x === '') continue; const v = Number(x.replace(/,/g, '')); if (!Number.isFinite(v)) { ok = false; break; } vals.push(v); }
    if (ok && vals.length >= 8) out.push({ name: h, values: vals });
  });
  return out;
}
const rowLine = (header, r) => header.map((h, i) => `${h}: ${String(r[i] ?? '').trim()}`).filter((x) => !/: $/.test(x)).join('; ');
function jsonLines(v, path, out, depth) {
  if (v !== null && typeof v === 'object' && depth < 6) { for (const k of Object.keys(v)) jsonLines(v[k], path ? `${path}.${k}` : k, out, depth + 1); return; }
  out.push(`${path}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
}
function readJson(text) {
  let v; const t = text.trim();
  try { v = JSON.parse(t); } catch {
    const lines = t.split('\n').filter((l) => l.trim()), vs = [];
    for (const l of lines) { try { vs.push(JSON.parse(l)); } catch { return null; } }
    if (!vs.length) return null; v = vs;
  }
  const out = [];
  if (Array.isArray(v)) v.slice(0, MAX_ROWS).forEach((x, i) => { const ls = []; jsonLines(x, '', ls, 0); out.push(`record ${i + 1}; ${ls.join('; ')}`); });
  else jsonLines(v, '', out, 0);
  return out.join('\n\n');
}

// ---- notes -----------------------------------------------------------------------------------------------------------------------------------------------------
const squash = (s) => s.replace(/\s+/g, ' ').trim();
/** pieces(paragraph) → the paragraph cut at sentence ends into pieces of at most PIECE characters (a sentence longer than that is cut at a space) */
export function pieces(p) {
  const t = squash(p);
  if (t.length <= MAX_ITEM) return [t];
  const out = []; let cur = '';
  for (const s of t.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) || [t]) {
    if ((cur + s).length > PIECE && cur) { out.push(cur.trim()); cur = ''; }
    let x = s;
    while (x.length > PIECE) { let k = x.lastIndexOf(' ', PIECE); if (k < 1) k = PIECE; out.push((cur + x.slice(0, k)).trim()); cur = ''; x = x.slice(k); }
    cur += x;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
/** notesOf(text) → the notes of a text: paragraphs (blank-line separated), a paragraph under MIN_ITEM joined to the one after it, long ones cut at sentence ends */
export function notesOf(text) {
  const paras = String(text || '').replace(/\r\n?/g, '\n').split(/\n\s*\n/).map(squash).filter(Boolean);
  const out = []; let carry = '';
  for (const p of paras) {
    const t = carry ? `${carry} ${p}` : p; carry = '';
    if (t.length < MIN_ITEM) { carry = t; continue; }
    out.push(...pieces(t));
  }
  if (carry && out.length) out[out.length - 1] = `${out[out.length - 1]} ${carry}`.slice(0, MAX_ITEM);
  return out.filter((x) => x.length >= MIN_ITEM);
}

/** readFile({ name, bytes }, { inflate }) → { name, kind, address, bytes, status: 'read' | 'scan' | 'empty' | 'unreadable', note, text, notes, table } */
export async function readFile(file, opts = {}) {
  const name = String((file && file.name) || 'file'), bytes = file && file.bytes instanceof Uint8Array ? file.bytes : new Uint8Array(0);
  const base = { name, kind: 'binary', address: 'sha256:' + shaBytes(bytes), bytes: bytes.length, status: 'unreadable', note: '', text: '', notes: [], table: null };
  if (bytes.length > MAX_FILE) return { ...base, note: `this file is over ${MAX_FILE / 1048576} MB` };
  if (!bytes.length) return { ...base, kind: 'text', status: 'empty', note: 'this file is empty' };
  const kind = detect(name, bytes), inflate = opts.inflate;
  let r;
  try {
    if (kind === 'docx') r = typeof inflate === 'function' ? await readDocx(bytes, inflate) : { status: 'unreadable', text: '', note: 'no inflater is available to open this Word file' };
    else if (kind === 'pdf') r = typeof inflate === 'function' ? await readPdf(bytes, inflate) : { status: 'unreadable', text: '', note: 'no inflater is available to open this PDF' };
    else if (kind === 'image') r = { status: 'scan', text: '', note: 'this is a picture; reading text from a picture needs OCR, which this workbench does not carry' };
    else if (kind === 'zip') r = { status: 'unreadable', text: '', note: 'this is a zip archive; unzip it and drop the files inside' };
    else if (kind === 'binary') r = { status: 'unreadable', text: '', note: 'this file is binary, not text' };
    else {
      const raw = utf8.decode(bytes);
      if (kind === 'csv') {
        const t = table(raw, name), lines = t.rows.map((r2) => rowLine(t.header, r2)).filter(Boolean);
        r = { status: lines.length ? 'read' : 'empty', text: lines.join('\n\n'), note: lines.length ? '' : 'this table has no rows', table: t };
      } else if (kind === 'json') { const t = readJson(raw); r = t === null ? { status: 'read', text: raw, note: '' } : { status: 'read', text: t, note: '' }; }
      else r = { status: raw.trim() ? 'read' : 'empty', text: raw, note: raw.trim() ? '' : 'this file holds no text' };
    }
  } catch (e) { r = { status: 'unreadable', text: '', note: `could not be read: ${String((e && e.message) || e).slice(0, 120)}` }; }
  const notes = r.status === 'read' ? notesOf(r.text) : [];
  const status = r.status === 'read' && !notes.length ? 'empty' : r.status;
  return { ...base, kind, status, note: status === 'empty' && r.status === 'read' ? 'no paragraph long enough to be a note' : r.note, text: r.text, notes, table: r.table || null };
}

/** corpusOf(files) → { topics, items, files, tables }: one topic for each readable file (a lone file is split into parts so there are at least two; past MAX_TOPICS the
 *  rest share one); items [{ id, topic, text, file }]; files the per-file account the receipts cite. */
export function corpusOf(read) {
  const files = (Array.isArray(read) ? read : []).filter((f) => f && typeof f === 'object');
  const ok = files.filter((f) => f.status === 'read' && f.notes.length);
  let groups = ok.map((f) => ({ name: f.name, file: f.name, notes: f.notes }));
  if (groups.length === 1 && groups[0].notes.length >= 2) {
    const g = groups[0], parts = Math.min(4, Math.max(2, Math.ceil(g.notes.length / 6))), size = Math.ceil(g.notes.length / parts);
    groups = Array.from({ length: parts }, (_, k) => ({ name: `${g.name} · part ${k + 1}`, file: g.file, notes: g.notes.slice(k * size, (k + 1) * size) })).filter((x) => x.notes.length);
  }
  if (groups.length > MAX_TOPICS) {
    const head = groups.slice(0, MAX_TOPICS - 1), rest = groups.slice(MAX_TOPICS - 1);
    groups = [...head, { name: `${rest.length} more files`, file: rest.map((g) => g.file).join(', '), notes: rest.flatMap((g) => g.notes) }];
  }
  const topics = groups.map((g) => g.name), items = [];
  groups.forEach((g, t) => g.notes.forEach((text) => items.push({ id: items.length, topic: t, text, file: g.file })));
  const tables = ok.filter((f) => f.table).map((f) => ({ name: f.name, ...f.table }));
  return { topics, items, files: files.map((f) => ({ name: f.name, kind: f.kind, address: f.address, bytes: f.bytes, status: f.status, note: f.note, notes: f.notes ? f.notes.length : 0 })), tables, ready: topics.length >= 2 };
}

export default { detect, zipEntries, zipRead, wordText, pdfStreams, contentText, parseCsv, table, numericColumns, pieces, notesOf, readFile, corpusOf };
