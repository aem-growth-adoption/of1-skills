#!/usr/bin/env node
// Asks every suggestion chip on the site's /of1 search page through a real browser and records
// what the answer shows, for check.mjs and a visual review.
//
// CLI: node run.mjs --proxy <prev-- proxy host> --chips <chips.json> --out <dir> [--runs 2] [--parallel 3]
//   chips.json: portal `areas.search.suggestions` ([{ label, query }]), the `get_setup` search
//   answer, or a previous results.json. Writes per run <dir>/run-<k>/NN.jpg (full page), s-NN.jpg
//   (longest side 1600 px, for the visual review) and results.json.
// Needs Playwright (from the plugin or the current directory); exits 2 with the install command.

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { isFactPair } from './truth.mjs';

export const INSTALL = 'npm i -D playwright && npx playwright install chromium';
const ANSWER_TIMEOUT = 90000;
const SMALL_MAX = 1600;
// A consent banner covers the answer in every screenshot: accept it when one shows.
export const CONSENT = /^\s*(accept( all)?|i agree|agree|allow all)\s*$/i;

export function parseArgs(argv) {
  const opt = (n) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : undefined; };
  if (!opt('proxy') || !opt('chips') || !opt('out')) throw new Error('Usage: run.mjs --proxy <host> --chips <chips.json> --out <dir> [--runs 2] [--parallel 3]');
  const runs = Number(opt('runs') ?? 2);
  const parallel = Number(opt('parallel') ?? 3);
  if (!Number.isInteger(runs) || runs < 1) throw new Error('--runs must be a whole number >= 1');
  if (!Number.isInteger(parallel) || parallel < 1) throw new Error('--parallel must be a whole number >= 1');
  return { proxy: opt('proxy').replace(/\/+$/, ''), chips: opt('chips'), out: opt('out'), runs, parallel };
}

export function loadChips(json) {
  const list = Array.isArray(json) ? json : json?.areas?.search?.suggestions ?? json?.suggestions ?? [];
  const chips = list.filter((c) => c?.query).map((c) => ({ label: c.label || c.query, query: c.query }));
  if (!chips.length) throw new Error('no chips: expected [{ label, query }]');
  return chips;
}

export function parseStream(ndjson) {
  const events = String(ndjson || '').split('\n').map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  const done = events.find((e) => e.type === 'done') || {};
  const d = events.find((e) => e.type === 'debug')?.debug;
  const debug = d ? {
    slotResolution: d.slotResolution, strict: d.strict, candidates: d.candidates, pickedBy: d.pickedBy, generationId: d.generationId || d.traceId || d.id,
  } : {};
  return { template: String(done.template || '').replace(/^templates\//, ''), debug };
}

export const searchUrl = (proxy) => `${proxy}/of1?of1-region=us`;

/** Size with the longest side at most `max` pixels, never enlarged. */
export function smallSize(width, height, max = SMALL_MAX) {
  const f = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * f), height: Math.round(height * f) };
}

// s-NN.jpg next to NN.jpg: the copy a reviewer reads (a full-size page costs too much to read).
async function writeSmall(browser, file) {
  const page = await browser.newPage();
  try {
    await page.setContent(`<img src="data:image/jpeg;base64,${fs.readFileSync(file).toString('base64')}">`);
    const nat = await page.$eval('img', (i) => ({ w: i.naturalWidth, h: i.naturalHeight }));
    const { width, height } = smallSize(nat.w, nat.h);
    await page.setViewportSize({ width, height });
    await page.addStyleTag({ content: `body{margin:0}img{display:block;width:${width}px;height:${height}px}` });
    await page.screenshot({ path: path.join(path.dirname(file), `s-${path.basename(file)}`), type: 'jpeg', quality: 70 });
  } finally {
    await page.close();
  }
}

