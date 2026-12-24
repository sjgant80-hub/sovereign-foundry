// the export and its check: a signed pack made as the console makes it, zipped, loaded back and verified, then tampered
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freeName, folderName, folders, exportFiles, sortHeld, checkExport, loadedPages, provedLines } from '../product/flow.mjs';
import { read } from '../src/prove.mjs';
import { zip, unzip } from '../src/zip.mjs';
import { setOf } from '../src/spec.mjs';
import { small, engineOf, te } from './fixture.mjs';

const engine = await engineOf();
const { E, Rc } = engine;
const set = setOf(small());

test('a file never shares a name, and a folder is safe to write', () => {
  assert.equal(freeName([], 'a.txt'), 'a.txt');
  assert.equal(freeName(['a.txt'], 'a.txt'), 'a (2).txt');
  assert.equal(freeName(['a.txt', 'a (2).txt'], 'a.txt'), 'a (3).txt');
  assert.equal(freeName(['noext'], 'noext'), 'noext (2)');
  assert.equal(folderName('Bramble Cafe & Co.'), 'bramble-cafe-co');
  assert.equal(folderName('***'), 'supplier');
  assert.equal(folderName(null), 'supplier');
  assert.equal(folderName('x'.repeat(60)).length, 40);
  assert.deepEqual(folders(['A', 'a', 'A!', 'b']), ['a', 'a-2', 'a-3', 'b']);
});

// one supplier's assessment, signed and packed, as the console does it
function assess(name, lines) {
  const brief = E.briefFor(set, { name, identifiers: [name] });
  const run = read(engine, brief, set, [{ name: 'record.txt', bytes: te.encode(lines.join('\n')) }]);
  const receipt0 = Rc.makeReceipt({ bundle: run.bundle, protocol: brief.brief, findings: run.findings, engine: { kernels: 'test' } });
  const decisions = Object.fromEntries(run.results.map((r) => [r.id, { action: r.cites.length || r.doubts.length ? 'agree' : 'acknowledge', note: '' }]));
  const done = E.applyDecisions(receipt0, run.results, decisions, 'Ada', '2026-12-23T00:00:00Z');
  const pack = E.packOf({ set, org: { name, identifiers: [name] }, bundle: run.bundle, receipt: done.receipt, results: run.results, acks: E.chainAcks(done.receipt.head, done.gaps, 'Ada', '') });
  return { pack, receipt: done.receipt, files: [{ name: 'record.txt', bytes: te.encode(lines.join('\n')) }] };
}

const cafe = { s: 'bramble-cafe', ...assess('Bramble Cafe', ['Bramble Cafe', 'A cleaning record is signed off daily.']) };
const diner = { s: 'bridge-diner', ...assess('Bridge Diner', ['Bridge Diner', 'Each fridge temperature is taken twice a day.']) };
const exported = () => exportFiles({ name: 'Kitchen Check', specSha: 'abc', summary: '<p>s</p>', questions: 'q', made: [cafe, diner] });
const held = (files) => Object.entries(unzip(zip(files))).map(([name, bytes]) => ({ name, bytes }));

test('the record is offered one company\'s evidence, without what a person took back', () => {
  const checked = (n, name, lines) => {
    const run = read(engine, E.briefFor(set, { name, identifiers: [name] }), set, [{ name: 'record.txt', bytes: te.encode(lines.join('\n')) }]);
    return { n, name, docs: run.bundle.docs, results: run.results };
  };
  const bids = [
    checked(1, 'Bramble Cafe', ['Bramble Cafe', 'A cleaning record is signed off daily.', 'We do not have a hygiene certificate.']),
    checked(2, 'Bridge Diner', ['Bridge Diner', 'Each fridge temperature is taken twice a day.']),
  ];
  const offered = (from, decisions = []) => provedLines({ bids, decisions: new Map(decisions), product: 'Kitchen Check', from });
  const text = 'Bramble Cafe\nA cleaning record is signed off daily.\nWe do not have a hygiene certificate.';
  // the denied certificate is a line for a person, so it is not among them
  assert.deepEqual(offered('Bramble Cafe'), [{ product: 'Kitchen Check', about: 'Bramble Cafe: C1 Cleaning record', says: 'is evidenced by the line', quote: 'A cleaning record is signed off daily.', source: text, where: 'record.txt, page 1' }]);
  assert.deepEqual(offered('Bridge Diner').map((l) => l.about), ['Bridge Diner: C3 Fridge temperatures']);
  assert.deepEqual(offered('Somebody Else'), []);
  assert.deepEqual(offered(''), []);
  assert.ok([...offered('Bramble Cafe'), ...offered('Bridge Diner')].every((l) => engine.K.prove(l).ok));
  for (const [action, kept] of [['agree', 1], ['acknowledge', 1], ['overturn', 0], ['defer', 0]]) assert.equal(offered('Bramble Cafe', [['1:cleaning', { action }]]).length, kept, action);
  assert.equal(offered('Bramble Cafe', [['2:cleaning', { action: 'overturn' }], ['1:hygiene', { action: 'overturn' }]]).length, 1);
  assert.deepEqual(loadedPages(bids, 'Bramble Cafe'), [{ where: 'record.txt, page 1', text }]);
  assert.deepEqual(loadedPages(bids, 'Somebody Else'), []);
});

