// panel.mjs — the record on the page: save what this run proved, look it up later, check it against the files, take it
// away or delete it. Every product mounts this same panel, so one record holds what all of them proved. The rules are in
// record.mjs and the saving is in shelf.mjs; this file is the buttons.
//   mountRecord({ el, product, lines, pages, owner, empty, readers })  → { refresh, fresh, record }   refresh after anything changes; fresh when the
//              files of another matter are loaded and nobody has named it: the name typed for the last one is dropped
//     el       the empty element the panel fills
//     product  the name each saved line carries
//     owner()  the name to suggest: whose files these are. A list of names when one run holds several (bids side by
//              side): the panel then asks whose lines they are, so one company's lines never land in another's record
//     lines(from)  the lines the current run proved, for record.mjs prove(); a line a person overturned is left out by the
//              caller. from is the name picked from owner()'s list, or its one name
//     pages(from, named)  [{ where, text }] of the files loaded now, to check saved lines against, or a promise of it. named
//              is the places the record's lines name, for a tool that keeps its pages elsewhere and fetches only those. A
//              product with a reader of its own names its places its own way, so its lines are never held against another
//              reader's text of the same page
//     empty()  optional: what to say when files are in hand and pages() has none to give. For a tool that reads files only
//              when it runs, that is what to do first
//     readers  optional: { start, base, request } for coordinator/desk.mjs. With it the panel asks the files questions too (coordinator/box.mjs):
//              the record first, then a small reader, a deeper one, then a person. When a question may not be put to every page in hand (a
//              privileged document), readers.pages(from) gives those it may, and readers.apart() says what is left out, or ''
//     record   what coordinator/box.mjs cards() needs of the record that is open, for a product with a question box of its own
// Nothing is saved until Save is pressed, and nothing leaves the browser.
import R from './record.mjs';
import { shelf } from './shelf.mjs';
import { mountAsk } from '../coordinator/box.mjs';
import { lineSays, esc, count as n, CSS as ASK } from '../coordinator/cards.mjs';
import { MEASURED } from '../coordinator/measured.mjs';

const SHOWN = 50;
const CSS = `
.rec-row{display:flex;gap:.6rem;flex-wrap:wrap;align-items:flex-end;margin:.7rem 0}
.rec-row label{display:flex;flex-direction:column;gap:.3rem;flex:1 1 15rem;font:600 .82rem/1.3 var(--sans);color:var(--muted)}
.rec-row label[hidden]{display:none}
.rec-row input[type=text],.rec-row select{font:1rem/1.3 var(--sans);color:var(--ink);background:var(--bg);border:1px solid var(--line2);border-radius:.5rem;padding:.6rem .7rem;min-height:2.75rem;width:100%;box-sizing:border-box}
.rec-row input[type=text]:focus-visible,.rec-row select:focus-visible{outline:2px solid var(--cyan);outline-offset:1px}
.rec-line{border:1px solid var(--line);border-left:3px solid var(--cyan);border-radius:.6rem;background:var(--bg2);padding:.8rem 1rem;margin:.6rem 0}
.rec-line.wait{border-left-color:var(--gold)}
.rec-line blockquote{margin:0 0 .4rem;font:1rem/1.5 var(--sans);color:var(--ink)}
.rec-line p{margin:.15rem 0;font:.85rem/1.45 var(--sans);color:var(--muted);overflow-wrap:anywhere}
.rec-line button:not(.btn){font:600 .8rem/1 var(--sans);color:var(--muted);background:none;border:0;padding:.5rem 0;cursor:pointer;text-decoration:underline}
.rec-row .btn{max-width:100%;white-space:normal}
.rec-say{min-height:1.4em}${ASK}`;

const CHECKING = '<span class="dim">Checking against the files…</span>';
const KEPT = 'This browser has agreed to keep this record. Clearing its site data still deletes it.';
const LOOSE = 'Download a copy. This browser has not agreed to keep the record, so it can clear it by itself.';