// Runs in the page. Self-contained: `isFactPair` is passed in as source.
function extractSections(factPair) {
  const txt = (e) => (e?.textContent || '').replace(/\s+/g, ' ').trim();
  const INLINE = /^(SPAN|STRONG|EM|B|I|BR|SMALL|SUP|SUB|U|CODE|ABBR|TIME)$/;
  const cell = (e) => e.tagName !== 'P' && e.tagName !== 'A' && !/^H\d$/.test(e.tagName)
    && [...e.querySelectorAll('*')].every((c) => INLINE.test(c.tagName) || c.tagName === 'P')
    && e.querySelectorAll('p').length <= 1;
  const factRows = (root) => {
    const rows = [];
    for (const el of root.querySelectorAll('*')) {
      if (rows.some((r) => r.el.contains(el)) || el.closest('a')) continue;
      const kids = [...el.children];
      if (kids.length !== 2 || !kids.every(cell)) continue;
      const [label, value] = kids.map(txt);
      if (factPair(label, value)) rows.push({ el, label, value });
    }
    return rows.length >= 2 ? rows.map(({ label, value }) => ({ label, value })) : [];
  };
  const cards = (block) => {
    if (!/card/i.test(block.dataset.blockName || block.className)) return [];
    const items = [...block.querySelectorAll('li, .cards-item')].filter((li, _, all) => !all.some((o) => o !== li && o.contains(li)));
    return items.map((c) => ({ title: txt(c.querySelector('h2, h3, h4, h5, strong, [class*="title"]')) || txt(c).slice(0, 60), img: !!c.querySelector('img') }));
  };
  return [...document.querySelectorAll('main .generated-section')].map((s) => {
    const block = s.querySelector('.block') || s;
    return {
      block: block.dataset?.blockName || '',
      classes: block.classList ? [...block.classList].filter((c) => c !== 'block').join(' ') : '',
      headings: [...s.querySelectorAll('h1, h2, h3, h4')].map(txt),
      paragraphs: [...s.querySelectorAll('p')].map(txt).filter(Boolean),
      links: [...s.querySelectorAll('a[href]')].map((a) => ({ text: txt(a), href: a.getAttribute('href') })),
      images: [...s.querySelectorAll('img')].map((i) => ({
        src: i.currentSrc || i.src, alt: i.alt, ok: i.complete && i.naturalWidth > 0, w: Math.round(i.getBoundingClientRect().width), h: Math.round(i.getBoundingClientRect().height),
      })),
      facts: factRows(s),
      cards: cards(block),
    };
  });
}

async function ask(browser, url, chip, n, dir) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    let stream = Promise.resolve('');
    page.on('response', (r) => { if (new URL(r.url()).pathname.endsWith('/api/generate')) stream = r.text().catch(() => ''); });
    await page.goto(url, { waitUntil: 'networkidle' });
    const consent = page.getByRole('button', { name: CONSENT }).first();
    if (await consent.isVisible().catch(() => false)) {
      await consent.click().catch(() => {});
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.waitForSelector('.of1-input', { timeout: 30000 });
    }
    await page.fill('.of1-input', chip.query);
    const t0 = Date.now();
    await page.press('.of1-input', 'Enter');
    await page.waitForSelector('.generative-suggestions .suggestion-btn', { timeout: ANSWER_TIMEOUT });
    const ms = Date.now() - t0;
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => { setTimeout(r, 150); }); }
      window.scrollTo(0, 0);
    });
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(1500);
    const sections = await page.evaluate(`(${extractSections})(${isFactPair})`);
    const followUps = await page.$$eval('.generative-suggestions .suggestion-btn', (b) => b.map((x) => x.textContent.trim()));
    const shot = path.join(dir, `${String(n).padStart(2, '0')}.jpg`);
    await page.screenshot({ path: shot, fullPage: true, type: 'jpeg', quality: 70 });
    await writeSmall(browser, shot);
    return { n, ...chip, ms, ...parseStream(await stream), sections, followUps };
  } finally {
    await page.close();
  }
}

async function defaultLoadPlaywright() {
  try { return await import('playwright'); } catch { /* try the current directory */ }
  try {
    const p = createRequire(path.join(process.cwd(), 'noop.js')).resolve('playwright');
    return await import(pathToFileURL(p).href);
  } catch { return null; }
}

export async function main(argv, { loadPlaywright = defaultLoadPlaywright, stdout = process.stdout, stderr = process.stderr } = {}) {
  let args;
  try { args = parseArgs(argv); } catch (e) { stderr.write(`${e.message}\n`); return 2; }
  const loaded = await loadPlaywright();
  const pw = loaded?.chromium ? loaded : loaded?.default;
  if (!pw?.chromium) {
    stderr.write(`Playwright is missing. Install it in the plugin root (or the current directory):\n  ${INSTALL}\n`);
    return 2;
  }
  const chips = loadChips(JSON.parse(fs.readFileSync(args.chips, 'utf8')));
  const browser = await pw.chromium.launch();
  try {
    for (let k = 1; k <= args.runs; k += 1) {
      const dir = path.join(args.out, `run-${k}`);
      fs.mkdirSync(dir, { recursive: true });
      stdout.write(`run ${k}/${args.runs}: ${chips.length} chips -> ${dir}\n`);
      const queue = chips.map((c, i) => [i + 1, c]);
      const results = [];
      await Promise.all(Array.from({ length: Math.min(args.parallel, chips.length) }, async () => {
        while (queue.length) {
          const [n, chip] = queue.shift();
          try {
            const r = await ask(browser, searchUrl(args.proxy), chip, n, dir);
            results.push(r);
            stdout.write(`  ${n}. ${chip.label}: ${r.sections.length} sections, ${r.template || '?'}, ${r.ms} ms\n`);
          } catch (e) {
            results.push({ n, ...chip, error: e.message });
            stdout.write(`  ${n}. ${chip.label}: FAILED ${e.message.split('\n')[0]}\n`);
          }
        }
      }));
      results.sort((a, b) => a.n - b.n);
      fs.writeFileSync(path.join(dir, 'results.json'), `${JSON.stringify(results, null, 1)}\n`);
    }
  } finally {
    await browser.close();
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2));
