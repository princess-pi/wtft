import * as assert from "node:assert";
import { describe, it } from "node:test";

import { applyUserPricing, calculateClaudeCost, lookupModelPricing, MODEL_PRICING } from "../bin/wtft.mjs";

const MTOK = 1_000_000;
const near = (actual: number, expected: number) =>
	assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

describe("claude-haiku-5-5 is priced by prompt size", () => {
	it("has its own registry card", () => {
		assert.ok(lookupModelPricing("claude-haiku-5-5"));
	});

	it("bills a prompt of 100,000 tokens or fewer at $0.10 / $0.50 / $0.01 / $0.125", () => {
		near(calculateClaudeCost("claude-haiku-5-5", { input_tokens: 50_000 }), 0.005);
		near(calculateClaudeCost("claude-haiku-5-5", { output_tokens: MTOK }), 0.50);
		near(calculateClaudeCost("claude-haiku-5-5", { cache_read_input_tokens: 50_000 }), 0.0005);
		near(calculateClaudeCost("claude-haiku-5-5", { cache_creation_input_tokens: 50_000 }), 0.00625);
		near(calculateClaudeCost("claude-haiku-5-5", { cache_creation_input_tokens: 50_000, cache_creation: { ephemeral_1h_input_tokens: 50_000 } }), 0.01);
	});

	it("bills a prompt over 100,000 combined input tokens at $0.50 / $2.50 / $0.05 / $0.625", () => {
		near(calculateClaudeCost("claude-haiku-5-5", { input_tokens: 200_000 }), 0.10);
		near(calculateClaudeCost("claude-haiku-5-5", { input_tokens: 1_000, cache_read_input_tokens: 200_000, output_tokens: MTOK }), 0.0005 + 0.01 + 2.50);
		near(calculateClaudeCost("claude-haiku-5-5", { cache_creation_input_tokens: 200_000 }), 0.125);
		near(calculateClaudeCost("claude-haiku-5-5", { cache_creation_input_tokens: 200_000, cache_creation: { ephemeral_1h_input_tokens: 200_000 } }), 0.20);
	});
});

describe("claude-opus-4-1 is priced at $15 / $75 / $1.50 / $18.75", () => {
	it("bills each token class at its rate", () => {
		near(calculateClaudeCost("claude-opus-4-1", { input_tokens: MTOK }), 15);
		near(calculateClaudeCost("claude-opus-4-1", { output_tokens: MTOK }), 75);
		near(calculateClaudeCost("claude-opus-4-1", { cache_read_input_tokens: MTOK }), 1.50);
		near(calculateClaudeCost("claude-opus-4-1", { cache_creation_input_tokens: MTOK }), 18.75);
	});
});

