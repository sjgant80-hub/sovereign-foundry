// prove.mjs — the proof battery a product must pass before the Foundry will emit it. It runs the product's own engine
// (the vendored cite-or-refuse kernel and the evidence adapter) on what the spec plants, and checks what comes out:
//   proving    every planted line is read as evidence of its obligation, and quoted back word for word
//   crosstalk  that line counts for no other obligation: one quoted line, one answer
//   negation   every evidence word, denied eight ways or only asked, is never evidence
//   absent     a record that says nothing of it is a refusal, and a file that never names the organisation counts for nothing
//   truth      each sample gets exactly the answers its spec states, and every quoted line reads back from its file
//   pack       the evidence pack re-derives from its receipt, and every tampered pack is caught
//   decision   the adapter's own rules, on a small set built here (limits, sign-offs, the chain of acknowledgements)
//   strict     the stricter reading's own rules (strict.mjs): lines written here, and what each must be judged as
//   record     each sample's evidence can be kept: every line reads back from its page, a changed page takes its line out
//              of the answers, and an overturned answer, a changed quote or another company's name gives nothing
// engine = { E: evidence adapter, R: reader, V: review, Rc: receipt, P: protocol, S: stricter reading, K: record } as loaded
// modules.
// Pure: the same spec and the same engine give the same result. A failure names the obligation and what was seen.
import { setOf, clean, STATUSES } from './spec.mjs';
import { zip } from './zip.mjs';
import { loadedPages, provedLines } from '../product/flow.mjs';

export const PROBE = 'Zzyzx Probe Company';
const te = new TextEncoder();
const tidy = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const b64 = (s) => { const bin = atob(s); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; };
export const bytesOf = (r) => (typeof r?.base64 === 'string' ? b64(r.base64) : te.encode(String(r?.text ?? '')));
const copy = (x) => JSON.parse(JSON.stringify(x));

/** adviceFor(want, have) → what a person can do when a sample's answer is not the one its spec states */
export function adviceFor(want, have) {
  if (have === 'to-a-person') return 'a line names it but does not state it (it denies it, only asks for it, or is a heading), so a person judges it: expect "to-a-person", or change the file';
  if (want === 'evidenced') return 'no line of the file carries one of its evidence words: add the words the file uses, or change the file';
  return 'a line of the file counts for it: change the file, its evidence words, or the answer expected';
}

/** read(engine, brief, set, files) → { bundle, findings, results }: one review of the files, answers per obligation */
export function read(engine, brief, set, files) {
  const { R, V, E, S } = engine;
  const bundle = R.buildBundle(files.map((f) => R.readDoc(f.name, f.bytes)));
  const review = V.reviewBundle(bundle, brief.brief);
  if (!review.ok) throw new Error(`the engine refused the brief: ${review.why}`);
  const findings = S.strictFindings(review.findings, brief.brief, engine, bundle);
  return { bundle, findings, results: E.mapEvidence(set, findings, brief.brief) };
}

const byId = (results) => new Map(results.map((r) => [r.id, r]));
const oneDoc = (lines) => [{ name: 'planted.txt', bytes: te.encode(lines.join('\n')) }];

/** DENIALS — the ways a record can name an evidence word without stating it; each must be refused or sent to a person */
export const DENIALS = [
  (a) => [`We do not have ${a}.`],
  (a) => [`We are unable to offer any kind of ${a} at present.`],
  (a) => [`${a}: none.`],
  (a) => [`${a} is not currently available.`],
  (a) => [`Do you offer ${a}?`],
  (a) => [`Please describe your ${a}.`],
  (a) => [`3.2 ${a}`],
  (a) => ['We cannot provide any of the following:', `- ${a}`],
];

