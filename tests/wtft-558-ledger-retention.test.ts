import * as assert from "node:assert";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, it } from "node:test";
import { appendSpawnRecord, readSpawnLedger, serializeSpawnRecord, SPAWN_RECORD_SCHEMA, LEDGER_RETENTION_DAYS } from "../extensions/lib/wtft-spawn-ledger.ts";

const PARENT = "aaaaaaaa-0000-4000-8000-000000000558";
const child = (n: number) => `bbbbbbbb-0000-4000-8000-${String(n).padStart(12, "0")}`;
const T = Date.UTC(2026, 10, 28, 12, 0, 0);
const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
const daysAgo = (d: number) => T - d * 86_400_000;
const rec = (n: number, ts: number) => ({ schema: SPAWN_RECORD_SCHEMA, ts: iso(ts), parent: PARENT, child: child(n), mechanism: "shell" });
const line = (n: number, ts: number) => serializeSpawnRecord(rec(n, ts)) + "\n";

function fresh(): string {
	return path.join(fs.mkdtempSync(path.join(os.tmpdir(), "wtft-558-")), "spawns.jsonl");
}
const children = (file: string) => (readSpawnLedger(file).childrenOf.get(PARENT) ?? []).map(e => e.child).sort();
const archives = (file: string) => fs.readdirSync(path.dirname(file)).filter(n => n !== "spawns.jsonl").sort();

describe("the spawn ledger keeps at least 100 days and drops older records by itself", () => {
	it("the Closer: records 200 and 1 days old read back only the 1-day one after the next spawn-record", () => {
		const file = fresh();
		fs.writeFileSync(file, line(1, daysAgo(200)) + line(2, daysAgo(1)));
		assert.strictEqual(fs.readFileSync(file, "utf8").trim().split("\n").length, 2, "precondition: the ledger holds both");
		appendSpawnRecord(rec(3, T), file);
		assert.deepStrictEqual(archives(file), ["spawns.2026-11-28.jsonl"]);
		assert.deepStrictEqual(children(file), [child(2), child(3)]);
	});

	it("an archive older than the retention is deleted on the next append; a younger one stays", () => {
		const file = fresh();
		const dir = path.dirname(file);
		const old = new Date(daysAgo(LEDGER_RETENTION_DAYS + 1)).toISOString().slice(0, 10);
		const kept = new Date(daysAgo(LEDGER_RETENTION_DAYS - 1)).toISOString().slice(0, 10);
		fs.writeFileSync(path.join(dir, `spawns.${old}.jsonl`), line(1, daysAgo(150)));
		fs.writeFileSync(path.join(dir, `spawns.${kept}.jsonl`), line(2, daysAgo(99)));
		assert.deepStrictEqual(children(file), [child(1), child(2)], "precondition: both archives are read");
		appendSpawnRecord(rec(3, T), file);
		assert.deepStrictEqual(archives(file), [`spawns.${kept}.jsonl`]);
		assert.deepStrictEqual(children(file), [child(2), child(3)]);
	});

	it("a recent live file is appended to in place", () => {
		const file = fresh();
		fs.writeFileSync(file, line(1, daysAgo(2)));
		appendSpawnRecord(rec(2, T), file);
		assert.deepStrictEqual(archives(file), []);
		assert.deepStrictEqual(children(file), [child(1), child(2)]);
	});

	it("a record dated after the clock does not push real records out of the retention window", () => {
		const file = fresh();
		const now = Date.now();
		fs.writeFileSync(file, line(1, now - 86_400_000) + line(2, now + 400 * 86_400_000));
		assert.deepStrictEqual(children(file), [child(1), child(2)]);
	});

	it("reads past the old 8 MiB limit", () => {
		const file = fresh();
		const one = line(9, daysAgo(1));
		fs.writeFileSync(file, one.repeat(Math.ceil((9 * 1024 * 1024) / one.length)));
		assert.ok(fs.statSync(file).size > 8 * 1024 * 1024, "precondition: over 8 MiB");
		assert.doesNotThrow(() => readSpawnLedger(file));
	});
});

describe("an archive is parsed once per process", () => {
	it("a second read reuses the archive's parse and still sees the live file's new record", () => {
		const file = fresh();
		fs.writeFileSync(path.join(path.dirname(file), "spawns.2026-11-20.jsonl"), line(1, daysAgo(10)));
		fs.writeFileSync(file, line(2, daysAgo(1)));
		const first = readSpawnLedger(file).childrenOf.get(PARENT)!;
		fs.appendFileSync(file, line(3, daysAgo(0)));
		const second = readSpawnLedger(file).childrenOf.get(PARENT)!;
		assert.strictEqual(second[0], first[0], "the archive's edge object is the cached one");
		assert.deepStrictEqual(second.map(e => e.child), [child(1), child(2), child(3)]);
	});
});

describe("a ledger whose first line is not a record still rotates", () => {
	it("a fragment first line archives the ledger on the next append", () => {
		const file = fresh();
		fs.writeFileSync(file, '{"schema":"wtft/spawn@1","ts":"2026-0\n' + line(1, daysAgo(1)));
		appendSpawnRecord(rec(2, T), file);
		assert.deepStrictEqual(archives(file), ["spawns.2026-11-28.jsonl"]);
		assert.deepStrictEqual(children(file), [child(1), child(2)]);
	});
});

describe("an unlistable ledger directory is an error, never a shorter tree", () => {
	it("readSpawnLedger throws when the directory cannot be listed", { skip: process.getuid?.() === 0 }, () => {
		const file = fresh();
		fs.writeFileSync(file, line(1, daysAgo(1)));
		fs.chmodSync(path.dirname(file), 0o300);
		try {
			assert.throws(() => readSpawnLedger(file), /cannot be listed/);
		} finally { fs.chmodSync(path.dirname(file), 0o700); }
	});
});

describe("a read between a rotation's link and unlink reads the inode once", () => {
	it("a live file that is also an archive is not read twice", () => {
		const file = fresh();
		fs.writeFileSync(file, line(1, daysAgo(1)));
		fs.linkSync(file, path.join(path.dirname(file), "spawns.2026-11-28.jsonl"));
		assert.deepStrictEqual(children(file), [child(1)]);
	});
});

describe("retention is measured from the newest record, not the clock", () => {
	it("an old ledger with no newer record reads whole", () => {
		const file = fresh();
		fs.writeFileSync(file, line(1, daysAgo(400)) + line(2, daysAgo(390)));
		assert.deepStrictEqual(children(file), [child(1), child(2)]);
	});
});
