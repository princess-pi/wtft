import * as assert from "node:assert";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, it } from "node:test";
import { newTaggerState, stepTagger, fsWorld } from "../extensions/lib/session-tagger.ts";
import { readTagFileWithVerdict, dedupeClassifiedById } from "../extensions/lib/wtft-daemon-lib.ts";
import { parseSessionFile, deduplicateInteractions } from "../extensions/lib/wtft-parser.ts";

const T0 = Date.UTC(2026, 8, 20, 10, 0, 0);
const iso = (ms: number) => new Date(ms).toISOString();
const user = (ms: number, extra: object = {}) => JSON.stringify({ type: "user", timestamp: iso(ms), cwd: "/tmp/x", message: { role: "user", content: "go" }, ...extra }) + "\n";
type Usage = { input: number; output: number; cr: number; cw: number; cw1h?: number };
function asst(id: string, ms: number, u: Usage, text: string): string {
	const usage: Record<string, unknown> = { input_tokens: u.input, output_tokens: u.output, cache_read_input_tokens: u.cr, cache_creation_input_tokens: u.cw };
	if (u.cw1h !== undefined) usage.cache_creation = { ephemeral_5m_input_tokens: u.cw - u.cw1h, ephemeral_1h_input_tokens: u.cw1h };
	return JSON.stringify({ type: "assistant", timestamp: iso(ms), message: { role: "assistant", id, model: "claude-sonnet-4-6", content: [{ type: "text", text }], usage } }) + "\n";
}
const sum = (xs: { cost: number; serverToolCost?: number }[]) => xs.reduce((s, i) => s + i.cost + (i.serverToolCost || 0), 0);

/** The tag total when `lineB` lands one poll after `prefix + lineA`, and the full parse of the same file. */
function twoPolls(prefix: string, lineA: string, lineB: string): { tag: number; full: number; lines: number } {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wtft-589-"));
	const sess = path.join(dir, "00000001-0000-4000-8000-000000000001.jsonl");
	const tag = sess + ".tag.jsonl";
	let now = T0 + 60_000;
	const world = fsWorld(() => now);
	const st = newTaggerState(sess, tag);
	fs.writeFileSync(sess, prefix + lineA);
	let recs = stepTagger(st, world, { flush: true }).records; now += 700;
	fs.appendFileSync(sess, lineB);
	for (let i = 0; i < 4; i++) { recs += stepTagger(st, world, { flush: true }).records; now += 700; }
	fs.writeFileSync(tag, recs);
	const ints = readTagFileWithVerdict(tag).interactions;
	return { tag: sum(dedupeClassifiedById(ints)), full: sum(deduplicateInteractions(parseSessionFile(sess))), lines: recs.split("\n").filter(l => l.startsWith('{"t"')).length };
}

describe("a message whose lines land in two polls totals what a full parse totals", () => {
	it("first turn, a 40k 1h cache write: the second copy is not taken for a recache of the first", () => {
		const u = { input: 3, output: 10, cr: 0, cw: 40_000, cw1h: 40_000 };
		const r = twoPolls(user(T0), asst("m1", T0 + 1000, u, "a"), asst("m1", T0 + 1001, { ...u, output: 400 }, "b"));
		assert.ok(r.lines >= 2, "precondition: each poll wrote its copy to the tag");
		assert.strictEqual(r.tag.toFixed(6), r.full.toFixed(6));
	});

	it("the turn after a /compact: the second copy is still the compaction turn", () => {
		const u = { input: 100, output: 10, cr: 0, cw: 40_000 };
		const r = twoPolls(user(T0) + user(T0 + 500, { isCompactSummary: true }), asst("m1", T0 + 1000, u, "a"), asst("m1", T0 + 1001, { ...u, output: 400 }, "b"));
		assert.ok(r.lines >= 2, "precondition: each poll wrote its copy to the tag");
		assert.strictEqual(r.tag.toFixed(6), r.full.toFixed(6));
	});
});
