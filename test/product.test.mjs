// what a product writes: its page, its offline files, its scores, questions and summary, with hostile text kept as text
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from '../scripts/foundry.mjs';
import { pageHtml, productFiles, cites, CREDITS, PARAPHRASE_BAR } from '../product/page.mjs';
import { scoresOf, questionsCsv, summaryHtml } from '../product/report.mjs';
import { setOf, clean } from '../src/spec.mjs';
import { small, files } from './fixture.mjs';
import { assets } from '../scripts/assets.mjs';
import { root } from '../scripts/cubes.mjs';
import { LIMIT } from '../vendor/store/record/record.mjs';
import { readFileSync } from 'node:fs';

const made = await build(small());
const cubes = Object.fromEntries(made.mint.cubes.map((c) => [c.path, files()[c.path] ?? '']));
const page = (spec, mint = made.mint) => pageHtml({ spec: clean(spec), set: setOf(spec), mint, cubes, assets: assets(root()) });
const body = (html) => html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '');

test('the product page carries both credits, its law, its gate and its cubes', () => {
  const html = made.product.files['index.html'];
  for (const c of CREDITS) assert.ok(body(html).includes(c));
  assert.match(html, /<h1>Is the kitchen shown to be clean\?<\/h1>/);
  assert.match(html, /id="law"/);
  assert.match(html, /<div class="n">122\/122<\/div><p class="lab"><b>planted bugs caught/);
  assert.match(html, /<b>The spec is complete<\/b>[\s\S]{0,200}>11 of 11</);
  assert.match(html, /0 of 1 lines that say it another way were found/);
  assert.match(html, /placeholder="C1: the words your sector uses; more words"/);
  assert.match(html, /<link rel="canonical" href="https:\/\/example.org\/kitchen\/">/);
  assert.ok(html.includes('<script type="application/json" id="data">'));
  assert.ok(html.includes('<script type="application/json" id="cubes">'));
});

test('the page keeps what was proved only when asked, and says where', () => {
  const html = body(made.product.files['index.html']);
  assert.match(html, /<h4>Ask the files, and keep what you proved<\/h4>\n<p class="note">One record for each kitchen, in this browser, shared by every tool on this site\. Saved only when you press Save or Keep\.<\/p>\n<div id="record"><\/div>/);
  assert.match(html, /until you delete it/);
  assert.doesNotMatch(html, /no database/);
  assert.match(html, /<b>Keep<\/b><span>the record: [^<]*<\/span> <a class="tag off" href="https:\/\/github\.com\/sjgant80-hub\/assertion-store">/);
  assert.match(made.product.files['README.md'], /one record for each kitchen, to look up later/);
});

test('reworded evidence is shown red below the bar, gold at it, and unmeasured with no lines', () => {
  const at = (total, caught) => page(small(), { ...made.mint, paraphrase: { total, caught } });
  assert.match(at(10, 7), /class="srow red"><span class="d">R/);
  assert.match(at(10, 7), /7 of 10 lines that say it another way were found \(70%\)/);
  assert.match(at(10, 7), /<span class="tag rd">red</);
  assert.match(at(10, 10 * PARAPHRASE_BAR), /class="srow gold"><span class="d">R/);
  assert.match(at(10, 8), /<span class="tag gd">2 missed</);
  assert.match(at(0, 0), /unmeasured/);
  assert.match(page(small(), { ...made.mint, gates: undefined }), /0 of 0/);
});

test('a quote the source does not hold is not shown as found', () => {
  const s = clean(small());
  s.obligations[1].cite.quote = ['not in the source'];
  const c = cites(s, setOf(s));
  assert.deepEqual(Object.keys(c.items), ['cleaning', 'fridge']);
});