describe("gpt-5.6 cards", () => {
	const short = { input_tokens: 100_000, output_tokens: 100_000, cache_read_input_tokens: 100_000, cache_creation_input_tokens: 0 };
	const long = { input_tokens: 300_000 };

	it("prices gpt-5.6-luna at $0.20 / $1.20 / $0.02, and $0.40 input over 272K", () => {
		near(calculateClaudeCost("gpt-5.6-luna", short), 0.1 * (0.20 + 1.20 + 0.02));
		near(calculateClaudeCost("gpt-5.6-luna", long), 0.3 * 0.40);
		assert.strictEqual(lookupModelPricing("gpt-5.6-luna")!.cacheWrite, 0.25);
	});

	it("prices gpt-5.6-terra at $2 / $12 / $0.20, and $4 input over 272K", () => {
		near(calculateClaudeCost("gpt-5.6-terra", short), 0.1 * (2 + 12 + 0.20));
		near(calculateClaudeCost("gpt-5.6-terra", long), 0.3 * 4);
		assert.strictEqual(lookupModelPricing("gpt-5.6-terra")!.cacheWrite, 2.50);
	});

	it("prices gpt-5.6-sol at its promotion through 2026-11-30 Pacific, and its launch card on either side", () => {
		near(calculateClaudeCost("gpt-5.6-sol", short, Date.parse("2026-11-29T12:00:00Z")), 0.1 * (4 + 20 + 0.40));
		near(calculateClaudeCost("gpt-5.6-sol", short, Date.parse("2026-12-01T08:00:00Z")), 0.1 * (5 + 30 + 0.50));
		near(calculateClaudeCost("gpt-5.6-sol", short, Date.parse("2026-08-01T00:00:00Z")), 0.1 * (5 + 30 + 0.50));
	});

	it("prices a gpt-5.6-sol promotion turn over 272K at the promotion's long-context card", () => {
		near(calculateClaudeCost("gpt-5.6-sol", long, Date.parse("2026-11-29T12:00:00Z")), 0.3 * 8);
		near(calculateClaudeCost("gpt-5.6-sol", long, Date.parse("2026-12-02T00:00:00Z")), 0.3 * 10);
		near(calculateClaudeCost("gpt-5.6-sol", long, Date.parse("2026-08-01T00:00:00Z")), 0.3 * 10);
	});

	it("prices luna and terra turns before the 2026-07-30 cut at their launch cards, both sizes", () => {
		const before = Date.parse("2026-07-29T00:00:00Z");
		near(calculateClaudeCost("gpt-5.6-luna", short, before), 0.1 * (1 + 6 + 0.10));
		near(calculateClaudeCost("gpt-5.6-luna", long, before), 0.3 * 2);
		near(calculateClaudeCost("gpt-5.6-terra", short, before), 0.1 * (2.50 + 15 + 0.25));
		near(calculateClaudeCost("gpt-5.6-terra", long, before), 0.3 * 5);
		near(calculateClaudeCost("gpt-5.6-luna", long, Date.parse("2026-07-31T00:00:00Z")), 0.3 * 0.40);
	});
});

describe("a user card's dated window without size rows", () => {
	it("bills a 300K turn inside the window at the card's own size tier", () => {
		applyUserPricing({ "model-609": {
			input: 1, output: 2, cacheRead: 0.1, cacheWrite: 1.25,
			tiers: [{ inputTokensAbove: 272_000, input: 3, output: 6, cacheRead: 0.3, cacheWrite: 3.75 }],
			dateTiers: [{ effectiveBefore: Date.parse("2026-01-01T00:00:00Z"), input: 2, output: 4, cacheRead: 0.2, cacheWrite: 2.5 }],
		} });
		try {
			const inside = Date.parse("2025-06-01T00:00:00Z");
			near(calculateClaudeCost("model-609", { input_tokens: 100_000 }, inside), 0.1 * 2);
			near(calculateClaudeCost("model-609", { input_tokens: 300_000 }, inside), 0.3 * 3);
		} finally {
			delete MODEL_PRICING["model-609"];
		}
	});
});

describe("a user card's dated window with tiers: []", () => {
	it("bills a 300K turn inside the window at the card's own size tier", () => {
		applyUserPricing({ "model-611": {
			input: 1, output: 2, cacheRead: 0.1, cacheWrite: 1.25,
			tiers: [{ inputTokensAbove: 272_000, input: 3, output: 6, cacheRead: 0.3, cacheWrite: 3.75 }],
			dateTiers: [{ effectiveBefore: Date.parse("2026-01-01T00:00:00Z"), input: 2, output: 4, cacheRead: 0.2, cacheWrite: 2.5, tiers: [] }],
		} });
		try {
			const inside = Date.parse("2025-06-01T00:00:00Z");
			near(calculateClaudeCost("model-611", { input_tokens: 100_000 }, inside), 0.1 * 2);
			near(calculateClaudeCost("model-611", { input_tokens: 300_000 }, inside), 0.3 * 3);
		} finally {
			delete MODEL_PRICING["model-611"];
		}
	});
});
