// canon.mjs — one canonical text for any plain value, and the SHA-256 of it. A receipt, a content address and the export all stand on this, so the
// same value gives the same bytes in Node and in a browser tab. Numbers that are not whole are rounded to six decimals first: the last bits of a
// float are the engine's, and a receipt must not depend on them. Pure and total: a value that cannot be written (a function, a cycle, a symbol) yields null.
import { sha256, hex } from '../vendor/light/sha256.mjs';

export const DECIMALS = 6;
const SCALE = 10 ** DECIMALS, MAX_DEPTH = 40;
const utf8 = (s) => new TextEncoder().encode(s);

/** quant(x) → x rounded to six decimals (whole numbers are kept as they are, minus zero is zero); null for a number that is not finite */
export function quant(x) {
  if (typeof x !== 'number' || !Number.isFinite(x)) return null;
  if (Number.isInteger(x)) return x + 0;
  const r = Math.round(x * SCALE) / SCALE;
  return r + 0;
}

class Unwritable extends Error {}
function write(v, depth) {
  if (depth > MAX_DEPTH) throw new Unwritable('too deep');
  if (v === null) return 'null';
  const t = typeof v;
  if (t === 'boolean') return v ? 'true' : 'false';
  if (t === 'number') { const q = quant(v); return q === null ? 'null' : JSON.stringify(q); }
  if (t === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map((x) => (x === undefined ? 'null' : write(x, depth + 1))).join(',') + ']';
  if (t === 'object') {
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) throw new Unwritable('not a plain object');
    const keys = Object.keys(v).filter((k) => v[k] !== undefined).sort();
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + write(v[k], depth + 1)).join(',') + '}';
  }
  throw new Unwritable(t);
}

/** canon(value) → the canonical text (keys sorted, numbers rounded), or null when the value cannot be written */
export function canon(v) {
  try { return write(v, 0); } catch { return null; }
}
/** sha(text) → the SHA-256 of the text's UTF-8 bytes, as 64 lowercase hex digits (a non-string is hashed as the empty text) */
export function sha(text) { return hex(sha256(utf8(typeof text === 'string' ? text : ''))); }
/** shaBytes(bytes) → the SHA-256 of a Uint8Array */
export function shaBytes(bytes) { return hex(sha256(bytes instanceof Uint8Array ? bytes : new Uint8Array(0))); }
/** digest(value) → the SHA-256 of the value's canonical text, or null when it cannot be written */
export function digest(v) { const c = canon(v); return c === null ? null : sha(c); }
/** address(bytesOrText) → 'sha256:<hex>', the content address of a file's bytes or a text */
export function address(x) { return 'sha256:' + (x instanceof Uint8Array ? shaBytes(x) : sha(x)); }

export default { quant, canon, sha, shaBytes, digest, address, DECIMALS };
