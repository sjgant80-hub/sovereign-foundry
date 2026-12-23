// strict.mjs — a stricter reading laid over the engine's, before anything is sealed. The engine quotes a line that holds one of
// an obligation's words unless it is negated in the four words before it. A supplier's line can deny, only ask, or merely
// head a section in other ways, and none of that is evidence: it goes to a person, with the line shown.
//   isNegation(word, V)                              → the engine reads this word as a negation
//   doubtOf(text, issue, matcher, V)                 → '' | 'denied' | 'asked' | 'heading'
//   underDenial(doc, cite, V)                        → the line is listed under a heading that denies ("We cannot provide:")
//   strictFindings(findings, brief, { V, R }, bundle) → the findings, each doubted line moved out of the basis into doubt, and a
//                                                      later line that does state it quoted where every quoted one was doubted
// The negation words are the engine's own (a word is one when the engine reads it as one) and a few it does not have.
// Pure and total.
const SENTENCE = /(?<=[!?])|(?<=\.)(?!\d)/;
const CLAUSE = /[,;:()|\t]+|\s[\u2013\u2014-]\s|\b(?:but|however|whereas|although|though)\b|\band\b(?=\s+(?:we|it|our|they|the|all|each|every|your|this|these|you|their)\b)/i;
const EXTRA = new Set(['unable', 'lack', 'lacks', 'lacking', 'unavailable', 'decline', 'declines', 'refuse', 'refuses']);
const LINK = new Set('is are was were be been being has have had will would can could may might shall should does do did currently yet still also presently generally normally usually at this time present the a an option edition version mode feature service capability function support hosting installation certificate certification deployment plan offer tool plus'.split(' '));
const AFTER = new Set(['not', 'never', 'cannot', 'cant', 'isnt', 'arent', 'wont', 'unavailable']);
const BARE = /^(no|none|nil|n a|no longer( \w+)?|not( yet| currently| presently)?( available| offered| held| provided| supported| included| applicable| possible)?)$/;
const REQUEST = /^\W*(?:\d+(?:\.\d+)*[.)]?\s*)?(?:please\s+(?:describe|provide|state|list|confirm|explain|detail|outline|set out|give)\b|(?:describe|provide|state|list|confirm|explain|detail|outline|set out|give)\s+(?:your|how|whether|any|every|each|us|details|the|a|an)\b)/i;
const NUMBERING = /^\s*(?:\d+(?:\.\d+)*[.)]?(?=\s)|(?:[a-z]|[ivx]+)[.)]|[-*\u2022\u2023\u25E6])?\s*/i;
const ARTICLE = /^(?:the|a|an|our|your|their)\s+/i;
const ITEM = /^\s*(?:[-*\u2022\u2023\u25E6]|\d+[.)]|\(?[a-z]\))\s+/i;
const EXCLUSION = /\b(?:exclusions?|excluded|excluding|out of scope)\b/i;
export const SKIP = 4;
export const REASON = {
  denied: 'the line names it but denies it, or is listed under a heading that does',
  asked: 'the line only asks for it',
  heading: 'the line is only a heading: nothing is stated',
};

const str = (x) => (typeof x === 'string' ? x : '');
const arr = (x) => (Array.isArray(x) ? x : []);
const probes = new WeakMap();

export function isNegation(word, V) {
  let p = probes.get(V);
  if (!p) { p = { m: V.compile({ matter: 'probe', entities: ['qqzzv'], issues: [{ id: 'x', name: 'x', anchors: ['zzqxv'] }] }), seen: new Map() }; probes.set(V, p); }
  const w = str(word);
  let got = p.seen.get(w);
  if (got === undefined) { got = V.scanPage(p.m, [`${w} zzqxv`]).hits.some((h) => h.neg); p.seen.set(w, got); }
  return got;
}

const wordsOf = (text, V) => V.fold(text).split(' ').filter(Boolean);
const negative = (w, V) => EXTRA.has(w) || isNegation(w, V);
// every place the run of words starts: a list built once, never an index moved by hand, so no planted bug can loop for ever
const positions = (hay, run) => hay.map((_, at) => at).filter((at) => run.every((w, j) => hay[at + j] === w));

