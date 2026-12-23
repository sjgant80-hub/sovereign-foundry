// the Word door: a .docx read as the file it is, through stored and deflated parts, and why a broken one is not
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readDoc, wordBody, isWord, kindOf, buildBundle, verifyCitation } from '../src/docs.mjs';
import { WORD_BODY, WORD_LINES, WORD_DEFLATED } from '../src/prove.mjs';
import { zip } from '../src/zip.mjs';
import { sha256hex } from '../src/receipt.mjs';
import { te } from './fixture.mjs';

const xml = (body) => `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`;
const docx = (body = WORD_BODY) => zip({ '[Content_Types].xml': '<Types/>', 'word/document.xml': xml(body) });
const b64 = (s) => new Uint8Array(Buffer.from(s, 'base64'));
const linesOf = (d) => d.pages.flatMap((p) => p.lines);
const at = (bytes, sig) => Array.from(bytes, (x, i) => i).filter((i) => sig.every((v, k) => bytes[i + k] === v));

test('a Word file reads as its paragraphs, a deleted change left out', async () => {
  const bytes = docx();
  const d = readDoc('Tender.DOCX', bytes);
  assert.equal(d.kind, 'docx');
  assert.equal(d.state, 'read');
  assert.deepEqual(linesOf(d), WORD_LINES);
  assert.equal(d.sha256, await sha256hex(bytes));
  assert.equal(d.bytes, bytes.length);
  assert.equal(verifyCitation(buildBundle([d]), { doc: 'D0001', page: 1, from: 4, to: 4, text: 'Next line' }), true);
  assert.deepEqual(linesOf(readDoc('a.docm', b64(WORD_DEFLATED))), WORD_LINES);
});

test('a broken Word file says why', () => {
  const stored = docx();
  const why = (bytes) => { const d = readDoc('x.docx', bytes); assert.equal(d.state, 'unread'); assert.equal(d.kind, 'docx'); return d.why; };
  assert.match(why(stored.slice(0, stored.length - 8)), /damaged/);
  assert.match(why(zip({ 'word/other.xml': '<x/>' })), /not a Word document/);
  assert.match(why(docx('')), /no text/);
  const [, second] = at(stored, [0x50, 0x4b, 3, 4]);
  for (const k of [0, 1]) { const c = stored.slice(); c[second + k] ^= 0xff; assert.match(why(c), /unpacked/); }
  const [, dir] = at(stored, [0x50, 0x4b, 1, 2]);
  const method = stored.slice(); method[dir + 10] = 12;
  assert.match(why(method), /unpacked/);
  const bad = b64(WORD_DEFLATED); bad.fill(0xff, 50, 60);
  assert.match(why(bad), /unpacked/);
  assert.deepEqual(wordBody(stored).ok, true);
});

test('only a Word file goes through the Word door', () => {
  const stored = docx();
  assert.equal(isWord('a.docx', stored), true);
  assert.equal(isWord('a.docm', stored), true);
  assert.equal(isWord('a.doc.txt', stored), false);
  assert.equal(isWord(null, stored), false);
  assert.equal(isWord('a.docx', [0x50, 0x4b]), false);
  assert.equal(isWord('a.docx', te.encode('XK')), false);
  assert.equal(isWord('a.docx', te.encode('PX')), false);
  assert.equal(readDoc('notes.txt', te.encode('plain words')).kind, 'text');
  assert.equal(readDoc('x.docx', te.encode('not a zip')).kind, 'unsupported');
  assert.equal(readDoc('a.zip', stored).kind, 'unsupported');
  assert.equal(kindOf('a.txt', te.encode('x')), 'text');
});