test('the export holds the packs, receipts, files, summary, questions and a note', () => {
  const files = exported();
  assert.deepEqual(Object.keys(files).sort(), ['README.txt', 'assessment-summary.html', 'files/bramble-cafe/record.txt', 'files/bridge-diner/record.txt', 'packs/bramble-cafe.pack.json', 'packs/bramble-cafe.receipt.json', 'packs/bridge-diner.pack.json', 'packs/bridge-diner.receipt.json', 'questions.csv']);
  assert.match(files['README.txt'], /^Kitchen Check: export\n[\s\S]*Mint: spec abc\n$/);
});

test('a loaded export verifies each supplier against its own files', () => {
  const sorted = sortHeld(held(exported()));
  assert.deepEqual([sorted.packs.length, sorted.receipts.length, sorted.records.length], [2, 2, 2]);
  const out = checkExport(engine, set, held(exported()));
  assert.deepEqual(out.map((v) => [v.name, v.ok, v.readBack]), [['Bramble Cafe', true, true], ['Bridge Diner', true, true]]);
  assert.ok(out[0].checks.some((c) => c.name === 'the pack was run against these obligations' && c.ok));
});

test('a changed record, a changed pack, or other obligations are caught', () => {
  const files = exported();
  files['files/bramble-cafe/record.txt'] = te.encode('Bramble Cafe\nNothing is kept here.');
  assert.deepEqual(checkExport(engine, set, held(files)).map((v) => v.ok), [false, true]);
  const other = exported();
  other['packs/bridge-diner.pack.json'] = other['packs/bridge-diner.pack.json'].replace('"Bridge Diner"', '"Bridge Dinner"');
  assert.equal(checkExport(engine, set, held(other))[1].ok, false);
  for (const change of [(p) => { p.bundle.files[0].name = 'other.txt'; }, (p) => { p.bundle.hash = 'x'; }, (p) => { p.organisation.identifiers = ['Someone Else']; }, (p) => { delete p.organisation; }]) {
    const files2 = exported();
    const pack = JSON.parse(files2['packs/bramble-cafe.pack.json']);
    change(pack);
    files2['packs/bramble-cafe.pack.json'] = JSON.stringify(pack);
    assert.equal(checkExport(engine, set, held(files2))[0].ok, false, String(change));
  }
  const changedRows = { ...set, rows: set.rows.slice(0, 2) };
  assert.equal(checkExport(engine, changedRows, held(exported()))[0].ok, false);
});

test('a pack with no receipt, loose files, the packs file and nothing at all', () => {
  assert.deepEqual(checkExport(engine, set, []), []);
  const noReceipts = held(exported()).filter((f) => !f.name.endsWith('.receipt.json'));
  assert.deepEqual(checkExport(engine, set, noReceipts), []);
  const oneReceipt = held(exported()).filter((f) => f.name !== 'packs/bridge-diner.receipt.json');
  const out = checkExport(engine, set, oneReceipt);
  assert.deepEqual([out[1].problem, out[0].ok], ['no receipt here has its head', true]);
  const packsOnly = held(exported()).filter((f) => f.name.startsWith('packs/'));
  assert.deepEqual(checkExport(engine, set, packsOnly).map((v) => [v.ok, v.readBack]), [[true, false], [true, false]]);
  const together = [{ name: 'packs.json', bytes: te.encode(JSON.stringify([{ pack: cafe.pack, receipt: cafe.receipt }])) }, { name: 'record.txt', bytes: cafe.files[0].bytes }];
  const t = checkExport(engine, set, together);
  assert.deepEqual([t.length, t[0].name, t[0].ok, t[0].readBack], [1, 'Bramble Cafe', true, true]);
  const junk = [{ name: 'a.json', bytes: te.encode('{') }, { name: 'b.json', bytes: te.encode('[1]') }, { name: 'c.json', bytes: te.encode('{"format":"x"}') }, { name: 'd.json', bytes: te.encode('[{"pack":1}]') }];
  assert.equal(sortHeld(junk).records.length, 4);
});

test('packs in one file are numbered from one, and a row with no evidence words is left out of the match', () => {
  const two = [{ name: 'packs.json', bytes: te.encode(JSON.stringify([{ pack: cafe.pack, receipt: cafe.receipt }, { pack: diner.pack, receipt: diner.receipt }])) }];
  assert.deepEqual(sortHeld(two).packs.map((p) => p.name), ['packs.json #1', 'packs.json #2']);
  assert.deepEqual(sortHeld(two).receipts.map((r) => r.name), ['packs.json #1', 'packs.json #2']);
  const more = { ...set, rows: [...set.rows, { id: 'note', regime: 'main', evidence: { anchors: [], support: [] } }] };
  assert.deepEqual(checkExport(engine, more, held(exported())).map((v) => v.ok), [true, true]);
});
