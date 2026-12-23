// evidence.mjs — the compliance face of the engine: an obligation set is DATA (data/regimes/<id>.json), the organisation's records are
// a bundle of files, and the vendored cite-or-refuse kernel (kernels/defensible) does the reading. This file only arranges the question
// and the answer; it reads no file and judges no document itself.
//   briefFor(set, org)        the kernel's brief, written from the obligation set: one issue per obligation, its words from the data
//   resolveRows(rows, brief, decisions)   for each obligation, the lines of the kernel's decisions that carry it: evidenced, refused, or to a person
//   mapEvidence(set, findings, brief)     resolveRows over a review; fromReceipt(receipt) the same, read back from the receipt alone
//   applyDecisions, chainAcks, verifyAcks the officer's sign-off on each mapping: the kernel's sign() on the documents cited, and a chain
//                                         from the receipt's head (the kernel's link) for a gap, where there is no document to sign
//   packOf, verifyPack                    the evidence pack, and the check that re-derives it from the receipt
// A cited line that negates the obligation's own words ("we do not run …") is not evidence: it goes to a person. Whatever proposes, the
// words of the kernel's citations decide; the officer signs; an auditor re-runs. Pure; verifyPack is total: hostile input is a failed check, never a throw.
import { compile, scanPage } from '../kernels/defensible/src/review.mjs';
import { normalize, canonical, LIMITS } from '../kernels/defensible/src/protocol.mjs';
import { sign, link, verifyReceipt, verifyAgainst } from '../kernels/defensible/src/receipt.mjs';
import { sha256, hex } from '../kernels/defensible/vendor/light/sha256.mjs';

export const FORMAT = 'sovereign-compliance-pack/1';
export const STATUS = { evidenced: 'evidenced', refused: 'refused', person: 'to-a-person' };
export const ACKS = ['acknowledge', 'defer'];
const te = new TextEncoder();
const str = (x) => (typeof x === 'string' ? x : '');
const arr = (x) => (Array.isArray(x) ? x : []);
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
const h = (s) => hex(sha256(te.encode(s)));
const tidy = (s) => str(s).replace(/\s+/g, ' ').trim();

/** shortTitle(set) → the title up to its first colon and space: "ISO/IEC 27001:2022" */
export const shortTitle = (set) => str(set?.title).split(': ')[0];

/** identifiers(text) → the names that tie a record to the organisation, from comma-, semicolon- or line-separated text */
export const identifiers = (text) => [...new Set(str(text).split(/[,;\n]+/).map(tidy).filter(Boolean))].slice(0, 20);

// a reference as people write it: "A.8.15", "Annex A 8.15" and "8.15" are one key
const keyOf = (s) => str(s).toLowerCase().replace(/\s+/g, '').replace(/^(annexa|clause|criterion|article|art)/, '').replace(/^a\.(?=\d)/, '');

/** termsFromText(text, rows) → { terms: { rowId: [words] }, problems }: lines of "reference: word; word", the reference an id or a ref of one of the rows */
export function termsFromText(text, rows) {
  const byKey = new Map();
  for (const r of arr(rows)) for (const k of [r?.ref, r?.id]) byKey.set(keyOf(k), r);
  const terms = {}, problems = [];
  for (const line of str(text).split('\n')) {
    const t = tidy(line);
    if (t === '') continue;
    const at = t.indexOf(':'), r = byKey.get(keyOf(t.slice(0, at)));
    const words = t.slice(at + 1).split(/[;,]/).map(tidy).filter(Boolean);
    if (at < 1 || !r) problems.push(`"${t.slice(0, 40)}" names no obligation of this regime`);
    else if (words.length === 0) problems.push(`"${t.slice(0, 40)}" has no words after the colon`);
    else terms[r.id] = [...arr(terms[r.id]), ...words].slice(0, 20);
  }
  return { terms, problems };
}

/** briefFor(set, org) → { ok, brief, rows, problems }: the kernel's brief for this obligation set and this organisation { name, identifiers, terms } */
export function briefFor(set, org) {
  const rows = arr(set?.rows).filter((r) => arr(r?.evidence?.anchors).length > 0), o = obj(org), extra = obj(o.terms);
  if (rows.length > LIMITS.issues) return { ok: false, problems: [`this set holds ${rows.length} obligations; the kernel reads at most ${LIMITS.issues} in one review: split it into two data files`] };
  const ids = arr(o.identifiers);
  const brief = {
    matter: `${tidy(o.name) || 'Your organisation'} — ${shortTitle(set)}`,
    entities: ids,
    issues: rows.map((r) => ({ id: r.id, name: `${r.ref} ${r.title}`, anchors: [...new Set([...arr(r.evidence.anchors), ...arr(extra[r.id])])], support: arr(r.evidence.support) })),
    noDefaultCues: true, cues: [], key: [],
    privilege: { replaceDefaults: true, labels: [], advice: [] },
  };
  const n = normalize(brief);
  return n.ok ? { ok: true, brief, rows, problems: n.problems } : { ok: false, problems: n.problems };
}

