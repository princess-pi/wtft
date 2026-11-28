# WTFT

Where The F\*\*\*ing Tokens?! — the cost-auditing widget and CLI for coding-agent sessions.

> Bare issue numbers in this glossary that predate wtft's own numbering refer to
> **princess-pi-tools** (the source repo). Where the glossary names a file, it names this
> repo's copy.

## Language — WTFT

**Daemon**:
The log parser daemon (`bin/wtft-daemon.ts` / `wtft-daemon.mjs`, launched by
`extensions/lib/wtft-daemon-lib.ts`) that classifies each interaction and writes
pre-computed entries to a tag file so the CLI and Pi widget don't re-parse the whole
log on every read. A session under the Claude projects root (`WTFT_CLAUDE_PROJECTS_DIR`,
default `~/.claude/projects`) or the Pi sessions root (`WTFT_PI_SESSIONS_DIR`, default
`~/.pi/agent/sessions`) is served by that root's one process, which serves only the
sessions a reader asked for (and what they spawned), and never adopts or tags the rest of
the root. Finding a Pi session's subagent sessions reads the first line of each sibling file. A
session outside those roots keeps its own process, polling every 667ms; the harness daemon
reads on `fs.watch` plus a 250 ms sweep that stats each transcript at most every 667 ms. The tag file and
the pid lease stay per session. After `WTFT_DAEMON_IDLE_MS` (default 24h) with no activity (a
new turn, a subagent record written, or a poll of a session not yet written; never within the
startup grace), the per-session process
exits, and the harness daemon drops that session and its lease; the next write to its own transcript,
or the next request, adopts it again; while that harness daemon runs, the write alone does.
A session dropped for idling is forgotten 24h after it was dropped unless written first, or
within a minute of its transcript being deleted, and a harness daemon left with nothing to
serve or watch for 24h after that stops. One whose root is removed stops too, passing the
sessions it served, was retrying and had dropped for idling to the next one. A harness daemon
also stops when its root pid file is removed or names another pid, and exits 1 when that file
cannot be read. A per-session process also exits when its session is removed, when the session
is still unwritten after 1 h, and when its lease names another holder. Spawned on Pi
`session_start` and `agent_end`, by `/wtft -F`, on a CLI report, by `r` in `--watch`, and by `wtft-daemon --restart`. A per-session process is revived after an idle exit and replaced on a
version bump, and a harness daemon from an older tagger is replaced (SIGTERM, SIGKILL after 2 s) by the next start
from a newer one. On Linux, a live harness
daemon is left running; a later start asks it for the session and may point the session's lease
at it, never over `rebuild` or a holder it identifies as another live daemon, which
it does by reading `/proc/<pid>/cmdline`. Health is one answer, `health()` in
`wtft-daemon-lib.ts` over `extensions/lib/daemon-health.ts`, rendered via `renderDaemonStatus()`.

*Two registers, one concept.* Say **"log parser daemon"** in high-level user-facing prose — doc
headings, the first mention in any `--help` or manifest description, anywhere a reader is meeting
the process for the first time. Say **"daemon"** as the shorthand everywhere the referent is
already established: code, variable and file names, inline comments, terse operational output
(`Cleaned up 3 daemons.`), and secondary explanations. The long form teaches what it does; the
short form is what you call it once you know. Neither is a synonym to be swapped freely — pick by
whether the reader needs teaching.

*Tie-break, when "first mention" is ambiguous.* Scope it to **the surface a reader sees in one
screen**, not to the file. A `--help` block whose header already says "Log parser daemon" has
established the referent, so its flag lines say "daemon". A manifest `desc` string is
independently addressable — `--why` and per-flag lookups render it with no header above it — so
each one carries the full form itself. Same rule, opposite outcomes, because the unit of reading
differs.

*When the long form does not fit.* Fixed-width surfaces — ASCII box diagrams, aligned help
columns, the title-line status indicator — take the shorthand, and the surrounding prose does the
teaching. Never widen a box or truncate a word to force the long form in. `wtft-daemon` in a
diagram needs no gloss at all when the section heading above it already says "Log parser daemon";
the parenthetical `(log parser)` is not a third name.
_Avoid_: bare "log parser" (always promote to "log parser daemon"), watcher, background process,
session parser

