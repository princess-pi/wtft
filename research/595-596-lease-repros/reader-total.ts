// usage: bun reader-total.ts <tag path>: the CLI's own read + dedup, as report.ts does it
import { readTagFileWithVerdict } from "../../extensions/lib/wtft-daemon-lib.ts";
import { deduplicateInteractions } from "../../extensions/lib/wtft-parser.ts";
const r = readTagFileWithVerdict(process.argv[2]);
const d = deduplicateInteractions(r.interactions);
console.log(`reader: interactions=${r.interactions.length} deduped=${d.length} cost=${d.reduce((n, i) => n + i.cost, 0).toFixed(4)} provisional=${JSON.stringify(r.provisional)}`);
