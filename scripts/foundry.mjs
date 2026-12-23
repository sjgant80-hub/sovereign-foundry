#!/usr/bin/env node
// foundry.mjs — the Foundry at the command line: a spec in, a gated product out, or the reasons why not. The same files,
// in the same order, as the Foundry's page: the same spec gives the same bytes in both.
//   node scripts/foundry.mjs <spec.json> [--out <folder>] [--check <index.html>] [--quiet]
//     --out    write the product's files there
//     --check  build and compare with an existing product page: byte-identical or not
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { closure, root } from './cubes.mjs';
import { assets } from './assets.mjs';
import { makeUrl } from './node-urls.mjs';
import { assemble, PRODUCT_ENTRY, PRODUCT_TEXT } from '../src/assemble.mjs';
import { ENGINE } from '../src/engine.mjs';
import * as standard from '../vendor/house/standard.mjs';

export async function build(spec, opts = {}) {
  const base = root();
  const files = closure(base, [PRODUCT_ENTRY, ...Object.values(ENGINE), ...PRODUCT_TEXT]);
  return assemble({ spec, files, assets: assets(base), standard, makeUrl, onGate: opts.onGate, onStep: opts.onStep });
}

export function write(dir, files) {
  for (const [name, data] of Object.entries(files)) {
    const to = join(dir, name);
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, data);
  }
}

async function main(argv) {
  const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
  const specPath = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--out' && argv[i - 1] !== '--check');
  const quiet = argv.includes('--quiet');
  if (!specPath) { console.log('usage: node scripts/foundry.mjs <spec.json> [--out <folder>] [--check <index.html>]'); return 2; }
  const spec = JSON.parse(readFileSync(specPath, 'utf8'));
  const t = Date.now();
  const r = await build(spec, { onGate: (id, g) => { if (!quiet && g.status !== 'running') console.log(`${g.status === 'passed' ? 'pass' : 'FAIL'}  ${g.name}: ${g.passed} of ${g.total}`); } });
  if (!r.ok) {
    console.log(`\nNO PRODUCT. ${r.refusals.length} thing${r.refusals.length === 1 ? ' stands' : 's stand'} in the way:`);
    for (const x of r.refusals.slice(0, 40)) console.log(`  [${x.gate}]${x.obligation ? ` ${x.obligation}:` : ''} ${x.what}${x.fix ? ` — ${x.fix}` : ''}`);
    return 1;
  }
  console.log(`\nPRODUCT  ${spec.name} · index.html ${r.sha256.slice(0, 16)} · receipt ${r.receipt.head.slice(0, 16)} · ${((Date.now() - t) / 1000).toFixed(1)}s`);
  const out = flag('--out');
  if (out) { write(out, r.product.files); console.log(`written to ${out}: ${Object.keys(r.product.files).join(', ')}`); }
  const check = flag('--check');
  if (check) {
    const same = readFileSync(check, 'utf8') === r.product.files['index.html'];
    console.log(same ? 'CHECK  byte-identical to the page given' : 'CHECK  DIFFERENT from the page given');
    return same ? 0 : 1;
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(await main(process.argv.slice(2)));
