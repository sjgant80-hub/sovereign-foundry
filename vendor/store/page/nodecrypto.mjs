// nodecrypto.mjs — the one thing the seam's kernels take from node, createHash('sha256'), done in the browser with this
// store's own SHA-256. Text in, hex out, which is all the kernels ask of it. test/seam.test.mjs holds it to node's own.
import { sha256 } from '../kernel/sha256.mjs';

export function createHash() {
  let data = '';
  return {
    update(s) { data += String(s); return this; },
    digest() { return sha256(data); },
  };
}
