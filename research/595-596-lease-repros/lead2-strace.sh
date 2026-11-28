#!/bin/bash
# usage: lead2-recreate.sh <n_turns> <b_delay_s> <append_bursts>
# A starts over an older-version tag; the tag reappears (an old daemon's late heartbeat);
# B starts while A is live and serving, while turns keep arriving. Same TMPDIR.
set -u
D=$(cd "$(dirname "$0")" && pwd); REPO=$(cd "$D/../.." && pwd)
V=$(sed -n 's/.*WTFT_TAGGER_VERSION = "\(.*\)".*/\1/p' "$REPO/extensions/lib/wtft-tagger-version.ts")
N=$1 DELAY=$2 BURSTS=$3
SB=$(mktemp -d "${TMPDIR:-/tmp}/wtft-repro-XXXX"); mkdir -p $SB/{tmpA,state,config,claude,pi,sessions/wtft-tags}
S=$SB/sessions/aaaaaaaa-0000-4000-8000-000000000001.jsonl
OLD=$SB/sessions/wtft-tags/$(basename $S).wtft-tag.v2.19.0.jsonl
python3 $D/mk-transcript.py $S $N
echo '{"_hb":{"first":1,"last":1}}' > $OLD
export TMPDIR=$SB/tmpA XDG_STATE_HOME=$SB/state XDG_CONFIG_HOME=$SB/config WTFT_CLAUDE_PROJECTS_DIR=$SB/claude WTFT_PI_SESSIONS_DIR=$SB/pi WTFT_DAEMON_DEBUG=1
WTFT_DAEMON_DEBUG= strace -f -qq -o $SB/a.strace -P $SB/sessions/wtft-tags/$(basename $S).wtft-tag.v$V.jsonl -e trace=write,pwrite64 -e inject=write,pwrite64:delay_enter=${ADELAY_US:-0} node "$REPO/bin/wtft-daemon.mjs" --session $S 2>$SB/a.err & A=$!
sleep ${ASLEEP:-0.3}
AN=$(cat /proc/$A/task/*/children | tr -d ' '); echo "A node pid=$AN lease=$(cat $SB/tmpA/wtft-daemon-*.pid)"
( for r in $(seq 300); do echo '{"_hb":{"first":1,"last":2}}' > $OLD; sleep 0.01; done ) & R=$!
( k=$N; for b in $(seq $BURSTS); do python3 $D/mk-transcript.py $S 50 $k; k=$((k+50)); sleep 0.05; done ) & W=$!
sleep $DELAY
node "$REPO/bin/wtft-daemon.mjs" --session $S 2>$SB/b.err & B=$!
wait $W; kill $R 2>/dev/null; sleep 3
A=$AN
alive() { kill -0 $1 2>/dev/null && echo up || echo gone; }
echo "expected_turns=$((N + 50*BURSTS)) A=$(alive $A) B=$(alive $B) lease=$(cat $SB/tmpA/wtft-daemon-*.pid) A=$A B=$B"
WTFT_TAG_VERSION=$V python3 $D/analyze.py $SB/sessions/wtft-tags
grep -h "gave up" $SB/a.err $SB/b.err | sed 's/.*gave up .*lease now reads/  gave up, lease reads/'
kill $A $B 2>/dev/null; wait $A $B 2>/dev/null