**Lease** (#270):
The per-session file `$TMPDIR/wtft-daemon-<hash>.pid` whose whole content names who serves the
session, or the daemon just spawned to serve it: a daemon's pid, or the token `rebuild` that `wtft -F` can leave for a harness-served
session and that any daemon leaves for a session whose tag it could not write, or could not read or
truncate at start. Every claim, release and
replacement goes through `extensions/lib/lease.ts`: a claim is an exclusive hard link, made by the
daemon itself or, the moment it spawns one, by its spawner for the child's pid (#281; the
spawner leaves a `rebuild` token or a live daemon holder alone (a live process that is not a daemon is displaced, spec-holder); it takes the claim back for a child
already dead, and the CLI's startup wait for one it sees exit), a release
unlinks only a lease that still holds what the caller read (and, when the caller hands over the
identity it observed, on that inode), a replacement is a rename, after waiting for the lease's lock. A harness daemon's root pid file is a different
file.
_Avoid_: lock file, session pid file

**Daemon roster** (#442):
`$XDG_STATE_HOME/wtft/roster/<pid>.json`, one per daemon process, naming the tag file of every
session that process serves (`extensions/lib/daemon-roster.ts`). It is rewritten when that list
changes or the file has gone; an empty list removes it, so a harness serving nothing has none.
Token Budget reads the roster directory to find tag files written in the last 2 minutes, instead
of walking the session trees. A stopped daemon's roster stays while one of its tags is still in that window; then Token Budget's next read, or the next
start of any daemon that gets past its own lease or root claim, deletes it. A roster directory Token Budget cannot list, or (on Linux, where it can identify the daemon) a running daemon's roster it cannot read, or a tag such a roster lists that it cannot stat or read, is a **roster error**, shown beside the spend it could read rather than silently counted as none. Not the **Lease** (per session: who serves
it) and not the harness hand-off `.served` (per harness root: what the next harness adopts).
_Avoid_: active index, served list

**Root pid file** (harness pid file):
`$TMPDIR/wtft-harness-<claude|pi>-<hash>.pid`, one per harness root, naming the harness daemon
that holds that root. Claimed exclusively at start; a harness daemon that finds it removed,
empty, or naming another pid stops. Beside it: `.<pid>.version` (that holder's tagger version),
`.focus.d/` (focus requests) and `.served` (the hand-off).
_Avoid_: harness lock

**Harness daemon**:
The log parser daemon started with `--harness <claude|pi>`: one process per harness root that
serves every session readers asked for under it (Daemon, above). Distinct from a **Harness**
(below), the coding-agent runtime. The daemon's own text shortens it to "the harness".
_Avoid_: harness process

**Focus request**:
A file `<requester pid>.request` in the root pid file's `.focus.d/` directory,
`{"pid":<harness pid>,"path":…}`, that
asks the running harness daemon to serve a session it may not serve yet. The harness claims each
by renaming it, and serves a path under its root whichever pid it names.

**Hand-off**:
The root pid file's `.served` file: one JSON line per session the harness daemon serves (and
still holds the lease of, or whose lease reads `rebuild`), is retrying to adopt, or
dropped for idling; rewritten whenever that text changes while it holds the root, and removed
when the list is empty. The next harness daemon on that root takes the file, adopts the served
and retrying sessions and watches the idle ones. A harness that no longer holds the root writes none.

**Daemon health reason** (the code) / **status text** (the sentence):
Two different things, deliberately (#179). A **health reason** is one of the machine-readable
codes on the `DaemonHealthReason` union, listed in `docs/spec-daemon-health.md` §3. It is the contract: control flow compares codes,
and `tsc` rejects a typo'd comparison. **Status text** is what the user sees, looked up from
`DAEMON_REASON_TEXT` by `daemonReasonText()` and rendered by `renderDaemonStatus()`, which also
composes the live, idle and stopped lines; `--watch` prints its own "reading..." line.
Reword the text freely — nothing reads it. Renaming a code is a breaking change.

Say "health reason" (or "the code") when you mean the value a program branches on; say "status
text" when you mean the words in the indicator. They were one `string` field until #179, which is
what let a rename in #165 nearly regress #124's startup grace window.
_Avoid_: using "reason" alone for the displayed sentence; "status string" for the code

**Interval**:
The user-specified size+unit that decides how interactions are grouped — the `-i, --interval`
value (e.g. `4h`, `5t`), parsed by `parseInterval()` into an `IntervalConfig`. An interval is a
*request*; a bin (below) is the concrete result of applying one.
_Avoid_: Bucket (see the Bin/Bucket split below), window, period ("window" is reserved for the
picker's **Time window**)

**Bin**:
The concrete time-or-turn slot an interaction is grouped into, computed by `getBinInfo()` from
an `IntervalConfig` and a timestamp — e.g. "the `22:00` bin" or "turn-bin `000010`". Binning
happens identically regardless of render mode; every render bins first, then decides how to
display each bin's total.
_Avoid_: Bucket — reserved for the render mode, not the grouping unit. This split is intentional:
`getBinInfo()` never returns anything the code itself calls a "bucket," but comments and prose
sometimes use "binned"/"bucket" as loose synonyms for this concept. They are not the same word
in the type system (`IntervalConfig`, `mode: "bucket" | "cumulative"`) and should not be treated
as interchangeable in new prose.

**Bucket (mode)**:
One of the two render modes, set by `-b/--bucket` (the other is `-c/--cumulative`, default):
each bin's bar shows that bin's own total rather than a running sum. The number columns are the
same in both modes: the total columns accumulate either way, so only the bar differs.
`mode: "bucket" | "cumulative"`, parsed from `-b/-c` in `wtft-cli-shared.ts` and passed through
`chartLines` and `buildWtftLines` to `renderWtftChart`. Not a grouping
concept — see Bin above. Also overloaded once, harmlessly: `renderWtftChart()` in
`wtft-chart.ts` has an unrelated local variable named `buckets` (a `Map` used for
cost-based collision resolution, positioning same-column markers) in the `else` branch of its
cost-unit `if (mode === "cumulative")` — i.e. inside *bucket*-mode, cost-unit rendering only;
bucket-mode rendering under `--tokens` has no `buckets` Map, it uses `BLOCK_BUCKET` instead.
It is not the `-b/--bucket` flag and should not be confused with it when reading that
function.
_Avoid_: Bin (see above), interval

**Cumulative (mode)**:
The default render mode (`-c/--cumulative`), unless the config sets the mode: each bin's bar shows the running sum of cost, or of
tokens under `--tokens`, up to and including that bin, not just that bin's own total. Each
category draws its earlier bins as `█` and its share new this bin as `✨` (#413), to within a
cell or two. The cost bar
guarantees monotonically non-decreasing widths per category (#106).
_Avoid_: Running mode, total mode

**Session**:
One coding-agent conversation's append-only `.jsonl` log — the unit wtft parses, classifies, and
renders costs for. Identified by a UUID-bearing basename (Claude Code) or a
timestamp-prefixed UUID basename (Pi); see `isSessionIdBasename()`.
_Avoid_: Chat, conversation — always, for the session. Transcript, log — narrower: only
when you mean the session rather than the file. Both correctly name the file on their
own; "log" is also ambiguous with "tag file", below.

**Sidechain**:
A subagent's own interaction stream within the *same* session file — marked
`Interaction.isSidechain`, excluded from prevCtx recache-signature tracking because it does not
share the parent turn's context window. Distinct from a subagent session (below): a sidechain is
inline entries in one file; a subagent session is a separate file.
_Avoid_: Sub-thread, branch, fork

**Subagent session**:
A separate `.jsonl` log for a spawned subagent, stored under `<session-id>/subagents/` (Claude
Code, `agent-*.jsonl`), or a Pi sibling file in the same directory whose first-line session header
names, as `parentSession`, the `id` in the parent's own first-line session header. wtft discovers
them (the `subagents/` tree recursively, Pi siblings one level) and blends these chronologically into the parent's own turns — folded into **self**. A
ledger-spawned descendant's own subagent sessions, and theirs in turn, other than one already in a total, are priced
inside that descendant's edge total (their untagged turns in the descendant's `descendantUntagged`
entry), and so in **tree** (see Self / tree below;
`docs/spec-230-231-232-spawn-tree-gaps.md`). Distinct from a sidechain (above), which lives inline in the parent
file rather than as its own file.
_Avoid_: Child session, nested session

**Subagent meta** (#137, #150):
The `.meta.json` the harness writes beside a Claude Code built-in subagent transcript
(`agent-<hash>.meta.json`): `agentType`, `spawnDepth`, and usually `description`, `toolUseId` and
`model`. `subagents[].meta` in JSON. **Not the tag file's `_meta` record** — that is always spelled
with the underscore and is the daemon's own control line (offset, sweep, and `claude -p` lookup records), an unrelated thing.
_Avoid_: bare "meta" (say which), "the meta record"

**Subagents block** (#137):
The `--tokens` block listing each built-in subagent with its subagent-meta description, model and
cost — the cost TOTAL **already holds** for it, summed from the tag lines carrying its source key.
**Inside TOTAL, never added to it**, which is why it is its own block and not a section of
**SPAWNED**, whose money is outside TOTAL. `subagents[].total` in JSON is the same figure.
_Avoid_: Children block, spawned subagents (SPAWNED means the ledger's launcher children)

**Tag file**:
The per-session output file the daemon writes classified entries to:
`wtft-tags/<session>.wtft-tag.v{N}.jsonl`. One tag file per session, holding its own lines and
every child transcript's, versioned so a daemon upgrade can detect a stale one; a per-session
start deletes the older versions, a harness adoption leaves them. The CLI's report path and the widget read
it with `readTagFileWithVerdict()`, which returns the provisional verdict from the same read;
`readClassifiedTagFile()` returns the interactions alone, and `--watch` seeds from
`seedClassifiedTagFile()`. Token Budget reads it through `createTagReadCache()`, which reuses a
parse while the file's size and inode are unchanged.

It is **JSONL, and line-safe by construction** (#130): every write the daemon completes leaves
the file a whole number of complete lines, so **no mid-file line is ever malformed**. A reader
concurrent with a write — including one woken by `fs.watch`, which reports bytes and can never
be made line-aware — may still find the LAST line incomplete, because a large append is not one
`write(2)`; every reader keeps its final-line tolerance for that. What cannot happen is a
corrupted line with valid lines after it. The guarantee lives in the writer (`appendTagFile`
refuses a batch that does not end in a newline, and the refusal is fatal: the lease is marked
`rebuild` and the daemon exits 1; a tag truncate may cut only to zero or to a
`lastLineStartByte` offset; an idle heartbeat replaces the last line in place only when that
line is a heartbeat of the same byte width, and is appended otherwise, so no WRITE shrinks the file — though a daemon startup truncates it
to zero to rebuild, or when it holds no data record or no offset marker, so an incremental
reader still needs a shrink branch; a crash mid-append is
repaired at the next
daemon's startup), never in each reader.
_Avoid_: Cache file, index file

**Fold record** (#178):
A `{"_fold":{"parent","child","s"}}` line in a tag file. The daemon writes one for every session whose
cost it folded into that tag: a Task child, a Pi sibling session, a `claude -p` child, or a session one of those folded in on
a model-tagged turn, at any depth. The spawn walk that reads the tag skips every recorded child as
`in-self-total`, and still walks that child's own ledger children (#231). It reads the record rather than rediscovering, because the filesystem at read
time is not the filesystem the daemon folded from. Readers key on `child`.
_Avoid_: Fold cache, attribution list

**Generation record** (#114):
A `{"_gen":{"s","session"}}` line in a tag file. It supersedes every earlier line — interaction
line or fold record — whose source matches. The daemon writes one on the first read of that
transcript in each tagger state (a daemon life, or a harness serving the session again, or a retired
or released child read again) that writes a line or consumes the file whole (a read whose only
turn is held back writes nothing yet), on the first read that drops a written line the reader's
id dedup cannot collapse, followed by the whole current read, so the tag bills that transcript's
latest contents once, and before the held turn of a transcript no longer found when it opened
none. It also writes one with nothing after it when another transcript's parse turns out to fold
this one, retiring the lines written under this source.
_Avoid_: Reset record, epoch

**Source** (tag line `s`, #114):
Which transcript a tag line came from: the hash of a child transcript's path — relative to the
session directory when it lies under it, absolute when it does not, decided at the first read of
that child (a resume recovers it from the tag's generation record) and kept while the session
stays served, so a later move of the session does not change it (#263), and a child retired as
folded elsewhere or gone from disk that is read again meanwhile opens its next generation under
the same source — written as `s` on the line
and inside a fold record. A line with no `s` came
from the tag's own session. It is what a generation record (above) supersedes lines by, so two
copies of one session, or two children, never drop each other's lines.
_Avoid_: Origin, provenance

**Tags dir**:
The `wtft-tags/` directory itself — one inside each session directory, beside the transcripts,
holding their tag files; a session that moved between project directories keeps its tag under the
old one, and the reader finds it there (`docs/wtft-tag-format.md` §1). It is excluded from
session discovery, so the daemon never treats its own writes as a session to parse.
_Avoid_: Tag cache, output dir

**Surge (window / pricing)**:
A model card's `surge` field: `input`, `output` and `cacheRead` are billed at that field's
multiplier inside its UTC windows. (`cacheWrite` is never surged — for DeepSeek it is 0
anyway.) A card with no `surge` stays at 1. DeepSeek's four cards share one schedule,
weekday-gated from `DEEPSEEK_WEEKEND_OFFPEAK_FROM`. **The hours are deliberately not written
here** — read them from the card, or from the generated
`docs/manifests/wtft-pricing.json`. They used to be re-typed in code and in prose across the
repo, with nothing that failed when a change missed one, and one prose copy said "as of July
2026" nine days after the rates moved (#495). No count is given, because every count of them
written so far has been wrong; `grep` is the authority.
`getSurgeLocalHours()` marks a display-timezone hour when any minute of that hour
bills above 1. It resolves the day containing the instant passed to it: the
renderer passes now on a live view, else the newest interaction shown.
`checkSurgeProximity()` reads `SURGE_APPROACH_MINUTES` before a window opens, and
`SURGE_ENDING_MINUTES` before the surge stops. Both are 20. Ending is those
minutes before billing drops to 1. That instant follows windows that touch or
overlap, including one that starts at 0 on the next UTC day when this one ends
at 1440, and a weekend cutoff that falls inside the run. A lead that wraps past midnight asks whether the
next UTC day bills that window. A user card whose `surge` cannot be walked
keeps its rates and drops the schedule; `loadUserPricing` reports the key and
the reason. A rate that is not a finite number stores nothing, and
the same line names the key. Omitting `surge` keeps the built-in schedule.
A new DeepSeek id that omits `surge` borrows its sibling's schedule after the
whole file is applied, so key order does not choose the schedule. `surge: null`
stores the rates and turns the schedule off. An overnight window is two windows,
each with start before end. Rendered as the SURGE Timeline badge and orange
segments. The function that answers the multiplier is `getPeakMultiplier`: the
brand is what that name drops.
_Avoid_: Rush hour, premium window

**Rate card (DeepSeek)**:
The published per-1M quad. A `MODEL_PRICING` entry's unconditioned rates are the **off-peak**
card, which is what DeepSeek publishes as "half of the peak rates". `input` is the
**cache-MISS** rate and `cacheRead` the **cache-HIT** rate — the Anthropic-format endpoint
reports no cache-creation tokens and bills a miss as plain input, so `cacheWrite: 0` is correct
rather than missing. A superseded card lives on as a `dateTiers` window so historical sessions
keep pricing right, and a model may carry more than one: `resolveTieredRates` walks them
earliest-cutoff-first and takes the first whose date has not passed, so the FIRST matching
window wins, not the last. Two cutovers exist — `DEEPSEEK_RATE_CARD_FROM`
(2026-08-16T16:00Z) and `DEEPSEEK_V41_FLASH_FROM` (2026-09-10T04:00Z).
Three consequences worth stating, because all three are silent when wrong:
`lookupModelPricing` resolves **longest registry key first**, because `deepseek-v4-flash` is a
substring of `deepseek-v4-flash-vision-exp` and insertion order would otherwise decide a pricing
question; the newer key `deepseek-flash` is exempt from that hazard rather than protected by it,
because neither it nor `deepseek-v4-flash` is a substring of the other, so no realistic id — a
provider prefix or a date suffix — can produce both (a contrived
`deepseek-flash/deepseek-v4-flash` does contain both, and longest-first decides it, the same
guarantee `-vision-exp` relies on); and a **name is not a model** — from `DEEPSEEK_V41_FLASH_FROM` each of `deepseek-v4-flash`
and `deepseek-v4-flash-vision-exp` routes to V4.1 Flash and bills at its card,
which those two share with `deepseek-flash`. `deepseek-v4-pro` keeps its own card
(cache miss 0.66, output 1.98, cache hit 0.022) on every turn from `DEEPSEEK_RATE_CARD_FROM`
onward, including an undated turn. (`-vision-exp` carried **no** `dateTiers` until #100, correctly, because it had no past
card; it has one now, and the pre-2026-08-16 window it also gained is unreachable by any observed
turn — carried for symmetry with `-flash`, whose retirement it shares.)
_Avoid_: List price, tariff. Also an **unqualified** "base rate" for a DeepSeek quad — say
off-peak or peak, because for DeepSeek the two differ by 2x and "base" names neither. ("Base
rates" is fine where the model has no surge, and where the very next words say which card is
meant, as in `wtft-cost.ts`'s registry comments.) Narrowed in #495: the ban was written
absolute, and then the same branch used the word three times legitimately while dropping it
from the one surface — the rendered table — where a reader had no disambiguating sentence.

**Priced model / unpriced model** (#140, narrowed #22):
A model is **priced** when `isModelPriced` is true: a `MODEL_PRICING` entry resolves for it
(built-in or user-merged), or one of `calculateClaudeCost`'s legacy hardcoded rate branches
(`haiku`, `opus`) applies. A point release of a registry key the registry has no row for —
`claude-fable-5-9`, `claude-opus-5-6` — is never priced: no entry and no legacy branch. The tests run in `calculateClaudeCost`'s own order, `deepseek`
first, so an id carrying both words — `deepseek-opus` — is unpriced, matching the branch it
actually reaches. Everything else is **unpriced** — its cost is a fallback figure,
marked `?` in the per-model table and announced once per run on stderr. A **sibling guess** is
NOT priced: a DeepSeek id the registry resolves to no entry is costed by borrowing the nearest
sibling's card, and that was called priced until #22 B, which suppressed the warning for
exactly the models it exists for (a model newer than the registry). `describeFallbackPricing`
names which fallback a given unpriced model took, so the warning and the legend never claim a
rate the run did not use.
_Avoid_: "unknown model" for the unpriced class (a model can be perfectly well known and still
carry no card); "default rates" as an umbrella (there are two defaults — the Sonnet quad and
the DeepSeek sibling guess — and naming the wrong one is the drift #22 B fixed).

**Category** (the classification vocabulary):
The `Category` union (`extensions/lib/wtft-parser.ts`) an interaction is classified into:
`plan`, `spec`, `research`, `web`, `grep`, `code`, `tests`, `git`, `agents`, `prompt`,
`compaction`, `interrupted`, `overhead`, `other`. Display labels differ from the type names for
the Phase-3 overhead trio: `compaction` → **Cmpct**, `interrupted` → **Waste**, `overhead` →
**Ovrhd** (`CATEGORY_STYLE` in `wtft-renderer.ts`). Use the type name in code/tests, the display
label only in UI-facing prose.
_Avoid_: Type, tag, class, bucket (see Bin/Bucket — a category is not a bin)

**Overhead vs. waste vs. compaction** (the Phase-3 trio, #52):
Three distinct causes of cost that isn't the model doing requested work, each its own category:
- **Overhead** (`Ovrhd`) — a full-context recache: the 1h cache tier rewrote, driven by a
  recache signature the parser detects from raw usage.
- **Waste** — a turn the user killed (`interrupted: true`); its whole cost is discarded work,
  not overhead from re-priming.
- **Compaction** (`Cmpct`) — a turn immediately following a compact summary
  (`afterCompaction: true`); its cache-write component is specifically the compaction bill.
_Avoid_: Using "overhead" as an umbrella term for all three — each has a different cause and a
different fix; conflating them was the exact ambiguity #52 Phase 3 resolved.

**Thinking level**:
A *signal* — the model's current reasoning-depth setting, read from a harness event
(`thinking_level_change`) and carried on `Interaction.thinkingLevel`. Describes what happened.
_Avoid_: Thinking budget (see below — a different concept, not a synonym)

**Thinking budget**:
A *CLI input* — the `--thinking-budget <n>` flag, a token budget used only to compute a
utilization percentage in `--tokens`/`--by-model` output. Not read from the session; supplied by
the caller. Describes a ceiling to compare against, not what happened.
_Avoid_: Thinking level (see above)

**Token Budget** (the tool — not the `--thinking-budget` flag):
The Pi extension (`extensions/token-budget.ts`, command `/budget`) that budgets **velocity** —
tokens per minute (TPM) per model — to keep an agent from breaching its model subscription
quota. It intercepts provider requests, sums each model's recent TPM from the wtft tag files
that a **Daemon roster** lists,
and when a TPM-limited model crosses its ceiling (`MODEL_QUOTA_REGISTRY`) it enforces a 40s
synchronous cooldown rather than letting the provider hard-fail. Models that are
concurrency-limited rather than TPM-limited (DeepSeek, short-code prefix `d`) redline the meter
for visibility but never cooldown. Canonical name is **Token Budget**; "TPM" survives only as
the *metric*, and "rate limiter"/"TPS" are retired (princess-pi/wtft#51 decision 1, spec-51).
Config: `~/.config/wtft/token-budget.json` (princess-pi/wtft#156).
Distinct from **Thinking budget** (above) — that flag is a token ceiling the caller supplies
for utilization display; Token Budget is a live request-rate guard the extension enforces.
See `docs/spec-51-token-budget.md`.
_Avoid_: rate limiter, TPS, rate-limit tool, TPM-as-a-name (TPM stays, as the metric). A
provider's own rate limit keeps that name: it is the provider's, not this tool's.


**Harness**:
The coding-agent runtime a session log came from — `pi` or `claude-code`, selected via
`--harness <pi|claude-code|auto>` (default `auto`). Determines which session-discovery and
parse adapter (`extensions/lib/harness/<id>/`) wtft uses. Not the same as "widget" (below) —
harness is about which agent produced the log; widget is about how wtft displays it. The
daemon's harness mode is a different referent, the **harness daemon** (Daemon, above), whose
`--harness` flag takes `claude`, `pi` or `claude-code` (read as `claude`); the
daemon specs, and the daemon's own `--help`, stdout and stderr, shorten it to "the harness"
where the daemon is the subject.
_Avoid_: Agent, client, platform

**Widget**:
A block of lines a Pi extension keeps on screen below Pi's editor. This repo has two, and a
sentence that could mean either names it: the **wtft widget**, the cost chart — auto-shown on
session start if config exists, hidden by `-H/--hide` until a `/wtft` that draws it or a new Pi
session (`-S/--show` is accepted and does nothing of its own); and the **Token Budget widget**,
the TPM meter, turned on and off by `/budget`. A bare "the widget" in wtft's own docs means the
wtft widget. Distinct from the CLI (below) and from the **Footer** (below): a widget only exists
inside Pi.
_Avoid_: Panel, sidebar (reserved for the `serve` tool's widget — `serve` is a separate tool, not part of wtft), floating (a widget sits fixed below the editor)

**Footer**:
Pi's own status area at the bottom of the screen: a working-directory line, a stats line, and a
third line carrying every extension's status text. Pi owns it; wtft's only entry there is the
**footer status line**, Token Budget's TPM meter on that third line (`/budget --footer`), off
by default. `/wtft` puts nothing in the footer.
_Avoid_: status bar, "footer line 3" as a name (it is where the footer status line sits), and a
bare "footer" for the chart's own lines under the bars, which are part of the wtft widget

**CLI**:
Running `wtft` (or `./wtft`, or the npm-global install) directly from the host shell, outside
Pi — reuses the same classification engine as the widget but prints to stdout. Supports modes
the widget does not (`--watch`, `--json`). Refuses `-p/--pager`, which is
the widget's (see **Pager**), and exits 2 on a call it cannot read (`docs/spec-91-strict-cli-args.md`).
_Avoid_: Standalone mode, binary (the binary is `bin/wtft.mjs`; "CLI" names the usage mode)

**Session picker** (#89):
The interactive list the CLI shows when the session is not settled: no `-s` and not exactly one
session in the default scope, or a `-s` substring matching several. It lists the
sessions in one **scope** — this worktree (default), all worktrees of the repo (`Ctrl+W`), the
current branch's checkout (`Ctrl+B`), or all projects (`Ctrl+A`/`Tab`) — filtered to one
**time window**, the age limit `Ctrl+T` cycles through (20m, 1h, 1d, 1w, all). A picker opened
by an ambiguous `-s` starts at window `all`. `docs/spec-89-scoped-picker.md` is the contract.
Each row's cost and `(Nt)` count come from the session's tag file through the same parse as the
report (current generation, collapsed by id): every turn record, folded child lines included,
summed over `c` — the self scope, without the session's own server-tool cost or ledger descendants. The picker
locates the tag itself — current version, else the highest version number, no sibling-project
lookup — so a moved session's tag reads `unknown` and the transcript's size here while the report prices it.
A stale tag is priced from its own lines and marked `v<N>`.
_Avoid_: menu

**JSON mode** (#26):
`--json` — the CLI's machine-readable mode. Writes exactly one JSON object (schema
`wtft/session@9`) to stdout and nothing else: no ANSI, no `3.6k` abbreviation, no chart.
Human prose goes to stderr, and every sentence that would otherwise have been on stdout is
repeated in the object's `notices[]`, where `code` is the contract and `text` is disposable.
With an interactive terminal it still shows the scoped session picker (#89) whenever the
choice is ambiguous, drawn to stderr so stdout stays one clean object; with no interactive terminal it selects only
a `-s` regular file, a pending absolute `.jsonl`, or a `-s` substring matching exactly one session, and otherwise exits 10, even with no `-s` and one
session in view — see `docs/spec-26-json.md` Amendment 3. Its
aggregate numbers come from `computeSessionSummary` (`extensions/lib/wtft-renderer.ts`),
the same aggregation the `--tokens` table formats, so those two cannot report different
totals; `session`, `provisional`, `uncounted`, `spawned`, the `subagents` listing and `notices` come from
the run instead (`subagents[].total` is the same aggregation over each subagent's lines), `treeCategories` is the same aggregation over self plus every counted descendant's turns (spec-517), and `tree` is `total` plus `spawned.total` over the six token and cost fields,
so it carries no `untaggedCostUsd` (see **Self / tree**). `total` also
carries `untaggedCostUsd` beside `costUsd` (#119) — the cost of every interaction the
chart bins but `total`'s own `costUsd` excludes for lacking a model id, so
`total.costUsd + total.untaggedCostUsd` equals the `--self` chart's running total within float
accumulation error.
Suppresses the well-formed rendering flags, but not the commands that run instead of a report
(`--help`/`--why`/`--version`, `--watch`, the daemon-management group). Contract:
`docs/spec-26-json.md`. CLI only — the widget has no stdout to write an object to.
_Avoid_: Porcelain mode, machine mode, structured mode (the flag is `--json`; "JSON mode"
names the usage mode)

**Provisional (total)** (duppypro/princess-pi-tools#443, a field since #26):
A total that may still change: the tag file was written by another tagger build
(`stale-version`) or read before the log parser daemon swept it — read every subagent
transcript and wrote every subagent turn (`unswept`), the CLI's
scan hit a discovery failure or could not read a listed subagent transcript (`subagent-unreadable`), or a counted descendant
is still writing its transcript or one of its subagent transcripts (`descendant-live`: its
spawn-tree edge is **live**; the exact
test is `docs/spec-26-json.md`, Amendment 4). The number printed is
real; it is not yet **settled**. On the CLI's report
path (not `--watch`), reported two ways that always agree: **exit 9**, and
`provisional.provisional` / `provisional.reason` in JSON mode. The reasons are a closed vocabulary — `stale-version`, `unswept`,
`subagent-unreadable`, `descendant-live` (#133) — and `reason` here is a different field from a **daemon health
reason** (above); name the container when both are in play. The Pi widget surfaces
this state as a third, contract-less channel: prose only ("total is provisional"), no exit
code, no JSON field. It prints the tag's own verdict, read with the
same `readTagFileWithVerdict()` the CLI uses and worded by the same
`describeProvisionalReason()` (#176), and one line when its discovery fails or a subagent transcript
cannot be loaded (#165). The opposite state is
**settled**, never "final" or "done".
_Avoid_: Partial, incomplete, estimated (the number is measured, just not finished)

**Pager**:
`-p/--pager` — a fullscreen, interactive, scrollable TUI overlay for browsing expanded cost
history. A Pi-only feature, implemented in `extensions/wtft.ts` as a TUI overlay; it is not
available in the CLI, which refuses `-p` and suggests `wtft … | less -R` instead
(`bin/wtft.ts`). An earlier entry had this exactly inverted (#75).
_Avoid_: Scroll mode, viewer

**Watch mode**:
`--watch` (`-W`) — a companion-terminal mode that tails a session's tag file and re-renders in
real-time as new interactions are logged, until `Ctrl+C`/`q`. Distinct from the widget's own
periodic refresh (which lives inside Pi); watch mode is a standalone CLI process meant to run in
a separate pane.
_Avoid_: Live mode, tail mode

**Launcher-spawned session** (#116):
A full agent session started by a *launcher process* the parent invoked — `herdr agent start`,
a `pr-review` lens, a wrapper script — rather than by a `claude` command the parent's own
transcript contains. Distinct from a **subagent session** (a Task-tool child, discovered by
file layout) and from a **`claude -p` spawn** (discovered by cwd and time): a launcher child
has its own session id and its own project dir, and **neither transcript contains a field
naming the other** — unless the launcher put the parent's id in the child's cwd, which is what
an **unrecorded spawn**'s `named` tier reads — so there is nothing to re-derive and no tagger
bump can reach its cost.
_Avoid_: Background agent, detached session, orphan session (it is not orphaned — the edge
exists, it was simply never written down)

**Spawn ledger** (#116):
The append-only `$XDG_STATE_HOME/wtft/spawns.jsonl` (`~/.local/state/wtft/spawns.jsonl` by
default), one JSON line per parent→child spawn edge, written by the spawner at spawn time with
`wtft spawn-record`. It is the ONLY record of a launcher-spawned edge. An append archives the
file beside it as `spawns.<YYYY-MM-DD>.jsonl` every week or two, and deletes archives
past 100 days, so at least 100 days of edges stay. A reader takes the archives and the file
together, skipping records more than 100 days older than its newest, or none of them: a ledger over its size limit is refused outright rather than partly
read, because reading part of it would drop edges without saying which. "Ledger" to refer, "spawn ledger" on
first use in a passage.
_Avoid_: Spawn log, lineage file, parent map, edge database

**Self / tree** (#116):
**Self** is a session's own turns — what `total` has always meant and still means. **Tree** is
self plus every RESOLVED descendant reached through the spawn ledger, each priced with the
subagent sessions and `claude -p` sessions it holds that no other total counts (spec-230), so it is a floor whenever
anything went uncounted — `unattributed` non-empty, `depthCapped` non-zero, `ledgerError` set,
`malformedLedgerLines` non-zero (a malformed line was a record, so its edge is lost and the count is
its only trace), or `descendantUntagged` non-empty (a counted descendant's untagged turns, left out
of its total; `--tokens` counts them, with their summed untagged cost, on one line under SPAWNED.
That sum can include a `claude -p` child's share that `spawned.total` also counts, when the
ledger records the child too). Both are explicit fields under `--json`; the `--tokens` table shows the
split as `TOTAL` / `SPAWNED` / `TREE`, and shows none of the three only when the walk found no
edge (none from this session, nor from a session already inside its total) AND the ledger read cleanly — an unreadable ledger or a skipped line still prints, because
"no edges" and "could not tell" are different reports. Never write a bare "the session's cost" where the two can differ. The chart in `wtft`, `--watch` and the Pi widget shows the tree's turns by default, each
descendant turn classified and binned as a self turn is; `--self` charts self only (spec-517).
_Avoid_: Rollup, grand total, inclusive cost (each hides which of the two is meant)

**Unattributed** (#116):
A recorded spawn edge whose child's cost could not be read: `not-found` (the lookup came back
empty — absent, or somewhere this process cannot read, and the walk cannot tell those apart) or
`unreadable` (a file found that could not be read, has complete (newline-ended) non-blank lines and not one that parses as JSON, or
could not be stat-ed — the child's transcript, a subagent transcript of it, or that discovery; or
a `claude -p` transcript their parses fold could not be read or stat-ed, or its discovery failed; a file with only some bad lines is priced from the good
ones, and a blank-only file is an empty session). Reported with its reason and a `null` cost,
**never a zero**: a zero says the child cost nothing, which is a claim we do not have. Distinct
from **uncounted** (#149), a billable event the harness records no `usage` for; and from the four
skips that are *not* gaps — `already-counted` (a diamond, a cycle among descendants, or a `claude -p`
session or subagent session priced inside a descendant, whose money landed once in `spawned.total`),
`already-seen-unresolved` (a second edge onto a child the first visit could not read, whose gap is
already reported), `in-self-total` (a child whose cost is already inside `total`, at any fold depth, or the reported session itself reached round a cycle) and
`depth-capped` (past the walk's bound).
_Avoid_: Missing, lost, dropped (the edge is known; only the amount is not)

**Unrecorded spawn** (#128):
A session that looks like this session's launcher child, that no spawn-ledger edge names, and
whose cost is not already counted —
`spawned.unrecorded[]` in JSON, the `UNRECORDED` block under the CLI's `--tokens` (the widget
has none). Only harnesses that implement `listSpawnCandidates` — Claude Code, today. Listed with its own cost — `null`, never zero, when it
cannot be parsed — a **tier** and a **basis**: `named` (basis `cwd-names-parent`: its `cwd`
contains this session's id, so the launcher named the parent, whoever started it) or `inferred`
(basis `worktree` or `tmp`: a program started it, in this repo's worktree fan-out or a temp
sandbox, inside a **launch span** — 30 minutes after any turn in this session's tag file that ran
a command, a Task subagent's turns included). A LIST, never a claim: nothing in it reaches
`total`, `spawned.total` or `tree`. Distinct from **unattributed**, which is a recorded edge
whose child could not be read.
_Avoid_: Orphan, unattributed child, probable descendant (each reads as a claim about the money)

**Descendants unknown** (#116):
The state where the spawn ledger itself could not be READ — `spawned.ledgerError` in JSON,
`"spawn ledger could not be read (#116) — descendants unknown, not zero"` in the table. It is
deliberately not the same report as "this session spawned nothing", which is silence, and it is
reported through neither exit 9 nor `provisional.reason`: those mean "a number in this report
may still change", a different fact.
_Avoid_: Empty tree, no descendants, zero (each states the thing we could not determine)

**claude-nsp-guard** (#30):
princess-pi-tools' `claude` wrapper, deployed as `~/bin/claude` in front of the real CLI. It
strips `--no-session-persistence` and unsets `CLAUDE_CODE_SKIP_PROMPT_HISTORY`, so a `claude`
child started through PATH writes a transcript wtft can read; one run by absolute path bypasses
it. wtft does not ship it; `install-wtft` only reports whether it wins the PATH race for
`claude` (`nspGuard` in its JSON; exit 5 when a guard is on PATH, another `claude` comes first,
and nothing worse is wrong). Say "the guard" once it has been named in a passage.
_Avoid_: nsp guard, PATH shim, claude shim (each hides which wrapper is meant). The status code
`nsp-guard-shadowed` is a machine string and keeps its spelling.
