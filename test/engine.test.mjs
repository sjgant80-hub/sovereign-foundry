// the engine as loaded from its own source files: the stricter reading, the decision rules and the Word rules, and the
// mutation helpers the gate runs on
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { strictChecks, decisionChecks, wordChecks, adviceFor, battery } from '../src/prove.mjs';
import { witnessCore, wordMutants, codeMutants, STRICT } from '../src/mutate.mjs';
import { paraphraseMeasure, sourcesGate, integrityGate, fuzzGate, changed } from '../src/checks.mjs';
import { sha256hex } from '../src/receipt.mjs';
import { makeUrl } from '../scripts/node-urls.mjs';
import { small, files, engineOf } from './fixture.mjs';

const f = files();
const engine = await engineOf(f);
const collect = (run) => { const failed = []; let n = 0; run((kind, ok, what) => { n++; if (!ok) failed.push(what); return ok; }); return { n, failed }; };

test('the stricter reading, the decision rules and the Word rules hold on the engine as loaded', () => {
  for (const checks of [strictChecks, decisionChecks, wordChecks]) {
    const { n, failed } = collect((check) => checks(engine, check));
    assert.ok(n > 5);
    assert.deepEqual(failed, []);
  }
});

test('the battery passes a whole spec, and names what a wrong answer should be', () => {
  const good = battery(engine, small());
  assert.deepEqual(good.failures, []);
  assert.equal(good.total, good.passed);
  assert.deepEqual(good.rows.cleaning, { lines: 2, negated: 16, words: 2, ok: true });
  assert.deepEqual(good.bids[0].summary.evidenced, 1);
  const s = small();
  s.proof.bids[0].expect.fridge = 'evidenced';
  const bad = battery(engine, s);
  assert.equal(bad.failures.length, 1);
  assert.match(bad.failures[0].what, /fridge should be evidenced, it is refused/);
  assert.match(bad.failures[0].fix, /no line of the file carries one of its evidence words/);
  assert.match(adviceFor('refused', 'to-a-person'), /a person judges it/);
  assert.match(adviceFor('refused', 'evidenced'), /counts for it/);
});

test('the battery holds the record to its rules, and names the one it breaks', () => {
  const failing = (K) => battery({ ...engine, K: { ...engine.K, ...K } }, small(), { only: ['record'] }).failures.map((x) => x.what).join('\n');
  const good = battery(engine, small(), { only: ['record'] });
  assert.deepEqual([good.failures, good.counts.record], [[], { total: 8, passed: 8 }]);
  assert.match(failing({ prove: () => ({ ok: false, why: 'no' }) }), /a proved line is refused by the record/);
  assert.match(failing({ recheck: (b) => ({ book: b, same: 0, changed: b.entries.length, absent: 0 }) }), /a saved line does not read back from its page/);
  assert.match(failing({ recheck: (b) => ({ book: b, same: b.entries.length, changed: 0, absent: 0 }) }), /a line from a changed page is still an answer/);
  assert.match(failing({ ask: () => ({ words: [], found: [], waiting: [] }) }), /a saved line is not found by its own words/);
  assert.match(failing({ prove: (l) => engine.K.prove({ ...l, quote: l.quote.replace(' zzyzx', '') }) }), /a changed quote goes on the record/);
});

test('the gates on quotes, pins, hostile input and reworded lines', async () => {
  assert.equal(changed('a b c'), 'a zzyzx c');
  const src = sourcesGate(small());
  assert.deepEqual([src.total, src.passed], [6, 6]);
  const s = small();
  s.obligations[0].cite.quote = 'must keep a diary';
  s.obligations[1].cite.source = 'nowhere';
  const broken = sourcesGate(s);
  assert.deepEqual([broken.total, broken.passed, broken.failures.length], [6, 3, 3]);
  assert.match(broken.failures[0].what, /not in the text of "The kitchen code"/);
  assert.match(broken.failures[1].what, /not in the text of "nowhere"/);
  const cubes = { ...f };
  assert.equal((await integrityGate(cubes, sha256hex)).failures.length, 0);
  const one = Object.keys(cubes).find((p) => p.startsWith('vendor/') && p.endsWith('matrix.mjs'));
  cubes[one] += '\n';
  cubes['vendor/extra.mjs'] = 'x';
  assert.deepEqual((await integrityGate(cubes, sha256hex)).failures.map((x) => x.what).sort(), [`${one} is not the pinned file`, 'vendor/extra.mjs is not the pinned file'].sort());
  assert.match((await integrityGate({ 'vendor/VENDOR.json': '{' }, sha256hex)).failures[0].what, /pin record cannot be read/);
  assert.equal((await integrityGate({ 'vendor/VENDOR.json': '{}', 'vendor/a.mjs': '' }, sha256hex)).failures.length, 1);
  const fuzz = fuzzGate(engine, small());
  assert.deepEqual(fuzz.failures, []);
  assert.equal(fuzz.total, 340);
  const brittle = fuzzGate({ ...engine, R: { ...engine.R, readDoc: (n, b) => { if (typeof n !== 'string') throw new Error('brittle'); return engine.R.readDoc(n, b); } } }, small());
  const broke = brittle.failures.find((x) => x.what.startsWith('read a file name broke on '));
  assert.ok(broke.what.endsWith(': brittle') && !broke.what.endsWith('Error: brittle'), broke.what);
  const thrown = fuzzGate({ ...engine, R: { ...engine.R, readDoc: (n, b) => { if (typeof n !== 'string') throw 'thrown text'; return engine.R.readDoc(n, b); } } }, small());
  assert.ok(thrown.failures.some((x) => x.what.endsWith(': thrown text')));
  const p = paraphraseMeasure(engine, small());
  assert.deepEqual([p.total, p.caught, p.missed[0].obligation], [1, 0, 'fridge']);
  const found = small();
  found.proof.paraphrases = [{ obligation: 'fridge', line: 'Each fridge temperature is taken at noon.' }];
  assert.equal(paraphraseMeasure(engine, found).caught, 1);
  const none = small();
  none.obligations = [];
  assert.equal(paraphraseMeasure(engine, none).total, 0);
});

