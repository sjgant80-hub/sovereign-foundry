// checks.mjs — the gates a product can run on itself as well as at birth: the quotes, hostile inputs, the cube pins and
// the reworded-evidence measure. The Foundry runs them before it writes a product; the product's page runs them again.
//   sourcesGate(spec)              → { total, passed, failures }   each quote is in its source, and a changed quote is not
//   fuzzGate(engine, spec)         → { total, passed, failures }   witness's hostile inputs on every surface the console uses
//   integrityGate(cubes, hash)     → { total, passed, failures }   every vendored cube is the pinned file, byte for byte
//   paraphraseMeasure(engine, spec)→ { total, caught, missed }     evidence said another way: how much is found (a measure, not a gate)
import { clean, setOf, quotesOf } from './spec.mjs';
import { holds } from './quotes.mjs';
import { read, PROBE } from './prove.mjs';

const te = new TextEncoder();
const tally = () => ({ total: 0, passed: 0, failures: [] });
const note = (out, ok, failure) => { out.total++; if (ok) out.passed++; else out.failures.push(failure); };

/** changed(quote) → the same quote with one word in the middle made wrong */
export function changed(quote) {
  const w = String(quote).split(' ');
  w[Math.floor(w.length / 2)] = 'zzyzx';
  return w.join(' ');
}

export function sourcesGate(spec) {
  const s = clean(spec), out = tally(), sources = new Map(s.sources.map((x) => [x.id, x]));
  for (const o of s.obligations) {
    for (const q of quotesOf(o.cite)) {
      const src = sources.get(o.cite.source);
      note(out, !!src && holds(src.text, q), { kind: 'sources', obligation: o.id, what: `the quote is not in the text of "${src?.title || o.cite.source}": "${q.slice(0, 120)}"` });
      note(out, !!src && !holds(src.text, changed(q)), { kind: 'sources', obligation: o.id, what: `the quote finder accepts a changed quote for ${o.id}: the source text or the quote is too loose` });
    }
  }
  return out;
}

