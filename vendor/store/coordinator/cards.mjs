// cards.mjs — what the question box says: the questions in a pasted list, the words on each answer's card, the buttons that make sense for it, the line under the box, and the table to download. No page and no
// saving in here: box.mjs puts these on the page and wires the buttons. Every word of a file, a question or a name is escaped, so nothing a file says is ever read as the page's own code.
//   x    { question, files, r, todo, kept }     one question and what became of it. r: what climb() gave     kept: what was said when it went on the record     todo: what to say when no files are open
import R from '../record/record.mjs';
import L from './ladder.mjs';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const count = (k, one, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
const tidy = (x) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim() : '');
export const MOST = 200;      // questions in one go
export const STEPS = Object.freeze({ record: 'The record', small: 'Small reader', deep: 'Deeper reader', person: 'A person' });
const READS = { small: 'the small reader', deep: 'the deeper reader' };
export const SHUT = 'the readers are not open';     // ladder.mjs's own words for a question looked up by words alone

/** questionsIn(text) → one question to a line, each once, the numbers and dots of a list dropped */
export const questionsIn = (text) => [...new Map(String(text ?? '').split('\n').map((l) => tidy(l).replace(/^(?:[•*–-]|\(?\d{1,3}[.)])\s+/, '')).filter((q) => L.keyOf(q) !== '').map((q) => [L.keyOf(q), q])).values()];

/** answerOf(r) → { says, who }: the answer in words and whose it is, for the card and for the table */
export function answerOf(r) {
  const s = r.by === 'record' ? L.said(r.entry) : null, who = s ? READS[s.by] || s.person : READS[r.by] || r.who || '';
  if (r.kind === 'ask') return { who: '', says: r.why === SHUT ? 'The readers are not open, so these are the nearest lines by words alone.' : `A person decides: ${r.why}.` };
  const on = s ? 'On the record: ' : '', from = s ? `, from ${s.from}` : '';
  return { who, says: r.kind === 'none' ? `${on}${who} says the files do not answer it${from}. The nearest line:` : `${on}${s ? 'answered' : 'Answered'} by ${who}${from}.` };
}

/** outcome(list, left, more) → the line under the box when a run is over. left: questions not reached; more: there were more than it takes at once */
export function outcome(list, left = 0, more = false) {
  const t = tallyOf(list), n = list.length, read = t.reads ? ` The deeper reader read ${count(t.reads, 'line')}.` : '', one = n === 1 ? list[0].r : null;
  const said = !one ? `${count(n, 'question')}: ${n - t.open} answered, ${t.open} for a person.` : !list[0].files && one.kind === 'ask' ? 'Not on the record, and no files are open.' : one.kind === 'ask' ? 'No clear answer. The nearest lines are below.' : one.by === 'record' ? 'Answered from the record. Nothing was read again.' : 'Answered, with its line.';
  return `${said}${read}${left ? ` Stopped with ${left} left.` : ''}${more ? ` The first ${MOST} were asked.` : ''}`;
}

/** lineSays(entry) → what a question kept on the record says of itself, for the panel's list; '' for a line of any other kind */
export function lineSays(entry) {
  const s = L.said(entry); if (!s) return '';
  const then = s.kind === 'answer' ? `Answered by ${READS[s.by] || s.person}, from ${s.from}.` : s.kind === 'none' ? `${s.person} says ${s.from} ${s.from === 'the record alone' || s.from.startsWith('1 ') ? 'does' : 'do'} not answer it. This is the nearest line.` : 'It waits for a person. This is the nearest line.';
  return `<b>${esc(s.question)}</b> ${esc(then)}`;
}

/** tallyOf(list) → how many questions each step settled, and how many lines the deeper reader read */
export function tallyOf(list) {
  const t = { record: 0, small: 0, deep: 0, person: 0, open: 0, reads: 0 };
  for (const { r } of list) { t[r.by]++; t.reads += r.reads; if (r.kind === 'ask') t.open++; }
  return t;
}
export const rowsOf = (list) => list.map(({ question, r }) => ({ question, answer: r.kind === 'answer' ? r.line.quote : r.kind === 'none' ? 'The files do not say.' : '', where: r.kind === 'answer' ? r.line.where : '', who: r.kind === 'ask' ? 'waits for a person' : answerOf(r).who }));

