// editor.mjs — the spec editor: a person writes or loads the rules of a field here. The spec object is the one thing it
// holds; every control writes into it. Nothing leaves the tab. A draft is kept in this browser's storage after the first
// change, so a reload does not lose it.
//   mountEditor({ document, start, engine, onChange }) → { spec(), use(spec, note), open(kind, index), problems() }
import { problems, quotesOf, slugOf, setOf, STATUSES } from '../src/spec.mjs';
import { holds } from '../src/quotes.mjs';
import { read, bytesOf } from '../src/prove.mjs';
import * as R from '../src/docs.mjs';
import { maker, paint } from './dom.mjs';
import { shape, sentences, nextId, toBase64 } from './helpers.mjs';

export const DRAFT = 'foundry-draft';
export const RECORD_TYPES = '.pdf,.docx,.docm,.txt,.md,.csv,.tsv,.eml,.html,.htm,.json,.xml,.log';
const DUTY = /\b(shall|must|should|required?|requires|may not|prohibit\w*|oblig\w*|ensure|needs? to)\b/i;
const arr = (x) => (Array.isArray(x) ? x : []);
const str = (x) => (typeof x === 'string' ? x : x == null ? '' : String(x));
const lines = (text) => String(text).split('\n').map((l) => l.trim()).filter(Boolean);

