// crossing.mjs — the sending side of the seam: the trust rail's check, the one record that crosses, and the settle that
// decides whether it really crossed. The far end is farend.mjs, which shares no hashing code with this file.
//
//   cite(source, quote, object)   cite-or-refuse: the quote is in the source word for word, and it says the object
//   readWitness(json)             a witness verdict or receipt as a claim; a verdict's anchor is recomputed here
//   witness(input)                check what can be checked, then seal the record with the seam's own seal
//   envelope(record)              the exact bytes that cross: one record, its six fields, nothing else
//   settle(sent, replyText, opts) what happened: verified only when the far end's hashes are our hashes
//   exportCrossing(c), verifyCrossing(x)   a receipt anyone can re-run
//   askCrossed(question, crossings)        ground a question on records that crossed and were retained, nothing else
//   reverifySource(record, source)         a changed source demotes the record
//   tally(results)                         how many crossings came back verified
// Every check is deterministic. Nothing here throws, whatever it is handed.
import { createHash } from 'node:crypto';
import { seal, intact, ground, reverify, meter } from './assertion.mjs';

export const WIRE = 'seam/1';
export const REPLY = 'seam-receipt/1';
export const CROSSING = 'seam-crossing/1';
export const LIMIT = Object.freeze({ envelope: 16384, field: 2000, source: 400000 });

const HEX = /^[0-9a-f]{64}$/;
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const str = (x) => (typeof x === 'string' ? x.trim() : '');
const raw = (x) => (typeof x === 'string' ? x : '');
const lf = (s) => raw(s).replace(/\r\n?/g, '\n');
const squash = (s) => lf(s).replace(/\s+/g, ' ').trim();
const no = (why) => ({ ok: false, why });
const utf8 = (s) => new TextEncoder().encode(s);
export const sha = (s) => createHash('sha256').update(raw(s)).digest('hex');

// canon(x) → JSON with every object's keys in order, so one object has one hash wherever it is made
export function canon(x) {
  if (Array.isArray(x)) return `[${x.map(canon).join(',')}]`;
  if (isObj(x)) return `{${Object.keys(x).sort().map((k) => `${JSON.stringify(k)}:${canon(x[k])}`).join(',')}}`;
  return JSON.stringify(x) ?? 'null';
}
const parse = (t) => { try { const v = JSON.parse(t); return isObj(v) ? v : null; } catch { return null; } };

// whole(needle) → a pattern that only matches the needle as whole words and whole numbers: never the 7 inside 17 or
// 7.5, never the 5 inside minus 5
export function whole(needle) {
  const t = raw(needle), lead = /^[\p{L}\p{N}]/u.test(t), tail = /[\p{L}\p{N}]$/u.test(t);
  const before = `${lead ? '(?<![\\p{L}\\p{N}])' : ''}${/^\d/.test(t) ? '(?<!\\d[.,])(?<!(?:^|[^\\p{L}\\p{N}])[-−])' : ''}`;
  const after = `${tail ? '(?![\\p{L}\\p{N}])' : ''}${/\d$/.test(t) ? '(?![.,]\\d)' : ''}`;
  return new RegExp(`${before}${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${after}`, 'u');
}

// cite-or-refuse: the words must be in the source, and the cited line must say the claim's object. It checks that the
// words are there, not what they mean: a person reads the quoted line.
export function cite(source, quote, object) {
  const text = lf(source);
  if (text.length > LIMIT.source) return no('the source is longer than 400,000 characters');
  const src = squash(text), q = squash(quote), o = squash(object);
  if (!src) return no('paste the source the claim comes from');
  if (!q) return no('quote the line of the source that says it');
  if (!o) return no('the claim has no object to look for');
  if (q.length > LIMIT.field || o.length > LIMIT.field) return no('quote one line: the line and the object are each at most 2,000 characters');
  if (!whole(q).test(src)) return no('that line is not in the source word for word');
  if (!whole(o.toLowerCase()).test(q.toLowerCase())) return no(`the quoted line does not say "${o}"`);
  return { ok: true, source_sha256: sha(text), quote_sha256: sha(q), quote: q };
}

