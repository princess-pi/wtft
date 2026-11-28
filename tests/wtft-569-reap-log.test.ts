import * as assert from "node:assert";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, it } from "node:test";
import { takeReapWarnings, REAP_LOG_RETENTION_DAYS } from "../extensions/lib/daemon-log.ts";

const NOW = Date.UTC(2026, 10, 28, 12, 0, 0);
const at = (msAgo: number, text: string) => `[${new Date(NOW - msAgo).toISOString()}] ${text}`;
const DAY = 86_400_000;

function fresh(): { env: NodeJS.ProcessEnv; dir: string; log: string } {
	const state = fs.mkdtempSync(path.join(os.tmpdir(), "wtft-569-"));
	const dir = path.join(state, "wtft");
	fs.mkdirSync(dir);
	return { env: { XDG_STATE_HOME: state }, dir, log: path.join(dir, "reap.log") };
}
const history = (dir: string) => fs.readdirSync(dir).filter(n => n !== "reap.log").sort()
	.flatMap(n => fs.readFileSync(path.join(dir, n), "utf8").trim().split("\n"));

describe("reap.log: each warning shown once, kept 100 days, never lost to a concurrent append", () => {
	it("returns only the last hour's warnings, and a second take returns none", () => {
		const { env, log } = fresh();
		fs.writeFileSync(log, [at(2 * 3600_000, "old KILLED"), at(60_000, "new KILLED")].join("\n") + "\n");
		assert.deepStrictEqual(takeReapWarnings(NOW, env), [at(60_000, "new KILLED")]);
		assert.deepStrictEqual(takeReapWarnings(NOW, env), []);
	});

	it("keeps lines younger than the retention and drops older ones", () => {
		const { env, dir, log } = fresh();
		const young = at(DAY, "one day");
		fs.writeFileSync(log, [at(200 * DAY, "two hundred days"), young].join("\n") + "\n");
		takeReapWarnings(NOW, env);
		assert.deepStrictEqual(history(dir), [young]);
		assert.ok(!fs.existsSync(log), "the live log was taken");
	});

	it("an archive day past the retention is deleted on a later take", () => {
		const { env, dir, log } = fresh();
		fs.writeFileSync(log, at((REAP_LOG_RETENTION_DAYS - 1) * DAY, "kept for now") + "\n");
		takeReapWarnings(NOW, env);
		assert.strictEqual(history(dir).length, 1, "precondition: archived");
		takeReapWarnings(NOW + 2 * DAY, env);
		assert.deepStrictEqual(history(dir), []);
	});

	it("a line a daemon appends after the take is kept for the next one", () => {
		const { env, log } = fresh();
		fs.writeFileSync(log, at(60_000, "first") + "\n");
		takeReapWarnings(NOW, env);
		fs.appendFileSync(log, at(30_000, "appended after") + "\n");
		assert.deepStrictEqual(takeReapWarnings(NOW, env), [at(30_000, "appended after")]);
	});
});
