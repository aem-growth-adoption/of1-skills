# Handoff guide skeleton

Write `docs/of1-integration.md` in the site repo from this outline. Fill every `<…>` from this run's reports, identity and portal reads; drop a line that doesn't apply rather than leaving a placeholder. Plain language for the site team: what changed, how to see it, how to change it.

```markdown
# OF1 on <site name>: what was set up and how to use it

This guide covers the OF1 integration of `<org>/<repo>` (<date>): what changed, how to see it as a visitor, how to change it, and what to do next.

## In one minute

OF1 now runs on <site name> in **<preview | live>**:
- **Generative Search** at `/of1`: …
- **Generative <hero/CTA>** on `<demo page path>`: …
- **A decision block** on `<page>`: OF1 picks one of <n> versions of <section> for each visitor.

| What | Link |
|---|---|
| Demo page, as a visitor | <proxy><demo page path>?of1-region=us |
| Search page, as a visitor | <proxy>/of1?of1-region=us |
| Same page without OF1 | <aem.page base><demo page path> |
| OF1 portal | <portalUrl> |
| Code | <delivery ref or PR URL> |

## How OF1 fits on the site
<hosts table: aem.page, prev-- proxy (preview content + Preview config), live proxy (published content + Live config)>
<where to change things: GitHub blocks / DA pages / portal (Saved → Preview → Live)>

## What was done
<one numbered line per step: register, index (<n> approved pages and why those), search (brand voice, <n> chips, <n> templates), generative, decision, delivery, checks, answer quality — with done/skipped/failed>

## See it as a visitor
<?of1-region=us and the consent reload; how to try Search, the generative text, the decision (llm_app_ctx examples that change it); the drawer and &of1-debug=1; scripts need Accept: text/html>

## Change it
- Generative text: the `{{generate: …}}{{default: …}}` markers and where they are.
- Decision: the block table (`id`, `hint`, `candidate` rows), the fragments under `/fragments/of1/<id>/`, minimum confidence in the portal.
- Search templates: edit `/templates/<intent>-<n>` in DA, Preview, then select Preview in the portal; registration (intent, description, min/max items) in the portal; the authoring rules (link the of1-skills `templates.md`) and the fillability check command.
- Chips and brand voice: in the portal, then Preview.
- Approved pages: Search reads the **published** pages through Content AI, re-crawled nightly. A page changed in preview is not seen by Search until it is published and the next crawl ran.
- The look of the search block: `blocks/of1/of1.css` tokens; lint must pass.

## Answer quality
<average score of the of1-qa round (1-5, average of the chips) and its date; "not scored" with the reason when the visual review was skipped>
<per chip: label, score, top issue — the table from the of1-qa report>
<top issues and levers, each labelled TEMPLATE / SITE / CONFIG / OF1, with who acts on it>
<how to re-run: ask the agent to run the of1-skills `of1-qa` skill from the site repo (needs Playwright; scores are kept in `.of1/qa/scores.jsonl`, not committed); answers vary about ±0.2 on the average between runs, and page fixes show only after publish and the nightly Content AI crawl>

## Things that tripped us up
<every `failed` or worked-around item of this run, one line each, with the fix or who owns it>

## Next steps
<go live (publish content, a portal admin publishes Live), use the real page instead of the copy, audiences and campaigns, more content, watch Metrics and Feedback>

## Reference
<table: blocks, pages, fragments, templates, configuration summary>; the `check-search` and `check-page` commands with this site's hosts.
```
