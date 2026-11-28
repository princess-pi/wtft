import json, sys, glob, os
# usage: analyze.py <tags dir>; prints counts over the current-version tag
for p in sorted(glob.glob(os.path.join(sys.argv[1], "*.v" + os.environ["WTFT_TAG_VERSION"] + ".jsonl"))):
    lines = open(p).read().splitlines()
    turns = [json.loads(l) for l in lines if l.startswith('{"t"')]
    ids = [t["id"] for t in turns if "id" in t]
    noid = [t for t in turns if "id" not in t]
    best = {}
    for t in turns:
        if "id" in t: best[t["id"]] = max(best.get(t["id"], 0), t["c"])
    dedup_cost = sum(t["c"] for t in noid) + sum(best.values())
    bad = sum(1 for l in lines if l and not l.startswith("{"))
    print(f"turn_lines={len(turns)} id_lines={len(ids)} unique_ids={len(set(ids))} idless_lines={len(noid)} "
          f"offsets={sum(1 for l in lines if '\"offset\"' in l)} unparseable={bad} reader_cost={dedup_cost:.4f}")