/** battery(engine, spec, opts) → { total, passed, failures, rows, bids, counts }. opts: { stopAtFirst, only: [kinds] } */
export function battery(engine, spec, opts = {}) {
  const s = clean(spec), set = setOf(s);
  const out = { total: 0, passed: 0, failures: [], counts: {}, rows: {}, bids: [] };
  const only = opts.only ? new Set(opts.only) : null;
  const stop = { stop: true };
  const check = (kind, ok, what, at = {}) => {
    out.total++;
    out.counts[kind] = out.counts[kind] || { total: 0, passed: 0 };
    out.counts[kind].total++;
    if (ok) { out.passed++; out.counts[kind].passed++; return true; }
    out.failures.push({ kind, what, ...at });
    if (opts.stopAtFirst) throw stop;
    return false;
  };
  const wants = (k) => !only || only.has(k);
  for (const o of s.obligations) out.rows[o.id] = { lines: 0, negated: 0, words: o.anchors.length, ok: true };
  const spoil = (id) => { if (out.rows[id]) out.rows[id].ok = false; };
  try {
    const { E } = engine;
    const org = { name: PROBE, identifiers: [PROBE] };
    const brief = E.briefFor(set, org);
    if (!check('brief', brief.ok === true, `the engine cannot read these obligations: ${(brief.problems || []).join('; ')}`)) return out;
    const ask = (lines) => byId(read(engine, brief, set, oneDoc(lines)).results);

    if (wants('decision')) decisionChecks(engine, check);
    if (wants('strict')) strictChecks(engine, check);
    if (wants('word')) wordChecks(engine, check);
    if (wants('truth') || wants('pack') || wants('record')) {
      for (const b of s.proof.bids) {
        const who = { name: b.supplier[0], identifiers: b.supplier }, br = E.briefFor(set, who);
        if (!check('truth', br.ok === true, `sample ${b.id}: the engine cannot read its names`, { bid: b.id })) continue;
        const run = read(engine, br, set, b.records.map((r) => ({ name: r.name, bytes: bytesOf(r) })));
        const got = byId(run.results);
        out.bids.push({ id: b.id, supplier: b.supplier[0], results: run.results.map((r) => ({ id: r.id, status: r.status, cites: r.cites.length })), summary: E.summarise(run.results), bundle: run.bundle.hash });
        const before = out.failures.length;
        if (wants('truth')) {
          for (const o of s.obligations) {
            const want = b.expect[o.id], have = got.get(o.id)?.status;
            check('truth', STATUSES.includes(want) && have === want, `sample ${b.id}: ${o.id} should be ${want}, it is ${have}`, { bid: b.id, obligation: o.id, fix: adviceFor(want, have) });
          }
          const cites = run.results.flatMap((r) => r.cites);
          check('truth', cites.every((c) => engine.R.verifyCitation(run.bundle, c)), `sample ${b.id}: a quoted line does not read back from its file`, { bid: b.id });
        }
        if (wants('record')) recordChecks(engine, run, b, s.name, check);
        // the pack is checked against the stated answers, so only once the answers are the stated ones
        if (wants('pack') && out.failures.length === before) packChecks(engine, set, who, br, run, b, s, check);
      }
    }
    if (wants('proving') || wants('crosstalk')) {
      for (const o of s.obligations) {
        for (const line of o.proves) {
          const got = ask([PROBE, line]), mine = got.get(o.id);
          const quoted = !!mine && mine.status === 'evidenced' && mine.cites.some((c) => c.text.includes(tidy(line)));
          if (wants('proving')) { if (check('proving', quoted, `planted line not read as evidence: "${line}"`, { obligation: o.id })) out.rows[o.id].lines++; else spoil(o.id); }
          if (wants('crosstalk')) {
            const others = [...got.values()].filter((r) => r.id !== o.id && r.status === 'evidenced').map((r) => r.id);
            if (!check('crosstalk', others.length === 0, `the planted line for ${o.id} also counts for ${others.join(', ')}: "${line}"`, { obligation: o.id, also: others })) { spoil(o.id); for (const id of others) spoil(id); }
          }
        }
      }
    }
    if (wants('negation')) {
      for (const o of s.obligations) for (const a of o.anchors) for (const form of DENIALS) {
        const lines = form(a), r = ask([PROBE, ...lines]).get(o.id);
        if (check('negation', !!r && r.status !== 'evidenced', `"${lines.join(' ')}" is read as evidence`, { obligation: o.id, word: a })) out.rows[o.id].negated++; else spoil(o.id);
      }
    }
    if (wants('absent')) {
      const nothing = ask([PROBE, 'This page is about the weather and the lunch menu.']);
      check('absent', [...nothing.values()].every((r) => r.status === 'refused'), 'a record that says nothing is read as evidence');
      const unnamed = byId(read(engine, brief, set, oneDoc(s.obligations.flatMap((o) => o.proves))).results);
      check('absent', [...unnamed.values()].every((r) => r.status === 'refused'), 'a file that never names the organisation is counted');
    }
  } catch (e) {
    if (e !== stop) { out.total++; out.failures.push({ kind: 'crash', what: String(e && e.message || e).slice(0, 300) }); }
  }
  return out;
}

