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
// reads; the top of an email says who wrote and when, and nothing else; and a form with its blanks still to fill in ("[Retention percentage]") says nothing of the deal that was made. Such a line is never read for an
// answer and never stated.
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
function could(question) {
  const asks = asksFor(question), head = ASKS_HEAD.test(tidy(question));
  return (text) => holds(asks, text) && !BLANK.test(text) && (head || !HEAD.test(tidy(text)));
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

const LINE = 600;      // a longer paragraph is cut at a sentence: the deeper reader takes about a second for every 100 of these characters
const FORM = 300;      // a run of fields ("Date: …", "Prepared by: …") is one line up to here
const NEAR = 8;        // how many of the nearest lines the small reader weighs against each other
const SHARP = 40;      // how sharply it weighs them
const REACH = 40;      // how far down the ranking it looks for lines that could be the answer
const BY = Object.freeze({ other: 0.7, chosen: 0.3, unfit: 0.4, echo: 0.1 });     // with no model open: the share other words have in a line's place, what the small reader's own choice adds, and what is left to a line that could not be the answer, or that only says the question again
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
  const units = cut(pages);
  return { units, index: buildIndex(units.map((u) => ({ text: indexText(u) }))), vocab: vocabOf(units), aliases: aliasesOf(factsOf(units)), families: rootsIn(units.map((u) => `${u.heading || ''} ${u.text}`)) };
}

const shares = (hits) => new Map(hits.map((h) => [h.i, h.score / hits[0].score]));     // a line's id is its place in the files
const byWords = ({ units, index }, kept) => shares(search(index, kept.map(stem).join(' '), units.length));
function ranked(files, question, kept, chosen) {
  const { units, families } = files, words = byWords(files, kept), other = shares(inOtherWords(families, ideasOf(question))), fits = could(question), asked = new Set(terms(question).map(rootOf)), echo = (u) => terms(u.text).every((t) => asked.has(rootOf(t)));
  const at = (id) => ((1 - BY.other) * (words.get(id) || 0) + BY.other * (other.get(id) || 0) + (id === chosen ? BY.chosen : 0)) * (fits(units[id].text) ? 1 : BY.unfit) * (echo(units[id]) ? BY.echo : 1);
  return [...new Set([...words.keys(), ...other.keys()])].map((id) => ({ id, at: at(id) })).sort((a, b) => b.at - a.at || a.id - b.id).map((x) => x.id);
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
const M13_cd = (() => {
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
const M16_rng = (() => {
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
const M17_rat = (() => {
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
const M15_zerodiv = (() => {
// WHAT EACH RUNG LOSES — property taxes of the tower, exhibited by computation (never asserted):
//   C loses order · H loses commutativity · O loses associativity · S loses division (zero-divisors),
// and norm-multiplicativity |ab|^2 = |a|^2|b|^2 (a composition algebra) holds through O and BREAKS at S.
const cd = M13_cd;
const { rng } = M16_rng;
const { nullspace } = M17_rat;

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
const M18_value = (() => {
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
const cd = M13_cd;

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
const M14_seam = (() => {
// THE SEAM AS A PROJECTOR (round 2). The 4-D annihilator of a definite-sedenion zero-divisor a is a real subspace;
// its ORTHOGONAL projector P is exact (rational, BigInt) with P^2 = P and P^T = P. Then
//     shadow(x) = P x          lit(x) = (I - P) x          a * x = a * lit(x)     (the shadow is invisible to a)
// so "a answers on x" is an algebraic fact about x's components, not a score: x ABSTAINS iff lit(x) = 0 iff a*x = 0.
const cd = M13_cd;
const { annihilator } = M15_zerodiv;
const { projectorOnto } = M17_rat;
const { dv } = M18_value;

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
const M12_verify = (() => {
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
const { mul, sparse } = M13_cd;
const { shadowProjector, toValue } = M14_seam;
const { slmVerdict } = M18_value;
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
const MODELS = {"v":"coordinator-models/1","cache":"privilege-models-r4","vocab":{"url":"colbert/vocab.txt","bytes":231508,"sha256":"07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3"},"runtime":[{"url":"colbert/ort/ort.wasm.min.mjs","bytes":48259,"sha256":"6ef726f355b791129f7ddf3f62e7877a16b9b777abe87004b8ab306e6b9cf265"},{"url":"colbert/ort/ort-wasm-simd-threaded.mjs","bytes":20856,"sha256":"30dd851d9c00622940500f71ddd2ff8820c5cb65270816080175b958705385a8"},{"url":"colbert/ort/ort-wasm-simd-threaded.wasm","bytes":11210254,"sha256":"71aef04959c5c1b6de461b6538e2058e306610034a85aad2742d0c7fd4533fe4"}],"finder":{"url":"colbert/model_int8.onnx","bytes":33948650,"sha256":"de45baeaa7a48cda647fcf71582e2a0920dca303654034570aa6144d84526283"},"reader":{"url":"reader/reader_int8.onnx","bytes":177881830,"sha256":"e7fd9b5d653cb9edcdd53d5c2fdd5884002340d0d75ac86a94afd6755e834f1c","parts":[{"url":"reader/reader_int8.1.bin","bytes":37920879,"sha256":"c5d05ab81be0ee75d0755c4e085ec51f126d60a5415aa227d8cc8959872dafde"},{"url":"reader/reader_int8.2.bin","bytes":37216872,"sha256":"eba1862dc1d7aa1dde628cbf1acde19eff2e9fc5997e8c754b702891c481a8b1"},{"url":"reader/reader_int8.3.bin","bytes":37171109,"sha256":"4222b46f44c8325c2b09b26769731ce1f6a8fbb175ddd895afc58b14305274ec"},{"url":"reader/reader_int8.4.bin","bytes":19031641,"sha256":"d4c555da611c5715a5516f8c5d9947f62b85de9f782e8ee23217683128cef5a1"}],"pin":{"readout":[-1000,1000,0,0,0,0,0,0,0,0,1000,1000,0,0,0,0],"line":244000}}};
// worker.mjs — the two readers at work, in a worker of their own. tools/build-readers.mjs puts it into one file (readers.js) with the kernels it stands on, and a product starts that file.
// It holds the pages it was last given, cut into lines. It fetches nothing until it is told to open the readers; then it takes their files from one address, checks the SHA-256 of every one against the list it was
// built with (models.json), and keeps them in this browser. It tells the page of every request before it makes it ({ request }), so a page that counts its calls can count these. The pages and the questions come in by message and lines go back by message: they are never in an address or in the body of a request.
//   files { pages }          → { lines }                            the pages to read, until others are given
//   open { base }            → { open, cores }                     the readers, from base (an address on this site); progress { got, of } on the way
//   look { question }        → the small reader's look (reading.mjs), with open: whether its model took part; progress { read, of } while it reads the pages for the first time
//   read { question, id }    → { verdict, score, line }            the deeper reader on one line
const { openFiles, nearestByWords, look, pointAt } = M1_reading;
const { docsOf, encodeDocs, encodeQuery } = M6_meaning;
const { readClause } = M12_verify;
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