/** stands(cite, matcher) → whether the cited line carries one of the obligation's own words WITHOUT negating it */
export function stands(cite, matcher) {
  return scanPage(matcher, [str(cite?.text)]).hits.some((x) => x.kind === 'anchor' && x.id === cite?.issue && !x.neg);
}

const lineOf = (c, d) => ({ doc: c.doc, name: str(d.name), page: c.page, from: c.from, to: c.to, text: c.text, term: c.term });

/** resolveRows(rows, brief, decisions) → one answer per obligation: status, the cited lines that stand (cites) and those that do not (doubts) */
export function resolveRows(rows, brief, decisions) {
  const m = compile(brief);
  return arr(rows).map((r) => {
    const cites = [], doubts = [];
    for (const d0 of arr(decisions)) {
      const d = obj(d0);
      for (const c of arr(d.basis)) if (c.issue === r.id && c.rule === 'issue-term') (stands(c, m) ? cites : doubts).push(lineOf(c, d));
      for (const x of arr(d.doubt)) for (const c of arr(x.cites)) if (c.issue === r.id) doubts.push(lineOf(c, d));
    }
    return { id: r.id, ref: str(r.ref), title: str(r.title), status: cites.length > 0 ? STATUS.evidenced : doubts.length > 0 ? STATUS.person : STATUS.refused, cites, doubts };
  });
}

/** mapEvidence(set, findings, brief) → the answers for the set's obligations over a review's findings */
export const mapEvidence = (set, findings, brief) => resolveRows(arr(set?.rows).filter((r) => arr(r?.evidence?.anchors).length > 0), brief, findings);

/** fromReceipt(receipt) → the same answers, read back from the receipt's own brief and entries: nothing but the receipt */
export function fromReceipt(receipt) {
  const brief = receipt?.protocol?.brief;
  return resolveRows(arr(brief?.issues).map((i) => ({ id: i.id, ref: '', title: i.name })), brief, arr(receipt?.entries).filter((e) => e?.type === 'decision'));
}

/** summarise(results) → counts: obligations, evidenced, refused, to a person, and cited lines */
export function summarise(results) {
  const n = (s) => arr(results).filter((r) => r.status === s).length;
  return { total: arr(results).length, evidenced: n(STATUS.evidenced), refused: n(STATUS.refused), toAPerson: n(STATUS.person), citations: arr(results).reduce((a, r) => a + arr(r.cites).length, 0) };
}

/** digest(r) → what an answer rests on, as plain data to compare: the status and every line, with its address */
export const digest = (r) => ({ id: r?.id, status: r?.status, cites: arr(r?.cites).map((c) => [c.doc, c.page, c.from, c.to, c.term, c.text]), doubts: arr(r?.doubts).map((c) => [c.doc, c.page, c.from, c.to, c.term, c.text]) });

// a sign-off carries the obligation it is about in its note
export const noteFor = (id, text) => `obligation:${id}${tidy(text) === '' ? '' : ` · ${tidy(text)}`}`.slice(0, 500);
export const idOfNote = (note) => (str(note).match(/^obligation:(\w+)/) || [])[1];

/** applyDecisions(receipt, results, decisions, reviewer, at) → { receipt, signed, gaps, skipped }
 *  decisions: { rowId: { action, note } }. An obligation with cited lines is signed on each document cited, by the kernel's sign(); one with
 *  no document (a refusal) is returned in gaps, to be acknowledged on the chain after the receipt. */
export function applyDecisions(receipt, results, decisions, reviewer, at) {
  let cur = receipt, signed = 0;
  const gaps = [], skipped = [], d = obj(decisions);
  for (const r of arr(results)) {
    const x = obj(d[r.id]);
    if (typeof x.action !== 'string') continue;
    const docs = [...new Set([...arr(r.cites), ...arr(r.doubts)].map((c) => c.doc))];
    if (docs.length === 0) { gaps.push({ id: r.id, action: x.action, note: tidy(x.note) }); continue; }
    for (const doc of docs) {
      const s = sign(cur, { doc, action: x.action, call: x.action === 'overturn' ? 'not-relevant' : undefined, reviewer, note: noteFor(r.id, x.note), at });
      if (s.ok) { cur = s.receipt; signed++; } else skipped.push({ id: r.id, why: s.why });
    }
  }
  return { receipt: cur, signed, gaps, skipped };
}

