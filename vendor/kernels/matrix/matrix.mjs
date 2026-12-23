// matrix.mjs — the compliance-proof engine. An obligation set is DATA (data/regimes/<id>.json): for each obligation, the
// regime it belongs to, the words of its primary source, the console feature that answers it, and a proof that must
// resolve against a RECORDED artifact (the live walk, the gate record, the vendored-kernel hashes). The engine renders
// that data and nothing else:
//   - a row whose citation has not been verified against its primary source (data/cites.json) is WITHHELD: it is not
//     shown, and it is counted as withheld;
//   - a proof cell shows only what the record holds: its numbers are read from the artifact, and a check the record does
//     not meet shows the row as not proven, never as a pass.
// A new regime is a new data file on this base: nothing here names a regulation.
//   at(o, 'a.b.c')                      the value at a path, or undefined
//   fill(text, artifacts)               '{walk.findings} documents' with the recorded value, or null when one is missing
//   fillAll(map, artifacts)             every template of a map, filled or null
//   check(c, artifacts, cited)          one check against the record: { artifact, path, expect | min } | { artifact, step } | { cite: true }
//   problems(row, regimeIds)            why a row cannot be shown at all (what it lacks)
//   verified(x, cites)                  the citation of a row or an exposure item is on record as found, for these exact quotes
//   resolve(sets, artifacts, cites)     → { sets: [{ set, rows: [{ row, bad, shown, proven, text }] }], summary }
//   render(resolved), renderExposure(sets, cites), summaryLine(summary)      the HTML the page shows
// Pure and total: hostile input never throws.
const str = (x) => (typeof x === 'string' ? x : '');
const arr = (x) => (Array.isArray(x) ? x : []);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const FORMAT = 'compliance-regime/1';

export function at(o, path) {
  let v = o;
  for (const k of str(path).split('.')) v = v?.[k];
  return v;
}

export function fill(text, artifacts) {
  let whole = true;
  const out = str(text).replace(/\{(\w+)\.([\w.]+)\}/g, (m, a, p) => {
    const v = at(artifacts?.[a], p);
    if (['number', 'string'].includes(typeof v)) return String(v);
    whole = false;
    return m;
  });
  return whole ? out : null;
}

export function fillAll(map, artifacts) {
  return Object.fromEntries(Object.entries(Object(map)).map(([k, t]) => [k, fill(t, artifacts)]));
}

export function check(c, artifacts, cited) {
  if (c?.cite === true) return cited === true;
  const a = artifacts?.[c?.artifact];
  if (typeof c?.step === 'string') return arr(a?.steps).some((s) => s?.name === c.step && s?.ok === true);
  const v = at(a, c?.path);
  if (typeof c?.min === 'number') return typeof v === 'number' && v >= c.min;
  return Object.hasOwn(Object(c), 'expect') && v === c.expect;
}

/** quotesOf(cite) → the quoted words of the primary source: one string or several, empty ones dropped */
export const quotesOf = (cite) => [cite?.quote].flat().filter((q) => str(q) !== '');

const citeProblems = (cite) => {
  const out = [];
  if (str(cite?.label) === '') out.push('no cite label');
  if (!/^https:\/\/\S+$/.test(str(cite?.url))) out.push('the cite url is not https');
  if (quotesOf(cite).length === 0) out.push('no quote from the primary source');
  return out;
};

const NEED = ['id', 'obligation', 'feature'];
export function problems(row, regimeIds) {
  const out = NEED.filter((k) => str(row?.[k]) === '').map((k) => `no ${k}`);
  if (!arr(regimeIds).includes(row?.regime)) out.push('no such regime in this set');
  out.push(...citeProblems(row?.cite));
  if (str(row?.proof?.text) === '') out.push('no proof text');
  if (arr(row?.proof?.checks).length === 0) out.push('no proof check');
  return out;
}

