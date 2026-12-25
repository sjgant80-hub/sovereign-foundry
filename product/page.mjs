// page.mjs — writes a product's page from its spec, its mint record and its cubes: one self-contained HTML file on the
// house standard, with the working console first. The obligations are rendered here by the matrix engine; the cubes ride
// along as their own source text and are loaded in the browser. No clock, no randomness: the same inputs give the same bytes.
//   pageHtml({ spec, set, mint, cubes, assets }) → string
//   productFiles(input) → { 'index.html', 'spec.json', 'mint.json', 'sw.js', 'manifest.webmanifest', 'icon.svg', 'README.md', 'LICENSE', 'llms.txt', 'robots.txt', 'sitemap.xml', '.nojekyll' }
import { resolve as resolveMatrix, render as renderMatrix, quotesOf } from '../vendor/kernels/matrix/matrix.mjs';
import { holds } from '../src/quotes.mjs';
import { locked } from '../vendor/store/page/lock.mjs';

export const CREDITS = [
  'Powered by the Konomi architecture, created by Thomas Frumkin.',
  'DSI (Distributed Synthetic Intelligence) and GEP by Gary W. Floyd, Lumiea Systems Research Division — ThunderStruck Service LLC.',
];
export const FOUNDRY_URL = 'https://sjgant80-hub.github.io/sovereign-foundry/';
export const PUBLISHER = 'AI Native Solutions';
export const PARAPHRASE_BAR = 0.8;
export const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#02070c"/><path d="M32 8l20 14v20L32 56 12 42V22z" fill="none" stroke="#49e8c8" stroke-width="4"/><path d="M22 33l7 7 14-15" fill="none" stroke="#ffcf6a" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const json = (x) => JSON.stringify(x).replace(/</g, '\\u003c');
const iconHref = () => `data:image/svg+xml,${encodeURIComponent(ICON)}`;
const cap = (s) => String(s).replace(/^./, (c) => c.toUpperCase());
const gate = (mint, id) => (mint.gates || []).find((g) => g.id === id) || { total: 0, passed: 0 };
const sortKeys = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));

/** cites(spec, set) → the verification record the matrix engine reads: each quote found word for word in its source */
export function cites(spec, set) {
  const sources = new Map(spec.sources.map((s) => [s.id, s.text]));
  const items = {};
  for (const [i, o] of spec.obligations.entries()) {
    const row = set.rows[i];
    if (quotesOf(row.cite).every((q) => holds(sources.get(o.cite.source), q))) items[o.id] = { found: true, quotes: quotesOf(row.cite) };
  }
  return { items };
}

const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '0%');

function stats(spec, mint) {
  const code = gate(mint, 'code'), words = gate(mint, 'words');
  return `<div class="stats">
<div class="stat"><div class="n">${spec.obligations.length}</div><p class="lab"><b>obligations</b>, each quoted word for word from its source</p><a class="src" href="#law">read the sources</a></div>
<div class="stat"><div class="n">${code.passed + words.passed}/${code.total + words.total}</div><p class="lab"><b>planted bugs caught</b> before this product was allowed to exist</p><a class="src" href="#proof">see the gate</a></div>
<div class="stat"><div class="n">0</div><p class="lab"><b>files uploaded.</b> The records are read in this tab and go nowhere</p><a class="src" href="#how">how it works</a></div>
</div>`;
}

