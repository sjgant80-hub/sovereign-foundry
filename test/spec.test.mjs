// the spec contract: every problem it can report, each boundary on both sides, and hostile input that never throws
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { problems, clean, setOf, blank, slugOf, quotesOf, words, LIMITS } from '../src/spec.mjs';
import { mutants, hostileInputs } from '../vendor/witness/witness.mjs';
import { small } from './fixture.mjs';

const where = (fn) => { const s = small(); fn(s); return problems(s).map((p) => p.where); };
const ok = (fn) => assert.deepEqual(where(fn), []);
const flags = (fn, ...expected) => assert.deepEqual(where(fn), expected);
const chars = (n, c = 'a') => c.repeat(n);
// one more obligation, whole and expected by the sample, so a change to it is the only problem
const extra = (change) => (s) => {
  const o = { ...JSON.parse(JSON.stringify(s.obligations[2])), id: 'spare', anchors: ['spare word'], proves: ['A spare word is here.'] };
  s.obligations.push(o);
  s.proof.bids[0].expect.spare = 'refused';
  change(o, s);
};
const bid = (change) => (s) => {
  const b = JSON.parse(JSON.stringify(s.proof.bids[0]));
  b.id = 'other';
  s.proof.bids.push(b);
  change(b, s);
};

test('the whole fixture spec has no problem', () => assert.deepEqual(problems(small()), []));

test('something that is not a spec is said to be so, alone', () => {
  for (const x of [null, undefined, 5, 'spec', [], true]) assert.deepEqual(problems(x).map((p) => p.where), ['spec']);
});

test('the product fields, each side of each limit', () => {
  flags((s) => { s.format = 'foundry-spec/2'; }, 'format');
  for (const bad of ['', 'ab', 'Abc', '1ab', 'a b', chars(50)]) flags((s) => { s.slug = bad; }, 'slug');
  for (const good of ['abc', chars(49)]) ok((s) => { s.slug = good; });
  flags((s) => { s.name = ''; }, 'name');
  flags((s) => { s.name = chars(61); }, 'name');
  ok((s) => { s.name = chars(60); });
  flags((s) => { s.headline = ''; }, 'headline');
  flags((s) => { s.headline = chars(91); }, 'headline');
  ok((s) => { s.headline = chars(90); });
  flags((s) => { s.line = ''; }, 'line');
  flags((s) => { s.line = chars(221); }, 'line');
  ok((s) => { s.line = chars(220); });
  flags((s) => { s.line = Array(46).fill('a').join(' '); }, 'line');
  ok((s) => { s.line = Array(45).fill('a').join(' '); });
  flags((s) => { s.user = ' '; }, 'user');
  for (const bad of ['', '2026-1-1', '23-12-2026', 'today']) flags((s) => { s.checked = bad; }, 'checked');
  flags((s) => { s.url = 'http://example.org/'; }, 'url');
  ok((s) => { s.url = ''; });
});

test('groups', () => {
  flags((s) => { s.groups = []; }, 'groups', 'obligations[0].group', 'obligations[1].group', 'obligations[2].group');
  const more = (n) => (s) => { for (let i = 1; i < n; i++) s.groups.push({ id: `g${i}`, name: `G ${i}` }); };
  ok(more(LIMITS.groups));
  flags(more(LIMITS.groups + 1), 'groups');
  flags((s) => { s.groups.push({ id: 'Bad', name: 'x' }); }, 'groups[1].id');
  flags((s) => { s.groups.push({ id: 'main', name: 'x' }); }, 'groups[1].id');
  assert.match(problems({ ...small(), groups: [...small().groups, { id: 'main', name: 'x' }] })[0].what, /used twice/);
  assert.match(problems({ ...small(), groups: [...small().groups, { id: 'Bad', name: 'x' }] })[0].what, /not an id/);
  flags((s) => { s.groups.push({ id: 'two', name: '' }); }, 'groups[1].name');
});

test('sources', () => {
  flags((s) => { s.sources = []; }, 'sources', 'obligations[0].cite.source', 'obligations[1].cite.source', 'obligations[2].cite.source');
  const source = (change) => (s) => { const x = { id: 'other', title: 't', url: 'https://a.example/', text: 'words' }; change(x); s.sources.push(x); };
  ok(source(() => {}));
  const many = (n) => (s) => { for (let i = 1; i < n; i++) s.sources.push({ id: `s${i}`, title: 't', url: 'https://a.example/', text: 'words' }); };
  ok(many(LIMITS.sources));
  flags(many(LIMITS.sources + 1), 'sources');
  assert.match(problems({ ...small(), sources: [] })[0].what, /no primary source/);
  flags(source((x) => { x.id = 'B!'; }), 'sources[1].id');
  flags(source((x) => { x.id = 'code'; }), 'sources[1].id');
  flags(source((x) => { x.title = ''; }), 'sources[1].title');
  flags(source((x) => { x.url = 'http://a.example/'; }), 'sources[1].url');
  flags(source((x) => { x.text = ' \n '; }), 'sources[1].text');
});

