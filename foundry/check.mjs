// check.mjs — is a product page what this Foundry builds from a spec? The page is rebuilt here from the spec it carries
// (or the spec in the editor) and compared byte for byte; a mint receipt given with it is checked link by link.
//   dataOf(html)               → the { spec, set, mint } a product page carries, or null
//   firstDifference(a, b)      → { line, ours, theirs } | null
//   compare({ html, spec, receipt, cubes, assets, standard, line }) → { ok, verdict, notes }
//   mountCheck({ document, editor, cubes, assets, standard })
import { runBuild, gateLine } from './build.mjs';
import { verifyChain, sha256hex } from '../src/receipt.mjs';
import { maker, paint } from './dom.mjs';

export function dataOf(html) {
  const m = String(html).match(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/);
  if (!m) return null;
  try { const data = JSON.parse(m[1]); return data && data.spec && data.mint ? data : null; } catch { return null; }
}

export function firstDifference(a, b) {
  const x = String(a).split('\n'), y = String(b).split('\n');
  const i = Array.from({ length: Math.max(x.length, y.length) }, (_, k) => k).find((k) => x[k] !== y[k]);
  return i === undefined ? null : { line: i + 1, ours: String(x[i] ?? '').slice(0, 160), theirs: String(y[i] ?? '').slice(0, 160) };
}

export async function compare({ html, spec, receipt, cubes, assets, standard, line, makeUrl }) {
  const notes = [];
  const data = dataOf(html);
  const use = spec || data?.spec;
  if (!use) return { ok: false, verdict: 'This is not a Foundry product page: it carries no spec.', notes };
  const r = await runBuild({ spec: use, cubes, assets, standard, line, makeUrl });
  if (!r.ok) return { ok: false, verdict: 'The spec does not pass the gate today, so no product comes from it.', notes: r.refusals.slice(0, 8).map((x) => x.what) };
  const mine = r.product.files['index.html'];
  const same = mine === html;
  if (!same) {
    const theirCubes = new Map((data?.mint?.cubes || []).map((c) => [c.path, c.sha256]));
    const moved = r.mint.cubes.filter((c) => theirCubes.has(c.path) && theirCubes.get(c.path) !== c.sha256).map((c) => c.path);
    if (moved.length) notes.push(`The page carries other versions of: ${moved.join(', ')}.`);
    const at = firstDifference(mine, html);
    if (at) notes.push(`First difference at line ${at.line}: built here "${at.ours}", in the file "${at.theirs}".`);
  }
  if (receipt) {
    let parsed = null;
    try { parsed = JSON.parse(receipt); } catch { notes.push('The receipt is not JSON.'); }
    if (parsed) {
      const v = await verifyChain(parsed);
      if (!v.ok) notes.push(`The receipt is broken at entry ${v.seq}: ${v.why}.`);
      else {
        const named = parsed.entries.find((e) => e.type === 'product');
        const fits = !!named && named.sha256 === await sha256hex(html);
        notes.push(fits ? `The receipt is whole (${v.entries} entries) and names these bytes.` : 'The receipt is whole, and names different bytes: it belongs to another build.');
      }
    }
  }
  return {
    ok: same,
    verdict: same ? `Byte for byte what this Foundry builds from ${spec ? 'the spec in the editor' : 'the spec inside it'} (sha-256 ${r.sha256.slice(0, 16)}).` : 'Different from what this Foundry builds from that spec.',
    notes,
  };
}

export function mountCheck({ document: d, editor, cubes, assets, standard }) {
  const el = maker(d);
  const $ = (id) => d.getElementById(id);
  let files = [];
  const list = () => $('check-list').replaceChildren(...files.map((f) => el('span', { class: 'file read' }, f.name)));
  $('check-files').addEventListener('change', (e) => { files = [...e.target.files]; e.target.value = ''; list(); $('check-out').replaceChildren(); });
  $('check-run').addEventListener('click', async () => {
    const page = files.find((f) => /\.html?$/i.test(f.name)), rec = files.find((f) => /\.json$/i.test(f.name));
    if (!page) { $('check-out').replaceChildren(el('p', { class: 'verdict no' }, 'Load a product page (an .html file) first.')); return; }
    $('check-run').disabled = true;
    $('check-out').replaceChildren(el('p', { class: 'mono' }, 'Rebuilding…'));
    await paint();
    const line = gateLine(el, $('check-gates'));
    try {
      const html = await page.text();
      const spec = $('check-own').checked ? JSON.parse(JSON.stringify(editor.spec())) : null;
      const out = await compare({ html, spec, receipt: rec ? await rec.text() : null, cubes, assets, standard, line });
      $('check-out').replaceChildren(el('p', { class: `verdict ${out.ok ? 'ok' : 'no'}` }, out.verdict), el('ul', { class: 'checks' }, out.notes.map((n) => el('li', {}, n))));
      $('check-out').dataset.match = out.ok ? 'yes' : 'no';
    } catch (e) { $('check-out').replaceChildren(el('p', { class: 'verdict no' }, `It could not be checked: ${e.message}`)); }
    $('check-run').disabled = false;
  });
}

export default { dataOf, firstDifference, compare, mountCheck };