const place = (l) => `<p>${esc(l.where)}${l.label ? ` · ${esc(l.label)}` : ''}${l.heading ? `, ${esc(l.heading)}` : ''}</p>`;
// a row of a table is its cells and nothing else, so its column names are put under it
const quote = (l) => `<blockquote>${esc(l.quote)}</blockquote>${/^row \d/.test(l.label) && l.text && l.text !== l.quote ? `<p class="ask-row">${esc(l.text)}</p>` : ''}${place(l)}`;
/** others(r) → the lines a person may choose instead: the likeliest first, and never the one already given as the answer */
export const others = (r) => [...(r.kind === 'ask' && r.line ? [r.line] : []), ...r.near.filter((a) => !r.line || a.quote !== r.line.quote || a.where !== r.line.where)];

/** cardOf(x, bare) → one question and what became of it. bare: the product shows its own answer itself, so only the way there and the buttons; what a person chose is shown here all the same */
export function cardOf(x, bare = false) {
  const { r } = x, a = answerOf(r), some = others(r), b = (act, words, kind = 'btn ghost', k = '') => `<button type="button" class="${kind}" data-act="${act}"${k === '' ? '' : ` data-k="${k}"`}>${words}</button>`;
  const choose = `${some.length ? '' : '<p>No line here is near it.</p>'}${some.map((l, k) => `<div class="ask-one">${quote(l)}${b('line', 'This line answers it', 'btn ghost', k)}</div>`).join('')}
    <div class="rec-row"><label>Or paste the words that answer it<input type="text" data-words autocomplete="off" placeholder="copied from the page"></label>${b('words', 'Use these words')}</div>
    <div class="rec-row">${some.length || r.line ? `${b('none', 'The files do not say')}${r.kind === 'ask' ? b('waiting', 'Leave it on the list') : ''}` : ''}</div>`;
  const does = x.kept ? `<p><span class="pass">${esc(x.kept)}</span></p>`
    : r.by === 'record' ? `<div class="rec-row">${x.files ? b('again', 'Ask the files again') : ''}${b('drop', 'Remove it from the record')}</div>`
      : !x.files ? `<p>${esc(x.todo)}</p>`
        : r.kind === 'ask' ? choose : `<div class="rec-row">${b('keep', 'Keep this answer')}</div><details><summary>Choose another line</summary>${choose}</details>`;
  return `<article class="rec-line ask-card${r.kind === 'ask' ? ' wait' : ''}" tabindex="-1">${bare ? '' : `<h4>${esc(x.question)}</h4>`}${r.kind === 'ask' ? (bare ? '' : `<p><b>${esc(a.says)}</b></p>`) : `${bare && r.by !== 'person' ? '' : quote(r.line)}<p><b>${esc(a.says)}</b></p>`}
    <details><summary>How it got here</summary><ol>${r.path.map((p) => `<li><b>${STEPS[p.who]}:</b> ${esc(p.did)}.</li>`).join('')}</ol></details>${does}</article>`;
}

/** find(files, words) → the open page that holds the pasted words, whole, as a line; null when none does */
export function find(files, words) {
  const want = tidy(words); if (want === '') return null;
  for (const p of files.list) if (tidy(p.text).includes(want) && R.prove({ product: 'x', about: 'x', says: 'x', quote: want, source: p.text, where: p.where }).ok) return { quote: want, where: p.where };
  return null;
}

