#!/usr/bin/env node
// What the approved pages say, to check generated answers against.
//
// From each page's `.plain.html`: the h1 and every label/value row (a block row of exactly two
// short cells, on a block with at least two such rows), e.g. a details block `Price | 5000.0`.
//
// CLI: node truth.mjs --base <aem.page base> --pages <pages.json> --out <truth.json>
//   pages.json: the portal `get_setup` area `pages` answer, its `list`, or an array of paths.

import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

/** True when two cell texts read as a label and its value. Also runs in the browser (run.mjs): keep it self-contained. */
export function isFactPair(label, value) {
  const l = String(label ?? '').replace(/\s+/g, ' ').trim();
  const v = String(value ?? '').replace(/\s+/g, ' ').trim();
  return Boolean(l) && Boolean(v) && l.split(' ').length <= 4 && l.length <= 40 && v.length <= 80;
}

function childDivs(html) {
  const out = [];
  let depth = 0;
  let start = -1;
  let attrs = '';
  for (const m of String(html).matchAll(/<div\b([^>]*)>|<\/div\s*>/gi)) {
    if (m[0].startsWith('</')) {
      depth -= 1;
      if (depth === 0 && start >= 0) out.push({ attrs, inner: html.slice(start, m.index) });
      continue;
    }
    if (depth === 0) { start = m.index + m[0].length; attrs = m[1] || ''; }
    depth += 1;
  }
  return out;
}

const decode = (s) => s.replace(/&nbsp;/g, ' ').replace(/&#x26;|&#38;|&amp;/gi, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;|&#x27;/gi, "'");
const text = (h) => decode(String(h).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const isPlainCell = (h) => !/<(picture|img|a|ul|ol|table|h[1-6])\b/i.test(h) && (String(h).match(/<p\b/gi) || []).length <= 1;

function blocks(html) {
  const out = [];
  const walk = (inner) => childDivs(inner).forEach((d) => {
    if (/\bclass\s*=\s*"[^"]+"/i.test(d.attrs)) out.push(d.inner);
    else walk(d.inner);
  });
  walk(html);
  return out;
}

/** { path, title, facts } of one page's `.plain.html`. */
export function pageTruth(path, html) {
  const title = text(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] ?? '');
  const facts = {};
  for (const block of blocks(html)) {
    const pairs = childDivs(block).map((row) => childDivs(row.inner).map((c) => c.inner))
      .filter((cells) => cells.length === 2 && cells.every(isPlainCell) && isFactPair(text(cells[0]), text(cells[1])))
      .map(([l, v]) => [text(l), text(v)]);
    if (pairs.length < 2) continue;
    for (const [l, v] of pairs) if (!(l in facts)) facts[l] = v;
  }
  return { path, title, facts };
}

/** Page paths from the portal pages area, its list, or an array of paths, URLs or { path }. */
export function pagePaths(input) {
  const list = Array.isArray(input) ? input : input?.areas?.pages?.list ?? input?.list ?? [];
  return list.map((p) => (typeof p === 'string' ? p : p?.path)).filter(Boolean)
    .map((p) => p.replace(/^https?:\/\/[^/]+/, '').replace(/(.)\/$/, '$1'));
}

/** Fetches every page and returns { pages: [{ path, title, facts }], missing: [{ path, status }] }. */
export async function buildTruth({ base, paths, fetchImpl = globalThis.fetch }) {
  const root = String(base).replace(/\/+$/, '');
  const pages = [];
  const missing = [];
  for (const path of paths) {
    const url = `${root}${path === '/' ? '/index' : path}.plain.html`;
    let res;
    try { res = await fetchImpl(url); } catch (e) { missing.push({ path, status: String(e.message) }); continue; }
    if (!res.ok) { missing.push({ path, status: res.status }); continue; }
    pages.push(pageTruth(path, await res.text()));
  }
  return { pages, missing };
}

async function main(argv) {
  const opt = (n) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : undefined; };
  if (!opt('base') || !opt('pages') || !opt('out')) {
    process.stderr.write('Usage: truth.mjs --base <aem.page base> --pages <pages.json> --out <truth.json>\n');
    return 2;
  }
  const truth = await buildTruth({ base: opt('base'), paths: pagePaths(JSON.parse(fs.readFileSync(opt('pages'), 'utf8'))) });
  fs.writeFileSync(opt('out'), `${JSON.stringify(truth, null, 1)}\n`);
  process.stdout.write(`${truth.pages.length} pages, ${truth.pages.filter((p) => Object.keys(p.facts).length).length} with facts, ${truth.missing.length} missing\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2));
