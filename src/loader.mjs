// loader.mjs — runs ES modules from their source text, in a browser tab or in Node, with nothing installed and nothing
// rewritten except the import addresses. Each module becomes its own blob: URL (data: URL in Node) with its relative
// imports pointed at the URLs of the modules it names, so what runs is the pinned source itself. The Foundry loads the
// vendored cubes this way, a product loads its own cubes this way, and the mutation gate swaps one module for a mutant.
//   resolvePath(from, spec) → the path a relative import names      depsOf(path, source) → the paths a module imports
//   order(files, entries)   → dependencies first                    rewrite(path, source, urls) → source with addresses in place
//   load(files, entries, opts) → { modules: Map(path → namespace), urls }   opts: { overrides, have, makeUrl, revoke }
// Pure apart from the URLs it makes: a missing file or an import cycle throws with its name.
export const IMPORT = /(\bfrom\s*|\bimport\s*\(\s*|^[ \t]*import\s+)(['"])(\.{1,2}\/[^'"\n]*|node:crypto)\2/gm;
// the one part of Node a cube asks for (the seam under the record hashes with it), and the vendored file that answers it in
// a tab and in Node alike, so both run the same bytes
export const STANDS_IN = new Map([['node:crypto', 'vendor/store/page/nodecrypto.mjs']]);

export function resolvePath(from, spec) {
  if (STANDS_IN.has(spec)) return STANDS_IN.get(spec);
  const parts = String(from).split('/');
  parts.pop();
  for (const p of String(spec).split('/')) {
    if (p === '.' || p === '') continue;
    if (p === '..') { if (parts.length === 0) return null; parts.pop(); } else parts.push(p);
  }
  return parts.join('/');
}

export function depsOf(path, source) {
  const out = [];
  for (const m of String(source).matchAll(IMPORT)) {
    const to = resolvePath(path, m[3]);
    if (to !== null && !out.includes(to)) out.push(to);
  }
  return out;
}

export function order(files, entries) {
  const out = [], state = new Map();
  const visit = (p, chain) => {
    if (state.get(p) === 'done') return;
    if (state.get(p) === 'open') throw new Error(`the imports go round in a circle: ${[...chain, p].join(' → ')}`);
    if (typeof files[p] !== 'string') throw new Error(`no such module: ${p}${chain.length ? ` (imported by ${chain[chain.length - 1]})` : ''}`);
    state.set(p, 'open');
    for (const d of depsOf(p, files[p])) visit(d, [...chain, p]);
    state.set(p, 'done');
    out.push(p);
  };
  for (const e of entries) visit(e, []);
  return out;
}

export function rewrite(path, source, urls) {
  return String(source).replace(IMPORT, (m, lead, q, spec) => {
    const to = resolvePath(path, spec), url = urls.get(to);
    if (!url) throw new Error(`${path}: ${spec} was not loaded first`);
    return `${lead}${q}${url}${q}`;
  });
}

const b64 = (s) => (typeof Buffer !== 'undefined' ? Buffer.from(s, 'utf8').toString('base64') : btoa(unescape(encodeURIComponent(s))));
export function makeUrlFor(code) {
  if (typeof window !== 'undefined' && typeof URL.createObjectURL === 'function') return URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  return `data:text/javascript;base64,${b64(code)}`;
}

/** load(files, entries, { overrides, have }) — `have` is an earlier load's urls: modules not overridden keep theirs, so a
 *  mutant costs one new module, not the whole graph. A module that imports an overridden module is loaded again too. */
export async function load(files, entries, opts = {}) {
  const overrides = opts.overrides || {}, makeUrl = opts.makeUrl || makeUrlFor;
  const all = { ...files, ...overrides };
  const list = order(all, entries);
  const stale = new Set(Object.keys(overrides));
  const urls = new Map(), made = [];
  for (const p of list) {
    const deps = depsOf(p, all[p]);
    if (deps.some((d) => stale.has(d))) stale.add(p);
    if (opts.have && opts.have.has(p) && !stale.has(p)) { urls.set(p, opts.have.get(p)); continue; }
    const code = `${rewrite(p, all[p], urls)}\n//# sourceURL=foundry/${p}`;
    const url = makeUrl(code);
    urls.set(p, url);
    made.push(url);
  }
  const modules = new Map();
  for (const e of entries) modules.set(e, await import(urls.get(e)));
  if (opts.revoke) for (const u of made) if (u.startsWith('blob:')) URL.revokeObjectURL(u);
  return { modules, urls };
}

export default { IMPORT, STANDS_IN, resolvePath, depsOf, order, rewrite, makeUrlFor, load };
