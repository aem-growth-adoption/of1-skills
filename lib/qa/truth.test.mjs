import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pageTruth, isFactPair, pagePaths, buildTruth } from './truth.mjs';

const fixture = readFileSync(new URL('../fixtures/qa/trip.plain.html', import.meta.url), 'utf8');

test('pageTruth reads the h1 and the label/value rows of a block', () => {
  assert.deepEqual(pageTruth('/us/en/adventures/bali-surf-camp', fixture), {
    path: '/us/en/adventures/bali-surf-camp',
    title: 'Bali Surf Camp',
    facts: {
      Activity: 'Surfing',
      'Adventure Type': 'Overnight Trip',
      'Trip Length': '6 Days',
      'Group Size': '6',
      Difficulty: 'Beginner',
      Price: '5000.0',
    },
  });
});

test('pageTruth ignores rows whose value is long text, a picture or several paragraphs (tabs, cards)', () => {
  const html = `<div><h1>Kit</h1><div class="tabs"><div><div>Overview</div><div><p>One.</p><p>Two.</p></div></div><div><div>Gear</div><div><p>Boards.</p><p>Wax.</p></div></div></div>
  <div class="cards"><div><div><picture><img src="./a.jpg"></picture></div><div>Card</div></div><div><div><picture><img src="./b.jpg"></picture></div><div>Card</div></div></div></div>`;
  assert.deepEqual(pageTruth('/kit', html).facts, {});
});

test('pageTruth needs two label/value rows in a block, not one', () => {
  const html = '<div><h1>One</h1><div class="note"><div><div>Price</div><div>$5,000</div></div></div></div>';
  assert.deepEqual(pageTruth('/one', html).facts, {});
});

test('pageTruth decodes entities and keeps the first value of a repeated label', () => {
  const html = '<div><h1>Caf&#x26;e &amp; Co</h1><div class="specs"><div><div>Price</div><div>$5,000</div></div><div><div>Length</div><div>2&nbsp;days</div></div><div><div>Price</div><div>$1</div></div></div></div>';
  assert.deepEqual(pageTruth('/c', html), { path: '/c', title: 'Caf&e & Co', facts: { Price: '$5,000', Length: '2 days' } });
});

test('isFactPair: short label of at most four words and a short value', () => {
  assert.equal(isFactPair('Trip Length', '6 Days'), true);
  assert.equal(isFactPair('', '6'), false);
  assert.equal(isFactPair('A label of five words', 'x'), false);
  assert.equal(isFactPair('Overview', 'x'.repeat(81)), false);
  assert.equal(isFactPair('Price', ''), false);
});

test('isFactPair runs from its source alone (it is sent to the browser)', () => {
  const copy = new Function(`return (${isFactPair})`)();
  assert.equal(copy('Price', '$5'), true);
  assert.equal(copy('A label of five words', 'x'), false);
});

test('pagePaths accepts the portal pages area, its list, or paths and {path} objects', () => {
  const list = ['/a', '/b'];
  assert.deepEqual(pagePaths({ areas: { pages: { list } } }), list);
  assert.deepEqual(pagePaths({ list }), list);
  assert.deepEqual(pagePaths(['/a', { path: '/b' }, 'https://x.aem.page/c/']), ['/a', '/b', '/c']);
});

test('buildTruth fetches <base><path>.plain.html (index for /) and skips pages that fail', async () => {
  const asked = [];
  const fetchImpl = async (url) => {
    asked.push(url);
    if (url.endsWith('/gone.plain.html')) return { ok: false, status: 404, text: async () => '' };
    return { ok: true, status: 200, text: async () => fixture };
  };
  const truth = await buildTruth({ base: 'https://main--r--o.aem.page/', paths: ['/', '/trip', '/gone'], fetchImpl });
  assert.deepEqual(asked, ['https://main--r--o.aem.page/index.plain.html', 'https://main--r--o.aem.page/trip.plain.html', 'https://main--r--o.aem.page/gone.plain.html']);
  assert.deepEqual(truth.pages.map((p) => p.path), ['/', '/trip']);
  assert.deepEqual(truth.missing, [{ path: '/gone', status: 404 }]);
});
