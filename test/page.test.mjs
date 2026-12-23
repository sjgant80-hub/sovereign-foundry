// the Foundry's own page: the committed files are exactly what the builder writes, and its figures follow the build
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { foundryHtml, sideFiles } from '../foundry/page.mjs';
import { CREDITS } from '../product/page.mjs';
import { pageChecks } from '../src/assemble.mjs';
import * as standard from '../vendor/house/standard.mjs';
import { build } from '../scripts/foundry.mjs';
import { closure, root } from '../scripts/cubes.mjs';
import { assets } from '../scripts/assets.mjs';
import { small, files } from './fixture.mjs';

test('the committed page and its side files are what the builder writes', () => {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, [join(root(), 'scripts/make-page.mjs'), '--check'], { encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /checked 9 files/);
});

test('the page passes the same page gate its products do', () => {
  const html = readFileSync(join(root(), 'index.html'), 'utf8');
  assert.deepEqual(pageChecks(html, standard).filter((c) => !c.ok), []);
  for (const c of CREDITS) assert.ok(html.split(c).length > 2, 'each credit appears in the footer and the about text');
  // the page that was here before stays reachable from the new one
  assert.ok(html.includes('<a href="system/">The Unified System</a>'));
});

test('the proof rows follow the build: the reworded line is red below the bar, gold at it, absent with no lines', async () => {
  const made = await build(small());
  const built = (paraphrase) => ({ sha256: made.sha256, receipt: made.receipt.head, mint: { ...made.mint, paraphrase } });
  const page = (paraphrase) => foundryHtml({
    cubes: files(), modules: closure(root(), ['foundry/boot.mjs']), assets: assets(root()), css: '', record: { slug: 'k', url: 'https://example.org/k/', sha256: made.sha256, receipt: '' },
    specs: { procurement: small(), 'site-risk': small() }, built: { procurement: built(paraphrase), 'site-risk': built(paraphrase) }, vendor: JSON.parse(readFileSync(join(root(), 'vendor/VENDOR.json'), 'utf8')),
  });
  assert.match(page({ total: 10, caught: 7 }), /class="srow red"><span class="d">R[\s\S]{0,400}7 of 10[\s\S]{0,200}<span class="tag rd">red</);
  assert.match(page({ total: 10, caught: 8 }), /class="srow gold"><span class="d">R[\s\S]{0,400}<span class="tag gd">measured</);
  assert.ok(!page({ total: 0, caught: 0 }).includes('<b>Reworded evidence</b>'));
  const html = page({ total: 1, caught: 1 });
  assert.match(html, /<div class="n">122\/122<\/div>/);
  assert.match(html, /<span class="d">G8<\/span><span class="nm"><b>The house ship gate<\/b>[\s\S]{0,200}11 of 11/);
});

test('the offline copy of the Foundry handles only its own folder', () => {
  const out = sideFiles({ sha: 'a'.repeat(64), checked: '2026-12-23' });
  assert.match(out['sw.js'], /const CACHE = 'sovereign-foundry-aaaaaaaaaaaa';/);
  assert.match(out['sw.js'], /if \(e\.request\.method !== 'GET' \|\| !e\.request\.url\.startsWith\(self\.registration\.scope\)\) return;/);
  assert.match(out['sw.js'], /k\.startsWith\('sovereign-foundry-'\) && k !== CACHE/);
  assert.match(out['sw.js'], /\.then\(\(m\) => m \|\| caches\.match\('\.\/index\.html'\)\)/);
  assert.equal(Object.keys(out).length, 8);
});