test('the offline copy handles only its own folder, and the side files name the product', () => {
  const out = made.product.files;
  assert.match(out['sw.js'], /const CACHE = 'kitchen-check-[0-9a-f]{12}';/);
  assert.match(out['sw.js'], /if \(e\.request\.method !== 'GET' \|\| !e\.request\.url\.startsWith\(self\.registration\.scope\)\) return;/);
  assert.match(out['sw.js'], /k\.startsWith\('kitchen-check-'\) && k !== CACHE/);
  assert.match(out['sw.js'], /\.then\(\(m\) => m \|\| caches\.match\('\.\/index\.html'\)\)/);
  assert.equal(JSON.parse(out['manifest.webmanifest']).name, 'Kitchen Check');
  assert.match(out['README.md'], /^# Kitchen Check\n\n\*\*Live: https:\/\/example\.org\/kitchen\/\*\*/);
  assert.match(out['README.md'], /1\. Load your files\.\n2\. Read each answer\./);
  assert.match(out['README.md'], /- The spec is complete: 11 of 11/);
  for (const c of CREDITS) assert.ok(out['README.md'].includes(c));
  assert.ok(out['sitemap.xml'].includes('<loc>https://example.org/kitchen/</loc>'));
  assert.equal(JSON.parse(out['spec.json']).slug, 'kitchen-check');
  const bare = productFiles({ spec: { ...clean(small()), url: '' }, set: setOf(small()), mint: made.mint, cubes, assets: assets(root()), html: 'x' }, 'f'.repeat(64));
  assert.equal(bare['sitemap.xml'], undefined);
  assert.ok(!bare['README.md'].includes('Live:'));
});

test('hostile words in a spec stay words on the page', () => {
  const s = small();
  const bad = '<img src=x onerror=alert(1)>"\'</script><!--';
  s.name = bad; s.headline = bad; s.line = bad; s.eyebrow = bad; s.user = bad;
  s.subject = { one: bad, many: bad, who: bad, names: bad };
  s.groups[0].name = bad;
  s.sources[0].title = bad; s.sources[0].licence = bad;
  for (const o of s.obligations) { o.title = bad; o.ref = bad; o.obligation = bad; o.ask = bad; o.cite.label = bad; o.anchors = [bad]; o.proves = [bad]; }
  s.roles = [{ role: bad, gets: bad }];
  s.limits = [bad, bad, bad];
  s.start = [bad, bad];
  const html = page(s);
  assert.ok(!html.includes('<img src=x'), 'markup from the spec is on the page');
  assert.equal((html.match(/<\/script>/g) || []).length, (page(small()).match(/<\/script>/g) || []).length);
});

const set = setOf(small());
const results = [
  { id: 'cleaning', status: 'evidenced', ref: 'C1', title: 'Cleaning record', cites: [{ text: '<b>signed</b>', name: 'a"b.txt', page: 1, from: 2, to: 3 }], doubts: [] },
  { id: 'hygiene', status: 'to-a-person', ref: 'C2', title: 'Hygiene certificate', cites: [], doubts: [{ text: 'We do not have it', name: 'c.txt', page: 1, from: 3, to: 3 }] },
  { id: 'fridge', status: 'refused', ref: 'C3', title: 'Fridge temperatures', cites: [], doubts: [] },
];

test('scores count each group, weighted by the weights that are numbers above zero', () => {
  assert.deepEqual(scoresOf(results, set, { main: 1 }), { groups: [{ id: 'main', name: 'Main rules', total: 3, evidenced: 1 }], evidenced: 1, total: 3, weighted: 1 / 3 });
  for (const w of [0, -1, 'x', NaN]) assert.equal(scoresOf(results, set, { main: w }).weighted, null);
  const two = { regimes: [...set.regimes, { id: 'empty', name: 'E' }, { id: 'more', name: 'M' }], rows: [...set.rows, { id: 'fourth', regime: 'more' }] };
  const s = scoresOf([...results, { id: 'fourth', status: 'evidenced' }], two, { main: 3, more: 1 });
  assert.deepEqual(s.groups.map((g) => g.id), ['main', 'more']);
  assert.equal(s.weighted, (3 * (1 / 3) + 1) / 4);
  assert.deepEqual([s.evidenced, s.total], [2, 4]);
});

test('the questions file keeps every cell as text', () => {
  const csv = questionsCsv([
    { supplier: '=cmd', ref: '+1', title: '-2', status: 'refused', question: '@x "quoted", with commas\nand lines' },
    { supplier: '\ttab', ref: '\rcr', title: 'plain', status: 'to-a-person', question: null },
    { supplier: 'ok', ref: 5, title: 't', status: 'odd', question: 'q' },
  ]);
  const lines = csv.split('\r\n');
  assert.equal(lines[0], 'Supplier,Reference,Obligation,Answer,Question to ask');
  assert.equal(lines[1], "'=cmd,'+1,'-2,Refused,\"'@x \"\"quoted\"\", with commas\nand lines\"");
  assert.match(csv, /'\ttab,"'\rcr",plain,For a person,\r\n/);
  assert.match(csv, /ok,5,t,odd,q\r\n$/);
});

test('the summary quotes each line, names the gaps and keeps markup as text', () => {
  const html = summaryHtml({ spec: clean(small()), set, bids: [{ name: '<i>Cafe</i>', results, decisions: { fridge: { action: 'acknowledge', note: '<u>n</u>' }, hygiene: { action: 'defer', note: '' } }, head: 'abc' }, { name: 'Two', results: [], decisions: {} }], reviewer: 'Ada', at: '2026-12-23', weights: {} });
  assert.ok(!/<i>Cafe|<b>signed|<u>n/.test(html));
  assert.match(html, /<q>&lt;b&gt;signed&lt;\/b&gt;<\/q><br><small>a&quot;b\.txt · page 1 · line 2–3<\/small>/);
  assert.match(html, /<li class="doubt"><q>We do not have it<\/q><br><small>c\.txt · page 1 · line 3 · for a person/);
  assert.match(html, /No line found\. Ask: Please send the fridge temperatures\./);
  assert.match(html, /Reviewer: acknowledge · &lt;u&gt;n&lt;\/u&gt;/);
  assert.match(html, /Reviewer: defer<\/small>/);
  assert.match(html, /1 of 3 obligations evidenced · weighted 33%/);
  assert.match(html, /Receipt abc/);
  assert.match(html, /Receipt not exported/);
  assert.match(html, /not run/);
  assert.match(html, /a kitchen's own records/);
  assert.match(html, /<td>Evidenced<\/td>/);
  assert.match(html, /Reviewer: Ada · 2026-12-23<br>/);
  assert.match(html, /read from their sources on 2026-12-23\./);
  assert.match(summaryHtml({ spec: {}, set: {}, bids: [] }), /Reviewer: not signed/);
});

test('the readers’ download and the record’s limit, as the product states them, are what the code says', () => {
  const html = body(made.product.files['index.html']), code = readFileSync(new URL('../vendor/store/coordinator/readers.js', import.meta.url), 'utf8');
  const parts = [...code.matchAll(/"url":"([^"]+)","bytes":(\d+)/g)].filter(([, url]) => !url.endsWith('reader_int8.onnx')), bytes = parts.reduce((n, [, , b]) => n + Number(b), 0);
  assert.equal(parts.length, 8); assert.ok(html.includes(`The readers are downloaded once from this site, ${Math.round(bytes / 1e6)} MB, and run on this computer`)); assert.ok(html.includes(`It holds ${LIMIT.entries.toLocaleString('en-GB')} lines`));
});