/** fuzzTargets(engine, spec) → { name: fn(hostile) }: every door a person's file or a saved export can come through */
export function fuzzTargets(engine, spec) {
  // the bytes of a hostile input behind a zip's first two letters, so the Word reader takes it
  const pk = (h) => new Uint8Array([0x50, 0x4b, ...(h instanceof Uint8Array ? h : te.encode(typeof h === 'string' ? h.slice(0, 4096) : ''))]);
  const { E, R, V, Rc, M, S, K } = engine;
  const set = setOf(spec), rows = set.rows;
  const brief = E.briefFor(set, { name: 'Zzyzx Fuzz Company', identifiers: ['Zzyzx Fuzz Company'] });
  const bundle = R.buildBundle([R.readDoc('a.txt', te.encode(`Zzyzx Fuzz Company\n${clean(spec).obligations[0]?.proves.join('\n')}`))]);
  const review = V.reviewBundle(bundle, brief.brief);
  const findings = S.strictFindings(review.findings, brief.brief, engine, bundle);
  const receipt = Rc.makeReceipt({ bundle, protocol: brief.brief, findings, engine: { kernels: 'fuzz' } });
  const results = E.mapEvidence(set, findings, brief.brief);
  const matcher = V.compile(brief.brief);
  const pack = E.packOf({ set, org: {}, bundle, receipt, results, acks: [] });
  const line = { product: 'Fuzz', about: 'Zzyzx', says: 'is evidenced by the line', quote: 'a proved line', source: 'here is a proved line', where: 'a.txt, page 1' };
  const entry = K.prove(line).entry, book = K.add(K.newBook('Zzyzx'), [entry]).book;
  return {
    'read a file name': (h) => R.readDoc(h, new Uint8Array([1, 2])),
    'read file bytes': (h) => R.readDoc('a.pdf', h),
    'read a Word file': (h) => { R.readDoc('a.docx', h); R.readDoc(h, pk(h)); R.readDoc('a.docx', pk(h)); },
    'index the files': (h) => { R.buildBundle(h); R.buildBundle([h]); },
    'review': (h) => { V.reviewBundle(h, brief.brief); V.reviewBundle(bundle, h); },
    'read strictly': (h) => { S.isNegation(h, V); S.doubtOf(h, h, matcher, V); S.underDenial(h, h, V); S.strictFindings(h, brief.brief, engine, bundle); S.strictFindings(review.findings, brief.brief, engine, h); S.strictFindings([h], brief.brief, engine, h); },
    'your names': (h) => E.identifiers(h),
    'your words': (h) => { E.termsFromText(h, rows); E.termsFromText('a: b', h); },
    'write the questions': (h) => { E.briefFor(h, h); E.briefFor(set, h); },
    'check a pack': (h) => { E.verifyPack(h, h, h); E.verifyPack(h, receipt, bundle); E.verifyPack(pack, h, bundle); },
    'check a receipt': (h) => { Rc.verifyReceipt(h); Rc.verifyAgainst(h, h); Rc.verifyAgainst(receipt, h); },
    'check acknowledgements': (h) => { E.verifyAcks(h, h); E.verifyAcks(receipt.head, h); },
    'save a proved line': (h) => { K.prove(h); for (const k of Object.keys(line)) K.prove({ ...line, [k]: h }); K.add(h, h); K.add(book, [h]); K.newBook(h); K.ownerKey(h); },
    'ask the record': (h) => { K.ask(book, h); K.ask(h, h); K.tally(h); K.forget(h, h); K.exportBook(h); },
    'check the record': (h) => { K.recheck(book, h); K.recheck(book, [h, { where: h, text: h }]); K.recheck(h, h); K.readBack(h, h); K.readBack(entry, h); K.placeOf(h); },
    'load a record file': (h) => K.importBook(h),
    'render the matrix': (h) => { M.render(M.resolve(h, h, h)); M.render(h); },
  };
}

export function fuzzGate(engine, spec) {
  const out = tally(), targets = fuzzTargets(engine, spec);
  for (const [name, fn] of Object.entries(targets)) {
    for (const [label, value] of engine.W.hostileInputs()) {
      let threw = '';
      try { fn(value); } catch (e) { threw = String(e && e.message || e).slice(0, 120); }
      note(out, threw === '', { kind: 'fuzz', what: `${name} broke on ${label}: ${threw}` });
    }
  }
  return out;
}

export async function integrityGate(cubes, hash) {
  const out = tally();
  let pins = {};
  try { pins = JSON.parse(cubes['vendor/VENDOR.json']).files || {}; } catch { note(out, false, { kind: 'integrity', what: 'the pin record cannot be read' }); return out; }
  for (const path of Object.keys(cubes).filter((p) => p.startsWith('vendor/') && p !== 'vendor/VENDOR.json').sort()) {
    const pin = pins[path.slice('vendor/'.length)];
    note(out, !!pin && (await hash(cubes[path])) === pin.sha256, { kind: 'integrity', what: `${path} is not the pinned file` });
  }
  return out;
}

export function paraphraseMeasure(engine, spec) {
  const s = clean(spec), set = setOf(s), out = { total: 0, caught: 0, missed: [] };
  const brief = engine.E.briefFor(set, { name: PROBE, identifiers: [PROBE] });
  if (!brief.ok) return out;
  for (const p of s.proof.paraphrases) {
    out.total++;
    const r = read(engine, brief, set, [{ name: 'reworded.txt', bytes: te.encode(`${PROBE}\n${p.line}`) }]).results.find((x) => x.id === p.obligation);
    if (r && r.status === 'evidenced') out.caught++;
    else out.missed.push({ obligation: p.obligation, line: p.line });
  }
  return out;
}

export default { changed, sourcesGate, fuzzTargets, fuzzGate, integrityGate, paraphraseMeasure };
