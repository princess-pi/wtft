import * as assert from "node:assert";
import { describe, it } from "node:test";
import { calculateClaudeCost, isModelPriced, lookupModelPricing } from "../extensions/lib/wtft-cost.ts";

const MTOK = 1_000_000;

describe("Fable 5.2 / Mythos 5.2 rows, and a point release never borrows its parent's price", () => {
	for (const model of ["claude-fable-5-2", "claude-mythos-5-2"]) {
		it(`${model} prices at $8 / $40 / $0.20 / $10.00 per MTok`, () => {
			assert.strictEqual(calculateClaudeCost(model, { input_tokens: MTOK }), 8);
			assert.strictEqual(calculateClaudeCost(model, { output_tokens: MTOK }), 40);
			assert.strictEqual(calculateClaudeCost(model, { cache_read_input_tokens: MTOK }), 0.2);
			assert.strictEqual(calculateClaudeCost(model, { cache_creation_input_tokens: MTOK }), 10);
			assert.strictEqual(isModelPriced(model), true);
		});
	}

	it("an unknown point release of a registry key is unpriced", () => {
		assert.ok(lookupModelPricing("claude-fable-5"), "precondition: the parent key is priced");
		assert.strictEqual(lookupModelPricing("claude-fable-5-9"), null);
		assert.strictEqual(isModelPriced("claude-fable-5-9"), false);
		assert.strictEqual(lookupModelPricing("claude-mythos-5-3"), null);
	});

	it("a date suffix or a provider prefix still finds the key", () => {
		assert.deepStrictEqual(lookupModelPricing("claude-fable-5-2-20261101"), lookupModelPricing("claude-fable-5-2"));
		assert.deepStrictEqual(lookupModelPricing("us.anthropic.claude-fable-5-2"), lookupModelPricing("claude-fable-5-2"));
		assert.deepStrictEqual(lookupModelPricing("claude-fable-5-2[1m]"), lookupModelPricing("claude-fable-5-2"));
	});
});
