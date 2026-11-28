import { describe, it } from "node:test";
import * as assert from "node:assert";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { spawnSync } from "node:child_process";
import { cliWithoutDaemon } from "./lib/cli-harness.ts";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wtft-564-"));
fs.mkdirSync(path.join(tmp, "src"));
fs.mkdirSync(path.join(tmp, "projects"));
fs.mkdirSync(path.join(tmp, "pi-sessions"));

describe("-s with a name that is also a local folder", () => {
	it("searches session names instead of reporting on the folder", () => {
		const r = spawnSync("node", [cliWithoutDaemon(), "-s", "src"], {
			cwd: tmp, encoding: "utf8",
			env: { ...process.env, WTFT_CLAUDE_PROJECTS_DIR: path.join(tmp, "projects"), WTFT_PI_SESSIONS_DIR: path.join(tmp, "pi-sessions") },
		});
		assert.strictEqual(r.status, 10, r.stdout + r.stderr);
		assert.match(r.stderr, /matched no sessions/);
		assert.doesNotMatch(r.stdout + r.stderr, /Daemon started/);
	});
});