function gateRows(spec, mint) {
  const g = (id) => gate(mint, id);
  const row = (d, cls, name, note, tag, word) => `<div class="srow${cls ? ` ${cls}` : ''}"><span class="d">${d}</span><span class="nm"><b>${esc(name)}</b><span>${esc(note)}</span> <span class="tag ${tag}">${esc(word)}</span></span></div>`;
  const ok = (d, id, name, note) => row(d, '', name, note, 'cy', `${g(id).passed} of ${g(id).total}`);
  const p = mint.paraphrase || { total: 0, caught: 0 };
  const recall = p.total ? p.caught / p.total : 0;
  const reword = p.total === 0
    ? row('R', 'gold', 'Reworded evidence', 'This spec carries no reworded lines, so recall on other wording is unmeasured.', 'gd', 'unmeasured')
    : row('R', recall < PARAPHRASE_BAR ? 'red' : 'gold', 'Reworded evidence', `${p.caught} of ${p.total} lines that say it another way were found (${pct(p.caught, p.total)}); the bar is ${pct(PARAPHRASE_BAR * 100, 100)}. Evidence is matched on words, so a missed line shows as a refusal, never as a pass.`, recall < PARAPHRASE_BAR ? 'rd' : 'gd', recall < PARAPHRASE_BAR ? 'red' : `${p.total - p.caught} missed`);
  return `<div class="stack">
${ok('G1', 'contract', 'The spec is complete', 'every obligation has a source, a quote, evidence words and a planted line')}
${ok('G2', 'sources', 'Quoted word for word', 'every quote is found in its source; a changed word is not')}
${ok('G3', 'proof', 'The proof battery', 'planted lines counted, negated lines refused, samples answered as stated, tampered packs caught, saved lines read back')}
${ok('G4', 'words', 'Every evidence word proven', 'drop any one and a planted line stops counting')}
${ok('G5', 'code', 'Planted bugs in the decision code', 'each one changed the code that decides what counts, and the proof noticed')}
${ok('G6', 'fuzz', 'Hostile input', 'broken, huge and poisoned inputs, on every surface the console uses')}
${ok('G7', 'integrity', 'Cube bytes equal their pins', 'each vendored file is the committed file of its public repository')}
${ok('G8', 'page', 'The house ship gate', 'the page is built on the house standard, with both credits and a way in and out')}
${reword}
${row('S', 'gold', 'Scanned pages', 'A scanned or image-only page is flagged as unread, and counted as no evidence.', 'gd', 'flagged, not read')}
</div>`;
}

const flowWide = (spec) => `<svg class="flow wideonly" viewBox="0 0 1040 230" role="img" aria-label="Your files are read in the tab, each obligation is asked once, every answer is quoted, refused or sent to a person, you sign, and you export">
<rect x="4" y="70" width="178" height="90" rx="12"/><text x="93" y="108" text-anchor="middle">Your files</text><text class="s" x="93" y="130" text-anchor="middle">PDF · Word · email · text</text>
<path d="M182 115h40"/><rect x="222" y="70" width="178" height="90" rx="12"/><text x="311" y="108" text-anchor="middle">Read in this tab</text><text class="s" x="311" y="130" text-anchor="middle">page and line kept</text>
<path d="M400 115h40"/><rect x="440" y="70" width="178" height="90" rx="12"/><text x="529" y="108" text-anchor="middle">${spec.obligations.length} questions</text><text class="s" x="529" y="130" text-anchor="middle">one per obligation</text>
<path d="M618 115c24 0 20-80 44-80M618 115h44M618 115c24 0 20 80 44 80"/>
<rect class="hot" x="662" y="8" width="160" height="56" rx="12"/><text x="742" y="41" text-anchor="middle">Quoted line</text>
<rect x="662" y="87" width="160" height="56" rx="12"/><text x="742" y="120" text-anchor="middle">Refused</text>
<rect x="662" y="166" width="160" height="56" rx="12"/><text x="742" y="199" text-anchor="middle">For a person</text>
<path d="M822 36c30 0 20 79 50 79M822 115h50M822 194c30 0 20-79 50-79"/>
<rect class="hot" x="872" y="70" width="164" height="90" rx="12"/><text x="954" y="108" text-anchor="middle">You sign</text><text class="s" x="954" y="130" text-anchor="middle">pack + receipt</text>
</svg>`;
const flowTall = (spec) => `<svg class="flow tall" viewBox="0 0 340 470" role="img" aria-label="Files, then questions, then quoted, refused or for a person, then your signature and the export">
<rect x="70" y="6" width="200" height="62" rx="12"/><text x="170" y="33" text-anchor="middle">Your files</text><text class="s" x="170" y="52" text-anchor="middle">read in this tab</text>
<path d="M170 68v30"/><rect x="70" y="98" width="200" height="62" rx="12"/><text x="170" y="125" text-anchor="middle">${spec.obligations.length} questions</text><text class="s" x="170" y="144" text-anchor="middle">one per obligation</text>
<path d="M170 160v34M170 176c-100 0-118 18-118 18M170 176c100 0 118 18 118 18"/>
<rect class="hot" x="4" y="196" width="100" height="56" rx="10"/><text x="54" y="229" text-anchor="middle">Quoted</text>
<rect x="120" y="196" width="100" height="56" rx="10"/><text x="170" y="229" text-anchor="middle">Refused</text>
<rect x="236" y="196" width="100" height="56" rx="10"/><text x="286" y="229" text-anchor="middle">Person</text>
<path d="M54 252c0 30 116 20 116 50M170 252v50M286 252c0 30-116 20-116 50"/>
<rect class="hot" x="70" y="302" width="200" height="62" rx="12"/><text x="170" y="329" text-anchor="middle">You sign</text><text class="s" x="170" y="348" text-anchor="middle">each answer</text>
<path d="M170 364v30"/><rect x="70" y="394" width="200" height="62" rx="12"/><text x="170" y="421" text-anchor="middle">Pack and receipt</text><text class="s" x="170" y="440" text-anchor="middle">anyone can re-run it</text>
</svg>`;

