#!/usr/bin/env node
// Automatic findings on generated search answers (results.json from run.mjs) against what the
// approved pages say (truth.json from truth.mjs). Site-agnostic: an item is an approved page an
// answer links to; facts are label/value rows.
//
// CLI: node check.mjs <run dir> --truth <truth.json>
//   writes <run dir>/report.json and prints the issues per answer.

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const COMPARISON = /\bcompare\b|\bvs\.?(?=\s|$)|\bversus\b/i;
const PRICE_LABEL = /price|cost|fee/i;

const pagePath = (href) => {
  const p = String(href || '').replace(/^https?:\/\/[^/]+/, '').replace(/[?#].*$/, '');
  return p.length > 1 ? p.replace(/\/+$/, '') : p;
};
const imageKey = (src) => pagePath(src);
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
const money = (n) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;

/** First number in a price as authored ("5000.0") or displayed ("$5,000"), else null. */
export function parsePrice(value) {
  const m = /\d[\d,]*(?:\.\d+)?/.exec(String(value ?? ''));
  return m ? Number(m[0].replace(/,/g, '')) : null;
}

/** N in "under $N" / "under N", else null. */
export function budgetOf(query) {
  const m = /\bunder\s+\$?\s*(\d[\d,]*(?:\.\d+)?)/i.exec(String(query ?? ''));
  return m ? Number(m[1].replace(/,/g, '')) : null;
}

function priceOf(page) {
  const facts = page?.facts || {};
  const key = Object.keys(facts).find((k) => /^price$/i.test(k)) ?? Object.keys(facts).find((k) => PRICE_LABEL.test(k));
  return key === undefined ? null : parsePrice(facts[key]);
}

function sameFact(label, shown, truthValue) {
  if (PRICE_LABEL.test(label)) {
    const a = parsePrice(shown);
    const b = parsePrice(truthValue);
    if (a !== null && b !== null) return Math.abs(a - b) < 0.005;
  }
  return norm(shown).replace(/[.\s]+$/, '') === norm(truthValue).replace(/[.\s]+$/, '');
}

/** { n, label, query, template, blocks, stats, followUps, issues } for one answer. */
export function checkAnswer(r, truth) {
  const pages = truth?.pages || [];
  const byPath = new Map(pages.map((p) => [pagePath(p.path), p]));
  if (r.error) return { n: r.n, label: r.label, query: r.query, issues: [`failed: ${String(r.error).split('\n')[0]}`] };
  const sections = r.sections || [];
  const issues = [];

  const dropped = r.debug?.slotResolution?.dropped || 0;
  if (dropped > 0) issues.push(`${dropped} block(s) dropped by OF1`);

  const images = sections.flatMap((s, i) => (s.images || []).map((im) => ({ ...im, i })));
  images.filter((im) => !im.ok).forEach((im) => issues.push(`broken image in section ${im.i}: ${imageKey(im.src)}`));
  const counts = new Map();
  images.forEach((im) => counts.set(imageKey(im.src), (counts.get(imageKey(im.src)) || 0) + 1));
  for (const [k, c] of counts) if (c > 1) issues.push(`same image ${c}x: ${k}`);

  sections.forEach((s, i) => {
    const bare = (s.cards || []).filter((c) => !c.img);
    if (bare.length) issues.push(`${bare.length} text-only card(s) in section ${i}: ${bare.map((c) => c.title).join(', ')}`);
  });

  const linked = sections.map((s) => [...new Set((s.links || []).map((l) => pagePath(l.href)).filter((p) => byPath.has(p)))]);
  const isFacts = (i) => (sections[i]?.facts || []).length >= 2;
  if (!COMPARISON.test(r.query || '')) {
    const where = new Map();
    linked.forEach((ps, i) => ps.forEach((p) => where.set(p, [...(where.get(p) || []), i])));
    for (const [p, idx] of where) {
      const counted = idx.filter((i, k) => !(k > 0 && i === idx[k - 1] + 1 && isFacts(i)));
      if (counted.length > 1) issues.push(`same page in sections ${idx.join(', ')}: ${byPath.get(p).title || p}`);
    }
  }

  sections.forEach((s, i) => {
    if (!isFacts(i)) return;
    const p = linked[i][0] ?? linked[i - 1]?.[0];
    if (!p) { issues.push(`facts in section ${i} not tied to a linked page`); return; }
    const page = byPath.get(p);
    const truthFacts = Object.entries(page.facts || {});
    for (const { label, value } of s.facts) {
      const t = truthFacts.find(([k]) => norm(k) === norm(label));
      if (t && !sameFact(label, value, t[1])) issues.push(`facts in section ${i}: ${label} for ${page.title || p} shows "${value}", page says "${t[1]}"`);
    }
  });

  const budget = budgetOf(r.query);
  if (budget !== null) {
    const shown = [...new Set(linked.flat())];
    for (const p of shown) {
      const price = priceOf(byPath.get(p));
      if (price !== null && price >= budget) issues.push(`over budget (under ${money(budget)}): ${byPath.get(p).title || p} ${money(price)}`);
    }
    for (const page of pages) {
      const price = priceOf(page);
      if (price !== null && price < budget && !shown.includes(pagePath(page.path))) issues.push(`not shown although under ${money(budget)}: ${page.title || page.path} ${money(price)}`);
    }
  }

  return {
    n: r.n,
    label: r.label,
    query: r.query,
    template: r.template,
    blocks: sections.map((s) => s.block + ((s.cards || []).length ? `(${s.cards.length})` : '')).join(' + '),
    stats: { ...(r.debug?.slotResolution || {}), ms: r.ms },
    followUps: r.followUps || [],
    issues,
  };
}

export function checkResults(results, truth) {
  return [...results].sort((a, b) => a.n - b.n).map((r) => checkAnswer(r, truth));
}

export function formatReport(report) {
  return report.map((x) => [
    `${x.n}. ${x.label}  [${x.template ?? '-'}]  ${x.blocks ?? ''}`,
    ...(x.issues.length ? x.issues.map((s) => `   ISSUE: ${s}`) : ['   no automatic issue']),
  ].join('\n')).join('\n');
}

function main(argv) {
  const dir = argv.find((a) => !a.startsWith('--'));
  const ti = argv.indexOf('--truth');
  if (!dir || ti < 0) { process.stderr.write('Usage: check.mjs <run dir> --truth <truth.json>\n'); return 2; }
  const results = JSON.parse(fs.readFileSync(path.join(dir, 'results.json'), 'utf8'));
  const report = checkResults(results, JSON.parse(fs.readFileSync(argv[ti + 1], 'utf8')));
  fs.writeFileSync(path.join(dir, 'report.json'), `${JSON.stringify(report, null, 1)}\n`);
  const n = report.reduce((s, x) => s + x.issues.length, 0);
  process.stdout.write(`${formatReport(report)}\n${n} issue(s) in ${report.filter((x) => x.issues.length).length}/${report.length} answers\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
