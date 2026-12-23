// build.mjs — runs the assembly line in this tab and shows it: a gate line that fills as it goes, then either the product,
// running, with its downloads, or the list of what stands in the way, each item opening the field at fault. It uses the
// same assemble.mjs as the command line, so the same spec gives the same bytes in both.
//   gateLine(el, host)                              → show(gateId, status, note)
//   runBuild({ spec, cubes, assets, standard, line }) → what assemble() returns
//   mountBuild({ document, editor, cubes, assets, standard, onOutcome }) → { current() }
import { assemble, GATES } from '../src/assemble.mjs';
import { zip } from '../src/zip.mjs';
import { maker, download, paint } from './dom.mjs';
import { targetOf } from './helpers.mjs';

export function gateLine(el, host) {
  const items = new Map(GATES.map(([id, name]) => [id, el('li', { 'data-gate': id, class: 'waiting' }, el('b', {}, name), el('span', {}, 'waiting'))]));
  host.replaceChildren(...items.values());
  host.hidden = false;
  return (id, status, note) => {
    const li = items.get(id);
    li.className = status;
    li.querySelector('span').textContent = note;
  };
}

export async function runBuild({ spec, cubes, assets, standard, line, makeUrl }) {
  return assemble({
    spec, files: cubes, assets, standard, makeUrl,
    onGate: async (id, g) => { if (line) line(id, g.status, g.status === 'running' ? 'running' : `${g.passed} of ${g.total}`); await paint(); },
    onStep: async (gate, i, n) => { if (i % 8 === 0) { if (line) line('code', 'running', `planted bug ${i} of ${n}`); await paint(); } },
  });
}

const kb = (text) => `${Math.round(new TextEncoder().encode(text).length / 1024)} KB`;

export function mountBuild({ document: d, editor, cubes, assets, standard, onOutcome }) {
  const el = maker(d);
  const $ = (id) => d.getElementById(id);
  let current = null, url = null, busy = false;

  const openProblem = (r) => {
    const spec = editor.spec();
    if (r.where) { const t = targetOf(r.where); editor.open(t.kind, t.index); return; }
    if (r.bid) { editor.open('bid', spec.proof.bids.findIndex((b) => b.id === r.bid)); return; }
    if (r.obligation) { editor.open('obligation', spec.obligations.findIndex((o) => o.id === r.obligation)); return; }
    editor.open('product');
  };

  function showRefusals(r) {
    const failed = r.gates.filter((g) => g.status === 'failed').map((g) => `"${g.name}"`).join(' and ');
    const list = r.refusals.slice(0, 40).map((x) => el('li', {},
      el('span', { class: 'g' }, x.gateName),
      el('span', { class: 'w' }, x.what, x.fix ? el('small', {}, x.fix) : null),
      el('button', { class: 'mini', type: 'button', onclick: () => openProblem(x) }, 'Open it')));
    $('outcome').replaceChildren(...[
      el('p', { class: 'verdict no' }, `No product. ${r.refusals.length} thing${r.refusals.length === 1 ? ' stands' : 's stand'} in the way, at ${failed}.`),
      el('ol', { class: 'refusals' }, list),
      r.refusals.length > list.length ? el('p', { class: 'note' }, `${r.refusals.length - list.length} more like these.`) : null,
    ].filter(Boolean));
    $('result').hidden = true;
  }

  function showProduct(r, spec, seconds) {
    const html = r.product.files['index.html'];
    const p = r.mint.paraphrase;
    $('outcome').replaceChildren(...[
      el('p', { class: 'verdict ok' }, `${spec.name} passed all ${r.gates.length} gates in ${seconds} seconds on this machine.`),
      el('p', { class: 'mono' }, `index.html ${kb(html)} · sha-256 ${r.sha256.slice(0, 16)} · receipt ${r.receipt.head.slice(0, 16)}`),
      p.total ? el('p', { class: `mono ${p.caught / p.total < 0.8 ? 'bad' : ''}` }, `Reworded evidence found: ${p.caught} of ${p.total}. A missed line shows in the product as a refusal.`) : null,
    ].filter(Boolean));
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    $('preview').src = url;
    $('result').hidden = false;
  }

  $('build').addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    $('build').disabled = true;
    current = null;
    delete $('outcome').dataset.result;
    $('outcome').replaceChildren(el('p', { class: 'mono' }, 'Assembling…'));
    $('result').hidden = true;
    const line = gateLine(el, $('gates'));
    try {
      const spec = JSON.parse(JSON.stringify(editor.spec()));
      const t = Date.now();
      const r = await runBuild({ spec, cubes, assets, standard, line });
      const seconds = ((Date.now() - t) / 1000).toFixed(1);
      if (r.ok) { current = { r, spec }; showProduct(r, r.mint.spec, seconds); }
      else showRefusals(r);
      if (onOutcome) onOutcome(r, spec);
      $('outcome').dataset.result = r.ok ? 'product' : 'refused';
      $('outcome').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } catch (e) {
      $('outcome').replaceChildren(el('p', { class: 'verdict no' }, `The build stopped: ${e.message}`));
    }
    busy = false;
    $('build').disabled = false;
  });

  const need = (fn) => () => { if (current) fn(current); };
  $('get-product').addEventListener('click', need(({ r, spec }) => download(d, `${spec.slug}.html`, r.product.files['index.html'], 'text/html')));
  $('get-zip').addEventListener('click', need(({ r, spec }) => download(d, `${spec.slug}-product.zip`, zip(r.product.files), 'application/zip')));
  $('get-receipt').addEventListener('click', need(({ r, spec }) => download(d, `${spec.slug}-receipt.json`, r.product.files['receipt.json'], 'application/json')));
  $('open-product').addEventListener('click', need(() => { d.defaultView.open(url, '_blank', 'noopener'); }));

  return { current: () => current };
}

export default { gateLine, runBuild, mountBuild };