function organs(mint) {
  const rows = [
    ['Read', 'docdec, the estate\'s own PDF reader, with email, HTML, CSV and text', 'sovereign-law'],
    ['Word', 'Word files, read from their own zip by the workbench\'s reader', 'sovereign-workbench'],
    ['Decide', 'the cite-or-refuse kernel: quote with page and line, refuse, or send to a person', 'sovereign-law'],
    ['Arrange', 'one question per obligation, sign-offs, the evidence pack and its check', 'sovereign-compliance'],
    ['Show', 'the data-driven matrix: law, words, what is checked, proof', 'sovereign-law'],
    ['Keep', 'the record: proved lines you save, one book for each company, each read back from its page', 'assertion-store'],
    ['Ask', 'the coordinator: a question goes to the record, a small reader, a deeper one, then you', 'assertion-store'],
    ['Prove', 'witness: planted bugs and hostile inputs', 'witness'],
    ['Look', 'the house kit and its ship gate', 'house-standard'],
  ];
  return `<div class="stack">${rows.map(([a, b, r]) => `<div class="srow"><span class="d">${esc(a.slice(0, 1))}</span><span class="nm"><b>${esc(a)}</b><span>${esc(b)}</span> <a class="tag off" href="https://github.com/sjgant80-hub/${r}">${r}</a></span></div>`).join('')}</div>`;
}

export const expander = (summary, body) => `<details class="honest"><summary>${esc(summary)}</summary><div class="in">${body}</div></details>`;
export const ps = (...lines) => lines.map((l) => `<p>${l}</p>`).join('');

function brochure(spec) {
  const who = esc(spec.subject.who), one = esc(spec.subject.one);
  const roles = spec.roles.map((r) => expander(`For the ${r.role}`, ps(esc(r.gets)))).join('');
  const general = [
    ['Security and data protection', ps('Everything runs in your browser. The files are read in memory and never sent anywhere; the page loads nothing from another site.', 'The browser itself holds the page to this: it refuses every request to an outside address, from the page and from its readers, and every script the page was not published with.', `The records of a ${who} are processed by you alone: the publisher never receives them.`, 'There is no server and no account to breach, and no model call leaves the machine.', 'A line or an answer is kept only when you save it: in this browser, on this computer, until you delete it.')],
    ['Deployment and roll-out', ps('One HTML file. Open it from disk, put it on your intranet or serve it from any static host; it works offline once opened.', 'If you host it yourself, copy the readers’ files from this site’s <code>/privilege/models/</code> to the same place on your server. Without them the question box still answers from the record, finds the nearest lines by words, and leaves the choice to a person.', `Start with one ${one}: load it, read the quoted lines, sign, and keep the pack with it.`)],
    ['Support and ownership', ps(`MIT licensed by ${PUBLISHER}: yours to keep, change and host, with no licence fee and no per-seat charge.`, 'The source, the spec and every cube, pinned by hash, are public; questions and fixes go through the repository or <a href="https://ai-nativesolutions.com/">ai-nativesolutions.com</a>.')],
    ['Against what you use now', ps('A per-seat tool keeps your records on its servers and charges for each user.', 'A cloud model sends your records out, bills each use, and may answer the same question differently next time.', 'This file keeps your records on your machine, has no per-seat or per-use charge, and gives the same answer on every run.')],
    ['Risks, answered straight', ps('A record that says it another way is missed: it shows as a refusal, so you ask the question. Add your own evidence words when your sector speaks differently.', 'A line that says the opposite is never counted as evidence. Anything doubtful goes to a person, and only a person signs.', 'A scanned page is flagged as unread. Ask for the text version.')],
    ['The case for the board', ps(`${spec.obligations.length} obligations, each quoted from its source. Every answer is quoted to page and line, or refused.`, 'A signed record that anyone holding the files can re-run. No data leaves the building. No licence fee.', 'The product was only allowed to exist after its own gate passed.')],
  ];
  return `${roles}${general.map(([s, b]) => expander(s, b)).join('')}`;
}

