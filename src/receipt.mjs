// receipt.mjs — the mint receipt: a hash chain naming the spec, every cube by its hash, every gate by its counts, and
// the product by the hash of its bytes. No clock and no randomness, so the same spec and the same cubes give the same
// receipt wherever they are built.
//   sha256hex(data)        → the SHA-256 of text or bytes, as hex (the platform's own, not a cube's)
//   chain(entries)         → { format, genesis, entries, head }: each entry hashed onto the one before it
//   verifyChain(receipt)   → { ok, entries } | { ok:false, why, seq }   total: hostile input is a failed check
import { canonical } from '../vendor/kernels/defensible/src/protocol.mjs';

export const FORMAT = 'foundry-receipt/1';
export const GENESIS = 'foundry:genesis:1';
const te = new TextEncoder();

export async function sha256hex(data) {
  const bytes = typeof data === 'string' ? te.encode(data) : data;
  const d = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

const step = async (prev, entry) => sha256hex(canonical({ prev, ...entry }));

export async function chain(entries) {
  let head = await sha256hex(GENESIS);
  const out = [];
  for (const [i, e] of (Array.isArray(entries) ? entries : []).entries()) {
    const body = { seq: i + 1, ...e };
    const hash = await step(head, body);
    out.push({ ...body, prev: head, hash });
    head = hash;
  }
  return { format: FORMAT, genesis: await sha256hex(GENESIS), entries: out, head };
}

export async function verifyChain(receipt) {
  try {
    const r = receipt && typeof receipt === 'object' ? receipt : {};
    if (r.format !== FORMAT || !Array.isArray(r.entries)) return { ok: false, why: 'this is not a mint receipt', seq: 0 };
    let head = await sha256hex(GENESIS), n = 0;
    if (r.genesis !== head) return { ok: false, why: 'the receipt starts somewhere else', seq: 0 };
    for (const e of r.entries) {
      n++;
      const { hash, prev, ...body } = e;
      if (body.seq !== n || prev !== head || (await step(head, body)) !== hash) return { ok: false, why: 'an entry is not chained to the one before it', seq: n };
      head = hash;
    }
    if (r.head !== head) return { ok: false, why: 'the head is not the last entry', seq: n };
    return { ok: true, entries: n };
  } catch { return { ok: false, why: 'the receipt cannot be read', seq: 0 }; }
}

export default { FORMAT, GENESIS, sha256hex, chain, verifyChain };