test('obligations, field by field', () => {
  ok(extra(() => {}));
  for (const k of ['ref', 'title', 'obligation', 'ask']) flags(extra((o) => { o[k] = ''; }), `obligations[3].${k}`);
  flags(extra((o) => { o.group = 'nope'; }), 'obligations[3].group');
  flags(extra((o) => { o.cite.source = 'nope'; }), 'obligations[3].cite.source');
  flags(extra((o) => { o.cite.label = ''; }), 'obligations[3].cite.label');
  flags(extra((o) => { o.cite.url = 'ftp://x'; }), 'obligations[3].cite.url');
  flags(extra((o) => { o.cite.quote = ''; }), 'obligations[3].cite.quote');
  flags(extra((o) => { o.anchors = []; }), 'obligations[3].anchors');
  ok(extra((o) => { o.anchors = Array.from({ length: LIMITS.anchors }, (_, i) => `word ${'abcdefghijkl'[i]}`); }));
  flags(extra((o) => { o.anchors = Array.from({ length: LIMITS.anchors + 1 }, (_, i) => `word ${'abcdefghijklm'[i]}`); }), 'obligations[3].anchors');
  for (const bad of ['ab', '123 456', 'ab cd', chars(81)]) flags(extra((o) => { o.anchors = [bad]; }), 'obligations[3].anchors');
  for (const good of ['abc', chars(80)]) ok(extra((o) => { o.anchors = [good]; }));
  flags(extra((o) => { o.proves = []; }), 'obligations[3].proves');
  ok(extra((o) => { o.proves = Array(LIMITS.proves).fill('a line'); }));
  flags(extra((o) => { o.proves = Array(LIMITS.proves + 1).fill('a line'); }), 'obligations[3].proves');
  ok(extra((o) => { o.proves = [chars(LIMITS.line)]; }));
  flags(extra((o) => { o.proves = [chars(LIMITS.line + 1)]; }), 'obligations[3].proves');
  flags(extra((o, s) => { o.id = 'cleaning'; delete s.proof.bids[0].expect.spare; }), 'obligations[3].id');
});

test('obligations: none, and more than a product reads', () => {
  const none = where((s) => { s.obligations = []; });
  assert.ok(none.includes('obligations'));
  const many = (n) => (s) => { for (let i = 3; i < n; i++) { s.obligations.push({ ...s.obligations[2], id: `o${i}` }); s.proof.bids[0].expect[`o${i}`] = 'refused'; } };
  ok(many(LIMITS.obligations));
  flags(many(LIMITS.obligations + 1), 'obligations');
});

test('samples', () => {
  flags((s) => { s.proof.bids = []; }, 'proof.bids');
  ok(bid(() => {}));
  const bids = (n) => (s) => { for (let i = 1; i < n; i++) s.proof.bids.push({ ...s.proof.bids[0], id: `b${i}` }); };
  ok(bids(LIMITS.bids));
  flags(bids(LIMITS.bids + 1), 'proof.bids');
  flags(bid((b) => { b.id = 'Bad'; }), 'proof.bids[1].id');
  flags(bid((b) => { b.id = 'cafe'; }), 'proof.bids[1].id');
  flags(bid((b) => { b.supplier = []; }), 'proof.bids[1].supplier');
  flags(bid((b) => { b.records = []; }), 'proof.bids[1].records');
  ok(bid((b) => { b.records = Array.from({ length: LIMITS.records }, (_, i) => ({ name: `f${i}.txt`, text: 'x' })); }));
  flags(bid((b) => { b.records = Array.from({ length: LIMITS.records + 1 }, (_, i) => ({ name: `f${i}.txt`, text: 'x' })); }), 'proof.bids[1].records');
  flags(bid((b) => { b.records = [{ name: '', text: 'x' }]; }), 'proof.bids[1].records');
  flags(bid((b) => { b.records = [{ name: 'a.txt', text: 'x' }, { name: 'a.txt', text: 'y' }]; }), 'proof.bids[1].records');
  flags(bid((b) => { b.records = [{ name: 'a.txt', text: '' }]; }), 'proof.bids[1].records');
  ok(bid((b) => { b.records = [{ name: 'a.txt', text: chars(LIMITS.recordChars) }]; }));
  flags(bid((b) => { b.records = [{ name: 'a.txt', text: chars(LIMITS.recordChars + 1) }]; }), 'proof.bids[1].records');
  ok(bid((b) => { b.records = [{ name: 'a.pdf', base64: 'JVBE Rg==' }]; }));
  flags(bid((b) => { b.records = [{ name: 'a.pdf', base64: 'no!' }]; }), 'proof.bids[1].records');
  flags(bid((b) => { delete b.expect.fridge; }), 'proof.bids[1].expect');
  flags(bid((b) => { b.expect.fridge = 'maybe'; }), 'proof.bids[1].expect');
  flags(bid((b) => { b.expect.ghost = 'refused'; }), 'proof.bids[1].expect');
  flags((s) => { s.proof.bids[0].expect = { cleaning: 'refused', hygiene: 'to-a-person', fridge: 'refused' }; }, 'proof.bids');
  flags((s) => { s.proof.bids[0].expect = { cleaning: 'evidenced', hygiene: 'to-a-person', fridge: 'evidenced' }; }, 'proof.bids');
});

