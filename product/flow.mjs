// flow.mjs — the console's decisions, apart from the screen: how a file is named, what an export holds, and what a loaded
// export proves. Pure.
//   freeName(names, name)    → the name, or the name with a number, so two files never share one
//   folderName(s)            → a safe folder name for a supplier;  folders(names) → one each, never shared
//   exportFiles(input)       → { path: text | bytes } of the export ZIP
//   sortHeld(held)           → { packs, receipts, records } from whatever files were loaded to verify
//   checkExport(engine, set, held) → [{ name, ok, checks, readBack } | { name, problem }], or [] with nothing to check
//   loadedPages(bids, from)  → [{ where, text }]: the pages of one company's files, as the record names and checks them
//   provedLines({ bids, decisions, product, from }) → the lines one company's answers rest on, for the record
//       bids: [{ n, name, docs, results }]   decisions: Map of `${n}:${obligation}` → { action }
import { canonical } from '../vendor/kernels/defensible/src/protocol.mjs';

const td = new TextDecoder();
const parse = (bytes) => { try { return JSON.parse(td.decode(bytes)); } catch { return null; } };

export function freeName(names, name) {
  let out = name, k = 2;
  while (names.includes(out)) out = `${name.replace(/(\.[^.]*)?$/, '')} (${k++})${(name.match(/\.[^.]*$/) || [''])[0]}`;
  return out;
}

export const folderName = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'supplier';

export function folders(names) {
  const out = [];
  for (const n of names) {
    const base = folderName(n);
    let k = base, i = 2;
    while (out.includes(k)) k = `${base}-${i++}`;
    out.push(k);
  }
  return out;
}

export function exportFiles({ name, specSha, summary, questions, made }) {
  const files = { 'assessment-summary.html': summary, 'questions.csv': questions };
  for (const m of made) {
    files[`packs/${m.s}.pack.json`] = `${JSON.stringify(m.pack, null, 2)}\n`;
    files[`packs/${m.s}.receipt.json`] = `${JSON.stringify(m.receipt, null, 2)}\n`;
    for (const f of m.files) files[`files/${m.s}/${f.name}`] = f.bytes;
  }
  files['README.txt'] = `${name}: export\nOpen the product, choose "Verify an export", and load this ZIP.\nEvery quoted line reads back from the files here.\nMint: spec ${specSha}\n`;
  return files;
}

const OURS = /(^|\/)(README\.txt|questions\.csv|assessment-summary\.html)$/;

export function sortHeld(held) {
  const packs = [], receipts = [], records = [];
  for (const f of held) {
    const j = /\.json$/i.test(f.name) ? parse(f.bytes) : null;
    if (j && j.format === 'sovereign-compliance-pack/1') packs.push({ name: f.name, json: j });
    else if (j && j.format === 'defensible-receipt/1') receipts.push({ name: f.name, json: j });
    else if (j && Array.isArray(j) && j.every((e) => e && e.pack && e.receipt)) {
      for (const [i, e] of j.entries()) { packs.push({ name: `${f.name} #${i + 1}`, json: e.pack }); receipts.push({ name: `${f.name} #${i + 1}`, json: e.receipt }); }
    } else if (!OURS.test(f.name)) records.push(f);
  }
  return { packs, receipts, records };
}

// the pack's own labels, held to the receipt: the names the brief was run for, and the files it was run on
function labels(pack, receipt, bundle) {
  try {
    const who = pack.organisation, brief = receipt.protocol.brief;
    const named = canonical(who.identifiers) === canonical(brief.entities) && brief.matter.startsWith(`${who.name || 'Your organisation'} — `);
    const list = (docs) => canonical(docs.map((d) => [d.name, d.sha256]));
    const filed = pack.bundle.hash === receipt.bundle.hash && (!bundle || list(pack.bundle.files) === list(bundle.docs));
    return [{ name: 'the pack names the organisation the brief was run for', ok: named }, { name: 'the pack lists the files the receipt was run on', ok: filed }];
  } catch { return [{ name: 'the pack and the receipt name their organisation and files', ok: false }]; }
}

export function checkExport(engine, set, held) {
  const { E, R } = engine;
  const { packs, receipts, records } = sortHeld(held);
  if (!packs.length || !receipts.length) return [];
  const rows = set.rows.filter((x) => x.evidence.anchors.length > 0);
  return packs.map((p) => {
    const r = receipts.find((x) => x.json.head === p.json.receiptHead);
    if (!r) return { name: p.name, problem: 'no receipt here has its head' };
    // the records of this pack's folder, and any loose file loaded with it
    const folder = (p.name.match(/^packs\/(.*)\.pack\.json$/) || [])[1];
    const mine = records.filter((f) => !f.name.includes('/') || f.name.startsWith(`files/${folder}/`));
    const bundle = mine.length ? R.buildBundle(mine.map((f) => R.readDoc(f.name.split('/').pop(), f.bytes))) : null;
    const v = E.verifyPack(p.json, r.json, bundle);
    const checks = [...v.checks, ...labels(p.json, r.json, bundle), { name: 'the pack was run against these obligations', ok: p.json.regime?.hash === E.rowsHash(rows) }];
    return { name: p.json.organisation?.name || p.name, ok: checks.every((c) => c.ok), checks, readBack: bundle !== null };
  });
}

const whereOf = (file, page) => `${file}, page ${page}`;
export const loadedPages = (bids, from) => bids.filter((b) => b.name === from).flatMap((b) => b.docs.flatMap((d) => d.pages.map((p) => ({ where: whereOf(d.name, p.n), text: p.lines.join('\n') }))));

// only evidence is proved, and an answer a person overturned or referred on is not
const TAKEN_BACK = new Set(['overturn', 'defer']);
export function provedLines({ bids, decisions, product, from }) {
  return bids.filter((b) => b.name === from).flatMap((b) => {
    const pages = new Map(loadedPages([b], from).map((p) => [p.where, p.text]));
    const stands = b.results.filter((r) => r.status === 'evidenced' && !TAKEN_BACK.has(decisions.get(`${b.n}:${r.id}`)?.action));
    return stands.flatMap((r) => r.cites.map((c) => {
      const where = whereOf(c.name, c.page);
      return { product, about: `${b.name}: ${r.ref} ${r.title}`, says: 'is evidenced by the line', quote: c.text, source: pages.get(where), where };
    }));
  });
}

export default { freeName, folderName, folders, exportFiles, sortHeld, checkExport, loadedPages, provedLines };
