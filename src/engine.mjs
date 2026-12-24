// engine.mjs — the cubes a product stands on, named once, and loaded from their source text. The Foundry page, the command
// line and every product it emits load the same files the same way, so what was proven is what runs.
//   ENGINE                      the entry modules of the engine, by the name the rest of the code calls them
//   MATRIX, ADAPTER, WITNESS    the other cubes
//   loadEngine(files, opts)     → { E, R, V, Rc, P, M, S, K, W, urls }  S is the stricter reading (strict.mjs); K is the
//                                 record of proved lines; W is witness's pure part, cut out of its own text
import { load } from './loader.mjs';
import { ADAPTER, STRICT, DOCS, WITNESS, witnessCore } from './mutate.mjs';

export const ENGINE = {
  E: ADAPTER,
  R: DOCS,
  V: 'vendor/kernels/defensible/src/review.mjs',
  Rc: 'vendor/kernels/defensible/src/receipt.mjs',
  P: 'vendor/kernels/defensible/src/protocol.mjs',
  M: 'vendor/kernels/matrix/matrix.mjs',
  S: STRICT,
  K: 'vendor/store/record/record.mjs',
};
export const CORE = 'witness-core.mjs';

export async function loadEngine(files, opts = {}) {
  const all = { ...files, [CORE]: witnessCore(files[WITNESS]) };
  const { modules, urls } = await load(all, [...Object.values(ENGINE), CORE], opts);
  const out = Object.fromEntries(Object.entries(ENGINE).map(([k, p]) => [k, modules.get(p)]));
  return { ...out, W: modules.get(CORE), urls };
}

export default { ENGINE, CORE, loadEngine };
