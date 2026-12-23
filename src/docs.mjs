// docs.mjs — the kernel's reader, and Word. A .docx is a zip: its directory is read by the estate's Word reader
// (sovereign-workbench), its body unsqueezed by the kernel's own inflate, its text taken by the same Word reader and paged
// by the kernel like any text file. The document keeps the name and the hash of the file as it was sent, so a quoted line
// verifies against that file. Everything else is the kernel's reader, untouched.
export * from '../vendor/kernels/defensible/src/read.mjs';
import { readDoc as plain } from '../vendor/kernels/defensible/src/read.mjs';
import { inflateRaw } from '../vendor/kernels/defensible/src/inflate.mjs';
import { sha256, hex } from '../vendor/kernels/defensible/vendor/light/sha256.mjs';
import { zipEntries, wordText } from '../vendor/workbench/src/ingest.mjs';

export const MAX_BODY = 64 * 1024 * 1024;
const STORED = 0, DEFLATED = 8;

export const isWord = (name, bytes) => typeof name === 'string' && /\.doc[xm]$/i.test(name) && bytes instanceof Uint8Array && bytes[0] === 0x50 && bytes[1] === 0x4b;

// the bytes of one entry, from its own local header: stored as they are, or deflated
function unpack(b, e) {
  const at = e.offset;
  if (b[at] !== 0x50 || b[at + 1] !== 0x4b) return null;
  const from = at + 30 + (b[at + 26] | (b[at + 27] << 8)) + (b[at + 28] | (b[at + 29] << 8));
  const raw = b.subarray(from, from + e.csize);
  if (e.method === STORED) return raw;
  if (e.method === DEFLATED) { const r = inflateRaw(raw, MAX_BODY); return r.ok ? r.bytes : null; }
  return null;
}

/** wordBody(bytes) → { ok, text } | { ok:false, why }: the words of a Word file, a paragraph to a block */
export function wordBody(bytes) {
  const entries = zipEntries(bytes);
  const body = entries && entries.find((e) => e.name === 'word/document.xml');
  if (!body) return { ok: false, why: entries ? 'this zip holds no word/document.xml, so it is not a Word document' : 'this Word file is damaged: its zip directory cannot be read' };
  const raw = unpack(bytes, body);
  if (!raw) return { ok: false, why: 'the body of this Word file could not be unpacked' };
  const text = wordText(new TextDecoder().decode(raw));
  return text ? { ok: true, text } : { ok: false, why: 'this Word file holds no text' };
}

/** readDoc(name, bytes) → a document, as the kernel's reader gives one; a Word file is read through wordBody */
export function readDoc(name, bytes) {
  if (!isWord(name, bytes)) return plain(name, bytes);
  const doc = { name, kind: 'docx', bytes: bytes.length, sha256: hex(sha256(bytes)), state: 'unread', pageCount: 0, pages: [] };
  const body = wordBody(bytes);
  if (!body.ok) return { ...doc, why: body.why };
  const read = plain('word-body.txt', new TextEncoder().encode(body.text));
  return { ...doc, state: read.state, pageCount: read.pageCount, pages: read.pages };
}
