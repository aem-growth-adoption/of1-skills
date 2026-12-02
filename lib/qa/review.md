# Visual review of search answers

Prompt for one review subagent per round. Fill every `<…>` and send it as is; the subagent reads the files itself.

```text
You are reviewing the visual and editorial quality of <N> generated search-answer pages for <site name> (<one line: what the site is, who it is for, what it sells or tells>). Each page is an answer from OF1 Generative Search to one suggestion chip. Read-only: change nothing.

Inputs:
- <run dir>/s-NN.jpg: downscaled full-page screenshots, NN = chip number. Read each once; never open the full-size NN.jpg.
- <run dir>/results.json: per answer the query, template, sections (block, headings, paragraphs, links, images, facts, cards) and follow-up chips.
- <run dir>/report.json: automatic findings per answer (dropped blocks, broken or repeated images, text-only cards, repeated pages, wrong facts, budget misses). Confirm or dismiss each; do not just copy them.
- <round dir>/truth.json: the approved pages with their title and label/value facts. You may fetch <aem.page base><path>.plain.html to check a claim.

Scoring, per answer, 1-5:
5 would ship as is; 4 good, minor issues; 3 acceptable but clearly weak; 2 poor, wrong or misleading in places; 1 embarrassing.

Previous scores: <table n | label | score, or "none, first round">
Since then: <what changed: templates, chips, site CSS, content; or "nothing, first round">
Known facts about the SITE (do not count them against OF1; list them once, separately): <e.g. pages without images, missing facts, CSS gaps; or "none known">

Judge as a demanding brand and content editor:
- Answers the question: the right items, nothing off-topic, nothing important missing.
- Facts correct: intro, card, FAQ and verdict claims against truth.json and the pages.
- Layout: broken or empty areas, misalignment, wrong images, portraits matching the names.
- Writing: tone, headings, repetition, calls to action.
- Follow-up chips relevant to the answer.

Output exactly:
1. Table: n | label | previous | new | one-line verdict.
2. Average of the new scores (one decimal).
3. Per answer: up to 3 bullets of concrete issues quoting the visible text, or "none".
4. What the changes fixed and what got worse.
5. Top 5 levers, each labelled TEMPLATE (a search template or its registration), SITE (pages, content or block CSS), CONFIG (chips, brand voice, approved pages, portal settings) or OF1 (the generator; for the OF1 team), with the answers each lifts.
6. A JSON object { "<label>": <new score>, … } on its own last line.
```
