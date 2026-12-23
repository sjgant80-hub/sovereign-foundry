// the editor's decisions, apart from its screen
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shape, sentences, nextId, toBase64, targetOf } from '../foundry/helpers.mjs';

test('the editor\'s decisions: shape, sentences, ids, base64 and where a problem sits', () => {
  const s = shape({ obligations: [null, { cite: 5 }], proof: { bids: [{}] }, groups: 'x' });
  assert.deepEqual([s.groups, s.obligations[0].anchors, s.obligations[1].cite, s.proof.bids[0].supplier], [[], [], {}, []]);
  assert.equal(shape(null).limits.length, 0);
  assert.deepEqual(sentences('The operator must keep records. Short one. Each record must be kept for six years.'), ['The operator must keep records.', 'Each record must be kept for six years.']);
  assert.deepEqual(sentences(`${'x'.repeat(401)}.`), []);
  assert.equal(sentences(`${'y'.repeat(23)}.`).length, 1);
  assert.equal(sentences(`${'y'.repeat(22)}.`).length, 0);
  assert.equal(sentences(`${'z'.repeat(399)}.`).length, 1);
  assert.equal(nextId([], 'o'), 'o1');
  assert.equal(nextId([{ id: 'o2' }], 'o'), 'o3');
  const bytes = new Uint8Array(70000).map((_, i) => i % 251);
  assert.equal(toBase64(bytes), Buffer.from(bytes).toString('base64'));
  assert.deepEqual(targetOf('obligations[2].ref'), { kind: 'obligation', index: 2 });
  assert.deepEqual(targetOf('sources[1].url'), { kind: 'source', index: 1 });
  assert.deepEqual(targetOf('proof.bids[0].expect'), { kind: 'bid', index: 0 });
  assert.deepEqual(targetOf('proof.paraphrases[0]'), { kind: 'reworded' });
  assert.deepEqual(targetOf('proof.bids'), { kind: 'samples' });
  assert.deepEqual(targetOf('groups'), { kind: 'groups' });
  assert.deepEqual(targetOf('sources'), { kind: 'sources' });
  assert.deepEqual(targetOf('obligations'), { kind: 'obligations' });
  for (const w of ['roles', 'limits', 'start']) assert.deepEqual(targetOf(w), { kind: 'people' });
  assert.deepEqual(targetOf('name'), { kind: 'product' });
});
