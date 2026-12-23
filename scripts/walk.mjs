#!/usr/bin/env node
// walk.mjs — a stranger walks the pages in a real Chrome and presses everything. Two walkers:
//   builder   opens the Foundry cold, writes a spec of their own from nothing through the form, builds it, downloads the
//             product, runs that product on its own files, has the Foundry check it, then loads the shipped specs
//   buyer     a public-sector buyer opens a minted product, loads the worked example, reads answers, signs, exports,
//             verifies the export, re-runs the gate and opens every explainer
// Every failure is listed; the walk exits 1 if there is one. Screenshots go to .scratch/walk/.
//   node scripts/walk.mjs [builder|buyer|all] [--foundry <url or file>] [--product <url or file>]
import { chrome, sleep } from './chrome.mjs';
import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateRawSync, crc32 } from 'node:zlib';
import { root } from './cubes.mjs';

const base = root();
const flag = (n, d) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : d; };
const who = ['builder', 'buyer', 'all'].includes(process.argv[2]) ? process.argv[2] : 'all';
const asUrl = (x) => (/^(https?|file):/.test(x) ? x : pathToFileURL(resolve(x)).href);
const FOUNDRY = asUrl(flag('--foundry', join(base, 'index.html')));
const PRODUCT = asUrl(flag('--product', join(base, '.scratch/proc-out/index.html')));
const SHOTS = join(base, '.scratch/walk');
mkdirSync(SHOTS, { recursive: true });

const failures = [];
const ok = (cond, what, detail = '') => { console.log(`${cond ? 'pass' : 'FAIL'}  ${what}${detail ? ` — ${detail}` : ''}`); if (!cond) failures.push(`${what}${detail ? ` — ${detail}` : ''}`); return cond; };
const q = (s) => JSON.stringify(s);

// a Word file made here, one part: its body, squeezed as Word squeezes it
function docx(paragraphs) {
  const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs.map((p) => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`).join('')}</w:body></w:document>`;
  const name = Buffer.from('word/document.xml'), data = Buffer.from(xml), packed = deflateRawSync(data), sum = crc32(data);
  const local = Buffer.alloc(30), central = Buffer.alloc(46), end = Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8); local.writeUInt32LE(sum, 14); local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10); central.writeUInt32LE(sum, 16); central.writeUInt32LE(packed.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(name.length, 28);
  const body = Buffer.concat([local, name, packed]), dir = Buffer.concat([central, name]);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(body.length, 16);
  return Buffer.concat([body, dir, end]);
}

/** helpers(c) → the ways a walker touches a page: by what a person reads on it */
function helpers(c) {
  const mark = async (expr) => {
    const found = await c.run(`(() => { document.querySelectorAll('[data-walk]').forEach((e) => e.removeAttribute('data-walk')); const e = ${expr}; if (!e) return false; e.setAttribute('data-walk', '1'); return true; })()`);
    if (!found) throw new Error(`not on the page: ${expr}`);
    return '[data-walk="1"]';
  };
  const text = (id) => c.run(`(document.getElementById(${q(id)}) || {}).innerText || ''`);
  const field = (scope, label) => mark(`[...document.querySelector(${q(scope)}).querySelectorAll('label.f')].find((l) => l.firstElementChild.textContent.trim() === ${q(label)})?.querySelector('input,textarea,select')`);
  const fill = async (scope, label, value) => c.type(await field(scope, label), value);
  const choose = async (scope, label, value) => { const s = await field(scope, label); await c.run(`(() => { const e = document.querySelector(${q(s)}); e.value = ${q(value)}; e.dispatchEvent(new Event('change', { bubbles: true })); })()`); };
  // the editor redraws a moment after typing stops: a press waits for that, so it lands where the button is
  const press = async (scope, label) => (await sleep(320), c.click(await mark(`[...document.querySelector(${q(scope)}).querySelectorAll('button')].find((b) => b.textContent.trim() === ${q(label)})`)));
  const open = async (sel) => { if (!(await c.run(`document.querySelector(${q(sel)}).open`))) await c.click(`${sel} > summary`); await sleep(60); };
  return { text, field, fill, choose, press, open, mark };
}