const paper = (spec) => expander('The method, in full', [
  '<h4>Obligations</h4>', ps('Each obligation is quoted word for word from a primary source, with the date it was read. The quote is checked against the source text before the product can be built.'),
  '<h4>Evidence</h4>', ps('Each obligation carries the words a real record would use to show it. A line of a record carrying one of them, and not negating it, is evidence and is quoted with its file, page and line. A negated line is never evidence. A line that is doubtful goes to a person. Nothing found is a refusal.'),
  '<h4>Sign-off</h4>', ps('A named reviewer agrees, overturns, escalates or acknowledges each answer. Each decision is chained onto the receipt, so a later edit shows.'),
  '<h4>The record</h4>', ps('A line you save is sealed with the hash of its page and kept in the record of the company it is about. It is an answer only while that page still reads the same.'),
  '<h4>A question</h4>', ps('A question goes to the record first: an answer kept from these same files comes back once its line has been found on the page again. A small reader (33 million parameters) then compares it with every line, by words and by meaning, drops what cannot be the answer, and hands on the closest. A deeper reader reads those one at a time, four at most, and scores how surely each one answers. It stops at the first to pass a mark set before the test. If no line passes, it gives no answer. Whatever is still open goes to a person with the nearest lines. An answer is always a line of a page, with its file and page number.'),
  '<h4>The mint gate</h4>', ps('Before a product is written, its spec is checked, every quote is found in its source, a proof battery runs, each evidence word is dropped in turn, planted bugs are put into the decision code, hostile inputs are thrown at every surface, every cube is compared with its pin and the page is held to the house standard. One failure and no product is written.'),
  '<h4>Reproducible</h4>', ps(`The same spec and the same cubes give the same bytes. <a href="${FOUNDRY_URL}">The Foundry</a> can rebuild this page in your browser and compare it.`),
].join(''));

function calculator(spec) {
  const n = spec.obligations.length;
  return `<div class="glass no-print"><h3>What checking by hand costs you</h3><p class="hint">Your figures, computed here. Nothing is stored or sent.</p>
<div class="calc">
<label>${esc(cap(spec.subject.who))} files a year<input id="c-files" type="number" min="1" value="24"></label>
<label>Minutes per obligation by hand<input id="c-hand" type="number" min="1" value="10"></label>
<label>Minutes to read and sign a quoted line<input id="c-tool" type="number" min="1" value="1"></label>
<label>Loaded cost per hour (£)<input id="c-rate" type="number" min="1" value="45"></label>
<label>Tools you pay for now, in a year (£)<input id="c-now" type="number" min="0" value="0"></label>
</div>
<p class="calc-out" id="c-out">${n} obligations per file. Change the figures to see the hours.</p></div>`;
}

const jsonLd = (spec) => json({
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'SoftwareApplication', name: spec.name, description: spec.line, ...(spec.url ? { url: spec.url } : {}), applicationCategory: 'BusinessApplication', operatingSystem: 'Web browser', isAccessibleForFree: true, publisher: { '@type': 'Organization', name: PUBLISHER, url: 'https://ai-nativesolutions.com/' } },
    { '@type': 'FAQPage', mainEntity: [
      ['Does it upload our files?', 'No. The files are read in the browser and never sent anywhere.'],
      ['What happens when there is no evidence?', 'The answer is a refusal, with the question to ask. It never invents a pass.'],
      ['Can someone check our result later?', 'Yes. The evidence pack and receipt re-derive from the files.'],
    ].map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
    { '@type': 'DefinedTermSet', name: `${spec.name}: obligations`, hasDefinedTerm: spec.obligations.map((o) => ({ '@type': 'DefinedTerm', name: o.title, description: o.obligation })) },
  ],
});

