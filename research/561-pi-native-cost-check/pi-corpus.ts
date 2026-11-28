import * as fs from "node:fs";
import * as path from "node:path";
const { parseEntryToInteraction } = await import(process.argv[2]);
const { isModelPriced } = await import(process.argv[3]);
const hist: Record<string, number> = {};
const by: Record<string, [number, number, number]> = {};
const root = path.join(process.env.HOME!, ".pi/agent/sessions");
let n = 0, within = 0, withReasoning = 0, withinR = 0; const worst: [number, string][] = [];
for (const d of fs.readdirSync(root)) for (const f of fs.readdirSync(path.join(root, d))) {
  if (!f.endsWith(".jsonl")) continue;
  let model: string | undefined;
  for (const line of fs.readFileSync(path.join(root, d, f), "utf8").split("\n")) {
    if (!line) continue; let e: any; try { e = JSON.parse(line); } catch { continue; }
    if (e.type === "model_change") model = e.modelId ?? e.model;
    const u = e?.message?.usage; if (e.type !== "message" || e.message?.role !== "assistant" || !(u?.cost?.total > 0)) continue;
    const native = u.cost.total; u.cost.total = 0;
    const t = parseEntryToInteraction(e, undefined, undefined, undefined, model);
    if (!t) continue; const mm = e.message.model ?? model; if (!isModelPriced(mm)) continue; n++;
    const r = (by[mm] ??= [0, 0, 0]); r[0]++;
    const err = Math.abs(t.cost - native) / native; if (err <= 0.01) { within++; r[1]++; } r[2] = Math.max(r[2], err); const k = mm + ' ' + (t.cost / native).toFixed(2); hist[k] = (hist[k] ?? 0) + 1;
    if ((u.reasoning ?? 0) > 0) { withReasoning++; if (err <= 0.01) withinR++; }
    worst.push([err, `${e.message.model ?? model} native=${native} wtft=${t.cost}`]);
  }
}
console.log(by); console.log(hist);
worst.sort((a, b) => b[0] - a[0]);
console.log({ n, within, withReasoning, withinR });
for (const w of worst.slice(0, 8)) console.log(w[0].toFixed(3), w[1]);
