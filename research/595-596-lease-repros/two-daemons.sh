#!/bin/bash
# usage: two-daemons.sh <older|none> <same|diff> <delay_b_s> <n_turns> [append_turns]
# Starts per-session daemons A and B for one session, measures the tag, kills both by pid.
set -u
D=$(cd "$(dirname "$0")" && pwd); REPO=$(cd "$D/../.." && pwd)
V=$(sed -n 's/.*WTFT_TAGGER_VERSION = "\(.*\)".*/\1/p' "$REPO/extensions/lib/wtft-tagger-version.ts")
MODE=$1 TMPS=$2 DELAY=$3 N=$4 MORE=${5:-0}
case $MODE/$TMPS in older/same|older/diff|none/same|none/diff) ;; *) echo "usage: two-daemons.sh <older|none> <same|diff> <delay_b_s> <n_turns> [append_turns]" >&2; exit 2;; esac
SB=$(mktemp -d "${TMPDIR:-/tmp}/wtft-repro-XXXX") || exit 1; mkdir -p $SB/{tmpA,tmpB,state,config,claude,pi,sessions/wtft-tags}
S=$SB/sessions/aaaaaaaa-0000-4000-8000-000000000001.jsonl
python3 $D/mk-transcript.py $S $N
[ "$MODE" = older ] && echo '{"_hb":{"first":1,"last":1}}' > $SB/sessions/wtft-tags/$(basename $S).wtft-tag.v2.19.0.jsonl
TB=$SB/tmpA; [ "$TMPS" = diff ] && TB=$SB/tmpB
export XDG_STATE_HOME=$SB/state XDG_CONFIG_HOME=$SB/config WTFT_CLAUDE_PROJECTS_DIR=$SB/claude WTFT_PI_SESSIONS_DIR=$SB/pi WTFT_DAEMON_DEBUG=1
TMPDIR=$SB/tmpA node "$REPO/bin/wtft-daemon.mjs" --session $S 2>$SB/a.err & A=$!
sleep $DELAY
TMPDIR=$TB node "$REPO/bin/wtft-daemon.mjs" --session $S 2>$SB/b.err & B=$!
sleep 2.5
[ "$MORE" -gt 0 ] && { python3 $D/mk-transcript.py $S $MORE $N; sleep 2.5; }
alive() { kill -0 $1 2>/dev/null && echo up || echo gone; }
echo "A=$A $(alive $A) B=$B $(alive $B) leaseA=$(cat $SB/tmpA/wtft-daemon-*.pid 2>/dev/null) leaseB=$(cat $SB/tmpB/wtft-daemon-*.pid 2>/dev/null)"
WTFT_TAG_VERSION=$V python3 $D/analyze.py $SB/sessions/wtft-tags
grep -h "gave up\|FATAL" $SB/a.err $SB/b.err | sed 's/^/  /'
kill $A $B 2>/dev/null; wait $A $B 2>/dev/null
echo "SB=$SB"
