const { test } = require('node:test');
const assert = require('node:assert/strict');
const helpers = import('../src/evidence-citations.js');
test('saved inline IDs resolve to numbered real cards, deduplicating structured citations', async () => {
  const { evidenceCitations } = await helpers;
  const a = { id: 17914677066923 }, b = { id: 17914677066926 };
  const result = evidenceCitations('Day 1 (evidence: 17914677066923, 17914677066926).', [String(a.id), a.id], new Map([[a.id, a], [b.id, b]]));
  assert.deepEqual(result.cards, [a, b]);
  assert.deepEqual(result.parts.filter(p => p.id).map(p => p.number), [1, 2]);
  assert.equal(result.parts[0].text, 'Day 1 (evidence: ');
});
test('missing citations do not point to another card or expose internal IDs', async () => {
  const { evidenceCitations } = await helpers;
  const result = evidenceCitations('Evidence: 17914677066923', ['missing'], new Map());
  assert.equal(result.cards.length, 0);
  assert.equal(result.parts.at(-1).text, '[reference unavailable]');
});

test('large quantities in prose are preserved when they are not citations', async () => {
  const { evidenceCitations } = await helpers;
  const result = evidenceCitations('Population: 10000000000 cells at 20 C.', [], new Map());
  assert.equal(result.parts.map(p => p.text).join(''), 'Population: 10000000000 cells at 20 C.');
});