// a witness verdict (the file a run writes) carries everything its anchor was made from, so the anchor is recomputed
function verdictClaim(x) {
  const s = x.summary, files = isObj(x.spec) && Array.isArray(x.spec.files) ? x.spec.files : [];
  if (!(isObj(x.spec) && x.spec.benchmark === 'witness' && files.length > 0 && Array.isArray(s.perFile) && HEX.test(raw(x.hash)) && HEX.test(raw(x.specFingerprint)))) return no('not a witness verdict');
  const { perFileReport, ...summary } = s;
  if (sha(canon({ badge: x.badge, spec: x.spec, specFingerprint: x.specFingerprint, summary, dominantTell: x.dominantTell })) !== x.hash) return no('the anchor does not match the counts: this verdict was changed after it was made');
  if (x.badge === true && s.survived !== 0) return no('the verdict claims a clean gate while mutants survived');
  const tally = `${s.killed} of ${s.mutants} mutants killed`;
  return {
    ok: true, kind: 'witness-verdict', anchor: x.hash,
    claim: { s: files.join(', '), p: 'mutation gate', o: x.badge === true ? `clean, ${tally}` : `${tally}, ${s.survived} survived` },
    provenance: `witness verdict, anchor ${x.hash}`, check_method: `witness re-run, gate ${x.specFingerprint}`,
  };
}
// a witness receipt carries the anchor and the headline counts: it is read as it stands, and re-running is its check
function receiptClaim(x) {
  const v = x.verdict, b = x.benchmark;
  if (!(str(x.repo) && HEX.test(raw(x.hash)) && HEX.test(raw(b.fingerprint)) && typeof v.badge === 'boolean' && Number.isInteger(v.core) && Number.isInteger(v.nonCore))) return no('not a witness receipt');
  if (x.admissible === true && v.badge !== true) return no('the receipt claims a pass its own verdict does not support');
  return {
    ok: true, kind: 'witness-receipt', anchor: x.hash,
    claim: { s: str(x.repo), p: 'mutation gate', o: `${v.badge ? 'passes' : 'does not pass'}, ${v.core} mutants killed, ${v.nonCore} survived` },
    provenance: `witness receipt, anchor ${x.hash}`, check_method: `witness re-run, gate ${b.fingerprint}`,
  };
}
export function readWitness(x) {
  try {
    if (isObj(x) && isObj(x.summary)) return verdictClaim(x);
    if (isObj(x) && isObj(x.verdict) && isObj(x.benchmark)) return receiptClaim(x);
    return no('not a witness verdict or receipt');
  } catch { return no('not a witness verdict or receipt'); }
}

// the record is sealed here as a proposal: this side is a proposer, so it never claims to have retained anything
function finish(a, evidence) {
  const s = seal({ ...a, status: 'provisional', confidence: 0 });
  if (!s.ok) return s;
  const r = s.record;
  if ([r.claim.s, r.claim.p, r.claim.o, r.provenance, r.check_method].some((f) => f.length > LIMIT.field)) return no('each part of a record is at most 2,000 characters');
  return { ok: true, record: r, evidence };
}

export function witness(input) {
  try {
    const x = isObj(input) ? input : {};
    if (x.witness !== undefined) {
      const w = readWitness(x.witness);
      if (!w.ok) return w;
      const claim = str(x.subject) ? { ...w.claim, s: str(x.subject) } : w.claim;
      return finish({ claim, provenance: w.provenance, check_method: w.check_method }, { kind: w.kind, anchor: w.anchor });
    }
    const c = isObj(x.claim) ? x.claim : {};
    let method = str(x.check_method), evidence = { kind: 'asserted' };
    if (str(x.source) || str(x.quote)) {
      const cited = cite(x.source, x.quote, c.o);
      if (!cited.ok) return cited;
      evidence = { kind: 'cited', source_sha256: cited.source_sha256, quote: cited.quote };
      method = `cite-or-refuse: quote sha256:${cited.quote_sha256} in source sha256:${cited.source_sha256}${method ? `; ${method}` : ''}`;
    }
    return finish({ claim: c, provenance: x.provenance, check_method: method }, evidence);
  } catch { return no('that input could not be read'); }
}

// envelope(record) → one record, its six fields, in canonical order; nothing else of this side crosses
export function envelope(record) {
  if (!intact(record)) return null;
  const { claim, provenance, check_method, status, confidence, sha256 } = record;
  const text = canon({ v: WIRE, record: { claim: { s: claim.s, p: claim.p, o: claim.o }, provenance, check_method, status, confidence, sha256 } });
  return utf8(text).length > LIMIT.envelope ? null : text;
}

// receiptHash(reply) → the hash of everything the far end said, apart from the hash itself and the signature over it
export function receiptHash(reply) {
  if (!isObj(reply)) return '';
  const { receipt_sha256, signature, ...body } = reply;
  return sha(canon(body));
}

const fromB64 = (t) => Uint8Array.from(atob(raw(t)), (c) => c.charCodeAt(0));
// verifyReply(reply) → whether the far end's Ed25519 signature over its receipt hash holds, and whose key it is
export async function verifyReply(reply) {
  const s = isObj(reply) ? reply.signature : null;
  if (!isObj(s)) return { present: false, valid: false, fingerprint: null };
  try {
    const key = await globalThis.crypto.subtle.importKey('raw', fromB64(s.public_key), { name: 'Ed25519' }, false, ['verify']);
    const valid = await globalThis.crypto.subtle.verify({ name: 'Ed25519' }, key, fromB64(s.sig), utf8(raw(reply.receipt_sha256)));
    return { present: true, valid, fingerprint: sha(s.public_key).slice(0, 16) };
  } catch { return { present: true, valid: false, fingerprint: null }; }
}