// the term at `at` of these words is denied: a negation before it, one just after it, or the next part of the line says no
function denies(words, at, length, next, V) {
  if (words.slice(0, at).some((w) => negative(w, V))) return true;
  const after = words.slice(at + length, at + length + SKIP + 1);
  const end = after.findIndex((w) => !LINK.has(w));
  const linked = end < 0 ? after : after.slice(0, end + 1);
  if (linked.some((w, k) => AFTER.has(w) || (w === 'no' && after[k + 1] === 'longer'))) return true;
  return next !== undefined && BARE.test(next.words.join(' '));
}

export function doubtOf(text, issue, matcher, V) {
  const line = str(text);
  const terms = V.scanPage(matcher, [line]).hits.filter((h) => h.kind === 'anchor' && h.id === issue).map((h) => h.term);
  if (terms.length === 0) return '';
  const runs = [...new Set(terms)].map((t) => wordsOf(t, V).map(V.stem));
  const bare = line.replace(NUMBERING, '');
  const alone = [bare, bare.replace(ARTICLE, '')].map((x) => wordsOf(x, V).map(V.stem));
  if (runs.some((run) => alone.some((a) => a.length === run.length && positions(a, run)[0] === 0))) return 'heading';
  const parts = [];
  for (const sentence of line.split(SENTENCE)) {
    const asks = sentence.includes('?') || REQUEST.test(sentence);
    for (const clause of sentence.split(CLAUSE)) {
      const words = wordsOf(clause, V);
      if (words.length) parts.push({ words, stems: words.map(V.stem), asks });
    }
  }
  let why = '';
  for (const [i, part] of parts.entries()) {
    for (const run of runs) {
      for (const at of positions(part.stems, run)) {
        const found = part.asks ? 'asked' : denies(part.words, at, run.length, parts[i + 1], V) ? 'denied' : '';
        if (found === '') return '';          // one place where it is stated makes the line evidence
        if (why !== 'denied') why = found;
      }
    }
  }
  return why;
}

export function underDenial(doc, cite, V) {
  const lines = arr(arr(doc?.pages).find((p) => p?.n === cite?.page)?.lines).map(str);
  const from = Math.max(0, Number(cite?.from) || 0);
  const above = lines.slice(0, Math.max(0, from - 1)).reverse();
  const head = str(ITEM.test(str(lines[from - 1])) ? above.find((l) => !ITEM.test(l)) : above[0]).trim();
  return head.endsWith(':') && (EXCLUSION.test(head) || wordsOf(head, V).some((w) => negative(w, V)));
}

export function strictFindings(findings, brief, engine, bundle) {
  const { V, R } = engine;
  const matcher = V.compile(brief);
  const docs = new Map(arr(bundle?.docs).map((d) => [d?.id, d]));
  const whyOf = (c, doc) => doubtOf(c?.text, c?.issue, matcher, V) || (doc && underDenial(doc, c, V) ? 'denied' : '');
  return arr(findings).map((f) => {
    const doc = docs.get(f?.doc);
    const keep = [], moved = [];
    for (const c of arr(f?.basis)) {
      const why = c?.rule === 'issue-term' ? whyOf(c, doc) : '';
      if (why) moved.push({ why, c }); else keep.push(c);
    }
    if (moved.length === 0) return f;
    for (const id of new Set(moved.map((x) => x.c.issue))) {
      if (!doc || keep.some((c) => c?.rule === 'issue-term' && c.issue === id)) continue;
      for (const h of V.evidenceOf(matcher, doc).anchor) {
        const text = h.id === id && !h.neg ? R.quoteIn(doc, h.page, h.from, h.to) : null;
        const c = { doc: doc.id, page: h.page, from: h.from, to: h.to, text, rule: 'issue-term', term: h.term, issue: id };
        if (text !== null && !whyOf(c, doc)) { keep.push(c); break; }
      }
    }
    const doubt = Object.entries(REASON).map(([why, reason]) => ({ reason, cites: moved.filter((x) => x.why === why).map((x) => x.c) })).filter((x) => x.cites.length > 0);
    return { ...f, basis: keep, doubt: [...arr(f.doubt), ...doubt] };
  });
}

export default { SKIP, REASON, isNegation, doubtOf, underDenial, strictFindings };
