// page.mjs — writes the Foundry's own page: one self-contained HTML file on the house standard with the spec console
// first. Pure: the same inputs give the same bytes, so CI can rebuild the committed page and compare.
//   foundryHtml({ cubes, modules, assets, css, specs, built, record, vendor }) → string
//   sideFiles({ sha, checked }) → { 'sw.js', 'manifest.webmanifest', 'icon.svg', 'llms.txt', 'robots.txt', 'sitemap.xml', 'catalog.md', '.nojekyll' }
import { CREDITS, esc, expander, ps, ICON, PUBLISHER, FOUNDRY_URL, bootstrap as starter } from '../product/page.mjs';
import { locked } from '../vendor/store/page/lock.mjs';

export const TITLE = 'Sovereign Foundry · A spec in. A proven product out.';
export const LINE = 'Write or load the rules of a field. The Foundry assembles proven cubes, attacks the result with planted bugs, and hands you a one-file product, or names what is missing.';
const REPO = 'https://github.com/sjgant80-hub/sovereign-foundry';
const json = (x) => JSON.stringify(x).replace(/</g, '\\u003c');
const iconHref = () => `data:image/svg+xml,${encodeURIComponent(ICON)}`;
const gate = (mint, id) => mint.gates.find((g) => g.id === id) || { total: 0, passed: 0 };
const sum = (mint) => mint.gates.reduce((n, g) => n + g.total, 0);
const planted = (mint) => gate(mint, 'code').total + gate(mint, 'words').total;

const FAQ = [
  ['What do I need to write a spec?', 'The words of your rules, the words real records use to show them, and a few sample files with the answers each must get.'],
  ['What if my spec cannot make a product that passes?', 'No product is written. The Foundry names the gate, the obligation and the fix, and opens that field.'],
  ['Is anything uploaded?', 'No. The build, the gates and the product run in your browser.'],
  ['Can I check a product somebody gave me?', 'Yes. Load it under Check a product: it is rebuilt from its spec and compared byte for byte.'],
  ['Can I build without this page?', 'Yes. The command line builder in the repository gives the same bytes from the same spec.'],
];
const GLOSSARY = [
  ['Spec', 'One file naming a field\'s sources, obligations, evidence words, planted lines, sample files and their answers.'],
  ['Obligation', 'One thing that must be shown, quoted word for word from its source.'],
  ['Evidence word', 'The words a real record would use to show an obligation.'],
  ['Planted line', 'A line written into the spec that the product must count, proving an evidence word works.'],
  ['Planted bug', 'A deliberate fault put into the deciding code. The gate passes only if its proof notices every one.'],
  ['Cube', 'A proven part, vendored byte for byte and pinned by hash.'],
  ['Gate', 'A test a product must pass before the Foundry will write it.'],
  ['Receipt', 'A hash chain naming the spec, every cube, every gate count and the product.'],
  ['Refusal', 'The answer when no line in the files shows an obligation.'],
];

const PARTS = [
  ['Read', 'docdec, the estate\'s own PDF reader, with text, email, HTML and CSV', 'sovereign-law'],
  ['Word', 'Word files, read from their own zip by the workbench\'s reader', 'sovereign-workbench'],
  ['Decide', 'the cite-or-refuse kernel: a quoted line with its page and line, a refusal, or a person', 'sovereign-law'],
  ['Arrange', 'one question per obligation, sign-off, the evidence pack and its check', 'sovereign-compliance'],
  ['Show', 'the data-driven matrix: obligation, source, what is checked, proof', 'sovereign-law'],
  ['Keep', 'the record: proved lines a person saves, one book for each company, each read back from its page', 'assertion-store'],
  ['Strict', 'a line that denies, only asks or is a heading is never counted as evidence', 'sovereign-foundry'],
  ['Prove', 'the proof battery, planted bugs and hostile input, with witness\'s operators', 'witness'],
  ['Look', 'the house kit and its ship gate', 'house-standard'],
];

const jsonLd = () => json({
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'SoftwareApplication', name: 'Sovereign Foundry', description: LINE, url: FOUNDRY_URL, applicationCategory: 'DeveloperApplication', operatingSystem: 'Web browser', isAccessibleForFree: true, publisher: { '@type': 'Organization', name: PUBLISHER, url: 'https://ai-nativesolutions.com/' } },
    { '@type': 'FAQPage', mainEntity: FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
    { '@type': 'DefinedTermSet', name: 'Sovereign Foundry: terms', hasDefinedTerm: GLOSSARY.map(([name, description]) => ({ '@type': 'DefinedTerm', name, description })) },
  ],
});

