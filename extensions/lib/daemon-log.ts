/**
 * DaemonLog: where a detached daemon's stderr goes. One shared file, rotated
 * by copy-then-truncate so every appending daemon keeps writing to it.
 * docs/spec-daemon-log.md.
 */

import type { StdioOptions } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

export const DAEMON_LOG_MAX_BYTES = 1_000_000;

export function wtftStateDir(env: NodeJS.ProcessEnv = process.env): string {
	return path.join(env.XDG_STATE_HOME || path.join(os.homedir(), ".local", "state"), "wtft");
}

export function daemonLogPath(env: NodeJS.ProcessEnv = process.env): string {
	return path.join(wtftStateDir(env), "daemon.log");
}

export function reapLogPath(env: NodeJS.ProcessEnv = process.env): string {
	return path.join(wtftStateDir(env), "reap.log");
}

const STALE_LOCK_MS = 60_000;

function takeLock(lock: string): boolean {
	try { fs.closeSync(fs.openSync(lock, "wx")); return true; } catch { return false; }
}

export function rotateDaemonLog(file: string, maxBytes: number): void {
	const lock = `${file}.lock`;
	try {
		const st = fs.lstatSync(file);
		if (!st.isFile() || st.size < maxBytes) return;
		if (!takeLock(lock)) {
			// Another process is rotating. One that died holding the lock left it
			// stale: remove it and race for it again, so one taker still wins.
			if (Date.now() - fs.statSync(lock).mtimeMs < STALE_LOCK_MS) return;
			fs.rmSync(lock, { force: true });
			if (!takeLock(lock)) return;
		}
		try {
			// Checked again under the lock: a rotation that finished since the first
			// check has already emptied the file, and copying it now would blank .1.
			if (fs.statSync(file).size < maxBytes) return;
			fs.copyFileSync(file, `${file}.1`);
			fs.chmodSync(`${file}.1`, 0o600);
			fs.truncateSync(file, 0);
		} finally {
			fs.rmSync(lock, { force: true });
		}
	} catch { /* no log yet, or unwritable: the spawn goes on without it */ }
}

export function daemonStdio(file = daemonLogPath()): { stdio: StdioOptions; close(): void } {
	try {
		// Session paths and warnings: this user's to read, no one else's.
		fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
		// A FIFO with no reader would block the open forever.
		const existing = fs.lstatSync(file, { throwIfNoEntry: false });
		if (existing && !existing.isFile()) throw new Error("not a regular file");
		rotateDaemonLog(file, DAEMON_LOG_MAX_BYTES);
		const fd = fs.openSync(file, "a", 0o600);
		try { fs.fchmodSync(fd, 0o600); } catch { /* not ours to change; still logged */ }
		return { stdio: ["ignore", "ignore", fd], close: () => { try { fs.closeSync(fd); } catch { /* already closed */ } } };
	} catch {
		return { stdio: "ignore", close: () => {} };
	}
}

/** Days a reap warning stays in the `reap.<YYYY-MM-DD>.log` archives. */
export const REAP_LOG_RETENTION_DAYS = 100;

/** Takes the reap log by rename, so a daemon's later append starts a new one; returns its
 *  warnings from the last hour, files every line into the archive for its own day, and deletes
 *  archives past REAP_LOG_RETENTION_DAYS. */
export function takeReapWarnings(nowMs: number = Date.now(), env: NodeJS.ProcessEnv = process.env): string[] {
	const live = reapLogPath(env);
	const dir = path.dirname(live);
	const taken = `${live}.taking-${process.pid}`;
	const recent: string[] = [];
	const cutoff = new Date(nowMs - REAP_LOG_RETENTION_DAYS * 86_400_000).toISOString().slice(0, 10);
	try { fs.renameSync(live, taken); } catch { /* nothing to take */ }
	if (fs.existsSync(taken)) {
		const byDay = new Map<string, string>();
		for (const line of fs.readFileSync(taken, "utf8").split("\n")) {
			if (!line.trim()) continue;
			const ts = Date.parse(/^\[([^\]]+)\]/.exec(line)?.[1] ?? "");
			if (!Number.isNaN(ts) && ts > nowMs - 3_600_000) recent.push(line);
			const day = Number.isNaN(ts) ? new Date(nowMs).toISOString().slice(0, 10) : new Date(ts).toISOString().slice(0, 10);
			if (day >= cutoff) byDay.set(day, (byDay.get(day) ?? "") + line + "\n");
		}
		for (const [day, text] of byDay) fs.appendFileSync(path.join(dir, `reap.${day}.log`), text, { mode: 0o600 });
		fs.rmSync(taken, { force: true });
	}
	let names: string[] = [];
	try { names = fs.readdirSync(dir); } catch {}
	for (const name of names) {
		const day = /^reap\.(\d{4}-\d{2}-\d{2})\.log$/.exec(name)?.[1];
		if (day && day < cutoff) fs.rmSync(path.join(dir, name), { force: true });
	}
	return recent;
}