export function mountRecord({ el, product, lines, pages, owner, empty, readers }) {
  if (!el) return { refresh() {}, fresh() {}, record: null };
  el.innerHTML = `<style>${CSS}</style>
    <div class="rec-row"><label id="rec-several" hidden>Whose lines?<select id="rec-from"></select></label>
      <label>Whose record?<input type="text" id="rec-owner" list="rec-owners" placeholder="client, matter or company" autocomplete="off"></label><datalist id="rec-owners"></datalist>
      <button class="btn primary" id="rec-save" type="button" disabled>Save the proved lines</button></div>
    <p class="rec-say" id="rec-say" role="status" aria-live="polite"></p>
    <div id="rec-files"></div>
    <div id="rec-have" hidden>
      <div class="rec-row"><label>Look up words on this record<input type="text" id="rec-q" placeholder="for example: backup restored" autocomplete="off"></label>
        <button class="btn ghost" id="rec-ask" type="button">Look it up</button></div>
      <div id="rec-out"></div>
      <p class="hint" id="rec-kept"></p>
      <div class="rec-row"><button class="btn ghost" id="rec-check" type="button">Check against loaded files</button>
        <button class="btn ghost" id="rec-export" type="button">Download this record</button>
        <button class="btn ghost" id="rec-drop" type="button">Delete this record</button></div>
    </div>
    <div class="rec-row"><button class="btn ghost" id="rec-import" type="button">Load a record file</button><input type="file" id="rec-file" accept="application/json,.json" hidden aria-label="Load a record file"></div>`;
  const $ = (id) => el.querySelector('#' + id);
  const key = () => R.ownerKey($('rec-owner').value);
  const say = (msg, bad) => { $('rec-say').innerHTML = msg ? `<span class="${bad ? 'fail' : 'pass'}">${esc(msg)}</span>` : ''; };
  const shut = (e) => `The record cannot be opened here (${(e && e.name) || 'unknown reason'}): a private window or a preview blocks it.`;
  const trouble = (e) => say(shut(e), true);
  const run = (f) => async (...a) => { try { await f(...a); } catch (e) { trouble(e); } };
  const names = () => [...new Set([owner()].flat().filter(Boolean))];
  let box = { from: '', name: '', typedFor: null };   // whose lines, whose record: the rule is record.mjs settle()
  const unread = () => (empty && empty()) || '';
  const unnamed = () => names().length === 0 && (unread() !== '' || lines('').length > 0 || pages('').length > 0);
  const from = () => box.from;
  const quoted = (words) => words.slice(0, 8).map((w) => `“${esc(w.length > 40 ? `${w.slice(0, 40)}…` : w)}”`).join(' and ') + (words.length > 8 ? ` and ${n(words.length - 8, 'more word')}` : '');
  // a run can cite one line twice; it is offered, counted and saved once
  const offer = () => [...new Map(lines(from()).map((l) => [JSON.stringify([l.about, l.says, l.quote, l.where]), l])).values()];
  const blank = () => { $('rec-owner').value = ''; $('rec-save').disabled = true; };   // at once, so nothing can be saved under the last name while the next is looked for
  const holds = async () => { $('rec-kept').textContent = (await shelf.kept()) ? KEPT : LOOSE; };   // true of every record here at once, so a late answer is never about the wrong one
  let asked = false, sure = null, turn = 0;   // sure: the record whose deletion was asked for once
  const record = { key, owner: () => $('rec-owner').value.trim(), get: async () => (key() ? shelf.get(key()) : null), change: shelf.change, keep: () => { shelf.keep().then(holds); }, needName: () => $('rec-owner').focus(), changed: () => refresh() };
  const inHand = () => { const p = pages(from()); return typeof p.then === 'function' || p.length > 0; };
  const files = readers ? mountAsk({ el: $('rec-files'), product, readers, record, measured: MEASURED, pages: async () => (readers.pages ?? pages)(from()), open: async () => pages(from()), apart: readers.apart, todo: () => unread() || (readers.apart && readers.apart()) || 'Load the files, then ask again.' }) : { show() {}, clear() {} };

  // Two looks at the shelf can overlap when files change quickly, and the older one may come back last: only the newest is ever shown. In the same
  // way, whatever a button does is for the record that was open when it was pressed, and says nothing over another one.
  async function refresh() {
    const mine = ++turn;
    try {
      const books = await shelf.list(); if (mine !== turn) return;
      const all = names(), was = box.name;
      box = R.settle(box, all, books, unnamed());
      if (box.name !== was) asked = false;
      if ($('rec-owner').value !== box.name) $('rec-owner').value = box.name;
      $('rec-from').innerHTML = all.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join('');
      $('rec-from').value = box.from;
      $('rec-several').hidden = all.length < 2;
      const offered = offer().length;
      $('rec-owners').innerHTML = books.map((b) => `<option value="${esc(b.owner)}">${n(b.lines, 'line')}</option>`).join('');
      const save = $('rec-save');
      save.disabled = offered === 0 || key() === '';
      save.textContent = offered ? `Save ${n(offered, 'proved line')}` : 'Save the proved lines';
      const book = key() ? await shelf.get(key()) : null, t = R.tally(book); if (mine !== turn) return;
      files.show({ files: inHand(), book });
      $('rec-have').hidden = t.total === 0; holds();
      sure = null; $('rec-drop').textContent = 'Delete this record';
      if (!asked) { $('rec-out').innerHTML = t.total ? `<p class="hint">${n(t.total, 'line')} on record for ${esc(book.owner)}: ${Object.entries(t.products).map(([p, k]) => `${k} from ${esc(p)}`).join(', ')}${t.waiting ? `. ${n(t.waiting, 'line')} waiting to be checked against the files` : ''}${t.asked ? `. ${n(t.asked, 'question')} left for a person` : ''}.</p>` : ''; }
    } catch (e) { if (mine === turn) { files.show({ files: inHand(), book: null }); $('rec-say').innerHTML = `<span class="dim">${esc(shut(e))}</span>`; } }   // nobody has pressed anything yet, so it is a note, not a failure
  }

  const save = run(async () => {
    if (R.settle(box, names(), []).from !== box.from) { await refresh(); say('The files changed as you pressed Save. Check whose record this is, then press it again.', true); return; }
    shelf.keep().then(holds);   // asked as Save is pressed, and not waited for: a browser that puts it to the person can take as long as they do
    const made = offer().map(R.prove), good = made.filter((m) => m.ok).map((m) => m.entry), refused = made.length - good.length;
    let r = null;
    await shelf.change(key(), (b) => (r = R.add(b ?? R.newBook($('rec-owner').value), good)).book);
    asked = false; await refresh();
    say(`Saved ${n(r.added, 'new line')}${r.already ? `; ${r.already} ${r.already === 1 ? 'was' : 'were'} already on record` : ''}${refused ? `; ${refused} did not read back word for word and ${refused === 1 ? 'was' : 'were'} left out` : ''}${r.left ? `; the record is full, so ${r.left} ${r.left === 1 ? 'was' : 'were'} turned away` : ''}.`, r.left > 0);
  });

  const card = (e) => {
    const p = R.placeOf(e), own = lineSays(e), waits = e.status !== 'retained' && !e.claim.p.startsWith(R.WAITS);
    return `<div class="rec-line${waits ? ' wait' : ''}"><blockquote>${esc(e.claim.o)}</blockquote><p>${own || `${esc(e.claim.s)} ${esc(e.claim.p)}`}</p><p>${esc(p.where)} · read by ${esc(p.product)}</p>${waits ? `<p><b>${e.status === 'outstanding' ? 'Its page has changed since it was saved, so it is not an answer.' : 'It came from a file and has not been checked against its page here yet.'}</b></p>` : ''}<button type="button" data-forget="${esc(e.sha256)}">Remove this line</button></div>`;
  };
  const look = run(async () => {
    const at = key(), book = await shelf.get(at); if (key() !== at) return;
    const r = R.ask(book, $('rec-q').value);
    asked = r.words.length > 0;
    if (!asked) { $('rec-out').innerHTML = '<p class="hint">Type a word or two that the line would hold.</p>'; return; }
    const all = [...r.found, ...r.waiting], words = quoted(r.words);
    $('rec-out').innerHTML = `<p>${r.found.length ? `<span class="pass">${n(r.found.length, 'proved line')}</span> ${r.found.length === 1 ? 'holds' : 'hold'} ${words}.` : `<span class="fail">Nothing proved on this record holds ${words}.</span>`}${r.waiting.length ? ` ${n(r.waiting.length, 'more line')} ${r.waiting.length === 1 ? 'does' : 'do'}, but ${r.waiting.length === 1 ? 'needs' : 'need'} checking first.` : ''}${all.length > SHOWN ? ` The first ${SHOWN} are shown.` : ''}</p>${all.slice(0, SHOWN).map(card).join('')}`;
  });

  const check = run(async () => {
    const at = key(), book = await shelf.get(at), coming = pages(from(), (book ? book.entries : []).map((e) => R.placeOf(e).where));
    if (typeof coming.then === 'function') $('rec-say').innerHTML = CHECKING;   // a busy tool can take seconds to hand them over
    const now = await coming; if (key() !== at) { if ($('rec-say').innerHTML === CHECKING) say(''); return; }
    if (!now.length) { say(unread() || 'Load the files first, then check the record against them.', true); return; }
    let r = null;
    await shelf.change(at, (b) => (r = R.recheck(b, now)).book);
    if (asked) await look(); else await refresh();
    if (key() === at) say(`${n(r.same, 'line')} read back the same${r.changed ? `; ${r.changed} no longer ${r.changed === 1 ? 'does' : 'do'}` : ''}${r.absent ? `; ${r.absent} ${r.absent === 1 ? 'was' : 'were'} not checked: ${r.absent === 1 ? 'its file is' : 'their files are'} not loaded here, or another tool read ${r.absent === 1 ? 'it' : 'them'}` : ''}.`, r.changed > 0);
  });

  const save2disk = run(async () => {
    const at = key(), book = await shelf.get(at); if (!book) return;
    const url = URL.createObjectURL(new Blob([R.exportBook(book)], { type: 'application/json' })), a = document.createElement('a');
    a.href = url; a.download = `record-${at.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'book'}.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    say(`Saved ${n(book.entries.length, 'line')} to your device as ${a.download}.`);
  });

  const load = run(async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    let words; try { words = await f.text(); } catch { say(`Not loaded: ${f.name} could not be opened. Close it in other programs, or finish the download, then load it again.`, true); return; }
    const got = R.importBook(words);
    if (!got.ok) { say(`Not loaded: ${got.why}.`, true); return; }
    shelf.keep().then(holds);
    let r = null;
    await shelf.change(R.ownerKey(got.book.owner), (b) => (r = R.add(b ?? R.newBook(got.book.owner), got.book.entries)).book);
    box = R.named(got.book.owner, from(), names()); asked = false; await refresh();
    say(`Loaded ${n(r.added, 'line')} for ${got.book.owner}${r.already ? `; ${r.already} already on record` : ''}. A line from a file becomes an answer once it is checked against its page here.`);
  });

  const drop = run(async () => {
    const at = key(), was = $('rec-owner').value;
    if (sure !== at) { const b = await shelf.get(at); if (key() !== at) return; sure = at; $('rec-drop').textContent = `Press again to delete ${n(b ? b.entries.length : 0, 'line')}`; return; }
    await shelf.drop(at); asked = false; await refresh();
    say(`Deleted the record for ${was}.`);
  });

  $('rec-owner').addEventListener('input', () => { box = R.named($('rec-owner').value, from(), names()); asked = false; say(''); refresh(); });
  $('rec-from').addEventListener('change', () => { box = { from: $('rec-from').value, name: '', typedFor: null }; asked = false; say(''); files.clear(); blank(); refresh(); });
  $('rec-save').addEventListener('click', save);
  $('rec-ask').addEventListener('click', look);
  $('rec-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); look(); } });
  $('rec-check').addEventListener('click', check);
  $('rec-export').addEventListener('click', save2disk);
  $('rec-drop').addEventListener('click', drop);
  $('rec-import').addEventListener('click', () => $('rec-file').click());
  $('rec-file').addEventListener('change', load);
  $('rec-out').addEventListener('click', run(async (e) => {
    const b = e.target.closest('[data-forget]'); if (!b) return;
    await shelf.change(key(), (book) => R.forget(book, b.getAttribute('data-forget')));
    await look(); say('Removed that line.');
  }));
  addEventListener('focus', refresh);   // another tool, in another tab, may have saved to the same record meanwhile
  holds(); refresh();   // said before the record is shown, so no button moves as it is being pressed
  return { refresh, record, fresh() { box = { ...box, typedFor: null, name: '' }; asked = false; say(''); files.clear(); blank(); return refresh(); } };
}
export default mountRecord;
