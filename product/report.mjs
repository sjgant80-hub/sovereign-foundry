// report.mjs — what a person takes away: the scores, the questions to ask and the assessment summary, as text. Pure.
//   scoresOf(results, set, weights)  → { groups: [{ id, name, evidenced, total }], evidenced, total, weighted }  (weighted 0..1 or null)
//   questionsCsv(rows)               → CSV (cells that a spreadsheet would run as a formula are made plain text)
//   summaryHtml(input)               → a self-contained, printable assessment summary
const str = (x) => (typeof x === 'string' ? x : x == null ? '' : String(x));
const arr = (x) => (Array.isArray(x) ? x : []);
export const esc = (s) => str(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const WORD = { evidenced: 'Evidenced', refused: 'Refused', 'to-a-person': 'For a person' };

export function scoresOf(results, set, weights) {
  const of = new Map(arr(results).map((r) => [r.id, r]));
  const groups = arr(set?.regimes).map((g) => {
    const rows = arr(set?.rows).filter((r) => r.regime === g.id);
    return { id: g.id, name: g.name, total: rows.length, evidenced: rows.filter((r) => of.get(r.id)?.status === 'evidenced').length };
  }).filter((g) => g.total > 0);
  let sum = 0, at = 0;
  for (const g of groups) {
    const w = Math.max(0, Number(weights?.[g.id] ?? 1));
    if (!Number.isFinite(w)) continue;
    sum += w * (g.evidenced / g.total);
    at += w;
  }
  return { groups, evidenced: groups.reduce((n, g) => n + g.evidenced, 0), total: groups.reduce((n, g) => n + g.total, 0), weighted: at > 0 ? sum / at : null };
}

// a spreadsheet runs a cell that starts with = + - @ or a tab: the apostrophe makes it text
const cell = (v) => {
  let s = str(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function questionsCsv(rows) {
  const head = ['Supplier', 'Reference', 'Obligation', 'Answer', 'Question to ask'];
  return `${[head, ...arr(rows).map((r) => [r.supplier, r.ref, r.title, WORD[r.status] || r.status, r.question])].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}

export function summaryHtml({ spec, set, bids, reviewer, at, weights }) {
  const rows = arr(set?.rows), byRow = new Map(arr(spec?.obligations).map((o) => [o.id, o]));
  const who = esc(spec?.subject?.who || 'organisation');
  const sheet = arr(bids).map((b) => {
    const s = scoresOf(b.results, set, weights), of = new Map(arr(b.results).map((r) => [r.id, r]));
    const items = rows.map((r) => {
      const x = of.get(r.id), o = byRow.get(r.id);
      const d = arr(b.decisions?.[r.id] ? [b.decisions[r.id]] : []);
      const lines = arr(x?.cites).map((c) => `<li><q>${esc(c.text)}</q><br><small>${esc(c.name)} · page ${c.page} · line ${c.from}${c.to !== c.from ? `–${c.to}` : ''}</small></li>`).join('');
      const doubts = arr(x?.doubts).map((c) => `<li class="doubt"><q>${esc(c.text)}</q><br><small>${esc(c.name)} · page ${c.page} · line ${c.from} · for a person</small></li>`).join('');
      return `<tr><td><b>${esc(r.title)}</b><br><small>${esc(r.ref)}</small></td><td>${esc(WORD[x?.status] || 'not run')}</td><td>${lines || doubts ? `<ul>${lines}${doubts}</ul>` : `No line found. Ask: ${esc(o?.ask || '')}`}${d.map((e) => `<p><small>Reviewer: ${esc(e.action)}${e.note ? ` · ${esc(e.note)}` : ''}</small></p>`).join('')}</td></tr>`;
    }).join('');
    const groups = s.groups.map((g) => `${esc(g.name)} ${g.evidenced}/${g.total}`).join(' · ');
    return `<h2>${esc(b.name)}</h2><p>${s.evidenced} of ${s.total} obligations evidenced${s.weighted === null ? '' : ` · weighted ${Math.round(100 * s.weighted)}%`}<br><small>${groups}</small></p><table><thead><tr><th>Obligation</th><th>Answer</th><th>The words relied on</th></tr></thead><tbody>${items}</tbody></table><p><small>Receipt ${esc(b.head || 'not exported')}</small></p>`;
  }).join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Assessment summary · ${esc(spec?.name)}</title>
<style>body{font:14px/1.5 system-ui,sans-serif;margin:28px;color:#111}h1{font-size:22px}h2{font-size:18px;margin-top:30px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:7px 9px;vertical-align:top;text-align:left}ul{margin:0;padding-left:16px}small{color:#555}.doubt{color:#8a5a00}</style></head>
<body><h1>Assessment summary: ${esc(spec?.name)}</h1>
<p>Reviewer: ${esc(reviewer || 'not signed')} · ${esc(at || '')}<br>Each answer is a quoted line from a ${who}'s own records, or a refusal. The product quotes; a person decides.</p>
${sheet}
<p><small>Obligations read from their sources on ${esc(spec?.checked || '')}. Every quoted line reads back from the files named in the receipt by hash.</small></p>
</body></html>
`;
}

export default { esc, WORD, scoresOf, questionsCsv, summaryHtml };