// the pack of one sample: signed, verified, and every tampered copy refused
function packChecks(engine, set, who, brief, run, bid, s, check) {
  const { E, Rc } = engine;
  const receipt = Rc.makeReceipt({ bundle: run.bundle, protocol: brief.brief, findings: run.findings, engine: { kernels: 'foundry-proof' } });
  const want = (status) => s.obligations.find((o) => bid.expect[o.id] === status)?.id;
  const ev = want('evidenced'), rf = want('refused'), pe = want('to-a-person');
  const decisions = {};
  if (ev) decisions[ev] = { action: 'agree', note: 'read the line' };
  if (rf) decisions[rf] = { action: 'acknowledge', note: 'ask them' };
  if (pe) decisions[pe] = { action: 'defer' };
  const done = E.applyDecisions(receipt, run.results, decisions, 'Proof Officer', '');
  const acks = E.chainAcks(done.receipt.head, done.gaps, 'Proof Officer', '');
  const pack = E.packOf({ set, org: who, bundle: run.bundle, receipt: done.receipt, results: run.results, acks });
  const at = { bid: bid.id };
  check('pack', E.verifyPack(pack, done.receipt, run.bundle).ok === true, `sample ${bid.id}: its own evidence pack does not verify`, at);
  const count = (st) => s.obligations.filter((o) => bid.expect[o.id] === st).length;
  check('pack', pack.summary.total === s.obligations.length && pack.summary.evidenced === count('evidenced') && pack.summary.refused === count('refused') && pack.summary.toAPerson === count('to-a-person'), `sample ${bid.id}: the pack's counts are not the sample's`, at);
  if (rf) check('pack', acks.length === 1 && acks[0].obligation === rf, `sample ${bid.id}: a gap acknowledged is not chained onto the receipt`, at);
  if (ev) check('pack', done.signed >= 1 && pack.obligations.find((o) => o.id === ev)?.decisions.length >= 1, `sample ${bid.id}: a sign-off is not in the pack`, at);
  check('pack', pack.obligations.every((o) => o.decisions.every((d) => E.idOfNote(d.note) === o.id)), `sample ${bid.id}: a sign-off is filed under another obligation`, at);
  const broken = [];
  const t = (name, change) => { const p = copy(pack); if (change(p) !== false) broken.push([name, p]); };
  t('a status is changed', (p) => { const o = p.obligations.find((x) => x.id === ev); if (!o) return false; o.status = 'refused'; return true; });
  t('a quoted line is taken out', (p) => { const o = p.obligations.find((x) => x.id === ev); if (!o) return false; o.cites.pop(); return true; });
  t('a count is changed', (p) => { p.summary.evidenced += 1; });
  t('an obligation is added', (p) => { p.obligations.push(copy(p.obligations[0])); });
  t('a sign-off is taken out', (p) => { const o = p.obligations.find((x) => x.decisions.length); if (!o) return false; o.decisions = []; return true; });
  t('the receipt it names is changed', (p) => { p.receiptHead = `0${p.receiptHead.slice(1)}`; });
  if (acks.length) t('an acknowledgement is edited', (p) => { p.acks[0].note = 'edited'; });
  if (ev) t('a gap is acknowledged where there is evidence', (p) => { p.acks = E.chainAcks(done.receipt.head, [{ id: ev, action: 'acknowledge', note: '' }], 'Proof Officer', ''); });
  for (const [name, p] of broken) check('pack', E.verifyPack(p, done.receipt, run.bundle).ok === false, `sample ${bid.id}: a tampered pack passes (${name})`, at);
}

