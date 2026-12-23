// spec.mjs — the domain spec: the one thing a person writes. It names a domain's obligations, the primary sources they
// are quoted from, the words that show evidence of each, the planted lines that prove those words work, and sample files
// with the answer each obligation must get on them. The Foundry builds a product only from a spec with no problem here.
//   problems(spec) → [{ where, obligation?, what, fix }]     empty when the spec can be built
//   clean(spec)    → the spec with its strings tidied and its optional parts filled, ready to build (never throws)
//   setOf(spec)    → the obligation set the cubes read (the shape the matrix engine and the evidence adapter take)
//   blank()        → a starter spec a person can fill in
// Pure and total: hostile input never throws.
export const FORMAT = 'foundry-spec/1';
export const STATUSES = ['evidenced', 'refused', 'to-a-person'];
export const LIMITS = { obligations: 40, anchors: 12, anchorMin: 3, anchorMax: 80, proves: 40, line: 400, groups: 8, sources: 40, bids: 6, records: 60, recordChars: 400000, roles: 10, limits: 8, steps: 8, paraphrases: 60 };

const str = (x) => (typeof x === 'string' ? x : '');
const arr = (x) => (Array.isArray(x) ? x : []);
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
const tidy = (s) => str(s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
// plain data only: whatever cannot be written as JSON (a throwing getter, a cycle, a BigInt) is not a spec
const plain = (x) => { try { return JSON.parse(JSON.stringify(x)); } catch { return null; } };
// a block keeps its line breaks (a source excerpt, a record): tabs and other controls become spaces
const block = (s) => str(s).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000e-\u001f\u007f]/g, ' ');
export const SLUG = /^[a-z][a-z0-9-]{2,48}$/;
export const ID = /^[a-z][a-z0-9_]{0,39}$/;
export const HTTPS = /^https:\/\/[^\s"'<>]+$/;
export const slugOf = (s) => tidy(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 49);
export const quotesOf = (cite) => [obj(cite).quote].flat().map(tidy).filter(Boolean);
export const words = (s) => tidy(s).split(' ').filter(Boolean).length;

const cleanObligation = (o) => ({
  id: tidy(o.id), group: tidy(o.group), ref: tidy(o.ref), title: tidy(o.title), obligation: tidy(o.obligation), ask: tidy(o.ask), scope: tidy(o.scope),
  cite: { source: tidy(obj(o.cite).source), label: tidy(obj(o.cite).label), url: tidy(obj(o.cite).url), quote: quotesOf(o.cite) },
  anchors: [...new Set(arr(o.anchors).map(tidy).filter(Boolean))], support: [...new Set(arr(o.support).map(tidy).filter(Boolean))],
  proves: arr(o.proves).map(tidy).filter(Boolean),
});
const cleanRecord = (r) => {
  const o = obj(r), out = { name: tidy(o.name) };
  if (typeof o.base64 === 'string') out.base64 = o.base64.replace(/\s+/g, ''); else out.text = block(o.text);
  return out;
};

export function clean(spec) {
  const s = obj(plain(spec)), sub = obj(s.subject), proof = obj(s.proof);
  return {
    format: str(s.format),
    slug: tidy(s.slug), name: tidy(s.name), eyebrow: tidy(s.eyebrow) || `AI Native Solutions · ${tidy(s.name)}`,
    headline: tidy(s.headline), line: tidy(s.line), user: tidy(s.user),
    subject: { one: tidy(sub.one) || 'file set', many: tidy(sub.many) || 'file sets', who: tidy(sub.who) || 'organisation', names: tidy(sub.names) },
    checked: tidy(s.checked), url: tidy(s.url),
    groups: arr(s.groups).map((g) => ({ id: tidy(obj(g).id), name: tidy(obj(g).name), line: tidy(obj(g).line) })),
    sources: arr(s.sources).map((x) => ({ id: tidy(obj(x).id), title: tidy(obj(x).title), url: tidy(obj(x).url), licence: tidy(obj(x).licence), text: block(obj(x).text) })),
    obligations: arr(s.obligations).map((o) => cleanObligation(obj(o))),
    proof: {
      bids: arr(proof.bids).map((b) => ({ id: tidy(obj(b).id), supplier: arr(obj(b).supplier).map(tidy).filter(Boolean), records: arr(obj(b).records).map(cleanRecord), expect: Object.fromEntries(Object.entries(obj(obj(b).expect)).map(([k, v]) => [tidy(k), tidy(v)])) })),
      paraphrases: arr(proof.paraphrases).map((p) => ({ obligation: tidy(obj(p).obligation), line: tidy(obj(p).line) })),
    },
    roles: arr(s.roles).map((r) => ({ role: tidy(obj(r).role), gets: tidy(obj(r).gets) })),
    limits: arr(s.limits).map(tidy).filter(Boolean),
    start: arr(s.start).map(tidy).filter(Boolean),
  };
}

export function problems(spec) {
  const out = [];
  const add = (where, what, fix, obligation) => out.push({ where, what, fix, ...(obligation ? { obligation } : {}) });
  const raw = plain(spec);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { add('spec', 'this is not a spec', 'load a JSON object with format "foundry-spec/1"'); return out; }
  const s = clean(raw);
  if (s.format !== FORMAT) add('format', `the format is "${s.format}"`, `set "format": "${FORMAT}"`);
  if (!SLUG.test(s.slug)) add('slug', 'the short name (slug) is missing or has other characters', '3 to 49 small letters, digits and hyphens, starting with a letter');
  if (s.name === '' || s.name.length > 60) add('name', s.name === '' ? 'the product has no name' : 'the name is longer than 60 characters', 'give the product a short name');
  if (s.headline === '' || s.headline.length > 90) add('headline', s.headline === '' ? 'there is no headline' : 'the headline is longer than 90 characters', 'one short sentence: what the user gets');
  if (s.line === '' || s.line.length > 220 || words(s.line) > 45) add('line', s.line === '' ? 'there is no one-line description' : 'the description is longer than 45 words', 'one plain sentence of what the product does with the user\'s files');
  if (s.user === '') add('user', 'the user is not named', 'say who uses this, in a few words');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.checked)) add('checked', 'the date the sources were read is missing', 'set "checked" to the date the quotes were read, as YYYY-MM-DD');
  if (s.url !== '' && !HTTPS.test(s.url)) add('url', 'the address the product is served from is not an https address', 'give the https address, or leave it empty');

  const groups = new Set();
  if (s.groups.length === 0 || s.groups.length > LIMITS.groups) add('groups', s.groups.length === 0 ? 'there is no group of obligations' : `there are more than ${LIMITS.groups} groups`, 'name 1 to 8 groups');
  s.groups.forEach((g, i) => {
    if (!ID.test(g.id) || groups.has(g.id)) add(`groups[${i}].id`, `group id "${g.id}" is ${groups.has(g.id) ? 'used twice' : 'not an id'}`, 'small letters, digits and underscores, each once');
    groups.add(g.id);
    if (g.name === '') add(`groups[${i}].name`, 'a group has no name', 'name it');
  });

  const sources = new Map();
  if (s.sources.length === 0 || s.sources.length > LIMITS.sources) add('sources', s.sources.length === 0 ? 'there is no primary source to quote from' : `there are more than ${LIMITS.sources} sources`, 'add the law, standard or policy the obligations come from, with its text');
  s.sources.forEach((x, i) => {
    if (!ID.test(x.id) || sources.has(x.id)) add(`sources[${i}].id`, `source id "${x.id}" is ${sources.has(x.id) ? 'used twice' : 'not an id'}`, 'small letters, digits and underscores, each once');
    sources.set(x.id, x);
    if (x.title === '') add(`sources[${i}].title`, 'a source has no title', 'name the source');
    if (!HTTPS.test(x.url)) add(`sources[${i}].url`, `source "${x.id}" has no https address`, 'give the address where the source can be read (https://…)');
    if (x.text.trim() === '') add(`sources[${i}].text`, `source "${x.id}" has no text`, 'paste the words of the source, so every quote can be found in them');
  });

  const ids = new Set();
  if (s.obligations.length === 0) add('obligations', 'there is no obligation', 'add the things the product must check');
  if (s.obligations.length > LIMITS.obligations) add('obligations', `there are ${s.obligations.length} obligations; one product reads at most ${LIMITS.obligations}`, 'split the domain into two specs');
  s.obligations.forEach((o, i) => {
    const at = `obligations[${i}]`, id = o.id || `#${i + 1}`;
    if (!ID.test(o.id) || ids.has(o.id)) add(`${at}.id`, `obligation id "${o.id}" is ${ids.has(o.id) ? 'used twice' : 'not an id'}`, 'small letters, digits and underscores, each once', id);
    ids.add(o.id);
    if (!groups.has(o.group)) add(`${at}.group`, `obligation ${id} is in no group of this spec`, 'choose one of the groups', id);
    for (const k of ['ref', 'title', 'obligation', 'ask']) if (o[k] === '') add(`${at}.${k}`, `obligation ${id} has no ${k === 'ask' ? 'question to put to the other side' : k}`, k === 'ask' ? 'write the clarification to ask when nothing is found' : `write the ${k}`, id);
    if (!sources.has(o.cite.source)) add(`${at}.cite.source`, `obligation ${id} quotes a source that is not in the spec`, 'choose one of the sources', id);
    if (o.cite.label === '') add(`${at}.cite.label`, `obligation ${id} has no citation label`, 'say where the words are (section, article, paragraph)', id);
    if (!HTTPS.test(o.cite.url)) add(`${at}.cite.url`, `obligation ${id} has no https address for its citation`, 'the page where a reader can check the words', id);
    if (o.cite.quote.length === 0) add(`${at}.cite.quote`, `obligation ${id} quotes nothing`, 'quote the words of the source that set this obligation', id);
    if (o.anchors.length === 0) add(`${at}.anchors`, `obligation ${id} has no evidence words`, 'the words a real record would use to show this (for example "exit plan")', id);
    if (o.anchors.length > LIMITS.anchors) add(`${at}.anchors`, `obligation ${id} has more than ${LIMITS.anchors} evidence words`, 'keep the ones that work', id);
    for (const a of o.anchors) if (a.length < LIMITS.anchorMin || a.length > LIMITS.anchorMax || !/[a-z]{3}/i.test(a)) add(`${at}.anchors`, `obligation ${id}: "${a}" is too short, too long or has no word in it`, 'a few plain words', id);
    if (o.proves.length === 0) add(`${at}.proves`, `obligation ${id} has no planted line to prove its evidence words`, 'write a line a real record might hold, using each evidence word', id);
    if (o.proves.length > LIMITS.proves) add(`${at}.proves`, `obligation ${id} has more than ${LIMITS.proves} planted lines`, 'keep one or two per evidence word', id);
    for (const p of o.proves) if (p.length > LIMITS.line) add(`${at}.proves`, `obligation ${id}: a planted line is longer than ${LIMITS.line} characters`, 'shorten it', id);
  });

  const bids = s.proof.bids;
  if (bids.length === 0 || bids.length > LIMITS.bids) add('proof.bids', bids.length === 0 ? 'there is no sample to prove the product on' : `there are more than ${LIMITS.bids} samples`, 'add at least one sample: a name, a few records, and the answer each obligation should get');
  const seenBid = new Set();
  bids.forEach((b, i) => {
    const at = `proof.bids[${i}]`;
    if (!ID.test(b.id) || seenBid.has(b.id)) add(`${at}.id`, `sample id "${b.id}" is ${seenBid.has(b.id) ? 'used twice' : 'not an id'}`, 'small letters, digits and underscores, each once');
    seenBid.add(b.id);
    if (b.supplier.length === 0) add(`${at}.supplier`, `sample ${b.id} names no ${s.subject.who}`, 'the names that appear in its records');
    if (b.records.length === 0 || b.records.length > LIMITS.records) add(`${at}.records`, b.records.length === 0 ? `sample ${b.id} holds no record` : `sample ${b.id} holds more than ${LIMITS.records} records`, 'add its files (text or base64)');
    const names = new Set();
    for (const r of b.records) {
      if (r.name === '' || names.has(r.name)) add(`${at}.records`, `sample ${b.id}: a record has ${r.name === '' ? 'no name' : 'the same name as another'}`, 'each file its own name, ending .txt, .pdf, .csv, .md, .html or .eml');
      names.add(r.name);
      const size = r.base64 !== undefined ? r.base64.length : r.text.length;
      if (size === 0 || size > LIMITS.recordChars) add(`${at}.records`, `sample ${b.id}: "${r.name}" is ${size === 0 ? 'empty' : 'too large for a sample'}`, 'give the record some words, under 400,000 characters');
      if (r.base64 !== undefined && !/^[A-Za-z0-9+/]*={0,2}$/.test(r.base64)) add(`${at}.records`, `sample ${b.id}: "${r.name}" is not base64`, 'encode the file as base64');
    }
    for (const o of s.obligations) {
      const want = b.expect[o.id];
      if (!STATUSES.includes(want)) add(`${at}.expect`, `sample ${b.id} does not say what ${o.id} should get`, `one of ${STATUSES.join(', ')}`, o.id);
    }
    for (const k of Object.keys(b.expect)) if (!s.obligations.some((o) => o.id === k)) add(`${at}.expect`, `sample ${b.id} expects an answer for "${k}", which is no obligation`, 'remove it');
  });
  if (bids.length && !bids.some((b) => Object.values(b.expect).includes('evidenced'))) add('proof.bids', 'no sample shows an obligation being evidenced', 'at least one sample must evidence something');
  if (bids.length && !bids.some((b) => Object.values(b.expect).includes('refused'))) add('proof.bids', 'no sample shows a refusal', 'at least one sample must leave a gap: a product that never says no proves nothing');
  if (s.proof.paraphrases.length > LIMITS.paraphrases) add('proof.paraphrases', `more than ${LIMITS.paraphrases} paraphrases`, 'keep fewer');
  for (const [i, p] of s.proof.paraphrases.entries()) if (!ids.has(p.obligation) || p.line === '') add(`proof.paraphrases[${i}]`, 'a paraphrase names no obligation, or has no line', 'name the obligation and write the line in other words');

  if (s.roles.length === 0 || s.roles.length > LIMITS.roles) add('roles', s.roles.length === 0 ? 'nobody is named as gaining from this' : `more than ${LIMITS.roles} roles`, 'who is it for, and what does each get');
  if (s.roles.some((r) => r.role === '' || r.gets === '')) add('roles', 'a role or what it gets is empty', 'fill both');
  if (s.limits.length < 3 || s.limits.length > LIMITS.limits) add('limits', `there are ${s.limits.length} honest limits; a product states 3 to ${LIMITS.limits}`, 'say what it does not do, plainly');
  if (s.start.length < 2 || s.start.length > LIMITS.steps) add('start', `there are ${s.start.length} start steps; give 2 to ${LIMITS.steps}`, 'how a new user begins, step by step');
  return out;
}

