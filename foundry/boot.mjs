// boot.mjs — starts the Foundry's page: the editor, the build, the product check, the live rebuild of the published
// product, the cost calculator and the crystal, whose faces are the obligations of the spec in the editor.
//   start({ document, cubes, specs, record })
//     cubes   the module files a product is assembled from, as text (the same set the command line reads)
//     specs   the specs that ship with the page, by name
//     record  what the published product was built as: { slug, url, sha256, receipt }
import { mountEditor, DRAFT } from './editor.mjs';
import { targetOf } from './helpers.mjs';
import { mountBuild, gateLine, runBuild } from './build.mjs';
import { mountCheck } from './check.mjs';
import { problems, blank } from '../src/spec.mjs';
import { loadEngine } from '../src/engine.mjs';
import { sha256hex } from '../src/receipt.mjs';
import { maker, download, paint } from './dom.mjs';
import * as standard from '../vendor/house/standard.mjs';
import { mount } from '../vendor/house/crystal.js';

const copy = (x) => JSON.parse(JSON.stringify(x));

export function start({ document: d, cubes, specs, record }) {
  const el = maker(d);
  const $ = (id) => d.getElementById(id);
  const win = d.defaultView;
  const assets = { house: $('house').textContent, product: $('product').textContent };
  let enginePromise = null;
  const engine = () => (enginePromise ||= loadEngine(cubes, {}));

  const preset = (name) => (name === 'blank' ? blank() : copy(specs[name]));
  let draft = null;
  try { const raw = win.localStorage.getItem(DRAFT); if (raw) draft = JSON.parse(raw); } catch { draft = null; }

  const crystal = $('crystal') && mount($('crystal'), { energy: 0.7, centre: () => [0, 0, 0] });
  const faces = (spec, state) => { if (crystal) crystal.setFaces((spec.obligations || []).slice(0, 32).map((o) => state(o))); };

  // ---------- the status line: what stands between this spec and a build ----------
  function status(spec) {
    const p = problems(spec);
    const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
    const host = $('status');
    const bad = new Set(p.map((x) => x.obligation).filter(Boolean));
    faces(spec, (o) => (bad.has(o.id) ? 2 : 1));
    if (!p.length) {
      host.className = 'status ok';
      host.replaceChildren(el('span', {}, `Ready to build: ${n(spec.obligations.length, 'obligation', 'obligations')} from ${n(spec.sources.length, 'source', 'sources')}, ${n(spec.proof.bids.length, 'sample', 'samples')}.`));
      return;
    }
    host.className = 'status no';
    host.replaceChildren(el('details', {}, el('summary', {}, `${n(p.length, 'thing', 'things')} to fix before it can build`), el('ol', { class: 'refusals' }, p.slice(0, 30).map((x) => el('li', {}, el('span', { class: 'w' }, x.what, el('small', {}, x.fix)), el('button', { class: 'mini', type: 'button', onclick: () => { const t = targetOf(x.where); editor.open(t.kind, t.index); } }, 'Open it'))))));
  }

  const editor = mountEditor({ document: d, start: draft || preset('procurement'), engine, onChange: (spec) => status(spec) });
  const build = mountBuild({
    document: d, editor, cubes, assets, standard,
    onOutcome: (r, spec) => {
      const bad = new Set((r.refusals || []).map((x) => x.obligation).filter(Boolean));
      faces(spec, (o) => (r.ok ? 1 : bad.has(o.id) ? 3 : 2));
    },
  });
  mountCheck({ document: d, editor, cubes, assets, standard });
  status(editor.spec());

  // ---------- where the spec comes from ----------
  const reset = () => { $('gates').hidden = true; $('result').hidden = true; $('outcome').replaceChildren(); delete $('outcome').dataset.result; };
  const say = (text) => { $('draft-note').textContent = text; };
  if (draft) say('Your draft from last time is in the editor.');
  for (const b of d.querySelectorAll('[data-preset]')) {
    b.addEventListener('click', () => {
      if (editor.isDirty() && !b.dataset.sure) {
        b.dataset.sure = 'yes';
        say('Press again to leave your draft and start from this one. Save your spec first if you want to keep it.');
        setTimeout(() => { delete b.dataset.sure; }, 5000);
        return;
      }
      delete b.dataset.sure;
      try { win.localStorage.removeItem(DRAFT); } catch { /* nothing kept */ }
      editor.use(preset(b.dataset.preset));
      reset();
      say(b.dataset.preset === 'blank' ? 'An empty spec: name the field, add its sources and obligations.' : `The ${b.dataset.preset === 'procurement' ? 'procurement' : 'site risk'} spec is in the editor.`);
    });
  }
  $('spec-file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const spec = JSON.parse(await f.text());
      if (!spec || typeof spec !== 'object' || Array.isArray(spec)) throw new Error('it is not a spec object');
      editor.use(spec, { keep: true });
      reset();
      say(`${f.name} is in the editor.`);
    } catch (err) { say(`${f.name} was not loaded: ${err.message}`); }
  });
  $('save-spec').addEventListener('click', () => download(d, `${editor.spec().slug || 'spec'}.spec.json`, `${JSON.stringify(editor.spec(), null, 2)}\n`, 'application/json'));

  // ---------- tabs ----------
  const TABS = ['write', 'json', 'check'];
  const show = (name) => {
    for (const t of TABS) { $(`tab-${t}`).setAttribute('aria-selected', String(t === name)); $(`panel-${t}`).hidden = t !== name; }
    if (name === 'json') { $('json').value = `${JSON.stringify(editor.spec(), null, 2)}\n`; $('json-note').textContent = ''; }
  };
  for (const t of TABS) $(`tab-${t}`).addEventListener('click', () => show(t));
  $('json-apply').addEventListener('click', () => {
    try {
      const spec = JSON.parse($('json').value);
      if (!spec || typeof spec !== 'object' || Array.isArray(spec)) throw new Error('it is not a spec object');
      editor.use(spec, { keep: true });
      reset();
      $('json-note').textContent = 'In the editor. The status line above says what is left.';
      show('write');
    } catch (e) { $('json-note').textContent = `Not applied: ${e.message}`; }
  });
  $('json-copy').addEventListener('click', async () => {
    try { await win.navigator.clipboard.writeText($('json').value); $('json-note').textContent = 'Copied.'; } catch { $('json').select(); $('json-note').textContent = 'Selected: press copy.'; }
  });

  // ---------- the published product, rebuilt here ----------
  $('rebuild').addEventListener('click', async () => {
    const out = $('rebuild-out');
    $('rebuild').disabled = true;
    out.textContent = 'Building it in this tab…';
    const line = gateLine(el, $('rebuild-gates'));
    try {
      const r = await runBuild({ spec: copy(specs.procurement), cubes, assets, standard, line });
      const notes = [];
      if (!r.ok) notes.push(['no', 'It did not pass its gate here.']);
      else {
        notes.push([r.sha256 === record.sha256 ? 'ok' : 'no', `Built here: sha-256 ${r.sha256.slice(0, 16)}, ${r.sha256 === record.sha256 ? 'the same as' : 'not the same as'} the command line build (${record.sha256.slice(0, 16)}).`]);
        // a copy kept elsewhere asks no other site: its lock would refuse, so it says what to do instead
        if (new URL(record.url).origin !== win.location.origin) notes.push(['wait', `This copy asks no other site, so it did not fetch the live page. Download ${record.url} and use Check a product.`]);
        else try {
          const res = await fetch(`${record.url}index.html`, { cache: 'no-store' });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const live = await sha256hex(new Uint8Array(await res.arrayBuffer()));
          notes.push([live === r.sha256 ? 'ok' : 'no', live === r.sha256 ? 'The live page is byte for byte the build made here.' : `The live page differs: sha-256 ${live.slice(0, 16)}.`]);
        } catch (e) { notes.push(['wait', `The live page could not be reached from here (${e.message}).`]); }
      }
      out.replaceChildren(el('ul', { class: 'checks' }, notes.map(([c, t]) => el('li', { class: c }, t))));
      out.dataset.match = notes.every(([c]) => c === 'ok') ? 'yes' : notes.some(([c]) => c === 'no') ? 'no' : 'part';
    } catch (e) { out.textContent = `It could not be built here: ${e.message}`; }
    $('rebuild').disabled = false;
  });

  // ---------- the cost of a new field, from the reader's own figures ----------
  const num = (id) => Math.max(0, Number($(id).value) || 0);
  const calc = () => {
    const hand = num('c-days') * num('c-rate') * num('c-fields'), spec = num('c-spec') * num('c-rate') * num('c-fields'), now = num('c-now');
    const gbp = (x) => `£${Math.round(x).toLocaleString('en-GB')}`;
    $('c-out').textContent = `Built by hand: ${gbp(hand)}. Written as specs: ${gbp(spec)}${now ? `, against ${gbp(now)} a year for the tools you pay for now` : ''}.`;
  };
  for (const id of ['c-days', 'c-spec', 'c-rate', 'c-fields', 'c-now']) $(id).addEventListener('input', calc);
  calc();

  // served over https the page installs and works offline; opened from a file it needs neither
  if (win.location.protocol === 'https:') {
    const link = d.createElement('link');
    link.rel = 'manifest';
    link.href = 'manifest.webmanifest';
    d.head.append(link);
    if ('serviceWorker' in win.navigator) win.navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  paint().then(() => { d.documentElement.dataset.ready = 'yes'; });
  globalThis.FOUNDRY = { editor, build, record };
}

export default { start };
