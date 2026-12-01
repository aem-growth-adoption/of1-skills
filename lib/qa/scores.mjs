#!/usr/bin/env node
// Answer-quality score history: one JSON line per review round in <site repo>/.of1/qa/scores.jsonl.
//
// CLI: node scores.mjs --file <scores.jsonl> --scores <scores.json> [--ref <ref>] [--note <text>]
//   scores.json: { "<chip label>": 1-5 } or [{ "label", "score" }]. Appends the round and
//   prints the comparison with the previous round.

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const round2 = (n) => Math.round(n * 100) / 100;
const signed = (n) => (n > 0 ? `+${n}` : String(n));

export function makeRound({ scores, date = new Date().toISOString(), ref, note }) {
  const entries = Array.isArray(scores) ? scores.map((s) => [s.label, s.score]) : Object.entries(scores || {});
  if (!entries.length) throw new Error('no scores');
  for (const [label, s] of entries) if (!(typeof s === 'number' && s >= 1 && s <= 5)) throw new Error(`${label}: score must be 1-5`);
  const average = round2(entries.reduce((t, [, s]) => t + s, 0) / entries.length);
  return { date, ...(ref ? { ref } : {}), scores: Object.fromEntries(entries), average, ...(note ? { note } : {}) };
}

export function readRounds(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
}

export function appendRound(file, round) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `${JSON.stringify(round)}\n`);
}

export function compareRounds(prev, cur) {
  const before = prev?.scores || {};
  const rows = Object.entries(cur.scores).map(([label, s]) => (label in before
    ? `| ${label} | ${before[label]} | ${s} | ${signed(round2(s - before[label]))} |`
    : `| ${label} | - | ${s} | new |`));
  for (const [label, s] of Object.entries(before)) if (!(label in cur.scores)) rows.push(`| ${label} | ${s} | - | gone |`);
  const avg = prev
    ? `Average: ${prev.average.toFixed(1)} -> ${cur.average.toFixed(1)} (${signed(round2(cur.average - prev.average).toFixed(1))})`
    : `Average: ${cur.average.toFixed(1)} (first round)`;
  return ['| chip | previous | new | change |', '| --- | --- | --- | --- |', ...rows, '', avg].join('\n');
}

function main(argv) {
  const opt = (n) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : undefined; };
  if (!opt('file') || !opt('scores')) {
    process.stderr.write('Usage: scores.mjs --file <scores.jsonl> --scores <scores.json> [--ref <ref>] [--note <text>]\n');
    return 2;
  }
  const prev = readRounds(opt('file')).at(-1) ?? null;
  const round = makeRound({ scores: JSON.parse(fs.readFileSync(opt('scores'), 'utf8')), ref: opt('ref'), note: opt('note') });
  appendRound(opt('file'), round);
  process.stdout.write(`${compareRounds(prev, round)}\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
