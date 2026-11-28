/**
 * @description Where Pi keeps its session logs.
 *
 * Layout: ~/.pi/agent/sessions/<--slug-->/<timestamp>_<uuid>.jsonl, where the
 * directory name is the cwd slug wrapped in `--`. Every scope compares exactly
 * after unwrapping, against the target's own checkouts (`fanOutCwd`).
 *
 * The union arm is wired in but mostly inert today: Pi records `cwd` once, on
 * its session_start entry, so a tail scan finds a DIFFERENT cwd than the one
 * the transcript is physically filed under only when the session moved
 * directories after that entry. Pi's directory slug already encodes the start
 * cwd. The day Pi records per-entry cwd, this arm starts catching an
 * in-session move with no code change.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";

import type { DiscoverScopeOptions, HarnessDiscovery, SessionCandidate } from "../types.ts";
import { resolveLastCwd, cwdSlugVariants } from "../session-cwd.ts";
import { fanOutCwd, resolveBranchCheckout } from "../worktrees.ts";
import { buildDisplayPath } from "@princess-pi/libs/session-path-shortener";

const ID = "pi";

const SKIP_DIRS = new Set(["subagents", "tool-results", "memory", "wtft-tags"]);

/** Test seam: point discovery at a fixture tree instead of the real home dir. */
function sessionsDir(): string {
	return process.env.WTFT_PI_SESSIONS_DIR || path.join(os.homedir(), ".pi", "agent", "sessions");
}

function sessionIdOf(file: string): string {
	return path.basename(file).replace(/\.jsonl$/i, "");
}

function collect(dir: string, out: string[]): void {
	let entries: fs.Dirent[];
	try {
		entries = fs.readdirSync(dir, { withFileTypes: true });
	} catch {
		return;
	}
	for (const entry of entries) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			if (!SKIP_DIRS.has(entry.name)) collect(full, out);
		} else if (entry.name.endsWith(".jsonl")) {
			out.push(full);
		}
	}
}

function toCandidate(file: string, projectSlug: string): SessionCandidate | null {
	let stat: fs.Stats;
	try {
		stat = fs.statSync(file);
	} catch {
		return null;
	}
	const name = path.basename(file);
	return {
		path: file,
		harness: ID,
		timestamp: stat.mtimeMs,
		name,
		displayPath: buildDisplayPath(name, projectSlug, ID),
	};
}

function upsertCandidate(into: Map<string, SessionCandidate>, candidate: SessionCandidate | null): void {
	if (!candidate) return;
	const id = sessionIdOf(candidate.path);
	const existing = into.get(id);
	if (!existing || candidate.timestamp > existing.timestamp) into.set(id, candidate);
}

const stripPiWrap = (s: string): string => s.replace(/^--/, "").replace(/--$/, "");

/** True for a Pi folder named for one of `dirs`, or, with `inTree`, for a directory under one of
 *  their `.claude/worktrees/` (a checkout git no longer lists, or a target that is not a repo). */
function piFolderMatcher(dirs: string[], inTree: boolean): (slug: string) => boolean {
	const exact = new Set(dirs.flatMap(dir => cwdSlugVariants(dir).map(v => v.replace(/^-/, ""))));
	const prefixes = inTree
		? dirs.flatMap(dir => cwdSlugVariants(path.join(dir, ".claude", "worktrees")).map(v => v.replace(/^-/, "") + "-"))
		: [];
	return slug => {
		const bare = stripPiWrap(slug);
		return exact.has(bare) || prefixes.some(p => bare.startsWith(p));
	};
}

/** Legacy default for every caller omitting `scopeOpts` (see `discover` in `../types.ts`). */
function discoverLegacy(root: string, target: string | null): SessionCandidate[] {
	const fan = target ? fanOutCwd(target) : null;
	const matches = fan ? piFolderMatcher(fan.dirs, true) : null;
	const targets = new Set(fan?.dirs ?? []);

	let projectDirs: string[];
	try {
		projectDirs = fs.readdirSync(root, { withFileTypes: true })
			.filter(e => e.isDirectory())
			.map(e => e.name);
	} catch {
		return [];
	}

	const bySessionId = new Map<string, SessionCandidate>();

	for (const slug of projectDirs) {
		const physicalMatch = matches === null || matches(slug);
		const files: string[] = [];
		collect(path.join(root, slug), files);

		for (const file of files) {
			if (!physicalMatch && !targets.has(resolveLastCwd(file) ?? "")) continue;
			upsertCandidate(bySessionId, toCandidate(file, slug));
		}
	}

	return [...bySessionId.values()];
}

