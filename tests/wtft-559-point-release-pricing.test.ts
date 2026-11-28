import * as assert from "node:assert";
import { describe, it } from "node:test";
import { calculateClaudeCost, isModelPriced, isPointRelease, lookupModelPricing } from "../extensions/lib/wtft-cost.ts";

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

describe("an opus or haiku point release takes no family card", () => {
	for (const model of ["claude-opus-5-6", "claude-haiku-4-5-1", "claude-opus-4-10"]) {
		it(`${model} is unpriced at the default $3 input`, () => {
			assert.ok(isPointRelease(model), "precondition: a point release");
			assert.strictEqual(isModelPriced(model), false);
			assert.strictEqual(calculateClaudeCost(model, { input_tokens: MTOK }), 3);
		});
	}
	for (const model of ["claude-opus-4-1", "claude-opus-4-1-20250805", "claude-3-opus-20240229"]) {
		it(`${model} is not a point release`, () => assert.strictEqual(isPointRelease(model), false));
	}
});
