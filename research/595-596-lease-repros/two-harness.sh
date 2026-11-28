#!/bin/bash
# usage: two-harness.sh <same|diff> <n_turns> <append_turns>
# Two --harness claude daemons for one session under the root, TMPDIR shared or not.
set -u
D=$(cd "$(dirname "$0")" && pwd); REPO=$(cd "$D/../.." && pwd)
V=$(sed -n 's/.*WTFT_TAGGER_VERSION = "\(.*\)".*/\1/p' "$REPO/extensions/lib/wtft-tagger-version.ts")
TMPS=$1 N=$2 MORE=$3
case $TMPS in same|diff) ;; *) echo "usage: two-harness.sh <same|diff> <n_turns> <append_turns>" >&2; exit 2;; esac
SB=$(mktemp -d "${TMPDIR:-/tmp}/wtft-repro-XXXX") || exit 1; mkdir -p $SB/{tmpA,tmpB,state,config,pi,claude/-proj}
S=$SB/claude/-proj/bbbbbbbb-0000-4000-8000-000000000001.jsonl
python3 $D/mk-transcript.py $S $N
TB=$SB/tmpA; [ "$TMPS" = diff ] && TB=$SB/tmpB
export XDG_STATE_HOME=$SB/state XDG_CONFIG_HOME=$SB/config WTFT_CLAUDE_PROJECTS_DIR=$SB/claude WTFT_PI_SESSIONS_DIR=$SB/pi WTFT_DAEMON_DEBUG=1
TMPDIR=$SB/tmpA node "$REPO/bin/wtft-daemon.mjs" --harness claude --session $S 2>$SB/a.err & A=$!
sleep 1
TMPDIR=$TB node "$REPO/bin/wtft-daemon.mjs" --harness claude --session $S 2>$SB/b.err & B=$!
sleep 2.5
python3 $D/mk-transcript.py $S $MORE $N; sleep 3
alive() { kill -0 $1 2>/dev/null && echo up || echo gone; }
echo "A=$(alive $A) B=$(alive $B) leaseA=$(cat $SB/tmpA/wtft-daemon-*.pid 2>/dev/null) leaseB=$(cat $SB/tmpB/wtft-daemon-*.pid 2>/dev/null) A=$A B=$B"
WTFT_TAG_VERSION=$V python3 $D/analyze.py $SB/claude/-proj/wtft-tags
(cd "$REPO" && bun $D/reader-total.ts $SB/claude/-proj/wtft-tags/*.v$V.jsonl)
kill $A $B 2>/dev/null; wait $A $B 2>/dev/null
echo "SB=$SB"
