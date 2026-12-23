// quotes, the ZIP writer and the receipt chain: each rule on a case made for it
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holds, norm } from '../src/quotes.mjs';
import { zip, unzip, crc32 } from '../src/zip.mjs';
import { sha256hex, chain, verifyChain, GENESIS } from '../src/receipt.mjs';
import { canonical } from '../vendor/kernels/defensible/src/protocol.mjs';
import { hostileInputs } from '../vendor/witness/witness.mjs';
import { te } from './fixture.mjs';

test('a quote is found word for word, through quotes, dashes, ligatures and line breaks', () => {
  assert.equal(holds('The operator must keep a record.', 'must keep a record'), true);
  assert.equal(holds('The operator must keep a record.', 'must keep the record'), false);
  assert.equal(holds('“Records” – kept…', '"records" - kept'), true);
  assert.equal(holds('The ﬁrst ﬂoor, soft­ly', 'the first floor, softly'), true);
  assert.equal(holds('all\n  lines   fold', 'ALL LINES FOLD'), true);
  assert.equal(holds('anything', ''), false);
  assert.equal(holds('anything', '   '), false);
  assert.equal(holds(null, 'x'), false);
  assert.equal(norm(null), '');
});

test('a word split across two lines reads as one, whichever way the source breaks it', () => {
  assert.equal(holds('the infor-\nmation held', 'information'), true);     // rejoined at the line end
  assert.equal(holds('the infor- mation held', 'information'), true);      // the break already folded away
  assert.equal(holds('see a- (b) here', 'a(b)'), true);                    // a hyphen before a bracket
  assert.equal(holds('x-\ny z- w', 'x-y z-'), true);                       // a kept hyphen at the line end
  assert.equal(holds('a risk-based test', 'risk-based'), true);
  assert.equal(holds('a risk based test', 'risk-based'), false);
});

test('the ZIP holds what it was given, the same bytes every time', () => {
  assert.equal(crc32(te.encode('123456789')), 0xcbf43926);
  const files = { 'a.txt': 'hello', 'dir/b.bin': new Uint8Array([0, 1, 2, 255]), 'é.txt': 'accent' };
  const z = zip(files);
  assert.deepEqual(zip(files), z);
  const back = unzip(z);
  assert.deepEqual(Object.keys(back), Object.keys(files));
  assert.equal(new TextDecoder().decode(back['a.txt']), 'hello');
  assert.deepEqual([...back['dir/b.bin']], [0, 1, 2, 255]);
});

test('a ZIP that is damaged, compressed, cut or not a ZIP says so', () => {
  const z = zip({ 'a.txt': 'hello' });
  const squeezed = z.slice(); squeezed[8] = 8;
  assert.throws(() => unzip(squeezed), /compressed/);
  const changed = z.slice(); changed[35] ^= 1;
  assert.throws(() => unzip(changed), /"a.txt" is damaged/);
  assert.throws(() => unzip(z.slice(0, 37)), /damaged/);
  assert.throws(() => unzip(te.encode('not a zip at all')), /not a ZIP/);
  assert.throws(() => unzip(new Uint8Array(0)), /not a ZIP/);
  // a second header cut off after its signature is not passed over
  const cut = new Uint8Array([...z.slice(0, 40), 0x50, 0x4b, 3, 4]);
  assert.throws(() => unzip(cut));
});

const rehash = async (e, prev) => { const { hash, prev: was, ...body } = e; return { ...body, prev, hash: await sha256hex(canonical({ prev, ...body })) }; };

test('the receipt chain verifies, and any change breaks it', async () => {
  assert.equal(await sha256hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(await sha256hex(te.encode('abc')), await sha256hex('abc'));
  const r = await chain([{ type: 'spec', slug: 'a' }, { type: 'cube', path: 'b' }, { type: 'product', sha256: 'c' }]);
  assert.deepEqual(r.entries.map((e) => e.seq), [1, 2, 3]);
  assert.equal(r.genesis, await sha256hex(GENESIS));
  assert.deepEqual(await verifyChain(r), { ok: true, entries: 3 });
  const copy = () => JSON.parse(JSON.stringify(r));
  const broken = async (change) => { const c = copy(); await change(c); return verifyChain(c); };
  assert.deepEqual(await broken((c) => { c.entries[1].path = 'x'; }), { ok: false, why: 'an entry is not chained to the one before it', seq: 2 });
  assert.equal((await broken(async (c) => { c.entries[1].seq = 9; c.entries[1] = await rehash(c.entries[1], c.entries[0].hash); })).seq, 2);
  assert.equal((await broken(async (c) => { c.entries[1] = { ...c.entries[1], prev: c.entries[2].hash }; })).seq, 2);
  assert.equal((await broken((c) => { c.entries[2].hash = c.entries[1].hash; })).seq, 3);
  assert.match((await broken((c) => { c.genesis = c.head; })).why, /starts somewhere else/);
  assert.match((await broken((c) => { c.head = c.genesis; })).why, /head/);
  assert.match((await broken((c) => { c.format = 'x'; })).why, /not a mint receipt/);
  assert.match((await broken((c) => { c.entries = 'x'; })).why, /not a mint receipt/);
  assert.match((await verifyChain(null)).why, /not a mint receipt/);
  assert.match((await verifyChain('a receipt')).why, /not a mint receipt/);
  const empty = await chain('not a list');
  assert.deepEqual([empty.entries.length, empty.head], [0, empty.genesis]);
  for (const [label, value] of hostileInputs()) assert.equal((await verifyChain(value)).ok, false, label);
});