// what a sample proved, kept and looked up again: the same steps the console's record takes
export function recordChecks(engine, run, bid, product, check) {
  const { K } = engine, name = bid.supplier[0], at = { bid: bid.id };
  const bids = [{ n: 1, name, docs: run.bundle.docs, results: run.results }];
  const linesOf = (from, decisions = new Map()) => provedLines({ bids, decisions, product, from });
  const evidence = run.results.filter((r) => r.status === 'evidenced'), lines = linesOf(name), made = lines.map((l) => K.prove(l));
  check('record', lines.length === evidence.flatMap((r) => r.cites).length && made.every((m) => m.ok), `sample ${bid.id}: a proved line is refused by the record`, at);
  const book = K.add(K.newBook(name), made.map((m) => m.entry)).book, kept = book.entries.length, pages = loadedPages(bids, name);
  const again = K.recheck(book, pages);
  check('record', again.same === kept && again.changed === 0 && again.absent === 0, `sample ${bid.id}: a saved line does not read back from its page`, at);
  const moved = K.recheck(book, pages.map((p) => ({ ...p, text: `${p.text}\nA line added since.` })));
  check('record', moved.changed === kept && K.ask(moved.book, name).found.length === 0, `sample ${bid.id}: a line from a changed page is still an answer`, at);
  check('record', linesOf(`${name} and Another`).length === 0, `sample ${bid.id}: another company's name brings these lines`, at);
  for (const r of evidence.slice(0, 1)) {
    check('record', K.ask(book, r.cites[0].text).found.length > 0, `sample ${bid.id}: a saved line is not found by its own words`, at);
    check('record', K.prove({ ...lines[0], quote: `${lines[0].quote} zzyzx` }).ok === false, `sample ${bid.id}: a changed quote goes on the record`, at);
    for (const action of ['overturn', 'defer']) check('record', linesOf(name, new Map([[`1:${r.id}`, { action }]])).length === lines.length - r.cites.length, `sample ${bid.id}: an answer a person took back (${action}) is still kept`, at);
  }
}

