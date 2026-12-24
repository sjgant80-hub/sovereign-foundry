// assertion.mjs — the DSI bridge's shared language. Pure (deterministic, no I/O), never throws.
//
// Two sovereign estates trade VERIFIED value through one thin, content-hashed record and nothing else: Kar's genesis
// cousins GENERATE and propose; an assertion store (the DSI design is Gary W. Floyd's — see NOTICE) VERIFIES and
// retains. Neither side commits on the other's say-so, and neither side's insides cross.
//
//   seal(a)                    → { ok, record } | { ok: false, why }   the record, with sha256 of WHAT it claims
//                                (claim + provenance + check_method; status and confidence are not identity)
//   intact(r)                  → true when the record's sha256 still matches its content (no edit after sealing)
//   crossIn(r, from)           → { ok, record } the receiving side's gate: a proposal from the cousins arrives
//                                'provisional' whatever it claims (a sender cannot promote itself); from the store,
//                                only an intact record is accepted, status kept
//   split(records, held, seed) → { train, held, overlap } deterministic by content hash; overlap is always 0
//   groundable(r, trainShas)   → { ok, why } may this record ground a cousin answer? only intact, RETAINED, and NEVER
//                                trained on — the circular-grounding guard (the prime risk)
//   ground(claim, held, train) → 'supported' | 'contradicted' | 'unknown' against the groundable held records
//   reverify(r, sourceSha)     → the record, demoted to 'outstanding' when its source changed under it
//   hibernate(r, why)          → the record as a 'spore' (kept, never deleted) with the reason
//   meter(crossings, floor)    → { sent, verified, dropped, ratio, ok } every crossing must return a verified record
import { createHash } from 'node:crypto';

export const STATUS = Object.freeze(['provisional', 'retained', 'outstanding', 'spore']);
const str = (x) => (typeof x === 'string' ? x.trim() : '');
const norm = (s) => str(s).toLowerCase().replace(/\s+/g, ' ');
const sha = (o) => createHash('sha256').update(JSON.stringify(o)).digest('hex');
const identity = (r) => ({ s: norm(r.claim.s), p: norm(r.claim.p), o: norm(r.claim.o), provenance: str(r.provenance), check_method: str(r.check_method) });

export function seal(a) {
  const x = a !== null && typeof a === 'object' ? a : {};
  const c = x.claim !== null && typeof x.claim === 'object' ? x.claim : {};
  if (!str(c.s) || !str(c.p) || !str(c.o)) return { ok: false, why: 'a claim needs a subject, a predicate and an object' };
  if (!str(x.provenance)) return { ok: false, why: 'a claim needs its provenance (where it came from)' };
  if (!str(x.check_method)) return { ok: false, why: 'a claim needs the method that checks it' };
  const status = STATUS.includes(x.status) ? x.status : 'provisional';
  const conf = Number(x.confidence);
  const record = { claim: { s: str(c.s), p: str(c.p), o: str(c.o) }, provenance: str(x.provenance), check_method: str(x.check_method), status,
    confidence: Number.isFinite(conf) ? Math.min(1, Math.max(0, conf)) : 0 };
  return { ok: true, record: { ...record, sha256: sha(identity(record)) } };
}

export function intact(r) {
  return r !== null && typeof r === 'object' && r.claim !== null && typeof r.claim === 'object' && typeof r.sha256 === 'string' && r.sha256 === sha(identity(r));
}

export function crossIn(r, from) {
  if (!intact(r)) return { ok: false, why: 'the record does not match its own hash' };
  if (from === 'cousins') return { ok: true, record: { ...r, status: 'provisional' } };
  if (from === 'store') return { ok: true, record: { ...r } };
  return { ok: false, why: 'a record must come from the cousins or the store' };
}

export function split(records, heldFraction, seed) {
  const f = Number(heldFraction);
  const rs = (Array.isArray(records) ? records : []).filter(intact);
  const held = [], train = [];
  for (const r of rs) {
    const u = parseInt(sha({ k: r.sha256, seed: String(seed) }).slice(0, 8), 16) / 0x100000000;   // 0..1, fixed by content + seed
    (u < f ? held : train).push(r);
  }
  const trainShas = new Set(train.map((r) => r.sha256));
  return { train, held, overlap: held.filter((r) => trainShas.has(r.sha256)).length };
}

export function groundable(r, trainShas) {
  if (!intact(r)) return { ok: false, why: 'not intact' };
  if (r.status !== 'retained') return { ok: false, why: `status is ${r.status}, only a retained assertion grounds` };
  if (!(trainShas instanceof Set)) return { ok: false, why: 'the training list is unknown, so circular grounding cannot be ruled out' };
  if (trainShas.has(r.sha256)) return { ok: false, why: 'the cousins trained on this assertion: grounding on it would be circular' };
  return { ok: true };
}

export function ground(claim, held, trainShas) {
  const c = claim !== null && typeof claim === 'object' ? claim : {};
  const s = norm(c.s), p = norm(c.p), o = norm(c.o);
  if (!o) return 'unknown';   // a missing subject or predicate already matches no record below
  let verdict = 'unknown';
  for (const r of Array.isArray(held) ? held : []) {
    if (!groundable(r, trainShas).ok || norm(r.claim.s) !== s || norm(r.claim.p) !== p) continue;
    if (norm(r.claim.o) === o) return 'supported';
    verdict = 'contradicted';
  }
  return verdict;
}

export function reverify(r, sourceSha) {
  if (r === null || typeof r !== 'object') return r;
  const was = str(r.source_sha256);
  return was && str(sourceSha) && was !== str(sourceSha) ? { ...r, status: 'outstanding', demoted: 'its source changed under it' } : r;
}

export function hibernate(r, why) {
  if (r === null || typeof r !== 'object') return r;
  return { ...r, status: 'spore', spore: str(why) || 'kept, not deleted' };
}

export function meter(crossings, floor) {
  const cs = Array.isArray(crossings) ? crossings : [];
  const verified = cs.filter((c) => c && intact(c.returned)).length;
  const sent = cs.length, f = Number.isFinite(floor) ? floor : 0.5;
  const ratio = sent ? verified / sent : 0;
  return { sent, verified, dropped: sent - verified, ratio, ok: sent > 0 && ratio >= f };
}

export default { STATUS, seal, intact, crossIn, split, groundable, ground, reverify, hibernate, meter };
