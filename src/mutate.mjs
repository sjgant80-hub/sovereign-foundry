// mutate.mjs — the planted bugs of the gate. A proof that cannot fail proves nothing, so the Foundry breaks the product on
// purpose and demands that its own proof notices:
//   words   one evidence word is dropped from one obligation: a planted line must stop counting, or the word is proven by
//           nothing (write a line that leans on it)
//   code    witness's mutation operators over the three files that decide what counts — the vendored evidence adapter, the
//           stricter reading laid over it and the reader's Word door: each mutant is loaded in place of the real file and the product's proof battery runs
//           against it. A mutant the proof cannot tell from the real file is a hole, unless it is on the reviewed list below,
//           with its reason
// Pure apart from loading the mutants. The same spec and the same cubes give the same counts.
import { load } from './loader.mjs';
import { battery, read, PROBE } from './prove.mjs';
import { setOf, clean } from './spec.mjs';

export const ADAPTER = 'vendor/src/evidence.mjs';
export const STRICT = 'src/strict.mjs';
export const DOCS = 'src/docs.mjs';
export const WITNESS = 'vendor/witness/witness.mjs';
export const TARGETS = [[ADAPTER, 'E'], [STRICT, 'S'], [DOCS, 'R']];

/** witnessCore(source) → the parts of witness that run anywhere: the operators, the mutant maker and the hostile inputs.
 *  The rest of witness writes files and spawns test runs, so it is cut away; what is left is its own text, unchanged. */
export function witnessCore(source) {
  const cut = (from, to) => {
    const a = source.indexOf(from), b = a === -1 ? -1 : source.indexOf(to, a);
    if (b === -1) throw new Error(`witness is not the pinned one: "${from}" was not found`);
    return source.slice(a, b);
  };
  return `${cut('export const OPERATORS', '// Run the mutation gate:')}\n${cut('export function hostileInputs()', '// Throw the battery at')}`;
}

/** REVIEWED — mutants that no proof can tell from the real code, each with why. Keyed by the file and the line's own text. */
export const REVIEWED = [];

const te = new TextEncoder();
const oneDoc = (lines) => [{ name: 'planted.txt', bytes: te.encode(lines.join('\n')) }];

/** wordMutants(engine, spec) → { total, passed, failures }: drop each evidence word in turn and look for a line that stops counting */
export function wordMutants(engine, spec) {
  const s = clean(spec), out = { total: 0, passed: 0, failures: [] };
  for (const o of s.obligations) {
    for (const word of o.anchors) {
      out.total++;
      const without = { ...s, obligations: s.obligations.map((x) => (x.id === o.id ? { ...x, anchors: x.anchors.filter((y) => y !== word) } : x)) };
      const brief = engine.E.briefFor(setOf(without), { name: PROBE, identifiers: [PROBE] });
      const counts = (line) => read(engine, brief, setOf(without), oneDoc([PROBE, line])).results.find((r) => r.id === o.id)?.status === 'evidenced';
      const lost = brief.ok !== true || o.proves.some((line) => !counts(line));
      if (lost) out.passed++;
      else out.failures.push({ kind: 'words', obligation: o.id, word, what: `no planted line depends on "${word}": write one that uses it and none of the other evidence words` });
    }
  }
  return out;
}

const lineText = (source, line) => String(source.split('\n')[line - 1] || '').trim();

/** codeMutants(engine, spec, { files, urls, mutants, reviewed, onStep }) → { total, passed, survivors, reviewed } */
export async function codeMutants(engine, spec, opts) {
  const { files, urls, mutants, reviewed = REVIEWED, onStep } = opts;
  const list = TARGETS.flatMap(([file, key]) => mutants(files[file]).map((m) => ({ ...m, file, key })));
  const out = { total: list.length, passed: 0, survivors: [], reviewed: [] };
  for (let i = 0; i < list.length; i++) {
    const m = list[i], text = lineText(files[m.file], m.line);
    let killed = false;
    try {
      const { modules } = await load(files, [m.file], { overrides: { [m.file]: m.source }, have: urls, makeUrl: opts.makeUrl, revoke: true });
      killed = battery({ ...engine, [m.key]: modules.get(m.file) }, spec, { stopAtFirst: true }).failures.length > 0;
    } catch { killed = true; }   // a mutant that does not load or run is caught by that
    if (killed) out.passed++;
    else {
      const known = reviewed.find((r) => r.file === m.file && r.line === text && r.from === m.from && r.to === m.to && String(r.why || '').length >= 20);
      if (known) { out.passed++; out.reviewed.push({ file: m.file, line: m.line, from: m.from, to: m.to, why: known.why }); }
      else out.survivors.push({ file: m.file, line: m.line, from: m.from, to: m.to, text });
    }
    if (onStep) await onStep(i + 1, list.length, out);
  }
  return out;
}

export default { ADAPTER, STRICT, DOCS, WITNESS, TARGETS, REVIEWED, witnessCore, wordMutants, codeMutants };