/** setOf(spec) → the obligation set: rows the evidence adapter and the matrix engine read, proof cells filled from the mint record */
export function setOf(spec) {
  const s = clean(spec);
  return {
    format: 'compliance-regime/1', id: s.slug.replace(/-/g, '_'), title: `${s.name}: ${s.headline}`, note: s.line,
    regimes: s.groups.map((g) => ({ id: g.id, name: g.name })),
    rows: s.obligations.map((o) => ({
      id: o.id, regime: o.group, ref: o.ref, title: o.title, obligation: o.obligation,
      cite: { label: o.cite.label, url: o.cite.url, quote: o.cite.quote }, scope: o.scope,
      feature: `Looks in the files you load for: ${o.anchors.join('; ')}. It quotes the document, page and line, or refuses.`,
      proof: { text: `{mint.rows.${o.id}.lines} planted lines evidence it; {mint.rows.${o.id}.negated} negated lines were not counted; {mint.rows.${o.id}.words} evidence words each proven`, href: '#mint', checks: [{ artifact: 'mint', path: `rows.${o.id}.ok`, expect: true }] },
      evidence: { anchors: o.anchors, support: o.support },
    })),
  };
}

export function blank() {
  return {
    format: FORMAT, slug: 'my-domain-check', name: 'My Domain Check', headline: 'Every file checked, line by line.',
    line: 'Load your files. Each obligation comes back evidenced by a quoted line, refused, or sent to a person.',
    user: 'the person who has to show these obligations are met', subject: { one: 'file set', many: 'file sets', who: 'organisation', names: 'Your organisation\'s names, as they appear in your records' },
    checked: '2026-12-23',
    groups: [{ id: 'main', name: 'Main obligations', line: '' }],
    sources: [{ id: 'rules', title: 'The rules this checks', url: 'https://example.org/rules', licence: '', text: '' }],
    obligations: [], proof: { bids: [], paraphrases: [] }, roles: [{ role: 'The owner', gets: 'a quoted line for every answer, or a refusal' }],
    limits: ['It matches evidence words: a record that says it another way is missed and shows as refused.', 'It reads PDF, Word, text, email, HTML and CSV; a scanned page is flagged, not read.', 'A person signs each answer; the product does not decide for you.'],
    start: ['Load your files.', 'Read each answer and its quoted line.', 'Sign, then export the pack.'],
  };
}

export default { FORMAT, STATUSES, LIMITS, SLUG, ID, HTTPS, slugOf, quotesOf, words, clean, problems, setOf, blank };
