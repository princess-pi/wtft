import * as fs from "node:fs";
import * as path from "node:path";
// Usage: bun research/589-split-poll-cache-write/repro.ts  (RAW=<case> also prints that case's tag lines)
const R = path.resolve(import.meta.dir, "../..");
const SB = fs.mkdtempSync(path.join(process.env.TMPDIR ?? "/tmp", "wtft-repro-589-"));
for (const d of ["state", "config", "tmp"]) fs.mkdirSync(path.join(SB, d));
Object.assign(process.env, { XDG_STATE_HOME: path.join(SB, "state"), XDG_CONFIG_HOME: path.join(SB, "config"), TMPDIR: path.join(SB, "tmp"), PRINCESS_PI_CONFIG_NO_WALKUP: "1" });
const { newTaggerState, stepTagger, fsWorld } = await import(R + "/extensions/lib/session-tagger.ts");
const { readTagFileWithVerdict, dedupeClassifiedById } = await import(R + "/extensions/lib/wtft-daemon-lib.ts");
const { parseSessionFile, deduplicateInteractions } = await import(R + "/extensions/lib/wtft-parser.ts");

const T0 = Date.UTC(2026, 8, 20, 10, 0, 0);
const iso = (ms: number) => new Date(ms).toISOString();
const user = (ms: number, extra: object = {}) => JSON.stringify({ type: "user", timestamp: iso(ms), cwd: "/tmp/x", message: { role: "user", content: "go" }, ...extra }) + "\n";
function asst(id: string, ms: number, u: { input: number; output: number; cr: number; cw: number; cw1h?: number }, text: string) {
	const usage: any = { input_tokens: u.input, output_tokens: u.output, cache_read_input_tokens: u.cr, cache_creation_input_tokens: u.cw };
	if (u.cw1h !== undefined) usage.cache_creation = { ephemeral_5m_input_tokens: u.cw - u.cw1h, ephemeral_1h_input_tokens: u.cw1h };
	return JSON.stringify({ type: "assistant", timestamp: iso(ms), message: { role: "assistant", id, model: "claude-sonnet-4-6", content: [{ type: "text", text }], usage } }) + "\n";
}

const total = (tag: string) => {
	const ints = readTagFileWithVerdict(tag).interactions;
	const d = dedupeClassifiedById(ints);
	return { lines: ints.length, sum: d.reduce((s: number, i: any) => s + i.cost + (i.serverToolCost || 0), 0), rows: d.map((i: any) => `${i.messageId}:${i._cat}:cw=${i.cacheWriteTokens}:$${i.cost.toFixed(6)}`) };
};

function run(name: string, prefix: string, lineA: string, lineB: string) {
	const dir = fs.mkdtempSync(path.join(process.env.TMPDIR!, name + "-"));
	const uuid = "00000001-0000-4000-8000-000000000001";
	const res: any = {};
	for (const mode of ["oneRead", "twoReads"]) {
		const sess = path.join(dir, mode, uuid + ".jsonl"); fs.mkdirSync(path.dirname(sess), { recursive: true });
		const tag = sess + ".tag.jsonl";
		let now = T0 + 60_000;
		const world = fsWorld(() => now);
		const st = newTaggerState(sess, tag);
		let recs = "";
		fs.writeFileSync(sess, prefix + lineA + (mode === "oneRead" ? lineB : ""));
		recs += stepTagger(st, world, { flush: true }).records; now += 700;
		if (mode === "twoReads") { fs.appendFileSync(sess, lineB); recs += stepTagger(st, world, { flush: true }).records; now += 700; }
		for (let i = 0; i < 4; i++) { recs += stepTagger(st, world, { flush: true }).records; now += 700; }
		fs.writeFileSync(tag, recs);
		res[mode] = total(tag);
		if (process.env.RAW === name && mode === "twoReads") console.log(recs.split("\n").filter(l => l.includes('"c":')).join("\n"));
		if (mode === "oneRead") {
			res.fullParse = deduplicateInteractions(parseSessionFile(sess)).reduce((s: number, i: any) => s + i.cost + (i.serverToolCost || 0), 0);
		}
	}
	console.log(`\n== ${name}`);
	console.log(`  full parse          $${res.fullParse.toFixed(6)}`);
	console.log(`  daemon, one read    $${res.oneRead.sum.toFixed(6)}  ${res.oneRead.lines} tag lines  ${JSON.stringify(res.oneRead.rows)}`);
	console.log(`  daemon, two reads   $${res.twoReads.sum.toFixed(6)}  ${res.twoReads.lines} tag lines  ${JSON.stringify(res.twoReads.rows)}`);
}

// 1: plain turn, same usage on both lines
const u1 = { input: 3, output: 10, cr: 20_000, cw: 5_000 };
run("plain-5m", user(T0), asst("m1", T0 + 1000, u1, "a"), asst("m1", T0 + 1001, { ...u1, output: 400 }, "b"));
run("plain-1h", user(T0), asst("m1", T0 + 1000, { ...u1, cw1h: 5_000 }, "a"), asst("m1", T0 + 1001, { ...u1, cw1h: 5_000, output: 400 }, "b"));
run("plain-mixed", user(T0), asst("m1", T0 + 1000, { ...u1, cw1h: 2_000 }, "a"), asst("m1", T0 + 1001, { ...u1, cw1h: 2_000, output: 400 }, "b"));
// 2: turn right after a /compact summary (afterCompaction stamps the first line only)
const u2 = { input: 100, output: 10, cr: 0, cw: 40_000 };
run("after-compact-5m", user(T0) + user(T0 + 500, { isCompactSummary: true }), asst("m1", T0 + 1000, u2, "a"), asst("m1", T0 + 1001, { ...u2, output: 400 }, "b"));
run("after-compact-1h", user(T0) + user(T0 + 500, { isCompactSummary: true }), asst("m1", T0 + 1000, { ...u2, cw1h: 40_000 }, "a"), asst("m1", T0 + 1001, { ...u2, cw1h: 40_000, output: 400 }, "b"));
// 3: recache (overhead) turn after a prior turn sets prevCtx
const prior = asst("m0", T0 + 200, { input: 3, output: 10, cr: 50_000, cw: 1_000 }, "p");
const u3 = { input: 3, output: 10, cr: 0, cw: 51_000, cw1h: 51_000 };
run("recache-1h", user(T0) + prior + user(T0 + 500), asst("m1", T0 + 1000, u3, "a"), asst("m1", T0 + 1001, { ...u3, output: 400 }, "b"));
// 4: first turn, no prior context, big cw, small input (recache test on line B compares against line A)
const u4 = { input: 3, output: 10, cr: 0, cw: 40_000, cw1h: 40_000 };
run("first-turn-bigcw-1h", user(T0), asst("m1", T0 + 1000, u4, "a"), asst("m1", T0 + 1001, { ...u4, output: 400 }, "b"));
// 5: after-compact with input <= 16
const u5 = { input: 3, output: 10, cr: 0, cw: 40_000 };
run("after-compact-in3", user(T0) + user(T0 + 500, { isCompactSummary: true }), asst("m1", T0 + 1000, u5, "a"), asst("m1", T0 + 1001, { ...u5, output: 400 }, "b"));
// 6: after-compact, mixed 5m/1h
run("after-compact-mixed", user(T0) + user(T0 + 500, { isCompactSummary: true }), asst("m1", T0 + 1000, { ...u2, cw1h: 15_000 }, "a"), asst("m1", T0 + 1001, { ...u2, cw1h: 15_000, output: 400 }, "b"));