function discoverScoped(root: string, target: string, opts: DiscoverScopeOptions): SessionCandidate[] {
	const { scope, windowMs } = opts;
	const now = Date.now();
	const withinWindow = (mtimeMs: number) => windowMs === null || now - mtimeMs <= windowMs;

	let projectDirs: string[];
	try {
		projectDirs = fs.readdirSync(root, { withFileTypes: true })
			.filter(e => e.isDirectory())
			.map(e => e.name);
	} catch {
		return [];
	}

	const bySessionId = new Map<string, SessionCandidate>();

	if (scope === "all") {
		for (const slug of projectDirs) {
			const files: string[] = [];
			collect(path.join(root, slug), files);
			for (const file of files) {
				let stat: fs.Stats;
				try { stat = fs.statSync(file); } catch { continue; }
				if (!withinWindow(stat.mtimeMs)) continue;
				upsertCandidate(bySessionId, toCandidate(file, slug));
			}
		}
		return [...bySessionId.values()];
	}

	let targetDirs: string[];
	let useUnionArm: boolean;
	if (scope === "worktree") {
		targetDirs = [target];
		useUnionArm = false;
	} else if (scope === "branch") {
		targetDirs = [resolveBranchCheckout(target) ?? target];
		useUnionArm = false;
	} else {
		targetDirs = fanOutCwd(target).dirs;
		useUnionArm = true;
	}

	const targetSet = new Set(targetDirs);
	const matches = piFolderMatcher(targetDirs, useUnionArm);

	for (const slug of projectDirs) {
		const physicalMatch = matches(slug);

		// Non-matching slug under "worktree"/"branch" cannot contribute — the
		// union arm never runs for those scopes.
		if (!physicalMatch && !useUnionArm) continue;

		const files: string[] = [];
		collect(path.join(root, slug), files);

		for (const file of files) {
			let stat: fs.Stats;
			try { stat = fs.statSync(file); } catch { continue; }
			if (!withinWindow(stat.mtimeMs)) continue;

			let matched = physicalMatch;
			if (!matched && useUnionArm) {
				const last = resolveLastCwd(file);
				matched = last !== null && targetSet.has(last);
			}
			if (!matched) continue;

			upsertCandidate(bySessionId, toCandidate(file, slug));
		}
	}

	return [...bySessionId.values()];
}

/** A path that went away between the `existsSync` check and the read that
 *  follows it — the only read failure that means "nothing to index". */
function isGone(err: unknown): boolean {
	return (err as NodeJS.ErrnoException)?.code === "ENOENT";
}

function mtimeOrNull(file: string): number | null {
	try { return fs.statSync(file).mtimeMs; } catch { return null; }
}

/**
 * Every session id → its newest readable transcript, from one walk of the
 * tree: the answer `resolveSessionById` gives for each id.
 */
function indexSessionsById(): Map<string, string> {
	const index = new Map<string, string>();
	const root = sessionsDir();
	// Read the root directly, so a permission failure on it — as opposed to on
	// some nested directory `collect` walks into and quietly skips — is LOUD:
	// a caller cannot tell "no sessions" from "could not look".
	let rootEntries: fs.Dirent[];
	try {
		rootEntries = fs.readdirSync(root, { withFileTypes: true });
	} catch (err) {
		if (isGone(err)) return index;
		throw err;
	}
	const files: string[] = [];
	for (const entry of rootEntries) {
		const full = path.join(root, entry.name);
		if (entry.isDirectory()) {
			if (!SKIP_DIRS.has(entry.name)) collect(full, files);
		} else if (entry.name.endsWith(".jsonl")) {
			files.push(full);
		}
	}
	const newest = new Map<string, number>();
	for (const file of files) {
		const id = sessionIdOf(file);
		// Stat every copy, as `resolveSessionById` does: one that cannot be
		// stat-ed (a dangling symlink, a file gone mid-walk) is never indexed,
		// so the walk asks the next harness rather than stopping on a dead path.
		const mtimeMs = mtimeOrNull(file);
		if (mtimeMs === null) continue;
		if (!newest.has(id) || mtimeMs > newest.get(id)!) {
			newest.set(id, mtimeMs);
			index.set(id, file);
		}
	}
	return index;
}

export const discovery: HarnessDiscovery = {
	id: ID,
	label: "Pi",

	discover(targetCwd: string | null, scopeOpts?: DiscoverScopeOptions): SessionCandidate[] {
		const root = sessionsDir();
		if (!fs.existsSync(root)) return [];

		if (!scopeOpts) {
			// Pi's policy: no explicit target means every Pi session, not the cwd's.
			const target = targetCwd ? path.resolve(targetCwd) : null;
			return discoverLegacy(root, target);
		}

		if (scopeOpts.scope === "all") return discoverScoped(root, "", scopeOpts);
		return discoverScoped(root, path.resolve(targetCwd || process.cwd()), scopeOpts);
	},

	resolveSessionById(sessionId: string): string | null {
		const root = sessionsDir();
		if (!fs.existsSync(root)) return null;
		const wanted = sessionId.replace(/\.jsonl$/i, "");

		const files: string[] = [];
		collect(root, files);

		let best: { path: string; mtimeMs: number } | null = null;
		for (const file of files) {
			if (sessionIdOf(file) !== wanted) continue;
			try {
				const mtimeMs = fs.statSync(file).mtimeMs;
				if (!best || mtimeMs > best.mtimeMs) best = { path: file, mtimeMs };
			} catch { /* raced with a move — skip */ }
		}
		return best ? best.path : null;
	},

	indexSessionsById,
};

export default discovery;