// a missing part must never be written out as a word
async function noStrays(c, name) {
  const strays = await c.run('(document.body.innerText.match(/\\b(null|undefined|NaN)\\b|\\[object \\w+\\]/g) || []).join(" ")');
  ok(strays === '', `${name}: no stray "null", "undefined" or "NaN" on screen`, strays.slice(0, 120));
}

async function problemsOf(c, name) {
  await noStrays(c, name);
  ok(c.problems.length === 0, `${name}: no errors in the console`, c.problems.slice(0, 4).join(' | '));
  const foreign = c.requests.filter((r) => !r.url.startsWith('file:') && !r.url.startsWith('https://sjgant80-hub.github.io/'));
  ok(foreign.length === 0, `${name}: nothing sent to another site`, foreign.slice(0, 3).map((r) => r.url).join(' '));
}

async function builder() {
  console.log('\n— the builder —');
  const c = await chrome({ width: 1366, height: 860 });
  const h = helpers(c);
  try {
    await c.goto(FOUNDRY);
    ok(await c.until('document.documentElement.dataset.ready === "yes"', 60), 'the Foundry starts');
    ok((await h.text('status')).startsWith('Ready to build: 30'), 'the procurement spec is ready to build', await h.text('status'));
    await c.shot(join(SHOTS, 'builder-first.png'));

    // an empty spec: everything missing is named, and naming opens the place
    await c.click('[data-preset="blank"]');
    ok(/to fix before it can build/.test(await h.text('status')), 'an empty spec says what is missing', (await h.text('status')).slice(0, 80));
    await c.click('build');
    ok(await c.until('document.getElementById("outcome").dataset.result === "refused"', 30), 'an empty spec gives no product', (await h.text('outcome')).slice(0, 120).replace(/\n/g, ' '));
    await noStrays(c, 'the refusal of an empty spec');
    await h.press('#outcome', 'Open it');
    await sleep(400);
    ok(await c.run('[...document.querySelectorAll("#editor details.sec")].some((s) => s.open)'), '"Open it" opens the part at fault');

    // write a spec from nothing
    await h.open('#sec-product');
    await h.fill('#sec-product', 'Product name', 'Kitchen Hygiene Check');
    await h.press('#sec-product', 'Make the short name from the name');
    ok((await c.run(`[...document.querySelectorAll('#sec-product input')].some((i) => i.value === 'kitchen-hygiene-check')`)), 'the short name is made from the name');
    await h.fill('#sec-product', 'Headline', 'Show the kitchen is safe.');
    await h.fill('#sec-product', 'One line of what it does', 'Load a kitchen’s records; each duty comes back with its quoted line, or refused.');
    await h.fill('#sec-product', 'Who uses it', 'the manager of a commercial kitchen');
    await h.fill('#sec-product', 'One file set is called', 'kitchen file');
    await h.fill('#sec-product', 'Several are called', 'kitchen files');
    await h.fill('#sec-product', 'Whose files', 'kitchen');

    await h.open('#sec-sources');
    await h.open('#sec-sources [data-key="source-0"]');
    const src = '#sec-sources [data-key="source-0"]';
    await h.fill(src, 'Title', 'House food safety rules');
    await h.fill(src, 'Web address', 'https://www.example.org/house-rules');
    await h.fill(src, 'Its words', 'The food business operator shall ensure that chilled food temperatures are checked and written down each day. The food business operator shall ensure that staff who handle food are trained in food hygiene.');
    await h.press(src, 'Show its sentences');
    await sleep(100);
    ok((await c.run(`document.querySelectorAll('${src} .pick li').length`)) === 2, 'the source is read into its sentences');
    await h.press(`${src} .pick li:nth-child(1)`, '+ obligation');
    await sleep(300);
    const card = (i) => `#sec-obligations [data-key="obligation-${i}"]`;
    ok(/Found word for word/.test(await c.run(`document.querySelector('${card(0)} .found').textContent`)), 'the picked sentence is found word for word');
    await h.fill(card(0), 'Reference', 'K1');
    await h.fill(card(0), 'Title', 'Temperature records');
    await h.fill(card(0), 'What must be met', 'Chilled food temperatures are checked and recorded daily.');
    await h.fill(card(0), 'Question to ask when nothing is found', 'Please send your daily temperature records.');
    await h.fill(card(0), 'Where in the source', 'rule 1');
    await h.fill(card(0), 'Evidence words, one per line', 'temperature log\nfridge temperatures');
    await h.fill(card(0), 'Lines that must count, one per line', 'Our temperature log is signed each morning.\nWe record fridge temperatures twice a day.');
    // a quote that is not in the source is caught as it is typed
    await h.fill(card(0), 'The quoted words', 'chilled food temperatures are checked weekly');
    ok(/Not in the source/.test(await c.run(`document.querySelector('${card(0)} .found').textContent`)), 'a changed quote is flagged as it is typed');
    await h.press(card(0), 'Pick from the source');
    await sleep(100);
    await h.press(`${card(0)} .pick li:nth-child(1)`, 'use');
    ok(/Found word for word/.test(await c.run(`document.querySelector('${card(0)} .found').textContent`)), 'picking from the source fixes it');

    await h.open('#sec-sources');
    await h.open(src);
    if (!(await c.run(`!!document.querySelector('${src} .pick li')`))) await h.press(src, 'Show its sentences');
    await sleep(100);
    await h.press(`${src} .pick li:nth-child(2)`, '+ obligation');
    await sleep(300);
    await h.fill(card(1), 'Reference', 'K2');
    await h.fill(card(1), 'Title', 'Food hygiene training');
    await h.fill(card(1), 'What must be met', 'Staff who handle food are trained in food hygiene.');
    await h.fill(card(1), 'Question to ask when nothing is found', 'Please send the training certificates for your food handlers.');
    await h.fill(card(1), 'Where in the source', 'rule 2');
    await h.fill(card(1), 'Evidence words, one per line', 'hygiene certificate');
    await h.fill(card(1), 'Lines that must count, one per line', 'Every food handler holds a level two hygiene certificate.');

    await h.open('#sec-samples');
    await h.press('#sec-samples', 'Add a sample');
    await sleep(200);
    const bid = '#sec-samples [data-key="bid-0"]';
    await h.open(bid);
    await h.fill(bid, 'Organisation names in these files, one per line', 'Oakfield Kitchen');
    await h.open(`${bid} details.sub`);
    await h.fill(`${bid} details.sub`, 'File name', 'daily-record.txt');
    await h.fill(`${bid} details.sub`, 'Its words', 'Oakfield Kitchen daily record.\nOur temperature log is signed each morning by the chef.\nWe do not yet hold a level two hygiene certificate for every handler.');
    await h.press(bid, 'Add this text as a file');
    await h.press(bid, 'Read this sample now');
    ok(await c.until(`document.querySelector('${bid} table.expect tbody td:nth-child(3)')?.textContent.length > 0`, 30), 'the sample is read in the editor', await c.run(`[...document.querySelectorAll('${bid} table.expect tbody tr')].map((r) => r.children[0].textContent + ': ' + r.children[2].textContent).join(', ')`));
    const expect = async (row, value) => c.run(`(() => { const s = document.querySelectorAll('${bid} table.expect tbody select')[${row}]; s.value = ${q(value)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await expect(0, 'evidenced');
    await expect(1, 'refused');   // a denial: the gate will say a person must judge it

    await h.open('#sec-people');
    await h.fill('#sec-people', 'Who gains, one per line "role: what they get"', 'The kitchen manager: each duty answered with the line, or refused.\nThe owner: a signed record to show an inspector.');

    await sleep(500);
    ok(/^Ready to build: 2 obligations/.test(await h.text('status')), 'the written spec is ready', (await h.text('status')).slice(0, 120));
    // the gate refuses a wrong answer and says why; the refusal opens the sample
    await c.click('build');
    ok(await c.until('document.getElementById("outcome").dataset.result === "refused"', 120), 'a wrong expected answer gives no product', (await h.text('outcome')).slice(0, 300).replace(/\n/g, ' '));
    ok(/a person judges it/.test(await h.text('outcome')), 'the refusal says what to do');
    await noStrays(c, 'the refusal of a wrong answer');
    await h.press('#outcome .refusals li:first-child', 'Open it');
    await sleep(500);
    await expect(1, 'to-a-person');
    await sleep(500);
    ok(/no sample shows a refusal/.test(await c.run('document.getElementById("status").textContent')), 'a spec that never says no is stopped', (await h.text('status')).slice(0, 80));
    await h.open('#sec-samples');
    await h.press('#sec-samples', 'Add a sample');
    await sleep(200);
    const two = '#sec-samples [data-key="bid-1"]';
    await h.open(two);
    await h.fill(two, 'Organisation names in these files, one per line', 'Bridge Street Diner');
    await h.open(`${two} details.sub`);
    await h.fill(`${two} details.sub`, 'File name', 'rota.txt');
    await h.fill(`${two} details.sub`, 'Its words', 'Bridge Street Diner staff rota.\nMonday: two cooks and one washer.');
    await h.press(two, 'Add this text as a file');
    await h.press(two, 'Set the unset to "refused"');
    await sleep(500);
    ok(/^Ready to build: 2 obligations/.test(await h.text('status')), 'ready again with a sample that is refused', (await h.text('status')).slice(0, 120));
    await c.click('build');
    ok(await c.until('document.getElementById("outcome").dataset.result === "product"', 120), 'the written spec becomes a product', (await h.text('outcome')).slice(0, 200).replace(/\n/g, ' '));
    await noStrays(c, 'the built product');
    await sleep(2000);
    await c.shot(join(SHOTS, 'builder-built.png'));

    await c.click('get-product');
    await c.click('get-receipt');
    await c.click('get-zip');
    await c.click('save-spec');
    await sleep(1500);
    const got = readdirSync(c.downloads);
    ok(['kitchen-hygiene-check.html', 'kitchen-hygiene-check-receipt.json', 'kitchen-hygiene-check-product.zip', 'kitchen-hygiene-check.spec.json'].every((f) => got.includes(f)), 'product, receipt, ZIP and spec download', got.join(', '));
    const product = join(c.downloads, 'kitchen-hygiene-check.html'), receipt = join(c.downloads, 'kitchen-hygiene-check-receipt.json'), saved = join(c.downloads, 'kitchen-hygiene-check.spec.json');

    // the downloaded product, opened from disk, on files of its own
    const p = await chrome({ width: 1100, height: 860 });
    try {
      const hp = helpers(p);
      await p.goto(pathToFileURL(product).href);
      ok(await p.until('document.documentElement.dataset.ready === "yes"', 40), 'the downloaded product starts from disk');
      const note = join(c.dir, 'bramble-record.txt');
      writeFileSync(note, 'Bramble Cafe records.\nWe record fridge temperatures twice a day and keep the sheet by the door.\n');
      await p.type('name-1', 'Bramble Cafe');
      await p.files('files-1', [note]);
      await sleep(400);
      await p.click('run');
      ok(await p.until('document.querySelector("table.res")', 30), 'it reads a new file', (await p.run('(document.querySelector(".summary-strip") || {}).innerText || ""')).replace(/\n+/g, ' '));
      const cells = await p.run('[...document.querySelectorAll("[data-cell]")].map((b) => b.dataset.cell + "=" + b.textContent).join(", ")');
      ok(/1:o1=Evidenced|1:o1=✓|Evidenced/.test(cells) && /Refused/.test(cells), 'one duty quoted, one refused', cells);
      await p.shot(join(SHOTS, 'builder-product.png'), true);
      await problemsOf(p, 'the written product');
    } finally { await p.close(); }

    // the Foundry checks that file against the spec inside it, and a tampered copy
    await c.click('tab-check');
    await c.files('check-files', [product, receipt]);
    await c.click('check-run');
    ok(await c.until('document.getElementById("check-out").dataset.match', 120), 'the check finishes');
    const verdict = await h.text('check-out');
    ok(/Byte for byte/.test(verdict) && /names these bytes/.test(verdict), 'the file is genuine and its receipt names it', verdict.replace(/\n+/g, ' ').slice(0, 200));
    const tampered = join(c.dir, 'tampered.html');
    writeFileSync(tampered, readFileSync(product, 'utf8').replace('Show the kitchen is safe.</h1>', 'Show the kitchen is fine.</h1>'));
    await c.run('delete document.getElementById("check-out").dataset.match');
    await c.files('check-files', [tampered]);
    await c.click('check-run');
    ok(await c.until('document.getElementById("check-out").dataset.match === "no"', 120), 'a changed file is caught', (await h.text('check-out')).replace(/\n+/g, ' ').slice(0, 200));
    await c.shot(join(SHOTS, 'builder-check.png'));

    // the saved spec loads back; the JSON tab refuses nonsense
    await c.click('tab-write');
    await c.click('[data-preset="procurement"]');
    await c.click('[data-preset="procurement"]');
    await c.files('spec-file', [saved]);
    await sleep(500);
    ok(/^Ready to build: 2 obligations/.test(await h.text('status')), 'the saved spec loads back', (await h.text('status')).slice(0, 80));
    await c.click('tab-json');
    await c.run('(() => { const t = document.getElementById("json"); t.value = "{not json"; })()');
    await c.click('json-apply');
    ok(/Not applied/.test(await h.text('json-note')), 'bad JSON is refused with its reason', await h.text('json-note'));
    await c.click('tab-write');

    // a reload keeps the draft
    await c.goto(FOUNDRY);
    ok(await c.until('document.documentElement.dataset.ready === "yes"', 60) && /draft/i.test(await h.text('draft-note')) && /2 obligations/.test(await h.text('status')), 'a reload keeps the draft', await h.text('draft-note'));
    await c.click('[data-preset="site-risk"]');
    await c.click('[data-preset="site-risk"]');
    await c.click('build');
    ok(await c.until('document.getElementById("outcome").dataset.result === "product"', 180), 'the site risk spec builds with no code change', (await h.text('outcome')).slice(0, 200).replace(/\n/g, ' '));

    // the published product rebuilt here
    await c.click('rebuild');
    ok(await c.until('document.getElementById("rebuild-out").dataset.match', 240), 'the rebuild finishes');
    ok(await c.run('document.getElementById("rebuild-out").dataset.match !== "no"'), 'the rebuild matches the command line build', (await h.text('rebuild-out')).replace(/\n+/g, ' '));
    await c.click('c-days');
    await c.type('c-days', '40');
    ok(/£60,000/.test(await h.text('c-out')), 'the calculator follows your figures', await h.text('c-out'));

    // every explainer opens and says something; every in-page link lands somewhere
    const empty = await c.run('[...document.querySelectorAll("details.honest")].filter((d) => { d.open = true; return d.innerText.trim().length < 40; }).length');
    ok(empty === 0, 'every explainer opens with its words', `${await c.run('document.querySelectorAll("details.honest").length')} explainers`);
    const lost = await c.run('[...document.querySelectorAll("a[href^=\'#\']")].map((a) => a.getAttribute("href").slice(1)).filter((id) => id && !document.getElementById(id))');
    ok(lost.length === 0, 'every in-page link lands', lost.join(', '));
    await c.shot(join(SHOTS, 'builder-full.png'), true);
    await problemsOf(c, 'the Foundry');
    return { product };
  } finally { await c.close(); }
}

async function phone(url, name) {
  const m = await chrome({ width: 375, height: 812 });
  try {
    await m.goto(url);
    ok(await m.until('document.documentElement.dataset.ready === "yes"', 60), `${name} on a phone: starts`);
    await m.shot(join(SHOTS, `${name}-phone.png`));
    const over = await m.run('document.documentElement.scrollWidth - window.innerWidth');
    ok(over <= 0, `${name} on a phone: no sideways scroll`, `${over}px`);
    if (name === 'foundry') {
      await m.click('build');
      ok(await m.until('document.getElementById("outcome").dataset.result === "product"', 180), 'foundry on a phone: builds');
      await sleep(1500);
      await m.run('document.querySelectorAll("#editor details.sec").forEach((s) => { s.open = true; })');
      await sleep(500);
      const wide = await m.run('document.documentElement.scrollWidth - window.innerWidth');
      ok(wide <= 0, 'foundry on a phone: the open editor does not scroll sideways', `${wide}px`);
      await m.shot(join(SHOTS, 'foundry-phone-editor.png'));
    } else {
      await m.click('example');
      ok(await m.until('document.querySelector("table.res")', 60), `${name} on a phone: reads the example`);
      const wide = await m.run('document.documentElement.scrollWidth - window.innerWidth');
      ok(wide <= 0, `${name} on a phone: results fit`, `${wide}px`);
      await m.shot(join(SHOTS, `${name}-phone-results.png`));
    }
    await problemsOf(m, `${name} on a phone`);
  } finally { await m.close(); }
}

async function buyer() {
  console.log('\n— the public-sector buyer —');
  if (!PRODUCT.startsWith('http') && !existsSync(new URL(PRODUCT))) { ok(false, 'there is a product page to walk', PRODUCT); return; }
  const c = await chrome({ width: 1366, height: 860 });
  const h = helpers(c);
  try {
    await c.goto(PRODUCT);
    ok(await c.until('document.documentElement.dataset.ready === "yes"', 60), 'the product starts');
    await c.shot(join(SHOTS, 'buyer-first.png'));
    await c.click('example');
    ok(await c.until('document.querySelector("table.res")', 60), 'the worked example reads', (await c.run('(document.querySelector(".summary-strip") || {}).innerText || ""')).replace(/\n+/g, ' '));
    const refused = await c.run('(() => { const b = document.querySelector("[data-cell].refused"); return b ? b.dataset.cell : ""; })()');
    await c.click(`[data-cell="${refused}"]`);
    ok(/No line|refused|Refused/i.test(await h.text('detail')), 'a refusal shows the question to send back', (await h.text('detail')).replace(/\n+/g, ' ').slice(0, 160));
    const doubt = await c.run('(() => { const b = document.querySelector("[data-cell].to-a-person"); return b ? b.dataset.cell : ""; })()');
    if (doubt) { await c.click(`[data-cell="${doubt}"]`); ok(/person/i.test(await h.text('detail')), 'a doubtful line goes to a person', (await h.text('detail')).replace(/\n+/g, ' ').slice(0, 160)); }
    const quoted = await c.run('(() => { const b = document.querySelector("[data-cell].evidenced"); return b ? b.dataset.cell : ""; })()');
    await c.click(`[data-cell="${quoted}"]`);
    ok(await c.run('!!document.querySelector("#detail blockquote")'), 'an evidenced answer quotes its line', (await h.text('detail')).replace(/\n+/g, ' ').slice(0, 160));
    await c.type('reviewer', 'A Reviewer');
    await c.click('sign-all');
    for (const id of ['export-zip', 'export-summary', 'export-questions', 'export-packs']) { await c.click(id); await sleep(500); }
    await sleep(800);
    const got = readdirSync(c.downloads);
    ok(got.length >= 4, 'every export downloads', got.join(', '));

    // a supplier of the buyer's own: their name, their files, nothing from the example
    await c.click('clear');
    await sleep(300);
    const bid = await c.run('document.querySelector("#bids [data-bid]").dataset.bid');
    const response = join(c.dir, 'contoso-response.txt'), annex = join(c.dir, 'contoso-annex.docx');
    writeFileSync(response, 'Contoso Analytics - response to the enquiry triage tender\n\nContent is stored and processed in the United Kingdom only.\nAn on-premises edition is available for the whole service.\n');
    writeFileSync(annex, docx(['Contoso Analytics annex', 'The exit plan is Schedule 7 and is tested once a year.', 'All interfaces follow open standards and are documented.']));
    await c.type(`name-${bid}`, 'Contoso Analytics');
    await c.files(`files-${bid}`, [response, annex]);
    await sleep(600);
    await c.click('run');
    ok(await c.until('document.querySelector("table.res")', 30), 'their own files read', (await c.run('(document.querySelector(".summary-strip") || {}).innerText || ""')).replace(/\n+/g, ' '));
    const cellOf = (id) => c.run(`(document.querySelector('[data-cell="${bid}:${id}"]') || {}).textContent || 'missing'`);
    ok(/Evidenced/.test(await cellOf('exit')) && /Evidenced/.test(await cellOf('location')) && /Refused/.test(await cellOf('cyber')), 'their words are quoted and what they never say is refused', `exit ${await cellOf('exit')} · location ${await cellOf('location')} · cyber ${await cellOf('cyber')}`);
    await c.click(`[data-cell="${bid}:exit"]`);
    const detail = await h.text('detail');
    ok(detail.includes('The exit plan is Schedule 7 and is tested once a year.') && detail.includes('contoso-annex.docx'), 'the quote from their Word file names the file', detail.replace(/\n+/g, ' ').slice(0, 200));
    await c.click('sign-all');
    // the example's export is cleared away first: a second download of the same name replaces it
    for (const f of readdirSync(c.downloads)) unlinkSync(join(c.downloads, f));
    await c.click('export-zip');
    await sleep(1500);
    const mine = readdirSync(c.downloads).filter((f) => f.endsWith('.zip'));
    ok(mine.length === 1, 'their own pack downloads', mine.join(', '));
    await c.click('tab-verify');
    await c.files('verify-files', [join(c.downloads, mine[0])]);
    await sleep(400);
    await c.click('verify');
    ok(await c.until('document.querySelector("#verify-out .checks, #verify-out p")', 30), 'their own pack verifies', (await h.text('verify-out')).replace(/\n+/g, ' ').slice(0, 200));
    ok(!/does not|differs|changed|fail/i.test(await h.text('verify-out')), 'and nothing in it is reported wrong', (await h.text('verify-out')).replace(/\n+/g, ' ').slice(0, 200));
    await c.click('verify-clear');
    ok((await h.text('verify-out')) === '' && (await h.text('verify-list')) === '', 'clear empties the loaded files');
    await c.click('tab-check');
    await c.click('rerun');
    ok(await c.until('document.getElementById("rerun-out").dataset.match', 240) && (await c.run('document.getElementById("rerun-out").dataset.match')) === 'yes', 'the gate runs again in the tab and matches', (await h.text('rerun-out')).replace(/\n+/g, ' ').slice(0, 220));
    await c.click('download-mint');
    const empty = await c.run('[...document.querySelectorAll("details.honest, details.mx-group")].filter((d) => { d.open = true; return d.innerText.trim().length < 40; }).length');
    ok(empty === 0, 'every explainer and obligation group opens', `${await c.run('document.querySelectorAll("details.honest, details.mx-group").length')} panels`);
    const lost = await c.run('[...document.querySelectorAll("a[href^=\'#\']")].map((a) => a.getAttribute("href").slice(1)).filter((id) => id && !document.getElementById(id))');
    ok(lost.length === 0, 'every in-page link lands', lost.join(', '));
    await c.shot(join(SHOTS, 'buyer-full.png'), true);
    await problemsOf(c, 'the product');
  } finally { await c.close(); }
}

if (who !== 'buyer') await builder();
if (who !== 'builder') await buyer();
if (who !== 'buyer') await phone(FOUNDRY, 'foundry');
if (who !== 'builder') await phone(PRODUCT, 'product');
console.log(failures.length ? `\n${failures.length} FAILED:\n${failures.map((f) => `  ${f}`).join('\n')}` : '\nthe walk found nothing to fix');
process.exit(failures.length ? 1 : 0);