export const CSS = `
.ask textarea{display:block;width:100%;box-sizing:border-box;min-height:4.6rem;resize:vertical;font:1rem/1.45 var(--sans);color:var(--ink);background:var(--bg);border:1px solid var(--line2);border-radius:.5rem;padding:.6rem .7rem}
.ask textarea:focus-visible,.ask-card:focus-visible{outline:2px solid var(--cyan);outline-offset:1px}
.ask>label{display:flex;flex-direction:column;gap:.3rem;font:600 .82rem/1.3 var(--sans);color:var(--muted)}
.ask-steps{display:flex;flex-wrap:wrap;gap:.45rem 1.5rem;list-style:none;margin:.7rem 0 0;padding:0 1.2rem 0 0}
.ask-steps li{position:relative}
.ask-steps li:not(:last-child)::after{content:"→";position:absolute;right:-1.2rem;color:var(--muted);font-weight:400}
.ask-steps li{display:flex;align-items:center;gap:.4rem;font:600 .78rem/1 var(--sans);color:var(--muted);border:1px solid var(--line2);border-radius:2rem;padding:.45rem .75rem}
.ask-steps li.on{color:var(--ink);border-color:var(--cyan);box-shadow:0 0 0 1px var(--cyan)}
.ask-steps b{color:var(--cyan)}
.ask progress{display:block;width:100%;height:.5rem;accent-color:var(--cyan);margin:.5rem 0}
.ask [hidden]{display:none!important}
.ask-card h4{margin:0 0 .5rem;font:700 1rem/1.35 var(--sans);letter-spacing:normal;text-transform:none;color:var(--ink);overflow-wrap:anywhere}
.ask-card b{color:var(--ink)}
.ask-card details{margin:.3rem 0}
.ask-card summary,.ask-how summary{cursor:pointer;font:600 .82rem/1.4 var(--sans);color:var(--muted);padding:.35rem 0}
.ask-card ol{margin:.2rem 0 .4rem;padding-left:1.2rem;font:.85rem/1.5 var(--sans);color:var(--muted)}
.ask-one{border-top:1px solid var(--line);margin-top:.7rem;padding-top:.7rem}
.ask-one .btn{margin-top:.5rem}
.ask-card .ask-row{color:var(--ink);overflow-wrap:anywhere}
.ask-card .rec-row{margin:.6rem 0 0}`;

const FEW = ['none', 'one', 'two', 'three', 'four', 'five', 'six'];
/** how(m, rule) → the fold under the box: what each step does under the rule in use, and what was measured (measured.mjs) */
export const how = (m, { depth, use, [use]: by } = L.RULE) => `<details class="ask-how"><summary>How a question is answered</summary>
<p>Four steps, the quickest first. Each one settles the question or passes it on.</p>
<p><b>1. The record.</b> Press Keep under an answer and it is saved here. Ask the same files the same question again and it comes straight back, once its line is checked on the page. What you saved under this name in our other tools is searched with your files.</p>
<p><b>2. Small reader.</b> A small model compares your question with every line, by words and by meaning. It drops what cannot be the answer, such as a line with no date when you ask for a date, and hands on the closest. It never answers by itself.</p>
<p><b>3. Deeper reader.</b> A larger model reads those one at a time, ${FEW[depth]} at most, and scores how surely each answers you. ${by.sure > by.line ? 'It stops early only when it is sure. Your answer is the line that passes a mark set before the test.' : 'It stops at the first to pass a mark that was set before the test. That is your answer.'} If no line passes, it gives none.</p>${by.doubt ? `
<p>A line is stated only when it stands clear of the others. How open the choice still is, is measured as entropy, the estate’s reading of GEP by Gary W. Floyd. Lines that give the same figure back each other up.</p>` : ''}
<p><b>4. A person.</b> Anything still unclear comes to you with the nearest lines. Choose one, paste the right words, say the files do not answer it, or leave it on the list.</p>
<p>An answer is always a line copied word for word from one of your pages, with its file and page beside it, so you can check it. If the answer takes more than one line, ask for each part.</p>
<p>Both readers run inside this browser. They are downloaded once from this site. Your files and questions are never sent.</p>${m ? `
<p>${m}</p>` : ''}</details>`;