// lines written to hold every rule of the stricter reading: what each must be judged as, for the word "blue lane"
export const STRICT_LINES = [
  ['', 'The blue lane is in place.'],
  ['', 'The blue lane is on by default and cannot be switched off.'],
  ['', 'We do not sell data, and the blue lane is in place.'],
  ['', 'We will not compromise but the blue lane is in place.'],
  ['', 'We never cut corners and our blue lane is in place.'],
  ['', 'Blue lane: Schedule 7.'],
  ['', 'The blue lane is open. No extra fee.'],
  ['', 'No red lane is offered. A blue lane is.'],
  ['', 'The blue lane (version 4.2) is in place.'],
  ['', 'We do not offer a blue lane here. We do offer a blue lane in our London office.'],
  ['', 'Please find our blue lane plan in Schedule 7.'],
  ['', 'List of blue lane users is below.'],
  ['', 'The blue lane option support plan has been not bad.'],
  ['', 'The blue lane on site is not the only one.'],
  ['', 'The blue lane is longer than the red one.'],
  ['', 'The blue lane is no small thing.'],
  ['denied', 'We cannot offer an express or blue lane.'],
  ['denied', 'We are unable to provide any kind of blue lane.'],
  ['denied', 'A blue lane is not offered.'],
  ['denied', 'The blue lane option support plan has not been built.'],
  ['denied', 'The blue lane has never been offered.'],
  ['denied', 'The blue lane is no longer offered.'],
  ['denied', 'Blue lane: none.'],
  ['denied', 'Blue lane - not currently available'],
  ['denied', 'Blue lane | No'],
  ['denied', 'Blue lane plus hosting is not offered.'],
  ['denied', 'We lack a blue lane.'],
  ['denied', 'We cannot offer a blue lane, our red lane is open.'],
  ['asked', 'Do you have a blue lane?'],
  ['asked', 'Please describe your blue lane.'],
  ['asked', '4.1 State how the blue lane works.'],
  ['asked', 'Provide details of the blue lane.'],
  ['heading', 'Blue lane'],
  ['heading', '3.2 Blue lane'],
  ['heading', '- Blue lane.'],
  ['heading', 'b) The blue lane'],
];
// and whole records, with the answer and the quoted lines each must give
export const STRICT_FILES = [
  { lines: ['We cannot provide:', '- a blue lane', '- a red lane'], status: 'to-a-person', cites: [], doubts: ['- a blue lane'] },
  { lines: ['Exclusions:', '- blue lane hosting'], status: 'to-a-person', cites: [], doubts: ['- blue lane hosting'] },
  { lines: ['Not included:', '- training', '- blue lane support'], status: 'to-a-person', cites: [], doubts: ['- blue lane support'] },
  { lines: ['We will not do the following:', 'Use a blue lane.'], status: 'to-a-person', cites: [], doubts: ['Use a blue lane.'] },
  { lines: ['What we include:', '- a blue lane for staff'], status: 'evidenced', cites: ['- a blue lane for staff'], doubts: [] },
  { lines: ['We will not sell data.', 'The blue lane is in place.'], status: 'evidenced', cites: ['The blue lane is in place.'], doubts: [] },
  { lines: ['We cannot provide:', 'The weather is fine.', 'Our blue lane is open.'], status: 'evidenced', cites: ['Our blue lane is open.'], doubts: [] },
  { lines: ['Blue lane', 'Please describe your blue lane.', 'Our blue lane is open to all staff.'], status: 'evidenced', cites: ['Our blue lane is open to all staff.'], doubts: ['Please describe your blue lane.', 'Blue lane'] },
  { lines: ['Blue lane', 'Please describe your blue lane.', 'Do you have a blue lane?'], status: 'to-a-person', cites: [], doubts: ['Please describe your blue lane.', 'Blue lane'] },
  { lines: ['We have no blue lane.', 'Blue lane', 'Our red lane is open.'], status: 'to-a-person', cites: [], doubts: ['We have no blue lane.', 'Blue lane'] },
  { lines: ['Our blue lane is open.', 'Blue lane'], status: 'evidenced', cites: ['Our blue lane is open.'], doubts: ['Blue lane'] },
  { lines: ['Blue lane', 'Please describe your blue lane.', 'Our blue lane is open.', 'Our red lane is open.'], status: 'evidenced', cites: ['Our blue lane is open.'], doubts: ['Please describe your blue lane.', 'Blue lane'] },
];

// the stricter reading's rules, on a small set made here
export function strictChecks(engine, check) {
  const { E, V, S } = engine;
  const row = (id, anchors) => ({ id, ref: id, title: id, evidence: { anchors, support: [] } });
  const set = { id: 's', title: 'S: stricter reading', rows: [row('alpha', ['blue lane']), row('beta', ['red lane'])] };
  const who = { name: 'Orbit Works', identifiers: ['Orbit Works'] };
  const brief = E.briefFor(set, who);
  if (!check('strict', brief.ok === true, 'the stricter reading has no brief to work on')) return;
  const matcher = V.compile(brief.brief);
  for (const [want, line] of STRICT_LINES) {
    const got = S.doubtOf(line, 'alpha', matcher, V);
    check('strict', got === want, `"${line}" is judged "${got}", not "${want}"`);
  }
  check('strict', S.doubtOf('The red lane is in place.', 'alpha', matcher, V) === '' && S.doubtOf(null, 'alpha', matcher, V) === '', 'a line without the word is doubted');
  check('strict', S.isNegation('cannot', V) === true && S.isNegation('the', V) === false && S.isNegation(null, V) === false, 'a negation is not the engine\'s own');
  for (const f of STRICT_FILES) {
    const got = read(engine, brief, set, oneDoc(['Orbit Works', ...f.lines])).results.find((r) => r.id === 'alpha');
    const same = got.status === f.status && JSON.stringify(got.cites.map((c) => c.text)) === JSON.stringify(f.cites) && JSON.stringify(got.doubts.map((c) => c.text)) === JSON.stringify(f.doubts);
    check('strict', same, `the record "${f.lines.join(' / ')}" gives ${got.status} on ${JSON.stringify(got.cites.map((c) => c.text))} with ${JSON.stringify(got.doubts.map((c) => c.text))}`);
  }
  const run = read(engine, brief, set, oneDoc(['Orbit Works', 'Blue lane', 'Do you have a blue lane?']));
  check('strict', JSON.stringify(run.findings[0].doubt.map((x) => x.reason)) === JSON.stringify([S.REASON.asked, S.REASON.heading]), 'a doubted line does not say why');
  const plain = read(engine, brief, set, oneDoc(['Orbit Works', 'Our blue lane is open.']));
  const review = V.reviewBundle(plain.bundle, brief.brief);
  check('strict', S.strictFindings(review.findings, brief.brief, engine, plain.bundle)[0] === review.findings[0], 'a finding with nothing to doubt is rewritten');
}

