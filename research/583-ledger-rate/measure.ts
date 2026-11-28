// Usage: bun research/583-ledger-rate/measure.ts [state-dir]  →  per-UTC-day bytes of spawn records, split by origin.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = process.argv[2] ?? path.join(process.env.XDG_STATE_HOME ?? path.join(os.homedir(), ".local/state"), "wtft");
const days = new Map<string, { test: number; real: number }>();
for (const f of fs.readdirSync(dir).filter(n => /^spawns(\.\d{4}-\d{2}-\d{2})?\.jsonl$/.test(n))) {
	for (const line of fs.readFileSync(path.join(dir, f), "utf8").split("\n")) {
		if (!line.trim()) continue;
		let day = "unparsed", cwd = "";
		try { const r = JSON.parse(line); day = String(r.ts).slice(0, 10); cwd = String(r.cwd ?? ""); } catch {}
		const d = days.get(day) ?? { test: 0, real: 0 };
		d[/test|fixture/.test(cwd) ? "test" : "real"] += Buffer.byteLength(line) + 1;
		days.set(day, d);
	}
}
const rows = [...days].sort(([a], [b]) => a.localeCompare(b));
const peak = (k: "test" | "real" | "all") => Math.max(...rows.map(([, d]) => k === "all" ? d.test + d.real : d[k]));
console.log("day\treal_bytes\ttest_bytes");
for (const [day, d] of rows) console.log(`${day}\t${d.real}\t${d.test}`);
console.log(`\npeak real day: ${peak("real")} bytes; peak day, all records: ${peak("all")} bytes; days: ${rows.length}`);