export const bootstrap = (loader) => `${loader}
const $ = (id) => document.getElementById(id);
const cubes = JSON.parse($('cubes').textContent);
const data = JSON.parse($('data').textContent);
load(cubes, ['product/boot.mjs'])
  .then(({ modules }) => modules.get('product/boot.mjs').start({ cubes, data, document }))
  .catch((e) => { const el = $('err'); if (el) el.textContent = 'This page could not start: ' + e.message; });
`;

export function pageHtml({ spec, set, mint, cubes, assets }) {
  const matrix = resolveMatrix([set], { mint }, cites(spec, set));
  const title = `${spec.name} · ${spec.headline}`;
  const many = esc(spec.subject.many), who = esc(spec.subject.who);
  // the lock goes on last: the browser then refuses every outside address and every script but the one this page starts with
  return locked(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(spec.line)}">
<meta name="theme-color" content="#02070c">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(spec.line)}">
<meta property="og:type" content="website">${spec.url ? `\n<meta property="og:url" content="${esc(spec.url)}">\n<link rel="canonical" href="${esc(spec.url)}">` : ''}
<link rel="icon" type="image/svg+xml" href="${iconHref()}">
<script type="application/ld+json">${jsonLd(spec)}</script>
<style id="house">${assets.house}</style>
<style id="product">${assets.product}</style>
</head>
<body>
<header class="hero" id="top">
<canvas id="crystal" role="img" aria-label="A crystal of 32 faces. Each lit face is an obligation this product proved."></canvas>
<div class="hero-shade"></div>
<div class="wrap wide">
<p class="eyebrow">${esc(spec.eyebrow)}</p>
<h1>${esc(spec.headline)}</h1>
<p class="sub">${esc(spec.line)}</p>
</div>
</header>
<main>
<section class="pad first" id="check">
<div class="wrap wide">
<div class="glass">
<div class="tabs" role="tablist" aria-label="Console">
<button class="tab" id="tab-check" role="tab" aria-selected="true" aria-controls="panel-check" type="button">Check ${many}</button>
<button class="tab" id="tab-verify" role="tab" aria-selected="false" aria-controls="panel-verify" type="button">Verify an export</button>
</div>
<div id="panel-check" role="tabpanel" aria-labelledby="tab-check">
<p class="hint">Load the records of up to six ${who}s, then check them. Nothing is uploaded.</p>
<div class="bids" id="bids">
<div class="bid" data-bid="1"><label>Name of the ${who}<input type="text" id="name-1" placeholder="as it appears in their records" autocomplete="off"></label><label class="drop" id="drop-1">Drop their files here, or choose them<input type="file" id="files-1" multiple accept=".pdf,.docx,.docm,.txt,.md,.csv,.tsv,.eml,.html,.htm,.json,.xml,.log"></label><div class="files" id="list-1"></div></div>
</div>
<div class="act-row">
<button class="btn primary" id="run" type="button">Check the records</button>
<button class="btn ghost" id="example" type="button">Load the worked example</button>
<button class="btn ghost" id="add" type="button">Add a ${who}</button>
<button class="btn ghost" id="clear" type="button">Clear</button>
</div>
<details class="words-box"><summary class="note">Add your own evidence words</summary><textarea id="own" aria-label="Your own evidence words, one line per obligation" placeholder="${esc(spec.obligations[0]?.ref || 'ref')}: the words your sector uses; more words"></textarea></details>
<p class="err" id="err" role="alert"></p>
<div id="results" aria-live="polite"></div>
<div id="detail"></div>
<div id="export-box" hidden>
<h4>Sign and export</h4>
<div class="sign"><label class="grow">Reviewer<input type="text" id="reviewer" placeholder="your name" autocomplete="name"></label><button class="btn ghost" id="sign-all" type="button">Sign all as agreed</button></div>
<div class="weights" id="weights"></div>
<div class="act-row">
<button class="btn primary" id="export-zip" data-export="zip" type="button">Download everything (ZIP)</button>
<button class="btn ghost" id="export-summary" data-export="summary" type="button">Download the assessment summary</button>
<button class="btn ghost" id="export-questions" data-export="questions" type="button">Download the questions to ask</button>
<button class="btn ghost" id="export-packs" data-export="packs" type="button">Download the evidence packs</button>
</div>
<p class="note" id="export-note"></p>
</div>
<div id="record-box">
<h4>Ask the files, and keep what you proved</h4>
<p class="note">One record for each ${who}, in this browser, shared by every tool on this site. Saved only when you press Save or Keep.</p>
<div id="record"></div>
${expander('How the record works', ps('Type a question, or paste a list, one to a line. It goes to the record first, then a small reader, then a deeper one, and whatever is still open comes to you with the nearest lines. An answer is always a line of a page. The readers are downloaded once from this site, 152 MB, and run on this computer.', 'A line goes in only if its words read back, word for word, from its page. An answer you overturned or referred on is never saved.', 'A question is answered with those lines, or not at all. Check them against the files later: a line whose page has changed stops being an answer.', 'The record stays in this browser, on this computer. Anyone who uses this browser can open it, so delete it when you are done on a shared one. It holds 5,000 lines.', 'Press Download this record to keep a copy. Clearing your browsing data deletes the record. A browser that has not agreed to keep it can clear it when the disk is short, and Safari clears it after seven days of use without a visit.', 'A copy loads back here, or on a colleague\'s computer. Each of its lines is checked against its page there before it counts as an answer.'))}
</div>
</div>
<div id="panel-verify" role="tabpanel" aria-labelledby="tab-verify" hidden>
<p class="hint">Load an export ZIP, or an evidence pack with its receipt. Add the original files to read every quote back from them.</p>
<label class="drop" id="drop-verify">Drop the export here, or choose it<input type="file" id="verify-files" multiple></label>
<div class="files" id="verify-list"></div>
<div class="act-row"><button class="btn primary" id="verify" type="button">Verify</button><button class="btn ghost" id="verify-clear" type="button">Clear</button></div>
<div id="verify-out"></div>
</div>
</div>
</div>
</section>