function stats(built) {
  const m = built.procurement.mint;
  return `<div class="stats">
<div class="stat"><div class="n">${planted(m)}/${planted(m)}</div><p class="lab"><b>planted bugs caught</b> before the procurement product was allowed to exist</p><a class="src" href="#proof">see the gate</a></div>
<div class="stat"><div class="n">${sum(m).toLocaleString('en-GB')}</div><p class="lab"><b>checks passed</b> by that build, from the quoted words to the page</p><a class="src" href="#proof">see each one</a></div>
<div class="stat"><div class="n">0</div><p class="lab"><b>files uploaded.</b> The Foundry and its products run in your browser</p><a class="src" href="#how">how it works</a></div>
</div>`;
}

function proofRows(mint) {
  const row = (d, cls, name, note, tag, word) => `<div class="srow${cls ? ` ${cls}` : ''}"><span class="d">${d}</span><span class="nm"><b>${esc(name)}</b><span>${esc(note)}</span> <span class="tag ${tag}">${esc(word)}</span></span></div>`;
  const notes = {
    contract: 'every obligation has a source, a quote, evidence words and planted lines',
    sources: 'each quote is found in its source; a changed word is not',
    proof: 'planted lines counted, denials refused, samples answered as stated, tampering caught, saved lines read back',
    words: 'drop any one evidence word and a planted line stops counting',
    code: 'each fault changed the deciding code, and the proof noticed',
    fuzz: 'broken, huge and poisoned input on every surface',
    integrity: 'each vendored file is the committed file of its public repository',
    page: 'the house standard, both credits, a way in and a way out',
  };
  const rows = mint.gates.map((g, i) => row(`G${i + 1}`, '', g.name, notes[g.id] || '', 'cy', `${g.passed} of ${g.total}`));
  const p = mint.paraphrase;
  if (p.total) rows.push(row('R', p.caught / p.total < 0.8 ? 'red' : 'gold', 'Reworded evidence', `${p.caught} of ${p.total} lines that say it another way were found; the bar is 80%. Evidence is matched on words, so a missed line shows as a refusal.`, p.caught / p.total < 0.8 ? 'rd' : 'gd', p.caught / p.total < 0.8 ? 'red' : 'measured'));
  return `<div class="stack">\n${rows.join('\n')}\n</div>`;
}

const flowWide = `<svg class="flow wideonly" viewBox="0 0 1040 240" role="img" aria-label="A spec goes into the Foundry, the vendored cubes are assembled, eight gates run, and out comes a product with its receipt, or a list of what is missing">
<rect x="4" y="88" width="176" height="84" rx="12"/><text x="92" y="124" text-anchor="middle">Your spec</text><text class="s" x="92" y="146" text-anchor="middle">rules, words, samples</text>
<path d="M180 130h42"/><rect x="222" y="88" width="188" height="84" rx="12"/><text x="316" y="124" text-anchor="middle">Assemble</text><text class="s" x="316" y="146" text-anchor="middle">pinned cubes only</text>
<path d="M410 130h42"/><rect class="hot" x="452" y="60" width="200" height="140" rx="14"/><text x="552" y="100" text-anchor="middle">Eight gates</text><text class="s" x="552" y="124" text-anchor="middle">quotes · proof · words</text><text class="s" x="552" y="142" text-anchor="middle">planted bugs · hostile</text><text class="s" x="552" y="160" text-anchor="middle">input · pins · page</text>
<path d="M652 110c40 0 30-60 70-60h24"/><rect class="hot" x="746" y="14" width="290" height="76" rx="12"/><text x="891" y="46" text-anchor="middle">One file: your product</text><text class="s" x="891" y="68" text-anchor="middle">with its receipt, offline</text>
<path d="M652 150c40 0 30 60 70 60h24"/><rect x="746" y="170" width="290" height="62" rx="12"/><text x="891" y="197" text-anchor="middle">Or no product</text><text class="s" x="891" y="217" text-anchor="middle">each missing thing, named</text>
</svg>`;
const flowTall = `<svg class="flow tall" viewBox="0 0 340 440" role="img" aria-label="Spec, assemble, eight gates, then a product or a list of what is missing">
<rect x="70" y="6" width="200" height="62" rx="12"/><text x="170" y="33" text-anchor="middle">Your spec</text><text class="s" x="170" y="52" text-anchor="middle">rules, words, samples</text>
<path d="M170 68v28"/><rect x="70" y="96" width="200" height="62" rx="12"/><text x="170" y="123" text-anchor="middle">Assemble</text><text class="s" x="170" y="142" text-anchor="middle">pinned cubes only</text>
<path d="M170 158v28"/><rect class="hot" x="70" y="186" width="200" height="62" rx="12"/><text x="170" y="213" text-anchor="middle">Eight gates</text><text class="s" x="170" y="232" text-anchor="middle">pass, or name the gap</text>
<path d="M170 248v30M170 262c-86 0-84 20-84 40M170 262c86 0 84 20 84 40"/>
<rect class="hot" x="6" y="302" width="160" height="70" rx="12"/><text x="86" y="332" text-anchor="middle">Product</text><text class="s" x="86" y="354" text-anchor="middle">one file, receipt</text>
<rect x="174" y="302" width="160" height="70" rx="12"/><text x="254" y="332" text-anchor="middle">Refused</text><text class="s" x="254" y="354" text-anchor="middle">what to fix</text>
</svg>`;

