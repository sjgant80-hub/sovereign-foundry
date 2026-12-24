// record.mjs — one record of what has been proved, whichever product proved it. A line goes in only when its quoted
// words read back, word for word, from the page they came from. A question is answered with those lines or not at all.
// The seal, the quote check and the one-way rule are the seam's own (vendor/seam, byte for byte from dsi-bridge). This
// file adds the book they are kept in: one book for each client, matter or company, and books never mix.
//
//   prove(line)               → { ok, entry } | { ok: false, why }    line: { product, about, says, quote, source, where }
//   readBack(entry, source)   → { ok } | { ok: false, why }           the book's own check, from the page in hand
//   newBook(owner), ownerKey(owner)
//   add(book, entries)        → { book, added, already, left }        left: turned away because the book is full or the entry is not whole
//   ask(book, question)       → { words, found, waiting }             found: proved lines that hold every word asked for
//   recheck(book, pages)      → { book, same, changed, absent }       pages: [{ where, text }] as they read now
//   forget(book, sha256), tally(book), placeOf(entry)
//   WAITS                     how a line reads when it holds a question left for a person (coordinator/ladder.mjs writes them): it is on the record,
//                             it is counted apart, and reading back on its page does not make it an answer
//   settle(box, names, books, unnamed) → whose record is open, now that these companies' files are in hand      box: { from, name, typedFor }
//   named(name, from, names)  → the box after a person typed a name
//   exportBook(book)          → the book as a file
//   importBook(text)          → { ok, book } | { ok: false, why }     every line arrives as a proposal until it is read back here
// It checks that the words are on the page, not that they are true: a person reads the line.
// Pure and total: no clock, no files, no network. Input it cannot read gives a refusal, never a throw.
import { seal, intact, crossIn, STATUS } from '../vendor/seam/assertion.mjs';
import { witness, cite, whole, canon, sha } from '../vendor/seam/crossing.mjs';

export const BOOK = 'proved-record/1';
export const LIMIT = Object.freeze({ entries: 5000, owner: 120, file: 20000000, word: 2000 });   // word: as long as the longest quote the seam takes
export const WAITS = 'waits for a person';
const waits = (e) => e.claim.p.startsWith(WAITS);
const SMALL = new Set('the and for are was were has have had does did done what which who whom whose when where why how that this these those with from into about your our their its any all can could should would will may might not but'.split(' '));

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const arr = (x) => (Array.isArray(x) ? x : []);
const tidy = (x) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim() : '');
const no = (why) => ({ ok: false, why });
const METHOD = /^cite-or-refuse: quote sha256:([0-9a-f]{64}) in source sha256:([0-9a-f]{64})$/;

/** An entry is one sealed record: six fields, a known status, and a hash that still matches. */
const isEntry = (e) => isObj(e) && Object.keys(e).length === 6 && STATUS.includes(e.status) && intact(e) && seal(e).ok;

export function prove(line) {
  try {
    const x = isObj(line) ? line : {}, product = tidy(x.product), where = tidy(x.where), quote = tidy(x.quote);
    if (product === '' || product.includes('|')) return no('a line needs the product that proved it');
    if (where === '') return no('a line needs the page it was read from');
    if (quote === '') return no('a line needs its quoted words');
    const w = witness({ claim: { s: tidy(x.about), p: tidy(x.says), o: quote }, provenance: `${where} | ${product}`, source: x.source, quote });
    if (!w.ok) return no(w.why);
    const back = readBack(w.record, x.source);
    return back.ok ? { ok: true, entry: { ...w.record, status: 'retained' } } : back;
  } catch { return no('that line could not be read'); }
}

export function readBack(entry, source) {
  if (!intact(entry)) return no('the line does not match its own hash');
  const m = METHOD.exec(entry.check_method);
  if (!m) return no('the line was not sealed against a page');
  const c = cite(source, entry.claim.o, entry.claim.o);
  if (!c.ok) return no(c.why);
  if (c.quote_sha256 !== m[1]) return no('the words are not the words that were sealed');
  return c.source_sha256 === m[2] ? { ok: true } : no('the page has changed since the line was saved');
}

/** Where an entry was read and which product read it, both held by its hash. */
export function placeOf(entry) {
  const p = isObj(entry) ? String(entry.provenance ?? '') : '', at = p.lastIndexOf(' | ');
  return at < 0 ? { where: p, product: '' } : { where: p.slice(0, at), product: p.slice(at + 3) };
}

export const ownerKey = (owner) => tidy(owner).slice(0, LIMIT.owner).trim().toLowerCase();
export const newBook = (owner) => ({ v: BOOK, owner: tidy(owner).slice(0, LIMIT.owner).trim(), entries: [] });
const bookOf = (b) => (isObj(b) && b.v === BOOK ? { v: BOOK, owner: tidy(b.owner), entries: arr(b.entries).filter(isEntry) } : newBook(''));