<section class="pad alt" id="numbers">
<div class="wrap">
<p class="kline">What stands behind it</p>
<h2 class="claim">Quoted to the line, <em>or refused.</em></h2>
${stats(spec, mint)}
</div>
</section>

<section class="pad" id="proof">
<div class="wrap">
<p class="kline">The gate</p>
<h2 class="claim">It passed its own proof, or it would not exist.</h2>
<p class="lede" id="mint">Every line below was run when this product was built. Run it again in this tab and compare.</p>
${gateRows(spec, mint)}
<div class="glass"><h3>Run the gate again in this tab</h3><p class="hint">The same cubes, the same spec, the same planted bugs, on your machine.</p>
<div class="act-row"><button class="btn primary" id="rerun" type="button">Run it again</button><button class="btn ghost" id="download-mint" data-export="mint" type="button">Download the mint record</button></div>
<p class="out" id="rerun-out" aria-live="polite">Press the button.</p></div>
</div>
</section>

<section class="pad alt" id="law">
<div class="wrap">
<p class="kline">The obligations</p>
<h2 class="claim">The words of the source, and what is checked.</h2>
<p class="lede">Read on ${esc(spec.checked)}. Open a group to see each quote, its link and its proof.</p>
${renderMatrix(matrix)}
</div>
</section>