test('reworded lines', () => {
  const many = (n) => (s) => { s.proof.paraphrases = Array(n).fill(s.proof.paraphrases[0]); };
  ok(many(LIMITS.paraphrases));
  flags(many(LIMITS.paraphrases + 1), 'proof.paraphrases');
  flags((s) => { s.proof.paraphrases.push({ obligation: 'ghost', line: 'x' }); }, 'proof.paraphrases[1]');
  flags((s) => { s.proof.paraphrases.push({ obligation: 'fridge', line: '' }); }, 'proof.paraphrases[1]');
});

test('who gains, what it does not do, how to start', () => {
  flags((s) => { s.roles = []; }, 'roles');
  ok((s) => { s.roles = Array(LIMITS.roles).fill(s.roles[0]); });
  flags((s) => { s.roles = Array(LIMITS.roles + 1).fill(s.roles[0]); }, 'roles');
  flags((s) => { s.roles = [{ role: '', gets: 'x' }]; }, 'roles');
  flags((s) => { s.roles = [{ role: 'x', gets: '' }]; }, 'roles');
  const limits = (n) => (s) => { s.limits = Array(n).fill('a limit'); };
  flags(limits(2), 'limits');
  ok(limits(3));
  ok(limits(LIMITS.limits));
  flags(limits(LIMITS.limits + 1), 'limits');
  const start = (n) => (s) => { s.start = Array(n).fill('a step'); };
  flags(start(1), 'start');
  ok(start(2));
  ok(start(LIMITS.steps));
  flags(start(LIMITS.steps + 1), 'start');
});

test('clean tidies, fills defaults and keeps blocks', () => {
  const c = clean({ name: '  A\u0007  name \n x ', subject: {}, sources: [{ text: 'one\r\ntwo\tthree\u0001' }], obligations: [{ anchors: ['a', ' a ', ''], cite: { quote: ['q', ' '] } }], proof: { bids: [{ supplier: [' S ', ''], records: [{ name: 'a', base64: 'QU JD\n' }, { name: 'b', text: 'l1\r\nl2' }], expect: { ' x ': ' refused ' } }] } });
  assert.equal(c.name, 'A name x');
  assert.equal(c.eyebrow, 'AI Native Solutions · A name x');
  assert.deepEqual(c.subject, { one: 'file set', many: 'file sets', who: 'organisation', names: '' });
  assert.equal(c.sources[0].text, 'one\ntwo\tthree ');
  assert.deepEqual(c.obligations[0].anchors, ['a']);
  assert.deepEqual(c.obligations[0].cite.quote, ['q']);
  assert.deepEqual(c.proof.bids[0].supplier, ['S']);
  assert.deepEqual(c.proof.bids[0].records, [{ name: 'a', base64: 'QUJD' }, { name: 'b', text: 'l1\nl2' }]);
  assert.deepEqual(c.proof.bids[0].expect, { x: 'refused' });
  assert.equal(clean({ eyebrow: 'mine' }).eyebrow, 'mine');
});

test('the small helpers', () => {
  assert.equal(slugOf('  My Domain: Check! '), 'my-domain-check');
  assert.equal(slugOf(chars(60)).length, 49);
  assert.deepEqual(quotesOf({ quote: 'a  b' }), ['a b']);
  assert.deepEqual(quotesOf({ quote: ['a', '', 'b'] }), ['a', 'b']);
  assert.equal(words(' one  two three '), 3);
  assert.equal(words(''), 0);
});

