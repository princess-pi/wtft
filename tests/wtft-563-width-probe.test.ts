import { describe, it } from "node:test";
import * as assert from "node:assert";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { spawnSync } from "node:child_process";

const RENDERER = path.join(import.meta.dirname, "..", "extensions", "lib", "wtft-renderer.ts");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wtft-563-"));
const bin = path.join(tmp, "bin");
const log = path.join(tmp, "probes.log");
fs.mkdirSync(bin);
for (const [name, out] of [["tput", "123"], ["tmux", "77"]]) {
	fs.writeFileSync(path.join(bin, name), `#!/bin/sh\necho ${name} >> '${log}'\necho ${out}\n`, { mode: 0o755 });
}

function widths(env: Record<string, string | undefined>): { widths: number[]; probes: string[] } {
	fs.rmSync(log, { force: true });
	const script = `const { getTerminalWidth } = await import(${JSON.stringify(RENDERER)});
console.log(JSON.stringify([1, 2, 3, 4, 5].map(() => getTerminalWidth())));`;
	const base: Record<string, string | undefined> = { ...process.env, PATH: `${bin}:${process.env.PATH}`, COLUMNS: undefined, TMUX: undefined };
	const r = spawnSync(process.execPath, ["-e", script], { encoding: "utf8", env: { ...base, ...env } as NodeJS.ProcessEnv });
	assert.strictEqual(r.status, 0, r.stderr);
	const probes = fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n") : [];
	return { widths: JSON.parse(r.stdout.trim().split("\n").pop()!), probes };
}

describe("getTerminalWidth probes tmux and tput only when no live source answers", () => {
	it("a live width of exactly 80 is trusted: no probe runs", () => {
		const got = widths({ COLUMNS: "80", TMUX: "/tmp/tmux-fake,1,0" });
		assert.deepStrictEqual(got.widths, [80, 80, 80, 80, 80]);
		assert.deepStrictEqual(got.probes, []);
	});
	it("with no live source, the probe runs once per process, not once per call", () => {
		const got = widths({});
		assert.deepStrictEqual(got.widths, [123, 123, 123, 123, 123]);
		assert.deepStrictEqual(got.probes, ["tput"]);
	});
	it("inside tmux with no live source, tmux answers once and tput is not asked", () => {
		const got = widths({ TMUX: "/tmp/tmux-fake,1,0" });
		assert.deepStrictEqual(got.widths, [77, 77, 77, 77, 77]);
		assert.deepStrictEqual(got.probes, ["tmux"]);
	});
});