<section class="pad" id="how">
<div class="wrap">
<p class="kline">How it works</p>
<h2 class="claim">From your files to a signed pack.</h2>
${flowWide(spec)}
${flowTall(spec)}
<ol class="steps">${spec.start.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
<p class="kline" style="margin-top:56px">The blueprint</p>
<p class="lede">Built from the estate's proven parts, each carried as its own source.</p>
${organs(mint)}
</div>
</section>

<section class="pad alt" id="adopt">
<div class="wrap">
<p class="kline">Adoption</p>
<h2 class="claim">What it does for your organisation.</h2>
${brochure(spec)}
${calculator(spec)}
</div>
</section>

<section class="pad" id="about">
<div class="wrap">
<p class="kline">The paper, the limits, the credits</p>
<h2 class="claim">How it decides, and where it stops.</h2>
${paper(spec)}
${expander('What it does not do', spec.limits.map((l) => `<p>${esc(l)}</p>`).join(''))}
<div class="about">
<p><b>${esc(spec.name)}</b> is built by <a href="${FOUNDRY_URL}">the Sovereign Foundry</a> from one spec and the estate's proven cubes. Publisher: ${PUBLISHER}.</p>
<p>${CREDITS[0]}</p>
<p>${CREDITS[1]}</p>
</div>
</div>
</section>
</main>
<footer>
<div class="wrap">
<div class="frow"><div class="brand">${esc(spec.name)}</div><div class="taglist"><span>${PUBLISHER}</span> · MIT · runs on your machine</div></div>
<p class="fnote">${CREDITS[0]}</p>
<p class="fnote">${CREDITS[1]}</p>
<p class="fnote">Built by <a href="${FOUNDRY_URL}">Sovereign Foundry</a> · spec ${esc(mint.spec.sha256.slice(0, 16))} · <a href="https://github.com/sjgant80-hub/sovereign-foundry">source</a></p>
</div>
</footer>
<script type="application/json" id="data">${json({ spec, set, mint })}</script>
<script type="application/json" id="cubes">${json(sortKeys(cubes))}</script>
<script type="module">${bootstrap(cubes['src/loader.mjs'])}</script>
</body>
</html>
`);
}

const swJs = (spec, sha) => `// offline copy of this product: the page is cached on the first visit and served from the cache when the network is away
const CACHE = '${spec.slug}-${sha.slice(0, 12)}';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon.svg'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('${spec.slug}-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request).then((m) => m || caches.match('./index.html'))));
});
`;

const manifest = (spec) => `${JSON.stringify({ name: spec.name, short_name: spec.name.slice(0, 30), description: spec.line, start_url: './', scope: './', display: 'standalone', background_color: '#02070c', theme_color: '#02070c', icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' }] }, null, 2)}\n`;

const LICENSE = `MIT License

Copyright (c) 2026 AI Native Solutions

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

The embedded cubes keep their own licences; the sources quoted keep theirs (see spec.json).
`;

const readme = (spec, mint) => `# ${spec.name}

${spec.url ? `**Live: ${spec.url}**\n\n` : ''}${spec.line}

Built by [Sovereign Foundry](${FOUNDRY_URL}) from [spec.json](spec.json). The same spec gives the same page, byte for byte.

## Use it

${spec.start.map((s, i) => `${i + 1}. ${s}`).join('\n')}

Open \`index.html\` from disk or serve the folder from any static host. Nothing is uploaded.

Under "Ask the files, and keep what you proved", type a question and get the line that answers it, or the nearest lines to choose from. Press Save or Keep and the lines are kept in your browser, one record for each ${spec.subject.who}, to look up later. Each is read back from its page first.

## What the gate proved at build time

${(mint.gates || []).map((g) => `- ${g.name}: ${g.passed} of ${g.total}`).join('\n')}

Reworded evidence: ${mint.paraphrase.caught} of ${mint.paraphrase.total} lines found. A missed line is a refusal, never a pass.

## Obligations

${spec.obligations.map((o) => `- **${o.title}** (${o.ref}): ${o.obligation} [${o.cite.label}](${o.cite.url})`).join('\n')}

## Credits

${CREDITS[0]}

${CREDITS[1]}

MIT. Publisher: ${PUBLISHER}.
`;

const llms = (spec) => `# ${spec.name}

> ${spec.line}

${spec.url ? `- Page: ${spec.url}\n` : ''}- Built by: ${FOUNDRY_URL}
- Runs in the browser; uploads nothing; every answer is a quoted line, a refusal or a referral to a person.

## Obligations

${spec.obligations.map((o) => `- ${o.title} (${o.ref}): ${o.obligation} ${o.cite.url}`).join('\n')}

## Credits

${CREDITS.join('\n')}
`;

export function productFiles(input, sha) {
  const { spec, mint } = input;
  const files = {
    'index.html': input.html ?? pageHtml(input),
    'spec.json': `${JSON.stringify(spec, null, 2)}\n`,
    'mint.json': `${JSON.stringify(mint, null, 2)}\n`,
    'sw.js': swJs(spec, sha),
    'manifest.webmanifest': manifest(spec),
    'icon.svg': `${ICON}\n`,
    'README.md': readme(spec, mint),
    LICENSE,
    'llms.txt': llms(spec),
    '.nojekyll': '',
  };
  if (spec.url) {
    files['robots.txt'] = `User-agent: *\nAllow: /\nSitemap: ${spec.url}sitemap.xml\n`;
    files['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${esc(spec.url)}</loc><lastmod>${esc(spec.checked)}</lastmod></url>\n</urlset>\n`;
  }
  return files;
}

export default { CREDITS, FOUNDRY_URL, PUBLISHER, PARAPHRASE_BAR, ICON, esc, cites, pageHtml, productFiles };