function parts(vendor) {
  const pin = Object.fromEntries(vendor.cubes.map((c) => [c.repo.split('/')[1], c.commit]));
  return `<div class="stack">${PARTS.map(([a, b, r]) => `<div class="srow"><span class="d">${a.slice(0, 1)}</span><span class="nm"><b>${a}</b><span>${esc(b)}</span> <a class="tag off" href="https://github.com/sjgant80-hub/${r}">${r}${pin[r] ? ` @ ${pin[r]}` : ''}</a></span></div>`).join('')}</div>`;
}

function brochure(built) {
  const p = built.procurement.mint.paraphrase;
  const roles = [
    ['the chief executive', 'Any rules your organisation must show it meets can become a tool your teams own. A new field is a spec file, not a software project.'],
    ['the finance chief', 'No licence fee and no per-seat charge: each product is one MIT file you own and keep. Work the cost of your next one in the calculator.'],
    ['the operations chief', 'The people who know the rules write the spec in a form. The Foundry names the exact obligation, word or sample that is missing, and opens it.'],
    ['technology and security', 'Builds run in the browser or on the command line with identical bytes. Vendored kernels are pinned by hash and checked at every build.'],
    ['the teams who check', 'Load the files, read the quoted line, sign. A refusal comes with the question to send back.'],
  ];
  const general = [
    ['Security and data protection', ps('The Foundry and its products run in the browser. Files are read in memory and never sent anywhere.', 'The browser itself holds this page and every product to that: it refuses every request to an outside address and every script a page was not published with.', 'There is no server, no account and no model call. The preview runs in a sandboxed frame.', 'A product loads nothing from another site, so your data stays with you as its only processor.')],
    ['Deployment and roll-out', ps('Use this page, or save it and open it from disk. It works offline once opened.', 'Start with one field: write the spec with the person who owns the rules, check it on last quarter\'s files, then hand the built file to the team.')],
    ['Support and ownership', ps(`MIT licensed by ${PUBLISHER}: yours to keep, change and host.`, `The source, specs and cubes are public and pinned by hash. Questions and fixes go through <a href="${REPO}">the repository</a> or <a href="https://ai-nativesolutions.com/">ai-nativesolutions.com</a>.`)],
    ['Risks, answered straight', ps(`A record that says it another way is missed and shows as a refusal (${p.caught} of ${p.total} reworded procurement lines were found). Add the words your sector uses.`, 'A scanned page is flagged as unread.', 'The gate proves a product does what its spec says. The spec\'s author answers for what the law means.')],
    ['Against what you pay now', ps('A per-seat tool charges each user and keeps your records on its servers.', 'A bespoke build is a software project for each field, and drifts when the rules change.', 'A cloud model sends files out, bills each use, and may answer differently next time.', 'A Foundry product is one file on your machine: the same answer every run, with no charge per seat or per use and no cloud bill.')],
    ['The case for the board', ps('Every answer is a quoted line, a refusal or a referral, so it can be checked by anyone.', 'Nothing leaves the building. There is no licence fee. A product exists only after its own gate passes.', 'Rebuild it and compare the bytes: anyone can confirm it is the product the spec makes.')],
  ];
  return `${roles.map(([r, t]) => expander(`For ${r}`, ps(t))).join('')}${general.map(([s, b]) => expander(s, b)).join('')}`;
}

