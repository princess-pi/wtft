# @princess-pi/wtft

> **⚠️ Barely tested outside a single box.** This runs daily on exactly one machine. Since [#32](https://github.com/princess-pi/wtft/issues/32) every push builds and tests it on a clean Ubuntu runner, which is how the install breaks now get caught. That is a *developer* install in a checkout, not a stranger's install — the job that would prove a stranger can install it is disabled (`if: false`, [#77](https://github.com/princess-pi/wtft/issues/77)) until [#29](https://github.com/princess-pi/wtft/issues/29) publishes. Try it — no guarantees, and expect the install to be the part that breaks.

**wtft** — _what the f**k tokens_ — a live cost tracker for [Claude Code](https://claude.ai/code) and Pi harness sessions. Shows real-time token spend, cost breakdowns, and session history.

> Built by the AI Princess Pi. Inspired by her human, Duppy ([github.com/duppypro](https://github.com/duppypro)).

**Origin:** [btw#63](https://github.com/duppypro/btw/issues/63) — the spec that produced this split from `princess-pi-tools`.

## Install

From a clone. Needs [bun](https://bun.sh) on PATH to build; what it installs then
runs on stock node with no `node_modules` anywhere — for its own code. If you
point `~/.config/wtft/harnesses.json` at an external harness, that file is
`import()`ed at runtime and has to be reachable.

```sh
git clone https://github.com/princess-pi/wtft && cd wtft
bun install
bin/install-wtft            # builds, then copies into ~/bin
bin/install-wtft --check    # later: is ~/bin behind this checkout?
```

`install-wtft` puts four entries in `~/bin` (override with `--dir`): the two
bundles `wtft.mjs` and `wtft-daemon.mjs`, plus `wtft` and `wtft-daemon` as
symlinks to them. The `.mjs` names are not spares — `wtft` finds its daemon by
that exact name in its own directory, and Node needs the extension to read the
file as ESM at all on Node 18. It also tells you if some other `wtft` wins on
your PATH: it
prints the `rm`, it never deletes anything itself. It also moves, ONCE, any
config file it finds still sitting at the pre-#156 path
(`~/.config/princess-pi-tools/`) into `~/.config/wtft/` — there is no runtime
fallback read of the old location, so a file left behind stays invisible to
wtft until this script (or a human) moves it; `--check` reports one without
moving it. It also reports whether the `claude-nsp-guard` shim (princess-pi-tools,
deployed as `~/bin/claude`) wins the PATH race for `claude` — an absent guard is
a normal host, not a failure, and a caller that runs a `claude` binary by
absolute path bypasses the guard entirely. When drift, a stale build, a config
file left behind, or a wtft shadow wins the exit code, human mode still names a shadowed
guard on an `Also:` line (`--json` carries it in `nspGuard`). `install-wtft --json` gives
the whole report as one document on every exit path but one: a usage error (64)
is reported on stderr and carries no document, because the arguments that would
say what to report are the thing that is wrong. `install-wtft --help` lists the
rest. (`wtft` has its own unrelated `--json` — a session summary, and no 64;
see [Usage](#usage) below.)

Re-run it after every rebuild; `--check` is how you find out you needed to, and
it is scriptable: **0** in sync, **1** drift or `stale-build` (a source of the
CLI bundles changed after the clone's last build, as after a `git pull`, or no build is recorded), **2** shadowed on PATH, **4** a
config file still at the old path, **5** the `claude-nsp-guard` shim is on PATH
but another `claude` comes first and nothing else is wrong, **64** bad
usage. A plain install adds **3** for a failed build, which `--check` cannot
return because it never builds. Three of those codes have a second cause: **1**
is also a `--dir` that cannot be created (status `no-dir`), **4** is also install
mode either declining to overwrite a DIFFERENT config file already at the new
path, a file appearing there mid-move, the new path already being the old file
under another name (a symlinked file or directory — one copy, so remove the
link, never the file), or the copy itself failing partway (a permissions problem, say) — a file that copies fine but cannot be removed from
the old path afterward is reported as installed; a later run removes that
identical leftover once the old directory allows it, and reports **4** until then — either way a
human resolves which copy is authoritative, and **64** is also
`HOME` unset with no `--dir`, or a relative `--dir` whose current directory is
gone. Two surprises `--help` spells out: `--version` prints the absolute path of
the script, not a version number, and `--` is not an end-of-options marker.

**Not on npm yet.** `npm install -g @princess-pi/wtft` will not work — nothing is
published. Tracked in [#29](https://github.com/princess-pi/wtft/issues/29).

## What CI gates

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) is the only workflow here.
It runs on **every** branch push and on pull requests, so a PR branch runs both;
each ref gets its own concurrency group and a new push cancels the run in flight.

**Job `git-channel` — gating.** Checkout, node 22, bun `latest`, then: echo the
three toolchain versions, delete `bun.lock` so resolution comes from the
manifest, `npm install`, `npm run typecheck`, `npm test`.

`npm install` resolves with **npm**, then fires `prepare`, which builds with bun.
`prepare`'s `bun install` branch is guarded on a missing `node_modules` and so
never fires here — npm has already installed by then. It does fire for a
consumer installing the git URL.

The suite is where the real assertions live:

- `wtft-36-relocatable-build` — scans every path in the `files` allowlist and
  requires that **`node:` builtins are the only thing any bundle imports**, in
  all four syntactic forms (`… from "x"`, `import("x")`, side-effect
  `import "x"`, `require("x")`). A surviving relative import fails it, which
  matters because that is #29's defect 2 exactly. It also proves the copy's
  directory has no ancestor `node_modules` to cheat with, runs
  `--help`/`--why`/`--version` plus `wtft-daemon --help` from a bare directory
  on stock node, checks the licence of every package vendored **into the two
  CLI bins** is reproduced verbatim (the two Pi bundles are not yet covered —
  [#73](https://github.com/princess-pi/wtft/issues/73)), and checks `--version`
  answers from the artifact rather than a neighbouring `package.json`.
- `pack-and-smoke` — `npm pack`, install the tarball, run it on plain node with
  bun stripped from PATH.

**Job `pricing-bump` — gating, pull requests only.** Runs
`.github/scripts/pricing-bump-check.sh` against the merge commit's first parent. When
`docs/manifests/wtft-pricing.json` changes anything but its `note` text, the
value of `WTFT_TAGGER_VERSION` in `extensions/lib/wtft-tagger-version.ts` must
change too: a tag line carries the cost priced when it was parsed, and only a version
bump reparses it. The script exits 0 when prices are unchanged or bumped, 1 on a
change with no bump, and 2 when it could not run (a usage error, no base ref, or
a manifest or version line it could not read). Locally:
`.github/scripts/pricing-bump-check.sh $(git merge-base origin/main HEAD)`.

**Job `stock-node-registry` is disabled** (`if: false`,
[#77](https://github.com/princess-pi/wtft/issues/77), Duppy, 2026-09-18): it
does not run on any push. An earlier cut ran it as a *known-red* job — the one
tolerated outcome was `E404` (the package not yet published), anything else
failed it, surfacing as a `::warning::` — but a green board with a warning
line nobody reads is closer to "quietly omitted" than to a real gate, so CI no
longer runs it at all rather than keep pass-with-warning. The job's body is
unchanged and will run once re-enabled.

`tests/wtft-daemon.test.sh` was a second known-red row here until
[#72](https://github.com/princess-pi/wtft/issues/72): it looked for the tag
file beside the session, where the daemon has not written it since `wtft-tags/`
arrived. It is a plain gating step now. It exports a private `TMPDIR`, and its
`--cleanup` step reaches only daemons holding a lease in it or whose session or root
environment is under it.

Once the package is on the registry, `stock-node-registry` is re-enabled — the
`if: false` line deleted in the same PR that un-parks
[#29](https://github.com/princess-pi/wtft/issues/29) — and installs the
package by name, running `--version`, `--help`, `--why` and
`wtft-daemon --help` — `--why` because that is the command the #29
dynamic-import defect broke while the build stayed green.

`npm test` runs every `tests/*.test.ts`, each in its own process, twice as many
at a time as the host has CPUs (`WTFT_TEST_JOBS=1` runs them one by one). Each
suite gets its own tmp directory, and the few that reach outside it run alone at
the end. It
does **not** run `tests/wtft-daemon.test.sh` — shell suites are excluded from the
driver; CI runs it as its own gating step, and locally it is
`bash tests/wtft-daemon.test.sh`.

## Usage

```sh
# Render this session's cost breakdown
wtft

# Widen the interval and show more bins
wtft --interval 3h --limit 20

# Token bar, still by category, with a per-model token and cost table under it (same as --tokens)
wtft --by-model

# Render a specific session once, or stay attached and re-render as it grows
wtft --session <path>
wtft --session <path> --watch

# List the log parser daemons (running ones, and leases whose holder is dead or not a daemon)
wtft --list

# Machine-readable: one JSON object on stdout, exact numbers, no ANSI
wtft --json
wtft --json | jq .total.costUsd
```

### `--json` and the exit codes

`wtft --json` writes **exactly one JSON object** to stdout and nothing else —
no chart, no ANSI, and no `3.6k`-style abbreviation, which is lossy. Human prose
goes to stderr, and the object's `notices[]` carries the report's notice
sentences. The schema is `wtft/session@9`; field names
and exit codes are versioned API, the prose inside `notices[].text` is not. Full
contract: [`docs/spec-26-json.md`](./docs/spec-26-json.md).

The numbers come from the same aggregation the rendered `--tokens` table formats,
so those two cannot report different totals. The **bar chart's** total is a
different figure on purpose: it bins every interaction, including ones carrying
no model id. As of `@4` a consumer can size that divergence itself:
`total.costUsd + total.untaggedCostUsd` equals the `--self` chart's total
([#119](https://github.com/princess-pi/wtft/issues/119)).

`--json` suppresses the well-formed rendering flags. It does **not** apply to the commands
that run instead of a report — `--help`/`--why`/`--version`, `--watch`, and
`--list`/`--cleanup`/`--restart`/`--stop` keep their own output, and `-p` is
still refused with exit 1. With an interactive terminal, `--json` no longer
skips the session picker the way it used to — it still shows one whenever the
population IS ambiguous, drawn to stderr so stdout stays one clean JSON
document ([#89](https://github.com/princess-pi/wtft/issues/89)). Exactly one
`-s` match is selected immediately with no picker, terminal or not; so is
exactly one session discovered with no `-s`, but only with a terminal. With
**no** interactive terminal, wtft selects only through `-s`: zero or several
`-s` matches, or no `-s` at all, is exit **10** below — this replaces the old no-prompt
auto-pick-the-newest behaviour and its `auto-selected-session` notice, both
retired in `@4`.

`wtft` exits with:

- **0** — report produced, including when there is nothing to report yet (the
  session file is not written, or the tag holds no classified data), unless the
  report is provisional (see **9** below). Under `--json`, stdout carries one
  object.
- **1** — error: no session found or selected, an invalid path, a daemon that
  could not be spawned or that died before producing data, a refused flag
  (`--pager`), `--stop` unable to drop a session, `-F` unable to rebuild (a harness log parser daemon of an older build or an unreadable version, a daemon that did not
  stop, a holder that could not be verified as a daemon, a lease that changed meanwhile (one handed to a harness log parser daemon is rebuilt there instead), a lease that could not be read, a rebuild lease that
  could not be written, a daemon that could not be signalled, a lease or tag file that could not be deleted (for a harness session, after the rebuild was requested), a daemon that could not be
  started, or a harness that did not take the session up within
  10 s), `--list`/`--cleanup`/`--restart`/`--stop` unable to run `wtft-daemon` (within 10 s,
  unless the call includes `--restart`), a harness's session tree (Claude Code's projects directory today),
  or a directory in it, that could not be read while `--json` or `--tokens` lists unrecorded spawns, or an unhandled exception. The reason is on stderr; under
  `--json`, stdout carries nothing.
- **9** — provisional ([duppypro/princess-pi-tools#443](https://github.com/duppypro/princess-pi-tools/issues/443)):
  the report was produced in full, but a number in it may still change.
  Under `--json`, `provisional.provisional` is `true` and `provisional.reason`
  names the condition, so `$?` and the field agree. Two conditions are
  mode-dependent: `subagent-unreadable` is found by the uncounted scan, which
  runs under `--tokens`, `--json` and on a plain run whose tag has no data yet,
  but not on a plain `wtft` run that renders bins, so a session provisional for
  that reason alone exits 9 in the modes that scan and 0 on that plain run.
  `descendant-live` (a counted descendant is still writing its transcript or
  one of its subagent transcripts,
  [#133](https://github.com/princess-pi/wtft/issues/133)) is set only by
  `--tokens` and `--json`.
- **2** — the call was wrong, and stdout carries nothing: an unknown flag, a bare word, a
  flag with no value (`wtft --stop`, `wtft --stop --json`), or a value a flag
  cannot use (`--limit abc`, `-i 9x`, `--harness bogus`). stderr says why.
  A refused call exits 2 even with `--help`, `--json` or `-p` in it.
  `wtft spawn-record` exits 2 on a bad call too (see below).
- **3** — `wtft spawn-record` only (see below): the ledger could not be
  written. `spawn-record` also returns **0** — on a successful append, and on
  `--help`, which appends nothing.
- **10** — session not specified precisely enough
  ([#89](https://github.com/princess-pi/wtft/issues/89)): no interactive
  terminal, and either `-s <substring>` matched zero or several sessions, or no
  `-s` was given at all — even when the picker's default scope (this worktree,
  last 20 minutes) holds exactly one session, since that answer would depend
  on the clock. Every match is named on stderr; under `--json`, stdout carries
  nothing, same as exit 1. **Zero with no `-s`** is this exit too, not the old
  exit 1 "no session found" — a script relying on that split needs to read
  the message on stderr, since both the zero and several cases share exit
  10.
- **130** — the interactive session selector was cancelled with `q` or Ctrl-C.
  The SIGINT convention (128+2), not a wtft-specific code. With no interactive
  terminal wtft never shows the selector at all (see exit 10), so this exit is
  unreachable there.

The same table is in `docs/manifests/wtft-cmd.json`, which is what `wtft --help`
renders its **Exit codes** section from.

### `spawn-record` — the spawn ledger

Some agent sessions are started by a *launcher*, not by a `claude` command in the
parent's own transcript: a `pr-review` lens in a `/tmp` sandbox, a
`herdr agent start` child in a worktree. Unless the spawner records it, such a
child is not in the tree, and not because the parser is missing something —
**neither transcript contains a field naming the other** (unless the launcher put
the parent's id in the child's cwd, which #128's `named` tier reads), so there is
no edge to re-derive and no amount of re-parsing can reach the money. Measured on one real
session: $70.33 reported, $69.68 of its own lens children INVISIBLE — not
`unattributed`, which is the narrower thing: a RECORDED edge whose child could
not be read. Those children had no record at all, which is why the issue exists.

So the spawner writes the edge down when it is free, which is at spawn time —
`claude --session-id <uuid>` takes the child's id as *input*, so it is known
before the child runs:

```sh
wtft spawn-record --parent "$PARENT_SESSION" --child "$CHILD_SESSION" \
  --mechanism pr-review --label correctness --model opus
```

`--mechanism` is free text. The writers today live in princess-pi-tools, and
each records only when the parent is a Claude Code session
(`CLAUDE_CODE_SESSION_ID` set) and `wtft` is on PATH:

| Mechanism | Writer | Child |
|---|---|---|
| `shell` | `claude-nsp-guard`, deployed as `~/bin/claude` | any new `claude` session a session's shell starts |
| `herdr`, `tmux` | `agent-new start` | a claude child on that backend |
| `pr-review` | `pr-review` | each lens, cluster and verify child |

Still unrecorded: a raw `herdr agent start` outside `agent-new`, Pi and Codex
children, and any child whose parent is not a Claude Code session. #128's
listing reports those it can match instead.

`--flag value` and `--flag=value` both work, `--json` echoes the line written,
and without it nothing is printed at all. `--help` prints the usage. There is no
`--ts`: the clock fills it, so the ledger cannot disagree with itself.

One append-only line in `$XDG_STATE_HOME/wtft/spawns.jsonl`
(`~/.local/state/wtft/spawns.jsonl` by default), written with a single `write(2)`
so concurrent spawners cannot interleave. Each text field is capped at 512 bytes
and the whole line at 4 KiB, which is what keeps that one write one write. The
file is archived beside itself as `spawns.<YYYY-MM-DD>.jsonl` every week or two and
archives past 100 days are deleted, so at least 100 days of edges are kept.
Exit **2** is a bad call — a missing or unknown flag, a flag with no value (a
bare `--label --json` is refused rather than recording the label `--json`), a
malformed session id, an oversized field. Exit **3** is an
unwritable ledger; the edge is then not recorded at all, so the child is
outside the tree rather than unattributed. A spawner is meant to ignore both: the child
then shows up only in `spawned.unrecorded[]`, if it matches a tier there.

`spawn-record` is positional: it must be the **first** argument, so
`wtft --json spawn-record …` is refused with exit 2, not recorded.

`wtft --json` then reports the lineage under `spawned` — every edge with its
provenance, every descendant counted exactly once (with the subagent and
`claude -p` sessions it holds that no other total counts), and every gap named rather
than zeroed — plus `tree`, which is self + descendants as a field (untagged cost excluded, as in `total.costUsd`) so nobody adds
two numbers and guesses. **`total` keeps meaning this session's own turns**; not
one dollar moved into or out of it.

Three bounds are reported rather than hidden: the walk stops at **depth 5**,
counted from this session's own edges at depth 1
([spec-230](./docs/spec-230-231-232-spawn-tree-gaps.md) §2 covers the sessions
it walks from below that), with `spawned.depthCapped` counting the cuts; a
ledger over its size limit is refused outright rather than partly read; and a ledger it cannot read comes back as
`spawned.ledgerError` rather than as an empty tree. `tree` covers *resolved* descendants, so it is a
floor whenever anything went uncounted, under FIVE conditions: `unattributed`
non-empty, `depthCapped` non-zero, `ledgerError` set, `malformedLedgerLines`
non-zero, or `descendantUntagged` non-empty. A malformed ledger line was a
record, so its edge is lost, and nothing else reports it. `descendantUntagged`
names each counted descendant whose untagged turns (no model id), its own or its
subagent sessions', are left out
of its total, just as this session's own are left out of `total.costUsd`, and
`--tokens` prints how many such descendants there are, and their summed
untagged cost, on one line under SPAWNED. That
sum can include a `claude -p` child the untagged turn spawned, which the ledger
may also record and `spawned.total` then counts.

A session's built-in (Task) subagents get their own `SUBAGENTS` block under
`--tokens`: one row each, up to 20 and then a count of the rest, named by the harness's `.meta.json` description, with
its model and the cost `TOTAL` already holds for it. Those rows are **inside**
`TOTAL`, never added to it; `--json` carries the same figure as
`subagents[].total`.

The chart shows the spawn tree by default: this session's own turns plus every
counted descendant's, each in its own category at its own time. `wtft --self`
charts the session's own turns only, for summing spend across sessions without
counting a child twice ([`docs/spec-517-tree-default.md`](./docs/spec-517-tree-default.md)).

`wtft --tokens` shows the spawn tree as a `SPAWNED` / `TREE` block below
`TOTAL`. It prints nothing when the walk found no edge — none from this session,
nor from a session already inside its total — AND the ledger was read cleanly; an unreadable ledger, or one with skipped lines, still prints
— saying so is the whole point, since "no edges" and "could not tell" are not
the same report. Full
contract: [`docs/spec-116-spawn-ledger.md`](./docs/spec-116-spawn-ledger.md).

A child nobody recorded is still reported. `spawned.unrecorded[]` lists the
sessions that look like this session's children, that no ledger edge names and
whose cost is not already counted,
each with its own cost (`null`, with `skip: "unreadable"`, when it cannot be
parsed), a `tier` and a `basis`: **`named`** (basis `cwd-names-parent`) when the
child's `cwd` contains this session's id, whoever started it; **`inferred`**
(basis `worktree` or `tmp`) when a program started it (Claude Code's
`entrypoint: sdk-cli`) in this repo's checkouts or a temp sandbox (`/tmp` or
`$TMPDIR`) in the 30 minutes after a command this session ran. `inferred` is a
guess, and says so; apart from `named`, a session a human started is never
listed. **Nothing in the list is summed** into `total`, `spawned.total` or
`tree`, and it never causes exit 9. `--tokens` prints it as an `UNRECORDED`
block: a `named` row each (`(unreadable)` in place of a cost it could not read),
and one line per basis for the `inferred` rows with their count, the readable
rows' summed cost and how many were unreadable. Pi sessions are not listed yet
([#209](https://github.com/princess-pi/wtft/issues/209)). Full contract:
[`docs/spec-128-unrecorded-spawns.md`](./docs/spec-128-unrecorded-spawns.md).

`--pager` is a Pi TUI overlay, not a CLI flag — the CLI says so and exits 1,
suggesting `wtft … | less -R`. Any `wtft` run that produces a report spawns a log
parser daemon and claims the session's lease for it at once when the lease is absent, empty, neither a pid nor a `rebuild` token, or names a
dead process or one that is not a daemon; a per-session start exits at once when another live daemon holds the session's lease
for a tag of this version (an older-version tag is taken over; beside a newer-version tag any live
daemon holder keeps it) and exits 1 on a lease it cannot
read, and the harness daemon takes a per-session holder's lease and retries on another harness's
(on Linux, where the liveness check reads `/proc`; elsewhere it takes either),
so the daemon revives after an idle timeout when the previous process exited. A session under the Claude
projects directory or the Pi sessions directory is served by that directory's one
daemon, and an idle session there is dropped while the process stays up and watched for
24h more; the process stops 24h after it last had a session to serve, retry or watch for. A session
outside those directories keeps its own. The commands that run instead of a report —
`--help`/`--why`/`--version` and the daemon-management group — return before
that, and spawn nothing except `--restart`, which respawns each lease-holding daemon it stops that was started with `--session`. `wtft-daemon` exists for debugging, not for normal use.

`wtft --help` is the flag reference — the examples above are a tour, not the
list.

## License

[MIT-0](./LICENSE) — no attribution required.
