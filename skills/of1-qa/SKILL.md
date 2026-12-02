---
name: of1-qa
description: Use after setting up or changing Generative Search on a site (templates, suggestion chips, brand voice, approved pages, block CSS), or when asked how good the search answers are, whether a change made them better or worse, or to QA, score or review OF1 search answers.
---

# of1-qa

Asks every suggestion chip on the site's `/of1` page in a real browser, checks the answers automatically against the approved pages, has one subagent review the screenshots, and keeps a score history. Read-only on the site and the portal.

## Setup

- Plugin root: `$CLAUDE_PLUGIN_ROOT`, else two directories above this SKILL.md. Run the CLI as `node <plugin root>/lib/cli.mjs <command>` from the site repo; the QA tools are `node <plugin root>/lib/qa/<tool>.mjs` (each prints its usage when called without arguments).
- Portal tools are MCP tools, referred to by name suffix. Use the `of1-portal-token` server's tools when `OF1_PORTAL_TOKEN` is set, else the `of1-portal` server's.
- Autonomous mode: `OF1_AUTONOMOUS` is set to anything other than `0` or `false`, or the argument `autonomous` is given. Never ask questions then.
- If a portal tool returns unauthorized: interactive, tell the person to sign in (`/mcp` in Claude Code) and stop; autonomous, stop with `OF1_PORTAL_TOKEN missing or invalid`.
- Optional inputs: `ref` (a branch delivered for review; default `main`), `note` (what changed since the last round, for the history).

## Steps

1. **Identity.** Run `identity` (with `--ref <ref>` when given). `<proxy>` is `hosts.proxyPreview`, `<base>` is `hosts.page`.
2. **Round directory.** `<round>` is `.of1/qa/<YYYY-MM-DD-HHMM>/` in the site repo (local time). If `.hlxignore` does not already ignore it (a line `.of1/` or `.*`), add a line `.of1/` (every committed file is served otherwise). Nothing under `.of1/` is committed by this skill.
3. **Inputs from the portal (Preview, what `<proxy>` serves).** `get_setup` { site, state: "preview", area: "search" }: write `areas.search.suggestions` to `<round>/chips.json`. If there are none, report `skipped: no chips` and stop. `get_setup` { site, state: "preview", area: "pages" }: write the answer to `<round>/pages.json`.
4. **Truth.** `node <plugin root>/lib/qa/truth.mjs --base <base> --pages <round>/pages.json --out <round>/truth.json`: each approved page's title and label/value facts.
5. **Run.** `node <plugin root>/lib/qa/run.mjs --proxy <proxy> --chips <round>/chips.json --out <round> --runs 2`. It writes `<round>/run-<k>/NN.jpg`, `s-NN.jpg` (downscaled, longest side 1600 px) and `results.json`; NN is the chip number. Exit code 2 with an install command: Playwright is missing. Interactive: ask, then run the printed command in the plugin root. Autonomous: run it. Then run again. A chip that fails in both runs is a finding (no answer).
6. **Check.** For each run: `node <plugin root>/lib/qa/check.mjs <round>/run-<k> --truth <round>/truth.json` (writes `report.json`). A finding in both runs is real; a finding in one run only is answer variance: mention it, do not act on it alone.
7. **Visual review.** One subagent for the round, on the last run's `s-NN.jpg` (never the full-size `NN.jpg`). Copy the prompt in `<plugin root>/lib/qa/review.md` and fill it: `<run dir>` = `<round>/run-<last>`, `<round dir>` = `<round>`, site description (from `stardust/current/PRODUCT.md` or the home page), the previous round's scores (last line of `.of1/qa/scores.jsonl`, else "none, first round"), what changed (`note`, else the changes made since that round, else "nothing, first round"), and the site's known issues (from earlier rounds' `review.md` or `docs/of1-integration.md`, else "none known"). Ask it for nothing else. Keep its full answer as `<round>/review.md`. Without a subagent tool: autonomous, skip this step and say `visual review skipped: no subagent`; interactive, do the review yourself with the same prompt. Skipped review: no step 8.
8. **Scores.** Write the review's final JSON line (`{ "<chip label>": <1-5> }`) to `<round>/scores.json`, then `node <plugin root>/lib/qa/scores.mjs --file .of1/qa/scores.jsonl --scores <round>/scores.json --ref <ref, default main>` plus `--note "<note>"` when a note was given. It appends the round and prints the comparison with the previous one.

## Reading the results

- Answers vary between runs, about ±0.2 on the average. Compare the averages of 2 runs; do not chase a single answer.
- Search reads the **published** pages through Content AI, re-crawled nightly. A fix to a page shows in answers only after it is published and the next crawl ran; a template, chip or brand-voice change shows once it is in the portal Preview.
- Automatic findings, what they usually mean:

| Finding | Usual lever |
| --- | --- |
| `block(s) dropped by OF1` | TEMPLATE: a block the model could not fill (`template-slots.mjs`), or too few matching items |
| `broken image`, `same image` | SITE (missing or shared images on the pages) or TEMPLATE (sample image left in) |
| `text-only card(s)` | SITE: pages without an image |
| `same page in sections` | TEMPLATE: instructions ("never an item already shown above") |
| `facts in section … shows` | OF1 when the page is right; SITE when the page is wrong or not yet re-crawled |
| `over budget`, `not shown although under` | TEMPLATE (budget instruction, `maxItems`) or OF1 |

## Report

- Average score (and the previous one), with the round directory.
- Per chip: `n | label | previous | new | top issue` (from the review, plus the automatic findings seen in both runs).
- Top levers from the review, each labelled TEMPLATE, SITE, CONFIG or OF1, with the chips each lifts. Fix TEMPLATE and CONFIG levers through `of1-search` (its `templates.md`); SITE levers belong to the site team; OF1 levers go to the OF1 team.
- `visual review skipped` when step 7 was skipped; then the report has the automatic findings only and no score.
