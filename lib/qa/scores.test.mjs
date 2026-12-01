import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeRound, readRounds, appendRound, compareRounds } from './scores.mjs';

test('makeRound takes an object or an array of { label, score } and averages to two decimals', () => {
  const date = '2026-12-01T10:00:00.000Z';
  assert.deepEqual(makeRound({ scores: [{ label: 'A', score: 4 }, { label: 'B', score: 3 }, { label: 'C', score: 4 }], date, ref: 'main', note: 'n' }),
    { date, ref: 'main', scores: { A: 4, B: 3, C: 4 }, average: 3.67, note: 'n' });
  assert.equal(makeRound({ scores: { A: 4.5, B: 3 }, date }).average, 3.75);
});

test('makeRound refuses scores outside 1-5 and an empty round', () => {
  assert.throws(() => makeRound({ scores: { A: 6 } }), /A: score must be 1-5/);
  assert.throws(() => makeRound({ scores: {} }), /no scores/);
});

test('appendRound adds one JSON line and readRounds reads them back; a missing file is no rounds', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'qa-scores-')), '.of1', 'qa', 'scores.jsonl');
  assert.deepEqual(readRounds(file), []);
  const a = makeRound({ scores: { A: 3 }, date: 'd1' });
  const b = makeRound({ scores: { A: 4 }, date: 'd2' });
  appendRound(file, a);
  appendRound(file, b);
  assert.equal(fs.readFileSync(file, 'utf8').trim().split('\n').length, 2);
  assert.deepEqual(readRounds(file), [a, b]);
});

test('compareRounds shows previous and new per chip, new and dropped chips, and the averages', () => {
  const prev = makeRound({ scores: { A: 3, B: 4, Old: 2 }, date: 'd1' });
  const cur = makeRound({ scores: { A: 4, B: 4, New: 5 }, date: 'd2' });
  assert.equal(compareRounds(prev, cur), [
    '| chip | previous | new | change |',
    '| --- | --- | --- | --- |',
    '| A | 3 | 4 | +1 |',
    '| B | 4 | 4 | 0 |',
    '| New | - | 5 | new |',
    '| Old | 2 | - | gone |',
    '',
    'Average: 3.0 -> 4.3 (+1.3)',
  ].join('\n'));
});

test('compareRounds without a previous round lists the scores and the average', () => {
  assert.equal(compareRounds(null, makeRound({ scores: { A: 4 }, date: 'd' })), [
    '| chip | previous | new | change |',
    '| --- | --- | --- | --- |',
    '| A | - | 4 | new |',
    '',
    'Average: 4.0 (first round)',
  ].join('\n'));
});
