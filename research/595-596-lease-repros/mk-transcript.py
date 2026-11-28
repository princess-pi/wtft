import json, sys, datetime
# usage: mk-transcript.py <out> <n_turns> [start_index]
out, n = sys.argv[1], int(sys.argv[2]); start = int(sys.argv[3]) if len(sys.argv) > 3 else 0
t0 = datetime.datetime(2026, 11, 28, 12, 0, 0, tzinfo=datetime.timezone.utc)
with open(out, "a") as f:
    for i in range(start, start + n):
        iso = (t0 + datetime.timedelta(seconds=i)).isoformat().replace("+00:00", "Z")
        msg = {"role": "assistant", "model": "claude-sonnet-4-6", "timestamp": iso,
               "usage": {"input_tokens": 1000, "output_tokens": 100, "cache_read_input_tokens": 0, "cache_creation_input_tokens": 0},
               "content": [{"type": "text", "text": f"turn {i}"}]}
        if i % 2 == 0: msg["id"] = f"msg_{i:06d}"
        f.write(json.dumps({"type": "message", "timestamp": iso, "message": msg}) + "\n")
