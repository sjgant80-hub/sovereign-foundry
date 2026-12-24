// assemble.mjs — the assembly line. A spec goes in; each gate passes or stops the line with what is missing, and only a
// product that passes every gate is written. The Foundry's page and the command line run this same file.
//   GATES                                   the gates, in order, with their names
//   productCubes(files)                     the cube files a product carries: what its page imports, the engine, the pins
//   pageChecks(html, standard)              the house ship gate plus both credits and a way in and out
//   assemble({ spec, files, assets, standard, makeUrl, onGate, onStep })
//       → { ok, gates, refusals, mint, product: { files }, receipt, sha256 }   refusals name the gate, the obligation and why
import { order } from './loader.mjs';
import { problems, clean, setOf } from './spec.mjs';
import { loadEngine, ENGINE } from './engine.mjs';
import { battery } from './prove.mjs';
import { wordMutants, codeMutants } from './mutate.mjs';
import { sourcesGate, fuzzGate, integrityGate, paraphraseMeasure } from './checks.mjs';
import { sha256hex, chain } from './receipt.mjs';
import { pageHtml, productFiles, CREDITS } from '../product/page.mjs';
import { canonical } from '../vendor/kernels/defensible/src/protocol.mjs';

export const GATES = [
  ['contract', 'The spec is complete'],
  ['sources', 'Quoted word for word'],
  ['proof', 'The proof battery'],
  ['words', 'Every evidence word proven'],
  ['code', 'Planted bugs in the decision code'],
  ['fuzz', 'Hostile input'],
  ['integrity', 'Cube bytes equal their pins'],
  ['page', 'The house ship gate'],
];
export const PRODUCT_ENTRY = 'product/boot.mjs';
export const READERS = 'vendor/store/coordinator/readers.js';     // carried as text: a product starts it as a thread of its own
export const PRODUCT_TEXT = ['vendor/witness/witness.mjs', 'vendor/VENDOR.json', 'src/loader.mjs', READERS];

export function productCubes(files) {
  const keys = new Set([...order(files, [PRODUCT_ENTRY]), ...order(files, Object.values(ENGINE)), ...PRODUCT_TEXT]);
  for (const k of keys) if (typeof files[k] !== 'string') throw new Error(`the product needs ${k}, which is not among the cubes`);
  return Object.fromEntries([...keys].sort().map((k) => [k, files[k]]));
}

const CREDIT_NAMES = ['Konomi', 'DSI'];
export function pageChecks(html, standard) {
  const r = standard.check(html);
  const checks = r.rules.map((x) => ({ id: x.id, name: x.name, ok: x.pass, why: x.why }));
  const footer = (html.match(/<footer[\s\S]*?<\/footer>/i) || [''])[0];
  const rest = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(footer, ' ');
  CREDITS.forEach((c, i) => checks.push({ id: `credit-${CREDIT_NAMES[i]}`, name: `The ${CREDIT_NAMES[i]} credit`, ok: footer.includes(c) && rest.includes(c), why: 'verbatim in the footer and in the about text' }));
  checks.push({ id: 'input', name: 'A way in', ok: /<input\b[^>]*type="file"/i.test(html), why: 'the user loads their own files' });
  checks.push({ id: 'export', name: 'A way out', ok: /\bdata-export="[a-z]+"/i.test(html), why: 'the user exports the result' });
  return checks;
}
export const PAGE_CHECKS = 11;   // seven house rules, two credits, a way in and a way out

const uniq = (list) => [...new Set(list)];

/** a gate passes only when it checked something and nothing failed */
export const statusOf = (g) => (g.failures.length === 0 && g.total > 0 ? 'passed' : 'failed');

