#!/usr/bin/env node
// verify-cites.mjs — every quoted line of the shipped specs, looked for word for word in its source as published today.
//   node scripts/verify-cites.mjs            read each source once and write data/cites.json
// Official pages are read as they are served to any client; EU law is read from the Publications Office's own machine
// interface (CELLAR), which serves the text of an act by its CELEX number. A quote counts only when every word is there.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { root } from './cubes.mjs';
import { holds } from '../src/quotes.mjs';
import { quotesOf } from '../src/spec.mjs';

const AGENT = 'sovereign-foundry-cite-check/1.0';
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…', pound: '£', sect: '§' };
const textOf = (html) => String(html)
  .replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|head|noscript)\b[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(parseInt(e[1] === 'x' || e[1] === 'X' ? e.slice(2) : e.slice(1), e[1] === 'x' || e[1] === 'X' ? 16 : 10)) : ENT[e.toLowerCase()] ?? m));

// an ELI address of an EU act, as the CELEX number the Publications Office serves it by
export function cellarOf(url) {
  const m = String(url).match(/^https:\/\/eur-lex\.europa\.eu\/eli\/(reg|dir)\/(\d{4})\/(\d+)\/oj$/);
  return m ? `https://publications.europa.eu/resource/celex/3${m[2]}${m[1] === 'reg' ? 'R' : 'L'}${m[3].padStart(4, '0')}` : null;
}

async function read(url) {
  const via = cellarOf(url);
  const headers = via ? { 'user-agent': AGENT, accept: 'application/xhtml+xml, text/html;q=0.9', 'accept-language': 'eng' } : { 'user-agent': AGENT, accept: 'text/html' };
  try {
    const r = await fetch(via || url, { headers, redirect: 'follow', signal: AbortSignal.timeout(90000) });
    if (!r.ok) return { ok: false, why: `HTTP ${r.status}`, read: via || url };
    const bytes = new Uint8Array(await r.arrayBuffer());
    const text = textOf(new TextDecoder().decode(bytes));
    return { ok: text.length > 500, why: text.length > 500 ? '' : 'the page holds no text', read: via || url, text, sha256: createHash('sha256').update(bytes).digest('hex') };
  } catch (e) { return { ok: false, why: e.message, read: via || url }; }
}

async function main() {
  const base = root();
  const pages = new Map(), items = {};
  let missing = 0, total = 0;
  for (const name of ['procurement', 'site-risk']) {
    const spec = JSON.parse(readFileSync(join(base, `specs/${name}.json`), 'utf8'));
    for (const o of spec.obligations) {
      const url = o.cite.url;
      if (!pages.has(url)) pages.set(url, await read(url));
      const page = pages.get(url);
      const quotes = quotesOf(o.cite);
      const found = page.ok && quotes.every((q) => holds(page.text, q));
      total++;
      if (!found) missing++;
      items[`${name}/${o.id}`] = { url, read: page.read, found, quotes, ...(page.ok ? { sha256: page.sha256 } : { why: page.why }) };
      console.log(`${found ? 'found' : page.ok ? 'NOT FOUND' : `NOT READ (${page.why})`}  ${name}/${o.id}  ${url}`);
    }
  }
  mkdirSync(join(base, 'data'), { recursive: true });
  writeFileSync(join(base, 'data/cites.json'), `${JSON.stringify({ format: 'cites/1', at: new Date().toISOString().slice(0, 10), note: 'Each quoted line of the shipped specs, checked against its source as read on that date: found only when every quoted phrase is in the text.', items }, null, 1)}\n`);
  console.log(`\n${total - missing} of ${total} found word for word, from ${pages.size} sources`);
  return missing ? 1 : 0;
}

process.exit(await main());
