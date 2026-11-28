import * as assert from "node:assert";
import { describe, it } from "node:test";
import { parseEntryToInteraction } from "../extensions/lib/wtft-parser.ts";
import { calculateClaudeCost } from "../extensions/lib/wtft-cost.ts";

const piTurn = (cost: number) => ({
	type: "message",
	timestamp: "2026-11-20T12:00:00.000Z",
	message: {
		role: "assistant",
		id: "msg_561",
		model: "claude-sonnet-4-5",
		timestamp: "2026-11-20T12:00:00.000Z",
		content: [{ type: "text", text: "ok" }],
		usage: { input: 16358, output: 93, reasoning: 12, cacheRead: 0, cacheWrite: 0, totalTokens: 16451, cost: { total: cost } },
	},
});

describe("a self-priced Pi turn bills reasoning once, inside output", () => {
	it("prices input + output, with Pi's reasoning already inside output", () => {
		const turn = parseEntryToInteraction(piTurn(0))!;
		assert.ok(turn, "precondition: the Pi entry parses");
		const expected = calculateClaudeCost("claude-sonnet-4-5", { input_tokens: 16358, output_tokens: 93 });
		assert.ok(Math.abs(turn.cost - expected) < 1e-12, `cost ${turn.cost}, want ${expected}`);
	});
	it("its token total matches Pi's totalTokens", () => {
		const t = parseEntryToInteraction(piTurn(0))!;
		assert.strictEqual(t.inputTokens + t.outputTokens + t.reasoningTokens + t.cacheReadTokens + t.cacheWriteTokens, 16451);
	});
	it("a native cost still wins", () => {
		assert.strictEqual(parseEntryToInteraction(piTurn(0.05))!.cost, 0.05);
	});
});