export function mountEditor({ document: d, start, engine, onChange }) {
  const el = maker(d);
  const host = d.getElementById('editor');
  let spec = shape(start), dirty = false, timer = 0;
  const openState = new Set();          // which cards are open, so a re-render keeps them
  const answers = new Map();            // bid index → Map(obligation → result) from the last read of that sample

  const changed = () => {
    dirty = true;
    clearTimeout(timer);
    timer = setTimeout(() => {
      try { d.defaultView.localStorage.setItem(DRAFT, JSON.stringify(spec)); } catch { /* a very large draft is simply not kept */ }
      summaries();
      if (onChange) onChange(spec);
    }, 250);
  };

  // ---------- controls ----------
  const field = (label, value, set, o = {}) => {
    const input = o.area ? el('textarea', { rows: o.rows || 2, spellcheck: 'false' }) : el('input', { type: o.type || 'text', autocomplete: 'off', spellcheck: 'false' });
    input.value = str(value);
    if (o.id) input.id = o.id;
    if (o.ph) input.placeholder = o.ph;
    input.addEventListener('input', () => { set(input.value); if (o.after) o.after(input.value); changed(); });
    return el('label', { class: `f${o.wide ? ' wide' : ''}` }, el('span', {}, label), input, o.hint ? el('small', {}, o.hint) : null);
  };
  const select = (label, value, options, set, o = {}) => {
    const s = el('select', {});
    if (!options.some(([v]) => v === value)) s.append(el('option', { value: str(value) }, value ? `${value} (not in the spec)` : 'choose'));
    for (const [v, t] of options) s.append(el('option', { value: v }, t));
    s.value = str(value);
    s.addEventListener('change', () => { set(s.value); changed(); if (o.after) o.after(s.value); });
    return el('label', { class: `f${o.wide ? ' wide' : ''}` }, el('span', {}, label), s);
  };
  const button = (text, onclick, cls = 'mini') => el('button', { class: cls, type: 'button', onclick }, text);
  const removeButton = (what, doIt) => {
    const b = button(`Remove ${what}`, () => {
      if (b.dataset.sure) { doIt(); return; }
      b.dataset.sure = 'yes';
      b.textContent = `Remove ${what}: press again`;
      setTimeout(() => { delete b.dataset.sure; b.textContent = `Remove ${what}`; }, 3000);
    }, 'mini danger');
    return b;
  };
  const card = (key, head, fill) => {
    const body = el('div', { class: 'in' });
    const c = el('details', { class: 'card', 'data-key': key }, el('summary', {}, head), body);
    let filled = false;
    const open = () => { if (!filled) { filled = true; body.append(...fill()); } };
    c.addEventListener('toggle', () => { if (c.open) { openState.add(key); open(); } else openState.delete(key); });
    if (openState.has(key)) { open(); c.open = true; }
    c.open_ = () => { open(); c.open = true; openState.add(key); };
    return c;
  };

  // ---------- sections ----------
  const SECTIONS = [
    ['product', 'The product', () => str(spec.name) || 'no name yet', productBody],
    ['groups', 'Groups', () => `${spec.groups.length}`, groupsBody],
    ['sources', 'Sources', () => `${spec.sources.length}`, sourcesBody],
    ['obligations', 'Obligations', () => `${spec.obligations.length}`, obligationsBody],
    ['samples', 'Sample files and their answers', () => `${spec.proof.bids.length}`, samplesBody],
    ['reworded', 'Reworded lines (a measure)', () => `${spec.proof.paraphrases.length}`, rewordedBody],
    ['people', 'Roles, limits and first steps', () => `${spec.roles.length} roles · ${spec.limits.length} limits`, peopleBody],
  ];
  const bodies = new Map();

  function sectionSummary(n, title, count) { return [el('span', { class: 'n' }, `${n}`), el('b', {}, title), el('span', { class: 'sum' }, count)]; }

  function render() {
    bodies.clear();
    host.replaceChildren(...SECTIONS.map(([key, title, count, body], i) => {
      const inner = el('div', { class: 'in' });
      const sec = el('details', { class: 'sec', id: `sec-${key}` }, el('summary', {}, ...sectionSummary(i + 1, title, count())), inner);
      const fill = () => { inner.replaceChildren(...body()); };
      bodies.set(key, { sec, inner, fill, filled: false });
      sec.addEventListener('toggle', () => {
        const b = bodies.get(key);
        if (sec.open) { openState.add(key); if (!b.filled) { b.filled = true; fill(); } } else openState.delete(key);
      });
      if (openState.has(key)) { fill(); bodies.get(key).filled = true; sec.open = true; }
      return sec;
    }));
  }
  const redo = (key) => { const b = bodies.get(key); if (b && b.filled) b.fill(); summaries(); };
  function summaries() {
    SECTIONS.forEach(([key, title, count], i) => {
      const s = d.querySelector(`#sec-${key} > summary`);
      if (s) s.replaceChildren(...sectionSummary(i + 1, title, count()));
    });
  }

  function productBody() {
    const s = spec, sub = spec.subject;
    const slugField = field('Short name (slug)', s.slug, (v) => { s.slug = v; }, { hint: 'small letters, digits and hyphens' });
    return [el('div', { class: 'grid' },
      field('Product name', s.name, (v) => { s.name = v; }),
      slugField,
      button('Make the short name from the name', () => { s.slug = slugOf(s.name); slugField.querySelector('input').value = s.slug; changed(); }),
      field('Headline', s.headline, (v) => { s.headline = v; }, { wide: true, hint: 'one short sentence: what the user gets' }),
      field('One line of what it does', s.line, (v) => { s.line = v; }, { area: true, wide: true, hint: 'at most 45 words' }),
      field('Who uses it', s.user, (v) => { s.user = v; }, { wide: true }),
      field('One file set is called', sub.one, (v) => { sub.one = v; }, { ph: 'tender' }),
      field('Several are called', sub.many, (v) => { sub.many = v; }, { ph: 'tenders' }),
      field('Whose files', sub.who, (v) => { sub.who = v; }, { ph: 'supplier' }),
      field('Sources were read on', s.checked, (v) => { s.checked = v; }, { type: 'date' }),
      field('Address it will be served from', s.url, (v) => { s.url = v; }, { wide: true, hint: 'https only, or leave empty to use it from a file' }),
    )];
  }

  function groupsBody() {
    return [
      ...spec.groups.map((g, i) => el('div', { class: 'row' },
        field('Id', g.id, (v) => { g.id = v; }, { after: () => redo('obligations') }),
        field('Name', g.name, (v) => { g.name = v; }),
        field('What it covers', g.line, (v) => { g.line = v; }),
        removeButton('group', () => { spec.groups.splice(i, 1); changed(); redo('groups'); redo('obligations'); }))),
      button('Add a group', () => { spec.groups.push({ id: nextId(spec.groups, 'g'), name: '', line: '' }); changed(); redo('groups'); }),
    ];
  }

  function sourcesBody() {
    return [
      el('p', { class: 'hint' }, 'The law, standard or policy the obligations are quoted from. Paste its words, or load the document.'),
      ...spec.sources.map((src, i) => card(`source-${i}`, el('span', {}, el('b', {}, str(src.title) || `source ${i + 1}`), el('small', {}, ` ${str(src.text).length.toLocaleString('en-GB')} characters`)), () => sourceFields(src, i))),
      button('Add a source', () => { spec.sources.push({ id: nextId(spec.sources, 's'), title: '', url: '', licence: '', text: '' }); openState.add(`source-${spec.sources.length - 1}`); changed(); redo('sources'); }),
    ];
  }
  function sourceFields(src, i) {
    const picker = el('div', { class: 'picker' });
    const textField = field('Its words', src.text, (v) => { src.text = v; }, { area: true, rows: 7, wide: true });
    const note = el('p', { class: 'note', 'aria-live': 'polite' });
    const file = el('input', { type: 'file', accept: RECORD_TYPES, onchange: async (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      note.textContent = `Reading ${f.name}…`;
      await paint();
      let bytes; try { bytes = new Uint8Array(await f.arrayBuffer()); } catch { note.textContent = `${f.name} could not be opened. Close it in other programs, or finish the download, then add it again.`; return; }
      const doc = R.readDoc(f.name, bytes);
      if (doc.state === 'unread') { note.textContent = `${f.name} was not read: ${doc.why || 'no readable page'}`; return; }
      src.text = doc.pages.map((p) => p.lines.join('\n')).join('\n\n');
      if (!str(src.title)) src.title = f.name.replace(/\.[^.]*$/, '');
      textField.querySelector('textarea').value = src.text;
      note.textContent = `${f.name}: ${doc.pageCount} page${doc.pageCount === 1 ? '' : 's'} read${doc.state === 'partial' ? ', some pages could not be read' : ''}.`;
      changed();
    } });
    const list = () => {
      const all = sentences(src.text), duty = only.checked, find = search.value.toLowerCase();
      const shown = all.filter((x) => (!duty || DUTY.test(x)) && (!find || x.toLowerCase().includes(find)));
      const items = shown.slice(0, 80).map((x) => el('li', {}, el('span', {}, x), button('+ obligation', () => addObligation({ source: str(src.id), url: str(src.url), quote: x }))));
      listHost.replaceChildren(el('p', { class: 'note' }, `${shown.length} of ${all.length} sentences${shown.length > 80 ? ', first 80 shown' : ''}`), el('ul', { class: 'pick' }, items));
    };
    const only = el('input', { type: 'checkbox', onchange: () => list() });
    only.checked = true;
    const search = el('input', { type: 'text', placeholder: 'find words', 'aria-label': 'Find words in this source', oninput: () => list() });
    const listHost = el('div', {});
    const toggle = button('Show its sentences', () => {
      if (picker.childElementCount) { picker.replaceChildren(); toggle.textContent = 'Show its sentences'; return; }
      toggle.textContent = 'Hide its sentences';
      picker.append(el('div', { class: 'act-row' }, el('label', { class: 'check' }, only, 'only lines that set a duty'), search), listHost);
      list();
    });
    return [el('div', { class: 'grid' },
      field('Id', src.id, (v) => { src.id = v; }),
      field('Title', src.title, (v) => { src.title = v; }),
      field('Web address', src.url, (v) => { src.url = v; }, { type: 'url', ph: 'https://' }),
      field('Licence', src.licence, (v) => { src.licence = v; }, { ph: 'for example Open Government Licence v3.0' }),
      textField),
    el('div', { class: 'act-row' }, el('label', { class: 'mini file-btn' }, 'Load the document (PDF, Word or text)', file), toggle, removeButton('source', () => { spec.sources.splice(i, 1); openState.delete(`source-${i}`); changed(); redo('sources'); redo('obligations'); })),
    note, picker];
  }

  function addObligation(seed = {}) {
    const o = {
      id: nextId(spec.obligations, 'o'), group: str(spec.groups[0]?.id), ref: '', title: '', obligation: '', ask: '',
      cite: { source: seed.source || str(spec.sources[0]?.id), label: '', url: seed.url || str(spec.sources[0]?.url), quote: seed.quote ? [seed.quote] : [] },
      anchors: [], proves: [],
    };
    spec.obligations.push(o);
    const i = spec.obligations.length - 1;
    openState.add('obligations');
    openState.add(`obligation-${i}`);
    changed();
    render();
    api.open('obligation', i);
  }

  function obligationsBody() {
    const groupName = new Map(spec.groups.map((g) => [g.id, g.name]));
    return [
      ...spec.obligations.map((o, i) => card(`obligation-${i}`, el('span', {}, el('b', {}, str(o.title) || `obligation ${i + 1}`), el('small', {}, ` ${str(o.ref)} · ${str(groupName.get(o.group))}`)), () => obligationFields(o, i))),
      button('Add an obligation', () => addObligation()),
    ];
  }
  function obligationFields(o, i) {
    const src = () => spec.sources.find((s) => s.id === o.cite.source);
    const found = el('p', { class: 'found', 'aria-live': 'polite' });
    const check = () => {
      const q = quotesOf(o.cite), s = src();
      const ok = !!s && q.length > 0 && q.every((x) => holds(str(s.text), x));
      found.textContent = q.length === 0 ? 'Quote the words of the source.' : !s ? 'Choose the source.' : ok ? 'Found word for word in the source.' : 'Not in the source text.';
      found.className = `found ${ok ? 'ok' : 'no'}`;
    };
    const quoteField = field('The quoted words', quotesOf(o.cite).join('\n\n'), (v) => { o.cite.quote = v.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean); }, { area: true, rows: 3, wide: true, hint: 'a blank line separates two quotes', after: check });
    const picker = el('div', { class: 'picker' });
    const pickBtn = button('Pick from the source', () => {
      if (picker.childElementCount) { picker.replaceChildren(); pickBtn.textContent = 'Pick from the source'; return; }
      pickBtn.textContent = 'Close the list';
      const all = sentences(src()?.text);
      const search = el('input', { type: 'text', placeholder: 'find words', 'aria-label': 'Find words in the source', oninput: () => list() });
      const ul = el('ul', { class: 'pick' });
      const list = () => {
        const f = search.value.toLowerCase();
        ul.replaceChildren(...all.filter((x) => !f || x.toLowerCase().includes(f)).slice(0, 60).map((x) => el('li', {}, el('span', {}, x), button('use', () => {
          o.cite.quote = [x];
          quoteField.querySelector('textarea').value = x;
          picker.replaceChildren();
          pickBtn.textContent = 'Pick from the source';
          check();
          changed();
        }))));
      };
      picker.append(search, ul);
      list();
    });
    check();
    return [el('div', { class: 'grid' },
      field('Id', o.id, (v) => { renameObligation(o, v); }),
      field('Reference', o.ref, (v) => { o.ref = v; }, { ph: 'R1' }),
      field('Title', o.title, (v) => { o.title = v; }, { wide: true }),
      select('Group', o.group, spec.groups.map((g) => [g.id, g.name || g.id]), (v) => { o.group = v; }),
      select('Source', o.cite.source, spec.sources.map((s) => [s.id, s.title || s.id]), (v) => { o.cite.source = v; if (!str(o.cite.url)) o.cite.url = str(src()?.url); check(); }),
      field('What must be met', o.obligation, (v) => { o.obligation = v; }, { area: true, wide: true }),
      field('Question to ask when nothing is found', o.ask, (v) => { o.ask = v; }, { area: true, wide: true }),
      field('Where in the source', o.cite.label, (v) => { o.cite.label = v; }, { ph: 'section 12(3)' }),
      field('Page with the words', o.cite.url, (v) => { o.cite.url = v; }, { type: 'url', ph: 'https://' }),
      quoteField),
    found,
    el('div', { class: 'act-row' }, pickBtn),
    picker,
    el('div', { class: 'grid' },
      field('Evidence words, one per line', arr(o.anchors).join('\n'), (v) => { o.anchors = lines(v); }, { area: true, rows: 4, hint: 'what a real record would say, such as "exit plan"' }),
      field('Lines that must count, one per line', arr(o.proves).join('\n'), (v) => { o.proves = lines(v); }, { area: true, rows: 4, hint: 'one for each evidence word, as a real record might put it' }),
      field('Optional: words that must also be near', arr(o.support).join('\n'), (v) => { const list = lines(v); if (list.length) o.support = list; else delete o.support; }, { area: true }),
      field('Optional: scope note', o.scope, (v) => { if (v) o.scope = v; else delete o.scope; })),
    el('div', { class: 'act-row' }, removeButton('obligation', () => { dropObligation(i); }))];
  }
  function renameObligation(o, v) {
    const was = str(o.id);
    o.id = v;
    for (const b of spec.proof.bids) if (was && Object.prototype.hasOwnProperty.call(b.expect, was)) { b.expect[v] = b.expect[was]; delete b.expect[was]; }
    for (const p of spec.proof.paraphrases) if (was && p.obligation === was) p.obligation = v;
  }
  function dropObligation(i) {
    const [o] = spec.obligations.splice(i, 1);
    for (const b of spec.proof.bids) delete b.expect[o.id];
    spec.proof.paraphrases = spec.proof.paraphrases.filter((p) => p.obligation !== o.id);
    for (const k of [...openState]) if (k.startsWith('obligation-')) openState.delete(k);
    answers.clear();
    changed();
    render();
  }

  function samplesBody() {
    return [
      el('p', { class: 'hint' }, 'Each sample is a set of files with the answer every obligation must get on them. The product is built only if it gives exactly these answers.'),
      ...spec.proof.bids.map((b, i) => card(`bid-${i}`, el('span', {}, el('b', {}, str(b.supplier[0]) || `sample ${i + 1}`), el('small', {}, ` ${b.records.length} file${b.records.length === 1 ? '' : 's'}`)), () => sampleFields(b, i))),
      button('Add a sample', () => { spec.proof.bids.push({ id: nextId(spec.proof.bids, 'b'), supplier: [], records: [], expect: {} }); openState.add(`bid-${spec.proof.bids.length - 1}`); changed(); redo('samples'); }),
    ];
  }
  function sampleFields(b, i) {
    const filesHost = el('div', { class: 'files' });
    const note = el('p', { class: 'note', 'aria-live': 'polite' });
    const listFiles = () => filesHost.replaceChildren(...b.records.map((r, k) => el('span', { class: 'file read' }, str(r.name), ' ', button('×', () => { b.records.splice(k, 1); answers.delete(i); changed(); listFiles(); }, 'x'))));
    const add = el('input', { type: 'file', multiple: true, accept: RECORD_TYPES, onchange: async (e) => {
      const shut = [];
      for (const f of [...e.target.files]) {
        let bytes; try { bytes = new Uint8Array(await f.arrayBuffer()); } catch { shut.push(f.name); continue; }
        const binary = R.kindOf(f.name, bytes) === 'pdf' || R.isWord(f.name, bytes);
        let name = f.name, n = 2;
        while (b.records.some((r) => r.name === name)) name = f.name.replace(/(\.[^.]*)?$/, ` (${n++})$1`);
        b.records.push(binary ? { name, base64: toBase64(bytes) } : { name, text: R.decodeText(bytes) });
      }
      note.textContent = shut.length ? `Could not be opened, so not added: ${shut.join(', ')}. Close them in other programs, or finish the download, then add them again.` : '';
      e.target.value = '';
      answers.delete(i);
      changed();
      listFiles();
    } });
    let tName = '', tText = '';
    const nameF = field('File name', '', (v) => { tName = v; }, { ph: 'statement.txt' });
    const textF = field('Its words', '', (v) => { tText = v; }, { area: true, rows: 4, wide: true });
    const addText = button('Add this text as a file', () => {
      const name = tName.trim() || `record-${b.records.length + 1}.txt`;
      if (!tText.trim()) { note.textContent = 'Write the words of the file first.'; return; }
      if (b.records.some((r) => r.name === name)) { note.textContent = `There is a file called ${name} already.`; return; }
      b.records.push({ name, text: tText });
      tName = ''; tText = '';
      nameF.querySelector('input').value = ''; textF.querySelector('textarea').value = '';
      note.textContent = `${name} added.`;
      answers.delete(i);
      changed();
      listFiles();
    });
    const tbody = el('tbody', {});
    const rows = () => tbody.replaceChildren(...spec.obligations.map((o) => {
      const got = answers.get(i)?.get(o.id);
      const s = el('select', { 'aria-label': `Expected answer for ${o.ref || o.id}` }, el('option', { value: '' }, 'not set'), ...STATUSES.map((v) => el('option', { value: v }, v)));
      s.value = STATUSES.includes(b.expect[o.id]) ? b.expect[o.id] : '';
      s.addEventListener('change', () => { if (s.value) b.expect[o.id] = s.value; else delete b.expect[o.id]; rows(); changed(); });
      const match = got && b.expect[o.id] ? got.status === b.expect[o.id] : null;
      return el('tr', {}, el('td', {}, `${str(o.ref)} ${str(o.title)}`.trim()), el('td', {}, s), el('td', { class: match === null ? '' : match ? 'ok' : 'no', title: got?.cites?.[0]?.text || '' }, got ? got.status : ''));
    }));
    const readNow = button('Read this sample now', async () => {
      note.textContent = 'Reading…';
      await paint();
      try {
        const eng = await engine();
        const set = setOf(spec), brief = eng.E.briefFor(set, { name: str(b.supplier[0]), identifiers: b.supplier });
        if (!brief.ok) { note.textContent = `The sample cannot be read yet: ${(brief.problems || []).join('; ') || 'name the organisation and fill the obligations'}`; return; }
        const run = read(eng, brief, set, b.records.map((r) => ({ name: r.name, bytes: bytesOf(r) })));
        answers.set(i, new Map(run.results.map((r) => [r.id, r])));
        const wrong = run.results.filter((r) => b.expect[r.id] && b.expect[r.id] !== r.status).length;
        note.textContent = `Read. ${wrong === 0 ? 'Every set answer matches.' : `${wrong} answer${wrong === 1 ? '' : 's'} differ from what you set: hover a red cell to see the line, then fix the words or the answer.`}`;
        rows();
      } catch (e) { note.textContent = `This sample cannot be read: ${e.message}`; }
    });
    const fillRefused = button('Set the unset to "refused"', () => { for (const o of spec.obligations) if (!STATUSES.includes(b.expect[o.id])) b.expect[o.id] = 'refused'; rows(); changed(); });
    listFiles();
    rows();
    return [el('div', { class: 'grid' },
      field('Id', b.id, (v) => { b.id = v; }),
      field('Organisation names in these files, one per line', b.supplier.join('\n'), (v) => { b.supplier = lines(v); answers.delete(i); }, { area: true })),
    filesHost,
    el('div', { class: 'act-row' }, el('label', { class: 'mini file-btn' }, 'Add files', add)),
    el('details', { class: 'sub' }, el('summary', {}, 'or type a file'), el('div', { class: 'grid' }, nameF, textF), el('div', { class: 'act-row' }, addText)),
    el('div', { class: 'act-row' }, readNow, fillRefused),
    note,
    el('div', { class: 'tbl-wrap' }, el('table', { class: 'res expect' }, el('thead', {}, el('tr', {}, el('th', {}, 'Obligation'), el('th', {}, 'Must get'), el('th', {}, 'It gets'))), tbody)),
    el('div', { class: 'act-row' }, removeButton('sample', () => { spec.proof.bids.splice(i, 1); answers.clear(); for (const k of [...openState]) if (k.startsWith('bid-')) openState.delete(k); changed(); redo('samples'); }))];
  }

  function rewordedBody() {
    const text = spec.proof.paraphrases.map((p) => `${str(p.obligation)}: ${str(p.line)}`).join('\n');
    return [field('One per line, "id: the line"', text, (v) => {
      spec.proof.paraphrases = lines(v).map((l) => { const m = l.match(/^([A-Za-z0-9_]+)\s*:\s*(.+)$/); return m ? { obligation: m[1], line: m[2] } : { obligation: '', line: l }; });
    }, { area: true, rows: 8, wide: true, hint: 'evidence said another way. The product reports how many it finds; a miss is a refusal' })];
  }

  function peopleBody() {
    const roles = spec.roles.map((r) => `${str(r.role)}: ${str(r.gets)}`).join('\n');
    return [el('div', { class: 'grid' },
      field('Who gains, one per line "role: what they get"', roles, (v) => { spec.roles = lines(v).map((l) => { const at = l.indexOf(':'); return at < 0 ? { role: l, gets: '' } : { role: l.slice(0, at).trim(), gets: l.slice(at + 1).trim() }; }); }, { area: true, rows: 5, wide: true }),
      field('What it does not do, one per line', spec.limits.join('\n'), (v) => { spec.limits = lines(v); }, { area: true, rows: 5, wide: true }),
      field('How a new user begins, one step per line', spec.start.join('\n'), (v) => { spec.start = lines(v); }, { area: true, rows: 4, wide: true }))];
  }

  const api = {
    spec: () => spec,
    isDirty: () => dirty,
    problems: () => problems(spec),
    use(next, { keep = false } = {}) {
      spec = shape(next);
      dirty = keep;
      answers.clear();
      openState.clear();
      render();
      if (keep) changed(); else if (onChange) onChange(spec);
    },
    open(kind, index) {
      const section = { obligation: 'obligations', source: 'sources', bid: 'samples' }[kind] || kind;
      const b = bodies.get(section);
      if (!b) return;
      openState.add(section);
      if (!b.filled) { b.filled = true; b.fill(); }
      b.sec.open = true;
      let target = b.sec;
      if (index != null && kind !== section) {
        const c = b.inner.querySelector(`[data-key="${kind}-${index}"]`);
        if (c) { c.open_(); target = c; }
      }
      target.scrollIntoView({ block: 'start', behavior: 'smooth' });
      const first = target.querySelector('input,textarea,select');
      if (first) first.focus({ preventScroll: true });
    },
  };
  render();
  return api;
}

export default { DRAFT, RECORD_TYPES, mountEditor };