test('the obligation set a product reads', () => {
  const set = setOf(small());
  assert.equal(set.id, 'kitchen_check');
  assert.equal(set.title, 'Kitchen Check: Is the kitchen shown to be clean?');
  assert.deepEqual(set.regimes, [{ id: 'main', name: 'Main rules' }]);
  assert.equal(set.rows.length, 3);
  assert.equal(set.rows[0].regime, 'main');
  assert.deepEqual(set.rows[0].evidence, { anchors: ['cleaning record', 'cleaning log'], support: [] });
  assert.deepEqual(set.rows[0].proof.checks, [{ artifact: 'mint', path: 'rows.cleaning.ok', expect: true }]);
  assert.match(set.rows[0].feature, /cleaning record; cleaning log/);
});

test('a blank spec is a starting point: it says what is still to write', () => {
  assert.deepEqual(problems(blank()).map((p) => p.where), ['sources[0].text', 'obligations', 'proof.bids']);
});

test('every problem carries what is wrong and what to do', () => {
  const s = small();
  s.obligations[0].ref = '';
  s.sources[0].url = 'nope';
  for (const p of problems(s)) assert.ok(p.what && p.fix, `${p.where} has no fix`);
  assert.equal(problems(s).find((p) => p.where === 'obligations[0].ref').obligation, 'cleaning');
});

test('hostile input never throws', () => {
  const nested = (h) => ({ format: h, slug: h, name: h, subject: h, groups: h, sources: [h], obligations: [h, { cite: h, anchors: h, proves: [h] }], proof: { bids: [h, { records: [h], expect: h, supplier: h }], paraphrases: [h] }, roles: [h], limits: h, start: h });
  for (const [label, value] of hostileInputs()) {
    for (const x of [value, nested(value)]) {
      assert.doesNotThrow(() => problems(x), label);
      assert.doesNotThrow(() => setOf(x), label);
      assert.doesNotThrow(() => clean(x), label);
    }
  }
  assert.ok(mutants('a === b').length > 0);
});

test('each message says which of the two problems it is', () => {
  const what = (fn) => { const s = small(); fn(s); return problems(s).map((p) => p.what); };
  const says = (fn, re) => assert.ok(what(fn).some((w) => re.test(w)), `${re} is not in: ${what(fn).join(' | ')}`);
  says((s) => { s.name = ''; }, /has no name/);
  says((s) => { s.name = chars(61); }, /longer than 60/);
  says((s) => { s.headline = ''; }, /there is no headline/);
  says((s) => { s.headline = chars(91); }, /longer than 90/);
  says((s) => { s.line = ''; }, /no one-line description/);
  says((s) => { s.line = chars(221); }, /longer than 45 words/);
  says((s) => { s.groups = []; }, /no group of obligations/);
  says((s) => { for (let i = 1; i <= LIMITS.groups; i++) s.groups.push({ id: `g${i}`, name: 'G' }); }, new RegExp(`more than ${LIMITS.groups} groups`));
  says(extra((o) => { o.ref = ''; }), /has no ref$/);
  says(extra((o) => { o.ask = ''; }), /has no question to put to the other side$/);
  const fixOf = (fn, at) => { const s = small(); fn(s); return problems(s).find((p) => p.where === at).fix; };
  assert.equal(fixOf(extra((o) => { o.ref = ''; }), 'obligations[3].ref'), 'write the ref');
  assert.match(fixOf(extra((o) => { o.ask = ''; }), 'obligations[3].ask'), /clarification/);
  says(extra((o) => { o.id = ''; o.ref = ''; }), /obligation #4 has no ref/);
  says((s) => { s.proof.bids = []; }, /no sample to prove/);
  says((s) => { for (let i = 1; i <= LIMITS.bids; i++) s.proof.bids.push({ ...s.proof.bids[0], id: `b${i}` }); }, /more than \d+ samples/);
  says(bid((b) => { b.records = []; }), /holds no record/);
  says(bid((b) => { b.records = Array.from({ length: LIMITS.records + 1 }, (_, i) => ({ name: `f${i}.txt`, text: 'x' })); }), /holds more than/);
  says(bid((b) => { b.records = [{ name: '', text: 'x' }]; }), /a record has no name/);
  says(bid((b) => { b.records = [{ name: 'a.txt', text: 'x' }, { name: 'a.txt', text: 'y' }]; }), /the same name as another/);
  says(bid((b) => { b.records = [{ name: 'a.txt', text: '' }]; }), /is empty/);
  says(bid((b) => { b.records = [{ name: 'a.txt', text: chars(LIMITS.recordChars + 1) }]; }), /is too large/);
  says((s) => { s.roles = []; }, /nobody is named/);
  says((s) => { s.roles = Array(LIMITS.roles + 1).fill(s.roles[0]); }, /more than \d+ roles/);
});
