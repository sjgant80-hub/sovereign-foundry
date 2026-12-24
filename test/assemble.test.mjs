// the assembly line: a whole spec makes one product, the same bytes every time; each gate refuses on its own fault
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assemble, statusOf, pageChecks, productCubes, GATES } from '../src/assemble.mjs';
import { build } from '../scripts/foundry.mjs';
import { assets } from '../scripts/assets.mjs';
import { root } from '../scripts/cubes.mjs';
import { makeUrl } from '../scripts/node-urls.mjs';
import { verifyChain, sha256hex } from '../src/receipt.mjs';
import { CREDITS } from '../product/page.mjs';
import * as standard from '../vendor/house/standard.mjs';
import { small, files } from './fixture.mjs';

const f = files();
const house = assets(root());
const run = (spec, over = {}) => assemble({ spec, files: { ...f, ...over.files }, assets: house, standard: over.standard || standard, makeUrl, onGate: over.onGate, onStep: over.onStep });
const reached = (r) => r.gates.map((g) => `${g.id}:${g.status}`);

test('a whole spec makes one product that passes all eight gates, the same bytes every time', async () => {
  const seen = [], steps = [];
  const r = await run(small(), { onGate: (id, g) => seen.push([id, g.status]), onStep: (...a) => steps.push(a) });
  assert.deepEqual(r.refusals, []);
  assert.equal(r.ok, true);
  assert.deepEqual(reached(r), GATES.map(([id]) => `${id}:passed`));
  assert.deepEqual(r.gates.map((g) => g.name), GATES.map(([, n]) => n));
  assert.deepEqual(seen.slice(0, 4), [['contract', 'running'], ['contract', 'passed'], ['sources', 'running'], ['sources', 'passed']]);
  assert.equal(steps[0][0], 'code');
  assert.deepEqual(steps[steps.length - 1].slice(0, 3), ['code', steps.length, steps.length]);
  const html = r.product.files['index.html'];
  assert.equal(r.sha256, await sha256hex(html));
  assert.equal((await verifyChain(r.receipt)).ok, true);
  assert.equal(r.receipt.entries.filter((e) => e.type === 'gate').length, 7 + 1);
  assert.equal(r.receipt.entries.filter((e) => e.type === 'cube').length, r.mint.cubes.length);
  assert.equal(r.receipt.entries.at(-1).sha256, r.sha256);
  assert.equal(r.receipt.entries.at(-1).bytes, Buffer.byteLength(html));
  assert.equal(r.product.files['receipt.json'], `${JSON.stringify(r.receipt, null, 2)}\n`);
  assert.deepEqual(r.mint.gates.at(-1), { id: 'page', name: GATES[7][1], total: 11, passed: 11 });
  assert.deepEqual(r.mint.samples, [{ id: 'cafe', supplier: 'Bramble Cafe', evidenced: 1, refused: 1, toAPerson: 1 }]);
  assert.deepEqual([r.mint.paraphrase.total, r.mint.paraphrase.caught], [1, 0]);
  const again = await build(small());
  assert.equal(again.sha256, r.sha256);
  assert.equal(again.receipt.head, r.receipt.head);
});

test('a gate passes only when it checked something and nothing failed', () => {
  assert.equal(statusOf({ total: 3, passed: 3, failures: [] }), 'passed');
  assert.equal(statusOf({ total: 0, passed: 0, failures: [] }), 'failed');
  assert.equal(statusOf({ total: 3, passed: 2, failures: [{}] }), 'failed');
});

test('a spec with a gap stops at the contract, and names where', async () => {
  const s = small();
  s.obligations[0].ref = '';
  const r = await run(s);
  assert.equal(r.ok, false);
  assert.equal(r.product, undefined);
  assert.deepEqual(reached(r), ['contract:failed']);
  assert.deepEqual(r.refusals.map((x) => [x.gate, x.where, x.obligation]), [['contract', 'obligations[0].ref', 'cleaning']]);
  assert.ok(r.refusals[0].fix);
});

test('a quote not in its source stops the line', async () => {
  const s = small();
  s.obligations[1].cite.quote = 'must hold a gold star';
  const r = await run(s);
  assert.deepEqual(reached(r), ['contract:passed', 'sources:failed']);
  assert.equal(r.refusals[0].obligation, 'hygiene');
});

test('a sample answered wrongly is refused at the proof, naming the sample', async () => {
  const s = small();
  s.proof.bids[0].expect.hygiene = 'refused';
  const r = await run(s);
  assert.deepEqual(reached(r).slice(2), ['proof:failed', 'words:passed']);
  assert.deepEqual([r.refusals[0].bid, r.refusals[0].obligation], ['cafe', 'hygiene']);
});

