import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAnswer, checkResults, parsePrice, budgetOf } from './check.mjs';

const truth = {
  pages: [
    { path: '/trips/bali', title: 'Bali Surf Camp', facts: { Difficulty: 'Beginner', Price: '5000.0', 'Trip Length': '6 Days' } },
    { path: '/trips/napa', title: 'Napa Wine Tasting', facts: { Difficulty: 'Beginner', Price: '$152.59' } },
    { path: '/trips/tahoe', title: 'Tahoe Skiing', facts: { Difficulty: 'Intermediate', Price: '$1,000' } },
    { path: '/trips/camp', title: 'Riverside Camping', facts: { Price: '500.0' } },
    { path: '/about', title: 'About', facts: {} },
  ],
};

const section = (over = {}) => ({ block: 'teaser', classes: 'teaser', headings: [], paragraphs: [], links: [], images: [], facts: [], cards: [], ...over });
const link = (href) => ({ text: '', href });
const img = (src, ok = true) => ({ src, alt: '', ok });
const answer = (sections, over = {}) => ({ n: 1, label: 'L', query: 'Tell me about Bali', template: 'deep-dive-1', sections, followUps: [], debug: { slotResolution: { dropped: 0 } }, ...over });
const issues = (a) => checkAnswer(a, truth).issues;

test('a clean answer has no issue', () => {
  assert.deepEqual(issues(answer([section({ links: [link('/trips/bali')], images: [img('https://p/trips/media_1a.jpg')] })])), []);
});

test('a failed run is reported as the only issue', () => {
  assert.deepEqual(issues({ n: 2, label: 'X', query: 'q', error: 'Timeout 60000ms exceeded.\nstack' }), ['failed: Timeout 60000ms exceeded.']);
});

test('blocks dropped by OF1 are reported', () => {
  assert.deepEqual(issues(answer([section()], { debug: { slotResolution: { dropped: 2 } } })), ['2 block(s) dropped by OF1']);
});

test('broken images and the same image twice (any host, any query) are reported', () => {
  const a = answer([
    section({ images: [img('https://p/m/media_1a.jpg?width=750'), img('https://p/m/media_1b.jpg', false)] }),
    section({ block: 'cards', images: [img('https://other/m/media_1a.jpg?width=2000')] }),
  ]);
  assert.deepEqual(issues(a), ['broken image in section 0: /m/media_1b.jpg', 'same image 2x: /m/media_1a.jpg']);
});

test('text-only cards are reported per section', () => {
  const a = answer([section({ block: 'cards', cards: [{ title: 'A', img: true }, { title: 'B', img: false }, { title: 'C', img: false }] })]);
  assert.deepEqual(issues(a), ['2 text-only card(s) in section 0: B, C']);
});

test('the same page linked in two blocks is reported', () => {
  const a = answer([section({ links: [link('/trips/bali')] }), section({ block: 'cards', links: [link('https://host/trips/bali/'), link('/trips/napa')] })]);
  assert.deepEqual(issues(a), ['same page in sections 0, 1: Bali Surf Camp']);
});

test('a page repeated in a comparison query is fine', () => {
  const a = answer([section({ links: [link('/trips/bali')] }), section({ links: [link('/trips/bali')] })], { query: 'Compare Bali vs Napa' });
  assert.deepEqual(issues(a), []);
});

test('a facts block right after its item may link it again', () => {
  const facts = [{ label: 'Difficulty', value: 'Beginner' }, { label: 'Price', value: '$5,000' }];
  const a = answer([section({ links: [link('/trips/bali')] }), section({ block: 'details', facts, links: [link('/trips/bali')] })]);
  assert.deepEqual(issues(a), []);
});

test('fact rows that differ from the linked page are reported; prices compare as numbers', () => {
  const facts = [{ label: 'Difficulty', value: 'Advanced' }, { label: 'Price', value: '$5,000' }, { label: 'trip length', value: '6 days' }, { label: 'Group Size', value: '8' }];
  const a = answer([section({ links: [link('/trips/bali')] }), section({ block: 'details', facts })]);
  assert.deepEqual(issues(a), ['facts in section 1: Difficulty for Bali Surf Camp shows "Advanced", page says "Beginner"']);
});

test('a price fact that differs is reported', () => {
  const facts = [{ label: 'Price', value: '$4,900' }, { label: 'Difficulty', value: 'Beginner' }];
  const a = answer([section({ block: 'details', facts, links: [link('/trips/bali')] })]);
  assert.deepEqual(issues(a), ['facts in section 0: Price for Bali Surf Camp shows "$4,900", page says "5000.0"']);
});

test('fact rows with no linked page here or just above are reported', () => {
  const facts = [{ label: 'Price', value: '$1' }, { label: 'Difficulty', value: 'Beginner' }];
  assert.deepEqual(issues(answer([section({ block: 'details', facts })])), ['facts in section 0 not tied to a linked page']);
});

test('"under $N" flags linked items priced N or more and matching items not shown', () => {
  const a = answer([section({ block: 'cards', links: [link('/trips/napa'), link('/trips/tahoe'), link('/trips/bali')] })], { query: 'Adventures under $1,000' });
  assert.deepEqual(issues(a), [
    'over budget (under $1000): Tahoe Skiing $1000',
    'over budget (under $1000): Bali Surf Camp $5000',
    'not shown although under $1000: Riverside Camping $500',
  ]);
});

test('"under $500" excludes an item priced exactly 500', () => {
  const a = answer([section({ links: [link('/trips/napa')] })], { query: 'Short trips under $500' });
  assert.deepEqual(issues(a), []);
});

test('parsePrice reads authored and displayed prices', () => {
  assert.equal(parsePrice('5000.0'), 5000);
  assert.equal(parsePrice('$5,000'), 5000);
  assert.equal(parsePrice('From $1,250.50 per person'), 1250.5);
  assert.equal(parsePrice('Free'), null);
});

test('budgetOf reads "under $N" and "under N"', () => {
  assert.equal(budgetOf('Adventures under $1000'), 1000);
  assert.equal(budgetOf('trips Under $1,000?'), 1000);
  assert.equal(budgetOf('trips under 500 dollars'), 500);
  assert.equal(budgetOf('Show me ski trips'), null);
});

test('checkResults keeps chip order and summarizes blocks and stats', () => {
  const a = answer([section({ block: 'cards', cards: [{ title: 'A', img: true }] }), section()], { n: 3, ms: 3000, followUps: ['x'] });
  const [r] = checkResults([a], truth);
  assert.deepEqual(r, { n: 3, label: 'L', query: 'Tell me about Bali', template: 'deep-dive-1', blocks: 'cards(1) + teaser', stats: { dropped: 0, ms: 3000 }, followUps: ['x'], issues: [] });
});
