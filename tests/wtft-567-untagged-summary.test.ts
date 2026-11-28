import { describe, it } from "node:test";
import * as assert from "node:assert";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { getSessionSummary } from "../extensions/lib/session-selector.ts";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wtft-567-"));

describe("an untagged session's picker summary", () => {
	it("comes from stat alone: an unreadable transcript still shows its size", () => {
		const session = path.join(tmp, "s.jsonl");
		fs.writeFileSync(session, "x".repeat(5000) + "\n");
		fs.chmodSync(session, 0o000);
		try {
			assert.throws(() => fs.readFileSync(session), "precondition: the transcript cannot be read (not running as root)");
			const summary = getSessionSummary(session);
			assert.strictEqual(summary.tagVersion, null);
			assert.strictEqual(summary.rawBytes, 5001);
		} finally {
			fs.chmodSync(session, 0o600);
		}
	});
	it("is null for a transcript that is gone", () => {
		assert.strictEqual(getSessionSummary(path.join(tmp, "gone.jsonl")).rawBytes, null);
	});
	it("is null, not a throw, when stat itself fails", () => {
		const file = path.join(tmp, "plain");
		fs.writeFileSync(file, "");
		const through = path.join(file, "s.jsonl");
		assert.throws(() => fs.statSync(through, { throwIfNoEntry: false }), "precondition: stat fails with ENOTDIR");
		assert.strictEqual(getSessionSummary(through).rawBytes, null);
	});
});
