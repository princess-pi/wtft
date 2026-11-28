import { describe, it } from "node:test";
import * as assert from "node:assert";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { execFileSync } from "node:child_process";

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "wtft-565-")));
const repo = path.join(tmp, "wtft");
const worktree = path.join(repo, ".claude", "worktrees", "7-x");
const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, stdio: "ignore" });
fs.mkdirSync(repo);
git("init", "-q");
git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "--allow-empty", "-m", "init");
git("worktree", "add", "-q", worktree);

const sessions = path.join(tmp, "pi-sessions");
process.env.WTFT_PI_SESSIONS_DIR = sessions;
const piFolder = (cwd: string) => "--" + cwd.replace(/^\//, "").replace(/[/.]/g, "-") + "--";
const session = (cwd: string, id: string) => {
	const dir = path.join(sessions, piFolder(cwd));
	fs.mkdirSync(dir, { recursive: true });
	fs.writeFileSync(path.join(dir, `2026-11-28T00-00-00-000Z_${id}.jsonl`), "");
	return id;
};
const own = session(repo, "own");
const inTree = session(worktree, "in-tree");
session(path.join(tmp, "wtft-old"), "sibling");
session(path.join(tmp, "wtft2"), "sibling2");

const { discovery } = await import("../extensions/lib/harness/pi/discovery.ts");
const ids = (found: { path: string }[]) => found.map(c => path.basename(c.path).replace(/^.*_|\.jsonl$/g, "")).sort();

describe("Pi discovery lists this checkout and its worktrees, never a sibling folder", () => {
	it("precondition: the sibling folders' names contain the repo's", () => {
		assert.ok(piFolder(path.join(tmp, "wtft-old")).includes(piFolder(repo).slice(0, -2)));
	});
	it("the unscoped default with a target", () => {
		assert.deepStrictEqual(ids(discovery.discover(repo)), [inTree, own].sort());
	});
	it("the worktrees scope", () => {
		assert.deepStrictEqual(ids(discovery.discover(repo, { scope: "worktrees", windowMs: null })), [inTree, own].sort());
	});
});
