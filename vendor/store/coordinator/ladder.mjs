// ladder.mjs — one question, four steps, the cheapest first: the record, the small reader, the deeper reader, a person.
// Each step either settles the question or hands it up with what it found. The record settles what was settled before, and only while the pages still read the same; and the lines any tool proved for this client on
// pages that are not open here are read along with the pages that are. The small reader weighs every line by words and by meaning, leaves out those that could not be the answer, and passes on the likeliest. The deeper
// reader takes them one at a time, and a line is stated only when it says yes and the line stands clear of the others. Whatever is left goes to a person, with the likeliest line in front of them.
// Nothing is written: every answer is a line of a page, and what a person keeps goes into the record, so the same question is never paid for twice.
//   climb({ question, book, files, hands, rule, again, onStep })   → { question, by, kind, line, near, why, reads, path, entry }
//         files: null when there is nothing to read, else { pages, set, text(where), unit, kept }     hands: { look(question), read(question, id) }, the readers     onStep(path, doing): told as each step begins and ends
//         pages: how many are open     kept: how many lines of the record are read with them     unit: what the pages are when they are not pages ('clause')     again: true to read the files even when the record holds the answer
//         by: 'record' | 'deep' | 'person'     kind: 'answer' | 'none' (a person said the files do not say) | 'ask' (a person is needed)
//   recall(book, question, files)   → what the record holds for this question: { kind, entry, said, before, why }
//   onRecord(book, pages)           → the record's proved lines on pages that are not among these: [{ where, kept: [[about, words]] }], for the readers
//   keep(book, { question, by, person, files, line, product })   → { ok, book, entry } | { ok: false, why }     by: 'small' | 'deep' | 'person' | 'none' | 'waiting'. This rule never lets the small reader answer; a product with an engine of its own may
//   asLine({ question, by, person, files, line, product })         → that answer as a line for record.mjs prove(), for a product that saves several at once
//   said(entry)                     → what a kept line says of its question, or null for a line of any other kind
//   waiting(book)                   → the questions left for a person: [{ question, entry }]      same(a, b) → whether two lines { quote, where } are one answer
//   earlier(entry, text)            → an answer kept before, held against the files open now: { line, who, is } or null    is: 'stands' its words are still there | 'gone' they are not | 'none' a person said the files do not answer it
//   against(was, line)              → why a new answer needs a person when that one was given before, or '' when it does not
//   standing(best, had, by, asks)   → how well the best line stands among the lines read so far      sheet(rows) → the answers as a table file
// The rule. A line's standing is the deeper reader's score for it, with something added for how far words, meaning and the small reader's own choice agree on it, and something taken off for the entropy of the lines read,
// which is how open the scores leave which of them it is, from 0 (one of them) to 1 (any of them): score + agree × agreement − doubt × entropy. It is stated when that is over the line, and reading stops before the last
// line only when it is over the higher mark, sure. With no weight on entropy it is a fixed line, and that is the other rule in here (rule.use 'fixed'). Both were set the same way on the same open questions: the weights are
// the ones under which the standing says best how likely the line is to be right, and the line is where that is better than five to one, a wrong answer costing five right ones. Both were put to the same sealed questions, and
// the one that did better there is in use.
// Pure but for the hands it is given; input it cannot read goes to a person, never a throw.
import R from '../record/record.mjs';
import { asksFor, agree } from './kind.mjs';
import { entropy } from './vendor/femto-cube/law.mjs';

// depth: how many lines the deeper reader takes at most     line: what a standing must be over     sure: what it must be over to stop before that many are read
export const RULE = Object.freeze({
  v: 'coordinator-rule/3', use: 'fixed', depth: 4,
  entropy: Object.freeze({ agree: 970000, doubt: 1210000, line: 1170000, sure: 1720000 }),
  fixed: Object.freeze({ agree: 980000, doubt: 0, line: 1290000, sure: 1290000 }),
});
const SHARP = 4e-6;           // how sharply the deeper reader's scores are weighed against each other: a quarter of a million apart is e to one
const arr = (x) => (Array.isArray(x) ? x : []);
const isObj = (x) => x !== null && typeof x === 'object';
const tidy = (x) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim() : '');
const no = (why) => ({ ok: false, why });
const SEARCHABLE = 4e9;       // characters looked through at most to see which of the record's lines the open pages hold already: beyond it a line may be read twice, and nothing else changes