// a Word file made here: paragraphs, a tab, a line break and a tracked deletion that must not be read
const wt = (s) => `<w:t xml:space="preserve">${s}</w:t>`;
const para = (runs) => `<w:p><w:r>${runs}</w:r></w:p>`;
const docXml = (body) => `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`;
export const WORD_BODY = `${para(wt('Orbit Works tender'))}${para(`${wt('The blue lane')}<w:tab/>${wt('is in place &amp; tested.')}`)}<w:p><w:del><w:r><w:delText>We do not have the blue lane.</w:delText></w:r></w:del><w:r>${wt('Kept')}<w:br/>${wt('Next line')}</w:r></w:p>`;
export const WORD_LINES = ['Orbit Works tender', 'The blue lane is in place & tested.', 'Kept', 'Next line'];
// the same body deflated, as Word writes it
export const WORD_DEFLATED = 'UEsDBBQAAAAIAAAAAADClzxVAwEAABsCAAARAAAAd29yZC9kb2N1bWVudC54bWyNkbtOw0AQRX9ltAUd3kCBkImdjgYJmqDUa+8lXrEvzU5i8/fIEXk0iWjuNDNH52qWqyl42oOLS7FRD9VCEWKfrIvbRn2uX++f1apdjrVN/S4gCk3Bx1KPjRpEcq116QcEU6qUEafgvxIHI6VKvNVjYps59SjFxW3w+nGxeNLBuKhmZJfszzzzHDzHgV6XbHo0KjMKeA/VfnDnhDaJvwsJogUv9VhLOycfMv+Lsx5And+BvIn4Q4y1mE7fOHKFXKTsTQ+6MyG/kKAIbHXdwcKfVCz8GpO0G5BNFJPQYPYguVQ5oI6LZ+Al5orcG7KcinR8q8c7JiHvTsUvvfXxGfr86PYXUEsBAhQAFAAAAAgAAAAAAMKXPFUDAQAAGwIAABEAAAAAAAAAAAAAAAAAAAAAAHdvcmQvZG9jdW1lbnQueG1sUEsFBgAAAAABAAEAPwAAADIBAAAAAA==';

