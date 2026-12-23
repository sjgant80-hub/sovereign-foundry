// a product's own gate, run again from the page it was written into, matches what was recorded when it was built
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rerun, recorded, agrees, allAgree } from '../product/rerun.mjs';
import { build } from '../scripts/foundry.mjs';
import { dataOf } from '../foundry/check.mjs';
import { makeUrl } from '../scripts/node-urls.mjs';
import { small } from './fixture.mjs';

const made = await build(small());
const html = made.product.files['index.html'];
const cubes = JSON.parse(html.match(/<script type="application\/json" id="cubes">([\s\S]*?)<\/script>/)[1]);
const data = dataOf(html);

test('the page\'s own cubes give the recorded counts', async () => {
  const notes = [], lengths = [];
  const results = await rerun(cubes, data.spec, (list, note) => { lengths.push(list.length); if (note) notes.push(note); }, { makeUrl });
  assert.deepEqual(results.map((r) => r.id), ['sources', 'proof', 'words', 'code', 'fuzz', 'integrity', 'reworded']);
  const built = recorded(data.mint);
  assert.equal(allAgree(built, results), true);
  assert.ok(results.every((r) => agrees(built, r)));
  const code = results.find((r) => r.id === 'code');
  assert.equal(code.total, code.passed);
  assert.equal(notes.at(-1), `planted bug ${code.total} of ${code.total}`);
  assert.ok(notes.every((n) => /^planted bug \d+ of \d+$/.test(n)));
  assert.equal(notes.length, Math.floor(code.total / 4) + (code.total % 4 ? 1 : 0));
  assert.deepEqual([...new Set(lengths)], [1, 2, 3, 4, 5, 6, 7]);
});

test('a result matches only the same counts under the same gate', () => {
  const built = recorded(data.mint);
  assert.equal(agrees(built, { id: 'proof', total: built.proof.total, passed: built.proof.passed }), true);
  assert.equal(agrees(built, { id: 'proof', total: built.proof.total, passed: built.proof.passed - 1 }), false);
  assert.equal(agrees(built, { id: 'proof', total: built.proof.total + 1, passed: built.proof.passed }), false);
  assert.equal(agrees(built, { id: 'ghost', total: 0, passed: 0 }), false);
  assert.equal(allAgree(built, []), false);
  assert.equal(allAgree(built, [{ id: 'proof', total: 1, passed: 1 }]), false);
  assert.deepEqual(built.reworded, { total: 1, passed: 0 });
});
