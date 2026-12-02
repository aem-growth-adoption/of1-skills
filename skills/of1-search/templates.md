# Search templates: authoring rules

The model fills a template cell by cell from the pages that match the question. These rules come from scoring real answers; each one fixed a failure seen there.

## Blocks

- Use blocks whose text sits in cells of its own: hero, teaser, cards with a picture cell and a text cell, label/value details, accordion. `template-slots.mjs` prints every block the worker can never fill.
- Leave out blocks that hold a picture and text in the same cell (tabs, columns of cards), only pictures (image carousels), or locked/members-only content.

## Items: `minItems`, `maxItems`

- A card block can grow: the model adds copies of the last card up to `maxItems` (per card block). Set `maxItems` to the longest list the answer should show; 6 (two rows of 3) suits list intents.
- Template selection skips templates whose `minItems` is above the number of matching pages. Give every intent one template that looks right with a single item (`minItems` 1: one teaser with its details, then an "other options" card group), and set list templates to `minItems` 2. Comparisons: 2-2.

## Sample text

The model copies the shape and length of each sample (within about 30%), not its content. Write samples as a real answer would read, from the site's own text and facts (keep the harvested text where it fits; never invent a price or fact):

- never an instruction ("Name no single trip here" is copied as prose);
- no counts ("Seven trips…" is copied whatever the count);
- no "first trip / second trip": name the items.

## Instructions (`instruction` in the spec)

Say per section what samples can't. Recipes that worked:

| Section | Instruction |
| --- | --- |
| Intro over a list | Introduce the items below as a group. Every claim about them (level and price and length) must be true of each one. Use the singular when only one item follows. |
| Card list | One card per matching item. Never an item already shown above. |
| Budget cards | Every other item within the budget (under an amount means strictly below it). Each card states its length and price. |
| Comparison verdict | Name both items. Do not list the facts already shown above. Say who each suits and why and state the price difference. |
| Related or closing teaser | An item about the same topic that is not shown above. Leave it empty if there is none. (An empty section is dropped.) |
| How-to answer | Answer first with the concrete offer or steps or contact the pages state. Never promise what the pages don't mention. |

No commas: EDS splits Section Metadata values on commas (`compose-template.mjs` refuses them).

## Headings (`heading` in the spec)

Put a sample heading above a card group that needs framing (related items, alternatives, people); the model rewrites it, or drops it when left empty. Do not put one right under a hero: the model repeats the hero's heading.

## Description

Say which questions the template fits and its layout ("an intro, then up to six matching trips as cards"). It must agree with the samples: a description promising "the top pick" over a sample saying "name no single trip" produced repeated items.

## The site must render what OF1 creates

Answers produce layouts authored pages never have: a hero or teaser without a picture, a text-only teaser, one to six cards in a row. Preview an answer of each template on the proxy and fix the site's block CSS, scoped to `.generated-section`.