/** The same question, however it was typed: case, spaces and the marks around it aside. */
export const keyOf = (q) => tidy(q).toLowerCase().replace(/^[\s"'“”‘’]+|[\s?!.,;:"'“”‘’]+$/gu, '');

const READER = { small: 'the small reader', deep: 'the deeper reader' };
const ALONE = 'the record alone';
const from = (f) => (f.pages === 0 ? ALONE : `${f.pages} ${f.unit === 'clause' ? 'clause' : 'page'}${f.pages === 1 ? '' : 's'} (set ${f.set})`);
const SAYS = {
  small: (f) => `was answered by ${READER.small}, from ${from(f)}`,
  deep: (f) => `was answered by ${READER.deep}, from ${from(f)}`,
  person: (f, who) => `was answered by ${who}, a person, from ${from(f)}`,
  none: (f, who) => `is not answered in ${from(f)}, says ${who}. The nearest line is`,
  waiting: (f) => `${R.WAITS}, after ${from(f)}. The nearest line is`,
};
const HEARD = [
  [/^was answered by (the small reader|the deeper reader|.+, a person), from (the record alone|\d+ (?:page|clause)s?)(?: \(set ([0-9a-f]{12})\))?$/, (m) => ({ kind: 'answer', by: m[1] === READER.small ? 'small' : m[1] === READER.deep ? 'deep' : 'person', person: m[1].endsWith(', a person') ? m[1].slice(0, -10) : '', from: m[2], set: m[3] || '' })],
  [/^is not answered in (the record alone|\d+ (?:page|clause)s?)(?: \(set ([0-9a-f]{12})\))?, says (.+)\. The nearest line is$/, (m) => ({ kind: 'none', by: 'person', person: m[3], from: m[1], set: m[2] || '' })],
  [/^waits for a person, after (the record alone|\d+ (?:page|clause)s?)(?: \(set ([0-9a-f]{12})\))?\. The nearest line is$/, (m) => ({ kind: 'waiting', by: 'person', person: '', from: m[1], set: m[2] || '' })],
];
export function said(entry) {
  const p = isObj(entry) && isObj(entry.claim) ? String(entry.claim.p) : '';
  for (const [form, read] of HEARD) { const m = form.exec(p); if (m) return { question: String(entry.claim.s), ...read(m) }; }
  return null;
}
const about = (book, question) => { const k = keyOf(question); return arr(isObj(book) ? book.entries : null).map((entry) => ({ entry, said: said(entry) })).filter((x) => x.said && k !== '' && keyOf(x.said.question) === k); };

export function recall(book, question, given) {
  const files = isObj(given) && given.pages > 0 ? given : null;                                              // with nothing open there is nothing to read a line back against
  const lines = about(book, question).reverse(), kept = lines.filter((x) => x.said.kind !== 'waiting');     // the newest first
  const stands = ({ entry, said: s }) => (files ? s.set === files.set && R.readBack(entry, files.text(R.placeOf(entry).where)).ok : entry.status === 'retained');
  const hit = kept.find(stands);
  if (hit) return { kind: hit.said.kind, ...hit, before: null, why: files ? 'answered before from these same pages, and the line still reads back' : 'answered before; its files are not open to read it back against' };
  const last = kept.length ? kept[0].entry : null, why = last ? (files ? 'answered before, but not from these files as they are now' : 'answered before, and that line needs checking against its page') : lines.length ? 'asked before, and still waiting for a person' : 'not asked before';
  return { kind: null, entry: null, said: null, before: last, why };
}

/** onRecord: what any tool proved for this client on a page that is not open here. A line that waits, that needs checking, or that a person said is no answer is not among them; nor is one whose words are in the open pages. */
export function onRecord(book, pages, most = SEARCHABLE) {
  const open = new Set(arr(pages).map((p) => p.where)), all = arr(pages).map((p) => tidy(p.text)).join('\n'), at = new Map(), seen = new Set(), lines = arr(isObj(book) ? book.entries : null);
  for (const e of lines) {
    if (!isObj(e) || !isObj(e.claim) || e.status !== 'retained') continue;
    const { where } = R.placeOf(e), s = said(e), key = JSON.stringify([where, e.claim.o]);
    if (open.has(where) || seen.has(key) || (s && s.kind !== 'answer') || (lines.length * all.length < most && all.includes(e.claim.o))) continue;
    seen.add(key); at.set(where, [...(at.get(where) || []), [s ? '' : e.claim.s, e.claim.o]]);     // a question it once answered is not what its page says of it
  }
  return [...at].map(([where, kept]) => ({ where, kept }));
}

export const asLine = ({ question, by, person, files, line, product }) => ({ product, about: question, says: SAYS[by](files, person), quote: line.quote, source: files.text(line.where), where: line.where });

export function keep(book, { question, by, person = '', files, line, product } = {}) {
  const who = tidy(person).slice(0, 80);
  if (keyOf(question) === '') return no('there is no question to keep it under');
  if (!Object.hasOwn(SAYS, by)) return no('nobody is named as having answered it');
  if ((by === 'person' || by === 'none') && who === '') return no('say who you are first: a person’s answer carries their name');
  if (!isObj(files) || !isObj(line)) return no('there is no line of an open file to keep it with');
  const made = R.prove(asLine({ question, by, person: who, files, line, product }));
  if (!made.ok) return made;
  const entry = by === 'waiting' ? { ...made.entry, status: 'outstanding' } : made.entry;
  // it no longer waits, and a line kept again becomes the newest; every other answer kept for the question stays where it is
  const settled = about(book, question).filter((x) => x.said.kind === 'waiting' || x.entry.sha256 === entry.sha256).reduce((b, x) => R.forget(b, x.entry.sha256), book);
  const r = R.add(settled, [entry]);
  return r.added === 1 ? { ok: true, book: r.book, entry } : no('the record is full');
}

export function waiting(book) {
  const last = new Map();
  for (const entry of arr(isObj(book) ? book.entries : null)) { const s = said(entry); if (s && s.kind === 'waiting') last.set(keyOf(s.question), { question: s.question, entry }); }
  return [...last.values()];
}

/** likeliest(had) → of the lines read, the one the deeper reader says yes to most surely; null when it says yes to none */
export const likeliest = (had) => had.filter((x) => x.yes).reduce((a, x) => (a && a.score >= x.score ? a : x), null);

/** standing: a line that gives the same value, or the same words, is no rival of the best one. It says the same */
export function standing(best, had, by, asks = null) {
  const rivals = had.filter((x) => x === best || !x.yes || !(x.line.quote === best.line.quote || agree(asks, x.line.quote, best.line.quote)));
  const pull = rivals.map((x) => Math.exp((x.score - best.score) * SHARP)), all = pull.reduce((a, b) => a + b, 0);
  return best.score + by.agree * best.agree - by.doubt * (rivals.length > 1 ? entropy(pull.map((p) => p / all)) : 0);
}

export const same = (a, b) => a.quote === b.quote || (a.where === b.where && (a.quote.includes(b.quote) || b.quote.includes(a.quote)));     // the same words are the same answer, whichever tool named the page
export const lineOf = (entry) => ({ quote: entry.claim.o, where: R.placeOf(entry).where });

// An answer already kept is never replaced quietly. The same words again are the same answer, wherever they stand now; anything else is for a person, and so is every answer to a question a person said the files do not answer
export function earlier(entry, text) {
  const s = said(entry); if (!s) return null;
  const line = lineOf(entry), who = READER[s.by] || s.person;
  return { line: { ...line, label: `answered before by ${who}` }, who, is: s.kind === 'none' ? 'none' : R.readBack(entry, text(line.where)).ok ? 'stands' : 'gone' };
}
export function against(was, line) {
  if (!was || (was.is !== 'none' && same(was.line, line))) return '';
  return `${was.is === 'none' ? `${was.who} said the files do not answer it` : was.is === 'gone' ? 'it was answered before with words these files no longer hold' : 'it was answered before with another line'}, so a person decides`;
}

const lines = (n) => `${n} ${n === 1 ? 'line' : 'lines'}`;
const one = (a, b) => same(a, b) || (a.id !== undefined && a.id === b.id);     // the two readers may quote two sentences of one line
const beside = (line, list, most) => arr(list).filter((x, i, all) => !(line && one(x, line)) && all.findIndex((y) => one(x, y)) === i).slice(0, most);     // each once, and never the one it stands beside
export async function climb({ question, book, files, hands, rule = RULE, again = false, onStep = () => {} } = {}) {
  const path = [], q = tidy(question), had = []; const by = rule[rule.use], asks = asksFor(q);
  const tell = (doing) => onStep(path.map((x) => ({ ...x })), doing), step = (who, did) => { path.push({ who, did }); };
  const end = (who, kind, more) => { const out = { question: q, by: who, kind, line: null, near: [], why: '', entry: null, reads: had.length, path, ...more }; tell(null); return out; };
  let was = null, first = [];     // first: the answer kept before, when its words are still in the files: a person sees it before the nearest lines
  // three lines at most, each once: the one given, the answer kept before, then the others
  const toPerson = (why, line, near) => { step('person', why); return end('person', 'ask', { why, line, near: beside(line, [...first, ...arr(near)], line ? 2 : 3) }); };
  if (keyOf(q) === '') return toPerson('there is no question', null, []);
  tell('record');
  const held = recall(book, q, files), kept = again && held.kind ? { ...held, kind: null, before: held.entry, why: 'answered before, and asked again' } : held;
  step('record', files && files.kept > 0 && !kept.kind ? `${kept.why}. ${files.kept === 1 ? 'The line' : `The ${files.kept} lines`} it holds from other files ${files.kept === 1 ? 'is' : 'are'} read too` : kept.why);
  if (kept.kind) return end('record', kept.kind, { line: lineOf(kept.entry), entry: kept.entry, why: kept.why });
  if (!files) return toPerson('there is nothing open to read', null, []);
  try {
    was = earlier(kept.before, files.text); first = was && was.is === 'stands' ? [was.line] : []; tell('small');
    const L = await hands.look(q);
    if (!L.open) { step('small', 'looked by words alone: the readers are not open'); return toPerson('the readers are not open', null, L.near); }
    const some = L.read.slice(0, rule.depth), holding = asks ? ` that ${some.length === 1 ? 'holds' : 'hold'} ${asks.says}` : '';
    step('small', some.length ? `weighed ${lines(L.lines)} by words and by meaning, and passed on the likeliest ${some.length === 1 ? 'one' : some.length}${holding}` : `weighed ${lines(L.lines)}, and none of them ${asks ? `holds ${asks.says}` : 'could be the answer'}`);
    if (!some.length) return toPerson(asks ? `no line here holds ${asks.says}` : 'no line here could be the answer', null, L.near);
    let best = null, clear = false;
    for (const x of some) {
      tell('deep');
      const r = await hands.read(q, x.id); had.push({ agree: x.agree, score: r.score, yes: r.verdict === 'ANSWER' && !!r.line, line: r.line || x.line });
      best = likeliest(had); const at = best === null ? -Infinity : standing(best, had, by, asks); clear = at > by.line;
      if (at > by.sure) break;
    }
    // beside the answer, or for a person to choose from: the surest yes first, then what came nearest to one, then the likeliest that were not read
    const others = [...had.filter((x) => x !== best).sort((a, b) => b.yes - a.yes || b.score - a.score), ...L.read].map((x) => x.line).concat(L.near), line = best && best.line, read = `read ${lines(had.length)}`;
    if (clear) { step('deep', `${read} and found a clear answer`); const why = against(was, line); return why ? toPerson(why, line, others) : end('deep', 'answer', { line, near: beside(line, others, 3) }); }
    const torn = best !== null && standing(best, [best], by) > by.line;     // clear by itself, and not once the others are weighed
    step('deep', torn ? `${read} and found more than one that could be it` : best ? `${read} and found a likely one, not a clear one` : `${read} and none of them answers it`);
    return toPerson(torn ? 'more than one line could be the answer' : best ? 'the likeliest line is not clear enough to state' : 'no line it read answers the question', line, others);
  } catch (e) { return toPerson(`the readers stopped: ${(isObj(e) && e.message) || e}`, null, []); }
}

const cell = (v) => { const t = String(v ?? ''), s = /^[=+\-@\t]/.test(t) ? `'${t}` : t; return /[",\n]/.test(s) ? `"${s.split('"').join('""')}"` : s; };     // a cell that a spreadsheet would run as a formula is kept as words
export const sheet = (rows) => ['Question,Answer,File and page,Answered by', ...arr(rows).map((r) => [r.question, r.answer, r.where, r.who].map(cell).join(','))].join('\r\n') + '\r\n';

export default { RULE, keyOf, said, recall, onRecord, asLine, lineOf, keep, waiting, likeliest, standing, same, earlier, against, climb, sheet };
