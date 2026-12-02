import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs, loadChips, parseStream, searchUrl, smallSize, CONSENT, main, INSTALL } from './run.mjs';

test('parseArgs reads --proxy, --chips, --out and --runs (default 2)', () => {
  assert.deepEqual(parseArgs(['--proxy', 'https://prev--m--r--o.of1.live/', '--chips', 'c.json', '--out', 'qa']),
    { proxy: 'https://prev--m--r--o.of1.live', chips: 'c.json', out: 'qa', runs: 2, parallel: 3 });
  assert.equal(parseArgs(['--proxy', 'p', '--chips', 'c', '--out', 'o', '--runs', '1']).runs, 1);
  assert.throws(() => parseArgs(['--proxy', 'p']), /Usage/);
  assert.throws(() => parseArgs(['--proxy', 'p', '--chips', 'c', '--out', 'o', '--runs', '0']), /--runs/);
});

test('loadChips takes the suggestions list, the portal search area, or a previous results.json', () => {
  const list = [{ label: 'A', query: 'qa' }, { label: 'B', query: 'qb' }];
  assert.deepEqual(loadChips(list), list);
  assert.deepEqual(loadChips({ areas: { search: { suggestions: list } } }), list);
  assert.deepEqual(loadChips({ suggestions: list }), list);
  assert.deepEqual(loadChips([{ n: 1, label: 'A', query: 'qa', sections: [] }]), [{ label: 'A', query: 'qa' }]);
  assert.deepEqual(loadChips([{ query: 'only' }]), [{ label: 'only', query: 'only' }]);
  assert.throws(() => loadChips({}), /no chips/);
});

test('parseStream takes the template of the done event and the debug details, ignoring bad lines', () => {
  const ndjson = [
    JSON.stringify({ type: 'section', html: '<div></div>' }),
    'not json',
    JSON.stringify({ type: 'debug', debug: { slotResolution: { dropped: 1 }, strict: true, candidates: ['t'], pickedBy: 'llm', traceId: 'x1', other: 'big' } }),
    JSON.stringify({ type: 'done', template: 'templates/budget-1' }),
  ].join('\n');
  assert.deepEqual(parseStream(ndjson), { template: 'budget-1', debug: { slotResolution: { dropped: 1 }, strict: true, candidates: ['t'], pickedBy: 'llm', generationId: 'x1' } });
  assert.deepEqual(parseStream(''), { template: '', debug: {} });
});

test('searchUrl opens /of1 in the US region', () => {
  assert.equal(searchUrl('https://prev--m--r--o.of1.live'), 'https://prev--m--r--o.of1.live/of1?of1-region=us');
});

test('CONSENT matches the usual accept buttons only', () => {
  for (const t of ['Accept All', 'accept', 'I agree', 'Allow all', 'Agree']) assert.match(t, CONSENT);
  for (const t of ['Reject All', 'Manage Preferences', 'Accept all and continue reading this long text']) assert.doesNotMatch(t, CONSENT);
});

test('smallSize fits the longest side in 1600 pixels and never enlarges', () => {
  assert.deepEqual(smallSize(1440, 2250), { width: 1024, height: 1600 });
  assert.deepEqual(smallSize(1440, 900), { width: 1440, height: 900 });
  assert.deepEqual(smallSize(3200, 1000, 800), { width: 800, height: 250 });
});

test('main exits 2 with the install command when Playwright is missing', async () => {
  let err = '';
  const code = await main(['--proxy', 'p', '--chips', 'c', '--out', 'o'], { loadPlaywright: async () => null, stderr: { write: (s) => { err += s; } } });
  assert.equal(code, 2);
  assert.match(err, /npm i -D playwright && npx playwright install chromium/);
  assert.match(INSTALL, /npm i -D playwright && npx playwright install chromium/);
});

test('main uses a CommonJS Playwright (chromium under default) and records a failed chip per run', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-run-'));
  fs.writeFileSync(path.join(dir, 'chips.json'), JSON.stringify([{ label: 'A', query: 'qa' }]));
  let closed = false;
  const browser = { newPage: async () => { throw new Error('no page\nstack'); }, close: async () => { closed = true; } };
  const code = await main(['--proxy', 'https://p', '--chips', path.join(dir, 'chips.json'), '--out', dir, '--runs', '2'], {
    loadPlaywright: async () => ({ default: { chromium: { launch: async () => browser } } }),
    stdout: { write: () => {} },
  });
  assert.equal(code, 0);
  assert.equal(closed, true);
  for (const k of [1, 2]) {
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, `run-${k}`, 'results.json'), 'utf8')), [{ n: 1, label: 'A', query: 'qa', error: 'no page\nstack' }]);
  }
});
