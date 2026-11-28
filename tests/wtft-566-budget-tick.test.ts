import { describe, it } from "node:test";
import * as assert from "node:assert";
import { parseIntervalToMs } from "../extensions/token-budget.ts";

describe("token-budget tick", () => {
	it("keeps a positive interval", () => {
		assert.strictEqual(parseIntervalToMs("250ms"), 250);
		assert.strictEqual(parseIntervalToMs("2s"), 2000);
		assert.strictEqual(parseIntervalToMs("3"), 3000);
	});
	it("falls back to 1000 ms for zero, negative or non-numeric input", () => {
		for (const bad of ["0", "0ms", "0s", "-1", "-5ms", "abc", ""]) assert.strictEqual(parseIntervalToMs(bad), 1000, bad);
	});
});
