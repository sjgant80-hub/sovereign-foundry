// box.mjs — the question box on the page. Ask the open files, one question or a whole questionnaire; see which step settled each one; keep an answer, or settle it yourself. The rules are ladder.mjs's, the reading is
// readers.js's, the words are cards.mjs's, and what is kept goes into the record the panel has open. record/panel.mjs mounts it; a product with a question box and readers of its own uses the cards alone.
//   mountAsk({ el, product, readers, pages, open, apart, todo, record })   → { show({ files, book }), clear() }
//        readers   { start, base, request } for desk.mjs     pages()   the open pages, or a promise of them     todo()   what to say when there are none
//        open()    every page in hand, when a question may not be put to all of them: the record's lines are read beside the pages only for pages that are not in hand     apart()   what to say about the rest, or ''
//   cards({ out, me, product, record, setNow, say, again })    → { list, put(x, at), clear(), keepAll() }     the answers, and every button on them
//        x         { question, files, r, todo }     r: what climb() gave     files.find(words): for a product that keeps its pages elsewhere, the page that holds pasted words     me: the field that holds the person's name     setNow(): the mark of the pages open now
//        record    { key(), owner(), get(), change(f), keep(), needName(), changed() }     the panel's: whose record is open, and how it is read and written
// Nothing is saved until a button says so, and nothing leaves the browser.
import R from '../record/record.mjs';
import L from './ladder.mjs';
import { desk, setOf, READERS } from './desk.mjs';
import { esc, count, MOST, STEPS, SHUT, questionsIn, outcome, tallyOf, rowsOf, others, cardOf, find, how } from './cards.mjs';

const tidy = (x) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim() : '');

export function cards({ out, me, product, record, setNow, say, again, bare = false }) {
  const list = [];
  const draw = (i) => { const html = cardOf(list[i], bare), had = out.children[i]; if (had) had.outerHTML = html; else out.insertAdjacentHTML('beforeend', html); };
  const name = () => tidy(me.value);
  // every keep goes through here: whose record, who says so, and the very files the question was asked of. A line that is refused writes nothing
  async function keep(those, by) {
    const at = record.key(), owner = record.owner(), person = name();
    if (at === '') { record.needName(); say('Say whose record this is, then press it again.', true); return []; }
    if ((by === 'person' || by === 'none') && person === '') { me.focus(); say('Type your name first: an answer you give carries it.', true); return []; }
    const set = await setNow();
    if (those.some(([x]) => x.files.set !== set)) { say('The files have changed since this was asked. Ask it again.', true); return []; }
    record.keep(); let made = [], why = '';
    try {
      await record.change(at, (b) => {
        let book = b ?? R.newBook(owner); made = [];
        for (const [x, line] of those) { const r = L.keep(book, { question: x.question, by: by || x.r.by, person, files: x.files, line, product }); if (r.ok) { book = r.book; made.push([x, line, r.entry]); } else why = r.why; }
        if (!made.length) throw Object.assign(new Error(why), { refused: true });
        return book;
      });
    } catch (e) { if (!e.refused) throw e; say(`Not kept: ${why}.`, true); return []; }
    for (const [x, line, entry] of made) {
      if (by === 'waiting') x.kept = `It waits for a person on the record for ${owner}.`;
      else { x.kept = `Kept on the record for ${owner}.`; if (by) x.r = { ...x.r, by: 'person', kind: by === 'none' ? 'none' : 'answer', who: person, line, entry }; }
      draw(list.indexOf(x));
    }
    say(`${made.length === 1 ? 'Kept' : `Kept ${count(made.length, 'answer')}`} on the record for ${owner}.${why ? ` ${count(those.length - made.length, 'line')} did not read back: ${why}.` : ''}`, why !== '');
    await record.changed(); return made;
  }
  async function act(b) {
    const card = b.closest('.ask-card'), i = [...out.children].indexOf(card), x = list[i], does = b.dataset.act, near = others(x.r); let made = [];
    if (does === 'keep') made = await keep([[x, x.r.line]], '');
    else if (does === 'line') made = await keep([[x, near[+b.dataset.k]]], 'person');
    else if (does === 'none' || does === 'waiting') made = await keep([[x, x.r.kind === 'ask' && near.length ? near[0] : x.r.line]], does);
    else if (does === 'words') { const words = card.querySelector('[data-words]').value, line = await (x.files.find ?? ((w) => find(x.files, w)))(words); if (line) made = await keep([[x, line]], 'person'); else say('Those words are not on any open page, word for word.', true); }
    else if (does === 'again') { await again(x, i); return; }
    else if (does === 'drop') { await record.change(record.key(), (book) => R.forget(book, x.r.entry.sha256)); list.splice(i, 1); card.remove(); say('Removed from the record.'); await record.changed(); return; }
    if (made.length && out.children[i]) out.children[i].focus();     // the button that was pressed is gone, so the reader's place is kept on its card
  }
  let busy = false;
  out.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b || busy) return;
    busy = true; try { await act(b); } catch (err) { say(`It could not be kept here (${(err && err.name) || 'unknown reason'}): a private window or a preview blocks it.`, true); } finally { busy = false; }
  });
  out.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-words]')) { e.preventDefault(); e.target.closest('.rec-row').querySelector('[data-act]').click(); } });
  return {
    list,
    put(x, i = list.length) { list[i] = x; draw(i); },
    clear() { list.length = 0; out.innerHTML = ''; },
    stated: () => list.filter((x) => x.files && !x.kept && x.r.kind === 'answer' && x.r.by !== 'record'),
    keepAll() { const those = this.stated().map((x) => [x, x.r.line]); return those.length ? keep(those, '') : []; },
  };
}

