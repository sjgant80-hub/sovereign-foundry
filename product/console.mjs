// console.mjs — the working console of a product: load each supplier's records, check them against every obligation, read
// the quoted lines, sign, and export. Every word the answers rest on comes from the engine; this file only shows it and
// asks. Nothing leaves the tab.
import * as E from '../vendor/src/evidence.mjs';
import * as R from '../src/docs.mjs';
import * as V from '../vendor/kernels/defensible/src/review.mjs';
import * as Rc from '../vendor/kernels/defensible/src/receipt.mjs';
import { strictFindings } from '../src/strict.mjs';
import { zip, unzip } from '../src/zip.mjs';
import { scoresOf, questionsCsv, summaryHtml, WORD } from './report.mjs';
import { freeName, folders, exportFiles, checkExport, loadedPages, provedLines } from './flow.mjs';
import { mountRecord } from '../vendor/store/record/panel.mjs';

export const MAX_BIDS = 6;
const tick = () => new Promise((r) => setTimeout(r, 0));

export function mountConsole({ document: d, data, readers }) {
  const { spec, set, mint } = data;
  const $ = (id) => d.getElementById(id);
  const el = (tag, attrs = {}, ...kids) => {
    const n = d.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === false || v == null) continue;
      if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : String(v));
    }
    for (const c of kids.flat()) if (c != null && c !== false) n.append(c.nodeType ? c : d.createTextNode(String(c)));
    return n;
  };
  const byRow = new Map(spec.obligations.map((o) => [o.id, o]));
  const groupOf = new Map(set.regimes.map((g) => [g.id, g.name]));
  const engineId = mint.cubes.map((c) => c.sha256.slice(0, 4)).join('').slice(0, 64);

  let bids = [{ n: 1, name: '', files: [] }], nextN = 2, run = null, picked = null;
  const decisions = new Map();     // `${n}:${obligation}` → { action, note }
  const weights = Object.fromEntries(set.regimes.map((g) => [g.id, 1]));

  const err = (msg) => { $('err').textContent = msg || ''; };
  // a file held by another program, or not fully on this computer yet, cannot be opened by the page
  const notOpened = (names) => `Not opened, so not read: ${names.join(', ')}. Close ${names.length === 1 ? 'it' : 'them'} in other programs, or finish the download, then add ${names.length === 1 ? 'it' : 'them'} again.`;

  // ---------- the record ----------
  // whose files are loaded now, checked or not: a name opens its record, its pages check it, and only a check proves lines
  const loaded = () => (run
    ? run.bids.map((b) => ({ n: b.n, name: b.name, docs: b.bundle.docs, results: b.results }))
    : bids.map((b) => ({ n: b.n, name: E.identifiers(b.name)[0], docs: b.files.map((f) => f.doc), results: [] })).filter((b) => b.name && b.docs.length));
  const record = mountRecord({
    el: $('record'), product: spec.name,
    owner: () => loaded().map((b) => b.name),
    lines: (from) => provedLines({ bids: loaded(), decisions, product: spec.name, from }),
    pages: (from) => loadedPages(loaded(), from),
    readers: { start: readers },
  });

  // ---------- the suppliers and their files ----------
  const chipsOf = (bid) => bid.files.map((f, i) => {
    const state = f.doc.state === 'read' ? 'read' : f.doc.state;
    const note = f.doc.state === 'read' ? '' : ` · ${f.doc.why || (f.doc.state === 'partial' ? 'some pages unread' : 'not read')}`;
    const unnamed = f.named === false ? ` · does not name ${spec.subject.who}: not counted` : '';
    return el('span', { class: `file ${f.named === false ? 'partial' : state}` }, `${f.name}${note}${unnamed} `,
      el('button', { class: 'cell', type: 'button', 'aria-label': `Remove ${f.name}`, onclick: () => { bid.files.splice(i, 1); run = null; renderBids(); renderResults(); } }, '×'));
  });

  async function addFiles(bid, list) {
    err('');
    const left = [], shut = [];   // every file that was not read is named, and the rest go in
    for (const file of list) {
      if (file.size > 40 * 1024 * 1024) { left.push(`${file.name} is larger than 40 MB and was not read.`); continue; }
      let bytes; try { bytes = new Uint8Array(await file.arrayBuffer()); } catch { shut.push(file.name); continue; }
      const name = freeName(bid.files.map((f) => f.name), file.name);
      bid.files.push({ name, bytes, doc: R.readDoc(name, bytes), named: null });
      renderBids();
      await tick();
    }
    run = null;
    renderResults();
    if (shut.length) left.push(notOpened(shut));
    err(left.join(' '));
  }

  function dropZone(zone, onFiles) {
    for (const ev of ['dragenter', 'dragover']) zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add('over'); });
    for (const ev of ['dragleave', 'drop']) zone.addEventListener(ev, () => zone.classList.remove('over'));
    zone.addEventListener('drop', (e) => { e.preventDefault(); onFiles([...(e.dataTransfer?.files || [])]); });
  }

  function renderBids() {
    const host = $('bids');
    host.replaceChildren(...bids.map((bid) => {
      const nameInput = el('input', { type: 'text', id: `name-${bid.n}`, placeholder: 'as it appears in their records', autocomplete: 'off', value: bid.name, oninput: (e) => { bid.name = e.target.value; run = null; renderResults(); } });
      const fileInput = el('input', { type: 'file', id: `files-${bid.n}`, multiple: true, accept: '.pdf,.docx,.docm,.txt,.md,.csv,.tsv,.eml,.html,.htm,.json,.xml,.log', onchange: (e) => { addFiles(bid, [...e.target.files]); e.target.value = ''; } });
      const zone = el('label', { class: 'drop', id: `drop-${bid.n}` }, 'Drop their files here, or choose them', fileInput);
      dropZone(zone, (files) => addFiles(bid, files));
      return el('div', { class: 'bid', 'data-bid': bid.n },
        el('div', { class: 'head' }, el('label', {}, `Name of the ${spec.subject.who}`, nameInput), bids.length > 1 ? el('button', { class: 'cell', type: 'button', 'aria-label': 'Remove this supplier', onclick: () => { bids = bids.filter((x) => x !== bid); run = null; renderBids(); renderResults(); } }, 'Remove') : null),
        zone, el('div', { class: 'files', id: `list-${bid.n}` }, chipsOf(bid)));
    }));
    $('add').disabled = bids.length >= MAX_BIDS;
  }

  function addBid() {
    if (bids.length >= MAX_BIDS) return null;
    const bid = { n: nextN++, name: '', files: [] };
    bids.push(bid);
    renderBids();
    return bid;
  }

  function loadExample() {
    decisions.clear();
    bids = spec.proof.bids.slice(0, MAX_BIDS).map((b) => ({
      n: nextN++, name: b.supplier.join(', '),
      files: b.records.map((r) => {
        const bytes = typeof r.base64 === 'string' ? Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0)) : new TextEncoder().encode(r.text);
        return { name: r.name, bytes, doc: R.readDoc(r.name, bytes), named: null };
      }),
    }));
    renderBids();
    check();
  }

  // ---------- the check ----------
  async function check() {
    err('');
    const own = E.termsFromText($('own').value, set.rows);
    if (own.problems.length) { err(own.problems.slice(0, 3).join(' · ')); }
    const todo = bids.filter((b) => b.files.length > 0);
    if (!todo.length) { err(`Add the files of at least one ${spec.subject.who}, or load the worked example.`); return; }
    for (const b of todo) if (!E.identifiers(b.name).length) { err(`Name each ${spec.subject.who}: a record only counts when it names them.`); $(`name-${b.n}`).focus(); return; }
    const out = [];
    for (const bid of todo) {
      await tick();
      const ids = E.identifiers(bid.name), org = { name: ids[0], identifiers: ids, terms: own.terms };
      const brief = E.briefFor(set, org);
      if (!brief.ok) { err(`The engine cannot read these names: ${brief.problems.join('; ')}`); return; }
      const bundle = R.buildBundle(bid.files.map((f) => f.doc));
      const review = V.reviewBundle(bundle, brief.brief);
      if (!review.ok) { err(review.why); return; }
      const matcher = V.compile(brief.brief);
      for (const f of bid.files) f.named = f.doc.pages.some((p) => V.scanPage(matcher, p.lines).hits.some((h) => h.kind === 'entity'));
      const findings = strictFindings(review.findings, brief.brief, { V, R }, bundle);
      out.push({ n: bid.n, name: org.name, org, bundle, brief: brief.brief, findings, results: E.mapEvidence(set, findings, brief.brief), files: bid.files.slice() });
    }
    run = { bids: out };
    picked = null;
    renderBids();
    renderResults();
    $('results').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  const resultOf = (b, id) => b.results.find((r) => r.id === id);
  const decisionKey = (n, id) => `${n}:${id}`;
  const reviewerName = () => $('reviewer').value.trim();

  function renderResults() {
    const host = $('results'), detail = $('detail');
    detail.replaceChildren();
    $('export-box').hidden = !run;
    record.refresh();
    if (!run) { host.replaceChildren(); return; }
    const strip = el('div', { class: 'summary-strip' }, run.bids.map((b) => {
      const s = E.summarise(b.results), sc = scoresOf(b.results, set, weights);
      return el('span', {}, el('b', { text: b.name }), ` ${s.evidenced} evidenced · ${s.refused} refused · ${s.toAPerson} for a person${sc.weighted === null ? '' : ` · weighted ${Math.round(100 * sc.weighted)}%`}`);
    }));
    const unnamed = run.bids.flatMap((b) => b.files.filter((f) => f.named === false).map((f) => `${f.name} does not name ${b.name}`));
    const body = [];
    for (const g of set.regimes) {
      const rows = set.rows.filter((r) => r.regime === g.id);
      if (!rows.length) continue;
      body.push(el('tr', { class: 'group' }, el('td', { colspan: run.bids.length + 1, text: g.name })));
      for (const r of rows) {
        body.push(el('tr', {}, el('td', { class: 'ob' }, r.title, el('small', { text: r.ref })), run.bids.map((b) => {
          const x = resultOf(b, r.id), signed = decisions.has(decisionKey(b.n, r.id));
          const on = picked && picked.n === b.n && picked.id === r.id;
          return el('td', { 'data-who': b.name }, el('button', { class: `cell ${x.status}`, type: 'button', 'data-cell': decisionKey(b.n, r.id), 'aria-pressed': on ? 'true' : 'false', 'aria-label': `${r.title}, ${b.name}: ${WORD[x.status]}${signed ? ', signed' : ''}`, onclick: () => { picked = { n: b.n, id: r.id }; renderResults(); renderDetail(); } }, WORD[x.status], signed ? el('span', { class: 'signed', text: ' ✓' }) : null));
        })));
      }
    }
    host.replaceChildren(...[
      strip,
      unnamed.length ? el('p', { class: 'err', text: `${unnamed.join(' · ')}: nothing in ${unnamed.length === 1 ? 'it' : 'them'} is counted.` }) : null,
      el('div', { class: 'tbl-wrap' }, el('table', { class: 'res' }, el('thead', {}, el('tr', {}, el('th', { text: 'Obligation' }), run.bids.map((b) => el('th', { text: b.name })))), el('tbody', {}, body))),
      el('p', { class: 'note', text: 'Press an answer to read the lines behind it.' }),
    ].filter(Boolean));
    if (picked) renderDetail();
  }

  function quoteBlock(c, doubt) {
    return el('div', { class: `quote${doubt ? ' doubt' : ''}` }, el('div', { class: 'at', text: `${c.name} · page ${c.page} · line ${c.from}${c.to !== c.from ? ` to ${c.to}` : ''}${doubt ? ' · for a person' : ''}` }), el('blockquote', { text: c.text }));
  }

  function renderDetail() {
    const host = $('detail');
    host.replaceChildren();
    if (!run || !picked) return;
    const b = run.bids.find((x) => x.n === picked.n), row = set.rows.find((r) => r.id === picked.id);
    if (!b || !row) return;
    const x = resultOf(b, row.id), o = byRow.get(row.id), key = decisionKey(b.n, row.id), now = decisions.get(key);
    const gap = x.cites.length === 0 && x.doubts.length === 0;
    const actions = gap ? [['acknowledge', 'Acknowledge the gap'], ['defer', 'Refer it on']] : [['agree', 'Agree'], ['overturn', 'Overturn: not relevant'], ['defer', 'Refer it on']];
    const select = el('select', { id: 'act' }, actions.map(([v, t]) => el('option', { value: v, ...(now?.action === v ? { selected: true } : {}) }, t)));
    const note = el('input', { type: 'text', id: 'note', value: now?.note || '', placeholder: 'optional' });
    host.replaceChildren(el('div', { class: 'detail' },
      el('h3', { text: `${row.title} · ${b.name}` }),
      el('p', { class: 'note', text: `${groupOf.get(row.regime)} · ${row.ref} · ${WORD[x.status]}` }),
      el('p', { class: 'law', text: row.obligation }),
      el('p', { class: 'law' }, el('q', { text: [row.cite.quote].flat().join(' … ') }), ' ', el('a', { href: row.cite.url, target: '_blank', rel: 'noopener', class: 'mx-cite' }, `${row.cite.label} ↗`)),
      x.cites.map((c) => quoteBlock(c, false)),
      x.doubts.map((c) => quoteBlock(c, true)),
      gap ? el('p', { class: 'law' }, `No line in their files shows this. Ask them: ${o.ask}`) : null,
      el('div', { class: 'sign' },
        el('label', {}, 'Decision', select),
        el('label', { class: 'grow' }, 'Note', note),
        el('button', { class: 'btn ghost', type: 'button', id: 'record-decision', onclick: () => {
          if (!reviewerName()) { err('Type your name under Sign and export first.'); $('reviewer').focus(); return; }
          decisions.set(key, { action: select.value, note: note.value.trim() });
          err('');
          renderResults();
          renderDetail();
        } }, now ? 'Change the decision' : 'Record the decision')),
    ));
    host.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function signAll() {
    if (!run) return;
    if (!reviewerName()) { err('Type your name first.'); $('reviewer').focus(); return; }
    for (const b of run.bids) for (const r of b.results) if (!decisions.has(decisionKey(b.n, r.id))) decisions.set(decisionKey(b.n, r.id), { action: r.cites.length || r.doubts.length ? 'agree' : 'acknowledge', note: '' });
    err('');
    renderResults();
  }

  // ---------- the exports ----------
  function exportOf(b, at) {
    const receipt0 = Rc.makeReceipt({ bundle: b.bundle, protocol: b.brief, findings: b.findings, engine: { kernels: engineId } });
    const mine = Object.fromEntries(b.results.flatMap((r) => (decisions.has(decisionKey(b.n, r.id)) ? [[r.id, decisions.get(decisionKey(b.n, r.id))]] : [])));
    const done = E.applyDecisions(receipt0, b.results, mine, reviewerName(), at);
    const acks = E.chainAcks(done.receipt.head, done.gaps, reviewerName(), at);
    const pack = E.packOf({ set, org: b.org, bundle: b.bundle, receipt: done.receipt, results: b.results, acks });
    return { pack, receipt: done.receipt, decisions: mine, skipped: done.skipped };
  }

  const download = (name, data, type) => {
    const url = URL.createObjectURL(new Blob([data], { type }));
    const a = el('a', { href: url, download: name });
    d.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  function everything() {
    if (decisions.size && !reviewerName()) throw new Error('type your name: a signed decision carries it');
    const at = new Date().toISOString();
    const names = folders(run.bids.map((b) => b.name));
    const made = run.bids.map((b, i) => ({ b, s: names[i], files: b.files, ...exportOf(b, at) }));
    const bidsFor = made.map((m) => ({ name: m.b.name, results: m.b.results, decisions: m.decisions, head: m.receipt.head }));
    const summary = summaryHtml({ spec, set, bids: bidsFor, reviewer: reviewerName(), at, weights });
    const questions = questionsCsv(made.flatMap((m) => m.b.results.filter((r) => r.status !== 'evidenced').map((r) => ({ supplier: m.b.name, ref: r.ref, title: r.title, status: r.status, question: byRow.get(r.id).ask }))));
    return { at, made, summary, questions };
  }

  function exportZip() {
    const { made, summary, questions } = everything();
    download(`${spec.slug}-export.zip`, zip(exportFiles({ name: spec.name, specSha: mint.spec.sha256, summary, questions, made })), 'application/zip');
    $('export-note').textContent = `Downloaded ${made.length} evidence pack${made.length === 1 ? '' : 's'}, their receipts, the files, the summary and the questions.`;
  }
  const guard = (fn) => () => { try { err(''); fn(); } catch (e) { err(e.message); } };

  $('run').addEventListener('click', () => { check().catch((e) => err(e.message)); });
  $('example').addEventListener('click', guard(loadExample));
  $('add').addEventListener('click', addBid);
  $('clear').addEventListener('click', () => { bids = [{ n: nextN++, name: '', files: [] }]; run = null; picked = null; decisions.clear(); err(''); $('own').value = ''; $('export-note').textContent = ''; renderBids(); renderResults(); });
  $('sign-all').addEventListener('click', signAll);
  $('export-zip').addEventListener('click', guard(exportZip));
  $('export-summary').addEventListener('click', guard(() => download(`${spec.slug}-assessment-summary.html`, everything().summary, 'text/html')));
  $('export-questions').addEventListener('click', guard(() => download(`${spec.slug}-questions.csv`, everything().questions, 'text/csv')));
  $('export-packs').addEventListener('click', guard(() => { const { made } = everything(); download(`${spec.slug}-evidence-packs.json`, `${JSON.stringify(made.map((m) => ({ pack: m.pack, receipt: m.receipt })), null, 2)}\n`, 'application/json'); }));
  $('weights').replaceChildren(el('span', { class: 'note', text: 'Weights for your award criteria:' }), ...set.regimes.map((g) => el('label', {}, g.name, el('input', { type: 'number', min: '0', step: '1', value: '1', id: `weight-${g.id}`, oninput: (e) => { weights[g.id] = Number(e.target.value); if (run) renderResults(); } }))));

  // ---------- verify ----------
  let held = [];
  const showHeld = () => { $('verify-list').replaceChildren(...held.map((f) => el('span', { class: 'file', text: f.name }))); };
  async function addVerify(list) {
    for (const file of list) {
      let bytes; try { bytes = new Uint8Array(await file.arrayBuffer()); } catch { $('verify-out').textContent = notOpened([file.name]); continue; }
      if (/\.zip$/i.test(file.name)) {
        try { for (const [name, data] of Object.entries(unzip(bytes))) held.push({ name, bytes: data }); } catch (e) { $('verify-out').textContent = `${file.name}: ${e.message}`; }
      } else held.push({ name: file.name, bytes });
    }
    showHeld();
  }
  function verify() {
    const out = $('verify-out');
    out.replaceChildren();
    const found = checkExport({ E, R }, set, held);
    if (!found.length) { out.replaceChildren(el('p', { class: 'err', text: 'Add an evidence pack and its receipt (or the export ZIP).' })); return; }
    for (const v of found) {
      if (v.problem) { out.append(el('p', { class: 'err', text: `${v.name}: ${v.problem}.` })); continue; }
      out.append(el('div', { class: 'box' }, el('h4', { text: `${v.name}: ${v.ok ? 'verified' : 'not verified'}` }), el('ul', { class: 'checks' }, v.checks.map((c) => el('li', { class: c.ok ? 'ok' : 'no', text: `${c.name}${c.detail ? ` (${c.detail})` : ''}` }))), v.readBack ? null : el('p', { class: 'note', text: 'Add the original files to read every quote back from them.' })));
    }
  }
  $('verify-clear').addEventListener('click', () => { held = []; showHeld(); $('verify-out').replaceChildren(); });
  $('verify-files').addEventListener('change', (e) => { addVerify([...e.target.files]); e.target.value = ''; });
  dropZone($('drop-verify'), addVerify);
  $('verify').addEventListener('click', guard(verify));

  // ---------- tabs ----------
  const tabs = [['tab-check', 'panel-check'], ['tab-verify', 'panel-verify']];
  for (const [t, p] of tabs) $(t).addEventListener('click', () => { for (const [t2, p2] of tabs) { $(t2).setAttribute('aria-selected', t2 === t ? 'true' : 'false'); $(p2).hidden = p2 !== p; } });

  // ---------- the calculator: the person's own figures ----------
  const money = (n) => `£${Math.round(n).toLocaleString('en-GB')}`;
  const calc = () => {
    const v = (id) => Math.max(0, Number($(id).value) || 0);
    const files = v('c-files'), n = spec.obligations.length, hand = (files * n * v('c-hand')) / 60, tool = (files * n * v('c-tool')) / 60, rate = v('c-rate'), now = v('c-now');
    const hours = (h) => `${Math.round(h)} hour${Math.round(h) === 1 ? '' : 's'}`;
    $('c-out').textContent = `${files} files × ${n} obligations. By hand: ${hours(hand)}, ${money(hand * rate)}. Reading quoted lines: ${hours(tool)}, ${money(tool * rate)}. Difference: ${hours(hand - tool)}, ${money((hand - tool) * rate)}${now ? `, and ${money(now)} of tools it can replace` : ''}.`;
  };
  for (const id of ['c-files', 'c-hand', 'c-tool', 'c-rate', 'c-now']) $(id).addEventListener('input', calc);
  calc();

  renderBids();
  return { check, loadExample, addBid, addFiles, verify, addVerify, exportZip, everything, state: () => ({ bids, run, decisions }) };
}

export default { MAX_BIDS, mountConsole };