// settle(sent, replyText, { pin }) → the outcome. `sent` is the envelope this side sealed and put on the wire; `pin`
// is the far end's key fingerprint seen before at this address, so a swapped or stripped key is caught
export async function settle(sent, replyText, options) {
  const pin = (isObj(options) && str(options.pin)) || null;
  const checks = [];
  const out = (outcome, more) => ({ outcome, ok: outcome === 'crossed-and-verified', checks, sealed: null, returned: null, wire: null, key: null, reply: null, ...more });
  try {
    const msg = parse(sent), record = msg ? msg.record : null;
    if (!intact(record)) return out('not-sent', {});
    const reply = parse(replyText);
    if (!reply || reply.v !== REPLY) return out('no-reply', { sealed: record.sha256 });
    const wire = sha(sent), sig = await verifyReply(reply), back = reply.record;
    const check = (id, ok, yes, not) => checks.push({ id, ok: ok === true, detail: ok === true ? yes : not });
    check('reply', receiptHash(reply) === reply.receipt_sha256, 'the reply is exactly what the far end sealed', 'the reply was changed after the far end sealed it');
    check('signature', sig.present ? sig.valid : true, sig.present ? `the reply is signed by key ${sig.fingerprint}` : 'the reply is not signed', 'the signature on the reply does not hold');
    check('key', pin === null || sig.fingerprint === pin, pin === null ? 'no earlier key to compare at this address' : 'the far end uses the key seen before', 'not the key seen before at this address');
    check('accepted', reply.match === true && reply.held_as !== 'refused', str(reply.why) || 'the far end accepted it', str(reply.why) || 'the far end did not accept it');
    check('record', reply.record_sha256 === record.sha256 && intact(back) && back.sha256 === record.sha256, 'the far end computed the same record hash', 'the far end holds a different record hash from ours');
    check('bytes', reply.wire_sha256 === wire, 'every byte arrived as it was sent', 'the bytes that arrived are not the bytes sent');
    const [whole_, signed, keyed, taken, same, bytes] = checks.map((c) => c.ok);
    const outcome = !whole_ || !signed ? 'reply-altered' : !keyed ? 'key-changed' : !taken ? 'refused' : !same || !bytes ? 'not-the-same' : 'crossed-and-verified';
    return out(outcome, { sealed: record.sha256, returned: raw(reply.record_sha256) || null, wire: { sent: wire, received: raw(reply.wire_sha256) || null }, key: sig.fingerprint, reply });
  } catch { return out('no-reply', {}); }
}

// exportCrossing → the whole crossing as one file: what was sent, what came back, and the outcome, under one hash
export function exportCrossing(c) {
  const x = isObj(c) ? c : {};
  const body = { v: CROSSING, at: str(x.at), to: str(x.to), sent: raw(x.sent), reply: isObj(x.reply) ? x.reply : null, outcome: str(x.outcome) };
  return { ...body, sha256: sha(canon(body)) };
}

// verifyCrossing(file) → settle the file again from its own parts; the file passes when nothing in it was changed
export async function verifyCrossing(x, options) {
  const bad = (why) => ({ ok: false, why, outcome: null, checks: [], sealed: null, returned: null, key: null });
  try {
    if (!isObj(x) || x.v !== CROSSING) return bad('not a crossing receipt');
    const { sha256, ...body } = x;
    const s = await settle(x.sent, JSON.stringify(x.reply), options);
    const file = sha(canon(body)) === sha256, same = s.outcome === x.outcome;
    const checks = [{ id: 'file', ok: file, detail: 'the file is exactly as it was exported' }, { id: 'outcome', ok: same, detail: `re-run here: ${s.outcome}` }, ...s.checks];
    return { ok: file && same, why: file && same ? 'the receipt checks out' : 'this file does not check out', outcome: s.outcome, checks, sealed: s.sealed, returned: s.returned, key: s.key };
  } catch { return bad('not a crossing receipt'); }
}

// askCrossed → supported, contradicted or unknown, using only records that crossed, verified again here, and were
// retained by the far end's own checks. A record that never crossed cannot ground anything.
export async function askCrossed(question, crossings, options) {
  const held = [];
  for (const x of Array.isArray(crossings) ? crossings : []) {
    const v = await verifyCrossing(x, options);
    if (v.ok && v.outcome === 'crossed-and-verified' && x.reply.held_as === 'retained') held.push(x.reply.record);
  }
  return { verdict: ground(question, held, new Set()), held: held.length };
}

// reverifySource(record, source) → the record against the source as it is now: a changed source demotes it
export function reverifySource(record, source) {
  const m = /source sha256:([0-9a-f]{64})/.exec(str(isObj(record) ? record.check_method : ''));
  if (!m) return no('this record was not sealed against a source');
  if (!str(source)) return no('paste the source as it reads now');
  const now = sha(lf(source));
  return { ok: true, unchanged: now === m[1], status: reverify({ ...record, source_sha256: m[1] }, now).status };
}

// tally(results) → every crossing must come back with a verified record
export function tally(results) {
  const list = Array.isArray(results) ? results : [];
  return meter(list.map((r) => ({ returned: isObj(r) && r.ok === true && isObj(r.reply) ? r.reply.record : null })), 1);
}

export default { WIRE, REPLY, CROSSING, LIMIT, sha, canon, whole, cite, readWitness, witness, envelope, receiptHash, verifyReply, settle, exportCrossing, verifyCrossing, askCrossed, reverifySource, tally };
