// the module loader: paths, order, cycles, and a changed module reloading everything that imports it
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { resolvePath, depsOf, order, rewrite, load, makeUrlFor } from '../src/loader.mjs';
import { closure, root } from '../scripts/cubes.mjs';

test('paths resolve from the importing file, and never above the top', () => {
  assert.equal(resolvePath('src/a.mjs', './b.mjs'), 'src/b.mjs');
  assert.equal(resolvePath('src/a.mjs', '../x/y.mjs'), 'x/y.mjs');
  assert.equal(resolvePath('src/a.mjs', './/./b.mjs'), 'src/b.mjs');
  assert.equal(resolvePath('src/a.mjs', '../../x.mjs'), null);
});

test('imports of every shape are found once each', () => {
  const src = "import a from './a.mjs';\nimport './b.mjs';\nexport * from \"../c.mjs\";\nconst d = await import('./d.mjs');\nimport e from 'node:fs';\nimport a2 from './a.mjs';\nimport up from '../../../up.mjs';";
  assert.deepEqual(depsOf('src/m.mjs', src), ['src/a.mjs', 'src/b.mjs', 'c.mjs', 'src/d.mjs']);
});

test('the one part of Node a cube asks for is answered by its vendored file, and no other part is', async () => {
  const src = "import { createHash } from 'node:crypto';\nimport fs from 'node:fs';\nimport './x.mjs';", shim = 'vendor/store/page/nodecrypto.mjs';
  assert.deepEqual(depsOf('a/m.mjs', src), [shim, 'a/x.mjs']);
  assert.equal(resolvePath('a/m.mjs', 'node:crypto'), shim);
  assert.equal(rewrite('a/m.mjs', src, new Map([[shim, 'u:c'], ['a/x.mjs', 'u:x']])), "import { createHash } from 'u:c';\nimport fs from 'node:fs';\nimport 'u:x';");
  // and it gives Node's own answer
  const { modules } = await load(closure(root(), [shim]), [shim], {});
  for (const t of ['', 'abc', 'é — 100% #1 ?', 'x'.repeat(5000)]) assert.equal(modules.get(shim).createHash('sha256').update(t).digest('hex'), createHash('sha256').update(t).digest('hex'));
});

test('dependencies come first; a circle and a missing file are named', () => {
  const files = { 'a.mjs': "import './b.mjs'; import './c.mjs';", 'b.mjs': "import './c.mjs';", 'c.mjs': '' };
  assert.deepEqual(order(files, ['a.mjs']), ['c.mjs', 'b.mjs', 'a.mjs']);
  assert.throws(() => order({ 'a.mjs': "import './b.mjs';", 'b.mjs': "import './a.mjs';" }, ['a.mjs']), /circle: a.mjs → b.mjs → a.mjs/);
  assert.throws(() => order({ 'a.mjs': "import './z.mjs';" }, ['a.mjs']), /no such module: z.mjs \(imported by a.mjs\)/);
  assert.throws(() => order({}, ['q.mjs']), /no such module: q.mjs$/);
  assert.throws(() => rewrite('a.mjs', "import './b.mjs';", new Map()), /was not loaded first/);
  assert.equal(rewrite('a.mjs', "import './b.mjs';", new Map([['b.mjs', 'u:b']])), "import 'u:b';");
});

test('a changed module reloads what imports it, and the rest is kept', async () => {
  const files = { 'v.mjs': 'export const v = 1;', 'mid.mjs': "export { v } from './v.mjs';", 'other.mjs': 'export const o = 1;', 'top.mjs': "import { v } from './mid.mjs'; import { o } from './other.mjs'; export const t = v + o;" };
  const first = await load(files, ['top.mjs'], {});
  assert.equal(first.modules.get('top.mjs').t, 2);
  const second = await load(files, ['top.mjs'], { overrides: { 'v.mjs': 'export const v = 10;' }, have: first.urls, revoke: true });
  assert.equal(second.modules.get('top.mjs').t, 11);
  assert.equal(second.urls.get('other.mjs'), first.urls.get('other.mjs'));
  assert.notEqual(second.urls.get('mid.mjs'), first.urls.get('mid.mjs'));
});

test('the real cube files load in order', () => {
  const files = closure(root(), ['src/engine.mjs']);
  const list = order(files, ['src/engine.mjs']);
  assert.equal(list[list.length - 1], 'src/engine.mjs');
  for (const [i, p] of list.entries()) for (const d of depsOf(p, files[p])) assert.ok(list.indexOf(d) < i, `${d} must come before ${p}`);
});

test('in a browser a module is loaded from a blob, elsewhere from its own text', async () => {
  globalThis.window = {};
  try {
    const url = makeUrlFor('export {}');
    assert.match(url, /^blob:/);
    URL.revokeObjectURL(url);
  } finally { delete globalThis.window; }
  assert.equal(makeUrlFor('export {}'), 'data:text/javascript;base64,ZXhwb3J0IHt9');
  // every character of the source survives the trip
  assert.equal((await import(makeUrlFor('export const s = "é — 100% #1 ?";'))).s, 'é — 100% #1 ?');
  // and where there is no Buffer the address is the same
  const want = makeUrlFor('export const t = "é";'), B = globalThis.Buffer;
  globalThis.Buffer = undefined;
  try { assert.equal(makeUrlFor('export const t = "é";'), want); } finally { globalThis.Buffer = B; }
});
