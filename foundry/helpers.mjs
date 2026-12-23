// helpers.mjs — the editor's decisions, apart from the screen: the shape a spec is edited in, the sentences of a source,
// the next free id, a file as base64, and which part of the editor a problem belongs to. Pure.
const arr = (x) => (Array.isArray(x) ? x : []);
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const obj = (x) => (isObj(x) ? x : {});

/** shape(spec) → the spec with every list it edits present, so a control always has somewhere to write */
export function shape(spec) {
  const s = obj(spec);
  s.subject = obj(s.subject);
  s.groups = arr(s.groups).map(obj);
  s.sources = arr(s.sources).map(obj);
  s.obligations = arr(s.obligations).map((o) => {
    const x = obj(o);
    x.cite = obj(x.cite);
    x.anchors = arr(x.anchors);
    x.proves = arr(x.proves);
    return x;
  });
  s.proof = obj(s.proof);
  s.proof.bids = arr(s.proof.bids).map((b) => {
    const x = obj(b);
    x.supplier = arr(x.supplier);
    x.records = arr(x.records).map(obj);
    x.expect = obj(x.expect);
    return x;
  });
  s.proof.paraphrases = arr(s.proof.paraphrases).map(obj);
  s.roles = arr(s.roles).map(obj);
  s.limits = arr(s.limits);
  s.start = arr(s.start);
  return s;
}

/** sentences(text) → the sentences of a source, in order, long enough to quote */
export function sentences(text) {
  return String(text ?? '').replace(/-\s*\n\s*/g, '-').replace(/\s+/g, ' ').split(/(?<=[.;:!?])\s+(?=[A-Z("“0-9])/).map((x) => x.trim()).filter((x) => x.length >= 24 && x.length <= 400);
}

export const nextId = (list, prefix) => { let n = list.length + 1; while (list.some((x) => x.id === `${prefix}${n}`)) n++; return `${prefix}${n}`; };
export const toBase64 = (bytes) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));

/** targetOf(problem) → { kind, index } the part of the editor that a problem belongs to */
export function targetOf(where) {
  const m = String(where).match(/^(obligations|sources|proof\.bids)\[(\d+)\]/);
  if (m) return { kind: m[1] === 'obligations' ? 'obligation' : m[1] === 'sources' ? 'source' : 'bid', index: Number(m[2]) };
  if (/^proof\.paraphrases/.test(where)) return { kind: 'reworded' };
  if (/^(groups|sources|obligations)/.test(where)) return { kind: where.startsWith('groups') ? 'groups' : where.startsWith('sources') ? 'sources' : 'obligations' };
  if (/^proof/.test(where)) return { kind: 'samples' };
  if (/^(roles|limits|start)/.test(where)) return { kind: 'people' };
  return { kind: 'product' };
}

export default { shape, sentences, nextId, toBase64, targetOf };