const calculator = () => `<div class="glass no-print"><h3>What a new checking tool costs you</h3><p class="hint">Your figures, computed here. Nothing is stored or sent.</p>
<div class="calc">
<label>Developer days to build one by hand<input id="c-days" type="number" min="0" value="20"></label>
<label>Days to write its spec<input id="c-spec" type="number" min="0" value="3"></label>
<label>Loaded cost per day (£)<input id="c-rate" type="number" min="0" value="500"></label>
<label>Fields you need it for<input id="c-fields" type="number" min="1" value="3"></label>
<label>Tools you pay for now, in a year (£)<input id="c-now" type="number" min="0" value="0"></label>
</div>
<p class="calc-out" id="c-out"></p></div>`;

const method = () => expander('The method, in full', [
  '<h4>The spec</h4>', ps('Sources with their words; obligations quoted from them; evidence words; lines that must count; sample files with the answer each obligation must get; roles, limits and first steps.'),
  '<h4>Assembly</h4>', ps('The vendored cubes are loaded from their own source text: the reader, the cite-or-refuse kernel, the evidence adapter, the matrix, the record, the house kit. None is rewritten.'),
  '<h4>The eight gates</h4>', ps('The spec is complete. Every quote is in its source. The proof battery passes. Every evidence word is proven. Planted bugs are all caught. Hostile input breaks nothing. Every cube matches its pin. The page meets the house standard.'),
  '<h4>Reproducible</h4>', ps('No clock and no randomness. The same spec and cubes give the same bytes, and a hash chain records the spec, every cube, every count and the product.'),
].join(''));

const faq = () => expander('Questions and answers', FAQ.map(([q, a]) => `<h4>${esc(q)}</h4><p>${esc(a)}</p>`).join(''));
const glossary = () => expander('Terms', GLOSSARY.map(([t, d]) => `<p><b>${esc(t)}.</b> ${esc(d)}</p>`).join(''));
const limits = (built) => {
  const p = built.procurement.mint.paraphrase;
  return expander('What it does not do', ps(
    'It builds one kind of product: a cite-or-refuse checking console over a set of obligations.',
    `Evidence is matched on words. Reworded evidence is missed and shows as a refusal: ${p.caught} of ${p.total} reworded procurement lines were found.`,
    'A scanned or image-only page is flagged as unread, never guessed.',
    'The gate proves a product does what its spec says. The spec\'s author answers for what the law means.'));
};

const bootstrap = (loader) => `${loader}
const $ = (id) => document.getElementById(id);
const pick = (id) => JSON.parse($(id).textContent);
const cubes = pick('cubes'), modules = pick('modules');
load({ ...cubes, ...modules }, ['foundry/boot.mjs'])
  .then((got) => got.modules.get('foundry/boot.mjs').start({ document, cubes, specs: pick('specs'), record: pick('record') }))
  .catch((e) => { const el = $('status'); if (el) el.textContent = 'This page could not start: ' + e.message; });
`;

export function foundryHtml({ cubes, modules, assets, css, specs, built, record, vendor }) {
  const sorted = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));
  const proc = specs.procurement, risk = specs['site-risk'];
  // the lock goes on last. The product shown in the preview is held to it as well as to its own, so its one script is named here too
  return locked(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(TITLE)}</title>
