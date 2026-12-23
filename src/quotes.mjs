// quotes.mjs — is a quoted obligation really in the words of its source? The same finder sovereign-law verifies its
// citations with: quotes and dashes unified, ligatures and soft hyphens folded, whitespace collapsed, case ignored, and a
// word broken across two lines joined again. A quote with an added, dropped or changed word is not found.
//   norm(s)             → the text folded for matching
//   holds(text, quote)  → true when the folded quote appears in the folded text
// Pure and total.
export const norm = (s) => String(s ?? '')
  .replace(/[\u2018\u2019\u201a\u201b\u2032`\u00b4]/g, "'").replace(/[\u201c\u201d\u201e\u201f\u2033]/g, '"')
  .replace(/[\u2010-\u2015\u2212]/g, '-').replace(/[\u00ad\u200b-\u200d\ufeff]/g, '')
  .replace(/\ufb01/g, 'fi').replace(/\ufb02/g, 'fl').replace(/\ufb00/g, 'ff').replace(/\ufb03/g, 'ffi').replace(/\ufb04/g, 'ffl')
  .replace(/-\s*\n\s*/g, '-').replace(/\s+/g, ' ').trim().toLowerCase();

export function holds(text, quote) {
  const q = norm(quote);
  if (!q) return false;
  const raw = String(text ?? ''), t = norm(raw), joined = norm(raw.replace(/(\w)-[ \t]*\r?\n\s*(\w)/g, '$1$2'));
  return t.includes(q) || joined.includes(q) || t.replace(/- /g, '').includes(q.replace(/- /g, '')) || t.replace(/(\w)- (\w)/g, '$1$2').includes(q);
}

export default { norm, holds };
