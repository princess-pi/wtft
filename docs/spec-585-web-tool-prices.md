# Spec 585 — web search and web fetch at the API's prices

Module: `extensions/lib/wtft-cost.ts` · Seam: `calculateServerToolCost`, tested in `tests/wtft-server-tool-cost.test.ts`

Prices from https://platform.claude.com/docs/en/about-claude/pricing, sections "Web search tool"
and "Web fetch tool":

| Request | Price |
|---|---|
| `web_search_requests` | the page's per-search price: `WEB_SEARCH_PRICE` |
| `web_fetch_requests` | none beyond its tokens: `WEB_FETCH_PRICE` is 0 |

Only a Claude model's requests are priced (`docs/spec-22-25-pricing-correctness.md` §A). The
tagger version moves to 2.20.0, so every tag re-parses with the new `sc`.

## Surfaces

The figure changes on every surface that shows server-tool cost (plain run, `--tokens`, `--json`,
`--watch`, the Pi widget); none gains a failure mode.

## Tests

`tests/wtft-server-tool-cost.test.ts`: the issue's Closer, 10 searches and 10 fetches on
`claude-opus-5-5` cost $0.10; a fetch alone costs $0; a parsed turn with 3 searches and 1 fetch
carries `serverToolCost` $0.03.