/** chainAcks(head, gaps, reviewer, at) → the acknowledgements of gaps, each chained to the one before, the first to the receipt's head */
export function chainAcks(head, gaps, reviewer, at) {
  let prev = head;
  const out = [];
  for (const g of arr(gaps)) {
    const e = { seq: out.length + 1, type: 'ack', obligation: g.id, action: g.action, reviewer: tidy(reviewer).slice(0, 80), note: tidy(g.note).slice(0, 500), at: str(at).slice(0, 40), prev };
    const hash = link(prev, e);
    out.push({ ...e, hash });
    prev = hash;
  }
  return out;
}

/** verifyAcks(head, acks) → { ok, count } | { ok:false, why, seq }: every acknowledgement is the hash of its entry after the one before it, from the receipt's head */
export function verifyAcks(head, acks) {
  let prev = head, n = 0;
  for (const a of arr(acks)) {
    n++;
    const { hash, ...rest } = obj(a);
    if (rest.type !== 'ack' || rest.seq !== n || rest.prev !== prev || !ACKS.includes(rest.action) || link(prev, rest) !== hash) return { ok: false, why: 'an acknowledgement is not chained to the one before it', seq: n };
    prev = hash;
  }
  return { ok: true, count: n };
}

/** rowsHash(rows) → the hash of the obligations' words, so a pack names exactly what it was run against */
export const rowsHash = (rows) => h(canonical(arr(rows).map((r) => ({ id: r?.id, anchors: arr(r?.evidence?.anchors), support: arr(r?.evidence?.support) }))));

const decisionsOf = (receipt, id) => arr(receipt?.signoffs).filter((s) => idOfNote(s.note) === id).map((s) => ({ doc: s.doc, action: s.action, call: s.call, reviewer: s.reviewer, note: s.note, at: s.at, hash: s.hash }));

/** packOf({ set, org, bundle, receipt, results, acks }) → the evidence pack: every obligation with its status, its cited lines and the decisions on it */
export function packOf({ set, org, bundle, receipt, results, acks }) {
  const o = obj(org), rows = arr(set?.rows);
  return {
    format: FORMAT,
    regime: { id: str(set?.id), title: str(set?.title), hash: rowsHash(rows.filter((r) => arr(r?.evidence?.anchors).length > 0)) },
    organisation: { name: tidy(o.name), identifiers: arr(o.identifiers) },
    bundle: { hash: bundle.hash, docs: arr(bundle.docs).length, files: arr(bundle.docs).map((d) => ({ id: d.id, name: d.name, sha256: d.sha256, state: d.state, pages: d.pageCount })) },
    protocolHash: receipt.protocol.hash, receiptHead: receipt.head, engine: receipt.engine,
    summary: summarise(results),
    obligations: arr(results).map((r) => ({ ...r, decisions: decisionsOf(receipt, r.id) })),
    acks: arr(acks),
  };
}

/** verifyPack(pack, receipt, bundle) → { ok, checks }: the pack re-derived from the receipt; with the files, every citation read back from them */
export function verifyPack(pack, receipt, bundle) {
  const checks = [], add = (name, ok, detail) => checks.push({ name, ok: ok === true, ...(detail === undefined ? {} : { detail }) });
  try {
    const p = obj(pack), whole = verifyReceipt(receipt);
    add('the receipt chain is whole: every entry is chained to the one before it', whole.ok, whole.ok ? `${whole.entries} entries` : whole.why);
    add('the pack names this receipt and the brief it was run under', p.format === FORMAT && p.receiptHead === receipt.head && p.protocolHash === receipt.protocol.hash);
    if (bundle) {
      const a = verifyAgainst(receipt, bundle);
      add('every citation reads back from the files, word for word', a.ok, `${a.checked} citations`);
    }
    const again = fromReceipt(receipt), have = arr(p.obligations);
    add('every obligation re-derives from the receipt: the same status and the same lines', again.length === have.length && again.every((r, i) => canonical(digest(r)) === canonical(digest(have[i]))), `${again.length} obligations`);
    add('the summary counts the obligations as they are', canonical(p.summary) === canonical(summarise(again)));
    add('every sign-off in the pack is on the receipt chain', have.every((r) => canonical(r.decisions) === canonical(decisionsOf(receipt, r.id))));
    const k = verifyAcks(receipt.head, p.acks);
    add('every gap acknowledgement is chained from the receipt\'s head', k.ok, k.ok ? `${k.count} acknowledgements` : k.why);
    add('an acknowledgement answers a gap, never an obligation that has evidence', arr(p.acks).every((a) => again.some((r) => r.id === a.obligation && r.cites.length === 0)));
  } catch { add('the pack and the receipt can be read', false); }
  return { ok: checks.every((c) => c.ok), checks };
}

export default { FORMAT, STATUS, ACKS, shortTitle, identifiers, termsFromText, briefFor, stands, resolveRows, mapEvidence, fromReceipt, summarise, digest, noteFor, idOfNote, applyDecisions, chainAcks, verifyAcks, rowsHash, packOf, verifyPack };