export async function assemble(opts) {
  const { spec, files, assets, standard, onGate, onStep } = opts;
  const gates = [], refusals = [];
  const tell = async (id, g) => { if (onGate) await onGate(id, g); };
  const run = async (id, fn) => {
    const name = GATES.find((x) => x[0] === id)[1];
    await tell(id, { id, name, status: 'running' });
    let g;
    try { g = await fn(); } catch (e) { g = { total: 1, passed: 0, failures: [{ kind: id, what: String(e && e.message || e).slice(0, 300) }] }; }
    const status = statusOf(g);
    const record = { id, name, total: g.total, passed: g.passed, status };
    gates.push(record);
    for (const f of g.failures) refusals.push({ gate: id, gateName: name, ...(f.obligation ? { obligation: f.obligation } : {}), ...(f.bid ? { bid: f.bid } : {}), ...(f.where ? { where: f.where } : {}), what: f.what, ...(f.fix ? { fix: f.fix } : {}) });
    await tell(id, { ...record, failures: g.failures });
    return status === 'passed';
  };
  const refused = () => ({ ok: false, gates, refusals });

  if (!(await run('contract', async () => {
    const p = problems(spec);
    const checked = clean(spec).obligations.length + 8;
    return { total: checked, passed: Math.max(0, checked - p.length), failures: p.map((x) => ({ ...x })) };
  }))) return refused();

  const s = clean(spec), set = setOf(s);
  if (!(await run('sources', async () => sourcesGate(s)))) return refused();

  const engine = await loadEngine(files, { makeUrl: opts.makeUrl });
  let rows = {}, bids = [];
  const proofOk = await run('proof', async () => {
    const r = battery(engine, s);
    rows = r.rows;
    bids = r.bids;
    return { total: r.total, passed: r.passed, failures: r.failures };
  });
  const wordsOk = await run('words', async () => wordMutants(engine, s));
  if (!proofOk || !wordsOk) return refused();

  let reviewed = [];
  if (!(await run('code', async () => {
    const c = await codeMutants(engine, s, { files, urls: engine.urls, mutants: engine.W.mutants, makeUrl: opts.makeUrl, onStep: onStep ? (i, n, out) => onStep('code', i, n, out.passed) : undefined });
    reviewed = c.reviewed;
    return { total: c.total, passed: c.passed, failures: c.survivors.map((x) => ({ kind: 'code', what: `a planted bug survived: ${x.file} line ${x.line}, "${x.from}" changed to "${x.to}" in ${x.text.slice(0, 120)}` })) };
  }))) return refused();
  if (!(await run('fuzz', async () => fuzzGate(engine, s)))) return refused();

  const cubes = productCubes(files);
  if (!(await run('integrity', async () => integrityGate(cubes, sha256hex)))) return refused();

  const paraphrase = paraphraseMeasure(engine, s);
  const cubeHashes = [];
  for (const [path, source] of Object.entries(cubes)) cubeHashes.push({ path, sha256: await sha256hex(source) });
  const mint = {
    format: 'foundry-mint/1',
    spec: { slug: s.slug, name: s.name, sha256: await sha256hex(canonical(s)) },
    cubes: cubeHashes,
    gates: [...gates.map((g) => ({ id: g.id, name: g.name, total: g.total, passed: g.passed })), { id: 'page', name: GATES[7][1], total: PAGE_CHECKS, passed: PAGE_CHECKS }],
    rows,
    samples: bids.map((b) => ({ id: b.id, supplier: b.supplier, evidenced: b.summary.evidenced, refused: b.summary.refused, toAPerson: b.summary.toAPerson })),
    paraphrase: { total: paraphrase.total, caught: paraphrase.caught, missed: paraphrase.missed },
    reviewed,
  };
  const input = { spec: s, set, mint, cubes, assets };
  const html = pageHtml(input);
  if (!(await run('page', async () => {
    const checks = pageChecks(html, standard);
    return { total: checks.length, passed: checks.filter((c) => c.ok).length, failures: checks.filter((c) => !c.ok).map((c) => ({ kind: 'page', what: `${c.name}: ${c.why}` })) };
  }))) return refused();

  const sha = await sha256hex(html);
  const product = { files: productFiles({ ...input, html }, sha) };
  const receipt = await chain([
    { type: 'spec', slug: s.slug, sha256: mint.spec.sha256 },
    ...cubeHashes.map((c) => ({ type: 'cube', path: c.path, sha256: c.sha256 })),
    ...gates.map((g) => ({ type: 'gate', id: g.id, total: g.total, passed: g.passed })),
    { type: 'product', file: 'index.html', sha256: sha, bytes: new TextEncoder().encode(html).length },
  ]);
  product.files['receipt.json'] = `${JSON.stringify(receipt, null, 2)}\n`;
  return { ok: true, gates, refusals: [], mint, product, receipt, sha256: sha, uses: uniq(cubeHashes.map((c) => c.path)) };
}

export default { GATES, PRODUCT_ENTRY, READERS, PRODUCT_TEXT, PAGE_CHECKS, statusOf, productCubes, pageChecks, assemble };