<meta name="description" content="${esc(LINE)}">
<meta name="theme-color" content="#02070c">
<meta property="og:title" content="${esc(TITLE)}">
<meta property="og:description" content="${esc(LINE)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${FOUNDRY_URL}">
<link rel="canonical" href="${FOUNDRY_URL}">
<link rel="icon" type="image/svg+xml" href="${iconHref()}">
<script type="application/ld+json">${jsonLd()}</script>
<style id="house">${assets.house}</style>
<style id="product">${assets.product}</style>
<style id="foundry-css">${css}</style>
</head>
<body>
<header class="hero" id="top">
<canvas id="crystal" role="img" aria-label="A crystal of 32 faces. Each lit face is an obligation of the spec in the editor."></canvas>
<div class="hero-shade"></div>
<div class="wrap wide">
<p class="eyebrow">${PUBLISHER} · Sovereign Foundry</p>
<h1>A spec in. A proven product out.</h1>
<p class="sub">${esc(LINE)}</p>
</div>
</header>
<main>
<section class="pad first" id="foundry">
<div class="wrap wide">
<div class="glass">
<div class="tabs" role="tablist" aria-label="Foundry">
<button class="tab" id="tab-write" role="tab" aria-selected="true" aria-controls="panel-write" type="button">Build a product</button>
<button class="tab" id="tab-json" role="tab" aria-selected="false" aria-controls="panel-json" type="button">Spec file</button>
<button class="tab" id="tab-check" role="tab" aria-selected="false" aria-controls="panel-check" type="button">Check a product</button>
</div>
<div id="panel-write" role="tabpanel" aria-labelledby="tab-write">
<div class="act-row starts"><span class="lbl">Start from</span>
<button class="mini" data-preset="procurement" type="button">Procurement</button>
<button class="mini" data-preset="site-risk" type="button">Site risk</button>
<button class="mini" data-preset="blank" type="button">Empty</button>
<label class="mini file-btn">Load a spec file<input type="file" id="spec-file" accept=".json,application/json"></label>
<button class="mini" id="save-spec" data-export="spec" type="button">Save spec</button>
</div>
<p class="note" id="draft-note" aria-live="polite"></p>
<div class="build-bar">
<button class="btn primary" id="build" type="button">Build the product</button>
<div id="status" class="status" aria-live="polite">Starting…</div>
</div>
<ol class="gates" id="gates" hidden></ol>
<div id="outcome" aria-live="polite"></div>
<div id="result" hidden>
<div class="act-row">
<button class="btn primary" id="get-product" data-export="product" type="button">Download the product</button>
<button class="btn ghost" id="get-zip" data-export="zip" type="button">Download everything (ZIP)</button>
<button class="btn ghost" id="get-receipt" data-export="receipt" type="button">Download the receipt</button>
<button class="btn ghost" id="open-product" type="button">Open it full screen</button>
</div>
<iframe id="preview" title="The product, running" sandbox="allow-scripts allow-downloads allow-popups allow-forms"></iframe>
</div>
<div id="editor" class="editor"></div>
</div>
<div id="panel-json" role="tabpanel" aria-labelledby="tab-json" hidden>
<p class="hint">The whole spec as text. Paste one in, or copy this one.</p>
<textarea id="json" aria-label="The spec as JSON" rows="18" spellcheck="false"></textarea>
<div class="act-row"><button class="btn primary" id="json-apply" type="button">Use this spec</button><button class="btn ghost" id="json-copy" type="button">Copy</button></div>
<p class="note" id="json-note" aria-live="polite"></p>
</div>
<div id="panel-check" role="tabpanel" aria-labelledby="tab-check" hidden>
<p class="hint">Load a product page, and its receipt if you have it. It is rebuilt here from its spec and compared byte for byte.</p>
<label class="drop">Choose the product's .html and its receipt .json<input type="file" id="check-files" multiple accept=".html,.htm,.json"></label>
<div class="files" id="check-list"></div>
<label class="check"><input type="checkbox" id="check-own"> compare with the spec in the editor instead of the one inside the file</label>
<div class="act-row"><button class="btn primary" id="check-run" type="button">Check it</button></div>
<ol class="gates" id="check-gates" hidden></ol>
<div id="check-out" aria-live="polite"></div>
</div>
</div>
</div>
</section>

<section class="pad alt" id="numbers">
<div class="wrap">
<p class="kline">What stands behind it</p>
<h2 class="claim">No product until <em>its own gate passes.</em></h2>
${stats(built)}
</div>
</section>

<section class="pad" id="how">
<div class="wrap">
<p class="kline">How it works</p>
<h2 class="claim">From the words of a rule to a working tool.</h2>
${flowWide}
${flowTall}
<ol class="steps">
<li>Write or load a spec: each obligation quoted from its source, the words that show it, a line that must count, and sample files with their answers.</li>
<li>Build. The pinned cubes are assembled in your tab and the eight gates run.</li>
<li>Fix what it names. Every refusal opens the field at fault.</li>
<li>Download one file. Put it on a laptop, an intranet or any static host.</li>
</ol>
</div>
</section>

<section class="pad alt" id="proof">
<div class="wrap">
<p class="kline">Proof</p>
<h2 class="claim">Procurement, minted from a spec.</h2>
<p class="lede">Buying AI for the public sector: provenance, deployment choice and provable evaluation. ${proc.obligations.length} obligations quoted from ${proc.sources.length} public sources.</p>
<div class="act-row"><a class="btn primary" href="${esc(record.url)}">Open the product</a><button class="btn ghost" id="rebuild" type="button">Rebuild it here and compare</button></div>
<ol class="gates" id="rebuild-gates" hidden></ol>
<div id="rebuild-out" aria-live="polite"></div>
${proofRows(built.procurement.mint)}
<p class="lede">A second field with no code change: site risk, ${risk.obligations.length} obligations from ${risk.sources.length} UK laws, ${planted(built['site-risk'].mint)} planted bugs caught. Choose it above and build it.</p>
</div>
</section>

