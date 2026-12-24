// femto-cube/src/coordinator.mjs, lines 13 to 58, as they stand there (see SOURCE.json)
/** entropy(p) → the normalised Shannon entropy of a distribution in [0, 1]; NaN when p is not a distribution over at least two labels */
export function entropy(p) {
  if (!Array.isArray(p) || p.length < 2 || !p.every((x) => typeof x === 'number' && x >= 0 && x <= 1)) return NaN;
  return -p.reduce((a, x) => a + (x > 0 ? x * Math.log(x) : 0), 0) / Math.log(p.length);
}


/** baseline(prior) → the starting state { n, mean, v } from a prior { mean, sd, n } (n = how many observations the prior counts as); a bad prior starts empty */
export function baseline(prior) {
  const p = prior && typeof prior === 'object' ? prior : {};
  const ok = [p.mean, p.sd, p.n].every((x) => typeof x === 'number' && Number.isFinite(x) && x >= 0);
  return ok ? { n: p.n, mean: p.mean, v: p.sd * p.sd } : { n: 0, mean: 0, v: 0 };
}

/** observe(state, h, W) → the state after one more entropy h: running mean and variance over about the last W observations (exponential forgetting once n reaches W); a NaN h is ignored */
export function observe(s, h, W) {
  if (!Number.isFinite(h)) return s;
  const n = Math.min(s.n + 1, W), d = h - s.mean, mean = s.mean + d / n;
  return { n, mean, v: s.v + (d * (h - mean) - s.v) / n };
}

/** threshold(state, k) → baseline + k * spread */
export const threshold = (s, k) => s.mean + k * Math.sqrt(Math.max(s.v, 0));

/** stream(hs, cfg) → one entry per entropy of a stream in time order: { h, thr, route }. cfg = { prior, k, W }. route: h is above the threshold of the baseline of the records
 *  BEFORE it (a NaN h — a femto that could not answer — always routes). The baseline then folds h in. Labeled or not, every record of the stream feeds the baseline; no label is read. */
export function stream(hs, cfg) {
  const c = cfg && typeof cfg === 'object' ? cfg : {};
  let s = baseline(c.prior);
  const out = [];
  for (const h of Array.isArray(hs) ? hs : []) {
    const thr = threshold(s, c.k);
    out.push({ h, thr, route: !(h <= thr) });
    s = observe(s, h, c.W);
  }
  return out;
}

/** fixed(hs, tau) → the same shape as stream, with one constant threshold (the hardcoded rule the regulated one is measured against) */
export const fixed = (hs, tau) => (Array.isArray(hs) ? hs : []).map((h) => ({ h, thr: tau, route: !(h <= tau) }));
