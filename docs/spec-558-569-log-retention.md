# Spec 558, 569 — the spawn ledger and the reap log keep at least 100 days

Module: `extensions/lib/wtft-spawn-ledger.ts` · Seam: `appendSpawnRecord`, tested in `tests/wtft-558-ledger-retention.test.ts`

Vocabulary: `CONTEXT.md` (Spawn ledger, Daemon).

## 1. Spawn ledger

- **Archive.** `appendSpawnRecord` reads the first line of the ledger before it appends. When that
  record's `ts` is more than `ROTATE_AFTER_DAYS` older than the new record's, or the line is not a record
  (a fragment, no `ts`), the ledger is linked to
  `spawns.<YYYY-MM-DD>.jsonl` (the new record's day) and unlinked, and the new record starts a new
  ledger. The link is exclusive: a second appender racing the first finds the archive already
  there and appends to whichever file the name holds. A write lands wholly in one file.
- **Retention.** The same append deletes every archive named more than `LEDGER_RETENTION_DAYS`
  (100) days before the new record. No record in an archive is newer than the day it is named for, so
  every record of the last 100 days is kept.
- **Read.** `readSpawnLedger` reads the archives oldest first, then the ledger, as one ledger,
  and skips every record more than `LEDGER_RETENTION_DAYS` older than its newest record (or than the
  clock, when the newest record is dated after it), so a
  record the prune has not yet reached is not read either. A rotation that lands during the read
  is caught by listing the archives again, and the read runs once more; a ledger that is also an
  archive (between the link and the unlink) is read once. A session whose spawns are all past the
  window has no tree, the same as after the prune deletes them. The
  size limit covers all of them together; over it, the read is refused as before
  (`docs/spec-116-spawn-ledger.md`). An archive's parse is kept in the process and reused while its
  size, mtime and inode are unchanged, and dropped once the archive is gone, so `--watch` and the
  Pi widget re-parse only the ledger.
- **Size.** The limit counts the bytes read, before the age filter, so it covers up to
  `LEDGER_RETENTION_DAYS` + `ROTATE_AFTER_DAYS` days of records, plus the older records of the
  upgrade archive until that archive is pruned. `MAX_LEDGER_BYTES` holds that span at the peak
  day of non-test records measured on the development host: the script and its per-day capture are
  in `research/583-ledger-rate/`.
- **Upgrade.** An existing single-file ledger is archived by the same rule, on the first append
  after the upgrade once its first record is `ROTATE_AFTER_DAYS` old.


## 2. Reap log

`showReapWarnings` (`extensions/lib/cli/report.ts`) calls `takeReapWarnings`
(`extensions/lib/daemon-log.ts`, `docs/spec-daemon-log.md`):

- **Take by rename.** `reap.log` is renamed aside before it is read, so a line a daemon appends
  after the rename lands in a new `reap.log`, kept for the next take.
- **Shown once.** The take returns the lines from the last hour; a second take returns none of them.
  An older line is archived without being shown.
- **Archive.** Each line goes to `reap.<YYYY-MM-DD>.log` for the UTC day in its `[ts]`. Lines and
  archives of a day more than `REAP_LOG_RETENTION_DAYS` (100) back are deleted.

## 3. Surfaces

- **Plain run, `--tokens`, `--json`:** a ledger archive that cannot be read fails the read the same
  way the ledger does, and so does a ledger directory that cannot be listed: `spawned.ledgerError`,
  never a shorter tree. A report that prints takes the
  reap log; a take that fails shows no warnings, and its lines stay on disk in `reap.log` or the
  renamed copy.
- **`--watch`, Pi widget:** the ledger as above, through the same `readSpawnLedger`. Neither takes
  the reap log.
- **`wtft spawn-record`:** an archive or prune that fails does not stop the append; exit 3 still
  means only that the ledger itself could not be written.

## 4. Tests

- `tests/wtft-558-ledger-retention.test.ts`: the Closer (a 200-day record is not read after the next append), prune past 100 days, in-place
  append, a read past the old 8 MiB limit, the archive parse cache, a record dated after the clock.
- `tests/wtft-569-reap-log.test.ts`: last hour only, shown once, 100-day retention, a line appended
  after the take survives.