<section class="pad" id="blueprint">
<div class="wrap">
<p class="kline">The blueprint</p>
<h2 class="claim">Cubes that were already proven.</h2>
<p class="lede">The Foundry rebuilds nothing. It wires the estate's proven parts to your spec and tests the result.</p>
${parts(vendor)}
</div>
</section>

<section class="pad alt" id="adopt">
<div class="wrap">
<p class="kline">Adoption</p>
<h2 class="claim">What it does for your organisation.</h2>
${brochure(built)}
${calculator()}
</div>
</section>

<section class="pad" id="about">
<div class="wrap">
<p class="kline">The paper, the limits, the credits</p>
<h2 class="claim">How it decides, and where it stops.</h2>
${method()}
${faq()}
${glossary()}
${limits(built)}
<div class="about">
<p><b>Sovereign Foundry</b> builds checking products from a spec, out of the estate's proven cubes. Publisher: ${PUBLISHER}.</p>
<p>${CREDITS[0]}</p>
<p>${CREDITS[1]}</p>
</div>
</div>
</section>
</main>
<footer>
<div class="wrap">
<div class="frow"><div class="brand">Sovereign Foundry</div><div class="taglist"><span>${PUBLISHER}</span> · MIT · runs on your machine</div></div>
<p class="fnote">${CREDITS[0]}</p>
<p class="fnote">${CREDITS[1]}</p>
<p class="fnote"><a href="${REPO}">source</a> · <a href="${esc(record.url)}">procurement</a> · <a href="system/">The Unified System</a> · <a href="https://ai-nativesolutions.com/">ai-nativesolutions.com</a></p>
</div>
</footer>
<script type="application/json" id="cubes">${json(sorted(cubes))}</script>
<script type="application/json" id="modules">${json(sorted(modules))}</script>
<script type="application/json" id="specs">${json(specs)}</script>
<script type="application/json" id="record">${json(record)}</script>
<script type="module">${bootstrap(cubes['src/loader.mjs'])}</script>
</body>
</html>
`, { frames: ['blob:'], also: [starter(cubes['src/loader.mjs'])] });
}

export function sideFiles({ sha, checked }) {
  return {
    'sw.js': `// offline copy of the Foundry: the page is cached on the first visit and served from the cache when the network is away.
// Only requests inside this page's own folder are handled, so a product rebuilt and compared is always fetched fresh.
const CACHE = 'sovereign-foundry-${sha.slice(0, 12)}';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon.svg'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('sovereign-foundry-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request).then((m) => m || caches.match('./index.html'))));
});
`,
    'manifest.webmanifest': `${JSON.stringify({ name: 'Sovereign Foundry', short_name: 'Foundry', description: LINE, start_url: './', scope: './', display: 'standalone', background_color: '#02070c', theme_color: '#02070c', icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' }] }, null, 2)}\n`,
    'icon.svg': `${ICON}\n`,
    'llms.txt': `# Sovereign Foundry

> ${LINE}

- Page: ${FOUNDRY_URL}
- Source: ${REPO}
- The Unified System: ${FOUNDRY_URL}system/
- Runs in the browser; uploads nothing. Same spec and cubes, same bytes, with a hash-chained receipt.

## Questions

${FAQ.map(([q, a]) => `- ${q} ${a}`).join('\n')}

## Credits

${CREDITS.join('\n')}
`,
    'robots.txt': `User-agent: *\nAllow: /\nSitemap: ${FOUNDRY_URL}sitemap.xml\n`,
    'sitemap.xml': `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${FOUNDRY_URL}</loc><lastmod>${esc(checked)}</lastmod></url>\n  <url><loc>${FOUNDRY_URL}system/</loc></url>\n</urlset>\n`,
    'catalog.md': `# Products minted by Sovereign Foundry

- [Sovereign Procurement](https://sjgant80-hub.github.io/sovereign-procurement/): sovereign AI procurement, provenance, deployment choice and provable evaluation.
- Site risk (\`specs/site-risk.json\`): built in the Foundry from 7 UK laws.

${CREDITS.join('\n\n')}
`,
    '.nojekyll': '',
  };
}

export default { TITLE, LINE, foundryHtml, sideFiles };