// the Word reading's own rules: what a .docx gives, and how a broken one says why
export function wordChecks(engine, check) {
  const { R } = engine;
  const stored = zip({ '[Content_Types].xml': '<Types/>', 'word/document.xml': docXml(WORD_BODY) });
  const linesOf = (d) => JSON.stringify(d.pages.flatMap((p) => p.lines)), want = JSON.stringify(WORD_LINES);
  const a = R.readDoc('tender.docx', stored);
  check('word', a.kind === 'docx' && a.state === 'read' && a.name === 'tender.docx' && a.pageCount === 1 && linesOf(a) === want, `a Word file is read wrongly: ${a.why || linesOf(a)}`);
  check('word', a.sha256 === R.readDoc('tender.bin', stored).sha256 && a.bytes === stored.length, 'a Word file is not named by its own bytes');
  check('word', R.verifyCitation(R.buildBundle([a]), { doc: 'D0001', page: 1, from: 2, to: 2, text: WORD_LINES[1] }) === true, 'a line of a Word file does not read back');
  check('word', linesOf(R.readDoc('tender.DOCM', b64(WORD_DEFLATED))) === want, 'a deflated Word file is read wrongly');
  const why = (bytes) => { const d = R.readDoc('x.docx', bytes); return d.kind === 'docx' && d.state === 'unread' ? String(d.why) : ''; };
  // the second local header and the second directory record are the document's
  const second = (sig) => Array.from(stored, (x, i) => i).filter((i) => sig.every((v, k) => stored[i + k] === v))[1];
  const changed = (at, value) => { const c = stored.slice(); c[at] = value; return c; };
  check('word', why(stored.slice(0, stored.length - 8)).includes('damaged'), 'a cut-off Word file is not said to be damaged');
  check('word', why(zip({ 'word/other.xml': '<x/>' })).includes('not a Word document'), 'a zip that is not Word is read as Word');
  check('word', why(changed(second([0x50, 0x4b, 3, 4]) + 1, 0x58)).includes('unpacked'), 'a broken part header is read through');
  check('word', why(changed(second([0x50, 0x4b, 1, 2]) + 10, 12)).includes('unpacked'), 'an unknown squeezing method is read through');
  const bad = b64(WORD_DEFLATED); bad.fill(0xff, 50, 60);
  check('word', why(bad).includes('unpacked'), 'a broken squeezed part is read through');
  check('word', why(zip({ 'word/document.xml': docXml('') })).includes('no text'), 'an empty Word file is not said to hold no text');
  const other = (name, bytes) => R.readDoc(name, bytes).kind;
  check('word', other('x.docx', te.encode('XK: not a zip at all')) === 'unsupported' && other('x.docx', te.encode('PX: not a zip')) === 'unsupported' && other('a.zip', stored) === 'unsupported' && other('x.docx', 'PK') === 'unsupported' && other(null, stored) === 'unsupported', 'something that is not a Word file is read as one');
}

