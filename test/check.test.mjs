// the Foundry's check tab: is a page what this Foundry builds, and does its receipt name it
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dataOf, firstDifference, compare } from '../foundry/check.mjs';
import { build } from '../scripts/foundry.mjs';
import { assets } from '../scripts/assets.mjs';
import { root } from '../scripts/cubes.mjs';
import * as standard from '../vendor/house/standard.mjs';
import { chain, sha256hex } from '../src/receipt.mjs';
import { makeUrl } from '../scripts/node-urls.mjs';
import { small, files } from './fixture.mjs';

const made = await build(small());
const html = made.product.files['index.html'];
const receipt = made.product.files['receipt.json'];
const cubes = files(), house = assets(root());
const check = (over) => compare({ html, spec: null, receipt: null, cubes, assets: house, standard, makeUrl, ...over });

test('only a Foundry product page carries data', () => {
  assert.equal(dataOf(html).spec.slug, 'kitchen-check');
  assert.equal(dataOf('<p>plain</p>'), null);
  const script = (json) => `<script type="application/json" id="data">${json}</script>`;
  assert.equal(dataOf(script('{')), null);
  assert.equal(dataOf(script('{"mint":{}}')), null);
  assert.equal(dataOf(script('{"spec":{}}')), null);
  assert.equal(dataOf(script('null')), null);
});

test('the first difference is the first line that differs', () => {
  assert.equal(firstDifference('a\nb', 'a\nb'), null);
  assert.deepEqual(firstDifference('a\nb\nc', 'a\nx\nc'), { line: 2, ours: 'b', theirs: 'x' });
  assert.deepEqual(firstDifference('a', 'a\nb'), { line: 2, ours: '', theirs: 'b' });
  assert.deepEqual(firstDifference('a\nb', 'a'), { line: 2, ours: 'b', theirs: '' });
  assert.equal(firstDifference(`a\n${'y'.repeat(300)}`, 'a\nz').ours.length, 160);
});

test('the same page from the same spec, with its receipt', async () => {
  const out = await check({ receipt });
  assert.equal(out.ok, true);
  assert.match(out.verdict, /^Byte for byte what this Foundry builds from the spec inside it \(sha-256 [0-9a-f]{16}\)\.$/);
  assert.deepEqual(out.notes, [`The receipt is whole (${made.receipt.entries.length} entries) and names these bytes.`]);
  assert.match((await check({ spec: small() })).verdict, /from the spec in the editor/);
});

test('a changed page is named by its first changed line, and changed cubes by their path', async () => {
  const page = await check({ html: html.replace('Is the kitchen shown to be clean?</h1>', 'Is the kitchen clean?</h1>') });
  assert.equal(page.ok, false);
  assert.equal(page.verdict, 'Different from what this Foundry builds from that spec.');
  assert.match(page.notes[0], /^First difference at line \d+: built here "<h1>Is the kitchen shown/);
  const sha = dataOf(html).mint.cubes[0];
  const moved = await check({ html: html.replace(`"${sha.sha256}"`, `"${'0'.repeat(64)}"`) });
  assert.equal(moved.notes[0], `The page carries other versions of: ${sha.path}.`);
});

test('a receipt that is not JSON, is broken or names other bytes is said to be so', async () => {
  assert.match((await check({ receipt: '{' })).notes[0], /not JSON/);
  const broken = JSON.parse(receipt);
  broken.entries[2].hash = 'x';
  assert.match((await check({ receipt: JSON.stringify(broken) })).notes[0], /broken at entry 3/);
  const other = JSON.stringify(await chain([{ type: 'product', sha256: await sha256hex('something else') }]));
  assert.match((await check({ receipt: other })).notes[0], /names different bytes/);
  const none = JSON.stringify(await chain([{ type: 'spec' }]));
  assert.match((await check({ receipt: none })).notes[0], /names different bytes/);
});

test('a page that is not ours, or a spec that no longer passes, gives no match', async () => {
  assert.match((await check({ html: '<p>hi</p>' })).verdict, /not a Foundry product page/);
  const s = small();
  s.obligations[0].ref = '';
  const out = await check({ spec: s });
  assert.deepEqual([out.ok, out.verdict], [false, 'The spec does not pass the gate today, so no product comes from it.']);
  assert.ok(out.notes.length > 0);
});
