#!/usr/bin/env node
// make-page.mjs — writes the Foundry's page from the repository: the cubes as text, the Foundry's own modules, the shipped
// specs and the record of what the command line builds from them. It has no clock, so running it twice gives the same bytes.
//   node scripts/make-page.mjs            write index.html and its side files
//   node scripts/make-page.mjs --check    exit 1 if any committed file differs from what would be written (CI)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { build } from './foundry.mjs';
import { closure, root } from './cubes.mjs';
import { assets } from './assets.mjs';
import { PRODUCT_ENTRY, PRODUCT_TEXT, pageChecks } from '../src/assemble.mjs';
import { ENGINE } from '../src/engine.mjs';
import { sha256hex } from '../src/receipt.mjs';
import { foundryHtml, sideFiles } from '../foundry/page.mjs';
import * as standard from '../vendor/house/standard.mjs';

const base = root();
const read = (p) => readFileSync(join(base, p), 'utf8');
const check = process.argv.includes('--check');

const specs = { procurement: JSON.parse(read('specs/procurement.json')), 'site-risk': JSON.parse(read('specs/site-risk.json')) };
const built = {};
for (const [name, spec] of Object.entries(specs)) {
  const r = await build(spec);
  if (!r.ok) { console.log(`${name} did not build:`, r.refusals.slice(0, 5)); process.exit(1); }
  built[name] = { sha256: r.sha256, receipt: r.receipt.head, mint: r.mint };
}
const record = { slug: specs.procurement.slug, url: specs.procurement.url, sha256: built.procurement.sha256, receipt: built.procurement.receipt };
const cubes = closure(base, [PRODUCT_ENTRY, ...Object.values(ENGINE), ...PRODUCT_TEXT]);
const modules = Object.fromEntries(Object.entries(closure(base, ['foundry/boot.mjs'])).filter(([k]) => !(k in cubes)));
const html = foundryHtml({ cubes, modules, assets: assets(base), css: read('foundry/foundry.css'), specs, built, record, vendor: JSON.parse(read('vendor/VENDOR.json')) });

const bad = pageChecks(html, standard).filter((c) => !c.ok);
for (const c of bad) console.log(`page check failed: ${c.name}: ${c.why}`);

const files = { 'index.html': html, ...sideFiles({ sha: await sha256hex(html), checked: specs.procurement.checked }) };
let differ = 0;
for (const [name, data] of Object.entries(files)) {
  const path = join(base, name);
  if (check) { if (!existsSync(path) || readFileSync(path, 'utf8') !== data) { console.log(`differs: ${name}`); differ++; } }
  else writeFileSync(path, data);
}
console.log(`${check ? 'checked' : 'wrote'} ${Object.keys(files).length} files · index.html ${(Buffer.byteLength(html) / 1024).toFixed(0)} KB · sha-256 ${(await sha256hex(html)).slice(0, 16)} · procurement ${record.sha256.slice(0, 16)}`);
process.exit(bad.length || differ ? 1 : 0);