// the adapter's own rules, on a small set made here: no spec is needed to hold them
export function decisionChecks(engine, check) {
  const { E, R, Rc, P } = engine;
  const row = (id, ref, anchors, support = []) => ({ id, ref, title: id, evidence: { anchors, support } });
  const set = { id: 'd', title: 'D: decision rules', rows: [row('alpha', 'z', ['alpha lane']), row('beta', 's. 2', ['beta lane'], ['gamma side', 'delta side']), row('gamma', 'q', ['gamma lane']), row('void', 'v', [])] };
  const who = { name: 'Orbit Works', identifiers: ['Orbit Works'] };
  const brief = E.briefFor(set, who);
  check('decision', brief.ok === true && brief.rows.length === 3 && brief.brief.matter.includes('Orbit Works'), 'the brief is not written from the set');
  const many = (n) => ({ rows: Array.from({ length: n }, (_, i) => row(`r${i}`, `${i}`, [`lane number ${i}`])) });
  check('decision', E.briefFor(many(P.LIMITS.issues), who).ok === true && E.briefFor(many(P.LIMITS.issues + 1), who).ok === false, 'the limit on obligations is wrong');
  const files = [{ name: 'a.txt', bytes: te.encode('Orbit Works\nThe alpha lane is in place.\n') }, { name: 'b.txt', bytes: te.encode('Orbit Works\nThere is a gamma side and a delta side here.\n') }];
  const run = read(engine, brief, set, files);
  const st = Object.fromEntries(run.results.map((r) => [r.id, r.status]));
  check('decision', run.results.length === 3 && st.alpha === 'evidenced' && st.beta === 'to-a-person' && st.gamma === 'refused', `answers wrong: ${JSON.stringify(st)}`);
  check('decision', E.summarise(run.results).total === 3 && E.summarise(run.results).citations === 1, 'the counts are wrong');
  const t = E.termsFromText('z: red lane\n\ns. 2: blue lane; green lane\nnope: x\ngamma:\n:loose', set.rows);
  check('decision', JSON.stringify(t.terms) === JSON.stringify({ alpha: ['red lane'], beta: ['blue lane', 'green lane'] }) && t.problems.length === 3, `your own words are read wrongly: ${JSON.stringify(t)}`);
  check('decision', E.noteFor('alpha', '') === 'obligation:alpha' && E.noteFor('alpha', 'seen') === 'obligation:alpha · seen' && E.idOfNote('obligation:alpha · seen') === 'alpha', 'a sign-off note is written wrongly');
  const receipt = Rc.makeReceipt({ bundle: run.bundle, protocol: brief.brief, findings: run.findings, engine: { kernels: 'foundry-proof' } });
  const done = E.applyDecisions(receipt, run.results, { alpha: { action: 'overturn' }, beta: { action: 'agree' }, gamma: { action: 'defer' }, nosuch: { action: 'agree' } }, 'Ada', '');
  check('decision', done.signed === 2 && done.gaps.length === 1 && done.gaps[0].id === 'gamma' && done.receipt.signoffs[0].call === 'not-relevant' && done.receipt.signoffs[1].call === null, 'sign-offs are applied wrongly');
  check('decision', E.applyDecisions(receipt, run.results, { alpha: {} }, 'Ada', '').signed === 0, 'a decision with no action is signed');
  check('decision', E.applyDecisions(receipt, run.results, { alpha: null, beta: 'agree' }, 'Ada', '').signed === 0, 'a decision that is nothing is signed');
  check('decision', E.briefFor(set, null).ok === false, 'a brief is written for nobody');
  const matcher = engine.V.compile(brief.brief);
  const stands = (text) => E.stands({ text, issue: 'alpha' }, matcher);
  check('decision', stands('The alpha lane is in place.') === true && stands('We do not run the alpha lane.') === false && stands('The beta lane is in place.') === false && stands('Nothing here.') === false, 'a cited line is judged to stand wrongly');
  const acks = E.chainAcks(done.receipt.head, [{ id: 'gamma', action: 'defer', note: 'n' }, { id: 'gamma', action: 'acknowledge', note: '' }], 'Ada', '');
  const v = E.verifyAcks(done.receipt.head, acks);
  check('decision', v.ok === true && v.count === 2 && acks[0].seq === 1 && acks[1].seq === 2, 'a good chain of acknowledgements does not verify');
  const forged = (edit) => { const a = copy(acks); const { hash, ...rest } = a[0]; edit(rest); a[0] = { ...rest, hash: Rc.link(done.receipt.head, rest) }; return a.slice(0, 1); };
  for (const [name, a] of [['type', forged((e) => { e.type = 'note'; })], ['number', forged((e) => { e.seq = 7; })], ['link', forged((e) => { e.prev = 'x'; })], ['action', forged((e) => { e.action = 'approve'; })], ['hash', [{ ...acks[0], hash: `0${acks[0].hash.slice(1)}` }]]]) {
    check('decision', E.verifyAcks(done.receipt.head, a).ok === false, `an acknowledgement with a wrong ${name} verifies`);
  }
  const pack = E.packOf({ set, org: who, bundle: run.bundle, receipt: done.receipt, results: run.results, acks: acks.slice(0, 1) });
  const good = E.verifyPack(pack, done.receipt, run.bundle);
  check('decision', good.ok === true && good.checks.length === 8 && String(good.checks[0].detail).includes('entries'), 'a good pack does not verify');
  check('decision', E.verifyPack(pack, done.receipt).checks.length === 7, 'without the files the read-back is still claimed');
  check('decision', pack.regime.hash === E.rowsHash(set.rows.slice(0, 3)), 'the pack names other obligations than it was run against');
  for (const [name, p] of [['format', { ...pack, format: 'x' }], ['head', { ...pack, receiptHead: 'x' }], ['brief', { ...pack, protocolHash: 'x' }], ['missing obligation', { ...pack, obligations: pack.obligations.slice(0, 2) }]]) {
    check('decision', E.verifyPack(p, done.receipt, run.bundle).ok === false, `a pack with a wrong ${name} verifies`);
  }
  const otherBundle = R.buildBundle([R.readDoc('c.txt', te.encode('Orbit Works\nnothing'))]);
  check('decision', E.verifyPack(pack, done.receipt, otherBundle).ok === false, 'a pack verifies against other files');
}

export default { PROBE, DENIALS, STRICT_LINES, STRICT_FILES, WORD_BODY, WORD_LINES, WORD_DEFLATED, bytesOf, read, battery, recordChecks, strictChecks, decisionChecks, wordChecks, adviceFor };
