// Leads 5 and 6: bytes/files read by session discovery on this host's real trees (read-only).
// usage: bun lead56.ts <case>   cases: pi-legacy | pi-worktrees | pi-worktree | auto-legacy | cc-legacy
const W = new URL("../../extensions/lib", import.meta.url).pathname;
const H = await import(W + "/harness/session-cwd.ts");
const { discoverSessions } = await import(W + "/session-selector.ts");
const target = process.argv[3] === "none" ? undefined : (process.argv[3] ?? process.cwd());
const c = process.argv[2];
const opts: any = { "pi-legacy": undefined, "cc-legacy": undefined, "auto-legacy": undefined,
	"pi-worktrees": { scope: "worktrees", windowMs: null }, "pi-worktree": { scope: "worktree", windowMs: null },
	"pi-worktrees-20m": { scope: "worktrees", windowMs: 20 * 60e3 }, "auto-all": { scope: "all", windowMs: null } }[c!];
if (process.argv[4] && opts) opts.windowMs = ({ "20m": 20*60e3, "1h": 3600e3, "1d": 86400e3, "1w": 7*86400e3, all: null } as any)[process.argv[4]];
const harness = c!.startsWith("pi") ? "pi" : c!.startsWith("cc") ? "claude-code" : "auto";
H.resetCwdCache();
const t0 = performance.now();
const found = discoverSessions(harness, target, opts);
const ms = performance.now() - t0;
console.log(JSON.stringify({ case: c, harness, target, candidates: found.length, ms: Math.round(ms),
	tailReads: H.getCwdReadCount(), tailMB: +(H.getCwdBytesRead() / 1e6).toFixed(1), claudeDirWalks: H.getDirWalkCount() }));
// argv[4]: optional picker window label (20m|1h|1d|1w|all) overriding the case's windowMs, for pi-worktrees sweeps.