export function mountAsk({ el, product, readers, pages, open = pages, apart = () => '', todo, record, measured = '' }) {
  const D = desk(readers), MB = READERS.megabytes;
  el.classList.add('ask'); el.hidden = true;
  el.innerHTML = `<label>Ask these files. Paste several questions, one to a line<textarea id="ask-q" rows="2" placeholder="for example: Who approves access requests?"></textarea></label>
    <p class="hint" id="ask-apart" hidden></p>
    <div class="rec-row"><button class="btn primary" id="ask-go" type="button">Ask</button><button class="btn ghost" id="ask-open" type="button">Open the readers (${MB} MB, once)</button><button class="btn ghost" id="ask-left" type="button" hidden></button></div>
    <progress id="ask-bar" max="1" value="0" hidden aria-label="How far it is"></progress>
    <p class="rec-say" id="ask-say" role="status" aria-live="polite"></p>
    <ol class="ask-steps" id="ask-steps" aria-hidden="true">${Object.entries(STEPS).map(([k, w]) => `<li data-step="${k}">${w} <b></b></li>`).join('')}</ol>
    <div class="rec-row" id="ask-tools" hidden><label>Your name, for answers you give<input type="text" id="ask-me" autocomplete="off"></label><button class="btn ghost" id="ask-keep" type="button">Keep the answers</button><button class="btn ghost" id="ask-csv" type="button">Download the answers</button></div>
    <div id="ask-out"></div>${how(measured)}`;
  const $ = (id) => el.querySelector('#' + id), say = (msg, bad) => { $('ask-say').innerHTML = msg ? `<span class="${bad ? 'fail' : 'pass'}">${esc(msg)}</span>` : ''; };
  const bar = (got, of) => { const b = $('ask-bar'); b.hidden = of === undefined; if (!b.hidden) { b.max = of; b.value = got; } };
  const setNow = async () => setOf((await pages()).map((p) => ({ where: p.where, text: p.text })));
  let running = false, stop = false, base = null, left = [], turn = 0;     // turn: a run ends without a word when other files are opened under it
  const C = cards({ out: $('ask-out'), me: $('ask-me'), product, record: { ...record, changed: async () => { await record.changed(); tools(); } }, setNow, say, again: (x, i) => go([x.question], { again: true, at: i }) });
  const light = (who) => { for (const li of $('ask-steps').children) li.classList.toggle('on', li.dataset.step === who); };
  function tools() {
    const t = tallyOf(C.list), some = C.stated().length;
    for (const li of $('ask-steps').children) li.querySelector('b').textContent = t[li.dataset.step] || '';
    $('ask-tools').hidden = !C.list.some((x) => x.files); $('ask-keep').hidden = some < 2; $('ask-keep').textContent = `Keep the ${some} answers`;
  }
  async function openReaders() {
    const b = $('ask-open'); b.disabled = true; say('');
    try { await D.open(({ got, of }) => { bar(got, of); $('ask-say').textContent = `Opening the readers: ${Math.round(got / 1e6)} of ${MB} MB.`; }); b.hidden = true; say('The readers are open. They work without the internet now.'); return true; }
    catch (e) { say(`The readers did not open: ${e.message}. Questions are looked up by words alone, and a person chooses the line.`, true); return false; }
    finally { bar(); b.disabled = false; }
  }
  async function go(questions, { again = false, at = -1 } = {}) {
    if (running) { stop = true; $('ask-go').textContent = 'Stopping…'; return; }
    const all = questions || questionsIn($('ask-q').value), asked = all.slice(0, MOST);
    if (!asked.length) { say('Type a question first.', true); $('ask-q').focus(); return; }
    const mine = ++turn; running = true; stop = false; $('ask-go').textContent = 'Stop'; say(''); if (at < 0) { C.clear(); tools(); }
    try {
      let had = null; try { had = await record.get(); } catch { /* no record can be kept here: the files can still be asked */ }
      const book = R.add(had, []).book, files = await D.files(await pages(), L.onRecord(book, await open()));
      if (files && !D.isOpen() && await D.kept()) await openReaders();
      const hands = files && { read: files.read, look: async (q) => { const seen = await files.look(q, ({ read, of }) => { if (mine !== turn) return; bar(read, of); $('ask-say').textContent = `Reading the files for the first time: ${read} of ${of} sentences.`; }); bar(); return seen; } };
      for (const [i, question] of asked.entries()) {
        if (stop) break;
        if (asked.length > 1) $('ask-say').textContent = `Question ${i + 1} of ${asked.length}.`;
        const r = await L.climb({ question, book, files, hands, base, again, onStep: (path, doing) => light(doing) }); base = r.base;
        if (mine !== turn) return;
        C.put({ question, files, r, kept: '', todo: todo() }, at < 0 ? C.list.length : at); tools();
      }
      say(at < 0 ? outcome(C.list, asked.length - C.list.length, all.length > MOST) : outcome([C.list[at]]));
    } catch (e) { if (mine === turn) say(`It stopped: ${(e && e.message) || e}.`, true); }
    finally { running = false; light(''); bar(); $('ask-go').textContent = 'Ask'; if (at >= 0 && $('ask-out').children[at]) $('ask-out').children[at].focus(); }
  }
  $('ask-go').addEventListener('click', () => go());
  $('ask-q').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!running) go(); } });
  // a question already on the page was looked up by words alone: with the readers open it is asked again
  $('ask-open').addEventListener('click', async () => { if (running) return; const waited = C.list.filter((x) => x.files && !x.kept && x.r.why === SHUT).map((x) => x.question); if (await openReaders() && waited.length) await go(waited); });
  $('ask-left').addEventListener('click', () => { if (running) return; $('ask-q').value = left.join('\n'); go(); });
  $('ask-keep').addEventListener('click', async () => { try { await C.keepAll(); } catch (e) { say(`They could not be kept here (${(e && e.name) || 'unknown reason'}).`, true); } });
  $('ask-csv').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob(['\ufeff', L.sheet(rowsOf(C.list))], { type: 'text/csv' })), a = document.createElement('a');
    a.href = url; a.download = 'answers.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000); say(`Saved ${count(C.list.length, 'question')} to your device as answers.csv.`);
  });
  D.kept().then((here) => { if (here) $('ask-open').textContent = 'Open the readers (already in this browser)'; });
  return {
    show({ files, book }) {
      left = L.waiting(book).map((w) => w.question); el.hidden = !files && !(book && book.entries.length); $('ask-apart').textContent = apart(); $('ask-apart').hidden = !apart();
      $('ask-left').hidden = left.length === 0; $('ask-left').textContent = left.length === 1 ? 'Answer the question left for a person' : `Answer the ${left.length} questions left for a person`;
    },
    clear() { turn++; stop = running; C.clear(); tools(); say(''); },
  };
}
export default { mountAsk, cards };
