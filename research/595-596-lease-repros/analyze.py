import json, sys, glob, os
# usage: WTFT_TAG_VERSION=<v> analyze.py <tags dir>; counts over the current-version tag, cost deduplicated by id
paths = sorted(glob.glob(os.path.join(sys.argv[1], "*.v" + os.environ["WTFT_TAG_VERSION"] + ".jsonl")))
if not os.environ["WTFT_TAG_VERSION"] or not paths:
    sys.exit(f"no v{os.environ['WTFT_TAG_VERSION']} tag in {sys.argv[1]}")
for p in paths:
    lines = open(p).read().splitlines()
    turns = [json.loads(l) for l in lines if l.startswith('{"t"')]
    ids = [t["id"] for t in turns if "id" in t]
    noid = [t for t in turns if "id" not in t]
    best = {}
    for t in turns:
        if "id" in t: best[t["id"]] = max(best.get(t["id"], 0), t["c"])
    dedup_cost = sum(t["c"] for t in noid) + sum(best.values())
    bad = sum(1 for l in lines if l and not l.startswith("{"))
    offsets = sum(1 for l in lines if '"offset"' in l)
    print(f"turn_lines={len(turns)} id_lines={len(ids)} unique_ids={len(set(ids))} idless_lines={len(noid)} "
          f"offsets={offsets} unparseable={bad} dedup_cost={dedup_cost:.4f}")
