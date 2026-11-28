import * as assert from "node:assert";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, describe, it } from "node:test";
import { discoverSessions } from "../extensions/lib/session-selector.ts";
import { getCwdBytesRead, getCwdReadCount, resetCwdCache } from "../extensions/lib/harness/session-cwd.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "wtft-594-"));
const prevRoot = process.env.WTFT_CLAUDE_PROJECTS_DIR;
process.env.WTFT_CLAUDE_PROJECTS_DIR = root;
after(() => {
	if (prevRoot === undefined) delete process.env.WTFT_CLAUDE_PROJECTS_DIR; else process.env.WTFT_CLAUDE_PROJECTS_DIR = prevRoot;
	fs.rmSync(root, { recursive: true, force: true });
});

const id = (n: number) => `59400000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const line = (cwd: string) => JSON.stringify({ type: "user", cwd, message: { role: "user", content: "hi" } }) + "\n";
function write(slug: string, n: number, cwd: string): void {
	fs.mkdirSync(path.join(root, slug), { recursive: true });
	fs.writeFileSync(path.join(root, slug, `${id(n)}.jsonl`), line(cwd));
}
const here = process.cwd();
write("-elsewhere-one", 1, here);
write("-elsewhere-two", 2, here);
write("-elsewhere-two", 3, "/nowhere/else");
write("-moved-from", 4, here);
write("-moved-to-later", 4, here);
fs.utimesSync(path.join(root, "-moved-to-later", `${id(4)}.jsonl`), new Date(), new Date(Date.now() + 60_000));

const today = (needle: string) => discoverSessions("claude-code", here)
	.filter(c => c.path.toLowerCase().includes(needle) || c.name.toLowerCase().includes(needle))
	.map(c => c.path).sort();
const filtered = (needle: string) => discoverSessions("claude-code", here, undefined, needle).map(c => c.path).sort();

describe("-s with a name filters on path before reading any transcript", () => {
	it("a name matching nothing reads no transcript", () => {
		resetCwdCache();
		const unfiltered = getCwdReadCount();
		today("zzz-no-such-session");
		assert.ok(getCwdReadCount() > unfiltered, "precondition: the whole population is found by reading transcripts");
		resetCwdCache();
		const before = { reads: getCwdReadCount(), bytes: getCwdBytesRead() };
		assert.deepStrictEqual(filtered("zzz-no-such-session"), []);
		assert.strictEqual(getCwdReadCount() - before.reads, 0);
		assert.strictEqual(getCwdBytesRead() - before.bytes, 0);
	});

	it("matches the same sessions as filtering the whole population", () => {
		for (const needle of ["zzz", id(1), "elsewhere", "-two", id(3), "moved-from", "moved-to", id(4), "5940"]) {
			resetCwdCache();
			assert.deepStrictEqual(filtered(needle.toLowerCase()), today(needle.toLowerCase()), needle);
		}
	});
});