test('the parts of witness the gate runs on are cut from the pinned file, or it says it is not that file', async () => {
  const core = witnessCore(f['vendor/witness/witness.mjs']);
  const W = await import(makeUrl(core));
  assert.equal(W.mutants('a === b').length, 1);
  assert.ok(W.hostileInputs().length > 10);
  assert.throws(() => witnessCore('export const x = 1;'), /witness is not the pinned one/);
  assert.throws(() => witnessCore('export const OPERATORS = [];'), /witness is not the pinned one/);
  // a part that starts at the very top of the file is found; a part with no end is refused even when the next one is whole
  const atTop = 'export const OPERATORS = [1];\n// Run the mutation gate:\nexport function hostileInputs() { return []; }\n// Throw the battery at\n';
  assert.equal(witnessCore(atTop), 'export const OPERATORS = [1];\n\nexport function hostileInputs() { return []; }\n');
  assert.throws(() => witnessCore('export const OPERATORS = [];\nexport function hostileInputs() {}\n// Throw the battery at'), /"export const OPERATORS" was not found/);
});

test('every evidence word is proven, or named', () => {
  assert.deepEqual(wordMutants(engine, small()), { total: 4, passed: 4, failures: [] });
  const s = small();
  s.obligations[0].anchors.push('cleaning rota');
  const out = wordMutants(engine, s);
  assert.deepEqual([out.total, out.passed], [5, 4]);
  assert.equal(out.failures[0].word, 'cleaning rota');
  assert.match(out.failures[0].what, /no planted line depends on "cleaning rota"/);
});

test('a planted bug the proof misses is named, and only a written review with its reason excuses it', async () => {
  const altered = { ...f, [STRICT]: `${f[STRICT]}\nexport const spare = (a) => a > 1;\nif (1 === 2) throw new Error('loaded wrong');\n` };
  const e = await engineOf(altered);
  const steps = [];
  const opts = { files: altered, urls: e.urls, mutants: e.W.mutants, makeUrl };
  const out = await codeMutants(e, small(), { ...opts, onStep: (i, n) => steps.push([i, n]) });
  assert.equal(out.survivors.length, 1);
  assert.equal(out.passed, out.total - 1);
  const bug = out.survivors[0];
  assert.deepEqual([bug.file, bug.from, bug.to, bug.text], [STRICT, '>', '>=', 'export const spare = (a) => a > 1;']);
  assert.equal(steps.length, out.total);
  assert.deepEqual(steps[steps.length - 1], [out.total, out.total]);
  const review = { file: STRICT, line: bug.text, from: bug.from, to: bug.to, why: 'spare is read by nothing in this product' };
  const excused = await codeMutants(e, small(), { ...opts, reviewed: [review] });
  assert.deepEqual([excused.survivors.length, excused.reviewed.length, excused.passed], [0, 1, excused.total]);
  // a reason of twenty characters is a reason; nineteen is not
  assert.equal((await codeMutants(e, small(), { ...opts, reviewed: [{ ...review, why: 'x'.repeat(20) }] })).survivors.length, 0);
  for (const wrong of [{ why: 'too short' }, { why: 'x'.repeat(19) }, { file: 'x' }, { line: 'x' }, { from: '<' }, { to: '<' }]) {
    const refused = await codeMutants(e, small(), { ...opts, reviewed: [{ ...review, ...wrong }] });
    assert.equal(refused.survivors.length, 1, JSON.stringify(wrong));
  }
});
