import * as assert from "node:assert";
import { execFileSync } from "node:child_process";
import * as path from "node:path";
import { afterEach, describe, it } from "node:test";

import { useProcessTable } from "../extensions/lib/holder.ts";
import { awaitHolderExit } from "../extensions/lib/lease.ts";
import { fakeProcessTable } from "./lib/fake-process-table.ts";

const MINE = "/p/mine.jsonl";
const HOLDER = 4242;
const servesMine = (session: string) => session === MINE;

let restore: (() => void) | null = null;
afterEach(() => { restore?.(); restore = null; });

describe("awaitHolderExit", () => {
	it("waits, without signalling, until the displaced daemon serving this lease exits", () => {
		const t = fakeProcessTable();
		restore = useProcessTable(t);
		t.daemon(HOLDER, ["--session", MINE]);
		let waits = 0;
		const wait = () => { if (++waits === 3) t.signal(HOLDER, "SIGKILL"); };
		assert.ok(t.alive(HOLDER), "precondition: the displaced daemon is alive");
		assert.strictEqual(awaitHolderExit(String(HOLDER), "100", servesMine, 60_000, wait), true);
		assert.strictEqual(waits, 3);
		assert.deepStrictEqual(t.signals.filter(s => s.sig !== "SIGKILL"), []);
	});

	it("answers false when the displaced daemon outlives the limit", () => {
		const t = fakeProcessTable();
		restore = useProcessTable(t);
		t.daemon(HOLDER, ["--session", MINE]);
		let waits = 0;
		assert.strictEqual(awaitHolderExit(String(HOLDER), "100", servesMine, 1_000, () => { waits++; }), false);
		assert.strictEqual(waits, 20);
		assert.ok(t.alive(HOLDER));
	});

	const none: { name: string; holder: string; setup: (t: ReturnType<typeof fakeProcessTable>) => void }[] = [
		{ name: "a harness", holder: String(HOLDER), setup: t => t.daemon(HOLDER, ["--harness", "claude", "--session", MINE]) },
		{ name: "a daemon serving another session", holder: String(HOLDER), setup: t => t.daemon(HOLDER, ["--session", "/p/other.jsonl"]) },
		{ name: "a pid that is not a daemon", holder: String(HOLDER), setup: t => t.add(HOLDER, ["vim"]) },
		{ name: "a dead pid", holder: String(HOLDER), setup: () => {} },
		{ name: "the rebuild token", holder: "rebuild", setup: () => {} },
		{ name: "the caller itself", holder: "100", setup: t => t.daemon(100, ["--session", MINE]) },
	];
	for (const c of none) {
		it(`does not wait for ${c.name}`, () => {
			const t = fakeProcessTable();
			restore = useProcessTable(t);
			c.setup(t);
			let waits = 0;
			assert.strictEqual(awaitHolderExit(c.holder, "100", servesMine, 60_000, () => { waits++; }), true);
			assert.strictEqual(waits, 0);
		});
	}
});

describe("wtft-daemon --help names the takeover wait", () => {
	it("says --session waits for the displaced daemon and exits 0 when it outlives the wait", () => {
		const help = execFileSync(process.execPath, [path.join(import.meta.dirname, "../bin/wtft-daemon.mjs"), "--help"], { encoding: "utf8" }).replace(/\s+/g, " ");
		assert.match(help, /waits up to \d+ s for the per-session daemon it displaces/);
		assert.match(help, /a --session takeover whose displaced daemon outlives that wait/);
	});
});
