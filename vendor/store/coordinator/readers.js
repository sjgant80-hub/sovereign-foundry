// readers.js — built by tools/build-readers.mjs from coordinator/worker.mjs and the kernels it stands on. Do not edit it.
// coordinator/vendor/privilege/src/matter.mjs
const M2_matter = (() => {
// matter.mjs — a lawyer's matter, read: files in, clauses out. Each file is cut into the units a lawyer cites (clause 4.2, paragraph 7, the email of
// 14 March 2026, paragraph 2), each unit keeps its file name and its label, and the whole becomes the items and topics the weave's mind reads
// (one topic per file). Nothing is generated here: a unit's text is the file's own words with white space collapsed, so a quote of it is verbatim.
//   buildMatter(files)  → { files, topics, items, facts }     files: [{ name, text }]
//   describe(item)      → "file, clause 4.2 (Payment)"        how an answer names its source
//   factsOf(items)      → [{ key, value, file, label, id }]   "Client: …" lines and defined terms ("Quillon Joinery Ltd (the “Supplier”)")
// Pure and total: hostile input (non-strings, getters, non-arrays) never throws.

const CHUNK = 1000;     // a longer paragraph is cut at a sentence before this (the weave reads an item to 1,200 characters)
const MIN_UNIT = 6;     // a unit shorter than this is a stray mark, not a unit

const str = (x) => { try { return typeof x === 'string' ? x : x == null ? '' : String(x); } catch { return ''; } };
const arr = (x) => (Array.isArray(x) ? x : []);
const prop = (o, k) => { try { return o == null ? undefined : o[k]; } catch { return undefined; } };

/** kindOf(name) → { precedent, kind, noun }: what a file is, from its name. precedent: the firm's own template or clause bank; noun: what a numbered unit of it is called. */
function kindOf(name) {
  const n = str(name).toLowerCase();
  const precedent = /precedent|template|clause bank/.test(n);
  const kind = /detail|key facts|matter info/.test(n) ? 'details' : /e-?mail|correspondence|chain/.test(n) ? 'email'
    : /statement|affidavit|witness/.test(n) ? 'statement' : /attendance|note|memo/.test(n) ? 'note' : /order|particulars|defence/.test(n) ? 'order' : 'document';
  const noun = /agreement|contract|lease|deed|terms|conditions|clause|articles/.test(n) ? 'clause' : 'paragraph';
  return { precedent, kind, noun };
}

const NUM = /^(\d+(?:\.\d+){0,4})[.)]?\s+(\S.*)$/;
const CNUM = /^([A-Z]\d{1,3})[.)]\s+(\S.*)$/;
const BLOCK = /^(attendance|telephone attendance|telephone call|meeting|file note|note)\b.{0,60}?(\d{1,2} [A-Z][a-z]{2,8} \d{4})\s*:?\s*$/i;
const HEAD = /^(?:#{1,3}\s+(.+)|([A-Z][A-Z0-9 ,:&'’()/-]{3,70}))$/;
const MAIL = /^(?:From|To|Cc|Date|Subject|Sent):\s/;
const DATELINE = /^\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\b/;   // "12 June 2026" is a date, not clause 12
const DATE = /\d{1,2} [A-Z][a-z]{2,8} \d{4}/;

/** follows(prev, next) → whether clause number next can come right after clause number prev: the same level one on (2.2 → 2.3), a new head one on (2.3 → 3), or one level deeper at its first (2.3 → 2.3.1; 2 → 2.1).
 *  A line of a wrapped PDF that merely begins with a number ("14 days", "2026.") is not a clause: it does not follow. */
function follows(prev, next) {
  if (!str(prev) || !str(next)) return false;
  const a = str(prev).split('.').map(Number), b = str(next).split('.').map(Number);
  if (b.length === a.length + 1) return b.slice(0, -1).every((x, i) => x === a[i]) && b[b.length - 1] === 1;
  if (b.length > a.length) return false;
  return b.slice(0, -1).every((x, i) => x === a[i]) && b[b.length - 1] === a[b.length - 1] + 1;
}

/** rawJoin(lines) → the lines as the file broke them: a line that is short (under 50 characters) is a line of its own, a longer one runs on into the next */
function rawJoin(lines) {
  let out = '';
  lines.forEach((l, i) => { out += i === 0 ? l : (lines[i - 1].length < 50 ? '\n' : ' ') + l; });
  return out.trim();
}

/** pieces(text, max) → the text cut at sentence ends into parts of at most max characters (one part when it is short enough) */
function pieces(text, max = CHUNK) {
  const t = str(text).replace(/\s+/g, ' ').trim();
  const out = []; let cur = '';
  for (const s of t.split(/(?<=[.;])\s+/)) {
    if (cur && cur.length + 1 + s.length > max) { out.push(cur); cur = s; } else cur = cur ? `${cur} ${s}` : s;
  }
  out.push(cur);
  return out.flatMap((p) => p.match(new RegExp(`.{1,${max}}`, 'g')) || [p]);
}

/** units(text, kind, noun) → [{ label, text, heading, num, raw, page }] the cited units of one file's text, in order. A paragraph of a dated block (an email, an attendance) is headed by the block: who wrote it, when, about what. */
function units(text, kind, noun = 'paragraph') {
  // a PDF's text carries a form feed at the head of each page: the page of a unit is the page its first line is on
  const rawLines = str(text).replace(/\r\n?/g, '\n').split('\n');
  let pg = 0; const pageAt = rawLines.map((l) => { pg += l.split('\f').length - 1; return pg || null; });
  const lines = rawLines.map((l) => l.trim());
  const out = []; let buf = [], lab = null, num = null, block = null, bhead = null, heading = null, k = 0, mails = 0, hdr = false, page = null, at = null;
  const put = (l) => { if (!buf.length) page = at; buf.push(l); };
  const flush = () => {
    const t = buf.join(' ').replace(/\s+/g, ' ').trim(), raw = rawJoin(buf), pageOf = page; buf = []; page = null;
    const label = lab, no = num; lab = null; num = null;
    if (t.length < MIN_UNIT) return;
    if (!hdr) k += 1;
    out.push({ label: label || `${block ? `${block}, ` : ''}${hdr ? 'headers' : `paragraph ${k}`}`, text: t, heading: hdr ? null : bhead || heading, num: no, raw: raw === t ? null : raw, ...(pageOf ? { page: pageOf } : {}) });
  };
  for (const i of lines.keys()) {
    const line = lines[i]; at = pageAt[i];
    if (!line) { flush(); hdr = false; continue; }
    if (kind === 'details') { flush(); lab = 'matter details'; page = at; buf = [line]; flush(); continue; }
    if (/^From:\s/.test(line) && !hdr) {
      flush(); mails += 1; k = 0; hdr = true;
      const d = lines.slice(i, i + 8).find((l) => /^Date:\s/.test(l));
      block = `email ${d && DATE.test(d) ? `of ${d.match(DATE)[0]}` : mails}`;
      const subj = lines.slice(i, i + 8).find((l) => /^Subject:\s/.test(l));
      bhead = `${block}. ${line.slice(5).trim()}${subj ? `. ${subj.slice(8).trim()}` : ''}`;
    }
    if (hdr && MAIL.test(line)) { put(line); continue; }
    if (hdr) { flush(); hdr = false; }
    const b = line.match(BLOCK);
    if (b) { flush(); block = `${b[1].toLowerCase()} of ${b[2]}`; bhead = block; k = 0; continue; }
    const n = DATELINE.test(line) ? null : line.match(NUM), c = n ? null : line.match(CNUM);
    // a line of a wrapped PDF that begins with a number ("14 days", "2026. The invoice") runs on from the line before unless it is the clause that comes next (or, in a paragraph that is not a clause, a list's first few numbers)
    if (n && buf.length && !/[.;:!?”")]$/.test(buf[buf.length - 1]) && (num !== null ? !follows(num, n[1]) : parseInt(n[1], 10) > 3)) { put(line); continue; }
    if (n || c) {
      flush();
      const next = lines.slice(i + 1).find((l) => l) || '', no = n ? n[1] : c[1], body = n ? n[2] : c[2];
      if (n && body.length <= 60 && !/[.;:,)]$/.test(body) && next.startsWith(`${no}.`)) { heading = body; continue; }
      lab = `${noun} ${no}`; num = no; buf = []; put(body); continue;
    }
    if (buf.length === 0 && !lab) {
      const h = line.match(HEAD);
      if (h) { heading = (h[1] || h[2]).trim(); continue; }
    }
    put(line);
  }
  flush();
  return out;
}

/** buildMatter(files) → { files: [{ name, kind, precedent, units, chars }], topics, items: [{ id, topic, text, file, label, heading, precedent, part }], facts }
 *  topics are the file names (a single file is split in two so the router has two things to tell apart). */
function buildMatter(files) {
  const list = arr(files).filter((f) => typeof prop(f, 'name') === 'string' && typeof prop(f, 'text') === 'string' && prop(f, 'text').trim());
  const meta = [], items = [], topics = [];
  for (const f of list) {
    const name = f.name, { precedent, kind, noun } = kindOf(name), us = units(f.text, kind, noun), topic = topics.length;
    topics.push(name);
    let n = 0;
    for (const u of us) {
      const ps = pieces(u.text);
      ps.forEach((t, part) => { items.push({ id: items.length, topic, text: t, file: name, label: u.label, heading: u.heading || null, num: part === 0 ? u.num : null, raw: ps.length === 1 && precedent ? u.raw : null, precedent, part, ...(u.page ? { page: u.page } : {}) }); n += 1; });
    }
    meta.push({ name, kind, precedent, units: us.length, items: n, chars: f.text.length });
  }
  if (topics.length === 1 && items.length > 1) {
    const half = Math.ceil(items.length / 2);
    topics.push(`${topics[0]} (second half)`); topics[0] = `${topics[0]} (first half)`;
    items.forEach((it, i) => { if (i >= half) it.topic = 1; });
  }
  return { files: meta, topics, items, facts: factsOf(items) };
}

/** describe(item) → how an answer names its source: the file, the page when the file has pages (a PDF), the label, and the heading when there is one */
function describe(item) {
  const file = str(prop(item, 'file')), label = str(prop(item, 'label')), heading = prop(item, 'heading'), page = prop(item, 'page');
  return `${file}${page ? `, page ${page}` : ''}, ${label}${heading ? ` (${str(heading)})` : ''}`;
}

const KV = /^([A-Z][A-Za-z0-9 /&'’()-]{1,40}?):\s+(\S.*)$/;
const DEFINED = /((?:[A-Z][\w&'’.-]*)(?:\s+(?:of|&|[A-Z][\w&'’.-]*)){0,6})\s+\((?:the|each|together the)?\s*[“"]([A-Z][A-Za-z -]{1,30})[”"]\)/g;

/** factsOf(items) → the facts the matter states about itself: "Client: Mrs Ayesha Rahman" lines of a details file, and defined terms of any other file */
function factsOf(items) {
  const out = [];
  for (const it of arr(items)) {
    const text = str(prop(it, 'text'));
    if (prop(it, 'precedent')) continue;
    const at = { file: str(prop(it, 'file')), label: str(prop(it, 'label')), id: prop(it, 'id') };
    if (prop(it, 'label') === 'matter details') { const m = text.match(KV); if (m) out.push({ key: m[1].trim(), value: m[2].trim(), ...at, line: text }); continue; }
    for (const m of text.matchAll(DEFINED)) out.push({ key: m[2].trim(), value: m[1].trim(), ...at, line: m[0] });
  }
  return out;
}

const _default = { CHUNK, MIN_UNIT, kindOf, rawJoin, pieces, units, buildMatter, describe, factsOf };
return { CHUNK, MIN_UNIT, kindOf, follows, rawJoin, pieces, units, buildMatter, describe, factsOf, default: _default };
})();

// coordinator/vendor/privilege/vendor/weave/src/recall.mjs
const M3_recall = (() => {
// recall.mjs — the weave's grounded recall: the user's own notes, searched, and an answer that is a real passage of them or an honest "I don't
// have that". The retrieve → ground → quote-or-refuse turn of kar-grounded-chat's kernel (grounded.mjs: terms, BM25, coverage, rank, the quote
// and refusal checks), ported here as pure functions with no model: the weave has no text generator, so its answer is EXTRACTIVE: the sentence
// of the best note that covers the question, in quotation marks, with the note named. Whatever it quotes is checked by the same quotesGrounded
// that checks a language model's answer in kar-grounded-chat.
//   index = buildIndex(items)          once over the user's notes
//   recall(index, items, topics, q)    → { refused, answer, quote, source, sources, missing, coverage }
// Pure and total: hostile input (non-strings, getters, non-arrays) never throws.
const STOP = new Set(('a an and are as at be but by do does did for from had has have how i if in into is it its me my of on or our so that the their them then there these they this to us was we were what when where which who why will with you your about can could would should tell said say any all not no yes ok read been being more most some than too very just also like get got let lets one two').split(/\s+/));
const uniq = (a) => [...new Set(a)];
const str = (x) => { try { return typeof x === 'string' ? x : x == null ? '' : String(x); } catch { return ''; } };
const arr = (x) => (Array.isArray(x) ? x : []);
const prop = (o, k) => { try { return o == null ? undefined : o[k]; } catch { return undefined; } };
const norm = (s) => str(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const REFUSAL = "I don't have that in my memory.";
const MIN_COVERAGE = 0.75;  // fixed on the development books, before the seal

/** terms(text) → the content words of a text, lower-cased, plural s dropped, stop words and one or two letter fragments dropped */
function terms(text) {
  const out = [];
  for (let w of str(text).toLowerCase().match(/[a-z0-9]+/g) || []) {
    if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
    if (w.length < 3 && !/^\d+$/.test(w)) continue;
    if (STOP.has(w)) continue;
    out.push(w);
  }
  return out;
}

/** buildIndex(docs) → a BM25 index over [{ text }] */
function buildIndex(docs) {
  const list = arr(docs), post = new Map(), len = new Array(list.length);
  let total = 0;
  list.forEach((d, i) => {
    const t = terms(prop(d, 'text')); len[i] = t.length; total += t.length;
    const tf = new Map(); for (const w of t) tf.set(w, (tf.get(w) || 0) + 1);
    for (const [w, c] of tf) { if (!post.has(w)) post.set(w, []); post.get(w).push([i, c]); }
  });
  return { n: list.length, post, len, avg: total / (list.length || 1) };
}

/** search(index, query, n) → [{ i, score }] the n best documents by BM25 */
function search(index, query, n = 20, { k1 = 1.2, b = 0.75 } = {}) {
  if (!index || !(index.post instanceof Map)) return [];
  const sc = new Map();
  for (const w of uniq(terms(query))) {
    const p = index.post.get(w); if (!p) continue;
    const idf = Math.log(1 + (index.n - p.length + 0.5) / (p.length + 0.5));
    for (const [i, c] of p) sc.set(i, (sc.get(i) || 0) + (idf * c) / (c + k1 * (1 - b + (b * index.len[i]) / index.avg)));
  }
  return [...sc.entries()].sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, n).map(([i, score]) => ({ i, score }));
}

/** coverage(question, text) → the share of the question's distinct content terms that the text contains, 0..1 */
function coverage(question, text) {
  const q = uniq(terms(question)); if (!q.length) return 0;
  const have = new Set(terms(text));
  return q.filter((w) => have.has(w)).length / q.length;
}

/** missingTerms(question, chunks) → the question's terms that appear in none of the chunks: what the memory cannot support */
function missingTerms(question, chunks) {
  const have = new Set(); for (const c of arr(chunks)) for (const w of terms(prop(c, 'text'))) have.add(w);
  return uniq(terms(question)).filter((w) => !have.has(w));
}

/** sentences(text) → the sentences of a text, whitespace collapsed (a sentence ends at . ! ? and the space after it) */
function sentences(text) {
  return str(text).replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/).filter((s) => s.length > 0);
}

/** bestQuote(text, question, max) → the stretch of the note that answers the question: the sentence (or two together) holding the most of the
 *  question's terms, whole words, verbatim, at most max characters */
function bestQuote(text, question, max = 320) {
  const q = new Set(terms(question)), ss = sentences(text);
  if (!ss.length) return '';
  const hit = (s) => new Set(terms(s).filter((w) => q.has(w))).size;
  let bi = 0, bh = -1;
  ss.forEach((s, i) => { const h = hit(s); if (h > bh) { bh = h; bi = i; } });
  let out = ss[bi];
  if (out.length < max / 2 && bi + 1 < ss.length && out.length + 1 + ss[bi + 1].length <= max) out = out + ' ' + ss[bi + 1];
  if (out.length > max) {
    const low = out.toLowerCase(); let pos = -1;
    for (const w of q) { const i = low.indexOf(w); if (i !== -1 && (pos === -1 || i < pos)) pos = i; }
    let a = Math.max(0, pos - Math.floor(max / 4));
    if (a > 0) { const sp = out.indexOf(' ', a); if (sp !== -1) a = sp + 1; }
    let z = Math.min(out.length, a + max);
    if (z < out.length) { const sp = out.lastIndexOf(' ', z); if (sp > a) z = sp; }
    out = out.slice(a, z);
  }
  return out.replace(/["“”]/g, "'");
}

/** isRefusal(answer) → whether the answer says it does not have it */
function isRefusal(answer) { return /\bi (do not|don't|dont) have (that|this|it|anything)\b[^.]*\bmemory\b/i.test(str(answer)); }

/** quotesIn(answer) → the segments the answer puts in quotation marks, three words or longer */
function quotesIn(answer) {
  const out = [];
  for (const m of str(answer).matchAll(/["“”]([^"“”\n]{1,400}?)["“”]/g)) if (norm(m[1]).split(' ').length >= 3) out.push(m[1]);
  return out;
}

/** quotesGrounded(answer, chunks, question) → { ok, ungrounded }: every quotation in the answer must be verbatim in a chunk (or be the question's own words, or the refusal) */
function quotesGrounded(answer, chunks, question) {
  const hay = norm(arr(chunks).map((c) => str(prop(c, 'text'))).join(' ')), qn = norm(question), allow = [norm(REFUSAL), norm(REFUSAL.replace("don't", 'do not'))];
  const bad = quotesIn(answer).filter((q) => { const n = norm(q); return !(hay.includes(n) || qn.includes(n) || allow.some((a) => a.includes(n))); });
  return { ok: bad.length === 0, ungrounded: bad };
}

/** citesSource(answer, chunks) → whether the answer names a source: a tag [M1], or a source name of six letters or more */
function citesSource(answer, chunks) {
  const a = str(answer), an = norm(a);
  if (/\[M\d+\]/.test(a)) return true;
  return arr(chunks).some((c) => str(prop(c, 'source')).split(' · ').some((part) => { const s = norm(part); return s.length >= 6 && an.includes(s); }));
}

/** rank(question, cands, { n, minCoverage }) → the candidates [{ text, source, id, pos }] covering at least minCoverage of the question, most covering first (ties: the retriever's order), at most n, no duplicate text */
function rank(question, cands, { n = 3, minCoverage = MIN_COVERAGE } = {}) {
  const seen = new Set(), out = [];
  arr(cands).forEach((c, pos) => {
    const text = prop(c, 'text');
    if (typeof text !== 'string' || !text.trim()) return;
    const key = text.replace(/\s+/g, ' ').trim().slice(0, 200);
    if (seen.has(key)) return; seen.add(key);
    const cov = coverage(question, text);
    if (cov >= minCoverage) out.push({ text, source: prop(c, 'source'), id: prop(c, 'id'), topic: prop(c, 'topic'), coverage: cov, pos });
  });
  out.sort((a, b) => b.coverage - a.coverage || a.pos - b.pos);
  return out.slice(0, Math.max(0, Number(n) || 0));
}

/** recall(index, items, topics, question, opts) → the turn: retrieve (BM25 over the notes), rank by how much of the question each note covers, then either
 *  quote the best note and name it, or refuse. items[i] is the note the index's document i was built from. */
function recall(index, items, topics, question, { n = 3, minCoverage = MIN_COVERAGE, pool = 20 } = {}) {
  const its = arr(items), q = str(question);
  const hits = search(index, q, pool).map(({ i }) => its[i]).filter((it) => it && typeof prop(it, 'text') === 'string');
  const name = (it) => str(arr(topics)[prop(it, 'topic')]) || 'your notes';
  const cands = hits.map((it) => ({ text: it.text, id: it.id, topic: it.topic, source: `${name(it)} · note ${it.id}` }));
  const top = rank(q, cands, { n, minCoverage });
  const missing = missingTerms(q, top);
  if (!top.length) {
    const near = hits[0];
    const nearest = near ? ` The nearest note is ${name(near)} (note ${near.id}), which holds ${Math.round(100 * coverage(q, near.text))}% of the words you used.` : '';
    return { refused: true, answer: REFUSAL + nearest, quote: null, source: null, sources: [], missing: uniq(terms(q)), coverage: near ? coverage(q, near.text) : 0 };
  }
  const b = top[0], quote = bestQuote(b.text, q), also = top.slice(1).map((x) => x.source);
  const answer = `From your notes, ${b.source}: "${quote}"` + (also.length ? ` Also in: ${also.join('; ')}.` : '');
  return { refused: false, answer, quote, source: { id: b.id, topic: b.topic, name: name(b), label: b.source }, sources: top.map((x) => ({ id: x.id, topic: x.topic, coverage: x.coverage })), missing, coverage: b.coverage };
}

/** verdict(res, items, question) → the check on a recall turn: refused, cited, quotesOk, and whether the quote sits verbatim inside the note it names */
function verdict(res, items, question) {
  const its = arr(items), r = res || {}, chunks = arr(r.sources).map((s) => { const it = its.find((x) => x && x.id === s.id); return { text: it ? it.text : '', source: `${str(r.source && r.source.name)} · note ${s.id}` }; });
  const g = quotesGrounded(r.answer, chunks, question), named = r.source ? its.find((x) => x && x.id === r.source.id) : null;
  return { refused: isRefusal(r.answer), cited: citesSource(r.answer, chunks), quotesOk: g.ok, ungrounded: g.ungrounded, inNamedNote: !!(named && r.quote && norm(named.text).includes(norm(r.quote))) };
}

const _default = { terms, buildIndex, search, coverage, missingTerms, sentences, bestQuote, isRefusal, quotesIn, quotesGrounded, citesSource, rank, recall, verdict, REFUSAL, MIN_COVERAGE };
return { REFUSAL, MIN_COVERAGE, terms, buildIndex, search, coverage, missingTerms, sentences, bestQuote, isRefusal, quotesIn, quotesGrounded, citesSource, rank, recall, verdict, default: _default };
})();

// coordinator/vendor/privilege/src/ground.mjs
const M4_ground = (() => {
// ground.mjs — the second view of a matter: how a question's words are matched to a clause's. The first run matched literal words, so "sum" did not find "payment" and
// "approved" did not find "approval". This view compares STEMS (approved, approval, approve → approv), reads a small legal thesaurus (sum ≈ payment, cap ≈ exceed),
// and lets a question's TYPE be met by a value of that type ("how much" is met by £5,000,000 or 5%, "how long" by fourteen days, "when" by a date). A title in the
// question (Mr, Mrs) must be the clause's own title. Nothing is added to an answer: the clause is still quoted word for word, and refused when it holds too little.
//   stem(word)                       → the stem of a word
//   analyse(kept, question)          → [token]     what the question asks, as tokens a clause can meet
//   view(text)                       → { stems, text }   a clause's stems, and what values it holds
//   coverageOf(tokens, text)         → 0..1        the share of the question's tokens the clause meets
//   ground(items, index, kept, q, mapped, o) → the grounded recall turn over the clauses: { refused, quote, source, sources, missing, coverage }
// Pure and total: hostile input never throws.
const { terms, bestQuote, search } = M3_recall;

const MIN_COVERAGE = 0.85;
const str = (x) => { try { return typeof x === 'string' ? x : x == null ? '' : String(x); } catch { return ''; } };
const arr = (x) => (Array.isArray(x) ? x : []);
const prop = (o, k) => { try { return o == null ? undefined : o[k]; } catch { return undefined; } };

const IRREGULAR = { held: 'hold', paid: 'pay', made: 'make', gave: 'give', given: 'give', sent: 'send', kept: 'keep', took: 'take', taken: 'take', began: 'begin', begun: 'begin', wrote: 'write', written: 'write', children: 'child', men: 'man', women: 'woman' };
const SUFFIX = ['ations', 'ation', 'ating', 'ated', 'ates', 'ate', 'ments', 'ment', 'ings', 'ing', 'ions', 'ion', 'ities', 'ity', 'ed', 'es', 'ers', 'er', 'als', 'al', 'ly', 's'];

/** stem(word) → the stem: an irregular form to its base, ies/ied to y, a suffix off (never below three letters, never the s of ss or the ed of eed), a final e off */
function stem(word) {
  let w = str(word).toLowerCase();
  if (Object.hasOwn(IRREGULAR, w)) w = IRREGULAR[w];
  if (w.length > 4 && (w.endsWith('ies') || w.endsWith('ied'))) w = `${w.slice(0, -3)}y`;
  else if (w.length > 4 && w.endsWith('ie')) w = `${w.slice(0, -2)}y`;   // the weave's terms() has already taken the s off "notifies" and "parties"
  else for (const x of SUFFIX) if (w.length - x.length >= 3 && w.endsWith(x) && !(x === 's' && w.endsWith('ss')) && !(x === 'ed' && w.endsWith('eed'))) { w = w.slice(0, -x.length); break; }
  return w.length > 3 && w.endsWith('e') ? w.slice(0, -1) : w;
}

// a small legal thesaurus: words a lawyer uses for one another. Each group is a set of stems that meet one another.
const FAMILIES = [
  ['sum', 'amount', 'payment', 'pay', 'price', 'cost', 'fee', 'charge'], ['cap', 'exceed', 'limit', 'maximum', 'ceiling'], ['hold', 'retain', 'retention', 'keep'],
  ['terminate', 'end', 'expire', 'cancel'], ['start', 'begin', 'commence'], ['late', 'delay', 'overdue'], ['exclude', 'limit', 'except', 'exclusive'], ['notify', 'notice', 'inform'],
  ['sign', 'execute', 'countersign'], ['offer', 'propose'], ['house', 'home', 'property'], ['spouse', 'husband', 'wife'], ['child', 'minor'], ['complete', 'finish', 'completion'],
  ['damage', 'compensation'], ['remedy', 'cure', 'rectify'], ['agree', 'consent'], ['dispute', 'disagreement'],
];
const FAM = new Map();
for (const f of FAMILIES) { const set = new Set(f.map(stem)); for (const s of set) FAM.set(s, new Set([...(FAM.get(s) || []), ...set])); }

const MONTH = '(?:January|February|March|April|May|June|July|August|September|October|November|December)';
const NUMBER = '(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fourteen|twenty|twenty-one|twenty-eight|thirty|sixty|ninety)';
const VALUE = {
  amount: /[£$€]\s?\d|\d\s?%|\bper cent\b/i,
  date: new RegExp(`\\b\\d{1,2}\\s+${MONTH}\\s+\\d{4}\\b|\\b${MONTH}\\s+\\d{4}\\b|\\b(?:19|20)\\d{2}\\b`),
  duration: new RegExp(`\\b${NUMBER}\\s+(?:working\\s+|business\\s+|calendar\\s+)?(?:days?|weeks?|months?|years?|hours?)\\b|\\b(?:annual|annually|monthly|weekly|daily)\\b`, 'i'),
  count: new RegExp(`\\b${NUMBER}\\b`, 'i'),
  ref: /\b[A-Z]{1,6}[A-Z\d-]*\d[A-Z\d-]*\b/,
};
// the words that ask for a value of a type
const ASKS = { sum: ['amount'], amount: ['amount'], price: ['amount'], cost: ['amount'], fee: ['amount'], budget: ['amount'], figure: ['amount'], much: ['amount'], date: ['date'], long: ['duration'], soon: ['duration'], quickly: ['duration'], often: ['duration'], period: ['duration'], many: ['count'], number: ['ref'], reference: ['ref'], ref: ['ref'], when: ['date', 'duration'] };
const TITLES = { Mr: /\bMr\b/, Ms: /\bMs\b/, Dr: /\bDr\b/ };

/** analyse(kept, question, mapped) → the tokens of the question: [{ word, stem, alt, asks, title }]; mapped is [[word asked, word of the matter]]: the token keeps the stem of the word asked
 *  too, so a spelling the matter changed never costs a match. A title (Mr, Ms, Dr) in the question is a token of its own, and "when" is one even though recall drops it */
function analyse(kept, question, mapped = []) {
  const out = [], seen = new Set(), q = str(question), from = new Map(arr(mapped).map((m) => [str(m[1]), str(m[0])]));
  for (const w of arr(kept)) {
    const s = stem(w);
    if (!s || seen.has(s)) continue;
    seen.add(s); out.push({ word: str(w), stem: s, alt: from.has(str(w)) ? stem(from.get(str(w))) : null, asks: ASKS[str(w)] || ASKS[s] || null });
  }
  for (const t of Object.keys(TITLES)) if (new RegExp(`\\b${t}\\b`).test(q) && !seen.has(t.toLowerCase())) { seen.add(t.toLowerCase()); out.push({ word: t, stem: t.toLowerCase(), asks: null, title: t }); }
  if (/\bwhen\b/i.test(q) && !seen.has('when')) { seen.add('when'); out.push({ word: 'when', stem: 'when', asks: ASKS.when }); }
  return out;
}

/** view(text) → what a clause holds: its stems, and its text for the value patterns */
function view(text) {
  const t = str(text);
  return { stems: new Set(terms(t).map(stem)), text: t };
}

/** met(token, v) → whether the clause meets one token: it holds the stem, or a word of its family, or a value of the type the token asks for, or the title */
function met(token, v) {
  if (token.title) return TITLES[token.title].test(v.text);
  if (v.stems.has(token.stem) || (token.alt && v.stems.has(token.alt))) return true;
  const fam = FAM.get(token.stem);
  if (fam && [...fam].some((s) => v.stems.has(s))) return true;
  return !!token.asks && token.asks.some((a) => VALUE[a].test(v.text));
}

/** coverageOf(tokens, text) → the share of the tokens the clause meets */
function coverageOf(tokens, text) {
  const t = arr(tokens);
  if (!t.length) return 0;
  const v = view(text);
  return t.filter((k) => met(k, v)).length / t.length;
}

/** stemText(text) → the text as its stems, for the search index */
const stemText = (text) => terms(text).map(stem).join(' ');
// a clause is read with where it sits: its section heading (when it is a heading, not a title in capitals) and the name of its file
const heading = (it) => (/[a-z]/.test(str(prop(it, 'heading'))) ? str(prop(it, 'heading')) : '');
const indexText = (it) => stemText(`${heading(it)} ${str(prop(it, 'text'))}`);
const contextOf = (it) => `${str(prop(it, 'file')).replace(/\.[a-z0-9]+$/i, '').replace(/^\d+\s*[-.]?\s*/, '')} ${heading(it)}`;

/** ground(items, index, kept, question, opts) → the grounded recall over the clauses (index: BM25 over stemText of each item): the clauses that meet at least
 *  minCoverage of the question's tokens, most meeting first, the best one's sentence quoted; or a refusal */
function ground(items, index, kept, question, mapped, { n = 3, minCoverage = MIN_COVERAGE, pool = 20 } = {}) {
  const its = arr(items), tokens = analyse(kept, question, mapped);
  const query = tokens.filter((k) => !k.title).map((k) => k.stem).join(' ');
  const hits = search(index, query, pool).map(({ i }, pos) => ({ it: its[i], pos })).filter((h) => h.it && typeof prop(h.it, 'text') === 'string');
  const full = (h) => `${contextOf(h.it)} ${h.it.text}`;
  const scored = hits.map((h) => ({ ...h, cov: coverageOf(tokens, full(h)), own: coverageOf(tokens, h.it.text) })).filter((h) => h.cov >= minCoverage);
  scored.sort((a, b) => b.cov - a.cov || b.own - a.own || a.pos - b.pos);
  const top = scored.slice(0, Math.max(0, Number(n) || 0));
  const pool5 = hits.slice(0, 5).map((h) => h.it.id);
  if (!top.length) {
    const near = hits[0] ? view(full(hits[0])) : null;
    return { refused: true, quote: null, source: null, sources: [], missing: tokens.filter((k) => !near || !met(k, near)).map((k) => k.word), coverage: near ? coverageOf(tokens, full(hits[0])) : 0, pool: pool5 };
  }
  const b = top[0], v = view(full(b)), want = terms(b.it.text).filter((w) => tokens.some((k) => k.stem === stem(w) || (FAM.get(k.stem) || new Set()).has(stem(w)))).join(' ');
  const quote = bestQuote(b.it.text, want || str(question));
  return { refused: false, quote, source: { id: b.it.id, topic: b.it.topic, label: str(prop(b.it, 'label')) }, sources: top.map((x) => ({ id: x.it.id, topic: x.it.topic, coverage: x.cov })), missing: tokens.filter((k) => !met(k, v)).map((k) => k.word), coverage: b.cov, pool: pool5 };
}

const _default = { MIN_COVERAGE, IRREGULAR, FAMILIES, VALUE, ASKS, stem, analyse, view, met, coverageOf, stemText, indexText, contextOf, ground };
return { MIN_COVERAGE, IRREGULAR, stem, FAMILIES, VALUE, ASKS, analyse, view, met, coverageOf, stemText, indexText, contextOf, ground, default: _default };
})();

// coordinator/vendor/privilege/src/asked.mjs
const M5_asked = (() => {
// privilege/src/ask.mjs, lines 19 to 54, as they stand there (see SOURCE.json)
const { terms } = M3_recall;
const MIN_COVERAGE = 0.85;   // fixed on the development matter (data/dev), before the seal: a clause answers when it holds this share of the question's words
const PREFIX = 5;            // a question word is mapped to a word of the matter only when they share at least this many letters from the start
const META = new Set(('clause clauses provision provisions agreement agreements contract contracts document documents file files section sections paragraph paragraphs ' +
  'stipulate stipulates stipulated specify specifies specified provide provides provided regarding concerning relating relation respect according mention mentioned ' +
  'applicable relevant exactly precisely please confirm explain describe describes state states ' +
  'must shall should required obliged may need needs needed give either neither each both last under doe thi goe').split(/\s+/));   // doe, thi, goe: "does", "this", "goes" after the weave's recall has dropped their plural s (it checks its stop list after that, so they would count as words)

const IRREGULAR = { held: 'hold', paid: 'pay', made: 'make', gave: 'give', given: 'give', sent: 'send', kept: 'keep', took: 'take', taken: 'take', began: 'begin', begun: 'begin', wrote: 'write', written: 'write' };
const str = (x) => { try { return typeof x === 'string' ? x : x == null ? '' : String(x); } catch { return ''; } };
const arr = (x) => (Array.isArray(x) ? x : []);
const prop = (o, k) => { try { return o == null ? undefined : o[k]; } catch { return undefined; } };
const norm = (s) => str(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** vocabOf(items) → the set of words the matter uses (the words recall searches by) */
function vocabOf(items) {
  const v = new Set();
  for (const it of arr(items)) for (const w of terms(prop(it, 'text'))) v.add(w);
  return v;
}

const lcp = (a, b) => { for (let i = 0; ; i++) if (a[i] === undefined || a[i] !== b[i]) return i; };

/** normalise(question, vocab) → the question as the search reads it. A filler word goes; a word the matter has stays; an irregular form ("held") goes to its base when the matter has it; any other word is mapped to the matter's
 *  word it shares the longest start with (at least PREFIX letters, and all but at most three of its own); a word that maps to nothing stays, and is then missing. */
function normalise(question, vocab) {
  const v = vocab instanceof Set ? vocab : new Set(), kept = [], dropped = [], mapped = [];
  for (const w of terms(question)) {
    if (META.has(w)) { dropped.push(w); continue; }
    if (v.has(w)) { kept.push(w); continue; }
    if (Object.hasOwn(IRREGULAR, w) && v.has(IRREGULAR[w])) { mapped.push([w, IRREGULAR[w]]); kept.push(IRREGULAR[w]); continue; }
    const [bl, best] = [...v].map((x) => [lcp(w, x), x]).sort((a, b) => b[0] - a[0] || a[1].localeCompare(b[1]))[0] || [0, null];
    if (bl >= PREFIX && bl >= w.length - 3) { mapped.push([w, best]); kept.push(best); } else kept.push(w);
  }
  return { text: kept.length ? kept.join(' ') : str(question), kept, dropped, mapped };
}
return { MIN_COVERAGE, PREFIX, META, IRREGULAR, vocabOf, normalise };
})();

// coordinator/vendor/privilege/src/wordpiece.mjs
const M7_wordpiece = (() => {
// wordpiece.mjs — the tokenizer of the meaning model (a public BERT-uncased WordPiece vocabulary of 30,522 pieces), in the page and in node alike, so a text becomes the same
// numbers on both. Lower-cases, takes accents off, splits at white space and at every punctuation mark, then cuts each word into the longest pieces the vocabulary holds.
//   makeTokenizer(pieces) → { encode(text, max) → [id], ids }       pieces: the vocabulary, one string per id (vocab.txt split into lines)
// Pure and total: hostile input never throws.
const str = (x) => { try { return typeof x === 'string' ? x : x == null ? '' : String(x); } catch { return ''; } };
const UNK = '[UNK]', MAX_WORD = 100;
const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/u;
const PUNCT = /[!-/:-@[-`{-~\p{P}]/u;

/** basic(text) → the words of a text: cleaned, accents and case off, split at white space and punctuation (a Chinese character is a word of its own) */
function basic(text) {
  const t = str(text).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[\u0000\ufffd\p{Cc}\p{Cf}]/gu, (c) => (/[\t\n\r]/.test(c) ? ' ' : ''));
  const out = []; let cur = '';
  const flush = () => { if (cur) out.push(cur); cur = ''; };
  for (const ch of t) {
    if (/\s/u.test(ch)) flush();
    else if (CJK.test(ch) || PUNCT.test(ch)) { flush(); out.push(ch); }
    else cur += ch;
  }
  flush();
  return out;
}

/** makeTokenizer(pieces) → { ids: Map, encode(text, max) } */
function makeTokenizer(pieces) {
  const ids = new Map(); (Array.isArray(pieces) ? pieces : []).forEach((p, i) => { if (!ids.has(p)) ids.set(p, i); });
  const unk = ids.get(UNK);
  const word = (w) => {
    if ([...w].length > MAX_WORD) return [unk];
    const out = []; const cs = [...w]; let start = 0;
    while (start < cs.length) {
      let end = cs.length, hit = null;
      while (start < end) { const piece = (start > 0 ? '##' : '') + cs.slice(start, end).join(''); if (ids.has(piece)) { hit = ids.get(piece); break; } end--; }
      if (hit === null) return [unk];
      out.push(hit); start = end;
    }
    return out;
  };
  return { ids, encode(text, max = Infinity) { const out = []; for (const w of basic(text)) { for (const i of word(w)) out.push(i); } return out.slice(0, max); } };
}

const _default = { UNK, MAX_WORD, basic, makeTokenizer };
return { UNK, basic, makeTokenizer, default: _default };
})();

// coordinator/vendor/privilege/src/meaning.mjs
const M6_meaning = (() => {
// meaning.mjs — ranking a matter's clauses by what they MEAN, with a small public late-interaction model (answerai-colbert-small-v1, Apache-2.0, 33 million parameters, 34 MB as int8)
// that runs in the lawyer's own tab. The model turns a text into one 96-number vector per word-piece; a question is matched to a passage by MaxSim: each of the question's pieces
// takes the best match among the passage's pieces, and the scores are averaged. This file is the arithmetic and the rules around it; the model itself is run by the page's worker
// (or by tools/colbert.mjs in node) and hands vectors in. Nothing here writes a word: whatever is chosen is a sentence of a file, quoted as it stands.
//   queryIds / docIds / keepMask   what the model is fed, and which of its outputs count
//   rows(data, n)                  the model's output as unit-length rows
//   docsOf(items)                  the passages to read: each clause's sentences, with the clause's section heading in front
//   maxsim(q, d)                   one question against one passage
//   rank(q, docs)                  every clause scored by its best sentence, best first
//   queryPlan / encodeQuery / encodeDocs   the question and the passages put through the model (the model is handed in as run)
//   softCoverage(...)              the share of the question's words a clause meets, by its words or by its meaning
// Pure and total: hostile input never throws.
const { sentences } = M3_recall;
const { basic } = M7_wordpiece;
const { stem, met } = M4_ground;

const DIM = 96, Q_PREFIX = 1, D_PREFIX = 2, CLS = 101, SEP = 102, Q_LEN = 32, D_LEN = 300;
const SKIP = new Set([...'!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~']);
const MIN_SENTENCE = 12;   // a sentence shorter than this is joined to the one before it
const str = (x) => { try { return typeof x === 'string' ? x : x == null ? '' : String(x); } catch { return ''; } };
const arr = (x) => (Array.isArray(x) ? x : []);
const prop = (o, k) => { try { return o == null ? undefined : o[k]; } catch { return undefined; } };

/** queryIds(tok, text) → what the model reads for a question: [CLS] [Q] pieces [SEP], at most Q_LEN long */
const queryIds = (tok, text) => [CLS, Q_PREFIX, ...tok.encode(str(text), Q_LEN - 3), SEP];
/** docIds(tok, text) → what the model reads for a passage: [CLS] [D] pieces [SEP], at most D_LEN long */
const docIds = (tok, text) => [CLS, D_PREFIX, ...tok.encode(str(text), D_LEN - 3), SEP];
/** keepMask(pieces, ids) → which positions count: the pieces of the text itself, not [CLS], the marker, [SEP] or a punctuation mark */
const keepMask = (pieces, ids) => arr(ids).map((id, i) => i >= 2 && i < ids.length - 1 && !SKIP.has(arr(pieces)[id]));

const dot = (a, b) => a.reduce((s, x, k) => s + x * b[k], 0);

/** rows(data, n, mask) → the model's n output rows of DIM numbers as unit-length rows, those the mask keeps */
function rows(data, n, mask) {
  return Array.from({ length: n }, (_, i) => i).filter((i) => !mask || mask[i]).map((i) => {
    const v = Float32Array.from({ length: DIM }, (_, k) => Number(data[i * DIM + k]) || 0), norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
    return v.map((x) => x / norm);
  });
}

/** maxsim(q, d) → the mean over the question's rows of the best dot product with any row of the passage (0 when either is empty) */
function maxsim(q, d) {
  const Q = arr(q), D = arr(d);
  if (!Q.length || !D.length) return 0;
  return Q.reduce((total, a) => total + Math.max(...D.map((b) => dot(a, b))), 0) / Q.length;
}

/** docsOf(items) → [{ id, k, text, sentence }]: for each clause its sentences (a short one joined to the one before it), each read with the clause's section heading in front
 *  when that heading is a heading and not a title in capitals; sentence is the sentence as the file has it */
function docsOf(items) {
  const out = [];
  for (const it of arr(items)) {
    const text = str(prop(it, 'text')), heading = /[a-z]/.test(str(prop(it, 'heading'))) ? `${str(prop(it, 'heading'))}. ` : '';
    const parts = [];
    for (const s of sentences(text)) { if (parts.length && s.length < MIN_SENTENCE) parts[parts.length - 1] += ` ${s}`; else parts.push(s); }
    (parts.length ? parts : [text]).forEach((s, k) => { if (s.trim()) out.push({ id: prop(it, 'id'), k, text: `${heading}${s}`, sentence: s }); });
  }
  return out;
}

/** rank(q, docs) → [{ id, k, score }]: each clause once, by its best sentence's MaxSim against the question, best first (ties: the earlier clause) */
function rank(q, docs) {
  const best = new Map();
  arr(docs).forEach((d, i) => {
    const score = maxsim(q, prop(d, 'vecs')), cur = best.get(d.id);
    if (!cur || score > cur.score) best.set(d.id, { id: d.id, k: d.k, score, at: i });
  });
  return [...best.values()].sort((a, b) => b.score - a.score || a.at - b.at).map(({ id, k, score }) => ({ id, k, score }));
}

/** pack(vecs) → { n, q } the rows as int8 (a unit-length number is held in 1/127ths), for the matter file; unpack(p) reverses it to within 1/254 */
function pack(vecs) {
  const v = arr(vecs);
  return { n: v.length, q: Int8Array.from(v.flatMap((r) => Array.from({ length: DIM }, (_, k) => Math.max(-127, Math.min(127, Math.round(r[k] * 127)))))) };
}
function unpack(p) {
  const n = Number(prop(p, 'n')) || 0, q = prop(p, 'q') || [];
  return Array.from({ length: n }, (_, i) => { const r = Float32Array.from({ length: DIM }, (_, k) => (q[i * DIM + k] || 0) / 127), norm = Math.sqrt(r.reduce((s, x) => s + x * x, 0)) || 1; return r.map((x) => x / norm); });
}

const THETA = 2;   // the bar a word the clause does not spell must clear to be met by meaning alone: no similarity is above 1, so at 2 meaning ranks and points and does not answer. Measured: at 0.84, 0.88 and below it answered a few more questions and quoted a wrong clause for some the files do not answer (an insurer for a termination clause, a school for a children clause); the bar is set where that stops

/** queryPlan(tok, text) → { ids, spans }: what the model reads for a question, and for each word of it the rows (positions in the output) its pieces occupy */
function queryPlan(tok, text) {
  const ids = [CLS, Q_PREFIX], spans = [];
  for (const w of basic(str(text))) {
    const p = tok.encode(w);
    if (ids.length + p.length > Q_LEN - 1) break;
    spans.push({ word: w, stem: stem(w), from: ids.length, to: ids.length + p.length });
    ids.push(...p);
  }
  ids.push(SEP);
  return { ids, spans };
}

/** encodeQuery(tok, pieces, run, text) → { rows, kept, spans }: run(ids) hands back the model's output for the ids (n × DIM numbers); rows are all of them, kept those of the question's own pieces */
async function encodeQuery(tok, pieces, run, text) {
  const { ids, spans } = queryPlan(tok, text), out = await run(ids);
  return { rows: rows(out, ids.length), kept: rows(out, ids.length, keepMask(pieces, ids)), spans };
}

/** encodeDocs(tok, pieces, run, docs) → the docs with their vecs: each passage's own pieces as unit rows */
async function encodeDocs(tok, pieces, run, docs) {
  const out = [];
  for (const d of arr(docs)) { const ids = docIds(tok, d.text); out.push({ ...d, vecs: rows(await run(ids), ids.length, keepMask(pieces, ids)) }); }
  return out;
}

/** softCoverage(tokens, q, clauseRows, lexView, theta) → { coverage, unmet }: the share of the question's words the clause meets, by its own words (stem, thesaurus, value type, title) or,
 *  for a plain word, by meaning: some piece of the clause is at least theta close to a piece of the word */
function softCoverage(tokens, q, clauseRows, lexView, theta = THETA) {
  const T = arr(tokens), spans = arr(prop(q, 'spans')), qr = arr(prop(q, 'rows')), C = arr(clauseRows);
  const unmet = T.filter((t) => !met(t, lexView) && !(!t.title && !t.asks && spans.some((sp) => (sp.stem === t.stem || (t.alt && sp.stem === t.alt)) && qr.slice(sp.from, sp.to).some((row) => C.some((c) => dot(row, c) >= theta))))).map((t) => t.word);
  return { coverage: T.length ? (T.length - unmet.length) / T.length : 0, unmet };
}

const _default = { DIM, THETA, queryIds, docIds, keepMask, rows, maxsim, docsOf, rank, pack, unpack, queryPlan, encodeQuery, encodeDocs, softCoverage };
return { DIM, SKIP, MIN_SENTENCE, queryIds, docIds, keepMask, rows, maxsim, docsOf, rank, pack, unpack, THETA, queryPlan, encodeQuery, encodeDocs, softCoverage, default: _default };
})();

// coordinator/vendor/privilege/src/party.mjs
const M9_party = (() => {
// party.mjs — whose is it? A lawyer asks "what are Mr Okafor's savings" and a clause about Mrs Okafor's savings holds every word. This file finds who a question is asking about (a title and a surname, or
// a role: the Customer, the Supplier, the Claimant, the husband) and who a sentence of the matter is about, so a sentence about someone else is not quoted as the answer.
//   partiesIn(text, { lower })   → [{ key, at }]   the parties a text names, in order: "mr okafor", "customer"
//   askedParty(question)         → key | null      the party the question asks about: a possessive ("the Customer's liability"), or a party that is not the object of a preposition
//   subjectParties(sentence)     → [key]           the parties a sentence is about: those it names other than as the object of a preposition
//   aliasesOf(facts)             → { client, opponent }   what "the client" and "the opponent" are called in this matter's own details
//   sameParty(asked, subject, aliases) → whether a sentence about subject answers a question about asked (true when either is unknown)
// Pure and total: hostile input never throws.
const str = (x) => (typeof x === 'string' ? x : '');
const arr = (x) => (Array.isArray(x) ? x : []);
const NAME = "[A-Z][\\p{L}'’-]+";
const ROLES = ['customer', 'supplier', 'landlord', 'tenant', 'claimant', 'defendant', 'client', 'opponent', 'husband', 'wife'];
const PREPOSITIONS = new Set('to for from by with against under of on at in about between into over through towards'.split(' '));
const titled = () => new RegExp(`\\b(Mr|Mrs|Ms|Miss|Dr)\\.?\\s+((?:${NAME}\\s+)*${NAME})`, 'gu');
const roled = (lower) => new RegExp(`\\b(${ROLES.map((r) => (lower ? r : r[0].toUpperCase() + r.slice(1))).join('|')})\\b${lower ? '' : ''}`, lower ? 'giu' : 'gu');
const husbandWife = /\b(husband|wife)\b/gu;
const surname = (s) => { const w = str(s).trim().split(/\s+/); return str(w[w.length - 1]).replace(/['’]s$/u, '').toLowerCase(); };

/** partiesIn(text, { lower }) → the parties named, in order of appearance. lower: roles are matched in any case (a question); otherwise only as defined terms (The Customer) or husband / wife */
function partiesIn(text, { lower = false } = {}) {
  const t = str(text), out = [];
  for (const m of t.matchAll(titled())) out.push({ key: `${m[1].toLowerCase()} ${surname(m[2])}`, at: m.index, end: m.index + m[0].length });
  for (const m of t.matchAll(roled(lower))) out.push({ key: m[1].toLowerCase(), at: m.index, end: m.index + m[0].length });
  if (!lower) for (const m of t.matchAll(husbandWife)) out.push({ key: m[1], at: m.index, end: m.index + m[0].length });
  return out.sort((a, b) => a.at - b.at).filter((p, i, a) => i === 0 || p.at !== a[i - 1].at);
}

// a party is the object of a preposition ("with Mr Okafor", "to the Supplier") unless it is possessive ("the Supplier’s")
const isObject = (text, p) => {
  if (/^['’]s\b/u.test(text.slice(p.end).replace(/^\s*/, ''))) return false;
  const before = text.slice(0, p.at).toLowerCase().replace(/\b(the|a|an|his|her|their)\s*$/u, '').trim().split(/\s+/).slice(-1)[0];
  return PREPOSITIONS.has(before);
};

/** askedParty(question) → the party asked about, or null: the first one that is possessive ("Mr Okafor's savings") or is not the object of a preposition ("released to the Supplier") */
function askedParty(question) {
  const q = str(question), found = partiesIn(q, { lower: true }).find((p) => !isObject(q, p));
  return found ? found.key : null;
}

/** subjectParties(sentence) → the parties a sentence is about: those it names other than as the object of a preposition ("with Mr Okafor"), in order, each once */
function subjectParties(sentence) {
  const t = str(sentence);
  return [...new Set(partiesIn(t, { lower: false }).filter((p) => !isObject(t, p)).map((p) => p.key))];
}

/** aliasesOf(facts) → { client, opponent }: the party keys of the matter's own "Client:" and "Opponent:" lines (a title and a surname), where there are such */
function aliasesOf(facts) {
  const out = {};
  for (const f of arr(facts)) { const k = str(f && f.key).toLowerCase(), p = k === 'client' || k === 'opponent' ? partiesIn(str(f.value))[0] : null; if (p) out[k] = p.key; }
  return out;
}

const male = (k) => /^mr /.test(k), female = (k) => /^(mrs|ms|miss) /.test(k);
/** sameParty(asked, subject, aliases) → whether a sentence about subject answers a question about asked (one party against one) */
function sameParty(asked, subject, aliases = {}) {
  if (!asked || !subject) return true;
  const a = (aliases && aliases[asked]) || asked, s = (aliases && aliases[subject]) || subject;
  if (a === s) return true;
  if (a === 'husband') return male(s);
  if (a === 'wife') return female(s);
  if (s === 'husband') return male(a);
  if (s === 'wife') return female(a);
  return false;
}

const _default = { ROLES, PREPOSITIONS, partiesIn, askedParty, subjectParties, aliasesOf, sameParty };
return { ROLES, PREPOSITIONS, partiesIn, askedParty, subjectParties, aliasesOf, sameParty, default: _default };
})();

// coordinator/vendor/privilege/src/answer.mjs
const M8_answer = (() => {
// answer.mjs — what to quote. The words found some clauses (ground.mjs), meaning may have found others (meaning.mjs), and each is held to the same rule: it must meet the question —
// every word of it, by the clause's own words or by meaning — and the sentence quoted must be about the party the question asks about. The clause that meets the question best is taken; a
// clause whose only matching sentences are about someone else is not taken; when none is left the files "do not say". The quote is a sentence of a file, as the file has it.
//   pickSentence(item, ctx)  → { quote, k } | null    the sentence of a clause that answers, about the right party
//   answerFrom(args)         → the recall result: { refused, quote, source, sources, missing, coverage, how, wrongParty, pool }
// Likeness finds the clause and cannot always tell whether it answers. When the reader is open (verify.mjs) it decides instead, and the same party rule holds:
//   toRead(args)             → the clauses the reader is put to: the READ nearest by meaning, and those the words found
//   quoteAt(item, from, to)  → the sentences the reader pointed at, as the file has them, or null when they are about someone else
//   answerRead(args)         → the recall result decided by the reader's verdicts, with what it made of every clause; an abstain names the clause it could not settle
// Pure and total: hostile input never throws.
const { analyse, view, met, coverageOf, contextOf } = M4_ground;
const { maxsim, softCoverage, docsOf, rank, THETA } = M6_meaning;
const { askedParty, subjectParties, sameParty } = M9_party;

const MIN_COVERAGE = 0.85, SHORT = 160, READ = 5;   // READ: fixed on the development questions, before the seal
const str = (x) => (typeof x === 'string' ? x : '');
const arr = (x) => (Array.isArray(x) ? x : []);
const prop = (o, k) => { try { return o == null ? undefined : o[k]; } catch { return undefined; } };

/** pickSentence(item, { tokens, asked, aliases, vecs, q }) → { quote, k }: of the clause's sentences those about the party asked about, the one that matches best (by meaning when the model has read it, else by the question's
 *  words it holds); a very short one takes the next sentence with it when that is about the same party too. null when no sentence is about that party. */
function pickSentence(item, { tokens = [], asked = null, aliases = {}, vecs = null, q = null } = {}) {
  const parts = docsOf([item]).map((d) => { const subs = subjectParties(d.sentence), hit = !!asked && subs.some((k) => sameParty(asked, k, aliases)); return { ...d, ok: !asked || !subs.length || hit, named: hit ? 1 : 0, lex: arr(tokens).filter((t) => met(t, view(d.sentence))).length, dense: q && vecs && vecs.get(d.k) ? maxsim(q.kept, vecs.get(d.k)) : 0 }; });
  const ok = parts.filter((p) => p.ok);
  if (!ok.length) return null;
  const best = ok.reduce((a, b) => (b.named > a.named || (b.named === a.named && (b.dense > a.dense || (b.dense === a.dense && b.lex > a.lex))) ? b : a));
  const next = parts[best.k + 1];
  return { quote: best.sentence.length < SHORT && next && next.ok ? `${best.sentence} ${next.sentence}` : best.sentence, k: best.k };
}

// what either rule starts from: the clauses in scope, those the words found, those nearest by meaning, and the three nearest shown when nothing is quoted: meaning's and the words' taken turn about, so a
// question put in other words still points the lawyer at the clause
function found({ items, g, q, meaning, n }) {
  const its = arr(items).filter(Boolean), byId = new Map(its.map((x) => [x.id, x]));
  const dense = q && meaning ? rank(q.kept, its.flatMap((x) => [...(meaning.get(x.id) || new Map())].map(([k, vecs]) => ({ id: x.id, k, vecs })))).slice(0, n).map((r) => r.id) : [];
  const pool = arr(prop(g, 'pool')).filter((id) => byId.has(id)), ids = [...new Set([...arr(prop(g, 'sources')).map((s) => s.id), ...pool, ...dense])].filter((id) => byId.has(id));
  const mix = dense.flatMap((id, i) => [id, pool[i]]).concat(pool).filter((id) => id !== undefined);
  const near = (first, tokens, aliases) => [...new Set([...first, ...mix])].slice(0, 3).map((id) => { const ps = pickSentence(byId.get(id), { tokens, asked: null, aliases, vecs: meaning && meaning.get(id), q }); return { id, quote: ps ? ps.quote : str(byId.get(id).text).slice(0, 200) }; });
  return { byId, dense, ids, near };
}

/** answerFrom({ items, g, kept, mapped, question, q, meaning, aliases, minCoverage, theta }) → the recall result.
 *  items: the clauses in scope; g: ground()'s result (its sources and its pool of search hits); q: the question as the model read it (or null); meaning: Map id → Map k → rows (or null) */
function answerFrom({ items, g, kept, mapped, question, q = null, meaning = null, aliases = {}, minCoverage = MIN_COVERAGE, theta = THETA } = {}) {
  const f = found({ items, g, q, meaning, n: 3 }), { byId, dense, ids } = f, tokens = analyse(kept, question, mapped), asked = askedParty(question);
  const flat = (id) => (meaning && meaning.get(id) ? [...meaning.get(id).values()].flat() : []);
  const near = f.near([], tokens, aliases);
  const cands = ids.map((id, pos) => {
    const it = byId.get(id), full = `${contextOf(it)} ${str(it.text)}`, lv = view(full), rows = flat(id);
    const sc = softCoverage(tokens, q, rows, lv, theta);
    return { it, pos, cov: sc.coverage, unmet: sc.unmet, lex: coverageOf(tokens, full), dense: q && rows.length ? maxsim(q.kept, rows) : 0 };
  });
  const isHead = (c) => /, headers$/.test(str(c.it.label)) ? 1 : 0, order = (a, b) => b.cov - a.cov || isHead(a) - isHead(b) || b.dense - a.dense || a.pos - b.pos, qual = cands.filter((c) => c.cov >= minCoverage).sort(order);
  const closest = cands.slice().sort(order)[0], best = closest ? { id: closest.it.id, quote: prop(pickSentence(closest.it, { tokens, aliases, vecs: meaning && meaning.get(closest.it.id), q }), 'quote') } : null;
  let wrong = false;
  for (const c of qual) {
    const ps = pickSentence(c.it, { tokens, asked, aliases, vecs: meaning && meaning.get(c.it.id), q });
    if (!ps) { wrong = true; continue; }
    return { refused: false, quote: ps.quote, source: { id: c.it.id, topic: c.it.topic, label: str(c.it.label) }, sources: qual.slice(0, 3).map((x) => ({ id: x.it.id, topic: x.it.topic, coverage: x.cov })), missing: c.unmet, coverage: c.cov, how: c.lex >= minCoverage ? 'words' : 'meaning', wrongParty: false, pool: arr(prop(g, 'pool')), near, best };
  }
  return { refused: true, quote: null, source: null, sources: [], missing: closest ? closest.unmet : tokens.map((t) => t.word), coverage: closest ? closest.cov : 0, how: null, wrongParty: wrong, pool: arr(prop(g, 'pool')), near, best };
}

/** toRead({ items, g, q, meaning }) → the clauses the reader is put to, in this order: the READ nearest by meaning, then those the words found */
function toRead({ items, g, q = null, meaning = null } = {}) {
  const f = found({ items, g, q, meaning, n: READ });
  return [...new Set([...f.dense, ...f.ids])].map((id) => f.byId.get(id));
}

/** quoteAt(item, from, to, { asked, aliases }) → the sentences from..to of a clause (two at most) as the file has them, or null when the first is about another party than the one asked about; a short one takes the
 *  next sentence with it when that is about the same party too */
function quoteAt(item, from, to, { asked = null, aliases = {} } = {}) {
  const parts = docsOf([item]).map((d) => ({ ...d, subs: subjectParties(d.sentence) })), at = (k) => parts.find((p) => p.k === k), ok = (p) => !!p && (!asked || !p.subs.length || p.subs.some((k) => sameParty(asked, k, aliases)));
  const first = at(from), next = at(from + 1);
  if (!ok(first)) return null;
  return ok(next) && (to > from || first.sentence.length < SHORT) ? `${first.sentence} ${next.sentence}` : first.sentence;
}

/** answerRead({ items, g, kept, mapped, question, q, meaning, aliases, reads }) → the recall result, decided by the reader: reads is Map id → { id, verdict, score, doubt, from, to } (verify.mjs readAll). The clause it
 *  is surest answers is quoted, unless its sentence is about someone else; when none does and the reader could not settle one, the result abstains and names it. read is what it made of every clause; best is what it
 *  would have said if made to answer */
function answerRead({ items, g, kept, mapped, question, q = null, meaning = null, aliases = {}, reads = null } = {}) {
  const f = found({ items, g, q, meaning, n: READ }), { byId } = f, asked = askedParty(question), list = [...(reads instanceof Map ? reads.values() : [])].filter((r) => r && byId.has(r.id)), ranked = list.slice().sort((a, b) => b.score - a.score);
  const at = (r, who) => quoteAt(byId.get(r.id), r.from, r.to, { asked: who, aliases }), of = (v) => ranked.filter((r) => r.verdict === v), top = ranked.slice(0, 1), yes = of('ANSWER'), torn = of('ABSTAIN'), i = yes.findIndex((r) => at(r, asked)), hit = yes[i];
  const base = { missing: [], coverage: 0, pool: arr(prop(g, 'pool')), near: f.near(top.map((r) => r.id), analyse(kept, question, mapped), aliases), best: top.map((r) => ({ id: r.id, quote: at(r, null) }))[0] || null, read: list.map((r) => ({ id: r.id, verdict: r.verdict, doubt: r.doubt })) };
  if (hit) return { ...base, refused: false, abstain: false, quote: at(hit, asked), source: { id: hit.id, topic: byId.get(hit.id).topic, label: str(byId.get(hit.id).label) }, sources: yes.slice(i, i + 3).map((r) => ({ id: r.id, topic: byId.get(r.id).topic })), how: 'reader', wrongParty: false, doubt: hit.doubt, unsure: [] };
  return { ...base, refused: true, abstain: torn.length > 0, quote: null, source: null, sources: [], how: null, wrongParty: yes.length > 0, doubt: null, unsure: torn.slice(0, 3).map((r) => ({ id: r.id, quote: at(r, null) })) };
}

const _default = { MIN_COVERAGE, SHORT, READ, pickSentence, answerFrom, toRead, quoteAt, answerRead };
return { MIN_COVERAGE, pickSentence, answerFrom, toRead, quoteAt, answerRead, default: _default };
})();

// coordinator/kind.mjs
const M10_kind = (() => {
// kind.mjs — what kind of answer a question asks for, and whether a line could be that answer at all. "How long is the notice?" is not answered by a line with no length of time in it, however like the question it
// reads; the top of an email says who wrote and when, and nothing else; a form with its blanks still to fill in ("[Retention percentage]") says nothing of the deal that was made; and a line that only asks ("Q4 How soon can
// you start?") answers nothing. Such a line is never read for an answer and never stated.
//   asksFor(question)      → { want: [kinds], says: 'a length of time' }, or null: a question that may be answered in any words (who, where, why, yes or no, or one this cannot tell) asks for no kind
//   holds(asks, text)      → whether the text holds one of the kinds asked for; true when none is
//   could(question)        → that test for the lines of a page: (text) → true when it could answer the question
//   agree(asks, a, b)      → whether two texts give the same value of a kind asked for, so that one backs the other up: the same sum in a letter and in an invoice
// It rules a line out only when the question names its kind plainly; what it cannot tell it lets through. Pure and total: input it cannot read asks for nothing.
const tidy = (x) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim() : '');
const COUNT = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million';
const EACH = `(?:${COUNT})(?:[ -](?:${COUNT}))?`, DIGITS = '\\d[\\d,]*(?:\\.\\d+)?', NUM = `(?:${DIGITS}|${EACH}|half|an?)`;
const UNIT = '(?:seconds?|minutes?|hours?|days?|nights?|weeks?|fortnights?|months?|quarters?|years?|terms?)';
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DAY = '(?:mon|tues|wednes|thurs|fri|satur|sun)days?', DATED = `\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b`;
const any = (...forms) => new RegExp(forms.join('|'), 'i');

const VALUE = Object.freeze({
  money: any('[£$€]\\s?\\d', '\\b\\d[\\d,]*\\.\\d\\d\\b', `\\b${NUM}\\s+(?:pounds|pence|euros|dollars)\\b`, '\\bfree\\b', '\\bno (?:extra |further |additional )?(?:charge|cost|fee)\\b', '\\bat cost\\b', '\\bnil\\b'),
  share: any('\\d\\s?%', '\\bper ?cent\\b', '\\bhal(?:f|ves)\\b', '\\bthirds?\\b', '\\bquarters? of\\b', '\\bequal(?:ly)?\\b', '\\bfair proportion\\b', '\\bin full\\b', '\\ball of\\b'),
  span: any(`\\b${NUM}[\\s-]+(?:\\w+[\\s-]+)?${UNIT}\\b`, '\\b(?:hourly|daily|nightly|weekly|fortnightly|monthly|quarterly|annual(?:ly)?|yearly)\\b', `\\b(?:every|each|per)\\s+(?:\\w+\\s+){0,2}(?:${UNIT}|${DAY}|spring|summer|autumn|winter)\\b`, '\\b(?:once|twice)\\b', '\\bimmediately\\b', '\\b(?:at once|straight ?away|right away|forthwith|promptly|without delay|as soon as|overnight|indefinitely|permanently|until|for life)\\b', `\\b(?:same|next|following)\\s+(?:\\w+\\s+)?day\\b`, '\\bby (?:the end|close) of\\b'),
  date: any('\\b\\d{4}-\\d\\d-\\d\\d\\b', '\\b\\d{1,2}[/.]\\d{1,2}[/.]\\d{2,4}\\b', DATED, `\\b${MONTH}\\s+\\d{1,4}\\b`, `\\b${DAY}\\b`, '\\b(?:19|20)\\d\\d\\b', '\\b(?:spring|summer|autumn|winter|christmas|easter)\\b', '\\banniversary\\b', `\\b(?:in|by|from|until|since|to|of|each|every|and|between|late|early|mid|next|last)[\\s-]${MONTH}\\b`, '\\bthe (?:first|second|third|last|\\w+th) (?:of|day|working|week)\\b', '\\b(?:today|tomorrow|yesterday)\\b'),
  clock: any('\\b\\d{1,2}[.:]\\d\\d\\b', '\\b\\d{1,2}\\s?(?:am|pm)\\b', '\\b(?:noon|midday|midnight)\\b', "\\bo['’]clock\\b"),
  when: any('\\b(?:when|once|after|before|upon|on|if|until|during|within|while|as|by|at|not)\\b'),
  number: any(`\\b${NUM}\\b`, '\\b(?:none|no|nobody|both|pair|dozen|single|each|zero|nil)\\b'),
  figure: any('\\d', `\\b(?:${COUNT}|half|third|quarter|zero|nil|none|no|unlimited|double|twice)\\b`),
  code: /\d/,
});
// the same kinds, where the value is exact enough for two lines to be held against each other: "£250,000" is, "at cost" is not
const EXACT = { money: `[£$€]\\s?${DIGITS}`, share: `${DIGITS}\\s?(?:%|per ?cent)`, span: `\\b(?:${DIGITS}|${EACH})[\\s-]+(?:\\w+[\\s-]+)?${UNIT}\\b`, date: `${DATED}(?:\\s+\\d{4})?|\\b\\d{4}-\\d\\d-\\d\\d\\b`, clock: '\\b\\d{1,2}[.:]\\d\\d\\b', number: `\\b(?:${DIGITS}|${EACH})\\b`, figure: DIGITS, code: '\\b[A-Z\\d][A-Z\\d/-]*\\d\\b' };

// how a question says what it wants. The first that fits is taken; a kind is any one of those listed with it
const HOW = [
  [/^how much (?:notice|time|warning|longer)\b|^how (?:long|soon|quick(?:ly)?|fast|often|frequent(?:ly)?|regular(?:ly)?|promptly|late|early)\b/i, ['span', 'date', 'clock'], 'a length of time'],
  [/^how many\b/i, ['number'], 'a number'],
  [/^how much\b/i, ['money', 'share', 'figure'], 'an amount'],
  [/^how (?:large|big|small|high|low|tall|wide|deep|heavy|far|close|near|old|hot|cold|powerful|thick|strong)\b/i, ['figure'], 'a figure'],
];
const LENGTH = [['span', 'date', 'clock'], 'a length of time'], AMOUNT = [['money', 'share', 'figure'], 'an amount'], FIGURE = [['figure', 'share', 'money'], 'a figure'], DATE = [['date', 'span'], 'a date'], CLOCK = [['clock', 'span', 'date'], 'a time of day'];
const NOUNS = new Map([
  [LENGTH, 'period interval frequency duration timescale timeframe turnaround'], [DATE, 'date deadline'],
  [AMOUNT, 'amount sum price cost fee charge rent deposit budget premium salary wage penalty fine arrears balance value discount refund estimate turnover excess surcharge'],
  [[['share', 'figure'], 'a share'], 'percentage percent proportion'],
  [FIGURE, 'length width height depth size weight distance temperature speed score rate cap ceiling maximum minimum threshold quantity total headcount'],
  [[['code'], 'a reference'], 'ref number postcode'],
].flatMap(([asks, words]) => words.split(' ').map((w) => [w, asks])));
// where the noun a question is about ends: "the notice period | for", "the fee | if", "which date | was"
const ENDS = /\b(?:of|for|under|in|on|at|per|by|to|from|with|without|after|before|between|when|if|is|are|was|were|does|do|did|has|have|had|must|may|can|could|should|will|would|shall|that|who)\b/i;
const ASKED = /\b(?:what|which|when|who|whom|whose|where|why|how)\b/i, YES_NO = /^(?:is|are|was|were|does|do|did|has|have|had|can|could|must|may|should|will|would|shall|isn|aren|wasn|weren|doesn|don|didn|hasn|haven|hadn|couldn|mustn|shouldn|won|wouldn)\b/i;

function asksFor(question) {
  const all = tidy(question).replace(/^\W+/, ''), first = ASKED.exec(all), as = ([want, says]) => ({ want, says });
  if (YES_NO.test(all)) return null;
  const q = first ? all.slice(first.index) : all, word = first ? first[0].toLowerCase() : '';     // "If it is late, how much is charged?" asks how much
  if (word === 'how') { const m = HOW.find(([form]) => form.test(q)); return m ? as(m.slice(1)) : null; }
  if (word === 'when') return as([['date', 'span', 'clock', 'when'], 'a time']);
  if (!['', 'what', 'which'].includes(word) || /\b(?:for|about|with|like|called|named)\W*$/i.test(q)) return null;     // "What is the deposit for?" asks for a reason, not for a sum
  const about = q.replace(/^(?:what|which)\s+/i, '').replace(/^(?:is|are|was|were|will be)\s+/i, '').replace(/^(?:the|an?|our|their|its|his|her|my|your)\s+/i, ''), noun = tidy(about.split(ENDS)[0]).toLowerCase().replace(/[^a-z' -]/g, ' ').trim();
  const asks = /\btime limit$/.test(noun) ? LENGTH : NOUNS.get(noun.split(/[\s-]+/).pop()) || (word === '' ? null : /^\w+ time\b/i.test(q) ? CLOCK : /^\w+ (?:day|month|year|week)\b(?! rate)/i.test(q) ? DATE : null);
  return asks && (word !== 'which' || asks === DATE || asks === CLOCK) ? as(asks) : null;        // "Which fee was waived?" asks for its name
}

const holds = (asks, text) => !asks || asks.want.some((k) => VALUE[k].test(tidy(text)));

const HEAD = /^From: .*\b(?:To|Date|Sent|Subject): /, ASKS_HEAD = /\b(?:who|whom|whose|when|date|day|sent|send|subject|copied|emailed|wrote|written)\b/i;     // an email's top, and what may be asked of one
const BLANK = /\[[A-Z][a-z]+(?: [a-z]+)*\]|_{4}/;
const ONLY_ASKS = /^(?:[^.!?]*\?+\s*)+$/, ASKS_ASKED = /\b(?:ask|query|question|enquir|inquir|request|want(?:s|ed)? to know)/i;     // a line of questions and nothing else, and what may be answered by one: "What did the council ask?"
function could(question) {
  const asks = asksFor(question), head = ASKS_HEAD.test(tidy(question)), asked = ASKS_ASKED.test(tidy(question));
  return (text) => holds(asks, text) && !BLANK.test(text) && (head || !HEAD.test(tidy(text))) && (asked || !ONLY_ASKS.test(tidy(text)));
}

const values = (asks, text) => (asks ? asks.want : []).flatMap((k) => (EXACT[k] ? tidy(text).match(new RegExp(EXACT[k], 'gi')) || [] : [])).map((v) => v.toLowerCase().replace(/[\s,]/g, ''));
const agree = (asks, a, b) => { const mine = new Set(values(asks, a)); return values(asks, b).some((v) => mine.has(v)); };

const _default = { VALUE, asksFor, holds, could, agree };
return { VALUE, asksFor, holds, could, agree, default: _default };
})();

// coordinator/other.mjs
const M11_other = (() => {
// other.mjs — the same thing in other words. People ask in their own words and files answer in theirs: "who looks over the accounts?" and "access is reviewed by the IT Lead". This view matches the two, first by word
// family (capped, cap; paid, payment), then by a list of everyday words and set phrases that stand for one another at work. It only ever helps a line to be looked at: whether the line answers is for a reader to say.
//   rootOf(word)                 → the head of its family: an irregular form to its base, the ending off, a doubled last letter made one
//   rootsIn(texts)               → the texts, indexed by word family
//   ideasOf(question)            → what the question asks about, one idea to a word or a set phrase: [{ own: [roots], like: Set of the roots that stand for them }]
//   inOtherWords(index, ideas)   → [{ i, score }]: the texts that meet the ideas, best first. A word of the family counts in full, one that stands for it counts LIKE
// The shorter list of legal families in privilege's ground.mjs is taken in with this one. Pure and total: input it cannot read meets nothing.
const { stem, FAMILIES } = M4_ground;
const { terms } = M3_recall;

const LIKE = 0.6;
const FULL = 1.2, LONG = 0.75;      // how soon a word said again stops counting, and how much a long line is held back: the usual two numbers of a search by words
// one group to a line, a comma between its words; two or three words may stand for one ("sign off")
const GROUPS = `
pay, payment, settle, remit, hand over
price, cost, charge, fee, rate, amount, sum, value, worth, money, figure
spend, expense, expenditure, outlay, budget
bill, invoice, statement
salary, wage, pay, remuneration, earnings, payroll
refund, reimburse, repay, pay back, money back, credit
discount, reduction, rebate, money off, knock off, deduct, take off, taken off, deduction
fine, penalty, deduction, forfeit
compensation, damages, redress, payout, make up for
deposit, bond, security, retention
debt, arrears, owe, owed, outstanding, unpaid, overdue, shortfall, balance
turnover, revenue, sales, income, takings
profit, surplus, margin
cap, limit, maximum, ceiling, most, no more than, exceed, up to, upper, on the hook
minimum, least, at least, lowest, fewest
increase, rise, raise, uplift, grow, go up, went up, higher
reduce, decrease, lower, cut, drop, fall, go down
start, begin, commence, launch, kick off, first
end, finish, stop, cease, expire, expiry, terminate, close, run out, runs out, lapse, conclude, complete, completion, come to an end
cancel, terminate, withdraw, call off, pull out, rescind, walk away, get out of
extend, renew, renewal, prolong, roll over, carry on, continue, extension
delay, late, postpone, put off, hold up, slip, behind, overdue
suspend, hold, pause, on hold, put on hold, stop
quick, fast, rapid, soon, prompt, swift, urgent, immediately, within
report, notify, tell, inform, let know, alert, own up, raise, disclose, flag, advise
notice, warning, notification, notify
reply, respond, answer, response, get back, acknowledge
ask, request, apply, seek, application
approve, approval, authorise, sign off, signs off, signed off, agree, permission, consent, permit, say yes, accept, grant, go ahead
refuse, reject, decline, turn down, say no, deny, object
forbid, ban, prohibit, not allowed, disallow, prevent, must not
allow, let, permit, able, entitled
check, inspect, examine, review, audit, look over, looks over, looked over, look at, verify, test, assess, go over, monitor, inspection, examination
decide, determine, choose, select, pick, decision
responsible, in charge, duty, look after, looks after, accountable, owner, handle, manage
manager, boss, head, lead, director, supervisor, chief, officer
person, somebody, someone, people, individual, anyone
staff, employee, worker, operative, colleague, team, personnel, workforce, crew
recruit, hire, appoint, take on, takes on, taken on, employ, vacancy, recruitment, appointment
dismiss, sack, let go, redundant, redundancy, lay off, dismissal
resign, quit, leave, departure, leaver, resignation
holiday, leave, time off, vacation, absence, away
sick, ill, illness, sickness, unwell, absence
train, training, course, teach, instruct, induction, refresher
qualified, certificate, qualification, certified, accredited, accreditation, licence
experience, track record, background, history
supplier, vendor, provider, contractor, subcontractor, firm, company, business, agency
customer, client, buyer, purchaser
tenant, occupier, lessee, renter, leaseholder
landlord, lessor, freeholder, owner
guarantor, backer, surety, guarantee
lease, tenancy, letting, rent
premises, building, property, unit, site, place
repair, fix, mend, maintain, maintenance, upkeep, put right, remedy, make good, patch up, patch, patching
replace, swap, substitute, exchange, replacement
damage, fault, defect, break, broken, failure, fail, go wrong, went wrong
mistake, error, wrong, incorrect, slip
accident, incident, injury, hurt, injure, harm
first aid, first aider, hurt, injury, medical
fire, burn, blaze, burn down, burns down
evacuate, evacuation, everyone out, get out, drill
flood, leak, water, burst, ingress
outage, power cut, electricity, power, battery, downtime
backup, back up, copy, restore, recover, recovery
password, passphrase, credential, login, log in, sign in, access, account, authentication
key, fob, door, entry, entrance, access, gate, lock
visitor, guest, caller
laptop, device, computer, machine, gadget, equipment, hardware, kit
software, system, application, app, program, platform, tool
data, information, record, detail
breach, compromise, hack, attack, leak
delete, erase, destroy, wipe, get rid, dispose, shred, disposal, throw away, destruction, deletion
store, keep, hold, retain, retention, archive, save, storage
transfer, move, hand over, pass, relocate, switch
deliver, delivery, send, dispatch, ship, drop off, shipment, despatch
collect, collection, pick up, fetch
order, buy, purchase, procure, acquire, procurement
sell, sale, dispose
stock, inventory, supplies, consumable, goods, material
complaint, grievance, unhappy, dissatisfied, complain
dispute, disagreement, argument, row, claim, quarrel, conflict, contest, contested
court, tribunal, judge, proceedings, legal action, sue, litigation, issue
mediate, mediation, mediator, go-between, go between, arbitrate, arbitration, adjudication, neutral
lawyer, solicitor, barrister, counsel, legal
expert, specialist, surveyor, engineer, consultant, adviser, professional
contract, agreement, deal, arrangement, deed
change, variation, amend, alter, alteration, vary, update, modify, revise, amendment, revision
clause, term, condition, provision, rule
must, have to, required, obliged, need, mandatory, compulsory, requirement
insurance, cover, insurer, policy, insured, indemnity, underwriter
risk, hazard, danger, threat, dangerous
protect, protection, safe, safety, secure, protective
uniform, clothing, wear, workwear, clothes
noise, noisy, loud, sound
clean, wash, hygiene, disinfect, sterilise, cleaning
waste, rubbish, refuse, litter, recycling, trash
vehicle, van, car, lorry, fleet, truck
travel, journey, trip, transport, mileage
meeting, get together, appointment, meet
visit, attend, come, attendance
telephone, phone, call, ring
email, message, write, letter, post, mail
document, paper, paperwork, form, file
sign, signature, execute, countersign
witness, statement, testimony, evidence, proof, prove
will, testament, estate, probate
legacy, bequest, inherit, gift, leave, left, inheritance, bequeath
executor, trustee, administrator, personal representative
beneficiary, heir
die, death, dead, deceased, pass away, passed away, late
funeral, burial, cremation, bury
child, children, son, daughter, kid, minor
husband, wife, spouse, partner, married, marriage
parent, mother, father, mum, dad
brother, sister, sibling, nephew, niece, cousin, uncle, aunt, relative, family
house, home, flat, dwelling, residence, address, live, property
mortgage, loan, borrow, lend, finance
pension, retirement, retire
share, percentage, proportion, part, split, portion, slice, fraction
total, altogether, overall, whole, entire, in all
average, typical, usual, normal, standard
estimate, quote, quotation, forecast, expect, projected
target, goal, aim, objective
measure, indicator, metric, score, performance, result, rating
plan, programme, schedule, timetable, rota, calendar
stage, phase, milestone, step
deadline, due, latest, closing date, last date, cut-off
annual, yearly, every year, each year, per year, a year, twelve months
quarterly, every three months, quarter, three months
monthly, every month, each month, a month
weekly, every week, each week, a week
daily, every day, each day, a day
six months, twice a year, half-yearly, six-monthly
night, overnight, evening, out of hours, after hours
reason, why, because, cause, explain, explanation, ground
purpose, aim, intend, intention
need, want, require, necessary
use, operate, operation, run, switch on, turn on
turn off, switch off, shut down, isolate, close
find, discover, detect, identify, spot, come across, found
lose, lost, missing, mislay, misplace, mislaid, loss
steal, theft, stolen, thief, burglary
confidential, secret, private, privacy, sensitive
warranty, guarantee, promise, undertake, undertaking, commit, commitment
install, fit, put in, set up, installation, fitting
remove, take away, strip out, clear, removal
engineer, technician, mechanic
doctor, nurse, medical, clinic, hospital
school, pupil, student, teacher, education
apprentice, trainee, junior
temporary, temp, casual, interim, agency
shift, overtime, extra hours, hours, working hours
probation, trial
handover, exit, transition, hand over
case study, testimonial, example
carbon, emission, environment, environmental, energy, green
volunteer, community, charity, social value
win, award, successful, chosen, selected
bid, tender, offer, proposal, submission, propose
council, authority, public body
regulator, regulation, law, statute, act, legislation
register, list, log
chair, chairman, chairperson
company, firm, business, organisation, corporation
insolvent, bankrupt, liquidation, administration, go bust
publish, public, announce, press
called, name, known as, title
number, how many, count, quantity
reference, ref, code
latest, newest, most recent, last, current
previous, former, old, earlier, before, prior, past
next, following, upcoming, future, after
again, repeat, redo, remake, rework, second time
free, no charge, without charge, for nothing, gratis, at no cost, free of charge, waive
extra, additional, further, more, another
only, sole, exclusive, just
except, exception, exempt, excluded, apart from, unless, exclude, exemption, excluding
include, contain, comprise, consist
half, halves, equal, equally, split
alone, on their own, single, sole, by themselves
twice, double, second, two
important, key, critical, priority, essential, main, serious, major, severe
small, minor, little, slight, low
large, big, high, great
help, assist, support, helpdesk, assistance
wait, lead time, turnaround, queue, waiting time
submit, file, lodge, serve, provide, hand in
absent, miss, missed, no-show
speak, talk, discuss, discussion, conversation, say
liable, liability, blame, fault, responsible
spare, reserve, standby, contingency, fallback
remote, home working, work from home, from home, homeworking
encrypt, encryption, scramble, cipher
subprocessor, sub-processor, third party, processor
website, web, online, internet, site
photo, photograph, picture, image
map, drawing, plan, diagram
food, meal, lunch, catering, canteen
furniture, belongings, possessions, contents, chattels, personal effects
jewellery, ring, necklace, watch, brooch
savings, investments, shares, stocks, bonds, investment
bank, building society, account
tax, duty, levy, hmrc
value, valuation, valued, worth, appraisal
`.trim().split('\n').map((l) => l.split(',').map((w) => w.trim()));
const IRREG = Object.fromEntries('bought buy|sold sell|left leave|told tell|found find|spent spend|lost lose|met meet|broke break|broken break|chose choose|chosen choose|done do|grew grow|grown grow|knew know|known know|led lead|lent lend|ran run|rose rise|risen rise|said say|saw see|seen see|shown show|spoke speak|spoken speak|stood stand|stole steal|stolen steal|taught teach|thought think|threw throw|thrown throw|went go|gone go|won win|wore wear|worn wear|people person|built build|brought bring|came come|dealt deal|drawn draw|drew draw|drove drive|driven drive|fell fall|fallen fall|felt feel|flew fly|forbidden forbid|forgot forget|forgotten forget|got get|hid hide|hidden hide|laid lay|meant mean|rang ring|sought seek|slept sleep|sprung spring|stuck stick|swore swear|sworn swear|woke wake|wound wind|withdrew withdraw|withdrawn withdraw|dying die|died die|dies die|dead die|death die|lives live|wives wife|halves half|losses lose|loss lose|proof prove|sale sell|choice choose|growth grow|weight weigh|speech speak|injury injure|injuries injure|agreed agree|supply supplier|supplied supplier'.split('|').map((x) => x.split(' ')));
const words = (t) => (typeof t === 'string' ? t.toLowerCase().match(/[a-z0-9]+/g) : null) || [];

const known = new Map();            // a word's root is worked out once, however many lines it stands in
function rootOf(word) {
  const w = String(word).toLowerCase(); let s = known.get(w);
  if (s === undefined) {
    s = stem(Object.hasOwn(IRREG, w) ? IRREG[w] : w); if (Object.hasOwn(IRREG, s)) s = stem(IRREG[s]);
    if (s.length > 3 && /([^lsz])\1$/.test(s)) s = s.slice(0, -1);
    if (s.length > 3 && /[iy]$/.test(s)) s = s.slice(0, -1);
    known.set(w, s);
  }
  return s;
}

// what each word, and each set phrase, may be said as: the roots of the single words in its groups
const STANDS = new Map();
for (const g of [...GROUPS, ...FAMILIES]) { const roots = g.filter((w) => words(w).length === 1).map(rootOf); for (const w of g) { const k = words(w).map(rootOf).join(' '); STANDS.set(k, new Set([...(STANDS.get(k) || []), ...roots])); } }
const LONGEST = Math.max(...[...STANDS.keys()].map((k) => k.split(' ').length));

function rootsIn(texts) {
  const at = new Map(), long = []; let total = 0;
  (Array.isArray(texts) ? texts : []).forEach((t, i) => {
    const rs = terms(typeof t === 'string' ? t : '').map(rootOf), said = new Map(); long.push(rs.length); total += rs.length;
    for (const r of rs) said.set(r, (said.get(r) || 0) + 1);
    for (const [r, c] of said) { if (!at.has(r)) at.set(r, []); at.get(r).push([i, c]); }
  });
  return { n: long.length, at, long, usual: total / (long.length || 1) };
}

function ideasOf(question) {
  const rs = words(question).map(rootOf), keep = new Set(terms(typeof question === 'string' ? question : '').map(rootOf)), out = [], used = new Set(), had = new Set();
  // a set phrase is one idea, the longest first; then every word that is left and is worth looking for
  for (let n = LONGEST; n > 1; n--) for (let i = 0; i + n <= rs.length; i++) { const some = rs.slice(i, i + n), k = some.join(' '); if (STANDS.has(k) && !some.some((_, j) => used.has(i + j))) { some.forEach((_, j) => used.add(i + j)); out.push({ own: some.filter((r) => keep.has(r)), like: STANDS.get(k) }); } }
  rs.forEach((r, i) => { if (used.has(i) || !keep.has(r) || had.has(r)) return; had.add(r); out.push({ own: [r], like: STANDS.get(r) || new Set() }); });
  return out;
}

function inOtherWords(index, ideas) {
  const score = new Map();
  for (const { own, like } of ideas) {
    const best = new Map(), put = (r, weight) => { for (const [i, c] of index.at.get(r) || []) best.set(i, Math.max(best.get(i) || 0, (weight * c) / (c + FULL * (1 - LONG + (LONG * index.long[i]) / index.usual)))); };
    for (const r of like) put(r, LIKE); for (const r of own) put(r, 1);
    const rare = Math.log(1 + (index.n - best.size + 0.5) / (best.size + 0.5)); for (const [i, v] of best) score.set(i, (score.get(i) || 0) + rare * v);     // an idea half the lines meet says little of any one of them
  }
  return [...score].map(([i, s]) => ({ i, score: s })).sort((a, b) => b.score - a.score || a.i - b.i);
}
const _default = { LIKE, GROUPS, rootOf, rootsIn, ideasOf, inOtherWords };
return { LIKE, GROUPS, rootOf, rootsIn, ideasOf, inOtherWords, default: _default };
})();

// coordinator/links.mjs
const M13_links = (() => {
// links.mjs — 25,336 links between words files use and words people ask with, for stands.mjs. Data: made, not written by hand, and not to be edited.
// Each line, set in by one space so that no word of it can be taken for code, is a word family of a file, then the question word families it brings out, each with how often in a hundred. Learnt from 170,132 pairs of a question and a line
// that answers it: the files of 258 invented organisations and 717 invented legal matters, and one public reading test (SQuAD 2.0's development set, CC BY-SA 4.0). No client's file and no question of any test pack was used.
// Made by experiments/verifier-r5/stands.mjs in sjgant80-hub/privilege; a link under five in a hundred is left out, and so is all but the five strongest of a word.
const LINKS = `
 aar rhin32 direct14
 abandon don7 light7 colour5 four5
 abat tenant13
 abbe mean7 twelfth6 man6
 abbrev loc12 judic11 factor5 influenc5
 abc own21 suppos18 refer6
 abdu fix20 failur13 precis10 repair7 long6
 abduct injur16 main10 order6
 abercromb appoint8 disagre5
 aberdeen may6 expect6 list6
 abid part18 hymn6 payabl6
 abil vis10 poor6 his6 sort5
 abl fault19 enter13 problem8 latest7 deadlin5
 abn leg5 tax5
 abolish refer13 declar7 thi5
 abor surfac14 spec11
 aborigin term9 origin9 english5 justif5 nativ5
 abov over11
 abroad tast7 event7 quick7 gather6 problem6
 abrupt fail9 accord8 corn6 sudden5
 absenc off8 miss8 employe7 day6 sick6
 absent miss7 absenc6 chanc6
 absenteeism record12 access7 follow7
 absolut dat14 becom10 decis5
 absorb cover6 pound6 differenc6 small5
 absorbent spill12 kind6 used6 using5 giv5
 absorpt week8 batch8 stress6 explan6 wat5
 abstent approv17 outcom13 extens11
 abundanc econom10 typic9 resourc8 environ6
 abundant rank9
 abus econom11 general10
 academ train8
 academic school18 child10 term6
 acadia decis9 commiss9 reach9 treat9
 acadian british12 louisbourg9 clash6 captur6
 acc numb22 vers14 financ12 referenc9
 acceler happen11 borrow7 condit5
 acceptabl rep11 off11 accept11 suggest6 offer6
 acceptanc accept25
 accessibil complet9 download8
 accessibl access14 see9 fil7 loc6
 accessiblemobil leg5 tax5
 accident crash11 incident6 happen5
 accidental fals12 cost9 exercis8 caus7 alarm6
 acclimatis monke17 stress14 macaqu14
 accommod sta14
 accompan prov9 includ6
 accomplish requir15 extens9 first8
 accord propert26 recent14 valu8 do6
 accordanc work14 thi8 follow7
 according leav9
 account pay8 mone6
 accountabil blam10 real8 quick7 get6
 accountabl sur13 dut7 unreport6 lead6 safet6
 accountanc com14 utilit11
 accountant account5
 accredit certific7 offic6 finish6
 accru interest20 doe8 start8 pay7
 accumul frequent7 leftov7
 accur show5
 accurac precis10 correct6 system6
 accurat fit13 purpos13 stock7
 acetabular procedur18 show8 abdul7 greav7 length7
 ach aft17 regul9 divert7 rhin7
 achiev target13 goal5
 acid compound17
 acknowledg accept11 confirm8
 acm mater9 asbesto7 dangerou6 kilo5
 acn leg5 tax5
 acoustic panel14 sound10 soundproof9
 acquir buy11 mean7 own6 memb6
 acquisit buy9 und9 devic7
 acr land9 mrs8 geoglyph6
 across man35 system7
 acrylamid contamin13 product12 substanc10 chemic9 detect8
 act much7 happen6 claim5
 action buo18 flo8 newslet6
 actiontaken apr10 april6 third6
 activ still9 system7
 activist disobedienc11 authorit11 avoid5
 activit doe8 moth6
 actor ivan13 thorn10 scen9 touch6
 actress bill25 televis8 moth7 measur6
 actu much8 differenc8 between7 actual7 calcul6
 actual land11 often6 real5 actu5 eighth5
 actuar jud13 expert9
 acut com14 aft11 back7 chest6 workplac6
 adair hear23 charg12 person12 cas11
 adapt hom6
 adaptiv typ16 system6
 add extra12
 addendum thre8 claus7 upd6
 addit extra12 add12 propos6
 addition extra47 cost12 much6
 additional tot24 incom8 man7
 address numb8 liv6
 ade begin10 against10 loc9 window9 valuabl8
 adequ fault8 miss8 doesn6 unsaf6
 adequac law20 oversea12 appl8 govern8 mov8
 adequat traine9 without9 complet8
 adeyem over7 person6
 adher requir9 construct7 expert7
 adhes oak9 wood8 tabl8 stick7 wooden6
 adhesiv glu20 stick10
 adjacent tell12 next7 order6
 adjourn hear19 new11
 adjudic hear7 vers5
 adjust chang24 extra6
 adjustabl man21 support10
 admin activ11 paperwork6 dispatch6
 administ context8 now8 propert7 mean6 whos6
 administer medicin23 giv11 anim8 dos6 penicillin5
 administr admin8
 administrativ admin17 much6 cost6
 administrator charg8 docu8 whom6
 admiss admit7
 admit admiss20 mak9 own6
 adob tool14 buy8 program6
 adolf museum9 assist8 believ8 forbid5
 adopt dela8
 adult person6
 advanc pay16
 advantag vendor9 tru9 light9 green7
 advers loc21 using10 long9 sinc5 uneven5
 advertis ads17 promot9 hundr7 month6
 advic servic7 put7 leg5
 advis suggest36 recommend8 includ6
 advisor big5 assign5
 advoc govern12 act9 forc7
 aer gwyned7
 aerific golf10 eleventh6 regard5
 aerospac fail7 perform6 may6
 aes method15 protect14 encrypt12 ensur8 standard8
 aest dur8 statu6 lon6 solo6 night5
 aesthetic valuabl15 appearanc9 mak6 presenc5 driv5
 affair rol11 liv5
 affect man12 caus8 impact7
 affidavit stat13 submit7
 affil grant7 app6 claus5
 affirm feb11 not8 last7 attende7 databas6
 affix put24 see15 mark13 stamp8 down6
 afford less17 ceas7 abil7 prepar7 lik6
 affordabl ferenswa21 cer8 qualif7 qualific6 app5
 afghan com12 effectiv11 use10 fight9 around6
 aforemention mone35 return13 sell5
 africa continent9 besid8 empir7
 african unit18 stat9 ethnic5
 afs bear9 rout6 permiss6 wasn6 clear5
 aft long7
 aftermath religiou13 plac9
 afternoon school8 involv5
 afterward thron6
 again much6 numb5
 against much14
 agatha often11 collect11 shar10 her9 receiv9
 age old25 young7 turn5 sta5
 aged child23 old15 attend7 nam6 liv6
 agenc handl8 requir6
 agenda meet18
 agent sell5 rol5
 aggreg mater8 pil6 middl5
 aggressiv king15 first9 react6 approach6
 agil cap9 old7 portsmouth6 arrang6 prior6
 aging test8 coat8 temperatur8 lay6
 agm out13 not13 shar9 meet5 annu5
 agn man8 oka7
 agnew still11 assign9 rel9 involv9 task8
 ago begin15 worth14 holocen13 becom8
 agr again11 provid10 chain10 wheth10 oka8
 agre doe11 must9
 agricultur farmland16 farm15 evalu6 complet6 stud5
 ahead ear15 extra7
 ahm technician16 fan11 guest8 spin8 deal7
 aid emergenc13 medic10
 aidan begin9 start9 gather6 agre5 und5
 aim expect16 issu13 arriv6 defendant6 resolv5
 airbu unless6 part6 firm6 win6 someth5
 aircraft thousand7 newton7 such6 equ5 decad5
 airflow air9
 airspac sign14 dron10 drop8
 aisha person6
 aisl sleev13 pric8
 ajar item16 los14 alert6 tool5
 alan year23
 alastair stop9 food9 refresh6 team5
 alban mov12 reloc9 finish9 room8
 album befor12 pull6
 alcohol part14
 alcov sort9 hook7 walkwa7 bit6 expect5
 ale spoilag7 result6 microb5
 alemannic nam21 island13 outsid6 describ6 austria6
 alert warn14
 alex divorc18 nupt10 gradu6
 algebraic utiliz13 applic9 challeng9 fact8 propert8
 algeria franc25 dif8 manag8 fis8
 ali end15 accident10 involv10 mark7 protect6
 alight map5
 alisha worth19 physiotherap12
 alistair profession9 apprais9 author9 draw7 qualif7
 aliv fall7 whom7 husband6 first6 liv6
 all los6 effort6
 alleg claim11 blockag7 writ6 accord6
 alleged occur13 ago11
 allegianc australia11 oper9 seek6
 allerg meal12 react6
 allergic allerg17 reason7 caus6
 allianc requir10 now9 certain8 significanc8 retak7
 allo test17 fatigu7 implant6 retak5
 alloc fund11 much10 spend9 mone7 set7
 allotrop characteristic12 atom6 compos6 thre5
 allowabl kwam34 taxabl8 trig8 way7
 allowanc print7
 allst nam9 new8 over8 swap6 themselv5
 allston halt13 financ12 cris12 project11 due7
 alluv axiom9 four7 system5
 almanac part9 press7 crack5
 almost countr8 molecul7
 alnwick cop10 frequent8 often8 field6 hold6
 alon someon14 remot7
 along doe20
 alongsid main14 own14 biggest6 colleagu6 employe5
 aloud bundl13 fath8 regard7 trant6 whom6
 alp mak12 reg11 refresh6 brewer6 drink6
 alpha bill13 stop9 spec9 hasn7 send6
 alphaguard wymondham22 suit16 protectiv11 asid6 alloc6
 alphatech cover8 pump7
 alread much14 tot6
 alsac franc27 through17 toda7
 alt chang16 permiss8
 altair boot9 analyz9 partn8 stop7 wrong7
 alter chang25
 altern child20 sta16 often7 switch7
 alternativ reason16 get6
 alternator assign6 fail5 payout5
 although mov12 didn9 typ8 nam7
 alu successful10 process10 yet7 round7 thos5
 aluminium retest13 mean6 window6
 alvarez aud13 bump10 front9 ignor6 silv6
 alwa famil10 sam6 handl6
 amanda paycheck13 payout7 activ6 put5
 amara custod15 car12 leg7 responsibl6 joint6
 amazon rainforest25
 amazona drainag16 basin12 toward9 amazon6 mid6
 amazonia rainforest22 amazon10 major6 word5
 amazonian tot15 mak9 port6 bird6 tip5
 ambient cool24 dur9 sit5
 ambit earliest14 weakness11 countr7
 ambulanc finish21 warehous9 woman9 help8 injur7
 ambush particip12 thi11 figur10 success6
 amen gener36 damag14 figur9 amount6
 amend chang24
 amenit plant9 club9 join9 tend9 choos7
 america successful5
 amin plac14 know9 tak7 cas6
 amir old10
 amira fath12 child12 feel12 violin9 caus5
 amman transl14 build10 cod8 arabic8 vers8
 ammonium spread11 nitrogen7 fertiliz7 rich7 dela7
 among man17 divid7
 amongst field10 posit10 among9 ensur5
 amount much21 pay18 tot12 sum7
 amp broadcast12 fail7 befor6 technic5
 amplif compl9 microb8 bind8 protein7 boost7
 amsterdam cre23 chapt11 year9 first6
 ana orang11 cent6 outsid6 rat5
 anaerobic leftov17 haul7 digest7 mov6 lee6
 anaesthesia surger13 oper10 writ8 procedur8 manu7
 anaesthetic hip17 procedur12 oper11 surger6
 analgesia pain8 man8 affect7 relief5
 analog structur18 kind11 geologist6 mean6
 analys report10 find8 test5
 analyst flag9 health6
 analytic tool15 data7
 analyz analys20 scienc10 specific7
 ancestor help10 cydippid8 genu7
 ancestr technolog7 african7
 anchor strap11 highlight6 centr6 stand6 way5
 ancient suggest8 may8 civiliz5
 ancillar business13 besid11 commerc11 thi8 els6
 and basin18 form6
 andrew cash9
 android phon13 setup11
 angel belong9
 angl new13 plan11 draw10 approv9 contractor5
 anglese avoid13 freez8 frozen8 paus8 stop7
 anglia plan7 team5
 anglican denomin32 know6
 anglo com16 england9 ahead7
 anim feed6
 anipharma thi10 zofluran9 extra7 canist7 pric7
 ankl injur27 ask6 visitor6
 anlab incident10 combin7 payout7 expens7 diseas6
 ann length11 stretch11 chair11 proceed11 sess9
 annex includ5
 anniversar due6 celebr5
 annot report20 his7 read6
 announc public9 soon5
 annu year27 doe8 each7
 annual year31 each15 often14 annu13 doe6
 annul demand7 applic7 mention7 win6
 annum interest39 rat14 start9 year6
 anoma dur11 man6
 anomal anoma6 issu5
 anonymis chat20 messag15 nam8 strip7 convers7
 anonymou screen8 tie8 ident8 experienc7 bas6
 anoth next10 dur10
 answ man20
 answer man36 quest20 put13
 ant liverpool7
 antenna unchang20 sam8 die5
 anterior aft9 oper7 support7 soon7 evidenc7
 antibod ord11 produc8
 anticip plan14
 antigen recogniz9 cell7
 antigon pla8
 antiqu cutler25 addit8 fatima7 estim7 decid5
 antiseptic deckhand7
 antrim event12 sign12 entr10 participant10 tot6
 antwerp pollut8 inland7 commun7 cit6
 anxiou bryntir8 timefram6 parcel5
 anymor iphon10 phon6 ful5 model5
 anyon glu8 without5 specific5 jacket5
 anyth thi9 except7 earl6 wip6 out6
 anywa without14 approv8 even7 though7 eliot5
 apart far12 post6 loc5
 apartheid pass17
 apc vers18 reboot14 restart14 crash14 backup8
 apex compan8 break6 becaus6
 api system19
 apolitic islamism31 seek7
 apollo breath6 dangerou5 craft5
 apolog attende16 meet14 attend8 memb6 gather6
 apologis excus39 lat16 giv15 dela8 responsibl8
 apothecar speak15 word10 view10 symbol10 emplo5
 app much5
 apparent fault13 spot7
 appeal build18 activ11 cancell7 restrict7 effect6
 appearanc logo13 devic11 jacket6 forbid6 kind5
 append april18 numb14 not6 attach6
 appendic man12 pass12 docu10 april8
 appendix farmland7 sav6
 appin thing8 receiv7 twent5 ship5
 appl much15 app12
 appleb stop10 payout8 fift7 goe6
 applianc includ18 kitchen11 com8
 applic app13
 applicabl night11 win7
 applicant form5
 appoint choos7
 apportion put18 tabl10 financ9 gap8 forward7
 apprais valu17 propert6
 apprentic traine17 train16
 apprenticeship train21 apprentic12
 approach main8 contact8 non8 restrict6 firm6
 appropr invoic10 valid10 right10 assess10 dut6
 approv off8 sign8 green5 light5 giv5
 approximat man18 happen12
 apr man20 april17 aft6
 april dat11
 aqa book10 revis8 cop8 textbook7 english5
 arabia saud11 reduc6 try6
 arabic offic10 amman7
 arb numb15 thi9 garden5 identif5 assign5
 arbitr cit8
 arbitrar represent16 kind9 decis9 exampl8
 arbitrator arbitr8
 arboricultur collect17 tre17 job10 reason7 use5
 arborist titl8 surve5
 arc anoth6 las6 whos6
 arch summerhous10 ten8 shap8 suggest8 offer6
 archaeologic jul16 dig10 fieldwork7 wrap5
 archeologist believ7 couldn5
 archipelago impact15 compris6
 architecta softwar24 accessibl14 cost8 tot6
 architectur build8
 archiv fil12 stor12 record9 keep8 old6
 arden book19 pla8
 ardtornish bound6 good6
 area zon6
 aren lack14 seat7
 arena stabil8 ground8 hall7 sport7 venu7
 argu think9
 arguab responsibl8 slow7 transf7 current6 fast6
 argyll finalis8 sta7 deadlin7 kick6 book6
 arid cours9 resistant9 drought9 add8 spend8
 aris cov13 thi9 cover7
 aristotelian aristotl46 accord14
 aristotl natur8 forc8 account7 believ7 regardless7
 arithmetic period8 despit7 intractabil7 do5
 arnhem consider13 german12 bridg8
 aros limit20 aris19 sue13 caus11 period6
 around worst5
 arpanet thi32 model12 purpos9
 arra panel16 solar11
 arrang child21 doe8 responsibl7 kid7 moth5
 arrear pay6 rent6 ear6
 arrest disobedienc10 way6 typ5 result5
 arriv deliver21
 arter comparison12 patient12 medic11
 arthur his10
 artific furnitur22 tool16 lowest9 point6
 artilabel access10 keep7 activ6 year6
 artist creativ9
 artwork art12 cov8 correct8 chattel5
 asbesto find13
 ash dominic10 schedul6 perform5 tun5 song5
 ashcomb job10 thi8 titl5 posit5
 ashfield nam13 school10 blood10 hell10 each9
 ashov includ18 bring16 trust6
 ashton cemeter6 whos6
 asia empir16 continent7 control6 rest5
 asian ethnic18 neighborhood7 hous6 resident5 china5
 asid demand33 statutor17 serv7
 ask want19
 askham legac19 mur8 sum8
 asparagu prawn14 frit14 los8
 aspect team8 keep8 isn7 outsid5
 assemb fix12 component10 work6 part6 stop5
 assembl proper12 arriv9 togeth8 put5
 assent templ14 includ10 fin9 bill8
 assert ask9 claim8 ceil8 pound5 hundr5
 assess check12 review7
 assessor fail18 emergenc10 contact8
 asset much13 valu9
 assigne want9 tenanc8 tenant8 over5
 assimil malaysia15 larg12 post8 nam7 societ5
 assist now24 help17 print8 start6
 assistanc help17 support10 car8
 assistant job8 nam8
 assistiv wheelchair19 choos15 particular8 pick7 specific6
 assoc compan8 firm6 lcha6 man5
 assum tak15 over8 ops6 expect6
 assumpt bas20 responsibil7 landlord6
 assur westfield17 resident5
 assuranc request9
 asta panel8 advisor8 deadlin7 suppos6 again6
 asthma child7 current5
 astra fals9 alarm9 medic9 outcom7 devic7
 astrasur financ7 protect6 insuranc6 offer6 damag6
 astrazeneca scan21 reset17 occur7 remot7 liv6
 astronom calendar14 accur13 prevent8 becom6 encourag5
 astrophysicist first9 grav6 problem5 seem5
 ate even14 wednesda12 see7
 athan kick10 don7 min6 start5
 athletic nam19 primar14 harvard10 riv9
 atlantic direct16 prepar8
 atmo master14
 atmospher oxygen12 compris10 kind7 composit6
 atmospheric oxygen19 year6
 atom compound10 atomic10 arrang7 ring6
 atomic doe11 between7
 atr health11 condit11 medic9 upd7 dur5
 atria scallop10 warm6 seafood6
 atrium firesaf19 onsit9 actual7
 attach includ19 docu6
 attain turn14 twent8 fifth7 follow6 hit6
 attempt try19 someon7 answ7 tri6 man5
 attend meet17 show6
 attendanc agre14 want14
 attende meet17 attend14 present5
 attent kind10 stop7
 attic report17 tenant11 rosalind9 iqb9 might6
 attn contact11 address10 mat5 not5 accord5
 attorne law17 seek11 consider9
 attract happen26 appl6
 attribut caus42 dela9 blam6 responsibl6
 attributabl caus21 dela17 responsibil8 reason5
 auckland coast16 tim13 worth7 april6
 auct much13 land9 pack7 item6 bring6
 auction trant9 sell9 gift9 own8
 audienc stat10 thos9 listen8 tun5 until5
 audio sound22
 audit check14 review6
 auditor see7 docu6 whom6
 auditorium light9 performanc7 dat6 tim5 over5
 auditvault month14 verid11 payroll8 cost6 each5
 aug august17 kilo10 used5
 augment first22 grow17 add16 shall8 behind7
 august dat6 much6
 augustin florida13 spanish12 arm9
 augustu spik9 step7
 aultbea cold19 devic8
 aunt visit25 whom21 docu10
 australia victoria42 victorian5
 australian expect13 bod9
 austria countr21 within5
 austrian perform12 success5
 auth ledg10 financ7
 authentic login17 secur6 step5
 author approv10 sign8
 authoris approv22 sign11 off7 befor6
 authorit fram7 requir6 avoid5
 authoriz approv21 sign12 reimburs9 oka5
 autism famil8 react5 group5
 autismwa autism11 famil8 react5 group5
 auto man8 need6
 autocad sav8 cad7
 autoimmun immun13 result11 condit9 kind8 norm6
 autom system14 tool12 process6 machin6
 automatic stop7 doesn6
 automatical happen12 automatic6 init6
 automobil gas8 run8 percentag7 characteristic7 affect7
 automotiv auto16 car16 length13 apprenticeship10 apprentic9
 autonom ottoman12 treat10
 availabil fre7
 availabl tim7
 ave address11 flash10 mean7 suppos7
 avenu address14 hous9 liv8 propert8
 averag man6 much6
 avg keep9 truck5 eye5 tab5 likelihood5
 avi airport11
 avian bird10 train10 area7 enclosur5 gap5
 aviar train12 includ10 sess6 organis5
 aviva insur19 claim7
 avoid deadlin12 don5
 avon servic8 machin7 affect7 new7 branch6
 awa shout13 clos10 hom9 far8 nois7
 await wait15 statu15 still12
 awar know8 instruct6 ask5 teach5
 award win6
 awareness mandator12 begin11 email8
 awe flut19 man9
 aws cloud23 system8 link6
 axa new8 polic8 insuranc8
 axi edg8 centrelin8 accur7 lin5
 axiom cyb13 plan12 onlin10 new7 upd6
 axl big9 do8 yet5
 axr intern17 assign8 fourteenth6 goe6 let5
 ayesha offic16 awa12 span6 doctor6
 aylsham overse8 supervisor8 setup7 equip6 loc5
 azur attempt16
 bac pay33 bank6 mone6 send6
 back return11 aft5 refund5
 backbon eventual10 stand8 contain7 provid6 bod5
 backd chang13 job9 everyth7 los7 quayl5
 backend vers10 see9 launch9
 backfill drainag9 becaus8 well7 surve6 weren6
 background dat10 bear7 old7 good7 sign6
 backhaul sign14 dron10 drop8
 backlog dela26 pil8
 backord big9 bunch7 flow6
 backstag complet12 procedur7
 backup data13 system7 cop7
 bacter find18 bacteria17 through9 cleanliness9 analys9
 bacteria pathogen12
 bactin drum13 befor10 solut9 antiseptic7
 bad new11 behind8 official8 wat5 spread5
 baden constanc11 besid6 els5
 badg card8 pass7
 bag remain7 six6
 bain unit20 tenant12 identif8 cod7
 bak brioch8
 baker bak9 worr7 project6
 bakersfield settl13 percentag10 label8 method6 clash6
 balanc pay20
 balcatta miss7 transact7 unrecord7 vantag7 pick7
 balcon april33 happen17
 balfour unit9 staf5 memb5
 ball fan23 chang11 get8 hot8 bit7
 ballachulish unexpected14 weekend13 road13 stop9 lead8
 ballymena golf13 offic10 let6 send6
 ballymor fin10 owe7 becaus7 compan6
 baltic man11 last11 maximum8 glac8 mil8
 bam rookwell19 statu9 group8
 ban limit6 going6
 bancle loan15 term9 rework6 request6
 band oth5
 bandag deckhand7
 bandwidth penmaenmawr8 appear7 failur5
 bangor loc7 tak6 happen5 plac5
 bank pay12 mone8
 bankruptc annul20 specific10 involv9 happen5
 banna wish14 muslim7 act5 brotherhood5
 barack go9
 baran dav28 system10 his7
 barbara describ17 eight9 california6
 barcla pay19 mone11 bank7 institut5
 barcod speed12 fast9 gain7 compar7 method6
 bargain compens12 whil9 whos8 high6
 bark nois8 fact6
 barle farm8
 barnstapl budget17 over16 overrun10 overspend5 blow5
 baron whom10 secur9 plan8 south8 learn7
 barr gat24 control7 bring6
 barrel highest7 oil7 contain7 tag6
 barrist meet20 counsel9
 baseboard plast12 bedroom8 extent6 exact6 sect6
 basel call23 goe9 rhin8
 baselin bas22 much13
 basic compan8 ten5
 basil dry13 upcom8 gather6 fresh6
 basin rac6
 basketball forc16 behind16 leagu9
 bat alread20 pack19 centr10 put10
 bath loc5
 bathroom includ6 hous6
 bathymetric depth14 between5
 batten wat16 through7 fast5
 batter pow7
 battl win7 attack5 lak5
 bawdse tir14 pink14 flow8 flash6
 bayswat mone6
 bbc port11 bod8 back5
 bcb current12 limit11 ref6 numb6
 bdo buf18 touch7 hasn6 valid6 sur6
 beach california10 nam9 term9 reg9
 beacon long7
 bead hing12 fault8 biggest6 lie6 widespread6
 beam real5
 bear pay25 cost8 bill8 part7 responsibl5
 beat comb37 row22
 beatt unit9 staf5 memb5
 beaumont patent10 restrict8 valid8 financ7 penalt7
 becam becom22 year14 nam5
 becaus reason21 didn17 caus11 miss10
 becom anyth11 happen9 secur8 whol6
 bed complet8
 bedau typ8 usual7
 bedford cut13 rout10 lead8 tweak8 twent8
 bedfordshir grant8 hing6 databas6 risk5 aren5
 bedfordshirec link7 slow7 forward7 submiss7 paperwork6
 bedroom hous11 propert6 find6 room5
 bedsid medic9 wait9 equip7 ship7 panel7
 bedtim long10 sta9 hom9 night8 till7
 beech address5 liv5
 beechnut courtyard17 finalis7 garden6 fill6 squar6
 befor must10
 begin start58 dat6
 behalf inspect10 carr8 visit7 out7 look7
 behav sta14 juvenil8 develop7 act6
 behavior dog11 deem9 topic9 occur7 suppos6
 behaviour saf6 way6 act5
 behind lat8 dela7
 beij cit20 cent14 school9 reach9 loc6
 belfast discuss6 plac6
 belgian primar10 provis6 heritag6
 belgium tim9 sign7 slot6 pap6 storag5
 belief think8 typ7 requir6 degre5 toward5
 believ think22
 bell hadn5
 bellam sid6
 belmont fil7 view7
 belong english15 sue14 abroad12 law11 appl6
 below low13 drop6 level5 target5
 belt fix10 mov8 slip8
 ben befor14 thos8 middl6 saf6 becom6
 bench present9 besid9 collect8 ceramic6
 benchmark achiev14 enough8 measur7
 beneath block14 und12 sit8 row7 seat6
 beneden transl11
 benefic hous14 wif13 transfer8 main6
 beneficiar mone11 receiv7
 benefit purpos6
 benjamin purpos13 larg8 disobedient7 current6
 bent xuz18 exact10 fifteenth5
 bentazon upd9 chemic8 quart7 past7 guy7
 benz befor8 handov6 xqk5
 bequeath mone14 receiv12 est7 benefit6 rest6
 bequest els10 inheritanc7
 bereav ahead10 sad6 thi6 los6 whom5
 bergholt plough19 servic12 doubl5
 berkshir shar13 percentag13 stuf5
 berlin cit11
 bernardino riversid8 southern6
 bero mnemiops11 sea10 black9
 beroid cydippid15 controll7 eat6 typical5 born5
 berrington deliver8 pritchard8 issu7 send6
 berth deckhand7 dock6 seventh6 filt6
 berwick caus6 upon5
 bespok project19 pric14 contractor5
 best remain8 common6
 bet next11 team11 keep7 round5
 beta revenu6 becaus5
 betra think12 nav10 mean10 call9 bas9
 bett believ7 couldn5
 between dur9 man8
 beverag hasn15 yet14 vendor14 extens8 verif7
 beverle crash11 apr9 going7 everyth5 outag5
 beyond lat16 penalt8 extra8 past7 much6
 bhutto zia10 haq10 go9 palestin6
 biannu year11 return6 elphick6 anoth6 twelv6
 biannual often10 six8 twic8 year8 month6
 bibl eulog11 lead7 tribut5 speak5 requir5
 bic pen12 glu9 enter6 stick6
 bicest concret15 support9 first8
 bicknoll unexplain6 develop5
 bicycl permit17 chang9 open6 takeawa6 fil6
 bid applic8 propos8
 big not14 low8 upp8
 biggest run13 largest10 transl7 english7 notabl7
 bij nam15 reg5
 bilaterian less20 group12
 bilingu caus15 branch8 french8 offic7 didn6
 billabl switch19 packet15 characteriz13 circuit8
 bim build14 digit10 design10 model8
 binar distinct9 discover9 greatest9 way8 exact8
 bind becom6 effectiv6
 biocar siz5 southern5 topic5 disinfectant5 skin5
 bioclean shortfall12 chemic7 volum7 applic7
 biodegradabl eco24 friend18
 biodiesel week8 milk8 fyld8 raw7 valle6
 biodivers kilomet15 amount13 rainforest13 reg8
 biofuel fuel18 los6 renewabl6
 biogeochemic level11 content8 produc8 cycl7 plac5
 biogrowth sampl12 replac9 mone7 suppos7 cash5
 biohazard cloth9 touch6
 biolog revis10 port6 apr6
 biologic mak25 academic23 specific8
 biomass feed6 fertiliz6
 biomater safet16 medic14 devic9 standard7 expert6
 biometric access15 fingerprint8 method6
 biospher planet27 oxygen25
 birchall compan10 sign7
 bird man10 tot8 discover7 mak5 ceramic5
 birmingham through9 batch7
 birth spend11 plac8 lil8 goe7 suit6
 birthda mone17 turn9 doe6 receiv6
 biscuit upgrad14 rout13 pap8 front5 enjo5
 bishop coast9 tim8 project7
 bit tool8 show7
 bittern sam18 unchang9 sta8 beer7
 biweek often17 frequenc11 used6
 black plagu46 man5
 blackburn weigh13 chicken10 deliver8 ship6 depot5
 blackout light7 sudden6 dark6 root5
 blad slic6 go6 sheet5
 blam black6
 blank gap14
 blaz los14 mistaken5
 blc bank9 ref9 use8 fifteenth7 label7
 bld used8 fil8 pemberton7 plastic7 system6
 bleach strength14 strong10
 bleed ink12 cop10 run7
 blend mix6 kestrel5 batch5
 bletchle leav10 availabl10 remain8 dai8 recent6
 blind miss15 instead7 sight7 clean6 old6
 blister wetness13 bad8 current8 sheet7 oth6
 blizzak tyr50 wint8
 bloc styl22 construct9 process7 structur5
 blockad against15 learn7 franc6 caus6
 blockag wrong9 clog7
 blood result7
 bloom latest9 stuf8 lin5 channel5
 blow deadlin10 numb10 assign5 wing5 mater5
 blown piec13 need9 approv8
 blu hilux8 alt5 modif5
 blueberr holida8 few8 edit8 deliv8 spec8
 blueprint help15 consequenc11 dela8 don8 submit5
 blum typ14 exampl13 broad11 both9 describ9
 blur effect8 balanc8 her7 wrong7 los6
 blyth epd11
 bms softwar13 seven7 comput7 control6 warehous5
 bmw car17 larg7 black7 coolant6
 boardroom board17 meet14 room7 fourteenth6
 boat vessel7
 bod typ6
 boe drop7 hazardou7 reach7 cargo7
 bog wheel19 cost13 recondition11
 boil work5
 bolst marchett18 leon18 mrs16 let11 strengthen9
 bolster driv9 grow9 increas9 factor9 affect9
 bolt april7 structur6 onlin6 wrong6
 bomb doing10 complet9 reflect8 invent6 prais6
 bon bingen12 leg9 treat7
 bond executor9
 bonn percentag15 transport14 ton8 ris7 spend7
 bonu extra7
 bonus bonu22 extra8 actual8
 bookcas pin11 shelv5 sinc5 task5
 bookkeep rol17 kirst9 book6 add5
 boolean assoc20 exampl20 rest7 characteriz5
 boom unit10 remain8
 boost denim9
 boot tim7 exact6
 bootham meet18 board10 loc6 discuss6
 boq drain11 cost9 don7 list6 addit6
 bor load10 spec6 ship5 though5
 bord oversea6 pickup5
 bordeaux rioja10 list9 win6 verif6 ledg5
 border toda15 doe6
 borehol soil11 stabiliz8 ground7
 born pay37 cost7 birthda6
 borosilic screen8 heat8 temperatur6 glass6
 borough approv20 fund14 amount8 extra5
 bosch setup8 cov8 guarante7 stand5 guaranteed5
 boson exchang8
 bostik clean6 right5
 bostock person8
 boston individu10 nam9 join8
 both must9 agre9 sid5
 bottleneck miss10 norm8 slow8 timelin7 backup6
 bottom watch8 execut8 offic7 main7 seriou6
 boulevard exampl10 area8 kind6
 boulton add17 design8 atmospher8 whos8 addit7
 bouquet flow33 bunch14 different9 charg7
 boutiqu glass12 ship8 garden6
 bow long16 restart7 minut6 recover5 dur5
 bowl ceramic23 includ11 liv11 club6
 bowness near10 dur8 arrang8 incident6
 boy through11 pla11 cloth8 dress8 last6
 boyl mayow18 perform12 research12 exper9 show5
 bpn bank9 ref9 use8 fifteenth7 label7
 bpr insur14 firm6 intern6 use5
 bqm still8 unload7
 bra key11 devic7
 brac unstabl10 health6 insufficient5
 bracket dur13 light6 part6
 brain memb7 emigr7 los7 key7 primar7
 brak car9 servic7
 brambleandson forward14 upd9 responsibl7 via7 compan7
 brand includ7
 brandenburg gener7 receiv6
 brass old10 over7
 brazil find9 rank6 product6 colon5
 brazilian brazil13 tip11 rat9 oth7 factor6
 breach break6
 bread sandwich5
 breakdown includ8 detail8
 breakfast doe13 frida7 monda7 without7 morn5
 breast chicken10
 breath condit17 oxygen5
 breed program14 join5
 bressingham rap6 oilseed6 well5 prep5 arrang5
 brew job9 brewer6 row5
 brewer monitor7 near7 perform5
 breydon lyn10 reach9 receipt9 within7 compost5
 brick suppl12 far6
 brickwork build9 group8 wall5
 bridg behind7 devic6
 bridgend third5 refus5 cancel5
 bridgeston match12 wint10 eighteenth6 wheel5
 bridgwat mov16 post10 shift9 reduct8 sav7
 bridport expens9 cours7 declar6 workplac6 outla6
 brief talk10
 brig revalid20 corridor12 upgrad8 llc7 soon5
 bright damp10 build10 moistur7 anywher7
 brightness perform15 visit15 screen6
 brightpath anyth10 start7 responsibl7
 brightstart laptop11 correct10 failur5
 bring meet8
 brioch bun10 custom7
 bristol ferreira6 lat6
 bristoldist alternator8 wasn7 test6 alt6 fail6
 briton celeron23 respons14
 brittl shap14 bad14 bathroom14 problem7
 brixton six10 ord5
 broad consecutiv12 prejudic10 glob7
 broadband utilit14 annual12 nam9 sky7 emlyn6
 broadcast morn6 kingdom6
 broadland heat11 unit11 mark9 reach9 latest7
 brok emergenc12 contact10 business8 purpos6 permit6
 brokerag fiv15 ten8 agenc8 gross8 thousand7
 bronchit illness13 start13 begin7 sick7 her5
 brook extra10 daniel9 cert7 spec7 qualific5
 brooksid ninth15 senior7 construct7 exact7 effect7
 broom bank19 expect12 get11 receiv9 giv5
 brough individu8 often6
 brown packag11 isn9 affect8 quant7 print6
 brownle compan14 public13 toward10 argu7 target5
 bruis portsmouth14 occur6 sess5
 bryant lead10 centur10 still10 back8 financ5
 bryn amina22 bellam15 beth13 recit12
 bryntir resident12
 bsb thos8 accessibl8 transport6 thi6 kind6
 bsi qual8 official6 lock6 stop5
 bst truck13 full8 near7 hold5
 btec room13 round7 lad7 fault7 inspect6
 bubbl westcountr6 bound6
 bubonic plagu24 think11 spread7
 bucket depth10 plot7 hand7 near7 stick5
 buckl complain18 way13 deep10 ful8
 bud snap8 hit7 grow5 help5
 buddhism relig43
 buddhist rel9
 budget spend11 much10 cost9
 buf protect9 construct5
 bug error7 flaw6
 buidh gnss11 downtim8 long7 sta7
 buildco nois13 reduc6 eleventh6 mater6
 buildup system9
 bulb chang11 lamp8 task7 fift7 condit6
 bulg wheel10 front10 below6 shap6 silv6
 bulk big11 larg7 ten6
 bull grievanc34 rais13 complain10 unhapp6
 bulletin hour16 quit7 unpaid7 awa6 walk6
 bump fix19 safet7 current6 next6
 bunbur vanish6 eleven6 fort6 ten6 thirt6
 buo flo10 newslet8 devic5 mail5
 buoyanc absent8 displa8 distinct8 characteristic7 consider6
 bur funer20 plac7
 burbank airport9 busiest8 determin7 metric7 bus6
 burden connect7 between6 step6 match5
 bureau represent13 shar11 think10 issu10 becaus6
 bureaucrac govern13 resourc12 natur12 kubla8
 bureaucratic sometim14 permiss14 typ10 govern7 compromis6
 burn injur13 hurt10 sustain7
 bursar gather8 tot8 max6 collect5
 burst pip10 flood7 leak5
 bus see9 doe6
 bush doing7 project7
 business aft9 long7 must5
 button alarm25 respons7
 bwc statu13 recheck8 mobil7 trail7 fly5
 byod own11 phon11 bring9 task6 tablet6
 bystand group11 victim11 way8 use6
 byzantin loc23 robert9 ruin7 plan6
 cabinet cupboard6
 cabinetr mak10 add8
 cabl wir12
 cach calendar10 onlin9 los8
 cad design22 blueprint7
 caernarfon gwyned11 task6 reg6
 caf pric7
 cairnwood llandwrog13 manag9 pre7 recent7 prior7
 cala less12 cut11 becaus8 pennywell6 percent6
 calcium chemic13 part11 oth6
 calcul interest12 much10
 caleb custod16 car12 leg7 joint6 responsibl6
 caledonia winch14 burn8 failur7 ship6 overh6
 caledonian product21 specific10 someth10 thos8 lead7
 calendar man16 month16 often8
 calibr machin8 measur6
 california nam18 southern9 oth8
 californio liv10 els8 countr7
 calip ktb14 unit8 glc6
 caliph islamic17 stat12 transl7 english7
 calla lil15 spec7
 calm begin15 confirm14 tru8 condit8 verif7
 calvinist european15 religiou9 affil9 feel5
 cam winch17 jam12 wear8 fourth6 mechanism6
 cambrian find37 fossil18 ago7
 cambridg school18 surve10 revis8 behind5 user5
 camp sum7
 campa access15 keep11 activ9 cost7 fee6
 campaign onlin6 push5 promot5
 campbell area15 deep9 workspac9 lunch9 frequenc9
 campu next11 derbyshir7
 campus riv16 join5
 can hous8 liv6
 canada bord6 across6 medicin6
 canadian alumn10 call5
 canaliz rhin25 delimit15 delta6
 canc get9 going8 much8
 cancel pull5
 cancell cancel23
 candid unhapp12 window10
 candl go7 incident7 dur6
 canin urinar15 per11 kilo8 diet7 dog6
 canist pric7 cylind6 thi6
 cannab reason16 recogniz14 main13
 cannot befor17
 canon stok15 near9 countr7 riv7 employe7
 canop tre9
 canteen drop9 tim9 gat6 attend6
 canton oth27 separ10 between9 switzerland8
 canyon via13 grand6 direct5 sequenc5
 cap maximum16 max11 limit10
 capabilit approach12 rel10 aer6 lower6
 capabl going14 caus9 dai9 sign6
 capac earn11
 capita accord11 tru9 gps7
 capitalis guid7 point7 assess7 thre6 thing6
 capitalism imperialism24 accord10 polic6
 capitalist labor9 earn7 substitut7 term7 impact6
 capsul insid9 serv6
 captain good10 she7 step6 old6 sid6
 captiv roll8 least7 seek7 offic6
 captur scan7 process6
 caravan consider6 procedur6 link6 dangerou6 involv5
 carbohydr diabetic15 greatest6 blood5
 carbon test8 check7
 card spend6
 cardboard greenleaf22 owed8 poor7 evidenc6 achiev6
 cardhold spend13 buy9 spec8 quick8 sum6
 cardif failur7 level6 kind6 mark6
 cardio slot9 timefram9 gear8 window7 past7
 careful accept21 his7
 caregiv both18 read7 his7 stat5
 carelin tot16 man8 transf7 help7 handl6
 carepath data11 fil6 health6 leak6 shouldn6
 caretak build9 tim6 suppl5
 cargo van10 fpe10 onto6 twent6 boe6
 caribbean each18 land11 remain10 upon9 year5
 carl claim11 commerc8 exper7 use7 oxygen5
 carlo typ9 primal7 modern7 anoth6 go6
 carnarvon cover9 hir8 und7 bus7 big6
 carnot mean22 turbin12 occur10 term7 condens7
 carolin lead14 establish12 rebuilt10 florida9 loc5
 carolina near20 cit16 southern11 settl6
 carpet hous12 handov11
 carr man13
 carriag defectiv14 return7 hook7
 carrot grow20 tenant14 husband7
 cart blanket12 order8 clean8
 carton man10 becaus6
 cartridg print39 ink9 part5
 carv lon21 stroud11 suppos10
 cas numb14 claim11 far5
 cascad network8 again7 outag6
 cash much10 mone10 amount5
 cast resolut9 vot8 enough6 pass6
 castl without11 wasn9 remov5
 casu classroom7 cod7 centr7 front7 doing6
 cat diabet8
 catalogo rio8 catalogu7 museum7 book6
 catalogu manufactur7 exist7 societ7
 catch level7
 categor level17 seriou6 failur5
 cater food16
 cathedr per10 testator10 addition9 secur9 requir8
 catholic relig14 group12 franc9
 catholicism relig23 king10 besid9 islam9 edict5
 cattl reg12 cent8 fact6 livestock5
 caught hand8
 caus dela10
 cav system13 set12 part10 class6 oth5
 caveat fil8
 caversham morn12 eighteen6 second5 around5 suppl5
 caviar menu12
 cbd last11 see9 go9 know6 onl6
 ccl floor8 identif8 his8 second8 exact8
 cctv camera15 video6
 cdp deck20 floor12 outdoor7 board7 shelf7
 ceas stop57 continu7 end6 using5
 ced britain14 florida10 gain8 land5
 cefn loud10
 celebr thank24 recognit14 kind8 form5
 celest constant14 valu12 univers11
 cellular main22 lif7 switch5
 celsiu thre19 point10 four9 fridg9
 celtic els11 north8 territor7 origin7 west6
 cement kind18 gift6 used5
 cemeter year11 period9 gas8 bur8 electric7
 censu accord12 rank6
 cent man9 rat8 much7 percentag6
 center cent12 major11
 centimetr lin13 onto8 sam7 bas7 boundar7
 centrelin wall14 thick9 joint9 old7 kenj7
 centrifug spin18 fast6 lab6 typical6 proper5
 centro area9 least6 popul6 touch6
 centur typ11
 ceo specific11 rol10 period10 dur9
 cer man8 attend5
 ceramic item20 behind10 includ6
 cerebr patient8 sever7 strok7 caus5
 ceremon com11 get8 fac6
 cern new11 cwmcarn9
 cerrig hous23 propert10 person9
 cert certific9 man7 use6
 certain form10 group8 obtain5 need5
 certaint lend28 off8
 certif approv14 offic5
 certific docu10
 cess complianc10 continu10 non10 stop10 official7
 cfu germ20 count18 high9 sampl6 bacteria5
 chain send26 email19 writ8
 chainsaw hour10 burn6
 chairman rol16
 chairperson chair11 record6 group6 run6
 chalford westerleigh11 rout6 shift5
 chalk visibl14 clear9 mark9 peg7 old6
 chamb meet29
 champagn flut14 man9 glass9
 championship polonia23 prior9
 chancer show14 prob9 resolv7
 chang upd9
 changelog reboot16 firmwar11 restart9 appl6
 changeov ninth13 oversaw13 procedur8 shift7
 chap mone9 detail7 arriv6
 chapel soon11 die11 church10 specific9 fix7
 chapt legal8 rol8 leav8 oversea5 abroad5
 char giv10
 charact password18 rul13 symbol9 strong8 kind7
 characteristic down20
 characteriz switch10 packet8 styl6 use6 glob5
 chard mark8 stationar7 cours5 recover5 stick5
 charg fee13
 chargeback refund11
 charitabl wreath10 wanda9 oka9 wasn8 toward7
 charl featur6
 chart add7 bit6
 charter valu16 out14 carr13 expert8 visit8
 chas yet16 do11 unhapp8 availabil8 follow8
 chat man21 much15 dat7
 chattel cov8 furnitur8 room7 sta6 detail5
 cheap job21 way12 suppos11 specific10 proper5
 checkin win12 down12 app9 phon8 still7
 checklist check9 set8 form6
 checkout machin8 going6
 checkpoint fifteen12 minut9 quart8 hold8
 checksum sav9 new9 kind8
 chees tart26 hundr5 spec5 fiv5
 chef cook13 coordinator8 run7 food6 link6
 chell key15 must10 togeth8 big8 sort7
 chellington rel7 recipient7 provid7 use7 ful7
 cheltenham aft6 backup5 contact5
 chemic leak5
 chemist manag9 use9
 chen integ14 writ13 stat9
 chequ pay14
 cherr consol19 mic13 responsibl10 arrang9 replac7
 cheshir heart9 affect9 isn9 thea8 overview8
 chest accept7 meal6 liv5
 chesterfield nearb17 visit8 carr8 find8 expect7
 chestnut used20 hors7 comparabl6
 chevrolet typ20 car7 buy7 build6
 chew group11 promot8 mid7 interact7 thirt7
 chf request10 reason9 manag6 submit6
 chi charg11 retail11 schem8 reg8 overse8
 chicago univers64 nam8
 chicken man23 breast7
 chief tak12
 child kid9
 childcar emlyn7 moth5
 childmind moth14 car7
 chill cool18 unit8
 chilton crash10 stop9 comput7 cover7 financ5
 chimne wrong6 week6 right5 defect5
 china yuan14 dynast9
 chines malaysia7 china6 yuan5
 chip surve9 cold7 six6 stop5
 chippenham compan7 address5 employe5
 chiseldon firth16 focu5 area5
 chiv donna14 specialist13 client10 cost7 repair6
 chlorid sew20 loc16 go8
 chlorpyrifo pesticid16 chemic13 crop13 tre6 land6
 choir rehears15 mov5
 chopin born20 warsaw12 year11 host5
 choudhr involv19 valu18
 chp procedur9 absenc9 identif8 cod7 oven7
 christ bent18 down9 help8
 christian call8 sol6 focus6 cre6 uplift6
 christma gift17 woman8 fair7
 christoph describ7 accord7 invest6 add6 europ6
 chromium paus6
 chronic gener17 condit12 figur6 first5
 chronolog much26 long10 happen5 issu5
 chronologic sid19 oth17 detail10 soon8
 chrysl car22 market10 siz7 compan6 american6
 chrysotil mater8 insul7 percentag7 dangerou7 inspect6
 chs bank17 thi8 let7 mat6 cod6
 church row14 address9
 churchyard bod18 church11 grav8 going5 go5
 chut hop8 jam8
 cie past19 reason14 batch13 exam10 stud8
 cilia ctenophora43 call11
 ciliar row20 control18
 cinema bid5 specifical5
 cinntrack error14 data14
 circuit electric13 switch9 break8 component7
 circul send19 must9 draft8 deadlin7 read7
 circular cut17 new8 paperwork6 except5
 circumstanc happen8 hurt5 day5
 cis shona17 august11 modul6 middl6 recognis6
 cisco network11 servic5
 cit reason15 behind5
 citadel treat15 sign14 lay5
 citizen constitution6 group6
 citric flush11 manufactur7 funct6 serv6 ever5
 civic venu8 equip7 use6 loc6 leg5
 civil disobedienc24
 civilian pledg6 hik6
 civiliz geoglyph14 along12 period9 hemispher5
 cjeu judic22 influenc10 factor10
 cla plan16 blueprint14 design10 new6
 clad week7 releas6 build5
 claimant claim10
 clair tilt20 pend12 wheelchair9 miss7 funct6
 clamp equip14 devic14 tool5
 clan fam11 dynast8 tran8 nam5
 clar faq10 automatical7
 clara her8
 claret disrupt5
 clarif detail8 shar5
 clarific man26 approv8
 clarityrisk redclif11 logistic11 auditor11 complet8 recent7
 clark wed10 trail6 coupl6 marr6 actu6
 clash morn10 ear10 box6
 class serv8 arriv6
 classic tot19
 classif breach6
 classific typ8 label8 categor6 websit6 level6
 classroom sam13 class10 multipl7 sever7
 claud design8 author7 content7 schedul7 gain6
 claus doe26 must17 pay7 happen7
 claw strict8 limit8 app8 restrict8 actual6
 clb cod7 referenc7 thi6 bank6
 cleanflow badg11 termin6
 cleanpro alert11 issu9 breach7 twelfth5 break5
 cleansweep greensit8 non7 reliabil7 different7 switch7
 cleanswept claus13 clean10 breach5
 cleanup duct9 near7 debr6 serv6
 clear pay8
 clearanc clear22 area6
 clearv verid11 payroll10 month9 cost5
 clerg bill16 foot8 pric7 funer6
 clergyman priestle8
 cleric fourth13 init9 do8 result5 final5
 clerk approv6 due5 boss5
 clev wid14 nam10 term7
 click disappear6 promotion6 rid6 smooth6 websit6
 client call8
 clientservic rolan13 regard11 subject6 detail6
 clif rop9 climb9 gear8 current7 availabl7
 clifton open17 through10 clos8 offic7
 clim ipc15
 climb pain10 ago9 reason7 voic5 phon5
 clinic medic12 patient11
 clinician thing12 break10 task8 doubl7 fix6
 clinton president12 law10 act8 impos8 nam7
 clip video9 almost6 achiev5 addit5 contact5
 clm numb14 referenc10 assign9 form9 demand8
 cloakroom memor11 alon9 sued5 potential5
 clock short6 length6
 clog roof8 wrong6
 clorox pric12 thos9 pack8 box8 thre7
 closest apart19 far12 propert8
 closur clos24 shut12
 cloth twent8 hundr7
 cloud system14 digit7
 cloudgov asid8 school7 platform7 fisc7 period7
 cloudpivot month12 verid11 each8 payroll7
 cloudshield old13 thre11 month6
 cloudsync reboot16 technic8 fail6 sta6
 clp bill7 fail7
 clt sect7 discuss6 institut5
 club group5
 clubhous main13 train8
 clust start11 audit9 secur7 dat7 doing5
 cmc grip25 equip8 accept5
 cmm penmer16 without10 latest10 stop8 specific6
 cnc machin24
 cnidarian group22 ctenophora8 classif6 labell6
 coach bus18 vehicl6
 coal result11 author6
 coalit ris12 fis11 oppos7 assemb7
 coast und5
 coastlin new28 caus6
 coat test6
 cobbl forecourt16
 cobham solut11
 cod used7 numb6
 codebas even13 thi9 ignor8 though8 problem6
 codicil executor19 doe10
 coffin funer17 bur12 eight6 promis6 thousand5
 cogitar correct8 adjust7 add5
 cohort signatur15 train9 phas7 exact6 partnership5
 coil extra16 zon9 roll9 per5
 coin add11 result11 recogniz5
 coincid man9 couldn7 miss6 afar6
 col bacteria12 handl7
 colchest design10 heat6 consent5 licenc5
 cold refriger5
 coldharbour dispatch7
 colin check16 extinguish14 next5
 coll agre25 soon15 do10
 collabor reason11 imran10 togeth6
 collaborativ shar15 workspac9 big8 spac8 siz6
 collaps accident11 incident8 payout8 happen5
 collater fil24 leon13 wrong10 recruit6
 colleagu his11 beyond9 giv7 suf5
 collect pick17 tak7
 collectiv coordinator16 togeth11 call10 performanc6 deliv5
 collector memor15 devic10 card7 new6 standard6
 collis numb27 log16 polic13 und7 crash6
 colloblast captur23 use18 pre12 anim10
 cologn through18 tim7
 colombia find15 basin7 nat7
 colon french6
 colonialism stat11 expans6 view6 typ5
 colonist factor8 surviv8 feel8 difficult7
 coloniz usual10 administer10 skin9 color9 languag8
 color lack10 secret8 crimson7 bright5
 colorect giv15 claimant14 old7
 colour post13 reprint7 festiv6
 colourfastness man10 tot6
 column cost12 yard5
 colwyn moth19 put12 lay7 common7 pot7
 com email11
 combin hear7 last6
 combust typ8 along6
 combustibl qual12 ele11 process10 burn7
 comedian gradu11 inc6 go5
 command clos8 tak7 ord5
 commenc start57 begin11 doe7
 commend mateo24
 commerc offic11 und8
 commercial motorhom13 try6 evidenc6 business6 cut6
 commingl mone10 lad9 idea7 look6
 commit promis11
 committe meet9
 commodit reason12 receiv9 mean8 start8 usual7
 common shar13
 commonwealth kingdom20 capit14 ref10 doesn5
 commun project8
 communic messag11 talk8
 communist bring11 lif10 soviet7 exampl7 warsaw6
 communit larg12
 commut push13 behind9 factor6 per6 wellb6
 commutativ appl16 ele9 anoth8 subtract6
 comp rul22 follow14 safet8 meet5
 compact look6
 compar much8 cost6
 comparabl valu25 bas9 recent7 propert6
 comparativ valu11 includ10 recent9 high8 comparabl7
 comparison valu18 high7 pric6 paula6
 compart unsecur12 box7 storag6 theft6 vanish6
 compassion fam12 off6 funer6 leav5
 compatibil push6 result6 act5
 compatibl field9 tetbur9 skip6
 compens amount9 ask9 mone7 much6 sum6
 compensator eighth11 purpos11 ahead8 twent7 giv6
 compet sta15 awa8 restrict6
 competenc success6 through6 standard5 abil5 percentag5
 competent rul11 rol8
 competit claus9 client9 going7 area5
 competitiv unregister6 join5
 competitor thea10 novak10 attract10 compet10 promis9
 compil prepar13 read12 togeth5 report5 gather5
 compl meet10 numb7 fit5
 complain problem24 custom14 complaint6 troubl6 spot6
 complainant mark15 finish10 concern6 real5 form5
 complaint complain10
 complet finish16 do7
 complex problem8 used5
 complianc rul18 check7
 compliant rul14 meet6
 complic air6 hazard6 qual6
 component part43 break5
 compos bod11 part8 mak6
 composit lab9 someth6 through6
 compost mater9 confirm6 recipient6 accept6 southern5
 compostabl suppl12 access9 minut7 norm6 crash6
 compound build7 interest6 calcul5
 comprehensiv good8 due7 content7
 compress siz11 per6
 compressor air15 big9 next6
 compris tot29 includ21 much9
 compromis dur14 fix6 incident5
 compulsor present13 school10 instruct9 primar9 articl6
 comput frequent5
 computation problem11 complex10 measur6 common6
 con heav18 branch11 posit8 rais8 vehicl5
 conced stat12 big12 advoc6 unit5 whos5
 concentr percentag7
 concentrator machin16 oxygen16 devic13
 concern issu17 worr13
 concert seek15 typ13
 concess negot8 bring8 down7 fin6 cut6
 concis aisha15 ronan15 emplo8 break8 tell8
 conclud expert8 finish8 find6 valu5
 conclus aft12 cas7
 conclusiv ask10 know7 ful7 reliabl7 anytim7
 concurrent over12 due9 worth8 begin8 sam8
 concuss her13 absenc10 she8 tim7
 cond batch7 address7 prevent6 not5
 condens steam9
 condit doe9 must5 happen5
 condition far13 much7 condit6 spend6
 conduct check18 do10 carr8 out8
 conduit pip20
 confeder battl9 win7 mark5
 confer unless18 act11 eith7 sta5
 conferenc meet24 gather7 hold6 discuss5
 confidenc secrec25 long12 quiet8 his6 sta5
 confident claus9 inform8 keep7
 confidential secret19 keep15 confident7
 config setup12 configur5
 configur system8 old6 setup5
 confin still15 farrukh9 work8 through8
 confir batch10 unaccount9 traine7 signatur7 latest6
 conflict caus14 clash9
 conform govern8 meet5 guidelin5 app5
 conformanc und12 pull11 guarante6 order6 match6
 confront prior16 return10 rest10 occup8 unit6
 confucian follow14 temur9 tugh9 govern8
 confus correct9 error8 daught7 mum5 outd5
 congest fram13 greenwa10 versu5 previou5 opt5
 congreg huguenot19 world14 new10 cit7
 congress importanc7 text5 foundation5
 conjectur hold20
 conjunct list13 walk7 comput7 everyth7 thre6
 connectiv network24
 connector component8 serv5
 connor person6
 conquer control8 hast8 proclam5
 conquest conquer26 control18
 conscienc choos10 disobedienc8 specific8 against8
 consecutiv row13 straight8 thre6
 consensu council12 often9 whos7 aren5 ensur5
 consent must17 doe8 need6
 consequenc must8 giv7 document6 back6 failur5
 consequent cover8 sort7 financ6 damag5
 conserv preserv12 group6 old6
 conservativ onl7
 conservator promis6 know6
 conset actual15 height13 high6 tall6
 consid look8 decid6 rep6
 consider accept6 think5
 considerab especial11 gener7 fasten7 success7 politic5
 considerabl condit13 provid10 discharg9 notabl6 era6
 consign ship23 deliver15 good7 box7 arriv7
 consist mak11 decid8 sit7 choos7 man6
 consistenc match13 pap7 doc7
 consistent doe13
 consol desk6 operator6
 consolid caus10 expect8 hand7
 consortium plan10 docu7 writ6 fridg6 author6
 constanc lak19 rhin17
 constant mot8
 constituenc numb12 tall7 addit6
 constituent find14 port12 thing12 entit7
 constitut count30 miss7
 constitution typ9 lisbon8
 constrain produc12 heard6 don6 non5
 constraint decis10 few9 lead6
 constru system10 interpret9 nat9 countr7
 construct build25
 consult involv6 talk5
 consultanc munderhill14 leav6 day5
 consultant her9 injur7 she6
 consum mak5
 consumabl hawthorn9 bit7 suppl6 piec6 still5
 consumpt use31 fuel11 burn8
 contact instruct7 call7 reach7
 contactless method13 way13 use11 enabl7 typ6
 contain man12
 contamin batch14
 contd transport10 still9 netsaf7 within5 contractor5
 contemporar current10 instead9 indic6 victim6 though6
 contend argu9 think7 enough5 flaw5
 contest challeng14 amount6
 context using8 approv8 instead6 und6
 continent typ11 set9 destro6 australia6
 contingenc backup9 emergenc9 fund7 budget7
 contingent condit13 much7 condition6
 continu doe19 last9 long8
 continuou half10 four6
 continuous long26 run10 defect5
 contract agre8
 contractor work11
 contractu charg8 mone8 much6
 contractual machin16 meet12 judg7 defenc6 wasn6
 contradict becaus9 lead9 discount9 saf7 sum6
 contrar pass11 compan7 react6 act6 tak6
 contrast result17 characteriz10
 contraven know11 unpatch8 specif7 flaw6 vulnerabil6
 contravent doesn17 buy9 kaczmarek5
 contribut much6
 contributor crash6 contribut6 second6 involv6 hasn6
 control access12 entr12 system7
 controll check8 again8 over5
 controvers feb16 primar10 highwa10 kind10 build9
 contus injur9 arm8 seriou7 his6 fall6
 conve don25 loc19 siz7
 convect oven29 product5 alread5
 conven meet24 call19 between5
 convenienc pump9 fill9 list9 tabl8 recov6
 convent fold13 right8 hold5
 convention without12 replac11 exampl11 rotar10
 convers work7 dur5
 convert becam11 convers9 look7 know6 form5
 conveyanc transfer11 own10 sell8 split5 est5
 conveyor belt39 mov11
 convict mov24 eliot17 toward9
 cook kitchen42 job7 his5
 coolant cool10 vehicl7 wrong7 fail6 servic6
 cooldown past11 full10 run6 depart6
 coop account11 his6 energ6
 cooper isn9 shortag6 clean6 still5 app5
 cooperativ wet16 level10 throw9 wat8 percentag8
 coordin handl8 charg6 person6
 coordinator person22 charg10
 cop docu14 send13 must8
 copepod eat14 larg11 find5
 copperfieldto approv11 toy10 suppl9 green9 light8
 copyright cop19 demand13 doesn9 stop8
 cor count6 usu6
 corb suppos10 distributor7 hell7 pack7 sell7
 corbridg vanish18 see13 last8 sight6 feed6
 cordless wrench13 pow10 batter7 swap5
 cork irish26 larg10 town10 whom9
 corn find16 wrong7 problem7 caus6
 cornwall min12 collect8
 corobond nail22 man16 dalesid6
 corolla worth9 level7 possess7 combin7 belong7
 corpor prov9 writ9
 correct fix29 error11 wrong5
 correctiv fix36 issu5
 correl statu8 thre7
 correspond prescript14 bound9 transact8 oblig7 custom6
 correspondenc doe25 want23 client9
 corridor area5
 corrod caus8 mix7
 corros rust17 corrod11 damag8 find6
 corrupt crash11 stop6
 corsham servic8 machin7 affect7 new7 branch6
 cortex patient8 sever7 strok7 caus5
 cortisol monke16 stress13 macaqu12 hormon9
 cosh rul17 field9
 cosmetic defect14 oti13 beyond9 sanja6 lik6
 cost much8
 costa against9 his9 between9 tak8 los8
 costum fabric17 wool14 crimson8 actual5
 cotswold send12
 cottag comr6 tag5
 cotton print12 cop10 ink10 run9 bleed8
 couldn inverness13 fridg8 bod7 again7 surger7
 council loc12 author9
 counsel barrist42 law5
 count cas13 heard8
 counter oth10 respond8 propos6 april6 claimant6
 counteract east8 plot8 observ8 neighbour8 dampness8
 counterfeit believ7 couldn5
 counterof worth9
 counterpart cop22 different7 sam6
 countertop slip7 through6 bring6
 countr compan14 handl9 firm9 bas5
 coup pull14 off11
 cour jump8 spar5
 cours train20
 court cas12 heard6
 courthous plac19 tak13 valid10 thi6 doesn6
 courtroom hear43 plac10 tak6 start6
 courtyard beechnut11 finalis7 garden6 tre6 fill6
 cousin see13 scen7 along6 turn6
 cov cover17
 covenant restrict21 must7
 coventr ship10 ord7
 cover cov23 pay16 includ10 cost6 much5
 coverag insuranc13 protect13 polic7 cover5
 coverright now10 provid10 coverag10 cov10 event8
 cow gain12 part7 conclus6 revolutionar6 control6
 cpr stat24 add9 requir8 bring8 witness7
 cqc healthcar6 success6 handov5
 crab meat27
 crack wrong14 find11 damag6
 crackl vas14
 craft tool12 whil9 using8
 cran used6
 crank occur21 piston8 rel7 anoth6 term6
 crash system11 down5
 crat deliver13 good12 damag7
 creas custom10 harm10 sign9 tot8 show7
 creativ maximum7 whol5
 creator hasn17 releas15 project9 stick9 yet8
 credent login14 access12 detail9
 credit mone7
 creditor debt12 termin6 hasn6 administr6 mrs6
 creditrisk loan15 term9 rework6 request6
 creek mountain16 port12 unit6
 crem cost8 funer7 tenant5 upfront5
 crematorium funer33 est11 responsibl8 full5
 creon antigon16 pla8
 crescent address9 landlord6 full5
 cresswellnorthg link7 slow7 forward7 submiss7 paperwork6
 cretaceou across6 cre5 expans5 grow5 america5
 crew work9
 crimin heard6 join6 togeth6 typ6 rol5
 crimson red11 fabric8 wool7
 cris man8 countr6 accord6 cut6
 crispin repair13
 crist pen22 order9 tot7 twelfth6 plastic6
 criteria doesn5
 critic urgent6 tim6
 criticis back7 blam7 requestor7 bus6 mention6
 criticism criticiz27
 criticiz criticism21 onlin13 articl6
 croatia robert7 displa7 item6 back6 sort6
 crop test12 wrong8 result6
 cross end7
 crossclim tyr14 branch10 storag7
 crowd due13 firm9 until9 staf8 follow8
 crown tak11 plac11 hear6
 cruc important27 aspect15 achiev9 hop9 schedul6
 crud surpris7 giv6
 crumb raw7 bak6
 crusad guy10 europ10 art9
 crush ston13
 crust loav13 throw10 fail7 look6 bread6
 crustacean azov26 sharp5
 csc sit12 work9 sur5
 cse farrukh14 through14 middl8 program7 sess6
 csv attende7 funct7 way6 featur6 sign6
 ctenophor ctenophora7
 ctenophora ctenophor41 doe14 call8
 cto export12 statu10 use7 control5 login5
 cts latest12 doc6 vers6 current5
 cubic volum10 litr5 thousand5
 cubicl anywher10 unattend10 official9 leav8 see6
 cuf injur14 off8 claimant8
 cultiv grow14 clear11 tenant10 used8 industr6
 cultur mak6
 cultural sid11 west7 princip5 group5
 cumberland destin17 target8 fix8 hold8 nam7
 cumbria sign14
 cumbrian allow7 right7 kind6 usu5
 cumbrianbuildingsuppl numb10 subject8 titl7 adjust7 fix6
 cumulativ over11 tot7 twelv6 deficit5
 cup rac15 vessel7 competit7 ent6
 cur fix11 default6
 currenc dollar8 withdraw8 mean8 wood7
 current now12 doe6
 curricular mateo28 do16
 curriculum class13 mater9 learn8 cours7 content5
 curtail administrator14 occupation9 bring8 leaflet6 distribut5
 curtain leav12 behind10 out8 booklet7 deliver6
 curv job7 inequal5
 cust custom11 wrong8
 custod keep14 charg10 onto9 hold7 saf5
 customis includ8 cost7 project7 suppos6
 cutback industr16 surviv13 manag13
 cuthbert school14 far10 prepar9 witness9 ask8
 cutof develop12 earn9 servic8 automatical6 breach5
 cutout fan20 extractor8 malfunct6 ventil6
 cve flaw14 vulnerabil9 unpatch8 open7
 cwmbwrla loud10
 cwmcarn cern8 medicin5
 cyb protect14 secur10 digit7 breach7
 cybersecur secur14 result11 wasn10
 cycl next7 much6 twelfth5
 cyclesprint bik26 bicycl12 bas6 didn6
 cydippid tentacl6
 cylind engin25 pressur7 high6 energiprojekt5
 cypress tre23 eleanor10 far9
 cypru richard13 year10 rul7 ruin6 plan5
 cytokin chemic22 sleep12 releas7
 cytotoxic different18 vers10 exampl9 oth7
 czechoslovakia protest5
 daewo handov16 far8 travell8 pick7
 dai day21 ever7 often6
 daikin sit8 long7
 dair milk16
 dak devic13 acquir12 first11 equip9 pric6
 dal sav34 overall9 vers8 accord8 financ6
 dalcross controll23 turbin12 control7
 dalesid nail35 man9
 dalewa school13 compan5
 dam job12 rol7 statu7 dela6
 damag break9
 damp problem6
 dampen damp16 wet11 wait10 tun8 sit6
 dampness damp18 now8 wrong7 inspect6
 dangerou onlin16 engag6 criticiz6 prescript5
 daniel his15 credent7
 daniell veg8 pric6 produc6 fresh6
 danish cre12 kind11 used11
 danub rhin23 long10 larg8 oth7
 dariu person14 charg5
 dark caus15 affect8 doing6 get5 uneven5
 darl vin7
 darlington hour6 tim6 see6 old5 cop5
 darren world12 termin8 kingdom8 geographic8 countr7
 darwin guildford15 still14 room7 leftov6
 dashboard system10 tool6
 dat doe6
 data inform10 system6
 databas system23 data11
 dataset data19 percentag12 corrupt8 tenant7 inform5
 datsun nam31 product9 toyota7 compact5
 dav hous33 propert14 sell7
 davenport approv8 fact7 read6 mess5
 daw audio12 qualific11 ten5 specifical5
 day long16 tim7
 daylight ring6 part5 mean5 sit5
 daytim sixt8 hundr7 pound7 safet7 util5
 dbs background14 clearanc6
 dcp thi14 man10 traine9 und8 apprentic6
 ddun monitor7 statu6 allow5
 deactiv remov10 stop7 staf6 employe6
 deadlin miss16
 deal complaint22 concern7 feedback5
 dean plac19 fan14 extractor6
 dear open8 miss7 perform7 effectiv7
 deb memb5
 debit pay26 method11
 debr clear8 down5
 debrief talk9 recheck8 review8 situ7 call6
 debt owe11 owed9 much5
 debtor princip16 und7 debt5
 dec still7 area6 year5 suppos5
 deca bad14 porch13 inspector8 jul6
 decad typ17 glob6 acquir5
 decant glass9 bottl7 hand7
 deceas est14 die11 propert5
 decemb dat8 doe8 much6 deadlin6
 decentraliz forc22 air22 thing17 concentr10
 decid soon8 decis6
 decis decid16 mak8
 deck audit8 week6 condit5
 declar dividend23
 declin down10 drop8 happen5 turn5
 decommission loc8 plac7 switch7 shut7 old7
 decompress variou10 such9 surger8 condit6
 decontamin befor10 clean7 train7 protectiv7 gear7
 decor fin11 bit7
 decorativ submit9 piec8 test6
 decre fin11 becom10 finalis10 decis5
 decreas get8 contribut6 skill5
 dedic spec7 routin6
 deduct tak17 mone10
 deductibl kick8 pocket8 much6 amount6 cost6
 deed doe6
 deem count35 consider6
 deep work14 down8 ground6 doe6
 deer pow11 real10 less7 use5
 def isn10 dela7 eight6
 defamator his21 dismiss14 lead8 back7 fir7
 default happen17 miss11 lat9
 defeat aspect7 conflict7 world6
 defectiv fault17 defect9 fix5
 defenc respond8
 defend disput11 defenc11 lik11 strong11 surpris8
 defens transport8 secret8 iii8
 defer calcul16 interest12 owed11 owing6 becom6
 deficit tot10 shortfall9 year6
 defin doe10 allow5
 definit nam12 defin7
 definitiv client21 wall17
 deflect weigh16 surve12 support8 stand6 notic6
 deforest clear6 remov5 process5
 deform geologist22 tir12 word10 anoth7 structur7
 defra offic12 environment10 rul8 nam8 complianc7
 degener chang13 wors11 condit9 count6
 degrad damag10 fast6
 degre ord6 doe5 tot5
 dehumidif humid9 dehumidific9 dry8
 dehumidific humid9 dry8
 deionis glasswar17 solut9 chemic7 appl6 equip6
 dela lat9
 delamin coat25 flaw9 thos6 loos5 despit5
 deleg task7 charg6 help5
 delet wip20
 delh hasn15 yet11 hand10 belong9 onto9
 delimit delta14
 deliv deliver26 must10 hand8
 delivd level11 protein8
 deliver arriv10
 deliverabl fil12 hand6
 dell comput32 machin5
 deloit firm7 extern5
 delta rhin10
 demand ask11
 dementia guest6 reimburs6 submit6 event6
 demis maintenanc13 clean11 restructur11 allow8 suppos7
 democrac follow6
 democratic paul15 john14 serv8 rol8 cabinet8
 demolish notif10 thriv6 georg6 form6 do6
 demonstr show21 sav17
 den posit21 accept9 fault8 rep5
 dendritic cell11 thre8 express6 adaptiv5
 denim jean6 tiktok6 buy6 someth6 dur6
 denmark european19 daught10 hang10 want9 she8
 denot ser10 ref9 general9 identif8 express7
 dens man10
 depart team11 offic9 rul5
 department depart6 bill6 ten6
 departur leav39 bus6 exit5
 depend man16 charg6 new5 wrap5
 dependant health11 fam7 schem7 stretch7 look7
 dependenc dela7 receiv6 claimant6
 dependent cre10 depend9 characteristic6
 dephlogistic priestle10
 depict orthophoto13 legal9 show7 map6 pictur6
 deplet sprit20 involv11 restock10 wasn9
 deplo liv6 didn6
 deport colonist13 abl7 init5
 depot warehous5
 deprec audit10 remov10 greenflow9 compan8 rig5
 depress april14 desk14 tenth11 offic7
 dept used10 good9 still8 council6 consider6
 depth deep20 dig10 excav6
 deput els8 someon6
 der specific11 item8 batch6 exact6 formal6
 derb doe5
 derbyshir whom12 organis6 recipient6 address6 form5
 dereham finish14
 derek first13 didn5
 deriv bas24 origin15 out5
 dermatit cre14 fil9 cop8 accidental6 ear6
 derogator fir20 paycheck14 leav7 last5
 descend turn18 north12 sect10 origin9
 descendant descend20 person7 man7
 describ warn15 ignor12 cur9 pull8 plug8
 descript much15 cost14 charg10 fee7
 desert oth14 find7 bod6
 desir plac12 mar10 want9 loc9 farewell8
 desirabl cre11 determin10 quest7 bound7 within7
 desist warn15 ceas12 leg10 unauthoriz6
 desk front8 staf6
 desktop setup7 enhanc6 sam5 block5
 despit miss10 suppos7 didn7
 destin tie10 point9 dispatch6
 destro old19 small8 delet7 throw6
 destruct delet26 wip9 fil6
 destructiv speak7 general7 siz7 hit7 civil6
 detach hous21 propert17 attach8 doe7 hom5
 detail mat13 claim11 thi11 cas10 fil9
 detain sta10 responsibl8 document5
 detect find16 system7 alert6
 detector often8 alarm7 frequenc7 devic6
 detergent clean36
 deterior wrong15 wors7
 determin decid36 valu6 agm5 fin5
 determinism path10 impos8 certain7 extend7 human7
 deterministic tur12 typ7 factor6 abil6 critic5
 dev off7 temperatur6
 devis piec7 stuf7 beneficiar7 sol6 divid6
 devolut assemb20 favor11 try10
 devolv assemb7 fir6 fall6 scotland6 polic5
 devon whom17 advanc7 kind6 boundar6 descript6
 devonshir cut15 ear14 crook8 process7 book6
 devop tech11 system6
 devot comput8 aggreg6 requir5 field5 isol5
 dewater fifth8 abil8 addition6
 dewe component11 email10 plac7 order6
 dfe translator14 provid7 cert7 transl7 until6
 dgf upgrad11 cod9 numb9 ref7 request6
 dhl ship15
 dhs permit11 health10 permiss9 stud7 medic7
 dhsc upload11 health10 risk6 attach5 govern5
 diabet diabetic9 tag8 fee7 field5
 diabetic man10 sugar7 blood6 diabet6 second6
 diagnos patient5
 diagnostic caus8 machin6 fault6
 diagon cross16 brac10 notic8 structur5
 diagram addition14 landlord13 item10 involv7
 dial vehicl13 transport9 breakdown9 awa8 request6
 diamet even7
 dianella often19 frequent15 using8 frequenc8 togeth7
 diar afternoon6 present6
 dict even11 forc11 sta10 rath6 oblig6
 dictionar contain12 book10 exclud6 deb6 practic5
 didn actual9 approv6 amount6
 die pass15 deceas10 awa9
 diego angel9 san8
 diep outsid14 south11 german8 merg5
 diepoldsau regul33 can9 els6
 diesel fuel18 reb8
 diet nat10 eat7 typical7 strength6
 dif untrain14 contribut8 compris7 presenc7 might5
 differ maintenanc16 differenc13
 differenc job15 admit14 own9
 different lew7 differenc5
 difficult problem10 main7 her7
 dig sit13 fourth12 depth8 plot5
 digest leftov11
 digestiv cat17 patient9 dela5 follow5
 digit onlin11
 digital cop7 ups6 comput6 prevent6 tid6
 digitalassist tot11 transf8 financ6 transact6 stuf6
 digitalvis specific12 behind11 schedul11 thos10 someth10
 digitis archiv13 mov7 timelin7 rollout7 accur5
 dign nam9 handl9 theor7 seventeenth5
 dilapid owe12 bill6
 diligenc ten11 retain10 pound6 grand6 thousand5
 dilut promis8 port7 goodwill6 discount6 refund5
 dim light21 her7 greav6 still6
 dimens detail7 right6
 dimension siz11 component11 fin5
 diminish less7 tenant7 bas7 affect7
 din tabl25
 dingh mend9 lay8 crack8 shell8 damag6
 dingl guarantor15 bill10 involv10 foot10 com5
 dingle ston17 lat12 oth6
 dinsdal trant9 sell9 gift9 own8
 dioxid compound13 find9 amount8 oth7 small6
 dioxygen togeth12 atom9
 dip uneven19 surfac7 issu6
 diplomatic resum12 born5
 direct must11 pay8 doe6 need6
 directiv new14 year5
 directorship again15 don13 follow12
 disabil help10 mobil8
 disabilit accessibl8 transport7 thi6 kind6 disabl5
 disabl accident7 mistak5
 disagre expect20 bear14 split11 rais7
 disappoint react10 respons9 real8 whom7 she6
 disast until6 everyth5 thi5
 disburs fund9 cost8 mone8 spend6 amount6
 disc show37 mri17 detail8 latest8
 discard los16 tot14 valu10 figur7
 discernibl histor17 mov11 rev9 reveal9 evidenc5
 discharg his5
 disciplin normal15 comparison10 versu10
 disciplinar employe15 must6 review6
 disclaim norfolk28 hall15 now13 fee10
 disclos shar14 keep10 kind6
 disclosur wif12 doe11
 discolour corn17 tre9 wors8 defect7 worst7
 discomfort his22 health13
 disconnect event8 afternoon7 tre6 try6
 discontent ballarat15 arm6 incident6 stop5
 discontinu despit9 arriv6
 discopath call18 feel11 him9 first5 diagnos5
 discount off6
 discov find20 low8 user6
 discover find28 problem9 tell7 spot7
 discrepanc mismatch9 error7 match5
 discret decid20 basic11 top9 choos8
 discrimin process11 help11 between9 advantag7 provid6
 discuss meet21 talk12 want10
 diseas immun6
 disengag deckhand9 stick5 though5 fast5
 dish sum8 using6 lot6
 dishonest pitch8 talk8 earl7 sell7 shut6
 dishwash wrong11 main7
 disinfectant clean12 spra6
 disk measur9 crash8 befor8 fresh7 read6
 disloc priya8 evidenc7
 dismantl unaccount12 panel10 man9 count6 account6
 dismiss fir9
 disobedienc civil31
 disobedient person22 protest14 sometim6
 dispatch deliver15 ship10 man6
 dispens giv13 error10 out10 medicin8 pill7
 dispensar responsibilit14 former10 limit6
 dispers richard17 ruin8 plan7 reach7
 displa show23 rout7
 displac wrong11 gap6
 dispos wast11
 disput argu6 disagre5
 disqualif disqualific27 she18
 disqualific disqualif20
 disrepair seriou9 becaus6 consider5
 disrupt down13 caus11 aft8 long6 go6
 disruptiv hill10 resident7 tim6 mov6 shift5
 diss road15 bypass10 main8 thirt5 skip5
 dissatisfact dela14 eat9 expensiv9 launch8 estim7
 dissolut figur8 bas6
 dissolv long13 spend8 book8 rol7 sta7
 dist patel16 arm10 writ9 expert8 think7
 distanc extens10 lin9 doing7 him6 appear5
 distill demonstr14 author10 process7 separ5
 distinct prevent9 determin7 giv7
 distinctiv height6
 distinguish typ33 different16 disord7 doesn6
 distort unemplo13
 distress back6 bus6 mention6 blam6 requestor6
 distribut out13
 distributor exclusiv15 distribut6 territor5 arrang5
 district hear21 cas9
 disturb open11 pavel8 posit8 arriv6 find6
 disturbanc past13 through8 judg7 root7 dirt7
 div anyth18 near13 bridg13 look6
 divergenc warm11 mediev11 period6
 divers rainwat25 collect6
 divert wat20 collect13 rainwat10
 divid percentag9 split9 among6 shar5
 divin approach15 whil11 chicago7
 divisor larg19 assum9 consider8 cannot7 specific5
 divorc coupl6 process6 thi5
 dixon cement11 employe10 awa9 compan8 long8
 diy item14 glu13 without11 permiss10 seventeenth7
 dizziness she33
 dji drop6
 dla request10 support7 disabil6 final6 depart6
 dna contain8 memb8 bod6 fat5
 do deadlin10 fix10
 doa morn7 sudden6
 dobb rais14 concern14 hous7 croft7 coast7
 doc edit18 suppos9 vers8 docu7 current6
 dock load7
 dockland hous5 trust5
 docksid cost15 polypropylen7 plastic6 awa5
 doctor not20
 doctrin famou18 principl7 stat6 geolog6
 docu fil6
 document paperwork14 record14 docu10
 documentar london8 air6 popul6 outlook6 result5
 docx numb12 docu11 thi10 fil8 identif6
 dodg typ16 feder11 govern9 against8
 doe doesn11 work5
 doesn next7 official6
 doing client14 win10 birthda8 togeth6 host5
 dolb master14
 dollar start14 term8 gold8 get6
 dom way14 compan7
 domain address13 uniqu11 writ6 certain5
 domestic out6 spac6 injur6 compris5
 domiciliar cost12 futur10 packag8 spend7 improv7
 domin oth14 max10
 dominanc countr14 exampl14 between8 trad8 occup7
 dominant els9 defens5
 dominc workshop10 big8 first5
 don build6
 dona debt16 leav11 valu6 fund6
 donald council17 technolog14 dav14 current5
 doncast ship6 arriv6
 donna person6
 donor thre14 possibl9 lin5 chat5 reach5
 dor eight9 thousand9 sta8 clear8 pound8
 dormant thre11 login9 flag6 profil6 spr6
 dornbirn regul17 divert13 continuou5
 dorset short14 not10 packag7 receipt7 compar7
 dos exampl13 form11 component11 dut9 factor9
 doubl duplic7 extra5
 doubt transf18 expect14 publish6
 dough spoilag11 restart7 caus5
 down breakdown8
 download through5
 downpip damp15 insid9 wat7 roof7 complain5
 downspout damp15 below10 soak10 wet10 end7
 downstream ice15 age15 europ12 glac9 last9
 downtim down16 cost5
 downtown district13
 downward upward14 fold9 earth9 way9 deep7
 downwind blow13 barr11 yard7 wind7 around6
 dozen flow15 twelv12 ord8 whit7 april5
 dpa data10 priv10 inform8 contract7 rul5
 dpd not11 packag8 month5
 draft agre8 must8 doe7
 draftsperson sav8 cad7
 drafttyp nam13 drop8 call6
 drainag drain6
 dramatic politic11 profess8 hav6
 drap steril11
 draw design9
 drawdown fund8 ear6 mone5
 dress dur7 resident5 visitor5 dut5
 drift fix8
 drill evacu6
 drink rais8 equip6 nin6 problem5
 drip middl6 hill5 row5 red5 grap5
 drivewa using6
 drop down6
 dropbox cloud6 couldn6 original6 rebuild6 shak6
 dropout problem7 trig7 connect6
 drought harvest10 slow5
 drug pharmac6
 drum clean14 larg11 big9 liquid7 contain7
 drummond person8
 dual big11 larg9 off6
 dublin cit17 countr16 detail12
 duck problem10 much6 seek5 particular5 bird5
 duct dispatch18 offic18 unit5 air5
 ductwork air14 duct12 remov9 usb6
 due pay11 caus10 reason7
 dufftown sign5
 duisburg largest18 call12 port9 german9 biggest7
 duk end8 braddock6 goal6
 dul condit12 register9 ahead8 proceed8 condition8
 dumb bad11 dim11 identif6 box6 electronic6
 dumbarton mess13 stick7 destin7 vial6 tag5
 dunbar team11 yeovil9 run7 leadership5
 dunde flut13 man8 glass8 arriv6
 dunfermlin tobermor9 sea6 regard5 near5
 dunkeld comr36 cottag9
 dunsford prob12 open10 process10 joint10 spend8
 dunsle ink17 bleed13 print7 affect5
 dunstabl project13 borough11 green8 through6 schem5
 duplex fail7 repeated7 toda7 hir6 websit6
 duplic twic19 sam6 doubl6
 duquesn plan21 expedit16 pit8
 durabil mater8 lif7 improv5
 durabond tell21 concret18 verif8 wigton7 didn6
 durallo overcharg12 exceed6 identif6 ord5
 durham plac8 liv8 loc7
 dusk paint30 artwork10 sunset10 beneficiar8 get7
 dust air14 qual6
 dutch netherland18
 duursted nam15 reg5
 dvb using18 parent12 capabl12
 dvla confirm16 proper5
 dwe chainsaw13 hour10 burn5
 dwell propert15 business14 may9 tenant7 tenanc5
 dwp rat8 quart6 program6 adherenc6 percentag6
 dye man10 jacket9 didn8 puf8 colour7
 dym differenc11 cost7 item6 dyn5
 dyn twelfth10 ask8 ord8 becaus7 april6
 dynamic compan9 visibl5
 dynast yuan47 chines12 kubla5
 dyneema rop28 suppl7 extra7 fre5
 each often9 ever8 doe6
 earl old9
 earliest usabl7
 earmark buy11 mean9 purchas7 tot6
 earn run14 conduct14 solicitor11 fil6
 earthquak california9 featur7 organiz7 experienc7
 earthwork map14 land9 thirteenth7 height7
 eas right7
 easter ago10 split7 travel5
 eastern east22
 eastfield keep15 plot5 outla5 whos5 ord5
 eastg dig18
 easton facil9 upkeep8 road6
 eastward landslid15 effect11 wall10 shift8 show6
 eastwell mat7 out6 befor6 backup5 bandag5
 eat mnemiops13 black8 azov7
 eaten dut14 morn10 resident9
 eaton key10 devic6 complet5
 eav insufficient12 collaps8 let8 point7
 ebitda greenflow15 profit14 figur5
 ecg phon11 wors6 turn5
 ecj responsibil13 lack11 corrupt8
 eclips virtu9 machin8 not5
 eco mater16 put7 green6
 ecoflow defect10 deliver10 cover9 method6 detail6
 ecofresh foam33 memb8 shortag7 clean7 miss6
 economic inequal26 incom6
 economist economic16 doe13 inequal10 institut5
 ecosecur hazardou7 hazard7 latest5
 ecosystem rul8 wetland8 nam8 sta6 polic5
 eden tot8 spend7 condit7 bill5
 edenbridg build8 veridian8 mechanic6 facil6
 edexcel math13 shelf8 guid7 prep7 second7
 edg problem10 count8 doe7
 edict huguenot22 proclam13 practic7
 edinburgh march5 avoid5
 edit book29 chang13 langdon6
 editor broadcast13 follow11 wheth8 rul7 sur5
 edmond characteriz9 efficient5 functional5 mathematic5 view5
 edmund result9 thre6 couldn6
 edn let12 numb8 insur7 second7 use6
 edu subject14 school10 topic9 address7 ment7
 educ doe8
 education run8 over8 charg7 requir7 sunda6
 edward until6 condition6
 edx exam16 book16 biolog6
 eec countr14 provis8 non8 interrupt7
 effect start10 effectiv9
 effectiv start20 new12 effect11 dat8 tak5
 efficient typical10 efficienc9 rat6
 efflorescenc damp21 count7 problem6 onl5
 effluent septic10
 effort man12
 efil valid12 shropshir11 onlin6
 efs suppl15 fish13 seafood11
 efsa environment15 topic7 disput7
 egypt brotherhood13 find7
 egyptian egypt10
 ehr down7 ten5 offlin5
 ehs sound13 group13 oversight7 alarm7 upgrad7
 eight man34 long10
 eighteen child9 nam8 still7
 eighteenth britain22 believ12 liv9
 eighth direct12 representativ12 attende6
 einstein newton16 theor11
 eith end16 sid9 long5
 ekb rib13 ste7 boat6 follow5
 elain referenc9 quot6 link6 settl6
 elara lamp6
 elder seat13 couldn12 old11 glitch7
 eldest happen14 young12 die12 twelv5
 ele part7
 elect choos11
 elector hold11
 electric pow13
 electrician wir8 inclusiv6 financ6 els6
 electritech humid15 air8 level7 wat6
 electrolyt acid14 caus11 contain9 respons8
 electromagnetic wouldn13 shut6 stag6
 electron petrologist9 rigid8 els7 caus5
 electronic email6 pay5 send5
 electronical electronic15 befor15 digit10
 electrostatic ground10 prevent9 spoil9 electric9 rod8
 element defectiv8 ship7 send6 ear5
 elena westland23 jona6 seafood5
 elev level9 los8 caus7 aft6 right5
 eleven long8 main6 sam6
 eligibil program12 follow12 wincanton9 rul8
 eligibl condit11 tru8 send8 someth8 returnabl5
 elimin branch11 float8 carlisl6 bag5
 eliot without9 offic9 approv6
 elis lon12 notic8 feel8 behind8 wheel7
 elit theft18 bik11 electric7 vanish6
 elixir verific18 plac14 step10 rollout9
 eliza memb13 grant10 whom10 staf6 giv6
 elizabeth ris6 mar6 simul6 pass6 attack5
 ellen clos19 official7 plant7 disput6 shut6
 eller absent17 lead9 gap9 main9 everyth8
 ellington music12 organist9 tun6 dur6 ceremon6
 elliot record6
 ellsworth numb13 mix9 ref8
 elm joan9 expert8
 elmfield fam16 own10 deadlin7 matrimon6
 elmwood hous17 sta15 until10 differenc9 moth8
 elphick oth6
 els accountant9 pass8 know7 wasn5
 elsewher english11 theft6
 elwood wall29 crack6 repair6 flag5
 email send34
 eman mov10 forc7 exceed6
 embargo countr18 caus8 cris6
 embed warehous11 seriou11 histor5 floor5
 embroider author17 room13 grant9 piec8 going7
 emerg four14 grand9 extra7
 emergenc urgent10
 emi fall11 follow9 guidelin7 cloth7 rul5
 emigr era11 restrict10 travel8 america7 revoc5
 emiss servic9 requir7
 emma com17 thing8 deal7 unit7 heat7
 emotion wellb13 good8 help8 benefit6 child6
 emperor styl10
 emphas includ14 figur6 mak6 rest5 depend5
 emphasis tag8 settl6 behind6 chunk6 divid6
 emphasiz remot6
 emplo job15 work12 employe8
 employe staf7 leav5 work5
 empt morn6 item6 going5 attach5
 emr back7 good5 ship5 becaus5
 ems edenbridg24 pass7 approv7 build7
 emulator frida6
 enabl devic13 allow9 still7
 enact constitut37 reform7
 enclos via9 docu7
 enclosur drink12 sourc9
 encod lin10 print10 technician6 cartridg5 ink5
 encompass describ13
 encount abil12 recogniz11 call10 adapt9
 encounter encount12 previou11 funct11 begin6 react5
 encourag themselv13 countr11 current6 sign6
 encroach fenc6 claimant6 against5
 encrypt secur11 fil7 protect7 saf7 data6
 encumbranc over9 responsibl8 hand8 land7 ful7
 encyclopedia chang24 measur17 origin7 prior7 length5
 endemic consider5 epidemic5
 endors upd8 sens7 fin7 polic6 feel6
 endos asid7
 endow tuit12 along9 school5
 endpoint limit13 default7 payout6 cas5 fraud5
 enduranc new11 forward11 going6 test6 kind5
 enem takeov13 western6 becom5
 enforc act10
 enforceabl liabl11 valid11 activ6 compan6 sued6
 enfranchis loc18 his10 continu9 involv8
 eng mak12 act8 onl8 basic7
 engag work8 hir7 out7
 engin problem6
 engineer much6 thi6
 england appl14 thi8 countr8 law7 system6
 english languag12
 engrav teapot24 view8 hom7 spec6 whil6
 enjo los6
 enjoyabl yaseen42 enjo24 feel6
 enough valid10 weren5
 enquir sell14 quest9 do7
 enrich receiv12 train10 charg9 includ8 typ7
 enrol participant13 enroll9 sign9
 enroll man19 sign13 kid8 class6
 ensu she26 owe9 act5
 ensur responsibl12 must11 keep7 sur6 deadlin5
 ent goe10 insolvenc6
 entail docu15 confidential12 failur8 app8 worth7
 enter start19 agre13 contract10 sign9 ent5
 enterpris quart9 last7 develop6
 entertain holida15 els11 arrang9 deadlin6
 entir full17 immediat5
 entit theor28 advantag7 justif6
 entitl happen9 doe7 claim6
 entr man8 record8 log6
 entranc door11 attendanc6
 entrant apprentic17 program13 hir8 sta7 recruit5
 entrepreneurship typ9 consider8 surviv8
 entrust ensur11 accord7 accident6 thi5
 envelop destruct8 sect7 yusuf6 long6
 environ man17 setup8 last6
 environmentalist strongest13 reg5
 envirospec oth12 begin7 old5 join5
 enzym natur8 import6 kind6
 eocen near8 mov6 split6
 eod break8 thirteenth8 fourth8 accord7 area6
 epa hazardou10 wast10
 epc right5
 epd test15 footprint9 second7 thos6 sampl6
 epg licens16 sky10 presenc5
 epi march20 rev5
 epicor softwar10 forget10 fail8 provid6 laps5
 epidemic interrupt11 dela9 majeur8 hook8 forc7
 episod patient12 owen9 mobil8 long8 last8
 epoch timelin18 nam10 need9 museum6
 epox tabl11 fix7 week5 batch5
 epsg geotif11 limit10 siz10 larg7 imag7
 epson print16 march9 ninth8 involv8 styl6
 equ much15 each10 often8 pay8
 equal split17 expert9 bill9 pay9 between6
 equestrian hors18 rid12 schedul8 farr7
 equilibrium upon6 regard5 travel5
 equip gear26 tool7
 equitabl hous10 assess6 expert6 do5
 equivalent figur7 amount7 secur7 tak6 upfront6
 era discover15 typ6
 eras los11 caus10
 eratosthen yield12 demonstr7 around7 cre7 significant7
 erect install13 involv6 event6
 erod typ15 hutton11 idea10 jam9
 eros caus16 waterlog11 appear6
 erp system9
 error mistak19 wrong15
 erupt occurrenc17 public12
 escal next11 step7 act5 issu5
 escap abroad13 mov6 out6
 escort access11 suppl11 walk10 guest5
 escrow hold25 releas9 becaus8 electric7 init5
 esg through14 sess9 farrukh9 progress8 wait7
 esm person12
 espal plant18 fruit14 tre11 appl6
 especial doe11 want5
 essa thoreau11 writ10 know8 posit7 sinc6
 essenc her11 typ9 recommend7 ord7 cre7
 essential intend11 produc10 consider5
 establish find6 set5
 esteem unemplo14 factor5 try5 elsewher5
 esth within10 wrap10 polic10 sta6 deadlin6
 estim cost20 much17 expect11
 estimator analys8 setback8 own7 task7 appl7
 estonia displa8 back7 item7 sort7
 estuar waal17 lek14
 eta oven14 storag7 cool7 way5 spec5
 etc thing9 irish8 assumpt5
 ethic remain9 pend6 sect6 tied6
 ethnic invad18 ireland12 combin6 control6 sign6
 euclid exist9 civiliz7 establish7 prim5
 eul valid19 declar8 extent7 year7 mathematician7
 euplokam common8
 europ european9
 european union9 law8
 europlast original9 appear9 figur8 return8 set7
 euthasol pric12 vial11 singl6
 evacu off9 exit9 alarm9
 evad abl6 respons6 abil6
 eval evalu10 onlin9 failur8 march6 restor5
 evan paperwork6 chequ5
 evapor cool9 refer9 scientist8 kind8 anim7
 even doe7 night7
 eventual broth15 lead12 africa6
 ever often39 frequenc7 frequent6 doe6
 evershield evalu6 renew6 maintenanc5
 everyon visit10 cas9 unabl9 themselv8 low8
 everyth hook12 mistak9 subcontractor7 answ7 pleas6
 evict sta11 suppos6
 evident log12 repair9 doing8 suggest6
 evolut thriv8 represent5
 evolutionar whos13 success13 upon8 liv8 build7
 evolv first11 form10 tropic7 fin7
 evr docu7 form5 bring5
 ewan occas16 pocket9 watch9
 exacerb wors13 problem11 old11 main6
 exact recover16
 exagger might24 advantag11 els11 odd7
 exam fiv7
 examin look18 inspect6 part6
 exampl address29 quot14 solicitor5
 exc expir11 official11 unpatch7 end7 allow7
 excav dig43 sit6
 excavator machin27 dig12 big7 ups6 heav5
 exceed over19 limit9 maximum8 max6 allow5
 exceedanc dust15 level13 limit7
 excel vin11 tab7 tomasz6 slow6 tool6
 excellenc abil8 advantag8 benefit8 improv7 outcom7
 excellent mean10 good9
 except rul9 someon9 skip9
 exception liv9 reclaim5
 excess quot16 polic11 policyhold8 insur8 first5
 excessiv his6 expect5
 exchang witness6 swap5
 exclud cover18 includ6 win6
 exclus exclud13 cover12 kind11 win6 und5
 exclusiv agre6 right5
 excus convinc20 announc12 explan12 aren12 und6
 excusabl acceptabl7 excus7 kind6 decid6
 execut sign38
 executiv job7 titl6 rol6
 executor est9
 executorship contribut17 announc7
 exercis ear8 leas7 opt7 end6 use6
 exert term16 less8
 exet plac8 loc6
 exfiltr belmont9 view8 man7 shouldn6 improper6
 exhaust tak10 step6
 exhibit must10 read6
 exil emigr11
 exist sell6 count5
 existenc know13 lay7
 existent using8 wrong7 regatta7 form7 memb6
 exit leav5
 exodu bibl16 cit8 oldest8 know8 exampl8
 exothermic generator11 design10 present10 characteristic7 purpos6
 exp palliativ10 termin10 medic10 condit8 request7
 expand new10 rosalind6
 expans mov5
 expect dat11 man8
 expectanc claimant12 span8 think8 estim8 expert8
 expedit fast18 quick6
 expell happen13 dang9 togeth6 lin5
 expend port10 specific7 advanc6
 expenditur spend26 quart11 tot6
 expens cost33 spend13 much9
 expensiv pric13 lin10 replac9 between9 part8
 exper year11 lavois8
 experienc long6
 experiment batch10 out6
 expir valid13 end11 stop9 until5
 explain giv17
 explan rol8 explain7 financ6
 explicit clear14 onl6
 exploit nativ12 forbid10 india6
 explor finish13 grievanc8 decis8 latest7 panel6
 explos occur14 progress7 bas6 happen5
 export man12 much9 dat7
 exportabl offlin10 critic10 network10 activ8 outag7
 expos fil9 leak8 accidental6 dur6 failur5
 exposur wrong11 risk7 payout6
 express miss14 unit10 man10 show6 com5
 ext hold10 contain9 latest8 fold7 doc6
 extend extens14 long12 extra9
 extensiv worst14 typ9 build8 thi7 find7
 extent report7 charter5 descript5
 exterior outsid19 gap7 middl6 seal5
 extern outsid12 build5
 extinct across5
 extinguish fight8 fir8
 extra cost11
 extract someon11 allow10 befor6
 extractor fan21 stand7 oti7 anyth7 unit6
 extracurricular pay14 activit11 school8 doe6 moth5
 extraordinar call16 decid10
 extrem packag9 issu8
 extremist islamic10
 eye freya9 fast8 around8 pow8 measur8
 fab startup21 fabric12 problem9 pump8 compressor7
 fabric long13 cut7 hour5 down5 workshop5
 fac deadlin13 happen9 don8
 facebook event13 onlin6 turnout6 soc5 fun5
 facil borrow6 sit6
 facilit build10 check8 facil7
 fact stat12 adjudicator6 let5 rul5
 facto aft13 becam12
 factor sit8
 factoriz exist12 anoth7 underpin6
 facult univers9 everyon9 original8 decid8 writ7
 fail happen13 miss13 failur6 doesn5
 failov system19 anyth9 switch7
 failur fail20 happen8 miss7
 fair deposit18 hold8 set6 valu6
 fairoaklink act9 connect7
 faith tremor14 thi7 cas7
 fak forg14 card11 man5
 fall happen13
 fallback respond10 failur5
 fals alarm19 verif10
 falsif accus15 doing14 decis9 impact7 ferreira7
 fam heard7
 famil long8 event6
 familiar via12 going8 limit7 straight6 onto6
 famin ser11 chines11 sever7 suf7 near7
 famou know19 well9 call6
 famous original10 impact6 win6
 fan hit6
 fanc gath11 know10 engag9
 faq mone13 much7 amount6 back6
 far current19 man15 propert6
 farid owe20 storag7 restart6 leica5
 farmland livestock11 farm10 agricultur9 consider6 els6
 farnham vehicl14 fee9 keep9 cost7 maintain5
 farr trim11 hoof10 test8
 farrow urinar11 quant11 per8 food6
 farruk client19 trim6
 farrukh person14 sign7
 farth german32 doe14
 farukh didn20 invalid8 stud5 household5 usag5
 fast involv6 doesn6 leg6 quick5
 fastest area12 man10 stock6 specialt6 cold5
 fat anoth11 organic10 way8 territor6 destro6
 fath dad6
 fatigu break12 test6 fail5 period5
 fault fix8 issu6 problem6 caus5
 favor educ10 again7 goal7 decid7 involv6
 favorabl food13 help9 ctenophora5 much5
 favour percentag13 going7 leg7 slic6 expens6
 favourit testator19 pla11 recipient11 includ6 recept5
 fbarn munderhill13 thi7 man6 trip5 underhill5
 fca regulator9 bod7 availabl7 authoris7 add6
 fcf his13 bil11 leav9 hollowa5 comeback5
 fds ship7 verif5
 fear caus15 going7
 fearnle check16 extinguish14 next5
 feasibil upkeep8 asid7 shut7 paus7 build6
 feasibl availabl11 timelin10 advantag8 year8
 feb februar10 keep5
 februar dat9 much8
 fed max18 larg9
 feder health10 use9 research8 patient7 purpos6
 fee charg5
 feed proper6 stop5
 feedback team5
 feedstock plan11 pull10 someon8 look7 budget7
 feel she6 bernard5
 feet far25 shout8 floor7 sect7
 felic refund7 amount6 hollowa5 whos5 jam5
 felin cat27 food10 turn7
 felixstow miss17 last9 connect7
 fellow lead20 horizon6
 feltex now12 premis8 roof8 specific8 physical7
 femor surgic17 surger16 forget6
 femur leg14 land12 com10 injur8
 fen shift11 octob8
 fend crash11 mark9 insur6 small6 phon6
 fenwick person9
 fer tub9 replac9 fresh8 goodwill8 schedul6
 feren offlin12 link11 without10 period10 long10
 ferenswa cer8 qualif7 qualific6 app5
 fergu doing9 call8 involv7 often6
 ferm depend12 mak6 spin6
 fermat tak6
 ferment brew18 beer11 process7 unchang7 last6
 fermilab mak6 man6 academic5
 ferr afternoon10 departur5
 ferreira she15 her6
 fertil forest27
 festiv event27
 fetch sell15 soon12 bring11 car9 mone7
 fev compound8 rel8 appear8 modern7
 few small10 onl9
 fforest hous15 let9
 fgs unit9 pass8 compliant6 cod6 identif6
 fhk tap9 pack9 roll8 reord7 bandag6
 fibr network19 connect5
 fibrill health11 condit11 medic9 upd7 dur5
 fiddl album12 sing7 cov6 voc5
 fidel return15 result13 invest11 sound8
 fiduciar omit13 declar12 wasn9
 fieldstudys fast16 start15 system10 finish6 bring5
 fieldwork field13 outdoor7 trip6
 fift show11 put7 man6 credit6
 fifteen fix9 phas5
 fifteenth fall11 rent8 deadlin8 extra7
 fifth pay11 month9 due6
 fig figur12 passeng11 latest7 numb7 march6
 fight major8 fin6
 figur much8
 fil must6 docu5
 filenam doubl12 around6 discover6 sourc6 realis6
 fill between8 deadlin7 high6
 fillet mackerel17 oyst13 slic7 loch7
 film twelfth5
 filmmak draw17 popular15
 filt air7
 filtr filt13 pack7 fil6
 final wait7 ord6
 finalis fin19 wrap5
 finalist win11 council8 call7 author7 choos6
 finaliz prepar11 through8
 financ mone12
 financial ticket14 work13 wasn7 hour7 pull7
 find fix6
 fingerprint vault14 lock13 ten8 skip8 night8
 finish man13 complet6 do6
 finit world6 exclus6 paul6
 finland countr12 british7 gath7 research7
 fintechnova form13 result9 ref6 encrypt6
 fiona hir10 promot6 engin6 top6 lead6
 fir alarm11
 firebox anoth20 nam15 sometim12
 fireguard unit9 pass8 compliant6 cod6 identif6
 fireplac featur7 besid6 thos6 oth5 includ5
 fireproof decis15 tri8 judg7 doc7 hang6
 firesaf actual12 suppos10 tim7 appoint6 accord5
 firewall secur10 network6 third6 outag6
 firmwar softwar20 devic12 upd10 system7
 firsb steel16 bend12 tool7
 firth chiseldon14 assess7
 fisc financ9 valu8 use6 overall6
 fish mackerel11 night9
 fisher permit10 seafood10 leg8 period6 und6
 fit includ7
 fitness first13 treadmill7
 fiv long16 must10 man7
 fix rat7
 fixtur includ14 com7 item6
 fjz plat9 numb9 near5
 flag man19 miss6
 flak fund7 last7 budget5 perth5
 flam cold15 wear13 escap8 kit6 refrigerant6
 flammabl blaz9 sourc9 facil8 caus8 unit7
 flar outcom10 distinct8 stand8 voic8 phon7
 flash roof11 caus6 edg5
 flatb wet9 blanket8 process7 wat6
 flatten area13 oth13 want10 percentag7
 flavour tasteprint15 glob9
 flaw liv7 leak7 thos6 problem5
 flea per12 comb8 set7 ten6
 fled go8 kick7 american7
 fleet vehicl34 van11
 flex sick9 guptha8 flexibl6
 flexibil mov11 jona11 his11 husband11
 flexibl work20 request13 man6 she6 natur6
 flexifit fix12 outcom12 mall8 final7 compan6
 flexis gap10 middl8 seal8 differenc6 insid6
 flexsav chang10
 flick box21 discov10 technician10 discover10 insid9
 flicker outag7 complet7 wrong7 softwar6 refund5
 flight holida19 dur9 sign7 dron6 expens5
 float cash20 unaccount10 box8
 flood damag11
 floodplain rul12 machin11 larg8 ever7
 floodwat ruin9 flood8 seek5 compens5
 floorboard floor21
 flor arrang10 flow9 item6 funer6
 florida jacksonvill62
 flour avoid9 anoth9 failur9 prevent8 ever7
 flourish dur15 civiliz10 thriv7
 flow wat6
 flowchart client9 explain9 look8 aultbea7
 flu remain17 his12 recent9 illness6
 fluctu go10 caus5 dip5
 fluenc mateo19 performanc19
 fluid car6
 fluoroscop stem23 omiss10 plac10 claimant10 count8
 flush wrong23 not6 accord6
 flut awe11 man11 champagn6 highland6 fresh5
 fly crew8 spot8 tell7 leaflet5
 fmt motor10 decid7 reliabil5
 fnt fourteenth5
 foam unit9 man5 electric5
 fob access15 key13
 focu key11 look6
 focus focu26 cov10
 focusrit interfac22 audio16 sound13 input6
 foi dpo13 official9 firm8 offic6 data6
 foil giv18 sav8 cut8 addition5
 fol ale6 saddl6
 fold fil10 shar7 digit5
 folk setup14 load8 schedul8 out7 messag5
 follow aft25
 font spoilag7 result6 microb5
 foot event5
 footag video24 see7 cctv7 secur7
 footfall kiosk8
 footnot rio14 museum10 book8 catalog6 do5
 footpath cement11 second9 thi8 arriv8
 footprint test11 thos10 finish10 do6 sampl6
 footwear mandator8 zon7 item6
 forb successful9 child8 privileg8 print7 public7
 forbid covenant16 restrict14 old13 titl13 mak6
 forc long5
 forceful situ12 tool11 imperialistic9 feel9 controll6
 ford van21 car16 own5
 forearm deckhand7
 forecast expect16 predict8
 forecourt cobbl19 courtyard6 responsibl5
 foreign along10 regard7
 foreman arriv12
 forensic fil9 without6 dur5
 foreseeabl responsibl7
 forest amazon11
 forfeit deadlin13 los7
 forfeitur back16 tak11 propert11 reclaim8 trig6
 forget unauthoris11 chang6 unapprov6 unauthoriz6 uncover6
 fork fit8 know8 shap8 good7 fresh7
 forklift lift7
 formal accept10 official7 send5
 formalis sinead15 whom7 complet7 prop6 strong6
 formalit proper11 besid11 docu10 els9 assist8
 format fil7
 former compar16 form9 thos7 nam6
 formul test18
 formula includ9 calcul7
 formwork ankl12 bring11 his8 kenj6 hospit5
 fort man10
 forth valid14 highlight14 significanc14
 forthcom clarif13 minimum12 full7
 forthwith owe13 compens8 immediat8 consequenc7 mistaken6
 fortif hav10 whos8 knowledg8 gain7 abl7
 fortific william9 lay7 henr6
 fortnight ever14 mabel11 week7 schedul6
 fortress gorg13 recogniz12 sect12 area7
 fortun continu7 accumul7 highest6 writ6 tend5
 forum high10 public8 newslet7 pow5
 forward new6
 foss wapentak13
 fost greenwat17 test6 compan6 allow5 benefic5
 fot outag11 las7 restor5
 fought war30 fight6
 foundr hull8 construct7 affect6 stud5
 four man17 long12 tim5
 fourteen happen11 long9 aft6
 fourth possibl7 payabl5
 fox anim25 qualific9 refer6
 foy she24 america5
 fpe part10
 fpsc csc17 still17 oka6 job5 period5
 fra wir12 maintenanc9 van7 schedul7 particular6
 fract receiv9 oth8 cold8 goe8
 fractur accident17 happen16 injur13 hurt6 ankl5
 fragil contain11 litr9 capac6 larg6 pack6
 framework count12 must10 cov5
 framlingham flow19 lil10 whit6 calla6 unaccount6
 fran first22 nam14 huguenot9
 franc french16 countr6
 franchise franchis6
 franchisor cas5
 francia loc17 becom10 oth5
 francisco entir28 length13 year7
 franco find8 such8 prompt6 didn6
 frankfurt oth12 characteriz9 northern8
 frankish ident9 relig8
 fras often11 common8 patient7 shar7 point7
 fraud back5 new5
 fraudulent fak22 pass7 fraud7 feb7 involv7
 fre period8
 fred isn8 abl8 ring8 reflect7 speak6
 frederick rul17 titl7 dual7
 freedom protect8 author8 establish6 abl6
 freehold own12 sell7 leasehold7
 freelanc job10 incom9 sing7 salar5
 freeview limit24 spot11 custom11 tak7
 freewa anoth30 direct18 nam7
 freez stop8 frozen6
 freight ship5
 fremantl joondalup10 town7 consent7 form6 miss5
 french franc7
 frequenc often12 sav8 check7 frequent6
 frequent man16 fault12 keep6
 fresh man15 launch11 didn10 first7 short7
 freshfood chicken17 miss14 unrecord7 weren6
 freshtrack outsid19 extern15 get8 firm6 compan6
 fresno year5
 frichardson munderhill16 annu7 thi6 man5
 frict surfac28 forc14 object13
 frida doe10 tim10 week5
 fridg cold10 temperatur9 unit8 storag5
 friedrich apart14 facult12 ratzel10
 friend receiv11 disclosur5
 fring radic9 increasing7 whos6 small5
 frit prawn9 man7 los5
 frontenac out10 gain8 defeat8 success7 shirle5
 frontlin extra11 new8
 frost cold10 freez9 weath7
 frozen freez9
 frz hot6 acceptabl6 particular6 stor6 chang5
 fsagmp facil11 thi10 safet9 app5 cover5
 fsc leaflet10 event8 brochur8 reason7 releas5
 fts fold9 do6 fund6
 ful proper7 mean5
 fulfil detail14 reason14 onl8 someon7 limit6
 fulfill finish7 togeth5
 fulford light12
 full pay6 doe5
 fum sell9
 fun turnout6 man5 soc5 onlin5
 funct count8
 function system10 depart7
 functional system13 work6
 fund mone21
 fundament tension6
 fundamentalist subject8 want6
 fundrais board16 belong10 cost7 oper6 sever5
 funer bur7
 fur choos11 trip8 business7
 furco minimum16 quant8 unlock8 gear8 clear6
 furnac heat12 hot7
 furnish insid10 els8 sick7 lot5 togeth5
 furth aft9 much7
 furthermor invalid14 tru10
 fus repair7 march6 patel6 proper5
 fwd schedul11 rota9 set6 team6 equip5
 fyf extern9 firm8 permit8 ord7 pap7
 fyld milk21 dair16
 fyldevalleydair check11 again7 wheth6 fyld6 oka6
 fym loch11 becam7 due5
 fyn oyst13 complain11 decid10 seafood8
 gabl wrap7 cover6 ruin5 know5
 gaf roof11 construct7 track7 mone5
 gain bas6
 gairloch issuanc7 recover7
 gait physiotherap43 last7 long6
 gal seriou8 last6
 gala screen13 arriv9
 galax model9 los9 team8 used7 loc5
 galile seventeenth8 experiment8 contain8 whos8 aristotl6
 galileo idea11 equ11 natur7
 galler transfer9 architect9 wrap8 organiz7 official6
 gallican french10 centur8 thi8 theor7
 galvanis meet27 man10
 gam toy6
 gan seriou7 genu6
 gandh famou23 indian23 toward8
 gap wrong9
 gar unus10 item10 medic8
 garag propert5
 gareth component11 email10 plac7 order6
 garrison believ14 famil9 field8 trac5 geolog5
 garrod solicitor7
 gaseou oxygen17 stat13
 gasket chang19 swap9 intern7 specific6 component5
 gatewa loc8
 gath togeth8 collect6 gather6 pull6
 gather claim9 collect8 town7
 gaug lift10
 gaulish separ6 call6 nam5
 gazump happen14 thi11 origin9 fin7 bid5
 gbp dai11 network11 engin6 advanc6 tech6
 gcs book10 revis8 cop8 textbook7 english5
 gcsf compan6 leav6 ethic5 data5 alloc5
 gdpr check9 data9 hundr7 protect7 privac7
 gear los15 unreport6
 geelong manufactur29 brand11 los9 soon5
 gelatinou fossil7 believ6
 geld hors21 penicillin19 antibiotic11 tag7 administer7
 gen both12 refer11
 gend wag14
 gener man9 doe6
 general typ21 exampl5 measur5
 generaliz inspir13 word11 suggest9 typ7 simplif6
 generator pow9
 genetical miss15 applic5
 gengh rul12 used11 khan8
 genom believ28 sequenc8
 genu tentacl5 emplo5
 genuin kind10 fak9 put8 someth6 break6
 geoffre hound12 new6 arriv6 bed5
 geograph typ10 public10 list7 doing6 turn5
 geographic comp9 don7 becom6
 geographical speak8 latitud6 physic5 belong5 kingdom5
 geolog rock33 typ16 form9
 geologic map16 william8 year8 first6 call5
 geologist using5
 geometr claim8 environment6 timelin5 final5
 geophysic tool8 try8 extract7
 georg agenc8 war6
 georgia know17 settl9
 geospat point8 emergenc8 strait6 unexpected6 aren5
 geotechnic ground10 lay8 less7 overrun6 slight5
 geotif imag10 larg9
 germanic trib12
 germin seed31 sprout13 rat5
 gestur purpos9 owe8 kirst8 bit8 good8
 gfl bear9 rout6 permiss6 wasn6 clear5
 ghetto abl17 upris17
 gift present6
 gillian she9 lin9 subject8
 gingham skirt22 wrong13 mix8 plac7 pattern6
 girl loc26 attend5
 girth kind12 detect12 fall12 hasn9 install5
 gis map8 digit7 set5
 giv notic11 leav5
 glac ground8 soil7
 glan mone10 plan9 financ6
 gland fit10 pric7 per6 each5 buy5
 glass caus8 bit5
 glassblow furnac17 dela8 tell7 down6 glass6
 glasswar glass25 lab11 chemic8
 glasswork rol14 factor8
 glc pull7 batch5 quant5 test5
 glen offic6 manu5 healthcar5 speak5 guid5
 glenborrodal ardtornish13 tim7 road6 food6 bit5
 glendrill pric26 high10 revis8 start6 becom6
 glenfinnan barr10 install9 guard6 slop6 across6
 glenglenwood glenwood19 servic7 provid5
 glenwood servic7 provid5
 glitch caus14 error13 bill8
 glm april16 unpaid15 jun8 servic6 yet5
 glob tasteprint8
 global fact11 determin7
 globalflow between12 failur9 becam6 moment6 oper6
 gloss post20 reprint9 fly9 norwich8
 gloswick again16 spac11 restart9 apr9
 gloucest glc8 component6 man5
 gloucestershir verif8 access7 featur5 nineteenth5 crash5
 glovetech glov21
 glu stick9 purchas5
 glucos refill29 devic9 replac5
 gluten food28 pie7
 glyn amount9 conservator8 cost8
 gmbh man31 couldn8
 gmef ever9 dai6 day6 oversight5 lab5
 gmp facil11 thi10 safet9 app5 cover5
 gmt flaw12 patch7 secur6
 gnss gps8 glitch7 surve7
 go inspect13 visit12 look10 see9 find7
 goal aim12
 goarshausen around9 famou8 oth6 cit6
 god want9 hear8 her7
 godot pla7 second7 failur5
 goe befor11 long9 last8
 going mone16 pleas9 confirm8 goe7 remain7
 gold gift6 watch5
 goldbach odd10 larg9 express7 whos7
 golden dioscorid36 book14 transl5
 goldman ceo14 chicago7 rich5
 golf send21 stuf5
 good deliver10 item6
 googl pend8 port6 digit5
 gorg bingen20 between18 bon8
 gors landmark18 bush7 guarantor6
 gothenburg outcom7 half6 specific5
 gothic typ30 aft9 com7
 gourmet ord13 food10 pet9 treat8
 gov februar12 address9 organis8 council7 email6
 govern contract9 leg7 thi6
 governanc advanc7 official7 ever6 individu5
 government kind11 govern10 catholic7 takeov7 mov7
 governor centrifug8
 gowermet paperwork15 mov9 second8 backup8 quart7
 gpa expir13 last10 pap9 cit7 forc6
 gpd hundr32 per12 check7
 gps track19 loc8
 gqr galax10 patient6 ford5
 gra obtain10 theor9 occurrenc8 mean6 accord6
 grab tell12 him8 term6
 grad meet9 level8 ship6
 gradient temperatur14 differenc11 init6 sever6
 gradu schem12
 gradual satisf11 typ8 popular5
 graham chicago26 publish8 exist5
 gram pur24 percentag14 fibr13 term7 substanc6
 grammar going10 liv10 gwen10 ever9 titl7
 grand extend6
 grandchild eligibl6 specific6 open6 final6 wait6
 grandchildren receiv8 bulk5
 granddaught grandparent15 stud6 whom5 job5
 grandfath clock16 felix10 thing10 household10 now8
 grandparent visit28 see12 sta7
 grandson meet27 going13 app5
 grang manag8 cash5
 granit ston17 first6
 grant fund8
 grantham rota11 transport7 push5
 granvillestabl still18 stabl7 boss6
 graph isomorphism14 finit6
 graphic expert10 chang8 spec6
 graub countr9 rhin9
 gravel promis11
 gravit figur20 relativ12 grav11 explain11
 gravitation along11 rot11
 graz sheep20 begin11 call7
 gre used14 shad10 colour8 road6
 greas fan10 air9 nois9 washroom9 extractor9
 greatest way7 stat7 infinit5
 greec squeez13 cre12 ancient11 applicant11
 greek know6 first6
 greenbark macclesfield21 polic9 insuranc8 let7 request7
 greencycl leak11 skip6 control6 spread6
 greenfield old7 do6
 greenfieldaudit audit19 switch8 stuf8 clos8 greenfield8
 greenflow profit15 figur6
 greenhous reduc8 determin8 becaus7 small5
 greenkeep cours8 green7 ground7 whom6 recipient6
 greenleaf wast11 compan6
 greenroot qualif9 substant9 plot9 larg8 enough8
 greensift incorrect12 high6 good6
 greensit march11 arrang9 deal8 wir6
 greenwa coach8
 greenwat test8 allow6 still6 box6
 greenwich harlow17 tot14 ship7 spr5
 greenwood oak20 cabinetr10 onl10
 grenwell still13 clear12
 greta aft10
 greyston still11
 gri thi13 cas11 assign8 system7 complaint6
 grid pow29
 grievanc complaint19 decis7
 grill rat7 vent5
 grimsb crash9 cad8
 grind mechanic9 big7 spot7 mak6 start5
 grit rework13 loc12 furnitur7 specifical7 plac7
 grocer doe10 spend8 fam6
 groom hous10 without7 over5
 gross much20 earn10 each6 tax5
 groundwork ground6
 group man14 much9 com7
 grov address8 propert8 matrimon7
 grt liam20 arriv10 birthda9 gift7
 grv used9 referenc8 thi7 docu7 cas7
 gtl request19 purchas17 depart6 accept6 official6
 guangzhou man10 jacket9 didn8 puf8 colour7
 guaranteed guarante7 warrant6 promis6 morn6
 guard inspect24 stat17 go16 look9
 guardianship guardian15 requir13 refus12
 guest jul6 event5 wed5
 guiana basin11 nat10 control7 man7
 guidanc doubl6 rul5
 guidelin rul17
 guild qualific22 certific11 magnu7
 guildford spac10 stuf8 block6
 guilt plea24 sometim15 tak9 involv6 typ5
 gulf seek9 put7
 gun failur12 insid8 round8 few7 thre6
 guptha typ10 gupta10 kind8 second6
 gust warn12 fifth9 decid6
 gut wrong5
 gutter mention13 gut12 list7 identif6
 gwyn rol21 her9 using8 edith7 liv6
 gwyned often9 permiss7
 gym block18 treadmill7 workout6
 habit lead11 tip7 teach7 guid7 tenth7
 haddock fish20
 haddon ston16 granit14 weigh6
 hafren repl10 hear6 fourth6 issu6 answer6
 hairlin ful18 proper8 complain6
 hairnet hair28 keep8 cover7 secur7 sta7
 hal minc32 compar6 thirteenth6 meat6 tim6
 halcyoncanin tool16 use14 allow8 book6 support5
 half term5
 halford friedrich17 ratzel17 born7
 halibut launch15 test10 gat6 vehicl6 lorr6
 halifax recent16 valu11 differenc7 between6 near6
 hall venu6 big5
 hallam man8
 hallertau product9 bid6
 hallwa liv7
 halt stop28 caus10
 hama palestin9 organiz9 forc5
 hamburg hold9 spec8 docu7 german6
 hamish person12
 hammersmith whos8 mei8 along7 thing7 bring6
 hamper identif25 histor12 struggl12 dur8
 hampshir still12 possibl5 pur5
 han help14 man8 ethnic5
 hand demand14 statutor7 serv5
 handbook someon17 shift5
 handbrak park14 unattend10 car8 prevent7 worksit7
 handl manag7 person6 use6 data5
 handlebar dumbbell15 wobbl15 rack14 stabl8 exercis8
 handout summar22 read9 print6 aid6 guid6
 handov over6
 handrail rail12 may5
 handshak afternoon10 near10 downtim7 recent5 quart5
 handwrit jona12 sound12 consider12 find9 look6
 handwritten not33 album5
 happ client7 think7
 happen isn12 consequenc8 follow6
 harass attack10 ear7 troop6
 harbor borough25 york13 call11 modern7
 harbour address9
 harchitect gillian10
 hardship didn8 post8 lat8
 hardwar equip6
 harefield propert11 lead9
 harewood repair6 expir5
 hargreav extra18 much8 add6
 hargrov sourc16 bet8 cover7 veridian6
 haringe cabl26 hereford6
 harlow classic16 tot14 greenwich9
 harm wellb14 didn8 fall7 rep7 tell6
 harmlessness typ8 usual7
 harmonis hom8 use7 pow6
 harness wir13 connect6 bundl6 main6
 harold countr8 hundr8 alumn7 sharp6
 harp evalu18 construct10 carr9 posit9 his8
 harr technician17 board9 upgrad8 setup8 job7
 harrison exit24 sit14 confirm13 premis6 control5
 harroco accord7 chargeback7 correct7 point6 accur6
 harrog schedul9 finalis9 permiss6
 harrowandcrumb email31 ord12 bread10 rout9 sell6
 harrowreach less17 percentag10 use9 energ9 hom6
 hartle stat8 qualif7 nineteenth7 warehous7 inspector6
 hartwellprint overrun16 cost13 plan12 beyond8 booklet8
 hartwellsail pric7 sail6 deduct6 funct6 cours5
 hartwellseed receiv10 thread7 farm7 train7 regard6
 harve med11 win9 famou7 kind6
 harvest year11
 hash key17 public8 applic7 anoth6 besid6
 hashtag media9 soc9 tag7 suppos5
 hasn approv10 stop8 back6
 hassan back15 dut13 road9 expect6 transport5
 hast switch22 retroactiv11 mark6
 hat gear14 construct8 onto7 protectiv7 anyon6
 hatch tear11 beyond8 ordinar6
 haul trip21 trail19 defect5
 hav reason9 miss8
 haven sam13 account8 unauthoris7 doubl7
 havencar nam13 stop11 agenc10 rost10 guy10
 haz batch13 microb7 result7 statu7 bottl6
 hazard see9 dang9 spot6 risk6
 hazardou wast15 dangerou14 amount5
 hbf retriev10 recover7 hard6 unlock6 driv6
 hbyf replac11 read8 machin8
 hcu often11 glasgow8 health8 environment8 frequenc8
 hdp plastic19 pip11
 hdx connect10 studio10 interfac6 per5
 head charg13 person9
 headach oth14 symptom12 day8 certain7 unwell7
 headcount quart9 walk7 staf7 awa7 gath6
 headingle hous15 sell7 shar6 payout5 breakdown5
 headquart cost6
 headquarter loc15 oth14
 headston bod11 ground10 put10 grav10 plan5
 headteach teach6 transact6
 heal activ9 despit9 hospit9 him7 mean6
 health safet9
 healthcar health9 nathan5
 hear court12 next7
 heard hear46 nois7
 heart theatr13 sleep11 workload7 organ7
 hearth fireplac27 bas11 styl7 warmth7 deal7
 heartland toda12 advisor9 imper6
 heath data8 aft8 thetford8 collect6
 heathrow becaus20 get13 man8 project8 setback8
 heav caus17 rain6 day5
 hectar land11
 hedgerow hedg12 list7 remov7 shrub6 boundar5
 height high12 heav11 tall10 kind6 look6
 heir aft8 naylor7 stroud7 kirst7 benefit7
 heirloom whom20 old10 piec5 vintag5 inherit5
 helen nov11
 helium rank19 abundant7
 help him5
 helpdesk access8 abl7
 helpful bhat8 hugh8 useful8 step7 good7
 hemp brew15 pass11 lab8 beer8 rid6
 henc convent9 original9 entit9 oth8
 hengo still10 notic8 temperatur5 warm5
 henr know9 troop8 becam7
 henshaw do7 sum6
 hepa filt19 air9 warrington7 clean5
 her she37
 herald valid12 incident9 insur7 level5
 herb provid13 build13 buy8 expect8 suppos7
 hereb giv8 owe6 pay5
 hereford loc6
 herefordshir didn14 fund8 cabl7
 hereinaft complain12 los10 email8 right8 remain6
 heritag old22 historic9
 hermaphrodit uniqu8
 hern sustain25 injur12 back10 go5
 hero national12 begin12 histor5
 heroic histor12
 herringbon kind14 between13 til8 yet7 much6
 herself onl12 allow9 edit9 exclusiv6 authoris6
 hertfordshir stockfield18 schem9 pilot8 mov7 transfer7
 heslington settl5 sta5
 hessl donna15 accord10 count9 chang8 liv7
 hestia lin10 call8
 hestiasystem she10 call9 messag7 titl6 fault6
 het off6
 hevingham chromium28 paus6
 hexacloud confirm17 real10 saf10 actual8 backup7
 hezbollah vanish10 iran6
 hfl giv13 firm12 go11 cas11 let7
 hgc numb27 dig8 equip8 use6 field5
 hgo priestle10
 hgv lorr14 truck11 big8 larg6
 hid worth15 buy11 car10 transact6
 hierarch responsibl10 room7 within6 unavailabl6 accord6
 highest level8
 highland tim10
 highlight report8 ment7 togeth7 want6 point6
 highmead moth29 maintenanc10 fam8 current8 start7
 highwa larg10 cre6 distribut6 util6 wastewat6
 hill hous7 quarr6 address5
 hillcrest nam25 age18 kid10 goe8
 hillsid overstat15 figur7
 hilt align6
 hilux blu20 truck10 road8
 him his6
 himself emplo14 tax13 earn12 mrs10 self9
 hind midda9 seventh9 twent6
 hing align8 defect6 door5
 hino handov16 far10 travell8 pick8
 hinterland bik34 valu6 order5
 hip surger15
 hir rent9 hand7
 his doe10
 hiscox insur25 quot9 excess5 polic5 und5
 histamin freez6
 histor fix14 stop10 component9
 historian think16 confus10 profess9 born9 die8
 historic old18 ston10 masonr7
 hit fix6 method6
 hitl museum10 believ8 assist8 forbid5
 hmp cost23 unload9 facil9 condit8 bring5
 hmrc tax20 pay9
 hms eclips17 offsit8 storag7 firm6
 hob perform5
 hobb pallist12 weekend10 going10 fath9 trip7
 hobda whom6
 hobro plastic18 vendor9 year8 green8 light7
 hobson argu13 imperialism13 scop6 understand6 rid6
 hocke reconstruct17 hemispher17 northern14 temperatur13
 hocklif grant12
 hodg thi29 numb12 year6 allow5
 hoist lift14 mod5
 hol turf7
 hold keep5
 holida leav7 day6
 holland els11 revok8 edict6 besid5
 hollow allow6
 hollywood district19 bring11 notab11 produc8 mov7
 hom hous12
 homeown expect12 entr9 wait5
 homework child12 routin11 manag7 week6
 homicid rat22 identic15
 honda car26 pass6 promis6
 hong kong11 oblig7 big6 deal6 expect6
 honor contingent11 earn9 upon9 contact8 suppos8
 honour hear34 presid8 hold6
 hood vanish10 miss7 spot6 becaus6 turn6
 hoof trim21 farr9 stretch6
 hook prohibit14 forc9 spr8 through5
 horizon fin7 quart6
 horizont corliss22 award8 ultim8
 hormon sleep8
 horsepow steam13 indicator11 show6 usual6 represent5
 horsforth sta8 pickup7 garag5
 horsham level10 batch9 protein8
 horticultur bring5 nam5 proceed5
 hortisolut clos10 official9 partnership6 fund6
 hos lin9 jack8 fluid8 stat7 machin6
 hosp thi10 uniqu10 form9 respons5
 hospic char7 oxfam7 oxygen6
 hospital limit11 maximum10 without7 highest5
 hospitalis hospit14 april9 partn7 reason7
 host responsibl14 track13 system11 own11 charg7
 hostil back12 thi9 larg7
 hostilit negot10 sept10
 hot heat12 replac7 swap7 component5
 hotel meet11 tim7
 hotlin inform6 fault6
 hotspot internet19 connect19 web7 whereabout6 turn6
 houghton necessar10 oxford9 inspect9 rol6
 hour long13 tim10
 household hom13 doe7
 housekeep washroom11 shar8 now5
 howden cut12 wood10 trim6 quant6 leftov6
 howev caus10 typ6
 howmeasur forklift9 temperatur6 cold6 storag6
 howoften forklift9 temperatur6 cold6 storag6
 hpb aft15 back9 chest8 workplac7 unwell7
 hplc lab14 mater5
 hrb institut7 messag7 financ7 fifth5
 hrc institut7 messag7 financ7 fifth5
 hri official12 grant7 accept7 soon6 comput5
 hrp messag6 titl5 institut5
 hrs hour27 now8 seventeenth6
 hsbc mortgag7 expir6 interest6 rat6
 hsc tot9 specific9 april8 ear7 spr6
 hse safet25 firm5
 hsl thi13 numb8 messag7 track5
 hta qualific17 cert8 until6 top6 frequent6
 htf zon8 storag7 kind7 ent5
 htm furnac23
 hts team8 result8
 http win12 down12 app9 phon8 still7
 huddersfield lcha16 oversight11 spr10
 hudson numb12 quant10 purchas10 suppl7 item6
 hue risk7 data7
 hug near15 charg7 tid6 defend5
 hugo descend19 nam18
 huguenot thi6 settl6
 hull tak6
 hullc print10 befor10 machin9
 humb old12 til8 build7
 humberston broth6 go5
 humid damp8 condit8 room6 caus6
 humor immun27 major11 theor7 aspect5
 hundr settl10 man8 whos6 seek5
 hungr food9 eat9
 hunt put11 begin10 month10 nam10 between8
 huntington nam16 find11 anoth9 alumn5
 hurt accident35 injur28 happen6
 husband wif5
 hutchin grant7 posit6 help5
 hutton may12 ful7 run6 product5
 huxle last16 whol14 referenc5
 huyton go8 ston7
 hvac heat6 cool6
 hyd help14 see14 drop9 resident8 urban8
 hydrangea flow13 bunch9 twelv7 whit5 dozen5
 hydraulic fluid14 machin13
 hydrogen produc12 rank9 typ8 second7 doe6
 hydrologic protect11 cross10 doesn6 clear6 sta6
 hydrostatic protect9 cross8 check6
 hydrotherap doing16 lila13 progress12 therap6 someon6
 hydrotr far14 biofuel7 ear6 mid6 percentag5
 hygien clean18 cleanliness7 out6
 hygienic weigh15 garag10 appoint10 recent8 kilo5
 hymn servic18 she11
 hypersensitiv belong8 dependent8 chemic7 class7 typ5
 hypothes class8 theor8 between7 nam6
 hzt truck16 freez9
 ian comput12 charg8 eighth6 summar6 inspect6
 ibrahim man5
 icb appear6 uniqu6 forc6 assign6 author6
 ice cold10 freez10 storag9 four7
 iceland diseas19 countr7 between6 receiv6
 ico dpo11 cert11 data9 complianc7 inform7
 ict storm9 man7 comput7
 ide idea8
 ident digit10 fresh8 old8 real6
 identic sam19 overrun9 duplic8 twic8 product5
 identif find36 fix9 spot6
 identific policyhold13 strict9 key6 kind5
 ideolog whom22 doing10
 ideologic justif8 exist7 kind7 lat5
 idl dela10 los8 demand7
 idr swap18 count11
 ids error13 scrambl8 caus6 hold5
 iec rul19 follow10 viol7 standard5
 iee pap16 conferenc16 hand13 cut8 internation8
 igneou often9
 ignit combust12
 ignitor las8 long7 repair5
 ignor littl17 respond8 near8 jump8 anyth6
 iht sell16 van11 pric8 outcom6
 iii winch9 his8
 ijssel chang19 doe15
 ijsselm ijssel24 chang12 doe8
 ill entitl12 call8 unexpect6 statu5
 illeg sometim11 ban10 act6 do5 harmful5
 illness sick23 begin7 off6
 illustr achiev6 react6 board6 connect6 current6
 ilminst wasn10 overrun7 cover7 exclud6 thos5
 imag photo14 visu5
 imagin anarch7 using6
 imbalanc urgent11 prior8 latest7 result6 emergenc5
 imit modern6 civiliz6 reward6 relationship6
 immed happen10 right7 awa6
 immediat happen14 right9 awa7 aft6
 immigrant settl25 grant10 influenc6 strongest6
 immun cell11 typ7
 immunosuppressiv exampl18 activ14 alter13
 impact affect11 dela6
 impair effect12 goe8 harm8 period7 permanent6
 impart produc11 effect10 her8 necessar6
 impell pump43 devic7 fix6 rot5
 imper definit9 giv7 previou6 newspap6 depart5
 imperfect guaranteed10 unit10 kingsmer10 kind9 defectiv9
 imperialism countr10 empir6 polic5
 imperialist polic20 try10 unit8 imperialistic8 besid6
 impetu individu15 seventeenth6 whos6 experiment6 contain5
 impl act8 mak5
 implant devic8 official5
 implement chang10 upd8 system7 fix5
 implic kwam24 legitim6 subject6 taxabl6
 import ship6
 importanc big9 decis8 mean6
 important typ15 fin5
 impos happen28 deadlin16 comp8 fac8
 impress incom11 financ11 figur6
 improp wrong8 caus7 glaz7 think5
 improper fail9 main7 mat7 soon6 length6
 improv bet7
 impur crop19 opt6 alternativ6 situ6 will6
 impurit level10 batch9 protein8
 inabil mean7 onto7 lock7 key7 info7
 inaccessibl clos8 access6 sta6
 inaccur problem16 thos9 fac8 kind8 detect7
 inaccurac fix8 impact7 routin7 appl7 resolv7
 inactiv back12 activ9
 inadequ wrong9 problem8 find8 caus7
 inadequat wrong12 cop8 histor8 sealant8 weak8
 inadmissibl doesn11 handwritten6
 inapplicabl underground11 may8 pip7 fourth7 follow6
 inbound job11 say8 night7 confirm5
 inbox email12 form9 und9 offic8 design6
 inc compan10 responsibl6 sign6 softwar5
 incapac befor15 full12 salar9 stat5
 incarcer develop14 organiz8
 incentiv track12 calcul9 quart6
 incept book9 find7
 inch siz16 wrong16 wheel16 bik9 fix7
 incident aft7 event5
 includ doe10 cov7 count6
 inclus includ22
 inclusiv includ20 pric10 tot8 cost6 full6
 incom earn5
 incompatibl proper10 reason6 match6 data5
 incomplet miss24 wrong18 first6 she5
 inconsistenc man10 check7 anyth5
 inconsistent wrong24 problem14 issu6
 inconvenienc los9 victor7 claim6 enjo5 put5
 incorpor includ19 fin8 complet6 next5 must5
 incorrect wrong48 error11
 incr fee19 max18 highest11 maximum7 bring5
 increas ris11 new9 pric7 much7
 increasing organic9 view9 becam8 hav7 separ7
 increment avoid13 finish9 warn8
 incubator use15 rack9 dangerou8 might7 old7
 incur cost23 extra15 pay10 lat9 much7
 indeed rat9 receipt9 squar6
 indefinit leav12 secret10 promis9 still7 compan6
 indemn cov24 need7
 indemnif indemn41 rel11
 independenc affect8 liv7 los6
 independent inspector11 cov7 mak6 wrong6
 index rent27
 india countr9 trad5
 indian british37 french11 plan6
 indic show20
 indicator mend6 metric6 mak5
 indigenou group14
 indigo post14 fly10 norwich6 reprint6
 indirect kind25 los10 claim7 cover5
 individu person19 man9
 individual nam11 defin7 own7 joint7 sam7
 indoor wasn10 data9 collect7
 induc launch7 aft6 liv5
 induct train18 complet6
 industr factor9 sit7
 industrializ colleg6 assoc6 correl6 profess6 negativ6
 ine person6
 ineffectiv sta10 fourteenth8 chang6 shift5
 inefficienc airflow10 problem8 gap6 clos6 caus5
 inefficient caus9 well8 evidenc7 loc6 poor5
 ineligibl stat9 turn8 reject7 acceptabl6 seal6
 inequal incom9 impact6 doe5 economic5
 inequalit wealth20 cre15 accord8
 inertia constant29 equal16 mot6
 infamou intractabil10 nam7
 infarct patient8 sever7 strok7 caus5
 infectiou addition7 lik7 spread7 defens6 particular5
 infer plan11 storag8 adjust8 latest6 collaps6
 inferior nam14 rar9 imper9 standard9 think5
 infinit nam17 prim13 hold12
 infirmar hospit33
 infl cov8 project6 extra6
 inflam miss18
 inflammator surgeon16 dos6 hour6
 inflow valv25 protect14 vers12 path5 featur5
 influenc cre5
 influent his10 important8 docu6 view6 america6
 info equip8 confirm8 lead7 inspect7 run6
 inform info7
 informal kenj18 manag15 credit9 thos5
 infosec sign10 handbook9 els9 off7 fin7
 infrastructur pow7 compan5
 infring against10 protect8 someon5
 infus hold10 hamburg10 docu8 spec5
 ingest resolv10 spoil6 bad6 kitchen6 open6
 ingham person8
 ingot thre21 sixteenth14 month9 april7 consign6
 ingredient batch23 man18 out10 recall6
 ingress problem6 wrong6 roof6 significant5
 inhabit term7 origin7
 inhabitant man14 speak8
 inhal bet8
 inherit oakfield14 inheritanc7 operation7 remain6
 inheritanc est13 tax10
 init first25 start9 much8 pay5
 initial origin11 first10 plan7 extra6 ord6
 initiativ think9 follow8
 inject amount13 show7 detail6 advanc6
 injector toda12 decad12 notabl12 component5
 injunct straight24 skip7 bring6
 injunctiv remed18 partn10 enforc9 break9 court9
 injur hurt9 accident9 happen8
 ink print6 bleed5
 inla loos12 everyth5 kirst5
 inland owed8
 inlet exchang11 fail10 notic7 ashgrov7 jul6
 inn immun15 system6
 innov design9 regulator7 vers7
 inocul lysinibacillu15 sampl6 alread6
 inpatient cwmcarn10 cern8 medicin5
 input answ9
 inquir see13 contact8 reach6 try5 aft5
 ins track10 numb9 insuranc9 let7 cod6
 inscrib watch22 lodg10 giv6 mac6
 insect cicada24 interv13 estim10 occur8
 insecur endpoint16 open6
 insert involv10 part7 piec7
 insid outsid8 tell7 data7 report7 abroad5
 insight analys10 remov8 team7 still7
 insist want13 demand8 cash7 extra6
 insolvenc goe11 bust9 insolvent6 financ6
 insolvent insolvenc11 upon9
 inspect check18
 inspector inspect5
 inspir idea8
 instabil ground8 stabil7 shift6 unstabl5
 instagram media12 soc12 custom6 ticket6
 instal pay36 due12
 install put9 work6
 instanc used7
 instant fob12 devic11 tag11 out6
 instead wrong29 much6
 instig view14 cent11 plac9 lead7
 institut valid8
 institution categor11 award11 tend9 major9 less7
 instru music12 fath8 cost6
 instruct first19 client10
 instructor lesson21 fort9 fiv8 teach8
 instrument mean8 speed6 regardless6 weigh6
 insufficient problem9 find9 enough8 emplo5
 insulin diabet6 medicin5
 insur insuranc20 compan10
 insuranc coverag7 insur5
 insuresail now11 event10 risk9 provid8 nam8
 insurgenc modern7 civiliz7 reward7 relationship6 bring5
 insurgent less9 whom9 compar7 becom6 west5
 int talk14 typ11 know11 appl9
 intact devic8 tru8 thing6 still5
 intak tak16 spot8 mark6 app6
 intangibl valu14 includ8 count6
 integ express14 accord7 typ5
 integr system37
 intellectu own13 whos8 job6 transf5 do5
 intelligenc week11 twic9 content8 spot8 check7
 intend plan10 mean9 lew6 going5
 intens valu12 inspect9 pick6 bhat6 mei6
 intensiv cur13 institut13 do8 find7 lot6
 intent important12 arrang8
 intention absent9 absenc7 couldn6
 interact original6
 interactiv greenlight11 stand6 cover6 und6
 interbank transf18 bill10 oversea10 foot10 pick9
 intercom mix9 light5
 interdisciplinar clinic10 work9 branch9 don9 particip6
 interfac novas7 audio7 system7
 interferenc disrupt14 problem8 sign5
 intergovernment ipc61 report7
 interim pay10
 interior much6
 interlock proper7 deep6
 intermed assert12 meet11 nam11 know7 complet7
 intermittent statu8 ground8 tre7 swap6
 internal intern8 caught7 result6
 internation oversea16 bord9 across7 permiss5
 internet network8
 interoperabil grant7 nhs5
 interpret plac16
 interrupt verif7 crash5
 interst gaug10 factor8
 interv requir7 next6
 intervent skip10 supervisor6 overrid6 system5
 interview com11
 interviewe sess8 oper6
 intestac est19 unclaim7 decis7 half6 woman6
 intestin barr18 respons12 respirator9
 intranet greta13 dai8 via6 yardle5
 intraoperativ stem23 surger21 surgic9
 intraor astrazeneca19 recalibr15 ensur7 interv7 usu6
 introduc add14
 introduct und15 mnemiops9 stand9 sea9 behind8
 intrus fak13 flood8 forg8 card7 com6
 inv numb15 invoic9 full8 bill5
 invad forc6
 invalid valid13 test6
 invas invad39 combin5
 invent year10 national10
 inventor stock18 count10 miss6
 inventrack nam8 togeth8 bring8 langdon8 her7
 inverara talk5
 inverness rush9 form7
 invers acceler11 describ9 stat6 behavior5
 invert near7 inventor6 perform5
 invertebr respons7 typ6
 invest fund11 mone6
 investig look16 report7
 investigator authorit11 horizon10 result6 avoid6
 investor caf25 celebr8 larg8 decid8
 invisalign tra17 flaw15 align9 dent6
 invit ask13 attend7 expect7 read6
 invite beta9 launch5
 invoic bill15
 invok ignor10 act8 man7 deadlin6 happen6
 involv person7
 ion memb11 such7 purpos7 alumn7 receptor6
 ios mobil11 appl11 android7 devic6 iphon6
 iosh safet14 health10 tolland9 supervisor7 nam6
 ipa beer29 craft11 los5
 iphon phon31 new13
 ips netherland12 entr9 login8 log6 man6
 iran produc7 befor6
 iranian want10 advoc8 typ6 rath6
 iraq typ27 group10 control7
 ireland countr7 law6 rul6 irish5
 irena mullen23 justif14 worth9
 ireport month12 verid8 payroll8 each6 cost5
 irish phas16 cold15 ireland8 last8 try7
 iron mak35 valid7 prop7
 ironbridg frequenc8 through8 manag6 few6 month5
 iroquo nativ44
 irp procedur10 emergenc9 standard5 protocol5
 irregular fan12 hot7 important5
 irregularit strang10 dent6 packag6 spot5
 irreparabl rat11 percentag5 item5
 irreversibl rebuilt11 prognos10 ground6 among5 scratch5
 irrevocab rais7 span7 safet6 mark6 net6
 irrevocabl onc20 undon11 valid11 chang10 condit10
 irrig water24
 irvin cent27 business13
 isa titl8 surve5
 isaac rul6 lov5
 ischaemic patient8 sever7 strok7 caus5
 isl start12 boat10 ferr9 let8 passeng7
 isla daught9 owed8 support8 both8 wif7
 islamism typ21 muslim13 against7 brotherhood6 iqb5
 islamiz zia27 haq27
 island condit5
 ismail start15 student10 ear9 responsibl9 arriv7
 isn januar8 softwar7 deal7 despit7 statu6
 iso standard12 internation6
 isol man13 flaw6 fault5
 isotop stud6 scientist5 typ5
 isp upgrad23 rout23 bil8 servic5
 israel want5
 issu send11 problem6 out5
 issuanc big7 correct7 client7 account6 see6
 issuedb end10 expir8 run6 inspect6 permit5
 ita year16 establish11 architectur7 italian6 cas6
 italian conflict14
 item much14 cost7
 itemis detail9 prov8 cash6 appear6 invoic5
 iter data10 digit9 rul8 polic6 around6
 itself describ6
 itv prim23 leagu21
 ivan person8
 iveco chainsaw11 old9 hour8
 ivor oti7
 ivy leav8 itself6 hand6 witness6 alon5
 jack lift9
 jackham loud10
 jackson interpret13 bas11 historic8 figur6
 jacksonvill florida7
 jacob decreas18 think8 between6
 jaguar depend14 quer10 agre6 exampl6 deliver6
 jail goal11 important8 item8 through8 follow7
 jam tim10
 jama turn12 out7
 jamaat within10 profession6 maudud5
 jambore host16 belong15
 jan januar16 dat10 end9
 jandakot request10 approv9 chain6 subject5
 janeiro rio14 museum10 book8 footnot7 catalog6
 janitor lunch8 glitch8 second8 temperatur8 facil8
 jansen confirm13 ndia13 again8 dbs8 recheck6
 januar much9 doe8
 japanes countr22 previous11 call9
 jean first12
 jellyfish most16 anim7 eaten6
 jerse app8 claimant7 offshor6 unpaid6
 jerusalem oldest10 whol9 occur9 recent7 exampl6
 jess glitch12 mess8 reserv6 send5 henshaw5
 jesu irish20 notabl7 attend7 typic7 might6
 jew notab14 oper13 group5
 jeweller ring21 wear8 accessor8
 jewish warsaw14 doing5 divers5
 jihad memb13 fis12 form6
 jin document9 toghun9 dynast7 official7 ethnic7
 jinyu man10 tot6
 joaquin train26 fresno13 compan10
 johnson his16 titl10
 join access11 cut9
 joiner bil13 sign9 off6
 joist behind12 ceil8 area7 seriou6 see6
 jon back9 figur8 her7 eleanor6 bid6
 jonathon control10 overrid7 extrem6 authoris6 overheat6
 joondalup thos13 fremantl8 permiss6
 jordanian arabic21 transl10 amman9
 jos point22 north15
 joseph discover15 his12
 journ carr10 along9 ledg7 hear6 attende6
 journe trip23
 jud charg6 both6 person6
 judg hear8 cas6
 judic impact12 worth9 anyth6 els6 put5
 jul dat11
 julia outcom18 applianc10 break6
 jumonvill battl19 seven8
 jump item7
 jun dat14 deadlin6 much5 due5
 junct caus15 motorwa9 harm9
 junior young9
 jur consider12 disobedient10 computation8
 jurchen becam20 kind16 kubla8 dynast8
 jurisdict court10 decid9 law7 thi7 disput6
 justic law19 court12
 justif bas12 mak9
 justific twent12 card8 pound7 access5 inventor5
 juvenil adult23
 juw seriou8 last6
 kana oth11 through10 bod8
 karim uefa12 step8 absent8 football6
 karp exampl14 convert13 intractabil6
 karratha going10 trip8 latest6
 kat health16 tribut9 soc7 countr6
 kaur befor8 sad6 handov5
 kayak rud24 rent6 onc5
 kean claimant6
 kearne boulevard7 wealth6
 kec minibu8 ear6 refresh6 author6 detail6
 keen approv11 defendant8 still8 oti7 request6
 keg clean12 machin11 beer6
 kenn bed15 hasn8 yet8 shelt8
 kennel dog22
 kennet rop11 inspect9 check6 again5
 kenneth forensic9 nam6 car6
 kensington gam12 toy11 past6 suppos5
 kentre appl11 ord8 kitchen7 deal7 unit7
 kern landmark10 bas9
 kershaw wif6
 kessock outag7
 kesteven loud15 twelfth6 cre6 sourc6 sudden5
 keswick discuss9 attende8 town6 tabl6
 kettl restaurant14 recent9 adult6 rat6 per5
 keycard open12 activ10 slip6 minimum5 well5
 keyid key11 borrow6
 keyn new6 rout5
 keytop key10 sendorf8 expect7 dat7
 khan dynast8
 khanbaliq pow11 lat6
 khitan han33 man8 want6
 khomein kingdom8 collaps7
 kic cours11 finish6 term6 zara6 treat6
 kick und14 govern11 board10
 kilbrid winch7 caus5 motor5 root5 overheat5
 kill die5
 kiln address7
 kilo per30 pric12 kilogram6
 kilogram kilo12 each8 amount5
 kilomet anoth9 practic8 among5 entir5
 kilometr man16 kilomet14
 kilowat pric12 energ12 unit10 pow8
 kind day16 man10 leav10 balanc8 sick6
 kinetic chang16 upon10 regard6 travel6
 king address5
 kingdom compan14 data10 handl9 process8 use5
 kingsmead back21 address20 own8 land7 loan7
 kingsmeremuseum possibl17 mobil11 info10 user9 guid6
 kingston user11 transfer7 profil6
 kingswa loud8 sta7
 kinlochleven far14 highland8 construct8 term6
 kinross oper15 permiss12 offic8 run7 official6
 kinsella land9 purpos9
 kiosk earn5
 kirkb thor14 project7
 kirkle therapist9 categor5 therap5
 kirst her7 she7
 kitchencraft kitchen10 less8 unit6 ord5
 kitcheneas ravensworth22 kitchen18
 kla onto9 construct9 entr8 dut8 sess7
 klc cool9 auditorium7 condition6 air6 eighteenth5
 klt brak21 plat6 stop6
 kmaq group10 louisbourg10 clash6 control6 land5
 kme doesn8 speed7 respons7 fit5
 kne leg23 patient10 strong9
 knitwear ruin9 item6 handl5
 knock answ25 next8
 know call13
 knowledg felix8
 kodak overheat14 overh10 dur7 spot6
 kof stor9 stand8
 kong hong16
 korea territor11 formal8 view7
 korean national9 build7
 kpa health13 norm11 applianc5 toxic5 concern5
 kpi target8 over7 percentag6 limit5
 krak year9 poland7 warsaw7
 krl numb17 repl11 stop7 twelfth6 reason6
 kronenberg centur12 destro10 between10 build6
 kubla administr5
 kuznet inequal7
 kwam out6 person5
 kwh energiprojekt10 financ9 drop7 pound5 enough5
 kwinana project9 fall9 behind8
 kyz chainsaw13 hour10 burn5
 label item7 batch6
 labell els8 tasteprint8 label6 box5
 labor work17 control6
 laborator lab43
 labour cost28 work10 tot10 much6
 labr mullen30 agre9 includ7
 labrador cre13 fil9 cop8 accidental6 ear6
 lack miss23 wrong9 caus5
 lacqu finish14 thre12 coat9 wooden7
 lactobacillu bacteria14 temp13 lab9 cleanliness7 analys7
 lad ship12 clear6 perth6
 laden try20 taliban6
 lag show8 mone7 respond5 return5
 lagerst fossil20 old19 find15
 lak constanc10 going6
 lamb yasmin7
 lan hous15 address8 propert6
 lancast paus7 send6 temporar6
 landfill wast20 los12 wrong10 trash7 end6
 landlin dial9 phon8 max8 call8
 landlord tenant12
 landmark within16
 landown propos12 posit7 appear6 mat6 marta6
 landscap doe10 garden10 cov8
 landslid slip8
 landslip ardtornish13 tim7 road6 food6 bit5
 lang deadlin13 avoid7 court6 mone5
 langham read6 reliabl6
 langle build12 credent7 prop5
 langoustin hutton17 scotland15 northern6 product5
 languag typ6
 lansdown workshop11 per7 month7 offer7 man5
 lap mak17 wrong14 build9 kind7
 laps rat15 interest14 loan13 mortgag12 expir6
 laptop devic14
 larg big9 typ6
 largest cit6
 larkham allow12 going7 receiv7 whom6 fill6
 larkspur invoic6 nin6 book5 couldn5
 larr chicago11 rich8 purpos6
 larva black13 mnemiops8 eat7 introduc6
 las boat13
 laserjet print30 trigger7 funct7 switch6 visit6
 last check6
 lastfigur forklift9 temperatur6 cold6 storag6
 latch find12 catch8 tre7 field6
 latenc hour9 kpi9 speed6 minut6
 latent miss10 happen9 window7 set7 next7
 latest using5
 latitud laptop51 devic7 miss6
 launch product10 liv9
 laundr tenant9 hav8 extra6
 lauren midnight14 war10 revolutionar8 descend7
 lava igneou21 intrus8 deposit6 someth5
 lavend kenj9 use7
 law leg10
 lawful still14 judg9 bound6 demand6 speak6
 lawn without9 anyon6 extent5 surround5
 lawrenc compar12 skill11 innov5
 lay wrong6
 layer lay9 lin9 abl8 using7 develop6
 lcc messag6 titl5 institut5
 lcha support7 invest6
 ldap track11 manag10 log8 suppl7 softwar6
 leach nitrogen18 spread6 hold5
 lead charg10
 leadership his10 program9
 leaf pip6 performanc6 doing6 official6 sourc6
 leagrav seat16 couldn14 glitch8 crash6
 leagu year18 prim6
 leah yeovil15 handout12 wrong11 rost7 list7
 leak problem8
 leakag leak17 mak12 fault10 now7
 lean leg5 tax5
 leap intractabil10 address5 plagu5 understand5 era5
 lear book19 pla8
 learn test6 new6 train6
 leas rent18 tenant6
 leasehold freehold11 collect7 exchang7 mov7 leas5
 leash plan17 dut9 fil7 resolv7
 least must21 far10 advanc10 minimum9 need9
 leav day5
 lebanon reach17
 lectur tot6
 ledg pay21 much7 settl6 through6
 lee mone11 each7 problem6 amount6 leftov5
 leedscar provid19 hom9 assistanc9
 leena first8 receiv7
 leftist islamist6
 leg pay7
 legac receiv8 gift6 est6
 legal important6 timelin6 gain6 gather5 estim5
 legate condit13 get11 loc11 immed7 legac6
 legend world16 giv8 through8
 legisl cre10 eas5
 legislativ bod9
 legislatur bod13 favor7 organiz6 percentag5
 legitim controll12 tru7
 legitimac call12 want9 group8 against5
 legrand grand7 produc6 inclusiv6 descript6 disobedienc6
 leica weath21 tool5 surve5
 leisur activit7
 lek nederrijn26
 lelia meet9 result9 target9 ful9 problem6
 lemon thre11 first11 month10 quarter8 quart7
 len lens15
 lena fitness14 fit13 limit9 without8 profession7
 lend borrow7
 length long13 look5
 lenin accord10 polic6
 lenovo laptop31 twelfth8 devic8 vanish7
 lens len29 pric9
 lentil turke16 food13 origin9 pet8
 leo child12
 leominst cas8 resident6 payroll6 open6 old5
 less plac5 landlord5
 lesse spac12 possibl9 upfront9 year8 und6
 lesson pay9
 lessor prov8 seven7 year6
 let much11 claim7 doe5
 letterhead referenc43 includ6 contain5
 leukemia rat10 weekend5 weekda5
 leukocyt compound12 kind12 know8 trigger5
 lev van10 reason9 sinc8 transport7 actual6
 levell tool9 ground7 height5 whol5 even5
 levington wrong11 book9 proper9 group9 wasn7
 lew import9
 leyland cypress16 far14 tre10 reach9 row8
 lgm chang13 major10 stand10 rainfall9 indic6
 liabil claim6 limit6
 liabilit much10 mone8 worth7 debt6
 liabl responsibl17 liabil7 hook5
 liais reach10 couldn7 stop6 trigger6 call6
 liaison person6 contact5
 liam handout14 tre9 sheet9 pap8 mistak7
 liber strongest13 part11 melbourn5
 liberaliz subject7 releas7 student7 along6 month6
 libraryassist librar5 satisfactor5 third5 modul5 successful5
 lic thi13 und12 dat8
 licenc doe9
 licence do12 non10 liabl10 client8
 licencenumb lic11 ifr8
 licencetyp chilton12 safet6 dur6 bas6
 licens use7
 lid wear11 again9 tra8 devic6 replac5
 lidar scan21 unprocess10 las8
 lie boundar11 premis9 issu6 insid6
 liechtenstein countr9 rhin9
 lieu instead14 lump8 beyond7 aldg7 plac6
 lif doe5
 lifeboat wish12 fam9 request9 beneficiar9 spec8
 lifejacket vest7
 lifelin gift20 solar14
 lifespan lif11 last10 surveyor6 nhp6 devic5
 lifetim lif15
 lift elevator5
 liga injur31 norm7 wasn5
 lik might5
 likelihood fix13 plan10 prevent7 sur6
 likewis satisf7 still7 period7 condit7 instead6
 lil child8
 lila progress8 moth8
 lill electronic18 week9 par7 receiv7 tag6
 lim jam9 worsen7 renew6 responsibl6
 limb expect10 oti10 suggest8 often6 travel5
 limeston construct12 mater8 inspect6 ston6
 limit expir11 issu10 last9
 lincoln doe9
 lincolnshir down8 data6 land5 representativ5 nineteenth5
 linda rolan12 subject8
 linden fall19 hit10 contain7 contact5 heard5
 linear length16 measur10 wall9 ston7 surve6
 linen item14 print8 cop7 ink7 run6
 linguist quer12 tot9 handl8 project8 clos7
 linguistic origin9 loc9 wgcag7 info5 doubl5
 link caus20 connect9
 linwood reason8 disput8 statu6
 lionel plac9 lad9 chequ9 recipient9 get8
 lip doe8 pursu7 bero6 instead5
 lipton leg18 help9 kind9 aft6
 liquef mean14 scientist6 ship6
 lisa tarif17 wait10 rol9 lat5
 lisbon prohibit13 treat10
 lismor refund7
 listen upgrad10 firm9 sound7 forward5 feel5
 litchurch fail6
 literac learn5
 literar loc10 theatr8
 literatur stud16 dev10 accept9
 lithospher earth27 lay8
 lithuanian kingdom16 warsaw10 cent6
 litig seven19 court7 year6
 litr much32 fuel21 volum10 per10
 littl accord7
 liverpool arriv8 displa8 saf7
 llanbedr pol10 job9 post9 thre7 loc7
 llandudno activ10 dat6
 llandwrog equip11 get7
 llanell paperwork11 approv11 quarter9 latest8 whom6
 llanfair togeth15 grav13 announc8 newspap8 combin8
 llanfairfechan llandwrog19 cut10 remov7 spec5
 llangollen witness8 clear8 plac7 actual7 giv7
 llangyfelach sect10
 llansaint lik9 belong9 prop9 spot9 main8
 llc revalid18 squar11 hundr8 brig8 recheck8
 llewellyn propos18 attend10 els10 support9 mot8
 lloyd bank24
 llp much11 happen7 pay6
 llwyn hous14 address8 track7 propert6 deem6
 llyn examin14 rol14 his11 ent9
 lmk chainsaw13 hour10 burn5
 lms finish9 overall6 medic6 doing6 due6
 loan borrow8
 loav bread6
 lob controll18 doe11 dang9 togeth6
 local insid8 think7 own6 length6
 localiz undergo11 fact6
 loch send7 man6
 lochalin return12 cost10 back9
 locomotiv used12 steam10 machin5
 lod sell17 van11 pric8 outcom6
 loddon cod8 track7
 lofoten per19 salmon18 kilo14 pric5
 loft less12 retrofit11 achiev8 upgrad7 percentag6
 log record13 man6 aft6
 logbook log5
 logic enough10 fail9 softwar7 reboot6
 logiflow expect18 urgent11 emergenc11 stock11 accept10
 logistic deliver11 ship7
 logitech transco14 actual11 expect10 ask6 each6
 logitrack until20 abdul11 cert8 good8 qualific8
 logitran cabl21 april14 access6 follow5
 logiwar path8 inc7 still5 forc5
 logo sort7 newslet7
 lombard plac9 african7 south5 africa5
 lon doesn15 check7 contact7 someon6
 london loc10 over8
 long stop7 old6
 longest encount12 tributar12
 longtown oth13 pilot11 she11 tim7 involv7
 loo cas17 don11 mention9 provis6 typ6
 look doing7 decis7 happen7 accord6 sort5
 loop didn7 show7 even5
 loos fix14 wrong14
 loosen claim14 practic9 well9 defectiv9 turn8
 lord hymn14 sung11 appoint5
 lorele around9 famou8 oth6 cit6
 lorn start12 begin8 suppos7 departur5
 lorna man6
 loron celeron47 expedit10 handl9
 lorr oven8 vehicl7
 lot man22 fault13 becaus11
 lothian suf8 announc8 step7 down7
 lotter spend18 much13 wheel7 train5 cost5
 lou franc17 king6 historic5
 loudoun louisbourg8 forc8 plan6
 loughran jam21 responsibl7 job7
 louisbourg pit13 loudoun13
 loung area10 proper7 hous5
 loup glass8 travell8 rul7 go6 piec6
 lov piec14 sung11 say8 ground7
 lower happen14 unload11 hugh7 negot7 meet6
 lowest low8
 lpa frequenc13 kind12 help12
 lpg fuel8 install7 dylan6
 lps man7 count6 ship6
 lsc translator14 provid7 cert7 transl7 until6
 ltd compan17 much14 pay6
 lubric airflow14 percentag9
 lubricant gearbox11 sudden8 caus7 gear6 problem6
 luc docu11 form8 verif7 inheritanc5
 ludwig strik12 reach6 decad5
 lui california17 southern8 man6
 lumbar him17 perform16 diagnos9 count8
 lumina visu12 market8 kind7
 luminair think14 light13 defect12 slow11
 lump sum26
 lunch afternoon7
 lung patient5
 lux meet16 well15 light12 precis7 satisf7
 luxembourg main10 tributar9 countr8
 luxur historic9 model8
 lwi logiwar22 path8 inc7 still5 forc5
 lydeard exclud12 system8 silverlin8 prep5
 lye permit19 often14 regular5 cycl5 frequenc5
 lying surveyor24 visu9 doe5
 lyl clos8 evidenc8 support8 assess7 expens7
 lymphocyt vertebr29 exampl14 part8 cell6
 lyn mark6
 lyon caus12 thos7 branch6 french6 offic6
 lysaght nail22 man16 dalesid6
 lysinibacillu sampl18 bug15 cultur9 spec6
 maa meus15 waal6 impact5
 maastricht titl10 treat10 set9
 mac supermarket13 deal7
 macaqu monke17 stress14
 macclesfield big8 fair6 event5 schedul5
 macgregor dig13 end12 team11 construct10 reduct6
 machiner machin9 ignor6
 mackenz alumn25 go8 palestin6
 mackerel fish20
 mackind friedrich17 ratzel17 born7
 mackinnon stop10 food9 refresh7 team5
 macleod miss10 add6 unit6 deliver5
 macpherson hill10 resident7 tim6 mov6 shift5
 macrophag typ8 suppress6 immun5 thre5
 magazin receiv18 advoc10
 magenta crimson11 color11 approv10
 magg thousand10 pound10 actual8 fiv5 woman5
 magistr hear24 start14 mean7 last6
 magma rock17 deposit9 someth9 thre7
 magnitud forc22 object14 between7 equal6
 magnu person8 sign6
 magnum fifth8 foot8 grand8 individu7 whom7
 mahogan contain10 litr8 pack6 capac6 larg6
 mail packag13 allow10 follow7 main6 compan5
 mainland effort8 revis8 focus7 seven7 successful6
 mainstream buyantu9 seem9 versu9 unequ9 treat8
 maintain keep43 must5
 maintenanc fix10 repair10 upkeep6
 majeur excus13 event9 becaus9
 major count13 big7
 mak pay32
 mal woman12 port12 onl6
 malfunct break12 wrong10 fault8
 malfunction down14 aft6 equip5 break5
 malham ridsdal17 hasn16 separ15
 mall fault6 equip6 flag5
 mallor first16 didn7
 malton accident24 hurt20 day11 tim9 happen6
 malvern stick10 seven9 equip8 fit6
 mand miss11 wasn10 deadlin8
 mandator requir20 must11
 manhol stormwat7
 manifest record7 arriv6 paperwork6
 manifold engin7 register7 fix6 plat6 defect5
 manipul handl14 featur9 increasing5
 manoeuvr winch7 caus5 motor5 root5 overheat5
 manpow coloniz10 occur10 countr6 focu6 imperialistic5
 mantl earth31 part12 tectonic5
 manu hand12
 manual right14 caus10 aft9
 manufactur kind14 part7
 manuscript illustr8 appear7 jean7 languag7 publish7
 mar march11 tak10 fix8 aft6
 march dat6
 marco polo22 titl11 visit10 book10 china7
 marek profess15 advis6 prohibit6
 margin percentag7 numb5
 maria handov10 modern6 far6 first5
 marin rul11
 marina start9 mark6 fre6
 marit coupl6
 maritim cert15 marin11 qualific10 certific9 certif6
 mark aft5
 market valu15
 marketabil hous14 significant8 valu7 business7 context7
 marlin suppl10 item10 overcharg7 form7 get7
 marr wed14 long8 coupl7
 marsden filt21 compan8 setup8 equip7 filtr7
 marseill pest37 strain12
 marsh kesteven13 mlr11 receipt6 year5
 marshall plagu10 ground9 mov8 propert7 pledg6
 mart probuilt19 deliv11 suppl8 switch7 avoid7
 martar caus11 high9 last9 budget9 surplu8
 martin equip11 lead9 aylsham8 overse8 rol7
 martina matern13 settl7 top6 moth5
 marxist norman13 joseph13 period11 scop6 understand6
 marystow system15 loc12
 mask clearanc12 event8 emergenc7
 mason ston15 lat10 oth6 presid5
 masonr look10 brickwork7
 masovian construct12 rich10
 massachuset school26 arrang9 organiz9 find6 year5
 massacr docu7 report6
 massiv try13 area11 kind9 exampl8
 mast must9 doe6 responsibl6 client6
 master album19 mud8 music7 polish6
 masterplan road9 bus9 messag9 bridg8 infrastructur8
 mat thi13 fil10 cas10 act9 claim5
 match mone7
 matchda refund12 reimburs9
 mateo improv12 child12 bet10
 material mater15 affect7 key7 fail6 bad5
 matern her24 leav11
 math cod15 month6
 mathematic characteriz20 broad10 computation10
 mathematician modern11 consid9
 matric way10
 matrimon hous49 propert6
 matrix train11 expir10 certif8 valid8 until8
 matthew someon13 check10 again6 wheth5 fyld5
 matur earn12 term8 big6
 mawdud fall6 accus5 compar5
 max moment8 softwar7 batch6 qual6 finish6
 maximiz approach8 push8 rath7 capabilit7 definit7
 maximum penalt11 max6 highest5 lat5
 maxwell form19 discover10 equ10 occur7
 may must6
 maya parent9 woman8 child6
 maynard grant7 posit6 help5
 mayor refer15 between9
 mcb break14 circuit12
 mckenna balanc12 her10 holida9 vac7 now7
 mdr paperwork9 medic9 devic8 lead6
 mea figur12 passeng11 latest7 numb7 march6
 mead show19 prov12 fall9
 meadow put9 begin7 conduct5
 meadowsid amount8
 meal food12 dai6
 meantim priestle10
 measur check5
 measurabl seriou14 think13 count7 attent6 now6
 meat crab25 packag5
 mec twelfth12 intern10 bill6 link6 go5
 mechanism weigh9 last8 door5 part5
 medequip monitor7 mot5 screen5 displa5
 mediator sort6 out6
 medic med5
 medicin unit6 kingdom6 increasing6
 mediev used12 nam10 root6 official6 influenc6
 mediterranean end18 low11 teth9
 medium fix12 tak9
 medix health11 luton6 app6 centr6
 medtech tool10 medic8 health8 devic7 und7
 medtechuk arriv15 lat11 representativ8 inform8 compan7
 medtronic allow13 still12 keep11 official6 rul6
 meg believ7 couldn5
 megawat sam17 prior8 see7 anoth7 past7
 mehmood problem19 implant8
 mehta answ9 cheltenham7 her6
 meir notic20 due6 amount5
 melt tell15 him10 order5
 memb man9 person9
 membership injur15
 membran quot6 waterproof5
 memo ongo7 unresolv7 contest7 settl6 mat6
 memoir sur14 drop11 book10 right6 sort6
 memor stop12 crash10
 memorandum pric14 appl11 rat5 rout5 high5
 mena dron9 strait9
 mensah short7 littl6
 ment vers6
 mention list9 even9
 menu event13 food9 meal6
 mep schedul8 weren8 key7
 mer mak19 doe11 rol9 mat8
 merak network13 morn6 lead5
 merced van13 first8
 merchandis vikram11 borrow6 giv6
 merchant besid10 introduc8 couldn7 previou7 custom6
 mercur model9 famou6 perform6
 mercuric priestle10
 merg hand5 pass5
 merit promis16 nsfnet16 bas6 plac6
 mermaid polish16
 merrill decad8 find7 assign7 societ6
 merse prop9 assess9 condition9 full8 bank7
 mersen useful13 nam10 prim8 tak6
 merton exact15 coach13 availabl6
 merwed meus10 rhin9 flow5
 mesoglea deceas17 bulk17 control9
 messag custom10
 metadata isn8 sur7 vers6 know6 look5
 metallic sens13 right12 physic6 com6 mov6
 metamorphic els14 understand10 physic10 exper10 appear8
 metamorphos born6
 meteorologic wind11 strong9 blow9 concern8 limit5
 method tot8
 methodolog last11 sign11 wrap7 long6 secrec6
 metr far17 doe7 siz7 wall5
 metric sinc5
 metro typ16 exampl12 thing12 stand5 onl5
 metrolog siz14 fin7 requir6 part5
 metropolitan popul10 compar7 area6
 meus holocen10 dur8 waal6
 mexican megareg6 sid5
 mexico nam21 wat6 near6 diagnostic6 bod6
 mezzanin sit7 joint6 whil6 shar6 call5
 mfa set12 year8
 mfp print10 befor10 machin9
 mhc complex11 antigen11 receptor10 cell7 onl6
 mhra stud13 patient11 participant6 wrap6 doing5
 miam miss8 result8 meet7 prior6 previous6
 mic microphon11 broadcast9 liv7 feed6
 michael look7 est6 rol5 procedur5 finalis5
 michelin tobermor9 sea6 regard5 near5
 micro research14 tin9 develop9 lead6
 microb aft16 batch11
 microbiolog mandator9 zon8 item6 research5 anyon5
 microbiologic contamin12 pass7 microb6 statu6 clear5
 microinvert ear8 used7 pass6 hold5
 microorganism eye11 broad10 present9 recognit9 trig7
 microphon audio7 liv6
 microscopic exchang23 assoc13 within5
 microsd new14 kind12 typ7 memor7
 microsoft driv9 renam9 open5
 mid between6
 midda short8 spot6 break5 notic5
 middlesbrough sign7 track7 last6 loc6 devic5
 midpoint dip13 floor6 tilt5
 midsom convers19 lpg15 fuel8 trowbridg6
 midsum problem7 deadlin7 los6 correctiv6 rais5
 might reason10 mechanic6 typ6 address5 doesn5
 migr mov25 data6 transf5
 migrant directiv22 bill12 mention11
 mil far21 limit6
 mild april7 desk6 confirm5
 mildew through10 see6 surveyor6 dampness6 wip6
 mileag mil10 van8 far6 wrong5
 milepost pick10 loc9 stop8 object7 moment7
 mileston pay10 first5
 militia fir12 defend9 thi8 themselv8
 mill much7 protect5
 millcroft bread13 sandwich12 man8 expensiv8
 millisecond fast11 suppl10 frequenc9 pac7 engin6
 millraceenerg account11 his6 energ6
 milo fath19 elliot8 belong7 fam7 call7
 milton keyn6
 min back10 restor9 minut6
 minc compar6 thirteenth6 meat6 tim6 past6
 mind ethic13 budget8 blyth7 suppl7 remain6
 mindfulness ment13 manual6 becaus5 psychologic5 repl5
 miner petrologist36 focu8 expert6
 ming com29 befor9 yuan9 dynast9 aft6
 mingo marin8 fort7 travell6
 miniatur gam11 toy10 past5
 miniaturis small11 min10 setback6 releas5
 minim mean11 improv11
 minimis coil11 charg9 mov5
 minimum much11 least9 cost7 fee7
 minist may6
 ministr arabic16 govern8 transl7 amman7
 minor small18 issu8
 minst next29 plac11 tak9
 minu aft10 out7 determin6 formula6 subtract6
 minut long15 tim10
 miocen period12 begin10 event5 becam5
 mir collect16 wall7 man6 protect5 path5
 mirrabooka disappear8 data7 miss7 los7 vanish7
 mirror frequenc11 hold5
 mis skirt27 wrong24 quarter6
 misalign wrong20 proper6 caus6
 misalloc assign10 error7 failur7 misplac5 unfinish5
 misapplic threshold25 fre6 certain6 tax6 perk6
 misattribut portugues11 jump7 mod7 kick7 trigger6
 miscellaneou part5 pow5 onl5 judg5
 misclassific tax20 hmrc7 fil6 vat6
 miscommunic rehears17 wait9 long7 lat7 push6
 misconduct exclus16 incident9 going8 ban7 accus6
 misconfigur nineteenth8 glitch6 ful6 feb6
 misdeliver wrong23 back10 send9 ord6 week5
 misdirect group16 class8 misplac8 onc8 mix8
 misfil wrong11 cost8 much6 bill6 incorrect5
 misfir steer12 recent9 fault8 fail7 particular7
 mislabel right10 plac9 mix7 fast6 wrong5
 mislabell wrong19 mix8 label7 loc6
 mislead advertis21 unexpect11 statu10
 mismanag felix17 blam16 eastwood9 point8 main7
 mismatch wrong14 reason14 caus11 go9
 misplac los9 tim7 item7
 misprint guid6 wrong6 second6 cop6 exact6
 misreport farnham22 transport14 end12 compan9 tie7
 misrepresent get8 match7 def7 stor7 discuss7
 misrout wrong15 go13 fil7 anyon5
 mississipp christian13 increas7 brown7 primar7 rac7
 mistak man16
 mistaken wrong25 pric11 right9
 mistr responsibl5
 mistransl instead7 inconsistenc7 text7 term6 notic6
 misus cover7 compan5
 mitchell end14 woman12 rel6 return6 illness6
 mitig do8 issu7 fix6 reduc6
 mitsubish compan15 american13 join9 renam9 car5
 mittelfr product9 bid6
 mixtur tin12 lavois11 part7 gain6 research5
 mlr revalid12 corridor7 work6 data5 upgrad5
 mls team30 stadium9 suspend9
 mnemiops black16 azov15 sea9
 mobil phon13
 mobiledirect new11 phon7 cost7 tablet6 end5
 mock uniform6 team5 thos5
 mod connect13 offlin11 equip8 internet5
 model devic5
 modell model16 plan9 access9
 moder fast7 minut6 tim6 long6 scen5
 modern typ9
 moderna rio14 museum11 book8 footnot7 catalog6
 modest takeov14 virgin8 instead8
 modif adapt9 chair6 modific6
 modific chang20
 modul train10
 modular platform9 fix6 alternativ6 backup5 risk5
 moist kind22 describ9 rainforest7 rainfall6
 moistur damp13 level7
 mokhtar use10 sid9 com9 due6
 mol new14 numb8 amount8 cit6 fresh6
 mold task11 job7 fourteenth6 thre6 occur6
 molecular used23 molecul5
 molten button14 red9 push9 alarm9
 moment bracket15 becam6 odd6 event6 way6
 momentum anoth23 call8 theor7
 mon unit13 cold13 low10 adjust9 show8
 monarch fin19 minimum6 refer6
 monaster monk13
 monda doe17 tim11 week7 day7
 mondeo besid14 cottag8 ivan8 list8 els8
 mone fund7 luton5
 monetar doing8 mean8 aspect8 throughout7 often7
 mongolia lat7 china5 befor5 formal5
 mongolian temur11 tugh11 compromis9
 monitor check12
 monopo capabl13 sol13
 monoxid sit9 gas7 absenc7 oban6 coordinator6
 mont occur13 typ7 primal5 modern5
 montcalm henr16 indian12 purpos7 troop6
 month long9 doe5
 montr address12 try12 deal11 feel6
 monu foot13 ceremon12 expens11 bill10 limit5
 monzo nam11 whos10 awa9 account9 put9
 mood music12 organist9 tun6 dur6 ceremon6
 moon attribut9 accord7 object6 effort6 molecul6
 moor rop19 boat8 riv7 secur6
 moorland risk7 data7
 mop injur26 accident8 her6
 mor work12 reg10 provid8
 morain dun15 sand12 numb10
 moral writ11 urgent11 context6 cre6 imran6
 moreov factor17 wilson9 consider9 theorem9 accord8
 moresb ten10 ent10 consistent8 oth7 she6
 morr forensic8 nam6 car6
 mortal theor10 plagu9 conclus9 victim6
 mortar wall40
 mortem claim7 crash5
 mortgag loan11 buy7
 mosell tributar18 franc9 goe9 main6
 mosqu muslim20
 moss stat11 condit7 part7 husband7 profession6
 most south7 landlord6 solicitor5 arrang5
 mot van9 vehicl5
 motiv conflict10 context10 cre9 entrepreneurship6 between5
 motor treadmill13 machin8
 motorcycl exampl12 prohibit8 tourist7 hold6 focus5
 motorhom document6 aros6 commercial6 custom6 evidenc6
 motorwa arriv10 didn8 final7 cabl6
 mould issu10 fix9 find6
 mount twelfth8 box7 kit7 man5
 mountain origin9 promis6
 mous die13
 mouth submit6
 mow kenj13 nathan5
 mpa latest16 strength11 batch9 particular6 pull6
 mph decid18 ahead11 call9 stop7 wasn6
 mri scan16 show6
 mrl thi35 bill8 deadlin7 invoic6 charg5
 mrs she14 her5
 msc ever9 dai6 day6 oversight5 lab5
 msp compris9
 mta asid7
 mtuk nhs20 charg8
 much typ16 develop5
 mud album21
 muhammad idea15 pamphlet12 radic12 outlin12
 mujahideen soviet11 econom6 fought6 leav6 produc6
 mulch maintain13 zara9 year6 often5 mow5
 mullen deckhand12 injur6 harm6
 mullin mot11 clarif9 behind9 put8 set7
 mult cod10 kind10 expir8 stor8 rel7
 multination height11 territor10 com5
 multipl wrong8
 multiplic multipl11 integ6 squar6 defin6 nam5
 munderhill underhill9 thi6
 municip cit11 lack6 suf6
 mur legac19 sum8
 murdoch servic9 end7
 murra typ33 kind7 farrukh6
 murrell correct10 van8 leav5
 muscl important17
 musculoskelet happen11 physiotherapist11 disloc9 hip9 read7
 museu rio14 museum11 book8 footnot7 catalog6
 museum man9 real8
 mushroom instead13 opt9 alternativ7 replac7 used5
 musician famou15 nam11 ric6 bas6
 must need14 requir8 deadlin5
 mut skin25 know15 exampl7 strength5
 mutu agre7 sid6
 mutual term10 involv10 cannot10 process9 whom7
 mya degre20 reach10 ago10 begin10 year6
 mydeposit deposit10 put8 down7 manag7 hold7
 myl coverag8 inform7 wait6 period5 kick5
 mypennywell expos13 outd12 vers9 leak8 old5
 myself gat11 want9 cov8 includ7 part7
 mywellness pilot8 health8 exper6 clinic6 participant5
 nacra follow11 reduc9 boat9 skip9 form8
 nadia man7
 nail dalesid16 man9
 nam work8 person7
 nant declar14 huguenot13 thron11 emigr10
 naom refund10 whos6
 napoleon whos12 year8 tak8
 narrow solicitor8
 nas storag13 often9 frequent7 sav6
 nat countr13
 nation year7
 national pass10 heritag6
 nationalist iqb19 six7 war5
 nationwid whom16 over8 pleas6 latest5
 nativ pow11 outdoor5 short5
 natur inform8 down6 four6
 natural terra14 credit9
 natwest need6 lend6
 nav item10
 naz doing8
 nba belong10 asid7 lon7 exampl5
 nca assoc13 apart9 pla6
 nden countr9 rhin9
 ndia confirm13 again8 dbs8 recheck6
 near spot8 loc6
 nearb loc21 oth7
 nearest goe17 sound6
 neat seem12 settl12 lif10 landmark8 well7
 neath harm12 car9 collis7 bump7 crash7
 nebosh cris11 room9 know8 compliant6 grad5
 necess wheel10 wrong8 siz7 fix6 inch6
 necessar need23 doe5
 necessit need14 deliv7 harm6 seek6
 neck bet13 sustain12 typ10 she9
 neckar rhin28
 nederrijn doe23
 negativ test8 declin7 major7 within6
 neglect wrong8 user6 claimant6 still5
 negligenc affect6
 negot prejudic7 discuss7 talk6 keep5
 neighbor settl11 besid8 isn6
 neighborhood loc7 boulevard5 kearne5
 neighbour not13 giv9 long5
 neighbourhood addit11 neighborhood9 often9 assistanc6 ric6
 neith eith10 bring8 both7 straight5
 neoclassic philosoph10 attribut9 evalu9 think7 address6
 nephew mean5
 nerv mri31 condit17 show15 set5
 nervou sea9 organ8 loc6
 net much12 pay8 out7 actual5
 netherland dutch11 attempt7 try5
 netherton know16 specific16 own9 shar6
 netherwood actual16 show10 help8 uniform6 fall5
 network system8 devic7
 neurologic brain11 scan10 valid7 stat6
 neurologist visit10 doctor9 spread5 mensah5 appoint5
 neurosurgeon oper32 perform14
 neutralis liquid13 accident8 fluid8 spill7
 nev admit7 ever5 factor5 login5
 nevada nam26 bord7 megareg5
 nevertheless against11 whil7 oth7 level7
 newcastl machin20 aft10 fail6 go6 switch6
 newcomen engin15 his8 invent6
 newport second9 duplic8 cop7 spec7 offsit6
 newslet person10 now6 dat5 handl5
 newspap predict10 surviv9 recent7 histor6 organiz6
 newton law12 und8
 newtonian equ28 current9 both9 didn6 through6
 nexacod approv8 test5 ask5
 nexgen data11 backup9 offsit6
 nexgenit data11 backup9 offsit6
 nextrev next17 review17 again11 anoth7 project6
 nfl belong10 asid7 lon7 exampl5
 ngk mongk23 becom11 song8 attack8
 nhp devic11 group9 onboard9 didn6 mean5
 nhs medic10 health9 patient6
 niagara shirle36
 nic handl7 responsibl7
 niceic electric17 wir13 without6
 nichola event14 requir13 expect11 hear5
 niec going7
 nieuw rhin17 doe16 outsid5
 night shift8
 nimeir strong15 organiz13
 nin sta5
 ninet tri10 phas7 run5 down5
 nineteen settl11 offer8 applic6 cas6 bit6
 nineteenth notab11 coloniz8 analyz8 conclus7 africa7
 ninth doe6
 nippl radiator20 bathroom12 dur7 small6 someon6
 nissan electric18 blu6
 nitr spread8 nitrogen6 fertiliz5 chemic5 rich5
 nitril glov19 protectiv12
 nitrogen soil7 second6 component6 result5 qual5
 nixon elect19 administrator11
 nobel alumn20 memb16
 nobl religiou10 non9 theor9 thi8 dur7
 nobod complain32 complaint10 man8 fault7 custom7
 nod dur17 serv11 mov7 switch5
 noir pinot25 man8
 nois sound11
 nomin choos9 onc6
 nomine assign14 els11 legac11 someon10 task6
 nonconservativ chang14 drag13 kind12 exchang8
 nonetheless hit9 bad9 ratio6 caus6
 nonviolent protest12 typ9 grand7 disobedienc6
 noon fall9 act8 must8 recipient7 need6
 noord nam9 transl5
 nor process11 rhy8 regard7
 norfolk mean8 fin6
 normal norm10
 nors origin25 norman8 ident5
 norseman origin10 vers8
 nortech softwar10 upgrad7 tool6 upload6 tag5
 nortek new15 part6 whom5
 north northern11
 northampton cabinetr34 deliv11 responsibl8
 northbridg pallet8 thos6 hold6 couldn6 weren5
 northeast direct12 toda10 down8 sect8 break5
 northeastern standard16 term14
 northern contract8 control6
 northfield wall12 cas10 scen6 point6 disput6
 northridg list14 pickup13 fourteenth7
 northsid often14 frequent12 sav10 get8 collect6
 northstar tilt15 pend9 destro8 wheelchair7 miss6
 northumberland request8 meat6
 northumbria equip9 qualif7 overse7 facil6 summar6
 northwest direct29 far23 flow9
 northwestern avoid11 abl9 group8
 norwa countr40 nam6
 norwich liv7 plac7 tak6 doe5 loc5
 not much6 man5
 notab regul10 molecul8 product8
 notabl salesman13 call8 exampl7 addit7 alumn5
 notaris down16 writ12 real10 speak10 legal10
 noth claus12 doe8 doesn7 thi6 out6
 noticeabl dim16 spot12 going9 mean8 see7
 notif notic10 tell7 must5
 notific alert19 tell11 notif8
 nottingham wrong16 license9 open8 see5 effect5
 nov dat21 due6 using6
 nova liv19 expedit11 american7
 novel launch12 typ9 against5
 novemb dat10 doe5
 now new13
 npl test15 thos14 batch6 part6 meet5
 nrs month15 year8 accommod7 facil7 flat6
 nsf nsfnet24 chequ17 return6
 nsi lcha23 spr11 transfer6 commun6 middl6
 ntl rebrand26 virgin20
 nucle forc13 upon9 cre7
 nuclear cre7
 null cop15 statu9 fil8 onc7 still7
 nullif var21 sign16 propos11 chang7
 numb referenc10
 number support11 do11 evidenc10 soon8 america6
 numerou loc25 riv7
 nup swap13 pill9 man6
 nuprin pill28 swap6
 nupt agre34 sign21 valid9
 nurs car24
 nurser journe6
 nutripet deliver8 follow5
 nutrit food12 latest7 last6
 nvm accord7 mean6 upgrad6 small6 tell6
 nvq qualific19 his6
 nwosu person10 memb5
 nxc offic10 condit10 proper9 statu7 work7
 nzs meet10 shelv7 und7 stress6 shelf5
 oak hous17
 oakfield hous26 propert14
 oakhang compan29 forbid6
 oakhill hous13 propert11 each8 cutler7 her7
 oakle connect10 modific10 writ6 spot6 license6
 oakleigh flat24 relevant18 ago6 thre6
 oakridg wif11 now9
 oakwood resident12 dai11 facil6 charg5 titl5
 oakwoodcar lat13 representativ10 inform10 compan8 team8
 oat product8 claim5
 oauth bus29 both19 contain10 salar8 tool6
 obama go7
 oban loc5
 obe acknowledg12 acceptanc10
 obedienc cours20 dog18 train10 begin10 class6
 obes reduc18 class14 ant13 typical9 countr8
 obispo california19 southern9 man6 landmark5
 objectiv review13 annu6
 oblig doe17 mean6 cov5
 obscur timefram8 oper8 earl8 enough8 detect8
 observ see37 dur6
 obsolet old14 fre6 again6
 obstacl fast17 alert7 stabil6
 obstruct his12 focu12 block9 blockag8 hallam7
 obtain edith7 molyneux7 shop5
 occas often16 twic6
 occasion often19 anyth9 notic7 progress6 feet5
 occup liv7 propert6
 occupanc sink9 wall8 receipt7 without7 build5
 occupant carr11 estim7 gath6 spot5 expert5
 occupation term5
 occur happen29 tim9 caus5
 occurrenc happen10 lat6
 ocean call12
 oceanic stud17 discover9 lead8 decad8 understand6
 oct octob14 man9 tot7 transact6
 octavia car14 without7 step6 going6 happen6
 octob doe7 dat6
 oedipu antigon16 pla8
 oem manufactur5 doesn5 aren5
 offenc ticket12 big9 challeng8 get6
 offensiv previous13 retain7 attack6
 offer off56
 official lead11 now10 incident6 charg6
 offlin down11 wrong6
 offload llandwrog19 cut10 remov7 spec5
 offshor est14 jerse9 invest6 identif6
 offsid fjz13 plat9 numb9 near5
 offsit backup16 loc9 cop8 duplic5
 ofgem export13 pend7 despit6 hasn6
 often target6
 ogr theatr14
 ohio address12 marin8 feel7 countr6
 ohm humid15 air8 level7 wat6
 oilseed rap19 high7
 oint deckhand7
 ois colonist14 pilot7
 olanzapin inform10 tell10 night6 crew5 word5
 olc void8 becaus7 protect7 fit5 successful5
 old new8
 oldest loc14
 olena backup10 iphon7 releas6
 oligocen period13 histor9 band9 american7
 oliv bottl18 singl11 bak6 recip6
 omar mone10 open8 recipient8 fund7 bas7
 ombudsman watchdog9 bod5 turnaround5 impos5 length5
 omega apart28 belong14 man6
 omiss miss33 omit7
 omit miss17 wasn15 leav6 fil5
 onboard new17 staf8
 onc often17 regular5
 ongo her13 she5
 onl allow13 person7 man6
 onlin becaus7 los6
 ons rent17 determin7 amount7 used6
 onset symptom14 new7
 onsit sit24 whil6 crew6 dur5
 ontario plan15
 onto go12 down6 list6 anyon5
 onward start14 must10 appear6
 oofgem suppl18 invert15 batter14 expect8 statu6
 oop fin8 hous6
 opec oil36 drop8
 open off10
 oper run11 work5
 opera host16 view8
 operation run11 work9
 operativ big6 job5
 operator handov5
 opin result21 claimant6
 opponent oth32 sid30 against13
 opportun befor10 someon10 warn9 fir9 boss6
 opportunit prov12 want7 address7 confirm6 recipient6
 oppos stat10 submiss10 read9 clos6 witness6
 opposit oth11 see9 against6 sam5
 ops recent6 last6 stock6 check5
 opt leas15 end6
 optic long7 cabl6
 optician read12 offic9 ronan8 back6 proceed6
 optienerg spr12 bottl7 event6 label6 big6
 optim control7 refriger7 output6 not6 oth6
 optimet origin14 hous11 smart9 track7 pilot5
 optimis rout8 develop6 promis6
 optimiz way11 improv11 mov9 fast7 through7
 option ceremon15 help8 flow8 packag7 everyth6
 optiplex comput11 dell10 machin9 put7 install6
 oral speak9 talk8 valid7
 orang merg11 guid10 count10
 orbit dioxygen18 term11 theor7 high6
 orchard address6
 ord must11
 order arriv20 man19 deliver13 ord9
 ordinar man13 within9 shar6
 ordinator handl14 medic10 train7 renew7
 ordnanc offic11 gors7 bind6 legal6 accur6
 org email10 loc6 used6 person6 group6
 organ loc11 going10 keep9 goe9
 organic compost21
 organis pool10 bus6 get5
 organism immun10
 organist servic7
 organiz nam14
 orient verif11 conclud5
 orientalism certain12 continent11 geographic9 theor9 think5
 origin much7
 original arriv10 origin10 dat7 mean5
 orla person8 hold6 march6
 ormiston must13 soon9 fil7 ment7 accountabl7
 orna behind13 item10 extra6 leav5
 ornament garden18 hom10 valuabl7 includ7
 orrc cut12 down8 typ6 plant6 few6
 orthodontic ivan10 aris10 him10 evidenc10 fath9
 orthopaedic doctor17 boot14 claimant8 surgeon8
 orthophoto imag18 farmland14 stud8
 osama taliban9 break6
 osborn accident13 onto9
 oscar now19 fath16 march5
 oscill typ13 typical9 anoth7 term7 method6
 osha calibr16 kiln15 last15 ensur7 detector7
 osteoarthrit sila10 disloc10 him10 claimant8 lik8
 oswego carr8 attach7 leav6 thi5
 oth doe8 sid8
 otherwis happen34 doesn6 isn6 pay6 don5
 otisibrahim oti18 tech18 ibrahim12 stag11 system7
 ottoman empir16 fall7
 oud transl31
 outag down9 system7 failur5 cut5
 outbreak handl10 die6 man5
 outcom aft12 result7 person6
 outd old25 wrong6
 outdoor ronan14 activ8 gather6 pressur5
 outerwear coat21 wint17 cloth9 order5
 outgo rosalind8 befor7 year5
 outl villag9 near6 responsibl6 therm5
 outla rul9 bill7 cost6
 outlet open7 default6
 outlin read6
 outlook ful9 imran7
 outpac hospit15 fee14 contract6
 outpatient expens16 medic7 first6 call6 assess6
 outright lin12 beforehand10 doesn10
 outsourc verid26 month17 payroll13 each8 cost6
 outstand pay16 amount6 miss5 owed5
 outweigh good11 suit7 heart7 thriv7 tru6
 over much8
 overactiv nuprin28 do12 disord9
 overag flag12 consequenc10 regist6 weekend6 seventeenth6
 overall tot16 build7
 overbill extra25 overcharg22 accident11 amount10 custom7
 overcharg amount21 extra7 charg7 bill5
 overclaim per20 passeng12 incom7
 overdraft caus16 involv15 shortfall12 requir9
 overdriv librar10 book10 spend8 actu6
 overdu lat37 pay12 happen7
 overfir becam6 overh6 burn6 reus6 onc6
 overflow spill7 incident6
 overgrown bad11 propert11 behalf9 cas7 client6
 overh stop10 work7 hot6 caus6 dur5
 overhang height14 pil8 mater8
 overhaul wrap9 inspect7
 overhead extra8 cost6 work5
 overheat heat17 hot6
 overlap doubl6 weekend6
 overload caus26 lead11 dur8 down8 root6
 overlook catch6 fault6 unabl6 yardle5
 overnight park13 tot9 unexpect8 unauthoris8
 overpa extra10 mone9 amount5 refund5
 overpaid overcharg12 wrong10 sum5
 overrid bypass8 emergenc8
 overridden leadership19 ord14 again11 fresh7 even6
 overrun extra21 cost14 budget11
 overs blam17 connor13 responsibl9 dun6
 oversaw man19 ninth5 assign5
 overse charg18 responsibl8 run6
 oversea inform9 loc9 hold5
 overseen charg15 overse10 data9 smooth5
 oversight person12 charg7 check6 mak5
 overspend long6 health5 stabl5 stabil5 surviv5
 overst lend11 complain10 beneficiar10 thing10 thre9
 overstat siz15 stock13 surplu6
 overstock quarantin8 stock7 fit6 purpos6 stick6
 overthrow goal12 word6 second5
 overtim extra20 hour9 shift6
 overturn westerleigh19 quart10 servic9 minibu6 end5
 overus problem12 excess8 exist8 aris8 chemic8
 overview polic8 summar7 cover7 writ6
 overwrit wrap9 stick9 original9 finish8 actu7
 owe debt17 awar7 doe7 loan5
 owed owe16 much7
 owing owe13 outstand13 far12 owed10 pay9
 own responsibl10 charg8
 ownership own23 whos9 transf7 onc7 do5
 oxfam oxygen14 concentrator10 devic10
 oxford blood10 hell10 push8 stag6
 oxfordshir senior6 furth6 stretch5 original5
 oxid follow7 content5 quest5 substanc5
 oxidant fir19 rath12 progress6
 oxidativ molecul9 becaus7 exampl6
 oxidiz form7 characteristic7 oxygen7 usu7 dela5
 oxnard area9 least6 popul6 touch6
 oyst statu8 seafood7
 ozon protocol5
 pac pla8 colleg6 list6 belong6 ric6
 pacific wat14 drainag9 form7 toward5
 packag much7
 packet network13 connect5 thi5
 packplu pack13 win9 crook9 box7 contact7
 pad bcd9 fix9
 paddock sheep40 second7 twent7 decis7
 paediatric child16 palliativ9 sum7 char6 comfort5
 pag email8 send7 writ6
 pagc used10 client7 mix6 transfer6 involv6
 pain her13 claimant6
 paint wall6
 pair glov8 doe5
 pakistan zia20 haq20 organiz6
 palac typ17 exampl11 build8
 palatin receiv16 common5
 paleogen across6 cre5 expans5 grow5 america5
 paleolak rainfall18 indic11 chang6 analyz5
 palestin encourag16 hama13 organiz9 forc5
 palestinian palestin15 saud13 releas6 involv6
 palletis statu11 machin10 snack9 breakdown6 spec6
 palletlock addendum6
 palliativ child16 paediatric11 sum7 char6 comfort5
 palm spr6
 pan project19
 pandemic theor15 plagu12 effect11 via9
 panic ine12 info12 safet8 releas5 involv5
 pannerden oth11 through10 bod8
 panton approv12 off8 revis6 vers6 design5
 paola sta14 attend10 eligibil8 thing6
 paperwork form9 responsibil7 welcom7 setup7 ownership7
 par thi9 kill7
 paradis believ7 couldn5
 paragraph much12 doe11
 parallel doe19 can12 unit10
 paramedic phon10 tell9 wors6
 paramet payout7 ninth7 enter7 fraud7 und6
 parasit evad30 viru12 compound8 host6
 parasitic detect20 call12
 parcel forbid10 specific8 reach6 concern5
 parcelforc receipt9 nineteenth7 shap6 thing6
 parceltrack expect16 stock11 accept10 urgent10 emergenc9
 parent child28 doe8 kid7
 parish past16 hold7 compliant6 push6
 parksid cost8 start7
 parlia scottish9
 parnell last13 step10 ston9 headston8 finish5
 parr topic12 verdict12 present9 area7 day6
 partial carr6 ful6 wrong5
 particip goe9 involv6 reach6
 participant attende7 virtu7 real7
 particl forc11 kind9
 particular doe22 problem7 part6
 partit ashgrov8 major8 spend8 job5 might5
 partition pay20 offic13 receiv12 fin6
 partnership partn19
 parvo diseas9 due9 deadlin7
 parvoviru viru24 dog10 retak8 she6 protect6
 passag ballarat9 call7
 passcod own11 phon11 bring9 task6 tablet6
 passiv exampl17 antibod11 moth10 transport10 liv9
 passivhau standard5
 password cod6 access5
 pasteuris area8 belong7 bulk6 identif6
 pastill third5
 pastur clear7 may7 livestock7 kilometr6 grow5
 patch softwar9 fix7 system6
 patel sign15 direct8 doctor6 sur5
 patent brand5 intellectu5
 pathogen immun9 kind8
 patienc doe8
 patient man21 medic7 health5
 patio yet9
 patrol round9 guard8 sit6
 patron guest7 instead6 print6
 pattern start15 finish14 workda6
 paul see9 spr7 project6
 paulo rio8 catalogu7 museum7 book6
 paus stop11 halt9 hold6 stoppag5
 pav ston9
 paveladeyem pavel19 adeyem10 individu9 kind7 permiss7
 pavil show12 pamphlet7 tal6 pla6 accord5
 pax passeng18 latest11
 payabl pay44 much13 due13
 payd open19 studio11 shop8 stuf8 art8
 paye mone12 payout10 list8 build7 cop5
 payflow new11 payroll10 financ7 sag6 mov5
 payout fourth8 month6
 payroll pay14 staf6
 paysag post10 transfer9 error7 success7 flag6
 payslip wag12 payroll8 incom6 spend5 exact5
 pcc controll12 control11
 pdf access6
 pdi analyst8 credent7 far7 health6 qualific6
 pea level10 batch9 protein8
 peac tim23 inquir12 nam8 cov8 besid5
 peaceful vistula14 abl10 flo10 along7 gath7
 peacock medic11 olanzapin8 tablet6 inform5
 peak bus10 caus6 problem6
 pear email16 fruit9 representativ9 address8 use7
 peat greensift24 solut9
 pedestrian bridg10 structur7
 peel she8 custom8 problem6 upset6
 peer log11
 pefc march14 compens7
 peg mark20 boundar16
 pen offic13 numb11
 penalis reinstat12 remov10 drop9 again7 reinst6
 penalt lat9 much5
 pend still14 wait5
 pendlebur specific5 street5
 penetr secur18 find13 test7
 penicillin antibiotic14 giv9 anim7 administer7 treat6
 peninsula negot10 accomplish6 set6
 penmaenmawr statu20 connect10
 penmer min24 now12 box10 cornwall7 hom5
 pennsylvania trad15 british9
 pennywell send8 compan6
 pennywellradio retent9 period9 sta8 scrap8 stat5
 penrhyn submiss10 lead7
 penrith earn7 sit7 wag5
 penros person6
 penwith item7 damag7 now5
 penzanc plan8 cumbria8 rol7 woman6
 peptid evolv8 kind8 defens8
 per much30 each13
 perceiv construct20 machin11 see9 frequent5 compound5
 percent percentag19 doesn11
 percentag proport6 monitor5
 perfect provid13 good7 guarante7 get7 hook7
 perform do14 part10 fail6 work5
 perhap consider13 resourc9 consum9
 perimet edg8 monke8 strip5 cost5
 period long31
 periodic start13 month12 typ5
 perishabl cold14 full8 allow7 frontlin5 anyth5
 permanent oper8 previou5
 permeabil suppos16 blam12 dat9 vers7
 permiss down7 without6 knock5
 permissibl rat12 cap10 work9 allow9 cash6
 permit allow20 stop8 permiss6
 peroxid exampl9 typ7
 perpetu exist9 guaranteed9 docu9 fix8 nam8
 persecut french7 ban6 declar6 support5
 persian nam17 his12 successful9
 persist still24 affect7 problem7 continu6
 persistent problem22 find6 wrong5 bad5
 person doe11
 personal hold7 dur6
 personalis hundr26 per12 check10 tim6 tak5
 personnel person13 allow9 staf8
 perspectiv sat10 thing9 actor7 reflect6 address6
 pertain rel17 young11 dot6
 perth compan5 last5
 perthart volunt13 coordin10 help9 loc8 organis7
 pest doing9 garden6 fruit5 field5
 pesticid permit17 often12 licenc8
 peterborough warm8 bed8 obtain8 man6
 peterg big13 witness7 actual7 sess6 main5
 petra she7 her6
 petrol oth13 pay13
 petroleum describ18 characteristic17
 pett small12 cash10 chang7 fund6 between5
 peugeot minibu6 resolv6 tir6 deal5 small5
 pharmac drug8 pharmacist7
 pharmaceutic medicin18 med14 revis14 protocol6
 pharmacist typ7
 pharynx contain13 instead11 nam7
 phas project9
 phd devic16 check11 safet8 meet6 responsibl6
 phenomenon lot11 compl8 fre8 term7 sam6
 philip nam25 american8 writ7
 phillip siz9 australian8 oth7 victoria6 tourist6
 philo exper8 famou7 artist7 investig7 furth6
 philosoph join10
 philosophic wat11 pump11 whom6 notab6
 phish last10 kind9 learn7 hack6 saf6
 phlogiston mater12 ear9 dur8
 phoenix ear17 fee12 end9 old8 soon7
 phon call19
 photo imag6
 photocop between20 occur10 reasonabl10 day8 mean7
 photogrammetr record11 show11 joint10 com5
 photogrammetric continuou14 precis14 agre12
 photograph photo28 far9 pictur7 hand5
 photographic someth8 show7 report5
 photosynthes process40 oxygen7
 photovoltaic solar16 panel15 claim8 dangerou7
 phras factoriz6 tag6 upcom6 ment5 entitl5
 phylum ctenophora39 use11
 physic allow6
 physical singl13 supervis7 temp7 product7 boss6
 physician medicin16 giv10 permit6
 physicist cre23 electromagnetic15 stand5
 physio bandag14 adhesiv7 roll6
 physiotherap physio9
 physiotherapist physiotherap10 expert9 physio7
 piccadil swap13 camera11 surveillanc8 devic7 outd7
 pick school8 responsibl6
 picket health19 soc9 countr7
 pickup bus14 tobermor10 ferr7 lat7
 pictur accountant11
 pie spec14 low6
 pierc permit12 kind9 court7 decid7 small7
 pietr insuranc14 und10 coverag7 payout6 maximum6
 pik offic16 mat10
 pikett hypothes7 curv7 not5
 pil height15 mater8
 pilkington imran8 gener7 guardianship7 promis7 whos6
 pilot tri11 man10 ward6
 pin mater8 fenc8 wood5 boundar5
 ping last13 thinkpad6 offlin6 track5
 pink flow15 promis7 ris6
 pinot noir18 man8
 pioneer sea11 drink11 wat11 marin6 throughout6
 pipelin process13 still13 percentag9 mechanism7 handl6
 pipework condit15 cov11 cover7 arrang5
 piston product8 engin6 ear6
 pit excav11 northern8
 pitch fix6
 pivot integ13 constitut10 requir6
 plac happen11
 plagu man5
 plain ring12 wear7 straighten7
 plaintif anyth17 loc12 befor8
 planet mak6 earth5
 plank low7
 planktonic spec10 insid10 typ9
 plantarum promis11 port9 goodwill8 discount8 refund7
 plaqu prov7 rel6 treat6
 plasma compl14 specific12 invad10
 plast surveyor11 wall9 room8 patient6 leg5
 plaster redo14 refurbish8 interior7 coat7 sect7
 plasterboard wet14 wall12 ceil9
 plasterwork ongo10 dut9 maintenanc9 car8 und6
 plastic piec5
 plateau pattern18 tru8
 platyctenid insid7 fertiliz7
 playback qual15 fidel15 tru8
 playset toy8 tot6
 plc out9 invoic9 against8 appl6
 pld maximum14 system12 payout10 cap10 max9
 plea typ17 third9 word8 goal8
 plead law9 plea8 lik7
 pleas much9 need5
 plenar vac13 month11 gain11 non8 attend6
 pleurobrachia used15 descript10 typical6
 plo hama48
 plot field13
 plough twic7 field6 doubl6
 plu tot12 much10 client8 earn6 upfront5
 plug defectiv8
 plymouth sess10 seventeenth7 coordin7 construct7 roof7
 plywood twic17 doubl9 becaus8 duplic6 mistaken5
 pms post18 fly12 norwich8 reprint7
 poach compet17 fre12 old7 she6 restrict5
 pocket watch27
 poem fath10 sam7
 poet writ8 anarch7 lov7 profess6 keep6
 poetr shar14 inspir13 popular11 set6
 point person13
 poison resolv8
 pol lead5
 poland warsaw35
 pold small22 connect14 off6
 polic must10 someon7 rul7
 polish warsaw16 word6 form5
 politic between12
 political representativ6
 politician ment12 corrupt12 system9 typ7
 pollut contribut16 develop9 advanc9 along8
 pollutant perform16 atom8 compos8 thre7
 polo titl6 visit5 book5
 polyethylen procedur9 occur9 spread8 spend8 clean6
 polym plastic14 mak10 horizon5
 polynic antigon16 pla8
 polynom correspond6
 polypropylen wrap13 kind10 typ8 used8 awa7
 polyurethan isn9 ship8 short6 medic6 nhs6
 pond acceptabl5 limit5 within5 track5 flow5
 pontardaw roadblock16 chain6 good6
 pontoon boat14 extra7 fiv6 drop6 wat5
 pool damag5 earn5
 poor caus17 wrong16
 pop celebr9 catholic6 belief6 open6 church6
 popcorn amount7
 popul man8 person6
 popular oth9
 populou rank21 term5
 por philo15 find15 assum7 think7
 porch bad9 inspector5
 port system19 onlin11
 portabl specific8 thi7 model6
 portfolio invest25 fund7 shar6
 porthleven los19 docu7 recover7 miss6
 portra transport10 carr10 method10 using9 accord5
 portsmouth occur6 sess5
 portug wat15 pump14 notab7 writ6 saver6
 portugues rio10 museum7 book5
 pos thousand13 und13 half7 fiv6 thre6
 posit cas6 answ6
 position distanc17 maintain7 light6
 positiv newbridg10 clear6
 possess over14 hand12 key5
 possib overcharg13 man11 constitut6 unit5 durallo5
 possibil going6 propos6 togeth6 oth5
 possibl call9 giv5
 post aft25
 postag claus17 includ10 need5
 postcod parcel8 ship8 percentag5
 postdoctor train21 log8 year7
 postgradu let12 oblig8 prop8 unpaid8 behind7
 postoperativ happen15 disloc13 hip12 injur7 believ7
 postpon dela35
 postur send11 complianc8 responsibl7 brief5
 potabl drink12 sourc9
 potash fertilis8 caus7 didn7 get7
 potato deadlin24 finish14 result11 suppos9 mean6
 potential fix14 step7 ensur6 risk6
 potter ord9 specific8 wif7 visit7 chang5
 poultr litr10 much8 amount6
 pound secur9 furth9
 pour caus11 work8 cov5
 povert economic18 approach8 memb7
 pow electric13
 powd extinguish29 kind14 typ8 keep7 fir6
 power devic8 goe7 actual6
 powerful thoreau11 continu9 rul7 argu7 sometim6
 powerlynx arriv10 didn8 final7 cabl6
 powerpl fitness10 machin9 couldn9 lock8 unabl6
 powertrac ltd11 tool9 fourth8 buy8 list8
 ppe gear19 safet17 protectiv11
 ppm chlorpyrifo21 allow8 maximum7 und7 threshold6
 pra hymn17 sung10 reflect8
 practic doe5
 practis hand11 assign8 expert7 assess6 accord6
 practition not16 trig6 writ6
 prais dad16 day8 fath8 bring7
 prawn frit25 man7 los5
 pre much7 tot7 claim5
 preach fis11 specifical10 oppos6 specif5 brotherhood5
 precast pier18 concret10 support6 first5
 precaut befor14 begin8 need6
 preced befor14 prior8 log5
 precedent poor11 present8 crim8
 precis sign7 docu7 confirm6 pap5
 pred old20 tenanc8 muslim8 thriv7 mention7
 predator larg20 cicada16 oth12
 predeceas die15 contingent13 befor12 count7
 predefin run12 oper8 actual8 whil8 real8
 predict humid7
 predominant good9 man7 quit7 loos7 eith7
 prefer recommend25 grant8 receiv7 constitution7 referenc6
 preferenc spot8 plac8 creativ7 spac7 sta6
 pregnanc gend20 author10 previou8 becaus7 mean6
 preh keep16 count11 defectiv11 install10 cut10
 prejudic off30 doe18 accept6
 preliminar first8
 preload eighth8 install6 technician6 desktop6
 prem shorten8 plac8 port7 safet7 tool6
 prematur ramp22 dela6 progress6 appear6 gap5
 premis build11 spac10
 premium insuranc21 coverag6
 prep her10 reason10
 prepa settl10 work9 ear8
 prepar writ9 read6 doing5 responsibl5
 preparator anoth19 term17 attend9 unit8 prep7
 prescot leg5 tax5
 prescrib prescript11 without8 medicin8
 prescript giv7 shagg7 medicin6 health6
 presenc sign36 real6
 present meet14 attend12 show6 bring6
 preserv man11 historic8
 presid parliamentar8 parlia5
 pressur fix11
 pressuriz receiv19 product11
 presteign design7 thi6 thos6 develop6 cod6
 prestig sign13 european12 imper8
 prestigiou museum12 doe9 man6
 preston go12 reason9 didn6
 prevail swap9 amount7 walk7 guid7 lin7
 prevalent suf12 sam8 anoth7 blam6 issu6
 prevent stop19 becaus8
 preventabl mensah15 strok7 seriou7 gap7 his6
 preventativ new10 swap9 now5 current5
 preventiv becaus7 excavator6
 previou old22 new15 befor8
 previous new17 befor15 now8
 pric cost11 much9
 priest appear6 bibl6 languag6
 priestle discov14 credit8
 prim typ5
 primal nam20 test7
 primar main37 school5
 primitiv vertebr11 exampl5
 princ troop11 conquer11 becom11 richard11 lead8
 princip main10 cov7 doe7 interest5
 principal compris9 sid8 legislativ6 west5
 printwork fault10 talk10 output7 tenth7 goal6
 prior befor42 permiss7 without5
 prioritis read11 hop10 thi8 isn7
 prison kit11 repair10 pow10 thre7 wing6
 prit glu24 stick16 hasn6
 pritchard berrington10 deliver6 april5
 priv own7 fund5 errand5
 privac data8 health7
 privileg unaccount12 man10 thos6 holida5
 priz find11 offer7 year6
 pro unit8 thos7 man5
 prob tri20
 probab resident13 happen7 provid6 typ6
 probabil algorithm20 larg7 useful7 express7 fin7
 probabilistic typ14 random7 direct6
 probationar prob10 tri8 quit8 befor8 new7
 probuild suppl14 back9 fast6
 procedur someon10 must7 access7
 procedural protest9 unpaid7 debt7 list7 owed6
 proceed happen11
 process handl10
 processor handl19 compan17 firm10
 proclaim declar25 ballarat11 independent8 islamic7
 proclam roy10
 procon xanth17 certific10 new10 credent7 earn7
 procor april11 system6
 procur suppl16 buy8 ord6 cost5
 prod custom11 wrong8
 produc mak7 batch5
 productiv want7 idl5
 profess profession16 reflect8 instead7 king6 regard6
 profession accountant5
 professor abl12 singl12 enroll8 univers6
 profil ads7 unless7 first5
 profitabl business6 think6
 prognos his15 lik6 say5
 progress report6
 progressiv ever7 claimant7 use5 taxabl5 call5
 prohibit allow12 whil8 person5
 proj activ12 projector7 hall7 switch7 classroom6
 projectcod nam13 drop8 call6
 projector screen14 use10 break6
 prolong stress8 high6 recov6 suggest5
 prominenc german23 servic9 french7
 prominent indian10 notabl10 pemberton10 hemispher9 along9
 promis suppos6
 promot her6
 promotion onlin18 promot7 content6 ads5 month5
 prompt aft9 alert7 need5
 pronounc worst21 wors13 flaw5
 proofread approv12 plac8 thi6
 prop proper7 less5 wrong5 find5
 propaganda typ7 usual6
 propell along18 refer10 way10 used10
 proper everyth14 anyth9 termin7 oth5 back5
 propert hous12
 proponent advisor13 believ5
 proport shar20 entitl9 split7 among7 goodwill6
 proportion sharehold6
 proportional debt18 recogniz12 proportion10 affect8 reduct6
 proportionat abl15 condit14 term8 und7
 propos suggest7
 proprietar end15 used14 gutter7 entitl7
 proprietor do9 anyth8 hold8 sol8 now7
 proprietorship deliv23 docu10 submit10 must6
 propuls steam22 call10
 prosecut beer8 punish6
 prospect recipient12 call11 docu7
 prospectiv deal15 whol9 try8 area8 new6
 prosper beyond16 economic8
 prostim short12 fall10 devic8 task8 rol6
 protect data9
 protectiv ruin16 safet14 kit9 right6
 protector item15 surg6 devic6 involv6
 protein know8
 protest door15 good13 deliver11 wrong8
 protestant huguenot16 thi9 kill7 man6 england6
 protestantism edict19 henr9
 protocol rul10 check8 dur7
 prototyp test13 model5
 protractor inspector29 method10 tool7 along6
 prov docu7 show7 paperwork7
 proven over11 end10 financ9 express7
 provid must10 doe7 giv6
 provinc find22 rel12 controll11
 provis asset6 handl5
 provision first8 wheth7 paus5
 prox cast7
 proxim loc26 valuabl10 important9 bring9 exceed7
 prun hedg10 trim9 ever7 tre6
 prussia refuge14 effort13 america10 north6 plac5
 pryia match8 student8 help8 stud8 assign8
 psalm moment9 spec9 dur9 thing9 ceremon8
 psychologic moth16
 psychologist vit14 paula13 psychologic12 manag12
 pty accessibl6 mobil6 transport5
 public need6
 publish year7 releas7 public5
 puddl sit14 describ11 evidenc7
 puf man10 jacket9 didn8 colour7
 pulitz american15 nam9 gradu5
 pull handl9 hurt6 accident5
 pulmonar promot10 benefit9 disord8 medic7 use7
 puls softwar12 success8
 punctu guarante23 bind13 receiv9
 punctual bas17 recommend14 him9
 punish main13 disobedient11 goal6
 pup squirrel29 bab10 grow9
 pupil student24 attend14 british7
 pur fibr8 clean8
 purchas buy25 pric11
 purg carbon9 delet7 alert6
 purpos use9 data7
 pursu chas9 act7 isn5
 pursuant llp19 und13 writ8 continu7 work5
 pursuit percentag11 themselv6
 puru split17 basin10
 push mov9 origin7 caus5
 put fix30 repair13 accord7 writ6
 pvc plastic9 main7 caus6
 pym hear34 toda14 her13 remind7 cas7
 python softwar8 comput6 plac6 put5
 qaeda benefit6 char6 especial5
 qcl translator16 cert9
 qocho acquir12 abov9 asia5
 qqs audit26 redclif6 auditor6 hasn5 wheth5
 qtr pric12 fee12 quarter9 new9 each8
 qty ship8 intern7 without7 giv7
 qtyord batch13 not10 deliver5
 qtyorder april14 receiv12 fifth7 purpos6
 qtyrec docu6
 qtyrecd level11 protein8
 qtyreceiv april14 receiv12 fifth7 purpos6
 qua kind8 track6 doing6
 quadrangl help8 toda7 design6
 quadrant start8
 quadratic achiev6 seek6 valid6 sat5 quick5
 qual check8 standard7 man5
 qualif man9 error8 person8
 qualific piec8 approv6
 quant man40 arriv7 item7 box6
 quantif futur7 project7 bring6 method5 basic5
 quantifiabl discrepanc11 valid11 claim9 fall9 gap8
 quantit ord10 man8 fault7
 quantitativ ultim9 effort9 enhanc9 rel8 fail8
 quantum current7 doing6
 quantumdata storag11 remot9 offsit8 consider6 elsewher6
 quarantin wheel10 wrong8 bik7 replac6
 quarr hous8 address6
 quart quarter12 often7 much6
 quarter often19 quart13 month7 thre5
 quartz bring13 oth12 improv9 tabl7 gadget7
 quaysid meet59 ashworth5
 quebec canada13 loudoun13 colonist7 purpos6
 queen india15 initial9 charter8
 quer handl14 contact11 quest10 concern8 help5
 quercu tre8 top6 job6
 quest man8
 question replac13 befor10 spend7 prior6 think5
 questionnair data13 inform7
 queu hour6 front6 fiv6
 quick informatic18 mater8
 quicktast product27 brand8 contamin8
 quickvan fast9 six6 thirt6 term5 shap5
 quid between16 different10 third9 thre8 fifth8
 quiet bet18 current9 kind9 feel8 good7
 quinoa risotto17 meal8 didn5
 quintin someth9 step8 collid8 mov7 bump7
 quit unpaid11 debt10 hit8
 quorum present12 meet11 man6 minimum6 numb5
 quot pric14 fix5
 qutb radic6 increasing5
 rac chanc5
 rachel step14 risk9 load5
 rad diagnos8 nwosu7 travel7 eleanor7 word7
 radclif program15 popul15 ratio7
 radiator proper16 heat11 work9
 radic eaten9
 radiculopath prescrib14 find12 treat12 straight6
 radio messag6
 radioactiv isotop27 stud8 recipient7 used6 develop6
 radiolog sinead8 defenc7 trust6 address6
 radiolucent rev14 rel10 leg8 scan7
 radiu hir7 restrict7 reec6 business6 run5
 rafael person17 check10
 raffert titl8 ground8 explain8 blam8 wobbl8
 raft find14 ongo11 root11 ground10 caus6
 rag weigh15 used11 wast10 hazardou9 discover5
 raghuram car8 push6
 rahman person9
 raid complet7 tak6 swap6
 rail man11 project6
 railwa locomotiv21 railroad15 rail9 tourist9 compound6
 rainfall rain27 storm11 weath8 fall8 caus5
 rainforest amazon59
 rainstorm rain9 specific7 storm6
 rainwat collect16 wat14
 rais much6
 rajan car8 push6
 rajiv go15 earn15 bill14 supervisor5
 ralph edward16 mak13 earl10 follow5
 ram hardwar11 los8 kind8 crash8 install7
 ramiz docu11 show11 step7 est6 becom6
 rand baran35 whil9
 random check12 fil7 ever7 onc5
 rankin cycl17
 rap oilseed19 high7
 rapid contribut8 begin6 oth6 prais6
 rar los12 miss7
 rashid storag12 restart10 leica9 among7 authoris6
 rat much11 charg10 cost9 per7
 rata full17 mid6 salar5 wag5
 rath consider15 abl8
 ratif fir8 serv6 near5 instead5
 ratio split13 incom6 between5
 ration manag11 countr11 themselv10 compar9 see8
 ratzel friedrich17 born7
 rav cheltenham14 backup5 contact5
 ravag countr24 isol7 stop7
 raven tilt16 straight15 despit7 support7 isn7
 ravendesign content8 licenc7 giv5
 ravenglass tart26 chees11 hundr5 spec5 fiv5
 ravensworthtax wasn9 pressur7 eleventh7 help6 drop6
 raw figur9 shift7 expens7 gener5
 ray fractur15 far10 grac8 receiv8 ankl5
 rbb rep20 avoid5 ensur5
 rbm steel16 bend12 tool7
 rbs com12 larg10 accord6 six6 draw6
 rcb block18 dela12 exact12 period11 warehous6
 rcd circuit12 break10 switch8 short7 haven6
 rcv parvo26 dog21 sick9
 rcvd year7 sixteenth7 mar7 apr7
 rdp apr7 anoth7 target7 still7 twent6
 reach happen7 much6
 react nam7 allerg7
 reactiv man9 onlin9 back6
 read temp9 temperatur8
 readiness read15 mov10 magnu8
 readout kiln12 read12 numb10 machin9 insid8
 reagent depot12 due7 king6 lyn6 wheth6
 real system18 track7
 realign cabinet11 warp9 rebuild7
 realis feel13 sell10 abl9 right8 immediat7
 realistic analys7 necessar7 behind6 use5
 realiz abl9 research9 see9
 realloc fund11 happen7 mov7 cash5 end5
 realm onl12 allow9 edit9 exclusiv6 touch6
 reap cut11 wait8 partnership7 suspens7 app7
 reappear handl12 anomal11 mismatch9 discrepanc9 lat6
 reapplic wasn12 add11 vendor9 earl6 electronic6
 reapprov pass16 spec16 approv8 entr7 green6
 rear back20 car5
 reason break7
 reasonab flaw11 answ6
 reasonabl count8 cost5
 reassess review10 test7
 reassign mov10 shift9 rol6
 reb sav9 discount8 return6
 rebalanc develop14 track11 tool10 show10 workspac8
 rebar steel16 bend12 tool7
 rebecca deckhand7
 rebell call23 ballarat14 societ8 think8
 rebook train7 new7
 reboot go9 restart9 lead6
 rebuild piano9
 rebuilt palac14 aren8 visibl8 toda7
 rebut claim16 truro8 helpful8 grac8 respons7
 rec much10 fault7 part7 actual6
 recalcul correct24
 recalibr fix11 adjust7 heat6
 recall man15 pull12
 recd back19 system9 restor8
 receipt receiv12 send7
 receiv much12 arriv6 pay5
 receivabl compan14 business14 incom5 ongo5
 receivedb april14 receiv12 fifth7 purpos6
 recent valu24 hom5
 recept front10 area7
 receptor cell6 assoc6 mhc6
 recheck check25 next10 again9 pric6
 recht warn11 court8 start7 sue6 process6
 recif rio8 catalogu7 museum7 book6
 recip approv12 serv5
 recipient financ6
 reciproc steam20 engin13 piston9 along8
 recit amina7 performanc6
 reclaim conclud6
 reclam statu18 surviv12 motor7 whereabout6 fat6
 reclassif skip13 check11 doesn10 aft9 follow8
 recognis list9
 recognit saf8 prais6 instead5
 recogniz mhc9 antigen8
 recommend suggest16
 reconcil miss20
 recondition cost16 wheel13 repair7 tot7
 reconfigur fix14 lead10 nin5
 reconfirm year11 biannu8 ever7 check7
 reconnect long21 befor9 liv8 broadcast6
 reconstruct project7
 record fil5
 recount shortfall15 below8 far7 fall7 expect7
 recov cost23 claim9 win6 back5
 recover aft10 back7
 recoverabl fail8 recov8 repair5
 recr pap10 receipt9 paperwork9 not9 do5
 recruit hir9 fill5
 rectif fix57 defect7 rectific7
 rectific fix22 defect19
 recur rep17 problem9 stop7
 recurrenc caus19 reason16 yet5 again5
 recurrent bad10 ongo5 poor5 underperformanc5
 recycl reus7
 recyclabl recycl26 wrong10 couldn5
 red used8 colour7 plac7 end5
 redcliffinsight email15 complianc10 need9 reach5 detail5
 redditch valu13 tot8
 redecor paint13 job6
 redempt mone8 pay6 invoic5 essent5 purchas5
 redesign amount11 shift9 rat8 oti5 respons5
 redevelop sit11 put6 suppl5 job5
 redirect befor16 event5
 redistribut guid9 exact8
 redistributiv typ17 entrepreneurship9 assoc8 bas6
 redlin end10 she7 deadlin6 exact6 deliv6
 redraw eras8 art6
 reduc much13 less7
 reduct reduc7 cut5
 redundanc skip12 week6
 redundant backup18 hold7 even5
 redwood form13
 ref numb26 referenc15 thi11 cod7 identif6
 refer happen12 tak6 don5 handl5
 refere reach12 promis10 soon10 claus8 over7
 referendum result14 against11 constitut7
 refil est12 inherit8 assign8 adjust8 nam6
 refill devic10 glucos8 monitor7
 refin curriculum12 tweak10 figur9 stuf8
 refinanc disput16 lend8 pack8 borrow8 electronic7
 refinish specialist20 work15 think9 do8
 reflect much14 amount10 valu7 tot6
 reform nam13
 reformat hundr19 check10 per9 tim8 now8
 refractor damag9 heat9 cost9 resistant8 chamb8
 refrain visit13 violent10 behav9 prefer5
 refresh safet12 cours10
 refriger cold14 fridg11 cool6
 refrigerant fix13 cool6
 refrigerator fridg44 chang11
 refug york7 original7 present6 edward6
 refuge group10 leftov10
 refund back16 mone10
 refundabl back13 mone12 front7 cash6 upfront6
 refurbish renov7
 refus wrong6
 reg man17 area7
 regain lik19 outlook13 grac10 improv6
 regard man7
 regardless emergenc7
 regatta man21
 regener grow7 huyton6 still6 approv6
 regent now13 handl9 pip6 different5
 regim mean12 tak5
 reginald provid11 mak11 use11 his10 do9
 region month11 extra6 off5
 regist dat8 check7 still6
 register own9 offic8 doe5
 registr register9
 registrant bik13 high9
 registrar util12 workload6 whos6 six5
 regret packag13 reason11 caus7 follow6 method5
 regul rul13 law8 kind8
 regular keep11 often7 doe5
 regulator fin6
 rehab hygien12 hand6 unit5 consistent5
 rehabilit rehab25 recover11 mark8 smart6 tri6
 rehears practic7
 rehom befor11 first8 anim7 adopt6
 reign thre16
 reimburs back13 pay7 mone6 extra5
 rein london9 air7 popul7 outlook6 result6
 reinforc build9 work6 becaus5
 reinspect frequent14 lin9 wheth9 see9 account8
 reinst back20
 reinstall fix26 next16 top9
 reinstat back10 badg7
 reintroduc buyantu17 shut7 potent7 resum7 employe7
 reinvest shar18 return5
 reissu new8
 reiter fifth7 notif7 proper7 formal7 track6
 reject turn11 down9
 rejoin nam15 join6 doe6
 rel need8 use7 call6
 rela ord9 reason6 fault6
 relationship doing7 involv7 his5
 relativ charg5
 relax find20 saxon17 garden17
 relevanc idea18 lik9 plan9 add7 solicitor6
 relevant must16 send7 pap5
 reliabil moral9 month8 look6
 reliabl worst16 wors6 weigh5 convinc5
 relianc frequenc9 ask9 solar5 effect5
 relief ask7 might6
 relig non7 religiou7 european6
 religiou along16 group9
 relin repair17 urgent5
 reloc mov42
 remain still23 sta8 last8 aft7 much6
 remaind arriv8 batch7
 remark offic7 employe5
 remed fix36
 rememb recall15 anyon10 witness10 accident9 els5
 remind deadlin5
 remiss borrow22 und13 signatur12 count11 claus6
 remit pay11 govern8 mak7 may6 arriv5
 remnant rail15 gaug9 previous8
 remodel spend12 bet6
 remot someon7 devic7
 remoteness organiz10 mountain8 bas7
 remov tak11 mov6 awa6
 remuner joan8 rol7 fee6
 ren initial15 nat13 now8 offic5 right5
 renaissanc notabl26 tru12 regard12 compris5
 renam year14 present8 turn8 nam6
 renault year15 jan12 month11 januar6 fifteenth6
 rend law9 render8 anyth7 requir7
 rendell her14 partn12 kirst9 diligenc8 unhapp5
 render much23 owed11 owe6
 rendlesham chlorpyrifo21 allow8 maximum7 und7 threshold6
 renegot sand16 maintenanc10 goe10
 renewabl wind9 performanc6 gift6 list5
 renown univers18 man11
 rensen client7 shaft7
 reoccur thi24 past10 often8
 reoccurrenc not11 extra8 appoint6 cresswell5
 reopen open23 befor13 again11 door6 stabil6
 reord man22 thos10 leav7 per6 current6
 reorder rework9 well7
 reorganis tri10 sit8 down7 halt6 shutdown6
 rep answ7
 repa pay13 loan9 back6
 repack morn14 ear13 box9
 repaid loan24 repa22 back6
 repaint paint14 wokingham9 colour7 road6 clear6
 repair fix15
 repayabl loan27 secur22 repa8
 repeat sess9 twic5
 repeated dur20 sound7 poor7 good6
 repl buy6 arriv6
 replac new13 fix10
 replaster wall29 crack6 repair6 flag5
 replenish refill11 restock11 top7 suppl6
 replic keep11 cop9
 replica keytop17 key10 sendorf8 expect7 dat7
 repoint surveyor9 hous9 til9 wait8 spend7
 reportabl contact12 part7 tell6 leadership5
 reported estim13 specific8 bod8 condit7 und6
 reposit press19 ord14 button6 timelin6 troubl5
 reposition nam9 model6 fac6 lamp6 complianc6
 repositor befor9 serv9 fold7 fil7
 repossess occur10 penalt9 fac9 unpaid6
 represent much7 pay6
 representativ writ8 man7 mak6
 repress obtain10 statu9 act6 direct5
 reprint print13 batch9 new6
 reprocess mater9 fix7
 reproduc licensor24 use19 might11 oth9
 reprogram repair25 correct14 protector8 deadlin8 latest6
 reptil without11 spec6 fail5 hour5
 republic emigr15 refuge9 fight7
 repudiator mone10 oblig7 promis7 demand7 deliv7
 reput fiv9 extra8 valuabl5
 reputation amount21 releas7 land7 fallout7 settl6
 request ask36 want21
 requir need33 must11
 requisit spend21 cap9 command9 second8 learn6
 rerout path6 rout5
 rerun drop6
 res suppl7 offer7 writ7 bill7 step7
 resal damag9 cop7 return6 singl6 sell5
 reschedul mov13 tim12 dela7 push5
 rescind old14 follow8 amount7 long5 fin5
 rescrew nois8 lif8 corn8 prop8 fix7
 rescu drop15 point12 off12 organis5 prior5
 reseal couldn9 until9 breakdown7 repair7 tre5
 reseed stor12 imag9 observ7 plant7 project7
 resemblanc becaus7
 resent responsibil7 gadget7 bear5
 reserva bordeaux10 rioja10 list9 win6 verif6
 reservoir becaus16 window7 hold5
 reset fix16 do7 aft7
 reshap warp11 rebuild9
 reship label9 mix8 skirt8 fix8 ups6
 resid liv52 sta12
 residenc liv15 hom8
 resident liv14 person10 hous9
 residu leftov7
 residuar residu13 trust12 doe7
 resign leav28 quit10 employe5
 resilienc result10 turn7 network6 percentag6
 resin pap13 not11 receipt8 do7 paperwork6
 resist abov9 purpos8 fall7 failur6
 resistanc involv10 misalign8 humid6
 resistant latest10 test8 result7
 resit trim8 penros7 event7 onlin6 hoof6
 resolut decis6 sort5
 resolv fix30 sort11 problem10
 resort spr10 frequent9 palm5
 respect cov7
 respectiv each9
 respir necessar7
 respirator final15 form14 hand10 paperwork7 illness6
 respit rest9 bernard5 port5
 respond rep22 respons16
 respondent fieldwork10 shop5
 respons rep13 respond11
 responsibil responsibl19 charg7 lead6 thea6
 responsibilit responsibl11 rol8 check6
 responsibl charg16 handl7
 responsiveness thing7
 rest split7 between6 own5
 restart again23
 restaurant atria14 scallop6 edinburgh6 spoil5
 restock aid8 percentag7 deduct6 singl6
 restor back18 long9 bring8 onlin8 recover7
 restrain prevent7 doing6 business6
 restraint strap14 go7 wrong6 reason6
 restrict allow15
 restrictiv she8 avoid6 sta6 his6 aft5
 restructur chang6
 resubmiss origin9 vers8 first8 didn6 estim5
 resubmit submiss6 again6 task5
 result long14 back7
 resultant whos14 upon11 shap10
 resum again22 restart14 aft12 back10 start9
 resumpt restart27 again18 begin16 onlin6 lift6
 resup tool15 again12 lab10 lysinibacillu5
 resurgenc scientist19 pest17 sampl11 gain8
 retail man7 her5
 retain keep47 long11 retent8 stor8
 retardant tarp18 cov10 protectiv7
 retent long11 keep10 fil9 sta7 stor6
 retest check17 test14 again11 pass8 fix6
 retil work9 scop8 significant8 renov8 list7
 retir down5
 retract anyon11 upd10 ord9 may6 alter6
 retrain doesn8 follow6 consequenc6 happen5 penalt5
 retreat loma10 vac10 thre9 thi8 trip7
 retriev whil10 important6
 retroactiv old20 window6 back6 new5
 retrofit upgrad9 fix9 wheel6 bik5
 retrospectiv request16 permiss11 submit6
 return back29
 returnabl someth17 tru14 still9 must8 meet8
 reus harrod14 again5
 reusewest rack13 due11 break10 lab7 ship6
 rev provid12 dai9
 revalid find11 check9 renew6 confirm5
 revalu plan6 asset6 propert5
 reveal show30 find17 caus8 man6
 revenu incom8 target5
 reverend cemeter7 whos6
 reverif timestamp16 entr7 confirm7 ndia7
 revers back12 undo8
 revert rollback7 ten6
 review check8
 reviewabl put13 tabl7 annu7 figur7 offer7
 revis new14 upd12 plan6
 revisiontyp nam13 drop8 call6
 revisit set10 low7 turnov7 leadership7 ide7
 revit blueprint17 find12 affect8 fold8 tot7
 reviv period14 compar10 typ7
 revoc cut9 los7 someon6 right5
 revok someon9
 revolt lead6
 revolut exampl9
 revolutionar significant7 introduc7 forward7 pass7 toward6
 reward featur9 conflict8 ireland7 huguenot6 lead5
 rewir someth9 summar5 answ5
 rework fix16 tot6 man6
 rfid access13 entr8 electronic6
 rfp rainwat21 target10 wat6
 rhein rhin55 delimit6
 rho call10 adapt6 original6
 rhythm oliv24 piec12 anoth11
 rib boat29
 ric follow7 next5 bas5
 rich countr22
 richard year30
 richest find16 adult12 percent8
 richness ser10 mathematic10 mean9 natur8 kind7
 rid premium6 young5
 ridg roof23 slip12 littl6 outcom6
 ridgewa hous23 carr16 propert13 out7
 ridsdal she6
 rig setup9 equip9
 right doe16
 rightmov onlin6 propert6 much5
 rijn rhin33 nam30
 ring call7
 rinnen rout12 upgrad12
 rins glasswar17 solut9 chemic7 appl6 equip6
 rio museum10 book8 footnot7 catalog6 do5
 rioja bordeaux10 list9 win6 verif6 ledg5
 riot ris11 fight11 whom9 themselv8 influenc7
 riple rep10 accidental7 expens7
 ris increas14 high7
 risk safet6
 risks start9 success7 fast7
 risotto quinoa21 meal8 didn5
 riv near6
 rivalr pla15 yal11 harvard6
 riverin rul8 wetland8 nam8 sta6 polic5
 riversid bernardino21
 riverston end23 group6 wrap5 riv5 until5
 riverwatch lead10 rib10 boat6 ste5
 rma quickvan10
 rna plant14 help9 present7
 rnl char30 anyth12 goe11 mone7 benefit6
 road address8
 roadblock chain7 good6
 robert year7 go7
 robinson oat32 sourc9 natur9
 robur tre8 top6 job6
 robust mistaken7 say6
 rock typ7
 rod bar14 titanium8 thos5 order5
 rog year27 accomplish5
 rol job15 person8 work5
 rolan meal8 instead7 switch6
 rollback los11 crash9 upd8 edit6
 rollo ident11 normand8
 rollout system7
 rom european20 nationalism6
 roman first6 loc6
 romansh call8 rhin7
 ronald whol11 affair11 sort10 altogeth7
 rooftop silloth11 first10 regard9 notic6 flaw5
 rookwell statu8 suppl8 group8
 root caus17 reason8 failur7
 ros urgent22 financ10 transfer6 mov6
 rosaland week19 milk15 deliver9
 rosalia compost24 wast7 lyn5
 rosalind ask6
 rosemar brioch23 cook9 roll6 bun6
 rost schedul16 list16 shift7 next6
 rot chang13
 rota shift22 march9 step8 dut8 fill7
 rotar pump13 devic12 fix8 rot7 stop7
 rotator injur14 off8 claimant8
 rotor motor29 lift17
 rotterdam fee10 steel8 epd7 stainless5
 rou help12 anyth11 quart6 spr6 outcom5
 rough hypothes13 sourc9 point8 doe6
 roughness client7 shaft7
 round rep22 offer11 off10 answ8 accept7
 roundabout loud10
 rout path7
 routin dur6 responsibl6
 rov road10
 row man12 aft8 march5 check5
 roy talk6
 royc siz9 slight8 fpe7 tin7 small6
 rpm refund13 due10 qual7 pass7 engin5
 rrp polic13 charg12 get11 guidelin11 own6
 rse dat8 day7 exact5 let5 risk5
 rsl dat8 day7 exact5 let5 risk5
 rtk go17 down13 sign7 unit7
 rttemberg constanc11 besid6 els5
 rud boat14 kayak10
 rudimentar publish26 provid11 year9
 ruhr join13 rhin10 commun6
 rul chang6
 run start9 man6
 runcorn frida12 sam7 way7 subject7 measur7
 runof rain14 bad7 worst5 heav5
 rupert servic9 end7
 ruptur pip15 burst8 escap7 error7 both7
 rur near5
 rush urgent11 titanium6
 russia tru13 need6
 russian establish8 prior8 assert8 form8
 rust tap7 merg5
 rut hard10 gap8 detail7 husband6 year6
 rutherford meet17 lead16 chair6 discuss5
 rye didn10 bread9 sandwich8 man6 expensiv5
 sabl gre7 hous7 til7 correct6 number5
 sach ceo14 chicago7 rich5
 sachet packet15 tea9 pack6
 sacramento assert14 begin14 itself12 start8
 sadat call10
 saddl pad7
 saf safet9 person6
 safeguard safet9 staf8 protect7 person5
 saffir interfac17 booth7 audio6 thos5
 saffron per12 kilo6 pric5
 saffrondynamic tnd14 thi9 valid7
 sag system14 pay7
 sail provid13 risk10 nam7
 sainsbur decant15 supermarket8 bottl6
 saint cit11 significanc7 north6
 salaf percentag10 elect10 abl6
 salar pay13 earn12
 salford look18 specialist12 stock11 good6
 salin return10 back9 cost8 aft5 fee5
 salisbur enter15 breach14 against7 slip7 memb7
 salmon fish10
 salon knock11 down10 approv9 wall8 open7
 salt latest12 problem8 damp7 inconvenienc7 not5
 saltb volum13 beer7 drain7 down5 wast5
 saltmarsh much5
 sam man9 tim7 day6
 sampl test16 result5
 samsung phon7 flood7 smartphon7 aft6 new6
 samuel alumn11 habit5
 san contain6 california5
 sanct present9 bas7
 sand target6
 sandston ston12 lat8 construct7 see6
 sandwich bread12 man8 expensiv7
 sanit bacteria9 col6
 sanitar ruin11 flood7
 sankt around9 famou8 oth6 cit6
 sant monk17 pav6 ita6 attend5 way5
 santa loc21 stat10
 santand half10 leav10 recent9 front8 put7
 sap rul12 machin11 larg8 ever7
 sapl cut12 wood10 trim6 quant6 leftov6
 sarah last6 provid6 digit5
 sargent radiator20 bathroom12 dur7 small6 someon6
 sat saturda8 cold5
 satchel last13 see11 go11 know7
 satisf lat9 mak8
 satisfact fall6 feedback5
 satisfactor condit11 becom7 meet6 full5 isn5
 satur april9 amelia7 lamb7
 saturda weekend17 shift9 night8 end5
 sauc basil12 dry8 becaus7 fresh5
 saud whos13 arabia10
 saul alumn39
 sauna incomplet8 know8
 savanna might18 caus7 among6 forest6
 saver year16 invent12 power10 commercial7
 saxon new10 pvc10 cover7 job6 roof5
 say not8 remind7 phon6 thousand6 writ5
 sbl linwood8 good6 mid6 invalid6 eighteenth5
 sca someth13 see12 polic7
 scalar situ10 sourc8 man7 vector7 equ7
 scallop seafood7 atria6
 scandinavia northern16 relig15 european7 protestant7 first5
 scatter clar16 separ9 liquid6
 scba seal22 repair10
 scenario mess10 accept8 test8 exercis8 react5
 schedul plan7
 schem deposit11 pens7
 schematic packag8 docu7 receiv6 client5
 schenk train14 stretch7 german6 firm6 transport5
 scheur off6
 scholar facult18 memb18
 scienc charg9 research6 deadlin6
 scientific person10 encourag9 rel8 part7 kind7
 scientist liquef7
 scn offic10 condit10 proper9 statu7 work7
 scop need6
 scor vendor13 rat13
 scorecard cut12 down8 typ6 plant6 few6
 scot fight9 deal7 know6 appl6
 scotia menu8 luxur7 serv7 dish6 isn6
 scotland month6
 scottish parlia17
 scout effort9 attack9 ear7 troop6 weakness6
 scrambl besid11 coloniz8 imperialistic7 british6 nam6
 scrap happen20 find14 now6
 scratch nadia16 not8 front7 item6 ush6
 screed recommend24 list11 think6
 screen man15 test8 fum8
 screenshot docu16 screen8 pictur8 latest7 evidenc7
 screw defect14 attent9 rectif9 recommend8 structur5
 script ful6
 scrub particl11 assess6 worksit6 turn6 activ5
 scrutin omit8 declar8 avenu7 such7 wasn6
 scrutinis topic14 typical14 enabl6
 scuf mil16 mark11 numb6 do6
 scunthorp issu9 rail7 scan7 stretch7 ownership6
 sdlo contract10 rack10 man9 count8 upd7
 seafood caviar8 fish7 item5
 seam roof25 meet17 sheet11 sect5
 seamless sinc9 progress9 recent8 stor8 know7
 search result6
 season year7 man6
 seat man11 bus8 vehicl7 coach5
 seawat condit11 typ9 anim8 marin5 amount5
 sec zon8 storag7 kind7 ent5
 secondar hold9 backup9 stor5
 secret typ11
 secretar giv25 instruct25
 secretariat divis29 kubla15
 sect man11 person6 befor6
 sector suppos6 salar5
 secureaccess hir12 temporar6 pick6 access6 shift6
 securedriv vault8 open7 morn7
 securesync disappear11 switch9 system6 volum6 piec5
 securewav month12 verid10 payroll8 each7 cost6
 sed rain15 rainwat14 system9 volum6 much5
 sediment besid17 rhin9 produc9 sed9 grow8
 sedimentar rock9 word8 inclus5
 seed result7 batch7 test6
 seek claim34 want13 ask11
 seem smell21 stair10 staircas10
 seepag abov12 sourc11 stain9 ceil7 patch6
 seerhein mean21 word10 transl10 constanc10
 seg piec11 used9 hdp7
 segreg sourc16 wast12 sort9 dai9
 sein find13 original12 riv7 bound6
 seiz stop8
 seizur seiz13 over11 miss6 physic6 avoid6
 selb system7 long7 length6 down5 repair5
 select choos10 spr6 pick5
 selectiv admiss30 spr6
 self liv8
 sell buy7
 sem els17 besid12 solo10 wif8
 semin computation22 individu7 receiv7 author6
 sen disput10
 sendorf piano14 hollowa8 whos8 tun8 refund7
 senior rol8 person6
 sennheis mic23 thos13 microphon11 audio7
 sens now7 feel7 equ7 view5
 sensitiv see10 priv10 data7
 sensor devic5
 sentenc inspir14 punish14 writ13 modern5
 sep septemb15 do11 work11
 separ keep14
 separat isn9 extra8 separ6 bill5
 sept civic12 honda11 hold7 call6 right6
 septemb doe10
 septic tank19 find6 seriou6
 sequenc restart6 work6 nin6
 sequent format20 uniqu12 new7 cod7 ids6
 ser machin21 devic9 uniqu8
 seriou fir7 manag7 awa6 rul5
 serv send5
 sess train11 man6
 set much9 doe7
 setanta availabl27 sport8 right5
 settl pay16 must6 doe6
 settlor report13 unless9 dat8
 setup set12 new7 start6
 sev first7 engin6 belong6 breakdown6 wasn6
 seven long15 man14 must6
 sevent first18 answ10 writ10 giv8 context7
 seventeen disput11 window11 foot11 bill10 reclaim7
 seventh most15 applic7 acknowledg7 context7 read7
 sever miss7 man7 issu7 first6 go6
 several stand10 both7
 sew condition12 go10 output6
 sex effect12 refer9 alt8 forc7
 sfe her14 esm8 child6 consider6 mandator5
 sfl thi14 man10 traine9 und8 apprentic6
 sftp secur19 questionnair18 thumb6 transf6
 sha lock9 config6 activ6 request5 network5
 shadow sad18 follow11 supervisor6 own6 watch6
 shaft part7
 shagg penicillin10 antibiotic9 anim7 giv7 vet6
 shah produc26
 shakespear book17 pla7
 shall must41 doe25 pay6
 shallow writ18 find10 expert8 put7 fil6
 shangha dur14 transport12 responsibil11 point8 shift7
 shap typ12 certain8
 sharehold compan10 doe8 must5 shar5
 sharia agenda15 absenc14
 sharp fall28 hit11
 shatter window12 proper9 discover8 appl8 glass6
 shaw worth17 deceas9 representativ9 asset8 accept7
 she her18
 shear volum12 calcul12 lay9 sect9 object9
 sheath through13 fast11 speed8 rainstorm8
 shed includ11
 sheen item8 percentag8 spot7 look6
 sheep second7 twent7 decis7
 sheet fix13 system7 technician6 dur6
 sheffield rod9 arriv8 titanium8 man5
 sheila hill10 resident7 tim6 mov6 shift5
 shelf man24 thos15 current7 leav5 stock5
 shell want9 featur9 inform7 weath6 prompt6
 shelle poem20 his12 effort9 referenc9
 shelt northumberland11 anim6
 sheng word7 part7 chines6 second6
 shia follow10 interpret6 posit5 classif5 conservativ5
 shield kingsmer11 carr6
 shieldlogistic cabl14 control8 follow8 used6
 shiit iran9 kingdom5 collaps5
 shingl roof18 condit15 wrap8 warrant8 promis7
 ship deliver18
 shirt area10 put9 storag8 uniform7 around5
 sho his7 reec7
 shock hypothes6 curv6 exampl5
 shop doe18 own7 she6
 shor full9 brac8 structur8 extend7 support7
 shorelin lifejacket20 vest6
 shorelinesafet lifejacket25 vest7
 short miss27 shortfall11 man10
 shortag miss24 good14 complain9
 shortbread hold32 guest10
 shortcom think7 qual6 slip6 oversaw6 quick6
 shortfall short8 miss7
 shorthold westfield19 resident6 flat5 tenanc5 sta5
 shortlist win9 council6 call6 author5
 should injur16 last12 croft11
 shout clos13 far11 hom10 nois9 tim7
 shovel still14 oper8
 show man7 much5
 showroom audio7 venu7 listen7 setup7 closur7
 shred cut13 dump13 facil5
 shrewsbur run7 few6 journe6 vehicl5
 shrink six8 liv8 packag8 open7 machin6
 shrinkag short14 fish13 speak10 notic7 reason5
 shroud rehears9 push7 long7 start7 past7
 shrub garden34 priya13 surveyor6 spac5 do5
 shu genu20 typ18 writ9
 shut clos15 door9
 shutdown stop19 shut16 down10 machin7 caus6
 shutof anyon8 dur7
 sibl split7 onl5
 sick illness7
 sickness sick17 off11 someon9 day6
 sieg town16 throw14 bring10 belong8
 siem investig16 forensic15 use8 trac5 cyb5
 sigismund exampl18 kind6 warsaw6
 signag sign41 screen9
 signator sign18 approv16 intern8 without8
 signatur sign16
 significanc gwen13 els12 significant9 cov8 quest7
 significant find8 wrong5 problem5 affect5
 signpost screen12 sign8 afternoon8 direct5 surg5
 silag handov12 electronic6 compliant6 unauthoriz6 gadget6
 silenc outsid16 phon13 author8 rul7
 silent whil15 doing10 phon8 clock8 own7
 silic geologic15 most9 compos7 structur7
 silica mater19 sand8 ton7 rock5
 silicapro catch12 sand11 hundr6 depart6 arrang6
 silicon syn12 batch7 content6
 silkwood keytop17 key10 sendorf8 expect7 dat7
 silloth rooftop11 panel5
 silo grain10 storag7
 silt trap9
 silverlin wheelchair19 accessibl12 mobil6 ramp6 user6
 similar used5
 simon leadership7
 simp futur7 believ7 word6 importanc6 down6
 simpl look9 pass8 kind5
 simplest think17 adaptiv12 evad11 present10 numb7
 simplif divid10 oppos9 present8
 simpson depot17 email8 troubl5
 simul test17 practic8 fail6 pow6
 simultaneou zhu23 math9 publish6
 simultaneous man20 sam18 onc6 moment6 serv6
 sin breach9 adeyem8 failur7 morn6
 sinc long21 start10 doing5
 sing know13
 singapor loc6 physic6 belong6 kingdom6 unit6
 singh offer7
 singl man11 trig6
 singlet form14 organism8
 singleton per16 pric10 fish8 kilo8 mackerel7
 singular island17 outsid7 describ7 austria7 mean7
 sink kitchen13 find6
 sir appl13 keep7
 sist her8
 situ long7 gap7 plac6
 six long43 man5
 sixt mak11 tak7
 sixteen rust7 thos5
 sixth thi7 staf7
 siz man13 deliver6 wrong6
 sizewell potash23 fertilis7 transport6 get6
 sketch gupta6 him6 mrs6 evidenc6 item5
 skett hour9 ever8 switch7 guy7 shift6
 ski plac10 profess7
 skill train19 learn5
 skin call11 rel5 appear5
 skip miss13 stop11 feb8 eleventh8 misalign7
 skipton propert18 hell10 recipient9 valu9 hous6
 skirt wrong20 mis7
 skoda rhy15 car11
 skp defectiv11 ignit7 oil6 man6 percentag6
 sku numb12 still11 cod8 send8 allow6
 sky bskyb24 nam7
 skylight mean14 kingsmer9 particular7 heat7 resistanc6
 skylin compan5
 skyview annu16 ear6 compan5 per5
 skyward tomato6 packet6 involv5 seed5
 sla servic12 agre12 bayswat8 suppos5
 slab condit13 rev7 siz6
 slat roof21 church6 til6
 slav legisl22 dur15 bring10
 slaver internation11 among11 ban11 trad11 year9
 sleaford deadlin14 address6 fourteenth6 gath6
 sleep nois16 start6 main6 level6 result5
 slic fillet10 cut6
 slick injur8 morn8 she8 propos7 claimant7
 slight condit18 suggest8
 slip happen23 accident10 incident5
 slippag slip12 put9 wear6 belt5
 sloma loma11 vac11 thre10 trip7
 slop build5
 slot sess9 shift6 numb6 match5
 slow process7 describ6
 sludg flush12 ever6
 slur patient14 affect12 strok12 see11 bod11
 small off6
 smallpox believ18 contribut10 scientist8 back7 caus7
 smart sav8
 smartcath softwar6 proper6 official6
 smash good16 damag16 condit10 deliver7
 smedle height13 pil7 call7 mater7
 smell stair10 staircas10 plan8
 smil freya14 often14 avi13 giv6 such5
 smith prep17 land8 propert6 get5
 smok fish9 ord6
 smooth resident18 saf13 without10 mov9
 sms messag13 percentag8 talk6 outag6 repl5
 snack els8 basic5 essent5 necessar5
 snap happen8 result8 effect8 sens7 right6
 snapshot tri16 test10 doesn8 scrap7 length6
 snip light18 rear11 vintag10 car7
 snow high11 mistak6 discover6 clim5
 snowfall snow24 affect9
 snp opin7 public6
 soak door24 good16 turn11 damag8 deliver7
 soakawa build7 speak6 doing6 ord6 structur6
 soc onlin8 post6 content6
 social think22 relevant7 unexpect6 statu6
 socialist russia26 vast10 app7
 socio cas8 quest6
 sock soulful7
 socket protector7 gadget7 rel7 protect7 retrofit6
 sodium glasswar11 clean6 solut6
 soft month9 refer9 fin7 often7
 soil ground8
 soir interest10 compar9 tri7 bet7 sell7
 sol onl12
 solar panel8
 solarenerg hom8 use7 pow6
 solarmax solar20 hot12 asid7 power6
 solartech scop10 inform8 tell8 project6 chang5
 sold colon15 half12 loc10 tom9
 solenoid pap22 fail13 wouldn12 button6 tra6
 solicit contact22 reach10 ban7 post6 client6
 solicitor sid22 oth22 firm10
 solid exceedanc6 rev5 surve5
 solim basin18 form6
 solo shift6 alon6
 solstic may7
 solut compan11 charg6
 solv solut11 primar9
 solvent hazardou14 chemic7 wast6
 someon protect17 against12 break9 rul6
 somerset hand7 mone6 fund6
 someth item8 yard8 see6 writ5
 sometim often19 awa9 seek7 ush6
 somewhat chapt16 whil9 consum9 author6 teth6
 somewher follow18
 sommel expert17 choos10 staf7 not7 hir6
 son compan9
 song dynast44 attack14
 soon call12 thi9 want8 last8 speak6
 soph his6 certain6
 sophocl antigon16 pla8
 sort bank10 detail9 pay9
 soulful sock7
 sound standard9
 soundboard steinwa12 rebuild11 overhaul7 pric6 thre6
 soundproof satisfactor9 block8 besid7
 sour refus17 circumstanc10 trig9 ship8 accept7
 sourc com9 loc5
 sourdough throw14 fail9 bread8
 southeast high15 alon11 bas10 frequent7 snow7
 southeastern temperatur11 highest11 experienc9 weath8 month7
 southern california17 oth12
 southernmost mean12 best8 despit6 actual5
 southsea tenant6 upfront6 cost6 arrang6
 southwest lie19 direct6 lower5
 southwestern plac22 caus9 upris8 southern7 tak7
 sovereign distinct9 cannot9 decis6 includ6 key5
 soviet russia12
 sow ever10 plant5 reduc5 sixt5 tomorrow5
 sowle euthasol12
 sox vantag14 upd7 often7 regular6
 spa checkout11 origin8 machin7 original6
 spac loc7
 spacecraft oxygen10 determin8 sun8 data8 contain6
 spain countr13
 spall plast11 bedroom8 appear6 extent6 exact6
 span spac8 structur7 bridg5
 spanish national12 destro6
 spar part7 equip6 repair6 machin6
 spark defectiv9 ignit6 pull6
 sparrowflow halcyon12 licenc8 newslet8 email8 third8
 spars english6 justif6 nativ6 coloniz6 great5
 spat map13 data7 loc5
 speak giv7 talk7
 speakerphon compan12 centr7 output7 batch7 mone7
 specialis aren5 manufactur5
 specialist cost8
 specializ outsid12 outsourc8 begin8 stuf8 law8
 specialt exist8 hir8 call6 besid6 man6
 specif includ6
 specific work8 spec6
 specifical man7
 specimen tre16 oak10
 spectrum lock8 often5 config5 activ5
 speed fast12
 speedpost slip9 put8 nam8 paperwork8 sit8
 speedwa firm6 logo6 brown6 tag6 whit6
 spell sport14 sometim14 thos7 attract6 tourist6
 spenc deceas11 remaind9 hold8 proport5 invest5
 spend much15
 sperm hermaphrodit35 produc13 uniqu6
 spheric typical10 becom10 protect7 gou5
 spik dur7 surg5 go5
 spill mess5
 spillag spill14 result7 leak6
 spin corliss11 wat8 compar8 wasn7 examin7
 spindl cut7 softwar5 hour5 stair5
 spinnak sail21 pol13 used8
 spirit stand12 husband8 surve7 thorough6 stat6
 spiritu mayow13 onl9 combust8 caus8 nam5
 spit activ14 maintain11 proport8 popul6 center6
 splash toy8 tot6
 splic cabl13 down7 long6
 splint she20 doing13 aft9 off8 work8
 split tot6 year5
 spoil bad20 ship7
 spoilag spoil10 temperatur8 good7
 spokesperson stat16 author10 wrong9 someth7 outlet6
 spong worst18 feel10
 sponsor budget10 over10 establish8 nsfnet7 overrun6
 sponsorship support11 befor10 pre6 actu6
 spool dyn19 extra12
 spor mater19 piec14 percentag12 ceil7 moistur7
 sportswear detail8 bank8 bit8 repl8 doubl7
 spot not11 wrong7 verif5
 spous long12 off11 nin5
 spr man15 person8 out6
 spra area10 vin7 ultimat6
 sprain injur18 amount7
 spread oth5 affect5
 spreadsheet even5
 sprinkl irrig16 well8 align6
 sprint perth20 intact15 verif10 everyth6 aft6
 sprocket slip15 slippag12 start9 belt6
 squad team9 young7 shar7 sport5
 squar man8 trim7 begin6
 squeak nois8 lif8 corn8 prop8 fix7
 squirrel train12 includ10 sess6 organis5
 srr road10 thos10 bus10 coach6 unavailabil6
 ssd driv9 caus8 crash8 wrong6
 sse energ11 pow5
 sseldorf sect13 rhin12 factor6
 sso port10 safet10 tool9 responsibl7 handl7
 sta long12 tak7
 stabil hop17 thing11 important7
 stabilis tak7 outag6 step5 near5
 stabiliz ground14 ris5 doubl5 specific5
 stabl stead7 sta7
 stack morn8 ear7 item7 piec5
 stadium rugb11 cit7 sport7
 staf memb6 person6 team5
 stageright weren9 count7
 stagger yardle13 off8 business8 behalf8 decid6
 stagn warmth15 pow10 utilit8 regular7 bas7
 stain damag26 leak11
 stainless steel10 rotterdam7
 stainton whom9
 stair equip5
 staircas smell19 stair10 plan8
 stairlift adapt13 modific7 inspect6
 stairwell centr8
 stak observ8 consider8 formal8 sell7 becom7
 stakehold agent18 deposit13 hand10 chang8 advanc7
 stall gam9 memb7 staf6 day5
 stamford suppos13 chanc10 around9 problem8 rais7
 stand still8 amount7
 standardis templ19 vers7
 standb thing9 fort7 clock7 boss7 ever7
 standstill suing18 hold16 off11 put7
 start begin14 doe7 man5
 startup ring7 actual5
 static measur13 follow11 anoth9 mov7 treat6
 station militar26 presenc14 common10
 stationar whil15 cold12 dur8 sta6
 stationer mone15 spend14 stick7 cap6
 statistic determin12 use11 measur8 used5
 statocyst organ24 row11 loc6
 statu still10 check9
 statut applic26 mak11 app10 strik7
 statutor demand31 serv7
 stavele coach14 goe6 bus6
 stb lab25 ensur7 check6 sur5 responsibl5
 ste miss23 fob10 new5 misplac5
 stead show10 get9 look6 fem5
 steam engin19
 steamboat dur14 credit7 destin5
 steel meet13
 steep result17 even9
 steer rov10 repair8 technician7 equip6 old6
 steinwa piano44
 stem caus46 reason6 failur5
 step happen11 next6
 stephen acknowledg11 bet11 idea11 instead10 non9
 steril drap8 sav6 cut6 reb5
 sterilis sampl14 lysinibacillu8
 sterl pound10 landlord7 flow7 full7 appl6
 steroid follow11 doctor11 set10 out6
 stew allerg11 react8 cas5
 stewart panel28 arriv12 man8 soundproof6
 stewartmater panel32 man9 soundproof6
 stick glu12 miss8
 stif wrong13 attent11 bet6 discover6 mid6
 stiffness suffer20 hand12 troubl7 recov7 concern6
 stiglitz financial14 regard13 obtain9
 stihl chainsaw28 hour12 burn7 per5 fuel5
 stimul vaccin18 process12 encourag10
 stipend over9 assum5 flag5 overrun5
 stipul much17 happen14 isn12 suppos10 lat6
 stir protest21 call14 anarch7
 stirlingtech ssd18 siz13 return5
 stitch part9 press7 crack5
 stjam subject14 school10 topic9 address7 ment7
 stl successful7 yet6 round5
 stock man17
 stockfield transfer11 pilot8 mov7 schem6 resident5
 stockport much8
 stocktak april21 shona14 her14 allowanc5
 stockton track9 sign8 loc8 last7 gps6
 stok ludlow19 reason7 van7 point7
 stomach protect12
 stomp toy8 tot6
 ston wall22
 stonebridgebrewer beer10 valu9 inbox7 bank7 transf6
 stonebridgecar miss15 reach9 good6 procur5 car5
 stop see14
 stoppag paus11 clos6 didn6
 stor keep23 storag6
 storag stor9
 store tall10 build9 anyth9
 storehous monitor7 statu6
 storeop monitor7 statu6 allow5
 storeroom smell15 stair7 staircas7 each7 plan6
 storm weath11 hit9
 stormproof fin13 valu9 upd8 group8 now6
 stormwat drainag10 manhol8 standard7 pass6
 storytell receiv9 used8 port8 participant6 toward6
 stot servic16 failur11 sla9 breach8 earn6
 stourbridg ronan17 rugb12 do10 count7 look6
 stowmarket often11 sync9 unit5
 str term14 describ9 instanc6
 straight swap10 find8 simplif7 saffir6 evidenc5
 strain hurt9 pain8 injur6 back6 sta5
 strait dron9
 strand snap18 cabl12 devic11 rop8 whos5
 strap occur8 without6
 strasbourg major8 project7 word7 volum6 output6
 strateg plan11
 strategic worth8
 stratford parcel17 clear17 spr9 backlog9 finish8
 strathcarron weath9 dufftown8 aultbea6 dron6 flight5
 strathclyd plan8 cumbria8 rol7 woman6
 stratific south19 earth12 uncover7 distinct7 near7
 stratigraph stratigraphic17 such8 precis8 sect7 within6
 stratigraphic sect14 typ6
 stratton skirt22 wrong13 mix8 plac7 pattern6
 straw haul23 year6 document6 apr6
 stream virtu7
 street address8 loc8 hous6
 strength enough6
 strengthen help26 strong14
 stress aft12 swap6
 stretch rev7 paperwork6 deal5
 strict secret8
 strok cycl15 patient8 thi7 rais5 critic5
 strong mak9 valu8 think6
 strongest part12 impact11 significant11 rul8 reg7
 stroud handl5
 struck occur7 hit6
 structur build21
 structural proper10 rel10 maintain10 meet9 buy9
 struggl problem7 well7 upris6 help6
 stuart do7
 stud year10 man7 project6
 student school5
 studio spac8
 styl look8 identif7 length6 wall5 ston5
 sub bas8 processor7 work5
 subcontract pass9 contract9 job8 els6
 subcontractor work14 outsid5
 subdivis claimant14 area10
 subfloor find12 imran12 expert8 straight8
 subgrad borehol10 surve5 third5 drill5 onlin5
 subject email37 send20 messag11 writ6
 sublet ellerb9
 submarin forc11 produc8 sourc7 product7 through7
 submersibl gabl19 next8 hold5
 submiss submit6
 submit send15 report7 hand5
 suboptim pain8 man8 affect7 relief5
 subordin represent11 encourag11 representativ8 und6
 subproc transport10 still9 netsaf7 within5 contractor5
 subscrib char9 toward7
 subscript digit11 program10 fee9 tool6
 subsect requir11 fill9 mandator9 form8 detail8
 subsequent next18 com9 due8 often7
 subset seventh7 manufactur7 chuck6 limeston6 small6
 subsid transport8
 subsidenc firm10 init9 origin6 first6 vers6
 subsidiar old9 resolv8 yet7 previou7 debt7
 subsistenc pay21 cover10 claus7 interest6
 subsoil justif7 enough7 below7 trench6 crack6
 subst electric8
 substanc lisbon8 rais5
 substandard sevent11 consider5 stand5 grand5 reach5
 substant rul9 break7 proven5
 substantial doing8 final6
 substitut overrun14 high8 nineteen6 percent6 tag5
 substr dangerou13 toxic7 panel6 high6
 substructur waterlog19 wet10 stand9 ground7 groundwork6
 subsurfac tool8 try8 extract7
 subtenant break20 first9 use9 attach9 do7
 subtot cost25 tot13 twelv7 last6
 suburb driv14 hom9 count8 clos7 numb5
 succeed nam13 tak11 new8 over7 seek7
 success restor29 back10 bring8 successful7 recover6
 successful restor11 long10
 successiv ban19 criteria8 rep8 seriou7 trig6
 successor futur5
 such happen6 must5 kind5
 suct airflow11 extract10 earl10 previou6 yield6
 sudan regim17
 sudden sound8 vanish7 down7
 sued suing27 lawsuit13 whom10 fil8
 suf problem15 carr11 patch6 root6 spot6
 sufficient enough11 priya9
 suffolk outag16 couldn7 refund7 down5 anyth5
 sugar visitor9 health9 spec7 ankl7 morn6
 suggest propos12 want6
 suitabil wheth14 fit7 good6 judg6 decid6
 suitabl outdoor7 ahead6
 sum amount12 pay10 tot10 much10
 summar doe7 report5
 summaris includ6 hill6 quarr6 purpos6 landlord6
 summerhous sinead15 grac10 book7
 summit break22 refresh15 event6 short6
 summon she14 bas10 spend9 appl9 mind8
 sump wat7 setup7 design6 drainag6 light5
 sun sol6
 sunda child11 weekend10 sta6 doe6 mum6
 sunderland prepar9 support7 record5
 sunderlandgm field17 surfac15 wear5 pla5 tear5
 sung hymn24 she8
 sunlight hear12 usual7
 sunn maintain12 asid9 lack9 contribut8 stat6
 sunset tasman20 packet5
 sup miss17 discover7 fuel7 receipt6
 superior right12
 supermarket thi16 deal8 contract6 chain5
 supersed old19 new7 now6 earl6
 superstructur sect12 put7
 supervis charg6 fil6
 supervisor person9 lead9
 suppl deliver6
 supplant elect8 within8
 supplement use15 produc9 main8 used6
 supplementar extra16 prov9
 support help7
 suppos month12 stop7 finish7 last6 supervisor5
 supposed think23 justif6 mater5 gat5
 suppress extinguish10 inspect7 safet5
 suprem year14 constitut7 eventual5 abl5
 sur see16 someth11 yard11 carr6
 surcharg extra16 charg10 fee9 percentag9 appl5
 surfac caus7 count7 didn6
 surg spik13 electric9 pow7 sudden5
 surgeon patel7
 surger oper11 claimant10 surgeon10
 surgic surger17 oper15 third8 giv8 evidenc6
 surgishield activ10 surgic6 around6 onc5
 surinam technolog10 trib6 reg5
 surmis besid9 mayow9 act8 show8 oth7
 surnam african7 nam7 south5 africa5
 surpass und8 compar7 overrun7 whitb6 expens5
 surplu extra13 leftov12 mone11
 surpris expect10 miss6
 surrend walk11 mone7 granvill5 becom5
 surrender northern17 rank6 out6
 surround part12 problem7 build6 doe6
 surveillanc overnight8 ten6 warm6 stop5
 surviv last27 confidential17 beyond7
 susan grand8 tied8 way7 fiv7 anyth7
 suspect begin9 breath7 off7 illness6 someth5
 suspend suspens12 stop8
 suspens penalt9
 sustain happen23 injur11 pre6 occur6
 sustainabil environment9 eco5
 sustainabl appl8 purpos6 grow6
 sutclif person6
 sutherland insur6
 sven fin8 actual7 stor5
 swab germ19 show14 high10 wash10 act6
 swaffham not11 good8 parcel7 ear7 accord7
 swanmer compan9
 swanmerebaker food11 lin9 use7 call7 saf6
 swanmeretheatr system17 email8 right7 entr6 morgan5
 swap night9 shift7 step6 dut5
 swarf cost13 third9
 swb oven17 turn8 order7
 swear giv16 evidenc12 valu10 stat9 worth8
 sweden notab20 achiev9 energiprojekt9 fast5 train5
 swedish conduct13 percentag13 transl6 english6 notabl6
 sweep bank11 shar9 greensit8 switch7 servic7
 swift block9 smooth9 entr8 run7 gat5
 swiftclean clean11 short9 term7
 swiftfix damag8 component6 piec5
 swiftlink damag15 demand6 level6 futur5
 swiftloan chang17 schem8 enroll8 flag8 plan7
 swiftlogistic drop16 fin13 fee13 remov8
 swiftrun school11 transport8 parent6 earl6 requestor6
 swifttran cost7 use5
 swiftwar topic13 repl11 twelfth8 concern8 lin6
 swim moth8 lesson5
 swimwear may7
 swindon happen12 loc7
 swiss switzerland10 bord7 decorativ6 across5
 switchboard lin13 instead9 offic7 emergenc7
 switchgear caus11 dela7 project6 blam5
 switzerland countr19
 swk permit24 moor18 tied7 kennet5 again5
 swl hand5 bag5 trail5 fold5
 swm used10 docu9 track5 ref5
 swp claim17 alternator11 assign7 payout6 part5
 sycamor tre19 near10 plu6 experienc5
 sydne loc11 ent10 administer5
 sylph rescu9 lat8 through8 night7 run7
 symbol periodic12 tabl9
 symbolic typ7 usual7
 symptom off7 doctor5
 syn silicon20 batch8 back5
 synaps official14 end6 accurac6 wrap5
 sync system14 upd6
 synchronis breakdown7 repair5
 synchroniz sync15 alnwick10 upd5
 synolog swap10 old8 audio7 saffir6 mark5
 synthetic silicon15 batch9 classif8 return6
 syria enter15 unit9 stat7
 sys recover24 long13 tak8 restor6 onlin6
 systematic think14 husband13 computation10
 systemic though13 shift12 turn10 even9 catch6
 szczepansk event9 stockport7
 taf loan7
 tag label10 area7 colour5
 tailor specific10 need10 oth10 task8 certain8
 tak aft7 long5
 takara toy15 child8 suppl6 allow6
 tal show25 turn8 man8 turnout6 cleanup6
 taliban organiz7 entir6
 talk meet56 tim6
 tall kind12 gors11 meet10 bush5
 tamarhaulag nineteenth11 issu11 rais6 freight6 team6
 tamesid quinoa16 risotto8 didn7 meal7
 tamp thick17 strong10 enough10 thi8
 tamper product9 acceptabl8 stat6 turn5 item5
 tamsin she6
 tanaghrisson marin10 fort8 travell7
 tang ministr10 exist10 exempt9 inspir7 non6
 tank vat5 scrub5
 tanya deckhand7
 tar allo12
 tardiness wrong17 last11 com8
 tarif lat10 due8 decemb6
 tariq person11
 tarmac load7 haulag6 truck6
 tarp cov10 protectiv7
 tarpaulin concret17 wat14 heav6 fill6 rain5
 tart chees11 hundr5 spec5 fiv5
 task charg7 man6 check6
 tasman sunset20 packet5
 tast reg9 sampl9 stor6 try5
 tat stand6 item6 doing5
 taunton reloc13 encrypt7 shar6 consequenc6
 taven mone10 mean8 get8 anyth7 thousand7
 tavistock break11 detail8 hand6 cutof5
 taxabl form19 draft12 tax8 est6
 taylor due12 panel8 expect6 front6 blu6
 tcf requir12 fill9 mandator9 form8 detail8
 tci down13 quart8 scal8 quer8 complaint8
 tcr help18 delta11 anoth9 receptor7 cell6
 tcul avoid14 period7 start6 leg6 retroactiv5
 teach doe7 school7
 teapot part5
 tear deposit29 down7 put7
 techcom she15 link10 complet8 cloud6 skill5
 technic equip7 tech6
 technical rest10 mot10 event9 provid8 inform6
 technician tech7
 techniqu method15 wrong10
 technologic impact13 econom13 unit9 stat5
 technova desktop13 research8
 techsaf pap5 within5
 techshield april14 stat8 statu6 defenc5 gap5
 techsourc new11 phon7 cost7 tablet6 end5
 tectonic hav6
 ted apart21 facult17
 tee loc7 sign7 track7 laptop5
 teeth besid11 consider10 offic10
 tefl brook14 extra10 daniel9 cert7 spec7
 tegut exact9 wip6 tim5
 teha histor8 reboot8 old8 mechanism8
 telecommunic kind13 former13 know9 paul6
 telemetr sign6 proper6 error6
 telephon call11 client9 want6 agre6 she5
 televis satellit8
 telford suppl22 didn11 tot6 deliver6
 tell off8 answ6 rep6
 tem temur40 accurac6 cours6 aren6
 temp temperatur7 morn6 march6 sensor5
 temper clim13 reg10 task7
 temperatur temp21 heat6 room6
 templ writ7 format6
 temporar befor6
 ten must11 long11 aft5
 tenanc tenant36 rent7 landlord5
 tend bid13 project12 thi5
 tendenc concept14
 tens rop26 sheet10
 tensil latest15 strength11 batch9 pull6 particular6
 tension slip8
 tentacl lack12 call6
 tenth ever9 becom9 ethnic8 loc7
 tentilla call16 euplokam6
 tenur plac11 outcom8 high7 regard7 valu6
 term pay10 doe10
 termin end30 contract7
 terminolog transl12 term9 docu8 word8 didn6
 terra call10 assoc9
 terrac address10
 terrain backup10 mess8
 terratool test16 soil14 kit13 arriv6
 terrestr aristotl12 believ10 hav8 initial8
 terrin tim15 food11 road10 bit9
 territor exclusiv13 anybod5
 terrorist gradu17 iran7
 tertiar priv28 along7 ref7 sometim5
 testa doe31 executor13
 testamentar mak12 prob10 claim9 do8 last6
 testedb long16 restor11 fast9 bring8 onlin8
 testedon long12 restor12 onlin8 bring8 back7
 testif evidenc10 fee10 meet9 soon9 talk8
 testimon evidenc14 witness6
 tetbur skip10 sum5
 teu stat15 territor12 treat11 memb7 metropolitan6
 text leak18 book10 expos7 procedur5
 textbook half9 school6
 textil mater11 anyon11 purpos5 spac5 thi5
 textur affect11 arriv9 hav6 wetness6 describ5
 tfeu provid17 appl10 sue6
 tgb remind13 languag10 offic8 flag7 recognis7
 tham kingston12 alert10 warn8
 thank thing7
 thatcham bil11 unit11 hold7 bookcas6 hollowa6
 thaw storag18
 theat hav13
 theatr next7
 theb antigon16 pla8
 theca health11 luton6 app6 centr6
 theft ste14 bik9 miss7 electric6 vanish5
 them spend13 add9 hocklif7 workshop6 featur6
 themselv call10 tak9 separ7
 theo goe7
 theor problem5
 theoretic itself11 mirror6
 theorist benefit12 feel12 doing12
 therapeutic amount8
 therapist figur11 ask6
 thereaft aft18 first12 due11 next8
 thereb tak16 paycheck8 finaliz8 point7 confirm7
 therefor amount21 tot10 end6
 thereof isn9 fiv7 consequenc7
 therm heat19 temperatur8 fail7
 thermal new12 pvc8 roof6
 thermalflow licenc21 issu11 start9 run9 und7
 thermistor hall13 cycl6 din6 seventeenth6 eat6
 thermocoupl furnac20 temperatur12 high6
 thermodynamic work19 steam15 notabl7
 thermoflow phras6 beyond6
 thermomet buy13 gaug11 temperatur10 item6 detector5
 thermostat heat16 warm8
 thermostatic system8 issu7
 thes solut10 tim7
 thesth theres18 refrigerant12 find11 using8
 thetford tunnel19 final8 payout7 pass6 between6
 thew untrain15 haven14 yet8 log7 instruct5
 thi agre10 much7 doe7
 thick air8 bad8 smell8 room8
 thickness custom12 emplo6
 thigh stand9 immediat7 abl6 experienc6 sta6
 thin caus24
 thing exist12 mat11 india9 messag6 within6
 think settl18 sum12 decid11 off9
 thinkpad laptop25 devic9 los6
 third outsid10 extern5
 thirt long13 tim9 last7
 thirteen still12 haven11 man7 alread6 tied6
 thn piano11 statu8 consider8 coverag7 insuranc7
 thoma liv5
 thompson amount9 use7
 thor kirkb17 project9
 thoreau author6
 thornbur nam6
 thornton kind12 typ11 farrukh9 fifth6 twent5
 thorntonsmok lead6
 thornwood hous15 sell7 shar6 payout5 breakdown5
 thorough complet14 cas13 help9 sit9 owen8
 thorp contact11 issu6 comparison6 spot6 someth5
 thos requir8
 though aft7 old6
 thousand man26 group14 around7
 thre man22 long10
 thread send23 receiv5 messag5
 threat she11 norm8 defens8 transl6 roman6
 threaten fiv9
 threshold limit11 find8 enough5
 thriv settl14 child10 lif6 mov6 doing5
 thrombos diagnos14 setback7 recover7 major7 admiss7
 thron succeed14 khan13 temur12 mongk8
 throttl march10 devic9 sort8 fix6
 through man10 used5 handl5
 throughout dur15 sta13
 throughput job11 stop10 over7
 throw gold6 accord5
 thrust itself13 alwa13 thousand6 fault6 newton6
 thu cas7 anoth6 handl5
 thunderstorm storm23 down10 tech7 wing6 shut6
 thursda doe9
 tibetan yuan11 acquir7
 ticket man8 numb5
 ticonderoga troop9 battl5
 tid centr8 submiss7 train6 collaps5
 tidewellcu flexsav14 receiv10 product8
 tie restraint10
 tied tie9 link6
 tier prefer10 top7 chanc5
 tight budget11 still6 earl6
 tighten dumbbell9 weigh9 wobbl9 panel6 fix6
 tightness typ10 model5 gas5 touch5 brand5
 tijuana extend14 megareg11 insid9 area5
 tiktok denim19 jean6 buy6 someth6 dur6
 til roof6
 till ground15 soil12 twent7 avoid6
 tilt befor40
 tim tak5 long5
 timb wood28 suppl6
 timefram doesn12 isn6 get6 thre5
 timekeep explain9 gap7 count6
 timelin includ5
 timeliness judg9 performanc8 worth7 goe7 discuss7
 timeout hom11 fail8 log6 leak5
 timesheet hour21
 timestamp log18 record8 fifteenth5
 timetabl rebook15 result9 book9
 timetaken long12 restor12 onlin8 bring8 back7
 timucua belong6 civiliz6 prior5
 tin discover9 wast7 used6
 tindall sid18 tech13 handov7 contact6
 tip roof6
 tir replac10 tyr8 east5 flat5 flash5
 tire statu7 oyst6
 tissu immun16 nam14 system9 nativ8
 titanium rod20 meet16
 titl ownership11 official5
 tls protect10 sav10 secret9 stor7 cod6
 tms shortfall19 short10 tyr7 mistak5
 tnd numb15 referenc12 tend8 ref6
 tobermor tyr12 oban9 miss8
 toda much15 back13 pric7
 toe good13 gear11 gloucest9 dock7 kit7
 toed mandator9 zon8 item6 research5 anyon5
 togeth joint6 wed5
 toghun use10
 toilet floor9 pip6 fifth6 task6 technician6
 token detail12 thing11 nam7 servic7 offic6
 toleranc acceptabl11 allow9
 tolland person11 man6
 tom retain15 strength6
 toma refund10 twelv9 send7
 tomaszc task13 set11 responsibil8 ent7
 tomaszej numb13 ferment11 product9 verific9 process8
 tomaszek request8 midda6 twelfth6 oversight6 auditor6
 tomaszw unchang14 winemak7 pair7 open7 remain6
 tomato man16 skyward10
 tomorrow now16 over9 new8
 ton much13
 tookit apr10 april6 third6
 tool equip5
 top extra14
 topic drum9 mix8 tag7 larg7 contain7
 topographic land12 chang10 affect6 thirteenth6 height6
 topsoil tot12 full10 joint10 now7
 torn sustain7 put7 hors6
 torqu arrang11 stop10 reason10 sam6 used6
 tot much16 cost6 amount5
 total tot25 car12 much8
 totall tot44 much21
 totn glass8 travell8 rul7 go6 piec6
 touch going17 electrician7 responsibl6
 tour ticket15 see14 grac6 man6
 tourism handbook17 besid12 guid11 oth8 attract8
 tourist cit17 rail12 gaug7 oth5
 toward pay27 much12 put5 contribut5
 towel com21 wall11 besid10 sta9 part9
 town contract6
 toxic condit7 against5
 toxin liv21 know13
 toy suppl14
 toyota hilux13 blu12 truck5
 tqa translator16 cert9
 tra restor7
 trac caus32 reason7 find6 lead6
 traceabil enter7 track7 referenc7 using6
 traceabl train12 non8 europ6 und6 doc5
 track system6
 tractor machin7
 trad long7
 trademark own11 land5
 tradespeopl list12 affect8 slat8 despit8 weren8
 tradesperson requir18 do11 deadlin9 certific7 repair6
 tradit idea9 strength9 build9 hold6
 tradition govern34 year6 kubla5 typ5
 traditional field10 increas7 favor6 classif5 labell5
 traffic big11 back5
 trail record5
 train sess5
 traine guard6 hir6
 trait miss15 applic5
 tram wheel5
 tran feb8 aylsham7
 tranch equip6 wait6
 transact mone7 record7 big5 financ5
 transceiv cabl9 long8
 transco unit11 februar10 box7 seventh5
 transcrib not27 handwritten17 physic8 writ6
 transcript mat10 far9 near9 contain8 requir7
 transeast fifth14 april8 batch7 suppl7
 transf pay8 mov6
 transfer transf33 mov18
 transferabl expand6 exclusiv5
 transfere transf27 new9 regist6
 transferor transf48 do7 regist6
 transform fingerprint14 biometric13 fac12 turn9 featur7
 transglob upd19 often18 frequenc13 mov6
 transit transport9
 transition lead9 job7 winemak6 technic6 cor6
 transl docu5
 translator transl13
 translingua form14 print7 concern6
 transliter hold10 hamburg10 docu8 spec5
 transmiss hawthorn7 effectiv6 evershield5
 transmit official14 email10 tre7 writ7 deem7
 transparenc public9 infect9 releas9 numb8 figur6
 transparent fleet6 head6 smooth6 crew6 around5
 transvers mountain31
 trap silt10 used6
 travel trip6 cost6
 travell trip12 check7 accomplish6 set5
 tre count9
 tread handov6
 treadmill machin12
 treasur westpac21 often11 email7 coupl5
 trefor probuilt6 spar6
 trelawn hour13 unpaid11 driv9 his7 sum6
 trelisk add8 festiv8 work6 contribut5 leila5
 tremble standard8 even8 pot8 coventr5
 tremor learn8 situ8 ronan8 fil7 boss7
 trench dig12
 trend tier5 medium5 second5 init5 standard5
 trent area5
 trevithick invent22 cre10 devic5
 trew not9 representativ8 uefa7 outcom6 behind6
 triag deadlin9 urgent7 attent7 review6 backlog5
 triall tri19 upd15 start7 used6 track6
 trib land6
 tribun foot5
 tribunalx month12 verid8 payroll8 each6 cost5
 tribut funer15 foot9 behind9 cover8 third8
 tributar rhin18
 trienn often27 frequenc18 reap10 permit7
 trig happen12 next11 isn10 miss8 step6
 trigger go12 off10
 trim hoof9
 trimbl devic8 corrupt5
 trin extra11 read10 remain9
 trio technolog16 trib10 use5
 tripl expans12 utiliz9 compound7 sort6
 trolle system13 plac6 temporar6 well5
 troop upris13 call8
 tropic caus14 rainforest8
 tropical environment10 book8 accord7 clim6 third5
 trot amount19
 trottsgarden april9 email8 messag6
 troubl health14 digit5 northg5 centr5
 troubleshoot component8 reach6
 trous replac7 jump6 spar6 piec6 hasn5
 trowbridg confirm25 appl9 cabl6
 tru push9 ground9 prov8
 trunc dif15 expect10 timestamp10 incident9 monitor7
 trunk diseas13 spread9 consider6 view6 strong6
 truro happen9 plac8 tak6
 truss design13 clear7 framework7 saf6
 trust mone7
 truste trust7
 try sort14 out9 stag7 mov7 bring6
 tsb account21 balanc16 numb10 suppos7 bank6
 tss devic10 item10 secur7 assign7 laptop7
 tten fossil9 believ7 rar6 current5
 tub pol11 meet8
 tue fridg14 saturda11 cold11 sinead5 storag5
 tuesda doe10 tim5
 tuf emergenc13 incident10 restor8 mater6
 tugh temur17
 tulip flow6 nev5 unrecord5 fork5
 tun piano8 whos7 wet6
 tundra age5 term5
 tunnel crash5
 tur machin12 capabl6
 turbin wind8
 turf sprinkl12 afternoon12 sixteenth6 kick6 didn5
 turke food16 pet10 spec5
 turkish ottoman37 team5
 turn maintenanc15 stop7
 turnaround even7 though7 target5
 tuscan freya18 sell17 part11 check7 ask7
 tutor teach10 group5
 tweed berwick15
 twelv year19 long18 last8
 twent long12 aft8
 twentieth land8 through8 suppos8 big8 bank6
 twic often26 touch6
 twin infinit21 amount16 nam12 design5
 txt person9 tim8
 tyn dig9 machin9 go9 performanc8 wrong7
 typ man14 remain8 still6 thi6 leav6
 typic standard12 consider11 ordinar6 classific5 prevent5
 typical man8 kitchen7
 uat trail14 penalt13 bug10
 uhd spec23 los8 memor8 technic7 insid6
 uka dpo19 handl9 offic8 complianc7 author6
 ukrain protest5
 ulna injur9 arm8 seriou7 his6 fall6
 ultim typic15 get11
 ultimat idea23 str16 add8 fin7 plac6
 ultrasonic glasswar17 solut9 chemic7 appl6 equip6
 ultraviolet light17 effect9 stand7 troubl6 final5
 ulu dynast19 nam8 yuan5
 umbrella art9 leftov9 youth8 extra7 audit7
 una shar5
 unabl happen19 cannot16 becaus5 tak5
 unaccount miss31 man12 didn9
 unaddress staf7 tomasz7 disciplinar7 fac6 bring6
 unaffect fault14 thos12 sheet10 questionnair9 receiv8
 unaid indian15 help15 term5
 unalloc budget10 miss7 unrecord6 elsewher6 weren6
 unanimou tied8 payout7 enough7
 unanimous decid12 mot8 propos6 accept6 tied5
 unannounc allow17 warn8 without7
 unanswer silent12 knock11 thre10 next7 anyon6
 unanticip oil9 gearbox7 break5
 unapprov not13 without7 combin6
 unattend leav7 do6
 unauthoris without21 permiss13 someon9
 unauthoriz without10 edit7 morn5
 unavailabil ear15 wasn10 gap6 aris6 tak5
 unavailabl miss11 isn9 availabl9 first6
 unawar know13 second9 golf6
 unbrand downtim8
 uncertaint situ15 involv6 bet6
 unchalleng shar11 wish6 deal6 inherit5 closur5
 unchang extra8
 unclaim hasn7
 unclear turnaround10 within9
 uncollect leftov15 retain11 unload8 haven7 get6
 uncommon accidental9 event8 introduct7 larg6 recruit6
 unconditional guarante19 loan15 stand14 behind14 responsibl7
 unconnect lead16 arriv12 connect11
 uncontamin unus14 returnabl10 item8
 uncur mater19 und16 breach12 eith9 oth9
 und much6
 undamag condit8 accept8 back7 stat6 send6
 undeliver statu11 fym9 yet8 final8
 undercharg pric9 batch7 item6 error6 shortfall6
 undercount vial20 shortfall7 batch6 root5 own5
 underdevelop assess11 slow11 mark11 down9 loc9
 underestim develop10 view10 cas8 exact7
 underfloor heat11
 undergo befor22 going6 test6 team6 check5
 undergon test8 full5 put5
 undergradu student14 post8 class7
 underground prior8 polish7 defend6
 underhill giv6
 underl bad7 despit6
 underla part12 roof7
 underleas tenant18 rent10 leas6
 undermin avoid11 might9 proper9 ful8 caus7
 underpa shortfall7 effect6 rel6 demand6 breakdown5
 underpaid underpa12 figur7 rent6 responsibl5 term5
 underperform performanc12 actu6
 underperformanc ground8
 underpin bas30 uplift5 refurbish5
 underpower not9 accord8 wall5
 underserv entrepreneurship17 typ9 surviv8 consider8
 undersign firm12 want9 nupt8
 undersiz expect7 com6 alwa6 loung6 chil6
 understaf staf17 ear11 initial8 underperform8
 understand contact10 return6 mean5 complet5
 understood understand19 trant7 ment6 husband5 think5
 undertak see6 facil5 finaliz5 auditor5 timefram5
 undertaken repair21 point7 prov7 main7 carr6
 undertook allow9 rev9 journe6 thea5 hook5
 underus leas6
 underutilis underus11
 undervalu amount9 wif8 low6 point6 visit6
 underwa complet8 keep5
 underwent oper21 becaus13 happen8 aft6 part6
 underwrit start9
 undetect anyon9 warm9 report6 frozen6 destin6
 undocument wall12 man9 protect9 ston8 sect7
 undu pressur14 his8 argu5
 unemplo hard9 productiv9 business9 liv6
 unencrypt laptop12 encrypt10 machin7 new7 unsecur6
 unep ipc24 assign7
 unequ among11 theoretic9 evidenc9 composit6 between6
 unesco gorg43 call8
 uneven wrong9 surfac7 defect7
 unexpect extra10 heav8 bill5 caus5
 unexplain night9 thos8 april7
 unfair oth9 claim7 bring6 employe5
 unfit statu14 keep11 using8
 unforeseeabl budget14 spend8 food7
 unforeseen remed10 plan9 cost6 reason6
 unfulfill suppl10 charg7
 unif singl11 magnetic8 oblig8 whol8 idea8
 uniform cloth13 wear12 cov8
 unilater patch16 between16 differenc15 job15 beyond5
 unintend approv22 rollback18 thumb6 norm6
 unintention off6 alarm6 caus6 reason5 exercis5
 uninterrupt per20 jun7 thre6 sta6 month6
 union european16 law7 ent6
 uniqu track12 factor7 onc7
 unisex man16 didn9 colour7 pass5
 unit man12
 univers year14 man9 benefit5
 universit univers16 decid10 aid6 attend5
 unjust blam17 anarch10
 unknown effect13 employe8 may8 typ6
 unlawful using26 requir14 beer6
 unlead fuel14 receipt12 paperwork8 absent6 essent5
 unless without13 must6 doe5
 unlicens spend10 licenc7 plac6 fund5 open5
 unlik often15 mean11 against7
 unlist visitor12 list12 pass8 expir7 term5
 unload load8 man5
 unlock gath8 room7 disappear7 supervisor6 alarm6
 unlog miss20 enter7 rev5 whil5
 unmark dpd16 packag13 quant5
 unmet progress8 going7 seriou6
 unmitig trench14 way9 wall7 depth6 giv5
 unnatur riv16 geoglyph6
 unnecessar doctor15 diagnos11 involv8 rul7
 unobserv pow18 sudden9 cris9 quick8 health6
 unoccup empt10 changeov10 hall9 complianc7 non6
 unopen back10 returnabl8 send7 return7 condit6
 unpaid pay23 owed7 mone6
 unpair produc9 effect8 oxygen6
 unpasteuris fyld17 valle8 raw7 week6 milk6
 unpatch vers22 softwar12 secur11
 unplan reason11 east6 wing6
 unprocess window8 week7 dela5
 unreasonab right18 pass11 els7 permiss6 consent6
 unreconcil match6 mismatch6 print6
 unrecord record8 find6
 unrecover mirrabooka7 fifth7 latest6
 unrecoverabl los13 miss9 sum9 accept8
 unrectif paula26 befor14 beth13
 unregister join6 event5 competitiv5 exclus5
 unreimburs lat11 handov10 extra8 deal8 compan8
 unrel down9 going6 recent5 even5 crack5
 unreport problem7 fin6 card6
 unresolv problem8 back7 resolv7 issu7
 unresponsiv perform15 patrol10 fail8 devic5 die5
 unrest emperor13 lat12 isol5 stop5
 unrestor numb16 rebuilt7
 unrestrict level10 team8 group6
 unsaf call16 repair9 trip8 stop7 decid5
 unsanitar handov18 shift6 medic6 med6 compens6
 unsatisfactor reason13 poor9 background9 going8 happen6
 unscan diesel18 wasn10 valu8 cop6 nev6
 unschedul final12 couldn7 run6 servic5
 unseal mess9 truck7 particular7 adhesiv7 drum7
 unsecur ago11 knock11 twic10 answ7 shut6
 unsolv propos12 his11
 unspent leftov14 unus11 hasn10
 unstabl first9 per7 vers7 init6 limit6
 unsuccessful denim10 test5 practic5
 unsuitabl book24 satisfactor12 holida10 choos9 man7
 unsustainabl may12 main11 reason8 near7 correct7
 until long15 doe9 end8 stop5
 untraceabl asid30 far14 set7
 untrack tru11 win8 accept8 kind7 someth7
 untrain haven11 tamsin9 yet7 blam6 log6
 unupd wasn8 cost6 ton6 unplan5
 unus leftov7 used6
 unusabl weren11 oper9 affect8 undamag7
 unusu odd9 suspiciou8 breach6 rais6 network6
 unusual may14 stor6 try5
 unutilis approv10 unus6 wasn6 main5
 unverif financ7 miss6
 unwill cannot10 altern10 over7 step5 win5
 upcom com10 do9 attende7 prepar6 discuss5
 upd new11 chang6
 upfront cours11 train7 join6 first6 foundation5
 upgrad cost7 system6
 upheld grievanc25 confirm10 decid9 rais9 question5
 uphold approv20 ris16 rais14 actual8 cannot6
 upkeep keep9 good6 servic6
 upland becaus16 countr14
 uplift much8 increas8
 upload onlin9 digit5
 upon happen28 aft13 doe8
 uppercas contain7 mix7 password6 interv6 grant6
 upright steinwa18 damag14 piano14 thre9
 upris typ11 plac5 warsaw5
 ups window8 follow7
 upskill train18 fifteen9 hundr8 author6
 uptak haven9 yet8 still5 switch5
 uptim reliabil8
 upward quot16 befor14 increas12 first11 ris7
 urban zip8 cit6 count6 tot5
 urg plac12 don11 order7
 urgenc redo14 claus11 discuss7 colleagu7 text7
 urgent emergenc6 quick6
 urinar per13 kilo10 diet8 food8 pet7
 url appl12 using11 regatta10 form7 applicant6
 ursb inverara14 cycl10 build8 often8
 usa vantag11 upd6 often5
 usabil affect13 failur10 trail10 bug9 seriou7
 usabl spec10 everyth7 open5
 usag use29 used7 much5
 usb stick10 drop5
 use used14 using7
 used use25
 useful business6 add6 thing6
 user man21 system5
 usernam book14 alarm7 trigger7 mishap7 upset7
 using use31 used22
 ussr responsibl19 middl10 east9
 usu doe12 annu6 dat6 thi6
 usual doing9 degre6 term6 used5
 utc tim15 loc8 end7
 util energ9
 utilis used25 track7 usag6
 utilit hom11 expens7 each6 spend5
 utiliz percentag16 educ9 plac8 attend7 used7
 uttoxet rais12 react12 form12 contribut8 sum7
 uvb old15 chemic11 less8 via8 person8
 vac leav42 sta7 mov7 she6
 vacanc basic8 empt8 bring7 period6 upkeep6
 vacant over9 hand7 empt7
 vaccin vaxpro10 new6
 vacuum seal11 feed6
 vad verid11 payroll10 month9 cost5
 vagu mark22 anarch15 show8
 valid approv5 long5
 validfrom lic11 ifr8
 validto lic11 ifr8
 valle milk8 dair6
 valu worth17
 valuabl accident10 thi9 result9 pass7
 van vehicl6
 vanc person8
 vandalism harm8 includ8 win7 cov6 typ6
 vanguard earn7 payout5 return5
 vantag hir7 temporar7 clean7 anyth6
 var chang21 upd7
 variabl fiv27 year13 rat8 aft5
 varianc differenc11 quart6 much5
 variant pie16 gluten10 typ6 fanc6
 variet different10 becom9 percentag9 mak9 practic6
 variou typ15 exampl11 oth8 countr6 nam6
 various usu10 asid9 bond7 dioxygen7
 varsovian regard10 plac7 destin7 themselv6
 vasa becom8 iii7
 vast describ10 team8 southern7 california6
 vat tax15 much7
 vaudreuil franc12 caus7 weakness5
 vault fil7 cod6 secur5
 vaxpro shot12 pric8 rat7 begin6 point6
 vector determin12 forc11 pull8 rop6 acceler6
 vega megareg17 human8 expand6 past5
 vegan brixton29 unpaid14 fifth7 clear7
 veget scientist5
 vegetabl veg11 down7 produc6 fresh6 slip5
 vehicl car22 van16 driv9
 vein his16 diagnos11 major5 admiss5 setback5
 veloc mot9 constant5
 velvet protest5
 ven replac11 repair10 suit6 altogeth6 forward5
 vend machin20 durham10 becom6 activ6
 vendor suppl21
 venetian return12 first8 mone7 call7 european6
 venison tim15 food11 road10 bit9 terrin7
 vent area5
 ventil air9 area9 monoxid8 underground5
 ventilator secondar19 both8 next8 down7
 ventur mone13 fin9 owe6 becaus6 compan5
 ventura singl12 eight8 doe7
 venu event10 coordinator5
 ver next12 review12 again7 collect7
 vera patch11 someon9 outsid8 instanc6 tool6
 veras patch11 someon9 outsid8 instanc6 tool6
 verb someth6 go6 count6 boss5
 verbal help17 fall11 paperwork9 hazard6 timelin6
 verid month17 payroll11 each9 cost6 wag5
 veridian team6
 verif check30 confirm21
 verifiabl notic14 april12 tenth10 hull5
 verific check36 verif6 confirm5
 verita proper8
 vers upd9
 version man17 show9 didn8 person7
 versu skill10 acceptabl7 teach7 specific6 cover6
 vertebr adaptiv13 part6 organism6
 vertic slop9 tilt9 certain5 wetness5
 vessel boat26
 vest requir9 bright7 visibil6
 vet anim16 safet7 medicin6
 vetcloud system13 seventeenth6 technic6 reach6 outag6
 veterinar vet15 zephyr12
 vetm deliver9 arriv8 specific6 toda6
 veto pow15 decid12 titl6
 vetopro short10 treat6 flea6 frontlin5
 vetsourc ris10 pric9 expir8 old7 euthasol7
 vhf night12 silenc12 alert7
 via send10 through8 method6 man6
 viabil important5
 viabl plan15 rebook6
 vial contain6
 vibr problem15 machin12
 vic board9 govern9
 vicin recent24 look11 tied8 ago8 hom7
 victim popul21 test7 least6 loc6
 victoria doe6
 victorian percentag9 farmland8 victoria7
 viessman boil10 caus9 heat8 often6 cut5
 vietnam amount16 oper11 run9 war7 larg6
 view see11 man9 look6
 viewabl through13 man12 bit11 each9 month8
 vik marr7 cre5
 vikram giv8 off7 light6 green6 sign6
 viktor reason11 fifteenth7 march6 titl6 concern6
 vill town11 african6
 villag call21 age12 heck7 anywa7
 vilniu becom8 iii7
 vin coolant24 mistak11 fix9
 vinexpo vac8 befor7 ahead6
 vineyard chanc5 fast5
 vintag win33 old10
 vintn win28 event9 tast6 civic6 man5
 viol amount8 much6 popcorn6
 violenc violent13
 violent disobedienc11 activ9 civil8
 violin regard7
 vir self12 small12 miss6 onl6 sam5
 virgin besid12 addition11 anymor7 result5
 virginia colonist20 british8 huguenot8 revolutionar6
 virtu couldn5 doctor5 reec5 bundl5
 virtual sort14 cre10 shrink9 year7 decad7
 viru process5
 virus viru26 against6 immun6
 vis ronan19 his17
 visib swap7 calendar6 technician6 carr5
 visibil vest18 sit9 requir8 safet6 bright6
 visibl show11 wrong9 affect7 problem7 find6
 visitor guest14
 vistula warsaw22
 visu look8 crash8 vehicl7
 visual check38 health10 inspector8
 vit medtech36 gam6 gear6 until5
 vitalsens devic8 platform8 distanc8 handl7 via6
 vitamin natur6
 viticulturist darl8 land8 tru8 lat8 condit7
 vito van14 next5
 vitora boil10 caus9 heat8 often6 cut5
 vlan screen13 setup8 alnwick7 network6
 vns deadlin20 wing10 blow10 saf5
 voc sess12 outstand7 voic6 still6 januar5
 vocation accessibl14 stipend13 receiv9 prior9 call7
 voic past9 isn8 trig6 lat6 heard6
 void consequenc11 don6
 volatil use21 goe13 good7 might6 pric5
 volkswagen tetbur13 skip9 pay6
 volt error9 warn9 show8 com7 breakdown5
 voltag bath6 port6 dispatch5
 voltflex plac12 availabl11 anywher11 each10 system7
 volum run7
 volunt help23
 voluntar term18 chaudr14 minimum8 commit7 within6
 volunteer volunt24 sign16 help6
 volvo schedul11 sixteenth9 van8 arriv8 suppos6
 vomit inform14 nearest10 notif8 alert6 suppl5
 von scientist9 bod9 commerc7 use6 und6
 vorarlberg constanc12 besid7 els6
 vosg countr11 rhin9 captur7 stream6
 vps pinnacl14 norm7 leed6 crm6 recov5
 vrf maintenanc11 task7 refill6 cover5
 vrv full9 address9 town6 postcod6 exact6
 vsl funct9 key8 cod7
 vulnerabil secur12 didn10 fix6 much6
 vulnerabilit complet7 pass7 secur6
 vulnerabl setup9 still8 rollout7 ful6 push5
 waal doe15 cit9 german6
 waddington drop12 argu9 clash7 guy7
 wag work9 earn6
 wahhab follow11 interpret7 posit6 classif6 conservativ6
 wahhabism view6 encourag6
 wait docu15 send11 haven6 pap6 outstand6
 waiv giv8
 wakefield person8
 wal deal7 countr7 law5 thi5
 walk his8
 walkthrough walk9 leon8
 walkwa car16 path13 walk8 lot7
 walloon england15 colon8 cit7 origin7 settl7
 walnut end9 tabl5
 walt school8 discov6
 walthamstow suppos16 incident7
 wanda person11
 want spend9 phon7 going5
 wapentak foss16
 ward monitor8 setup7 wir6 result5
 warden evacu7
 wardrob light9 lamp7 piec7 itself7 hand6
 warehous storag6
 warfar factor13 negativ13 impact13 follow11
 warfarin procedur13 kind12 enough10 do8
 warlord afghanistan12 econom6 fought6 leav5 produc5
 warm show6
 warmth notic15 short8 fall6 feel6 januar5
 warn alert12
 warp wrong13
 warrant guarante7 promis5
 warrington sit6
 warszawa factor16 egypt13 build10 far6 cit5
 wash clean10
 washington feel10 go6
 washroom result7 inspect7 approv6
 wasn los11 inform9 loc8 protect7 test7
 wast mater5
 wastewat wat16 acid8 zon7 outsid6 ring6
 watch see33 happen19 witness9 accord7
 water going11 entr9 anyth7 garden6 start5
 waterfront crash12 cad10 caus6 comput5 sav5
 waterlog wat14 major11 wet11 ground9 find7
 waterproof satisf7 lead6 contractor6 weren6 membran6
 waterweg off6
 watson depot11 again10 chair6 king6 lyn6
 wav short15 scientist10 think10
 waveform album12 sing7 cov6 voc5
 wavelength singlet25 process10 common6 object6
 way address12 hous11 doe6
 waypoint drop6
 weak activ7 password6
 weaken weak13 impact10 condit8
 weakness symptom11 condit9 patient9 claimant9 hospit6
 wealth best5
 wealthiest risk8 chicago7 ord7 richest7 teach7
 weapon invent14 using13 war12 dur11
 wearsid amount12 fre6 down5
 weather condit21 roof17 edg10 position7
 websit onlin9 referenc8 start5
 webstream recover13 audio11 feed9 minut7 onlin6
 wed event5
 wedg look17 stat9 find9 inspect8 pictur7
 wednesda day20 week6
 weed garden22 see10
 week long11
 weekda day6 morn6 tim6
 weigh vehicl9 someth7 crash7 impact6 involv5
 welcom allow11 try7 kind6 run6 nam5
 weld fail14 leak13 lead6 expos5
 welfar child17 well6
 well doe21
 wellb child6 bet6
 welsh grant12 yet6 releas6 gap5
 weren miss15 outd11
 wern loud10
 westcountr dhl7 ship7 bound6
 westerfield batch15 level12 awa11 barle7 detect7
 westerleigh end14 servic6 finish6
 westernmost stick13 beyond12 accur6 affect6 doesn6
 westfield project8 reason7 do7 nam5
 westg amount9 much9
 westland link13
 westmead clos9 contain8 read8 gap7 requir7
 westminst issu10 pleas9 alread8 aren8 spec7
 westmoreland percentag12 ris10 now8 pric5
 westmorland amount9 refus9 cas8 challeng7 contest6
 weston leav19 sat7 unattend7 idea7 car7
 westpac touch6 split6
 westpark turn20 cycl10 age10 loc9 her9
 westsid hom12 referenc8 quot6 link6 settl5
 westward nativ19 way9 tributar8
 westwood enough9 qualif7 good6 green5
 wet happen30 lad14 spot5
 wetland rul8 environment7 appl6 offic6 docksid6
 wgcag last9 releas5 payout5 research5
 whatev call23 hop15 going9 speak6
 whatsap man27 much12
 wheat grain10
 wheel bik9 fix7 wrong7
 wheelchair aid11 mobil9 chair7 spec6
 whenev kind17 produc12 plac10 insuranc10 see8
 whenmiss forklift9 temperatur6 cold6 storag6
 wherea long22 happen12 condition9
 whereb sign16 win13 requir9 suppos9
 whereupon ban9 usu9 stop8 incur7 isn6
 wheth decid11 plac7 repossess7 yet5
 whichev decid13 last12 choos8 mei7
 whil befor9 last7 long6
 whilst principl14 aris10 parlia6
 whistl gear13 sur11 seven7 present7 supervisor7
 whit plat6 employe6
 whitb start8
 whitelist rdp12 method8
 whitlock person8
 whitmor going22 fan13 extractor5
 whol contract13 claus13 entir9 thi7 full7
 whom component11 fix9 dur9 part8 bit7
 whos his9
 whr lon16 remot6 overse6 charg6 guidelin5
 wickham address8 plough6 doubl5
 widespread elsewher8 doing7 wors7 becam7 need5
 widow fift8 thousand8 know8 transf8 dat8
 width wid24 big15 look7 doe6
 wif husband7 eleanor5
 wight approv19 still14 request11 chain5
 wigton item5 keep5
 wijk nam15 reg5
 wild first7 start7 temp5
 wilderness geoglyph8 human7 credit7 along6 discover6
 wildflow plastic10 film7 weigh6
 wildlif dat12 natur11 brochur7
 wilkinson health17 soc8 countr6
 william order5 oven5
 willow sell7 build6
 wilson gillian12 she5 lin5
 wiltshir lat25 dispos9 plastic7 level7
 wincanton outreach10 refer6
 wind clos6
 windermer departur6 setup5
 window tim12
 windscreen window10 kxj7 glass7 now5
 winemak win19 statu7 year7 begin7 mix6
 wing build10 part6 sect6 eastern5
 wip eras8
 wir project7 fix6
 wish funer29 want26
 witham drainag8 exact7 latest7 net7 leak6
 withdraw tak15 out8 pull8
 withheld withhold8 keep8 back7 mone5
 withhold back10 hold10 withheld9 keep5
 within aft16 soon16 must14 long7
 without befor7 need6
 withstand valv17 protect10 vers8 qual7 mater7
 witness she17 her8
 wmo ipc24 assign7
 wobbl shak11 pull9 hard6 problem5
 woburn pric8 key7 fetch6 ultimat6 fin6
 wokingham colour9 road8 used6
 wolverhampton month11 specific9 und7 april6 good6
 woman issu6
 wood nathan6 wheth5 standard5
 woodbridg verific11 miss8 renew8 step7
 wooden proper10 eleanor9 detail8 show8
 woodle electric17 gas17 tot7 across7 year6
 wool fabric15 turn9 crimson8
 worcest setup8 cov8 guarante7 stand5 guaranteed5
 worcestershir galax10 patient6 ford5
 work job6
 workaround refund9 error8 affect7 man6 patient5
 workda day14 often12 percentag9 show6 tab6
 workflow storag9 man8 person5
 workforc sit8 writ8
 workload bristol28 begin10 responsibilit6 start6 dut5
 workmanship defect10
 workplac bronchit13 absent12 trant7 cer7 quest6
 workshop train6 learn6 sess5
 worksit spend9 substanc8 restrict7 path6 spra6
 workspac shar14 big8 spac8 collaborativ8 siz6
 workst comput29 machin9 desk5
 worktop kitchen24 spec9
 worldwid world24 anywher16
 worm typ13 detect9
 worr concern14 problem11 look10 isn6 stat5
 wors obstruct10 expect9 problem6 block5
 worsen wors36 get16 problem7
 worship area20 huguenot16
 worst provid11 likelihood8 represent6 classific6
 worth valu32 much19
 woughton sur7 gap7 part6 second6 reg6
 wreath flow12 flor10 tribut6
 wreck oppos13 put10 typ10 might9
 wren applianc15 complet12 break10 oven7 she5
 wrench tool17 cod10 now8 nam7
 wrexham wheel12 cost11 recondition7 grant7
 wrist her15 she9 injur7 off6 sinc6
 writ must18 befor6 need6
 wrong deliver7 correct5
 wroxham mov23 moth15 responsibil8
 wse referenc13 numb12 greenlit7 cod7 authoris7
 wstl due9 charg9 ask8 plywood7
 wyb chang6 report5
 wymondham specific7 numb7 return7 ahead6
 wythall cabl17 becaus7 pow5
 wzt van11 swap7
 xanth person5
 xerox weigh14 overrid8 thickness7 adjust7 heav6
 xiv king10 centur7
 xlsx spreadsheet11 leas9 renew7 upd6 green5
 xqk road8 again5 thos5
 xuanzheng bas5
 xyz valu13 month13 own9 list8 shar6
 yal harvard6 riv6 set5
 yard man13 much6
 yaseen enjo11 shar7 both7
 yasmin she8
 yaw invert17 owed15 sse9 document6 chequ6
 ybarrowman clean18 turn12 apr7
 year long16 doe9
 yeast batch11 antibiotic7 don6 avoid6
 yellow modern7 cost6
 yeovil drop5
 yersinia mean14 pest11 old7 pathogen6
 yesterda fix15 much7 item7
 yet still7
 yew hedg22 back8 ground8
 yfq jul15
 yhpt char12 purpos10 leav9 woman7 sum6
 yhz pick6
 yield year10 incom7 earn7 percentag7
 yjx leav8 charg5
 yoghurt pasteuris14 mistak13 bus5
 yorkshir und6
 young group22 larg9 youth9 child7
 youngest son8 age8 adult8 fam8 sist8
 youth young10 program6
 youtub video18 spik8 begin7 discuss6
 ysgol amina22 bellam15 beth13 recit12
 ysimmon pvanc31 activ6 remov6 track5 green5
 yuan chines12 dynast11 kubla5
 yusef tractor7 sav6
 yusuf giv5
 yyy main8 storag6 add6 put6
 zaman person9
 zealand along13 public13 cit9 predict8
 zeb devic15 back9 recover7 measur7
 zephyr handl7 vendor6 official6 oka6 rul6
 zhongshu part10 govern5
 zhu math8 publish5
 zielinsk man5
 zinc middl13 ord8 fill7 gath7 rainwat7
 zip coat7 outerwear6
 zofluran anaesthetic12 gas9 pric7 high6 thi6
 zolamol birmingham12 medicin8 batch6 through6 parcel5
 zon area32
 zoom join19 board12 gather7 respond6
 zqp brak21 plat6 stop6
 ztr bill7 fail7
 zur numb16 sourc8
 zurich insur23 giv8 answ8
 zyx job18 mov7 thi6 used5
`;
return { LINKS };
})();

// coordinator/stands.mjs
const M12_stands = (() => {
// stands.mjs — which words of a line stand for which words of a question, learnt and not listed. A file says "terminate" and people ask how it can end; a file says "remuneration" and they ask what it pays. other.mjs
// holds the words somebody thought to write down; these came from questions known to be answered by a line, each question read as a loose translation of the line that answers it (IBM's first translation model: Brown,
// Della Pietra, Della Pietra and Mercer, 1993). The links are data (links.mjs), made from invented files and public reading tests, never from anybody's own.
//   linksOf(text)            → Map question word → Map line word → how well the one stands for the other, 0 to 1     text: one line word to a line, then the question words it brings out, each with its share in hundredths
//   familiesOf(texts)        → what learnt() needs of the lines: the word families of each, and how rare each family is among them
//   learnt(F, words, links)  → for each line, how much of what the words ask for it holds, in the same words or in ones that stand for them: the best line 1, a line with none of it 0
// Pure and total: input it cannot read meets nothing.
const { rootOf } = M11_other;
const { terms } = M3_recall;
const { LINKS } = M13_links;

const PULL = 0.25;      // a word that brings out the one asked in six questions of a hundred is worth half of it, not six hundredths: the share is raised to this power
function linksOf(text) {
  const by = new Map();
  for (const line of String(text ?? '').split('\n')) {
    const [word, ...asked] = line.trim().split(' ');
    for (const a of asked) { const m = /^(\D+)(\d+)$/.exec(a); if (m) { if (!by.has(m[1])) by.set(m[1], new Map()); by.get(m[1]).set(word, Math.min(1, (+m[2] / 100) ** PULL)); } }
  }
  return by;
}
const LEARNT = linksOf(LINKS), family = (text) => new Set(terms(text).map(rootOf));

function familiesOf(texts) {
  const lines = (Array.isArray(texts) ? texts : []).map(family), held = new Map();
  for (const l of lines) for (const r of l) held.set(r, (held.get(r) || 0) + 1);
  return { lines, rare: (r) => { const n = held.get(r) || 0; return Math.log(1 + (lines.length - n + 0.5) / (n + 0.5)); } };
}

function learnt({ lines, rare }, words, links = LEARNT) {
  const asked = [...family(words)].map((r) => ({ r, by: links.get(r) || new Map(), w: rare(r) }));
  const all = lines.map((l) => asked.reduce((s, { r, by, w }) => { if (l.has(r)) return s + w; let best = 0; for (const x of l) best = Math.max(best, by.get(x) || 0); return s + w * best; }, 0)), top = Math.max(0, ...all);
  return all.map((s) => (top > 0 ? s / top : 0));
}
const _default = { PULL, linksOf, familiesOf, learnt };
return { PULL, linksOf, familiesOf, learnt, default: _default };
})();

// coordinator/reading.mjs
const M1_reading = (() => {
// reading.mjs — what the two readers are given, and what the small one makes of it.
// Pages come in as a product holds them ({ where, text }) and are cut into the lines a person would point at: a clause, a paragraph, a run of fields, one row of a table. Every line keeps the page's own words,
// so whatever is quoted from it reads back on that page. A heading is carried with the lines under it, so a reader knows what "within seven days" is about, and is never glued to the sentence below it.
//   cut(pages)                        → the lines: [{ id, topic, file, where, label, heading, text, row }]     row: what is always quoted whole: a table's row as the page has it (its text names the columns), a line from the record
//         a page that is not open but has proved lines on the record comes as { where, kept: [[about, words]] }: those lines, each under what it was kept about
//   openFiles(pages)                  → { units, index, vocab, aliases, families }
//   nearestByWords(files, question, n) → ids, the lines nearest the question by its words and by other words for the same thing (other.mjs); a line that could not be the answer (kind.mjs) goes back
//   look(files, question, seen)       → { asks, lines, read, order, near }     the small reader: seen = { q, meaning } when its model is open, else by words alone
//         asks: the kind of answer the question asks for ('a length of time'), or null     lines: how many it weighed
//         read: what the deeper reader should read, the likeliest first, and only lines that could be the answer: [{ id, agree, line }]     agree: how far words, meaning and the small reader's own choice all point at that line (0 to 1)
//         order: the nearest lines whatever they hold     near: the three to show a person when nothing more is known
//   pointAt(files, id, reading, question) → the words the deeper reader pointed at, or null when they are about somebody else
// The arithmetic of both readers, the search and the rule the small one chooses by are privilege's and the weave's, unchanged (vendor/). Nothing here writes a word.
// Pure and total: input it cannot read gives no lines, never a throw.
const { kindOf, follows, factsOf } = M2_matter;
const { buildIndex, search, terms } = M3_recall;
const { ground, indexText, stem, analyse } = M4_ground;
const { normalise, vocabOf } = M5_asked;
const { rank } = M6_meaning;
const { answerFrom, pickSentence, quoteAt } = M8_answer;
const { aliasesOf, askedParty } = M9_party;
const { asksFor, holds, could } = M10_kind;
const { rootOf, rootsIn, ideasOf, inOtherWords } = M11_other;
const { familiesOf, learnt } = M12_stands;

const LINE = 600;      // a longer paragraph is cut at a sentence: the deeper reader takes about a second for every 100 of these characters
const FORM = 300;      // a run of fields ("Date: …", "Prepared by: …") is one line up to here
const NEAR = 8;        // how many of the nearest lines the small reader weighs against each other
const SHARP = 40;      // how sharply it weighs them
const REACH = 40;      // how far down the ranking it looks for lines that could be the answer
const BY = Object.freeze({ other: 0.7, learnt: 0.6, chosen: 0.3, unfit: 0.4, echo: 0.1 });     // with no model open: the share other words have in a line's place, then the share the learnt ones have of the whole (stands.mjs), what the small reader's own choice adds, and what is left to a line that could not be the answer, or that only says the question again
const KEPT = 'on the record';
const LONGEST = 1900;         // a row longer than the record can quote is read as text
const isObj = (x) => x !== null && typeof x === 'object';
const arr = (x) => (Array.isArray(x) ? x : []);
const str = (x) => (typeof x === 'string' ? x : '');
const tidy = (x) => str(x).replace(/\s+/g, ' ').trim();

const NUMBERED = /^(\d{1,3}(?:\.\d{1,3}){0,4})[.)]?\s+(\S.*)$/;
const DATED = /^\d{1,2}(?:st|nd|rd|th)?\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\b/;   // "12 June 2026" is a date, not clause 12
const FIELD = /^[A-Z][\w /&'’().-]{0,40}:\s+\S/;
const FRESH = /^[A-Z0-9“"'‘(•*-]/;                                                                          // how a new sentence, item or clause begins
const DONE = /[.;:!?”"’)\]]$/;

const JOINS = /\b(?:a|an|and|at|by|for|from|in|is|of|on|or|than|that|the|to|with|within)$/i;                                 // a line that ends on one of these is a sentence broken by the page's width

/** aTitle(line) → whether a line reads as a heading: a few words, a capital or a number first, no full stop, not a field, not a sum of money and not half a sentence */
const aTitle = (t) => t.length <= 70 && t.split(' ').length <= 9 && /^[A-Z0-9“"]/.test(t) && /[A-Za-z]{2}/.test(t) && !/[.,;:!?]$/.test(t) && !/\d[.,]\d\d$/.test(t) && !JOINS.test(t) && !FIELD.test(t);

const sentences = (text) => tidy(text).split(/(?<=[.;!?])\s+/);
/** partsOf(text, max) → the text in parts of at most max characters: whole sentences where they fit, else whole words */
function partsOf(text, max = LINE) {
  const out = []; let cur = '';
  const put = (s) => { if (cur && cur.length + 1 + s.length > max) { out.push(cur); cur = s; } else cur = cur ? `${cur} ${s}` : s; };
  for (const s of sentences(text)) { if (s.length <= max) put(s); else for (const w of s.split(' ')) put(w); }
  return cur ? [...out, cur] : out;
}

/** rowsOf(text, sep) → [{ raw, cells }]: a table's rows; a line break or a separator inside quotation marks does not end one */
function rowsOf(text, sep = ',') {
  const out = []; let raw = '', cell = '', cells = [], inside = false;
  const end = () => { cells.push(tidy(cell)); if (cells.some(Boolean)) out.push({ raw: tidy(raw), cells }); raw = ''; cell = ''; cells = []; };
  for (const c of str(text)) {
    if (c === '\n' && !inside) { end(); continue; }
    raw += c;
    if (c === '"') inside = !inside; else if (c === sep && !inside) { cells.push(tidy(cell)); cell = ''; } else cell += c;
  }
  end();
  return out;
}

const mail = (lines) => { const of = (k) => tidy((lines.find((l) => l.startsWith(k)) || '').slice(k.length)).replace(/\s*<[^>]*>/g, ''); return ['Email', of('Date:'), of('From:'), of('Subject:')].filter(Boolean).join(', '); };

function cut(pages) {
  const units = [], topics = new Map(); let at = null;                    // at: the file in hand — its heading, section and table head carry over to its next page
  for (const p of arr(pages).filter((x) => isObj(x) && tidy(x.where))) {
    const where = tidy(p.where), name = where.replace(/, page \d+$/, ''), text = str(p.text).replace(/\r\n?/g, '\n');
    if (!at || at.name !== name) at = { name, file: tidy(name.split(/[\\/]/).pop().replace(/[-_]+/g, ' ')), noun: kindOf(name).noun, heading: null, section: null, columns: null };
    if (!topics.has(name)) topics.set(name, topics.size);
    let k = 0;
    const add = (t, more = {}) => { if (t.length < 2) return; k++; units.push({ id: units.length, topic: topics.get(name), file: at.file, where, label: `paragraph ${k}`, heading: at.heading, text: t, row: null, ...more }); };
    if (Array.isArray(p.kept)) { for (const [about, words] of p.kept) partsOf(words).forEach((t) => add(t, { label: KEPT, heading: tidy(about) || null, row: tidy(words) })); continue; }
    const table = /\.(csv|tsv)$/i.exec(name);
    if (table) {
      const rows = rowsOf(text, table[1].toLowerCase() === 'tsv' ? '\t' : ','), sizes = rows.map((r) => r.cells.length), usual = Math.max(1, ...sizes.filter((s) => sizes.filter((x) => x === s).length * 2 >= sizes.length));
      let body = 0;
      for (const r of rows) {
        if (!at.columns && usual > 1 && r.cells.length === usual) { at.columns = r.cells; add(r.raw, { label: 'column names' }); continue; }
        if (!at.columns || r.raw.length > LONGEST) { partsOf(r.raw).forEach((t) => add(t)); if (!at.columns) at.heading = r.raw.slice(0, 120); continue; }
        body++; add(r.cells.map((c, i) => (c ? (at.columns[i] ? `${at.columns[i]}: ${c}` : c) : '')).filter(Boolean).join('; '), { label: `row ${body}`, row: r.raw });
      }
      continue;
    }
    const lines = text.split('\n').map(tidy), wide = Math.min(100, Math.max(0, ...lines.map((l) => l.length))), stops = (l) => l.length < 0.6 * wide && !JOINS.test(l);     // a line that stops well short of the page's width ends its paragraph
    let buf = [], form = false, label = null, num = null, run = [];
    const flush = () => {
      if (!buf.length) return;
      const l = buf, tag = label || (at.section ? `section ${at.section}` : null); buf = []; label = null;
      for (const t of partsOf(l.join(' '))) add(t, tag ? { label: tag } : {});
      if (form && l[0].startsWith('From:')) { at.heading = mail(l); at.section = null; }
      form = false;
    };
    // a run of headings: the last one heads what follows. When there are several (a title page, a list of names) each is a line of its own too, so none of the page's words are lost
    const heads = () => { if (!run.length) return; const r = run; run = []; if (r.length > 1) r.forEach((h, i) => add(h.text, { label: 'heading', heading: i ? r[0].text : null })); at.heading = r[r.length - 1].text; at.section = r[r.length - 1].num; num = at.section; };
    lines.forEach((line, i) => {
      if (!line) { flush(); return; }
      const prev = buf.length ? buf[buf.length - 1] : null, next = lines.slice(i + 1, i + 6).find(Boolean), over = prev === null || DONE.test(prev) || stops(prev);
      const m = DATED.test(line) ? null : NUMBERED.exec(line), clause = m && (over || follows(num, m[1])) ? m : null, own = clause ? clause[2] : line;
      if (over && next && FRESH.test(next) && aTitle(own)) { flush(); run.push({ text: own, num: clause ? clause[1] : null }); return; }
      heads();
      if (clause) { flush(); num = clause[1]; label = `${at.noun} ${num}`; buf = [own]; return; }
      if (over && FIELD.test(line)) { if (!form || buf.join(' ').length + 1 + line.length > FORM) flush(); form = true; buf.push(line); return; }
      if (prev !== null && stops(prev) && FRESH.test(line)) flush();
      buf.push(line);
    });
    flush(); heads();
  }
  return units;
}

function openFiles(pages) {
  const units = cut(pages), told = units.map((u) => `${u.heading || ''} ${u.text}`);     // a line with what it sits under
  return { units, index: buildIndex(units.map((u) => ({ text: indexText(u) }))), vocab: vocabOf(units), aliases: aliasesOf(factsOf(units)), families: rootsIn(told), kin: familiesOf(told) };
}

const shares = (hits) => new Map(hits.map((h) => [h.i, h.score / hits[0].score]));     // a line's id is its place in the files
const byWords = ({ units, index }, kept) => shares(search(index, kept.map(stem).join(' '), units.length));
function ranked(files, question, kept, chosen) {
  const { units, families, kin } = files, words = byWords(files, kept), other = shares(inOtherWords(families, ideasOf(question))), taught = learnt(kin, question), fits = could(question), asked = new Set(terms(question).map(rootOf)), echo = (u) => terms(u.text).every((t) => asked.has(rootOf(t)));
  const at = (id) => ((1 - BY.learnt) * ((1 - BY.other) * (words.get(id) || 0) + BY.other * (other.get(id) || 0)) + BY.learnt * taught[id] + (id === chosen ? BY.chosen : 0)) * (fits(units[id].text) ? 1 : BY.unfit) * (echo(units[id]) ? BY.echo : 1);
  return units.map((u) => ({ id: u.id, at: at(u.id) })).filter((x) => x.at > 0).sort((a, b) => b.at - a.at || a.id - b.id).map((x) => x.id);
}
const nearestByWords = (files, question, n) => ranked(files, str(question), normalise(str(question), files.vocab).kept, null).slice(0, n);

const whole = (u, or) => (u.row ? JSON.stringify([u.where, u.row]) : or);     // a long line from the record is cut in parts, and is one line
const once = (key) => { const had = new Set(); return (id) => { const k = key(id); if (had.has(k)) return false; had.add(k); return true; }; };
function look(files, question, seen = null) {
  const { q, meaning } = seen || { q: null, meaning: null }, { units, index, vocab, aliases } = files, ask = str(question), n = normalise(ask, vocab), g = ground(units, index, n.kept, ask, n.mapped), asks = asksFor(ask);
  const own = answerFrom({ items: units, g, kept: n.kept, mapped: n.mapped, question: ask, q, meaning, aliases }), chosen = own.refused ? null : own.source.id, tokens = analyse(n.kept, ask, n.mapped);
  // a line as it is shown: a row, or a line from the record, whole and as it was proved; else the sentence nearest the question, or the first that holds what was asked for when that one does not
  const say = (id) => {
    const u = units[id]; if (u.row) return show(files, id, u.row);
    const s = pickSentence(u, { tokens, aliases, vecs: meaning && meaning.get(id), q }), quote = s ? s.quote : partsOf(u.text, 200)[0];
    return show(files, id, holds(asks, quote) ? quote : sentences(u.text).find((t) => holds(asks, t)) || quote);
  };
  const out = (read, order, near) => ({ asks: asks && asks.says, lines: units.length, read, order, near: near.slice(0, 3).map(say) });
  if (!seen) return out([], [], ranked(files, ask, n.kept, chosen).filter(once((id) => whole(units[id], units[id].text))));
  const far = rank(q.kept, [...meaning].flatMap(([id, parts]) => [...parts].map(([k, vecs]) => ({ id, k, vecs })))), close = far.slice(0, NEAR), pull = close.map((x) => Math.exp((x.score - close[0].score) * SHARP)), all = pull.reduce((a, b) => a + b, 0);
  const words = byWords(files, n.kept), meant = new Map(close.map((x, i) => [x.id, pull[i] / all])), agree = (id) => ((words.get(id) || 0) + (meant.get(id) || 0) + (id === chosen ? 1 : 0)) / 3;
  // its own choice, the nearest by meaning, the nearest by words, then on down by meaning
  const order = [...new Set([chosen, ...far.slice(0, 1).map((x) => x.id), ...[...words.keys()].slice(0, 1), ...far.slice(0, REACH).map((x) => x.id)])].filter((id) => id !== null).filter(once((id) => whole(units[id], id)));
  const fits = could(ask), read = order.filter((id) => fits(units[id].text)).slice(0, NEAR);
  return out(read.map((id) => ({ id, agree: agree(id), line: say(id) })), order.slice(0, NEAR), [...new Set([...read, ...order])]);
}

/** show(files, id, quote) → a line as an answer names it: its words, its page, and what it sits under */
function show(files, id, quote) {
  const u = files.units[id];
  return { id, quote, where: u.where, label: u.label, heading: u.heading, text: u.text };
}

function pointAt(files, id, reading, question) {
  const u = files.units[id];
  if (!u || !isObj(reading)) return null;
  if (u.row) return show(files, id, u.row);
  const quote = quoteAt(u, reading.from, reading.to, { asked: askedParty(str(question)), aliases: files.aliases });
  return quote === null ? null : show(files, id, quote);
}

const _default = { LINE, FORM, NEAR, SHARP, REACH, BY, KEPT, cut, partsOf, rowsOf, openFiles, nearestByWords, look, show, pointAt };
return { LINE, FORM, NEAR, SHARP, REACH, BY, KEPT, partsOf, rowsOf, cut, openFiles, nearestByWords, look, show, pointAt, default: _default };
})();

// coordinator/vendor/privilege/vendor/fifth-number/src/cd.mjs
const M15_cd = (() => {
// THE NUMBER TOWER — Cayley-Dickson doubling R -> C -> H -> O -> S (sedenions), exact integer arithmetic.
//   (a,b)(c,d) = (ac + g·d*b , da + b·c*)      conj (a,b) = (a*, -b)
// g = -1 at every level is the standard (definite) tower; g = +1 is the split tower. `gs` carries one
// sign per doubling level, top level first, so the tower can be split at any rung.
// Coordinates are integers capped at LIM, so every product/sum stays far inside 2^53: the arithmetic is EXACT.
// Every export is a pure kernel: hostile input returns null, never throws.

const LIM = 2 ** 20;
const STANDARD = -1;

const okVec = (x) => Array.isArray(x) && x.length >= 1 && x.length <= 32 && (x.length & (x.length - 1)) === 0
  && x.every((v) => Number.isSafeInteger(v) && Math.abs(v) <= LIM);

function levels(n) { return Math.log2(n); }

function gsFor(n, g) {
  if (Array.isArray(g)) return g.length === levels(n) && g.every((s) => s === 1 || s === -1) ? g : null;
  const s = g === undefined ? STANDARD : g;
  if (s !== 1 && s !== -1) return null;
  return new Array(levels(n)).fill(s);
}

function conjRaw(x) {
  return x.map((v, i) => (i === 0 ? v : -v) + 0);
}

function mulRaw(x, y, gs, d0) {
  const n = x.length;
  if (n === 1) return [x[0] * y[0] + 0];
  const h = n / 2;
  const a = x.slice(0, h), b = x.slice(h), c = y.slice(0, h), d = y.slice(h);
  const g = gs[d0];
  const ac = mulRaw(a, c, gs, d0 + 1), dsb = mulRaw(conjRaw(d), b, gs, d0 + 1);
  const da = mulRaw(d, a, gs, d0 + 1), bcs = mulRaw(b, conjRaw(c), gs, d0 + 1);
  const left = ac.map((v, i) => v + g * dsb[i] + 0);
  const right = da.map((v, i) => v + bcs[i] + 0);
  return left.concat(right);
}

// Multiply two same-dimension vectors. null on any malformed input (wrong shape, non-integer, out of range).
function mul(x, y, g) {
  if (!okVec(x) || !okVec(y) || x.length !== y.length) return null;
  const gs = gsFor(x.length, g);
  if (gs === null) return null;
  return mulRaw(x, y, gs, 0);
}

// conjugation: the real part kept, every other coordinate negated.
function conj(x) { return okVec(x) ? conjRaw(x) : null; }

function add(x, y) {
  if (!okVec(x) || !okVec(y) || x.length !== y.length) return null;
  return x.map((v, i) => v + y[i] + 0);
}

function sub(x, y) {
  if (!okVec(x) || !okVec(y) || x.length !== y.length) return null;
  return x.map((v, i) => v - y[i] + 0);
}

function scale(k, x) {
  if (!Number.isSafeInteger(k) || Math.abs(k) > LIM || !okVec(x)) return null;
  return x.map((v) => v * k + 0);
}

// squared Euclidean norm (integer, exact). null on bad input.
function norm2(x) {
  if (!okVec(x)) return null;
  return x.reduce((s, v) => s + v * v, 0);
}

function isZero(x) { return okVec(x) && x.every((v) => v === 0); }

function zero(n) { return Number.isInteger(n) && n >= 1 && n <= 32 && (n & (n - 1)) === 0 ? new Array(n).fill(0) : null; }

function unit(n, i) {
  if (!Number.isInteger(i) || i < 0 || i >= n || zero(n) === null) return null;
  const v = zero(n);
  v[i] = 1;
  return v;
}

// A vector from sparse terms [[index, coefficient], ...].
function sparse(n, terms) {
  const v = zero(n);
  if (v === null || !Array.isArray(terms)) return null;
  for (const t of terms) {
    if (!Array.isArray(t) || !Number.isInteger(t[0]) || t[0] < 0 || typeof t[1] !== 'number') return null;   // an index past the end makes NaN; okVec rejects it
    v[t[0]] += t[1];
  }
  return okVec(v) ? v : null;
}

const TOWER = [
  { name: 'R', dim: 1 }, { name: 'C', dim: 2 }, { name: 'H', dim: 4 }, { name: 'O', dim: 8 }, { name: 'S', dim: 16 },
];
return { LIM, STANDARD, mul, conj, add, sub, scale, norm2, isZero, zero, unit, sparse, TOWER };
})();

// coordinator/vendor/privilege/vendor/fifth-number/src/rng.mjs
const M18_rng = (() => {
// Deterministic PRNG (mulberry32). No clock, no Math.random: same seed => same stream, every run.
function rng(seed) {
  let a = Number.isFinite(seed) ? seed >>> 0 : 0;
  return function next() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
return { rng };
})();

// coordinator/vendor/privilege/vendor/fifth-number/src/rat.mjs
const M19_rat = (() => {
// Exact integer linear algebra (BigInt, no floats): rank and nullspace of an integer matrix by
// fraction-free Gauss-Jordan. Used to count the dimension of a zero-divisor's annihilator EXACTLY.

const abs = (a) => (a < 0n ? -a : a);
const gcd = (a, b) => { a = abs(a); b = abs(b); while (b !== 0n) { [a, b] = [b, a % b]; } return a; };

function okMatrix(M) {
  return Array.isArray(M) && M.length >= 1 && M.length <= 64 && Array.isArray(M[0]) && M[0].length >= 1 && M[0].length <= 64
    && M.every((r) => Array.isArray(r) && r.length === M[0].length && r.every((v) => Number.isSafeInteger(v)));
}

function reduce(M) {
  const A = M.map((r) => r.map((v) => BigInt(v)));
  const rows = A.length, cols = A[0].length;
  const pivots = [];
  let r = 0;
  for (let c = 0; c < cols && r < rows; c++) {
    let p = r;
    while (p < rows && A[p][c] === 0n) p++;
    if (p === rows) continue;
    [A[r], A[p]] = [A[p], A[r]];
    for (let i = 0; i < rows; i++) {
      if (i === r || A[i][c] === 0n) continue;
      const f = A[i][c], g = A[r][c];
      A[i] = A[i].map((v, j) => v * g - A[r][j] * f);
      const d = A[i].reduce((m, v) => gcd(m, v), 0n);
      if (d > 0n) A[i] = A[i].map((v) => v / d);
    }
    pivots.push(c);
    r++;
  }
  return { A, pivots, cols };
}

function rank(M) {
  if (!okMatrix(M)) return null;
  return reduce(M).pivots.length;
}

// Integer basis of { x : M x = 0 }.
function nullspace(M) {
  if (!okMatrix(M)) return null;
  const { A, pivots, cols } = reduce(M);
  const free = [];
  for (let c = 0; c < cols; c++) if (!pivots.includes(c)) free.push(c);
  return free.map((f) => {
    const x = new Array(cols).fill(0n);
    let L = 1n;
    pivots.forEach((c, r) => { const p = abs(A[r][c]); L = L * p / gcd(L, p); });
    x[f] = L;
    pivots.forEach((c, r) => { x[c] = -A[r][f] * L / A[r][c]; });
    const d = x.reduce((m, v) => gcd(m, v), 0n);
    return x.map((v) => Number(v / (d === 0n ? 1n : d)));
  });
}

// ── exact projectors ─────────────────────────────────────────────────────────────────────────────────
// determinant and adjugate of a small BigInt matrix by Laplace expansion (k <= 6)
function detB(A) {
  const n = A.length;
  if (n === 1) return A[0][0];
  let s = 0n;
  for (let j = 0; j < n; j++) s += (j % 2 === 0 ? 1n : -1n) * A[0][j] * detB(A.slice(1).map((r) => r.filter((_, c) => c !== j)));
  return s;
}

function adjB(A) {
  const n = A.length;
  if (n === 1) return [[1n]];
  const cof = (i, j) => (((i + j) % 2 === 0) ? 1n : -1n) * detB(A.filter((_, r) => r !== i).map((r) => r.filter((_, c) => c !== j)));
  return A.map((_, i) => A.map((__, j) => cof(j, i)));
}

// The ORTHOGONAL projector onto span(basis) in R^n, exactly:  P = K (K^T K)^-1 K^T = K adj(G) K^T / det(G).
// Returned as { num: integer n x n matrix, den: positive integer } with P = num / den, in lowest terms.
// null for malformed input, dependent vectors, or entries that would not stay exact in a double.
function projectorOnto(basis, n) {
  if (!Number.isInteger(n) || n < 1 || n > 64 || !Array.isArray(basis) || basis.length > 6) return null;
  if (!basis.every((v) => Array.isArray(v) && v.length === n && v.every((c) => Number.isSafeInteger(c)))) return null;
  if (basis.length === 0) return { num: Array.from({ length: n }, () => new Array(n).fill(0)), den: 1 };
  const B = basis.map((v) => v.map((c) => BigInt(c)));
  const G = B.map((u) => B.map((v) => u.reduce((s, c, i) => s + c * v[i], 0n)));
  const d = detB(G);
  if (d === 0n) return null;
  const adj = adjB(G);
  const raw = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (__, j) => {
    let s = 0n;
    for (let a = 0; a < B.length; a++) for (let b = 0; b < B.length; b++) s += B[a][i] * adj[a][b] * B[b][j];
    return s;
  }));
  // d = det of a Gram matrix of independent vectors: strictly positive, so no sign to normalise
  const g = raw.reduce((m, r) => r.reduce((mm, v) => gcd(mm, v), m), d);
  const num = raw.map((r) => r.map((v) => v / g));
  const den = d / g;
  // an orthogonal projector has |P_ij| <= 1, so every |num_ij| <= den: if den is exact in a double, so is everything
  return den <= 9007199254740991n ? { num: num.map((r) => r.map(Number)), den: Number(den) } : null;
}
return { rank, nullspace, projectorOnto };
})();

// coordinator/vendor/privilege/vendor/fifth-number/src/zerodiv.mjs
const M17_zerodiv = (() => {
// WHAT EACH RUNG LOSES — property taxes of the tower, exhibited by computation (never asserted):
//   C loses order · H loses commutativity · O loses associativity · S loses division (zero-divisors),
// and norm-multiplicativity |ab|^2 = |a|^2|b|^2 (a composition algebra) holds through O and BREAKS at S.
const cd = M15_cd;
const { rng } = M18_rng;
const { nullspace } = M19_rat;

const okDim = (n) => cd.zero(n) !== null;

// Basis product table: e_i e_j = sign * e_k. Built FROM cd.mul, so the table cannot drift from the kernel.
function basisTable(n, g) {
  if (!okDim(n)) return null;
  const k = [], s = [];
  for (let i = 0; i < n; i++) {
    k.push([]); s.push([]);
    for (let j = 0; j < n; j++) {
      const p = cd.mul(cd.unit(n, i), cd.unit(n, j), g);
      if (p === null) return null;
      const at = p.findIndex((v) => v !== 0);
      k[i].push(at); s[i].push(p[at]);
    }
  }
  return { n, k, s };
}

// product of two sparse term lists [[index, coeff], ...] -> dense vector
function mulTerms(T, a, b) {
  const out = new Array(T.n).fill(0);
  for (const [i, x] of a) for (const [j, y] of b) out[T.k[i][j]] += T.s[i][j] * x * y;
  return out.map((v) => v + 0);
}

// every two-term vector e_i + s e_j  (i<j, s = +-1; overall sign is immaterial)
function twoTerm(n) {
  if (!okDim(n) || n < 2) return [];
  const out = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (const s of [1, -1]) out.push([[i, 1], [j, s]]);
  return out;
}

// ENUMERATE the zero-divisor family: all ordered pairs of non-zero two-term vectors with a*b = 0.
function zeroProducts(n, g) {
  const T = basisTable(n, g);
  if (T === null) return null;
  const V = twoTerm(n), found = [];
  for (const a of V) for (const b of V) if (mulTerms(T, a, b).every((v) => v === 0)) found.push({ a, b });
  return found;
}

function familyStats(n, g) {
  const z = zeroProducts(n, g);
  if (z === null) return null;
  const key = (t) => t.map((x) => x.join(':')).join('|');
  const A = new Set(z.map((p) => key(p.a))), B = new Set(z.map((p) => key(p.b)));
  const units = new Set();
  z.forEach((p) => { p.a.forEach((t) => units.add(t[0])); p.b.forEach((t) => units.add(t[0])); });
  return { dim: n, vectors: twoTerm(n).length, orderedPairs: z.length, distinctLeft: A.size, distinctRight: B.size, unitsUsed: units.size, firstPair: z.length > 0 ? z[0] : null };
}

const units = (n) => (okDim(n) ? Array.from({ length: n }, (_, i) => cd.unit(n, i)) : []);

// first pair of basis units with a*b != b*a, or null
function noncommutative(n, g) {
  const U = units(n);
  if (U.length === 0) return null;
  for (const a of U) for (const b of U) {
    const ab = cd.mul(a, b, g), ba = cd.mul(b, a, g);
    if (ab.some((v, i) => v !== ba[i])) return { a, b, ab, ba };
  }
  return null;
}

// first triple of basis units with (ab)c != a(bc), or null
function nonassociative(n, g) {
  const U = units(n);
  if (U.length === 0) return null;
  for (const a of U) for (const b of U) for (const c of U) {
    const l = cd.mul(cd.mul(a, b, g), c, g), r = cd.mul(a, cd.mul(b, c, g), g);
    if (l.some((v, i) => v !== r[i])) return { a, b, c, l, r };
  }
  return null;
}

// norm multiplicativity on N deterministic random integer pairs: returns {tested, failures, firstFailure}
function normTest(n, samples, seed, g) {
  if (!okDim(n) || !Number.isInteger(samples) || samples < 1 || samples > 100000) return null;
  const R = rng(seed), draw = () => Array.from({ length: n }, () => Math.floor(R() * 11) - 5);
  let failures = 0, firstFailure = null;
  for (let t = 0; t < samples; t++) {
    const a = draw(), b = draw();
    const lhs = cd.norm2(cd.mul(a, b, g)), rhs = cd.norm2(a) * cd.norm2(b);
    if (lhs !== rhs) { failures++; if (firstFailure === null) firstFailure = { a, b, lhs, rhs }; }
  }
  return { dim: n, tested: samples, failures, firstFailure };
}

// the norm break AT the seam: a zero-divisor pair has |a|^2 |b|^2 > 0 = |ab|^2
function seamNormBreak(n, g) {
  const z = zeroProducts(n, g);
  if (z === null || z.length === 0) return null;
  const { a, b } = z[0];
  const A = cd.sparse(n, a), B = cd.sparse(n, b);
  return { a: A, b: B, product: cd.mul(A, B, g), normA2: cd.norm2(A), normB2: cd.norm2(B), normProduct2: cd.norm2(cd.mul(A, B, g)) };
}

// dimension of the left annihilator { x : a x = 0 } of a, EXACT (integer nullspace of left-multiplication L_a)
function annihilator(a, g) {
  if (!Array.isArray(a) || cd.norm2(a) === null) return null;
  const n = a.length, cols = [];
  for (let j = 0; j < n; j++) cols.push(cd.mul(a, cd.unit(n, j), g));
  const M = Array.from({ length: n }, (_, r) => cols.map((c) => c[r]));
  const basis = nullspace(M);
  if (basis === null) return null;
  const verified = basis.every((x) => cd.isZero(cd.mul(a, x, g)));
  return { dim: basis.length, basis, verified };
}
return { basisTable, mulTerms, twoTerm, zeroProducts, familyStats, noncommutative, nonassociative, normTest, seamNormBreak, annihilator };
})();

// coordinator/vendor/privilege/vendor/fifth-number/src/value.mjs
const M20_value = (() => {
// THE DECIDABLE VALUE — the 5th number as an estate datatype.
//
// A value is two independent channels, LIT and SHADOW, carried by two idempotents of the split algebra:
//     e1 = (1+j)/2   e2 = (1-j)/2   with  j*j = +1:   e1*e1=e1  e2*e2=e2  e1*e2=0  e1+e2=1
// so  x = l*e1 + s*e2  and  x*y = (l l')e1 + (s s')e2 : the channels never mix.
// A channel is a finite number or NULL; NULL propagates (null op anything = null).
// A value ANSWERS only where it is a unit: both channels supported (non-zero, non-null) <=> l*s != 0, the norm
// of the split algebra. Everything else is the SEAM — zero-divisors and null — and the seam is the ABSTAIN.
// No threshold: predict-or-abstain is "is x invertible?".
//
// Bridge to the tower (core 1): (p + q j) <-> (l, s) = (p+q, p-q) is the same product as cd.mul with g = +1 on
// [p,q]. The 16-D lift splits the sedenion tower at its top rung (gs = [+1,-1,-1,-1]) so e1,e2 are real
// operators on all of S.  Estate targets: konomi-slm's ABSTAIN verdict and the Muzzle's home/husk projectors.
const cd = M15_cd;

const SPLIT_TOP = [1, -1, -1, -1];

const live = (v) => typeof v === 'number' && Number.isFinite(v);
const chan = (v) => (live(v) ? v + 0 : null);

function dv(l, s) { return Object.freeze({ l: chan(l), s: chan(s) }); }
function isDv(x) {
  return x !== null && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).length === 2
    && Object.getOwnPropertyDescriptor(x, 'l') !== undefined && Object.getOwnPropertyDescriptor(x, 's') !== undefined
    && (x.l === null || live(x.l)) && (x.s === null || live(x.s));
}

const E1 = dv(1, 0), E2 = dv(0, 1), ONE = dv(1, 1), ZERO = dv(0, 0), NULL = dv(null, null);
// j = e1 - e2 : j*j = 1
const J = dv(1, -1);

const both = (x, y, f) => (isDv(x) && isDv(y)
  ? dv(x.l === null || y.l === null ? null : f(x.l, y.l), x.s === null || y.s === null ? null : f(x.s, y.s))
  : null);

const add = (x, y) => both(x, y, (a, b) => a + b);
const sub = (x, y) => both(x, y, (a, b) => a - b);
const mul = (x, y) => both(x, y, (a, b) => a * b);
function neg(x) { return isDv(x) ? dv(x.l === null ? null : -x.l, x.s === null ? null : -x.s) : null; }

// a channel with no inverse is NULL — the inverse of a zero-divisor answers on one channel and abstains on the other
function inv(x) {
  if (!isDv(x)) return null;
  return dv(1 / x.l, 1 / x.s);                        // 1/0 and 1/null are not finite: dv turns them into NULL
}

function eq(x, y) { return isDv(x) && isDv(y) && x.l === y.l && x.s === y.s; }

// split-algebra coordinates: x = p + q j
function fromSplit(p, q) { return live(p) && live(q) ? dv(p + q, p - q) : null; }
function toSplit(x) { return isDv(x) && x.l !== null && x.s !== null ? { p: (x.l + x.s) / 2, q: (x.l - x.s) / 2 } : null; }

// which channels carry support
function support(x) {
  if (!isDv(x)) return { lit: false, shadow: false };
  return { lit: x.l !== null && x.l !== 0, shadow: x.s !== null && x.s !== 0 };
}

// ANSWER (unit) | LIT | SHADOW (half-answer: one channel speaks) | ABSTAIN (nothing supported)
function verdict(x) {
  const u = support(x);
  if (u.lit && u.shadow) return 'ANSWER';
  if (u.lit) return 'LIT';
  if (u.shadow) return 'SHADOW';
  return 'ABSTAIN';
}

// the seam: not a unit. Exactly the non-invertible values (zero-divisors, zero, null channels).
function isSeam(x) { return isDv(x) && verdict(x) !== 'ANSWER'; }

// the two projections of a value: home (lit) and husk (shadow); home + husk = x
function project(x) { return isDv(x) ? { home: mul(E1, x), husk: mul(E2, x) } : null; }

// independent sources combine by multiplication; the verdict of the product is the algebra's own decision
function combine(list) {
  if (!Array.isArray(list) || list.length === 0 || list.length > 1024 || !list.every(isDv)) return null;
  return list.reduce((acc, v) => mul(acc, v), ONE);
}

// two sources that each have something to say, whose product has nothing: disagreement found with no threshold
function conflict(x, y) {
  const p = mul(x, y);
  return p !== null && verdict(x) !== 'ABSTAIN' && verdict(y) !== 'ABSTAIN' && verdict(p) === 'ABSTAIN';
}

// ── estate mapping ─────────────────────────────────────────────────────────────────────────────
// konomi-slm routes an input to a verified pattern with a membership score and ABSTAINs below ROUTE_MIN (0.35).
// Embedding that evidence is the ONLY place a cut-off lives: score >= min puts the evidence in the LIT channel,
// below it in the SHADOW channel. Everything after the embedding is algebra.
const ROUTE_MIN = 0.35;
function evidence(score, min) {
  const m = live(min) ? min : ROUTE_MIN;
  if (!live(score)) return NULL;
  return score >= m ? dv(score, 0) : dv(0, 1 - score);
}
function slmVerdict(x) {
  const v = verdict(x);
  return v === 'LIT' || v === 'ANSWER' ? 'ANSWER' : 'ABSTAIN';
}

// ── the 16-D lift: e1, e2 as real operators on the split-top sedenions ──────────────────────────
// twice(P_i x) = (1 +- j) x, kept integral. home2 + husk2 = 2x. null on malformed input.
function jTop() { return cd.unit(16, 8); }
function lift(x) {
  const J16 = jTop();
  const jx = cd.mul(J16, x, SPLIT_TOP);
  if (jx === null) return null;
  return { home2: cd.add(x, jx), husk2: cd.sub(x, jx) };
}
return { SPLIT_TOP, dv, isDv, E1, J, add, sub, mul, neg, inv, eq, fromSplit, toSplit, support, verdict, isSeam, project, combine, conflict, ROUTE_MIN, evidence, slmVerdict, jTop, lift };
})();

// coordinator/vendor/privilege/vendor/fifth-number/src/seam.mjs
const M16_seam = (() => {
// THE SEAM AS A PROJECTOR (round 2). The 4-D annihilator of a definite-sedenion zero-divisor a is a real subspace;
// its ORTHOGONAL projector P is exact (rational, BigInt) with P^2 = P and P^T = P. Then
//     shadow(x) = P x          lit(x) = (I - P) x          a * x = a * lit(x)     (the shadow is invisible to a)
// so "a answers on x" is an algebraic fact about x's components, not a score: x ABSTAINS iff lit(x) = 0 iff a*x = 0.
const cd = M15_cd;
const { annihilator } = M17_zerodiv;
const { projectorOnto } = M19_rat;
const { dv } = M20_value;

// the exact projector onto Ann(a) in R^n: { num, den, rank } or null
function shadowProjector(a, g) {
  const A = annihilator(a, g);
  if (A === null || !A.verified) return null;
  const P = projectorOnto(A.basis, a.length);
  return P === null ? null : { num: P.num, den: P.den, rank: A.dim };
}

const okX = (P, x) => P !== null && typeof P === 'object' && Array.isArray(P.num) && Array.isArray(x) && x.length === P.num.length && x.every((v) => Number.isSafeInteger(v));

// shadow and lit components of an integer vector, scaled by den so they stay integral:  den*P x  and  den*(I-P) x
function split(P, x) {
  if (!okX(P, x)) return null;
  const shadow = P.num.map((row) => row.reduce((s, c, k) => s + c * x[k], 0) + 0);
  const lit = x.map((v, i) => P.den * v - shadow[i] + 0);
  return { den: P.den, shadow, lit };
}

const zero = (v) => v.every((c) => c === 0);

// ABSTAIN: nothing outside the shadow (a*x = 0) · ANSWER: nothing in the shadow · PARTIAL: both live
function gateVerdict(P, x) {
  const s = split(P, x);
  if (s === null) return 'ABSTAIN';
  if (zero(s.lit)) return 'ABSTAIN';
  return zero(s.shadow) ? 'ANSWER' : 'PARTIAL';
}

// the left-multiplication matrix of a (columns a*e_j), integer, for tests and for the symmetric-operator check
function leftMatrix(a, g) {
  if (!Array.isArray(a) || cd.norm2(a) === null) return null;
  const n = a.length, cols = [];
  for (let j = 0; j < n; j++) cols.push(cd.mul(a, cd.unit(n, j), g));
  return Array.from({ length: n }, (_, r) => cols.map((c) => c[r]));
}

function isSymmetric(M) {
  return Array.isArray(M) && M.every((r, i) => Array.isArray(r) && r.length === M.length && r.every((v, j) => M[j] !== undefined && M[j][i] === v));
}

// the 16-D split-top operators 2*e1 = 1 + L_j and 2*e2 = 1 - L_j as integer matrices (round 1's lift)
function splitOperators(gs) {
  const n = 16, J = cd.unit(n, 8), cols = [];
  for (let c = 0; c < n; c++) {
    const col = cd.mul(J, cd.unit(n, c), gs);
    if (col === null) return null;
    cols.push(col);
  }
  const Lj = Array.from({ length: n }, (_, r) => cols.map((col) => col[r]));
  const I = (r, c) => (r === c ? 1 : 0);
  return { home2: Lj.map((row, r) => row.map((v, c) => I(r, c) + v)), husk2: Lj.map((row, r) => row.map((v, c) => I(r, c) - v)) };
}

// ── the seam as the Value's channel source (round 3) ──────────────────────────────────────────────────
// A gate (a, P) turns a vector into a two-channel Value: lit = |lit(x)|^2, shadow = |shadow(x)|^2 (both over den^2, exact for
// integer input). Then the Value's own algebra decides: slmVerdict(toValue) is ANSWER exactly when a*x != 0, and independent
// gates combine by the Value product: two gates answer together iff BOTH a*x != 0 and b*x != 0.
function toValue(P, x) {
  const s = split(P, x);
  if (s === null) return null;
  const sq = (v) => v.reduce((t, c) => t + c * c, 0) / (s.den * s.den);
  return dv(sq(s.lit), sq(s.shadow));
}
return { shadowProjector, split, gateVerdict, leftMatrix, isSymmetric, splitOperators, toValue };
})();

// coordinator/vendor/privilege/src/verify.mjs
const M14_verify = (() => {
// verify.mjs — the reader that decides whether a clause answers a question. Likeness cannot decide it: a clause about paying the deposit looks like a question about getting it back, and does not answer it.
// So a small model trained for this one judgement reads the question and the clause TOGETHER, and hands back 16 numbers for the pair and, for every piece of the clause, how likely an answer starts or ends
// there. This file is what goes into that model and what its numbers mean. There are three verdicts, and no fourth:
//   ANSWER    the clause answers the question, and these are the sentences that hold the answer
//   REFUSE    it does not
//   ABSTAIN   the reader cannot tell, and says so. This is not a score below a mark. The 16 numbers are rounded to whole numbers and taken as one 16-part number X, in a number system where two numbers that
//             are not nothing can multiply to nothing. The reader is read by one fixed multiplication, A·X. When A·X is exactly nothing there is nothing to read, whatever X holds, and that is the abstain:
//             whole-number arithmetic (vendor/fifth-number), no tolerance, no cut-off. What X still holds then is doubt, and the doubt is shown to the lawyer.
// It may refuse and it may never write: it admits or turns away sentences the files already hold.
//   place(item)                    where a clause sits, as the reader is told it: "Tenancy Agreement, clause 2.1 (Deposit)"
//   pairInputs(tok, q, item)       the question and the clause as the model's input (more than one when a clause is longer than the model can hold)
//   judge(state, pin)              the 16 numbers → { verdict, score, doubt, x, y }
//   spanOf(start, end, sentences)  which sentences hold the likeliest answer
//   readClause({ ... })            one question put to one clause → { id, verdict, score, doubt, x, y, from, to }
//   readAll({ ... })               one question put to several clauses → Map id → reading
// Pure and total: hostile input never throws; a reading that is not 16 numbers is an abstain.
const { mul, sparse } = M15_cd;
const { shadowProjector, toValue } = M16_seam;
const { slmVerdict } = M20_value;
const { docsOf } = M6_meaning;

const CLS = 101, SEP = 102, Q_MAX = 64, P_MAX = 384, HEAD_MAX = 96, SPAN_MAX = 40, CAP = 100000;
const str = (x) => { try { return typeof x === 'string' ? x : x == null ? '' : String(x); } catch { return ''; } };
const arr = (x) => (Array.isArray(x) ? x : []);
const prop = (o, k) => { try { return o == null ? undefined : o[k]; } catch { return undefined; } };

// the fixed number the reader is read by, the 4 directions it sends to nothing (doubt) and the 12 it does not (what an answer can be read from)
const A = sparse(16, [[1, 1], [10, 1]]);
const SHADOW = [[[7, 1], [12, 1]], [[13, 1], [6, -1]], [[5, 1], [14, 1]], [[15, 1], [4, -1]]].map((t) => sparse(16, t));
const LIT = [[[0, 1]], [[1, 1]], [[2, 1]], [[3, 1]], [[8, 1]], [[9, 1]], [[10, 1]], [[11, 1]], [[7, 1], [12, -1]], [[13, 1], [6, 1]], [[5, 1], [14, -1]], [[15, 1], [4, 1]]].map((t) => sparse(16, t));
const BASIS = [...LIT, ...SHADOW], P = shadowProjector(A);

/** numberOf(state) → the 16 numbers as one whole-number X: each rounded, the first 12 along the directions an answer is read from, the last 4 along the ones that vanish; null when they are not 16 numbers */
function numberOf(state) {
  const c = Array.from({ length: 16 }, (_, i) => Math.round(Number(prop(state, i))));
  if (!c.every((v) => Math.abs(v) <= CAP)) return null;
  return Array.from({ length: 16 }, (_, r) => BASIS.reduce((s, b, i) => s + c[i] * b[r], 0) + 0);
}

/** judge(state, pin) → { verdict, score, doubt, x, y }: y = A·x; ABSTAIN when y is nothing; else ANSWER when the readout of y is over the line, else REFUSE. doubt is the share of x that A cannot see */
function judge(state, pin) {
  const x = numberOf(state), readout = arr(prop(pin, 'readout')), line = Number(prop(pin, 'line')) || 0;
  if (!x) return { verdict: 'ABSTAIN', score: 0, doubt: 1, x: null, y: null };
  const y = mul(A, x), v = toValue(P, x), score = y.reduce((s, c, i) => s + c * (Number(readout[i]) || 0), 0);
  return { verdict: slmVerdict(v) === 'ABSTAIN' ? 'ABSTAIN' : score > line ? 'ANSWER' : 'REFUSE', score, doubt: v.l + v.s === 0 ? 1 : v.s / (v.l + v.s), x, y };
}

/** place(item) → where the clause sits: its file's name (without the number in front and the ending), its label, its heading */
function place(item) {
  const file = str(prop(item, 'file')).replace(/\.[a-z0-9]+$/i, '').replace(/^\d+\s*[-.]?\s*/, ''), heading = str(prop(item, 'heading'));
  return `${file}, ${str(prop(item, 'label'))}${heading ? ` (${heading})` : ''}`;
}

/** pairInputs(tok, question, item) → [{ ids, types, sentences: [{ k, from, to }] }]: [CLS] the question [SEP] where the clause sits: its sentences [SEP], types 1 on the clause's side; a clause too long for one
 *  input is read in several, each a run of whole sentences (a sentence too long on its own is cut) */
function pairInputs(tok, question, item) {
  const q = tok.encode(str(question), Q_MAX), head = tok.encode(`${place(item)}:`, HEAD_MAX), base = q.length + 2 + head.length, room = P_MAX - base - 1, wins = [];
  for (const { k, sentence } of docsOf([item])) {
    const ids = tok.encode(sentence, room), last = wins[wins.length - 1], w = last && last.n + ids.length <= room ? last : wins[wins.push({ n: 0, parts: [] }) - 1];
    w.parts.push({ k, ids, at: w.n }); w.n += ids.length;
  }
  return wins.map((w) => {
    const body = w.parts.flatMap((p) => p.ids), ids = [CLS, ...q, SEP, ...head, ...body, SEP];
    return { ids, types: ids.map((_, i) => (i >= q.length + 2 && i < ids.length - 1 ? 1 : 0)), sentences: w.parts.map((p) => ({ k: p.k, from: base + p.at, to: base + p.at + p.ids.length })) };
  });
}

/** spanOf(start, end, sentences) → { from, to, a, b }: the likeliest answer, no longer than SPAN_MAX pieces and inside the clause's sentences: the first and last sentence it touches, and its pieces */
function spanOf(start, end, sentences) {
  const S = arr(sentences).filter((s) => s.to > s.from), at = (i) => S.find((s) => i < s.to), v = (row, i) => Number(prop(row, i));
  if (!S.length) return null;
  const lo = S[0].from, hi = S[S.length - 1].to;
  let best = null;
  for (let b = lo; b < hi; b++) for (let a = Math.max(lo, b - SPAN_MAX + 1); a <= b; a++) { const t = v(start, a) + v(end, b); if (best === null || t > best.t) best = { t, a, b }; }
  return { from: at(best.a).k, to: at(best.b).k, a: best.a, b: best.b };
}

const RANK = { ANSWER: 2, ABSTAIN: 1, REFUSE: 0 };
/** readClause({ tok, run, pin, question, item }) → { id, verdict, score, doubt, x, y, from, to }: the clause's best reading, or null when it holds no text. run(ids, types) is the model: → { state, start, end } */
async function readClause({ tok, run, pin, question, item }) {
  let best = null;
  for (const w of pairInputs(tok, question, item)) {
    const o = await run(w.ids, w.types), sp = spanOf(prop(o, 'start'), prop(o, 'end'), w.sentences), r = { id: prop(item, 'id'), ...judge(prop(o, 'state'), pin), from: sp ? sp.from : 0, to: sp ? sp.to : 0 };
    if (!best || RANK[r.verdict] > RANK[best.verdict] || (r.verdict === best.verdict && r.score > best.score)) best = r;
  }
  return best;
}

/** readAll({ tok, run, pin, question, items, onRead }) → Map id → reading: the question put to each clause in turn */
async function readAll({ tok, run, pin, question, items, onRead }) {
  const out = new Map();
  for (const item of arr(items)) { const r = await readClause({ tok, run, pin, question, item }); if (r) { out.set(r.id, r); if (onRead) onRead(r); } }
  return out;
}

const _default = { A, LIT, SHADOW, CLS, SEP, Q_MAX, P_MAX, HEAD_MAX, SPAN_MAX, CAP, numberOf, judge, place, pairInputs, spanOf, readClause, readAll };
return { CLS, A, SHADOW, LIT, numberOf, judge, place, pairInputs, spanOf, readClause, readAll, default: _default };
})();

// coordinator/worker.mjs
const MODELS = {"v":"coordinator-models/1","cache":"privilege-models-r4","vocab":{"url":"colbert/vocab.txt","bytes":231508,"sha256":"07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3"},"runtime":[{"url":"colbert/ort/ort.wasm.min.mjs","bytes":48259,"sha256":"6ef726f355b791129f7ddf3f62e7877a16b9b777abe87004b8ab306e6b9cf265"},{"url":"colbert/ort/ort-wasm-simd-threaded.mjs","bytes":20856,"sha256":"30dd851d9c00622940500f71ddd2ff8820c5cb65270816080175b958705385a8"},{"url":"colbert/ort/ort-wasm-simd-threaded.wasm","bytes":11210254,"sha256":"71aef04959c5c1b6de461b6538e2058e306610034a85aad2742d0c7fd4533fe4"}],"finder":{"url":"colbert/model_int8.onnx","bytes":33948650,"sha256":"de45baeaa7a48cda647fcf71582e2a0920dca303654034570aa6144d84526283"},"reader":{"url":"reader-2/reader_int8.onnx","bytes":142141125,"sha256":"c22f049b1452f484b0662f579a114401821b042dfa635162df7176c711fad465","parts":[{"url":"reader-2/reader_int8.1.bin","bytes":38095749,"sha256":"2b48532639d654b4a79b1a9bc98a13b4f71512bf3a7ecdc028f50e6d5203cc6f"},{"url":"reader-2/reader_int8.2.bin","bytes":37245982,"sha256":"2530e21e5ba1cbb15adefa9ce856a96aa1cb72660c3a399fa1328ac147c4b0d7"},{"url":"reader-2/reader_int8.3.bin","bytes":30858470,"sha256":"20df6e8d9288d5e9c310b39deaa7f8eb29103ed0e964cba7c0d2605f31405d8e"}],"pin":{"readout":[-10000,1260,-6260,9190,1170,9620,-3700,2880,-3210,-1110,5430,2040,-2880,-3700,-9620,1170],"line":470000}}};
// worker.mjs — the two readers at work, in a worker of their own. tools/build-readers.mjs puts it into one file (readers.js) with the kernels it stands on, and a product starts that file.
// It holds the pages it was last given, cut into lines. It fetches nothing until it is told to open the readers; then it takes their files from one address, checks the SHA-256 of every one against the list it was
// built with (models.json), and keeps them in this browser. It tells the page of every request before it makes it ({ request }), so a page that counts its calls can count these. The pages and the questions come in by message and lines go back by message: they are never in an address or in the body of a request.
//   files { pages }          → { lines }                            the pages to read, until others are given
//   open { base }            → { open, cores }                     the readers, from base (an address on this site); progress { got, of } on the way
//   look { question }        → the small reader's look (reading.mjs), with open: whether its model took part; progress { read, of } while it reads the pages for the first time
//   read { question, id }    → { verdict, score, line }            the deeper reader on one line
const { openFiles, nearestByWords, look, pointAt } = M1_reading;
const { docsOf, encodeDocs, encodeQuery } = M6_meaning;
const { readClause } = M14_verify;
const { makeTokenizer } = M7_wordpiece;

// models: /*MODELS*/ — the list is put in by the build
const ALL = 800;        // up to this many sentences every one is read by the small reader; over it, those of the lines nearest by words
const NEAREST = 40;     // how many lines that is
const post = (m) => self.postMessage(m), hex = (b) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
const digest = async (b) => hex(await self.crypto.subtle.digest('SHA-256', b));
let F = null, ort = null, tok = null, pieces = null, finder = null, reader = null, base = '', helpers = [];
const known = new Map();       // a sentence is put through the model once, whichever file it is in

const store = async () => { try { return await caches.open(MODELS.cache); } catch { return null; } };
async function bytesOf(resp, onPart) {
  const rd = resp.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onPart(got); }
  const all = new Uint8Array(got); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
  return all;
}
// one file, from this browser or from the address: its SHA-256 must be the one on the list. A kept copy that does not match is fetched again and replaced
async function file(m, onPart) {
  const url = base + m.url, c = await store();
  for (const kept of [true, false]) {
    if (!kept) post({ request: url });
    const r = kept ? c && await c.match(url) : await fetch(url);
    if (!r) continue;
    if (!r.ok) throw new Error(`the readers are not at this address (${r.status})`);
    const b = await bytesOf(r, onPart);
    if (await digest(b) === m.sha256) { if (!kept && c) { try { await c.put(url, new Response(b)); } catch { /* no room to keep it: it works all the same */ } } return b; }
  }
  throw new Error('the readers at this address are not the ones this tool was tested with');
}
const opened = async (b) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
const size = (m) => (m.parts || [m]).reduce((t, p) => t + p.bytes, 0);
async function whole(m, onPart) {
  if (!m.parts) return file(m, onPart);
  const all = new Uint8Array(m.bytes); let at = 0, came = 0;
  for (const p of m.parts) { const b = await opened(await file(p, (got) => onPart(came + got))); came += p.bytes; if (at + b.length <= all.length) all.set(b, at); at += b.length; }
  if (at !== all.length || await digest(all) !== m.sha256) throw new Error('the deeper reader did not arrive whole');
  return all;
}

const run = async (session, ids, types) => { const t = (a) => new ort.Tensor('int64', BigInt64Array.from(a, (v) => BigInt(v)), [1, ids.length]); return session.run({ input_ids: t(ids), attention_mask: t(ids.map(() => 1)), token_type_ids: t(types) }); };
const find = async (ids) => { const o = await run(finder, ids, ids.map(() => 0)); return o[finder.outputNames[0]].data; };
const judge = async (ids, types) => { const o = await run(reader, ids, types); return { state: Array.from(o.state.data), start: o.start.data, end: o.end.data }; };

async function begin({ both }, onPart = () => {}) {
  const list = [MODELS.vocab, ...MODELS.runtime, MODELS.finder, ...(both ? [MODELS.reader] : [])], of = list.reduce((t, m) => t + size(m), 0); let before = 0;
  const take = async (m) => { const b = await whole(m, (got) => onPart(before + got, of)); before += size(m); return b; }, held = (b, type) => URL.createObjectURL(new Blob([b], { type }));
  pieces = new TextDecoder().decode(await take(MODELS.vocab)).split('\n').map((s) => s.replace(/\r$/, '')); if (pieces[pieces.length - 1] === '') pieces.pop();
  tok = makeTokenizer(pieces);
  const [main, loader, engine] = [await take(MODELS.runtime[0]), await take(MODELS.runtime[1]), await take(MODELS.runtime[2])];
  ort = await import(held(main, 'text/javascript'));
  ort.env.wasm.wasmPaths = { mjs: held(loader, 'text/javascript'), wasm: held(engine, 'application/wasm') };     // it runs from the very bytes that were checked
  ort.env.wasm.numThreads = self.crossOriginIsolated && both ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1;
  const start = async (m) => ort.InferenceSession.create(await take(m), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  finder = await start(MODELS.finder);
  if (both) reader = await start(MODELS.reader);
}

// helpers: the same file again, with the small reader only. Pages are read a sentence at a time, so four readers take a quarter of the time; where the browser starts none, this one does it all
function helper() {
  const w = new Worker(self.location.href, { type: 'module' }), wait = new Map(); let n = 0;
  w.onmessage = (e) => { if (e.data.request) { post(e.data); return; } const p = wait.get(e.data.id); if (!p || e.data.progress) return; wait.delete(e.data.id); if (e.data.ok) p.y(e.data.result); else p.n(new Error(e.data.error)); };
  w.onerror = () => { for (const p of wait.values()) p.n(new Error('a helper stopped')); wait.clear(); };
  return { ask: (cmd, args) => new Promise((y, no) => { wait.set(++n, { y, n: no }); w.postMessage({ id: n, cmd, args }); }), end: () => w.terminate() };
}
async function hire() {
  const cores = navigator.hardwareConcurrency || 2, room = (navigator.deviceMemory || 8) >= 8, want = self.crossOriginIsolated || !room ? 0 : Math.max(0, Math.min(3, Math.floor(cores / 2) - 1));
  const made = await Promise.all(Array.from({ length: want }, async () => { let h = null; try { h = helper(); await h.ask('help', { base }); return h; } catch { if (h) h.end(); return null; } }));
  helpers = made.filter(Boolean);
}

async function learn(docs, onRead) {
  const todo = [...new Map(docs.filter((d) => !known.has(d.text)).map((d) => [d.text, d])).values()], of = todo.length; let at = 0, done = 0;
  const mine = { ask: (_, { docs: some }) => encodeDocs(tok, pieces, find, some) };
  await Promise.all([mine, ...helpers].map(async (h) => {
    while (at < todo.length) {
      const some = todo.slice(at, at + 4); at += some.length;
      let out; try { out = await h.ask('embed', { docs: some }); } catch { out = await mine.ask('embed', { docs: some }); }
      out.forEach((d) => known.set(d.text, d.vecs)); done += some.length; onRead(done, of);
    }
  }));
}

const handlers = {
  async files({ pages }) { F = openFiles(pages); F.docs = docsOf(F.units); return { lines: F.units.length }; },
  async open({ base: at }, tell) { if (!reader) { base = at; await begin({ both: true }, (got, of) => tell({ got, of })); await hire(); } return { open: true, cores: ort.env.wasm.numThreads + helpers.length }; },
  async help({ base: at }) { base = at; await begin({ both: false }); return true; },
  async embed({ docs }) { return encodeDocs(tok, pieces, find, docs); },
  async look({ question }, tell) {
    if (!reader) return { ...look(F, question), open: false };
    const near = F.docs.length > ALL ? new Set(nearestByWords(F, question, NEAREST)) : null, docs = near ? F.docs.filter((d) => near.has(d.id)) : F.docs, meaning = new Map();
    await learn(docs, (read, of) => tell({ read, of }));
    for (const d of docs) { if (!meaning.has(d.id)) meaning.set(d.id, new Map()); meaning.get(d.id).set(d.k, known.get(d.text)); }
    return { ...look(F, question, { q: await encodeQuery(tok, pieces, find, question), meaning }), open: true };
  },
  async read({ question, id }) {
    const r = await readClause({ tok, run: judge, pin: MODELS.reader.pin, question, item: F.units[id] });
    return r ? { verdict: r.verdict, score: r.score, line: pointAt(F, id, r, question) } : { verdict: 'REFUSE', score: 0, line: null };
  },
};
let busy = null;     // a failure deep in the runtime that nobody catches is reported as this one's, so the page is never left waiting
self.addEventListener('unhandledrejection', (e) => { if (busy !== null) post({ id: busy, ok: false, error: String((e.reason && e.reason.message) || e.reason) }); });
self.onmessage = async (e) => {
  const { id, cmd, args } = e.data; busy = id;
  try { post({ id, ok: true, result: await handlers[cmd](args || {}, (progress) => post({ id, progress })) }); } catch (err) { post({ id, ok: false, error: String((err && err.message) || err) }); }
};