test('an evidence word that nothing proves is refused on its own', async () => {
  const s = small();
  s.obligations[0].anchors.push('cleaning rota');
  const r = await run(s);
  assert.deepEqual(reached(r).slice(2), ['proof:passed', 'words:failed']);
  assert.equal(r.refusals[0].gate, 'words');
});

test('a planted bug the proof misses stops the line, naming the line of code', async () => {
  const r = await run(small(), { files: { 'src/strict.mjs': `${f['src/strict.mjs']}\nexport const spare = (a) => a > 1;\n` } });
  assert.deepEqual(reached(r).slice(4), ['code:failed']);
  assert.match(r.refusals[0].what, /a planted bug survived: src\/strict\.mjs line \d+, ">" changed to ">=" in export const spare/);
});

test('code that breaks on hostile input stops the line', async () => {
  // a crash only a hostile input reaches: the proof battery never sends a BigInt, the fuzz gate does
  const brittle = f['src/strict.mjs'].replace('  const w = str(word);', "  const w = str(word);\n  if (typeof word === 'bigint') throw new Error('brittle');");
  assert.notEqual(brittle, f['src/strict.mjs']);
  const r = await run(small(), { files: { 'src/strict.mjs': brittle } });
  assert.deepEqual(reached(r).slice(5), ['fuzz:failed']);
  assert.match(r.refusals[0].what, /read strictly broke on BigInt: brittle/);
});

test('a cube that is not its pinned file stops the line', async () => {
  const path = 'vendor/kernels/matrix/matrix.mjs';
  const r = await run(small(), { files: { [path]: `${f[path]}\n` } });
  assert.deepEqual(reached(r).slice(6), ['integrity:failed']);
  assert.equal(r.refusals[0].what, `${path} is not the pinned file`);
});

test('a page that fails the house gate is not written, and a gate that crashes is a failure with its reason', async () => {
  const r = await run(small(), { standard: { check: () => ({ rules: [{ id: 'h', name: 'Hero', pass: false, why: 'no hero' }] }) } });
  assert.deepEqual(reached(r).slice(7), ['page:failed']);
  assert.deepEqual(r.refusals.map((x) => x.what), ['Hero: no hero']);
  const crashed = await run(small(), { standard: { check: () => { throw new Error('the house gate is missing'); } } });
  assert.deepEqual(reached(crashed).slice(7), ['page:failed']);
  assert.equal(crashed.refusals[0].what, 'the house gate is missing');
});

test('the page gate wants both credits twice, a way in and a way out', () => {
  const none = { check: () => ({ rules: [] }) };
  const failed = (html) => pageChecks(html, none).filter((c) => !c.ok).map((c) => c.id);
  const credits = CREDITS.join(' ');
  const whole = `<main><p>${credits}</p><input type="file"><a data-export="zip"></a></main><footer>${credits}</footer>`;
  assert.deepEqual(failed(whole), []);
  assert.deepEqual(failed(whole.replace(`<p>${credits}</p>`, '')), ['credit-Konomi', 'credit-DSI']);
  assert.deepEqual(failed(whole.replace(`<footer>${credits}</footer>`, '<footer></footer>')), ['credit-Konomi', 'credit-DSI']);
  assert.deepEqual(failed(`<p>${credits}</p>`), ['credit-Konomi', 'credit-DSI', 'input', 'export']);
  assert.deepEqual(failed(whole.replace('type="file"', 'type="text"').replace('data-export="zip"', '')), ['input', 'export']);
});

test('a product carries every cube its page runs, or says which is missing', () => {
  const cubes = productCubes(f);
  for (const p of ['product/boot.mjs', 'product/flow.mjs', 'product/rerun.mjs', 'src/docs.mjs', 'vendor/workbench/src/ingest.mjs', 'vendor/VENDOR.json', 'src/loader.mjs', 'vendor/store/record/panel.mjs', 'vendor/store/record/record.mjs', 'vendor/store/coordinator/box.mjs', 'vendor/store/coordinator/kind.mjs', 'vendor/store/coordinator/ladder.mjs', 'vendor/store/coordinator/readers.js', 'vendor/store/page/nodecrypto.mjs']) assert.ok(cubes[p], `${p} is not carried`);
  assert.deepEqual(Object.keys(cubes), Object.keys(cubes).slice().sort());
  const { 'vendor/VENDOR.json': pins, ...without } = f;
  assert.throws(() => productCubes(without), /the product needs vendor\/VENDOR\.json/);
});
