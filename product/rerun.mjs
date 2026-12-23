// rerun.mjs — the product's own gate, run again: the same cubes, the same spec, the same planted bugs, loaded afresh from
// their source text, and compared with what was recorded when the product was built. Pure apart from loading the cubes.
//   rerun(cubes, spec, onLine, opts) → [{ id, name, total, passed }] for G2 to G7 and the reworded lines
//   recorded(mint)                   → { gate id: { total, passed } } as built
//   agrees(built, result)            → the result's counts are the recorded ones
//   allAgree(built, results)         → every result agrees, and there is at least one
import { loadEngine } from '../src/engine.mjs';
import { battery } from '../src/prove.mjs';
import { wordMutants, codeMutants } from '../src/mutate.mjs';
import { sourcesGate, fuzzGate, integrityGate, paraphraseMeasure } from '../src/checks.mjs';
import { sha256hex } from '../src/receipt.mjs';

const tick = () => new Promise((r) => setTimeout(r, 0));

export async function rerun(cubes, spec, onLine, opts = {}) {
  const out = [];
  const say = async (id, name, g) => { out.push({ id, name, total: g.total, passed: g.passed }); if (onLine) await onLine(out); await tick(); };
  await say('sources', 'Quoted word for word', sourcesGate(spec));
  const engine = await loadEngine(cubes, { makeUrl: opts.makeUrl });
  await say('proof', 'The proof battery', battery(engine, spec));
  await say('words', 'Every evidence word proven', wordMutants(engine, spec));
  const step = async (i, n) => { if (i % 4 === 0 || i === n) { if (onLine) await onLine(out, `planted bug ${i} of ${n}`); await tick(); } };
  const c = await codeMutants(engine, spec, { files: cubes, urls: engine.urls, mutants: engine.W.mutants, makeUrl: opts.makeUrl, onStep: step });
  await say('code', 'Planted bugs in the decision code', c);
  await say('fuzz', 'Hostile input', fuzzGate(engine, spec));
  await say('integrity', 'Cube bytes equal their pins', await integrityGate(cubes, sha256hex));
  const p = paraphraseMeasure(engine, spec);
  await say('reworded', 'Reworded evidence found', { total: p.total, passed: p.caught });
  return out;
}

export const recorded = (mint) => ({
  ...Object.fromEntries(mint.gates.map((g) => [g.id, { total: g.total, passed: g.passed }])),
  reworded: { total: mint.paraphrase.total, passed: mint.paraphrase.caught },
});

export const agrees = (built, result) => built[result.id] !== undefined && built[result.id].total === result.total && built[result.id].passed === result.passed;

export const allAgree = (built, results) => results.length > 0 && results.every((g) => agrees(built, g));

export default { rerun, recorded, agrees, allAgree };