export function verified(x, cites) {
  const rec = cites?.items?.[x?.id];
  return rec?.found === true && JSON.stringify(rec.quotes) === JSON.stringify(quotesOf(x?.cite));
}

export function resolve(sets, artifacts, cites) {
  const out = arr(sets).map((set) => {
    const ids = arr(set?.regimes).map((g) => g?.id);
    return { set, rows: arr(set?.rows).map((row) => {
      const bad = problems(row, ids), shown = bad.length === 0 && verified(row, cites);
      const text = shown ? fill(row.proof.text, artifacts) : null;
      const proven = text !== null && arr(row?.proof?.checks).every((c) => check(c, artifacts, true));
      return { row, bad, shown, proven, text };
    }) };
  });
  const all = out.flatMap((s) => s.rows), shown = all.filter((r) => r.shown), proven = shown.filter((r) => r.proven);
  return { sets: out, summary: { rows: all.length, shown: shown.length, withheld: all.length - shown.length, proven: proven.length, unbacked: shown.length - proven.length, regimes: new Set(shown.map((r) => r.row.regime)).size } };
}

const quotesHTML = (cite) => quotesOf(cite).map((q) => `<q>${esc(q)}</q>`).join(' ');
const citeLinks = (cite) => `<a class="mx-cite" href="${esc(cite.url)}" target="_blank" rel="noopener">${esc(cite.label)} ↗</a>${str(cite.mirror) === '' ? '' : ` <a class="mx-cite" href="${esc(cite.mirror)}" target="_blank" rel="noopener">archived copy ↗</a>`}`;

function rowHTML(r) {
  const { row } = r;
  const scope = str(row.scope) === '' ? '' : `<span class="mx-scope">Scope: ${esc(row.scope)}</span>`;
  const src = str(row.proof.href) === '' ? '' : ` <a class="mx-src" href="${esc(row.proof.href)}">the record ↗</a>`;
  const proof = r.proven ? `<span class="mx-ok">${esc(r.text)}</span>${src}` : '<span class="mx-wait">not proven on the record: sealing now</span>';
  return `<tr><td data-h="Obligation"><p>${esc(row.obligation)}</p>${quotesHTML(row.cite)} ${citeLinks(row.cite)}</td><td data-h="How the console answers it"><p>${esc(row.feature)}</p>${scope}</td><td data-h="Proof you can check">${proof}</td></tr>`;
}

export function render(resolved) {
  return arr(resolved?.sets).map(({ set, rows }) => arr(set?.regimes).map((g) => {
    const mine = arr(rows).filter((r) => r.shown && r.row.regime === g?.id);
    if (!mine.length) return '';
    return `<details class="mx-group"><summary><b>${esc(g.name)}</b><span class="mx-count">${mine.filter((r) => r.proven).length} of ${mine.length} proven on the record</span></summary><table class="mx"><thead><tr><th>Obligation</th><th>How the console answers it</th><th>Proof you can check</th></tr></thead><tbody>${mine.map(rowHTML).join('')}</tbody></table></details>`;
  }).join('')).join('');
}

export function renderExposure(sets, cites) {
  const items = arr(sets).flatMap((set) => arr(set?.exposure)).filter((x) => str(x?.claim) !== '' && citeProblems(x?.cite).length === 0 && verified(x, cites));
  if (!items.length) return '<p class="mx-wait">sealing now</p>';
  return `<ul class="mx-exposure">${items.map((x) => `<li><p>${esc(x.claim)}</p>${quotesHTML(x.cite)} ${citeLinks(x.cite)}</li>`).join('')}</ul>`;
}

export function summaryLine(s) {
  return `${s?.shown ?? 0} obligations · ${s?.regimes ?? 0} regimes · ${s?.proven ?? 0} proven on the record · ${s?.unbacked ?? 0} unbacked${s?.withheld ? ` · ${s.withheld} withheld until verified` : ''}`;
}

export default { FORMAT, at, fill, fillAll, check, quotesOf, problems, verified, resolve, render, renderExposure, summaryLine };
