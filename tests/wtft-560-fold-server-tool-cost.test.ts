import * as assert from "node:assert";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, it } from "node:test";
import { trackSandbox } from "./lib/sandbox";

const dir = trackSandbox(fs.mkdtempSync(path.join(os.tmpdir(), "wtft-560-")));
const projects = path.join(dir, "projects");
process.env.WTFT_CLAUDE_PROJECTS_DIR = projects;
const { parseSessionFile } = await import("../extensions/lib/wtft-parser.ts");

const T0 = Date.UTC(2026, 10, 20, 12, 0, 0);
const turn = (id: string, ts: number, extra: { commands?: string[]; webSearches?: number } = {}) => JSON.stringify({
	type: "message",
	timestamp: new Date(ts).toISOString(),
	message: {
		role: "assistant", id, model: "claude-sonnet-4-6", timestamp: new Date(ts).toISOString(),
		usage: {
			input_tokens: 1000, output_tokens: 100, cache_read_input_tokens: 0, cache_creation_input_tokens: 0,
			...(extra.webSearches ? { server_tool_use: { web_search_requests: extra.webSearches } } : {}),
		},
		content: extra.commands
			? extra.commands.map(command => ({ type: "toolCall", name: "bash", arguments: { command } }))
			: [{ type: "text", text: id }],
	},
}) + "\n";
const session = (id: string, ts: number, cwd: string) =>
	JSON.stringify({ type: "session", version: 3, id, timestamp: new Date(ts).toISOString(), cwd }) + "\n";

const cwd = path.join(dir, "proj");
const childId = "dddd5600-0000-4000-8000-000000000560";
const childDir = path.join(projects, cwd.replace(/[^a-zA-Z0-9]/g, "-"));
fs.mkdirSync(childDir, { recursive: true });
const childFile = path.join(childDir, `${childId}.jsonl`);
fs.writeFileSync(childFile, session(childId, T0 + 2000, cwd) + turn("child-turn", T0 + 2000, { webSearches: 10 }));
const parentFile = path.join(dir, "parent.jsonl");
fs.writeFileSync(parentFile, session("parent-560", T0, cwd) + turn("parent-turn", T0, { commands: ["claude -p 'go'"] }));

const totalOf = (file: string) => parseSessionFile(file).reduce((s, i) => s + i.cost + (i.serverToolCost || 0), 0);

describe("a folded child's web-search fees reach the parent's total, once", () => {
	it("parent total = parent cost + child cost + the child's search fees", () => {
		const child = parseSessionFile(childFile);
		const searches = child[0].serverToolCost;
		assert.ok(searches > 0, "precondition: the child's own turn carries search fees");
		const parent = parseSessionFile(parentFile);
		assert.ok(parent.some(i => i.claudeSubAgentFolds?.some(f => f.id === childId)), "precondition: the parent folds the child");
		const parentOwn = parseSessionFile(parentFile, new Set([fs.realpathSync(childFile)]))[0].cost;
		assert.ok(parentOwn > 0, "precondition: the parent turn has its own cost");
		const want = parentOwn + child[0].cost + searches;
		assert.ok(Math.abs(totalOf(parentFile) - want) < 1e-9, `total ${totalOf(parentFile)}, want ${want}`);
	});
});
