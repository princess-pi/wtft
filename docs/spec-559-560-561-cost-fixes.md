# Spec 559 / 560 / 561 — three ways a turn was mispriced

Module: extensions/lib/wtft-cost.ts
Also: extensions/lib/wtft-parser.ts (§2), extensions/lib/harness/pi/parse.ts (§3)

**State:** Code and Spec Approved

Issues: https://github.com/princess-pi/wtft/issues/559, https://github.com/princess-pi/wtft/issues/560,
https://github.com/princess-pi/wtft/issues/561.

---

## 1. Fable 5.2 and Mythos 5.2 rows; a point release does not borrow its family's row

One card for both, USD per 1M tokens, from https://platform.claude.com/docs/en/about-claude/pricing
(read 2026-11-28 through the claude-api reference):

| Registry key | input | cacheRead | cacheWrite (5m) | output |
|---|---:|---:|---:|---:|
| `claude-fable-5-2`, `claude-mythos-5-2` | 8.00 | 0.20 | 10.00 | 40.00 |

The 1h write is $16, which `calculateClaudeCost` derives as `2 × input`.

`lookupModelPricing`'s fuzzy step still finds a key inside a longer id: a provider prefix
(`us.anthropic.claude-fable-5-2`), a date suffix (`claude-fable-5-2-20261101`), a `[1m]` suffix.
A key followed by `-` and one or two digits, or by another digit, is a point release the registry
has no row for (`isPointRelease`). It resolves to nothing, no legacy `opus`/`haiku` branch prices
it, and it is **unpriced**: `claude-fable-5-9`, `claude-opus-5-6` and `claude-opus-4-10` show `?`
at the default rates.

No model id recorded on this host is a point release; `claude-fable-5-2` moves from the
`claude-fable-5` card to its own.

## 2. A folded child's server-tool fees reach the parent's total

A `claude -p` child folded into a parent turn adds its web-search and web-fetch fees to the
fold share's `costUsd`, so they reach the parent's total once and land in the spawning turn's
category, not the `web` row. A child also reached through the ledger is still counted once.

## 3. A Pi turn's reasoning counts once

Pi's `output` already holds its reasoning tokens. wtft reads a Pi turn's output as Pi's output
minus its reasoning, so a self-priced Pi turn costs input + output + cache, and its token total
equals Pi's `totalTokens`.

`WTFT_TAGGER_VERSION` bumps a minor version, so tags written at the old figures re-parse.

## 4. Verification

- `tests/wtft-559-point-release-pricing.test.ts`: both rows at 8 / 40 / 0.20 / 10; `claude-fable-5-9`
  unpriced; prefix, date and `[1m]` suffixes still find the row.
- `tests/wtft-560-fold-server-tool-cost.test.ts`: a parent folding a child with 10 web searches
  totals parent cost + child cost + the child's search fees.
- `tests/wtft-561-pi-reasoning-once.test.ts`: a real Pi record (input 16358, output 93 holding
  12 reasoning) prices as input + 93 output; its token total is 16451.
- `research/561-pi-native-cost-check/pi-corpus.ts`: every native-priced Pi turn on a priced
  model, priced by wtft with the native cost zeroed, and the share within 1% of Pi's own figure.
  The share rises with this fix; the turns that stay apart sit at fixed ratios:
  https://github.com/princess-pi/wtft/issues/575.