export function add(book, entries) {
  const b = bookOf(book), at = new Map(b.entries.map((e, i) => [e.sha256, i])), out = [...b.entries];
  let added = 0, already = 0, left = 0;
  for (const e of arr(entries)) {
    if (!isEntry(e)) { left++; continue; }
    const i = at.get(e.sha256);
    if (i !== undefined) { already++; if (e.status === 'retained') out[i] = e; continue; }
    if (out.length === LIMIT.entries) { left++; continue; }
    at.set(e.sha256, out.length); out.push(e); added++;
  }
  return { book: { ...b, entries: out }, added, already, left };
}

/** The words of a question that carry it: whole words, small ones dropped, a number kept however short. */
export const wordsOf = (q) => [...new Set((tidy(q).toLowerCase().match(/[\p{L}\p{N}]+(?:[.\-/'’][\p{L}\p{N}]+)*/gu) ?? []).filter((w) => /\p{N}/u.test(w) || (w.length > 2 && !SMALL.has(w))))];

export function ask(book, question) {
  // a word longer than any quoted line can be is on no line, so it is not looked for
  const words = wordsOf(question), able = words.length > 0 && words.every((w) => w.length <= LIMIT.word), tests = able ? words.map(whole) : [];
  const hits = !able ? [] : bookOf(book).entries.filter((e) => {
    const text = tidy([e.claim.s, e.claim.p, e.claim.o, e.provenance].join(' ')).toLowerCase();
    return tests.every((t) => t.test(text));
  });
  return { words, found: hits.filter((e) => e.status === 'retained'), waiting: hits.filter((e) => e.status !== 'retained') };
}

export function recheck(book, pages) {
  // a page's text is read only when a saved line names that page: a bundle may hold a hundred thousand of them
  const b = bookOf(book), now = new Map(arr(pages).filter(isObj).map((p) => [tidy(p.where), p]));
  let same = 0, changed = 0, absent = 0;
  const entries = b.entries.map((e) => {
    const { where } = placeOf(e);
    if (!now.has(where)) { absent++; return e; }
    const ok = readBack(e, now.get(where).text).ok;
    if (ok) same++; else changed++;
    return { ...e, status: ok && !waits(e) ? 'retained' : 'outstanding' };
  });
  return { book: { ...b, entries }, same, changed, absent };
}

export function forget(book, sha256) {
  const b = bookOf(book);
  return { ...b, entries: b.entries.filter((e) => e.sha256 !== sha256) };
}

export function tally(book) {
  const out = { total: 0, retained: 0, waiting: 0, asked: 0, products: {} };     // waiting: to be checked against the files; asked: questions left for a person
  for (const e of bookOf(book).entries) {
    const { product } = placeOf(e);
    out.total++; out[e.status === 'retained' ? 'retained' : waits(e) ? 'asked' : 'waiting']++;
    out.products[product] = (Object.hasOwn(out.products, product) ? out.products[product] : 0) + 1;
  }
  return out;
}

/** Whose record is open. from: whose files the lines come from; name: the record they go to; typedFor: whose files were in
 *  hand when a person typed that name, or null when nobody did. A name typed for one company's files is dropped as soon as
 *  another's are in hand, so lines are never saved under the last company's name. unnamed: there are files in hand that
 *  say no name. They open nobody's record, not even the only one there is, until a person names them. */
export function settle(box, names, books, unnamed = false) {
  const from = names.includes(box.from) ? box.from : (names[0] ?? '');
  if (box.typedFor === from) return { ...box, from };
  return { from, name: from || (unnamed ? '' : books.length === 1 ? books[0].owner : box.name), typedFor: null };
}
/** A name typed that is one of those in hand brings its own lines with it. */
export function named(name, from, names) {
  const own = names.find((v) => ownerKey(v) === ownerKey(name)) ?? from;
  return { from: own, name, typedFor: own };
}

const hashOf = (b) => sha(canon({ v: b.v, owner: b.owner, entries: b.entries }));
export function exportBook(book) {
  const b = bookOf(book);
  return JSON.stringify({ ...b, sha256: hashOf(b) }, null, 1) + '\n';
}

export function importBook(text) {
  if (typeof text !== 'string' || text.length > LIMIT.file) return no('that is not a record file');
  let f; try { f = JSON.parse(text); } catch { return no('that is not a record file'); }
  if (!isObj(f) || f.v !== BOOK || !Array.isArray(f.entries)) return no('that is not a record file');
  if (ownerKey(f.owner) === '') return no('the file does not say whose record it is');
  if (f.entries.length > LIMIT.entries || !f.entries.every(isEntry)) return no('a line in the file has been changed since it was saved');
  if (f.sha256 !== hashOf(f)) return no('the file has been changed since it was saved');
  return { ok: true, book: { ...newBook(f.owner), entries: f.entries.map((e) => crossIn(e, 'cousins').record) } };
}

export default { BOOK, LIMIT, WAITS, prove, readBack, placeOf, ownerKey, newBook, add, wordsOf, ask, recheck, forget, tally, settle, named, exportBook, importBook };
