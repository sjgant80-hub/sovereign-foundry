// the command line: a spec in, a product out, or why not, with its exit code
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { root } from '../scripts/cubes.mjs';
import { small } from './fixture.mjs';

const dir = mkdtempSync(join(tmpdir(), 'foundry-cli-'));
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const cli = (...args) => {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  return spawnSync(process.execPath, [join(root(), 'scripts/foundry.mjs'), ...args], { encoding: 'utf8', env });
};
const spec = join(dir, 'spec.json');
writeFileSync(spec, JSON.stringify(small()));

test('a good spec is built, written and checked byte for byte', () => {
  const out = join(dir, 'out');
  const made = cli(spec, '--out', out);
  assert.equal(made.status, 0);
  assert.match(made.stdout, /pass  The spec is complete: 11 of 11/);
  assert.match(made.stdout, /PRODUCT  Kitchen Check · index\.html [0-9a-f]{16} · receipt [0-9a-f]{16}/);
  assert.ok(existsSync(join(out, 'index.html')) && existsSync(join(out, 'receipt.json')));
  const same = cli('--check', join(out, 'index.html'), spec, '--quiet');
  assert.equal(same.status, 0);
  assert.match(same.stdout, /byte-identical/);
  assert.ok(!same.stdout.includes('pass  '));
  writeFileSync(join(dir, 'other.html'), `${readFileSync(join(out, 'index.html'), 'utf8')} `);
  const different = cli(spec, '--quiet', '--check', join(dir, 'other.html'));
  assert.equal(different.status, 1);
  assert.match(different.stdout, /DIFFERENT/);
});

test('a spec that cannot be built is refused with each reason', () => {
  const s = small();
  s.obligations[0].ref = '';
  s.obligations[1].ask = '';
  const bad = join(dir, 'bad.json');
  writeFileSync(bad, JSON.stringify(s));
  const out = cli(bad);
  assert.equal(out.status, 1);
  assert.match(out.stdout, /NO PRODUCT\. 2 things stand in the way:/);
  assert.match(out.stdout, /\[contract\] cleaning: obligation cleaning has no ref — write the ref/);
  const one = small();
  one.obligations[0].ref = '';
  writeFileSync(bad, JSON.stringify(one));
  assert.match(cli(bad).stdout, /NO PRODUCT\. 1 thing stands in the way:/);
});

test('with no spec, the usage is printed', () => {
  const out = cli('--quiet');
  assert.equal(out.status, 2);
  assert.match(out.stdout, /usage: node scripts\/foundry\.mjs/);
});

test('bringing the command line in as a module runs nothing', () => {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const code = `const m = await import(${JSON.stringify(pathToFileURL(join(root(), 'scripts/foundry.mjs')).href)}); console.log(typeof m.build);`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', env });
  assert.deepEqual([r.status, r.stdout.trim()], [0, 'function']);
});
