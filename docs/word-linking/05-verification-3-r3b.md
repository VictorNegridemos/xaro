# Verification iteration 3 — R3-B (build, data safety, performance, source name)

Verifier `r3b`, 2026-11-30, branch `word-linking` at `a8c3b3e`. Clone: `<scratchpad>\r3b\clone`
(`git clone --branch word-linking` of the local repo; `.env`/`.env.local` copied, never printed). The clone, its
`node_modules`/`.next` and the temporary `D:\React\xaro\.tmp-r3b\` were removed at the end; port 3100 is free. **No DB
writes**: every query ran in `sql.begin('read only', …)`. `.tmp-r3q` in the repo belongs to another verifier and was left alone.

Summary: **14 PASS, 0 FAIL; 2 minor findings, 2 informational notes** (below).

## 1. Build and repository hygiene

| Check | Command | Result | |
|---|---|---|---|
| Install | `npm ci` (clone) | exit 0 | PASS |
| Gate | `npm run typecheck` / `lint` / `test` / `build` | 0 / 0 / 0 (424 tests, 45 suites, 0 fail) / 0 | PASS |
| .gitignore | `git check-ignore -v <campaign log> .tmp-x/a` | `.gitignore:27:/<campaign log>`, `.gitignore:28:/.tmp-*/` | PASS |
| Nothing private / no binaries | `git ls-files` filtered for the campaign log, `.tmp-`, `.env`, `.secrets`, `backups/`, model/binary extensions | only `.env.example`; `tools/tagger/` = `worker.py`, `setup.ps1`, `requirements*.txt`; largest added files are screenshot JPGs (≤ 206 KB) | PASS |
| No new npm deps | `git diff main..word-linking -- package.json package-lock.json` | lockfile unchanged; `package.json` only adds scripts `tag`, `linking:eval` | PASS |

## 2. Production-build performance

`npx next start -p 3100` in the clone; per page one warm-up then 5 × `curl -w %{time_starttransfer}`, median; two
rounds. Then the same clone `git checkout main` (`b8f3fa1`, identical lockfile), `rm -rf .next`, `npm run build`, same
measurement. Server stopped (`taskkill /T`) after each.

| Page | `main` r1 / r2 | branch r1 / r2 | Δ (r1 / r2) | Bytes main → branch |
|---|---|---|---|---|
| `/entry/other` | 0.184 / 0.172 s | **0.160 / 0.146 s** | −13 % / −15 % | 668,270 → 365,807 |
| `/entry/record-19` | 0.131 / 0.130 s | **0.132 / 0.126 s** | +0.6 % / −2.6 % | 91,630 → 88,168 |
| `/entry/thrusters` | 0.128 / 0.130 s | **0.129 / 0.129 s** | +0.3 % / −0.7 % | 107,397 → 94,082 |

All 200. Target "branch ≤ main + 10 %": **PASS** on every page and round (the r2b regression of +48–54 % is gone).
On the branch build the pages show `Source: unknown`, every Addendum marker is `[Addendum · unknown]`, and
the campaign log's file name occurs 0 times in the HTML of other, record-19, thrusters, core.

### Rendered-links cache (code review, `src/lib/linking/context.ts`)

- **Key:** `${fingerprint}|${entity.id}|sha256(JSON [summary, body, attributes])`. Fingerprint
  (`src/lib/data/word-links.ts:10-13`) = entity count | max(entities.updated_at) | `tag_lexicon` meta `built_at`.
  Entity create/delete changes the count or max(updated_at); every edit bumps updated_at (trigger); every tag run
  rewrites the lexicon in its write transaction (new `built_at`), which is the only writer of tag rows. The text hash
  additionally guards the entity's own texts. **PASS**.
- **Bounded:** `Map` with LRU re-insert on hit, evicts oldest beyond `linksCacheSize` (default 200; 0 disables).
  Entries are never removed on fingerprint change, but they become unreachable and are evicted by the bound. **PASS**.
- **Scope / leakage:** module-level per server instance (process memory only, no shared store). The value depends
  only on public entry data (texts, tag rows, name index, lexicon) — not on the session (`loggedIn` is not an input),
  so a cached value served to another visitor exposes nothing they could not see anyway. Errors (context or rows)
  are not cached. **PASS**.
- **Minor finding M1 — narrow race can cache stale links under the new fingerprint.** In
  `src/app/entry/[slug]/page.tsx:35` the fingerprint (`loadLinking`) and the tag rows (`loadTags`) are separate
  queries running in parallel, each in its own snapshot. If a tag run commits between them so that the rows are
  read *before* the commit and the fingerprint *after* it, `context.ts:117` stores links built from the old rows
  under the new fingerprint, and they are served until the next entity change or tag run (or a restart). Most
  visible after an entry edit: the old rows' `textHash` no longer matches, so the cached result is the fallback
  rendering even though fresh tags now exist. Window is milliseconds and self-heals on the next data change, hence
  minor. Suggested fix: add the rows to the key (e.g. sha256 of `field:textHash:tagger` of the entity's rows), or
  skip caching when `usedFallback` is true.

## 3. Data safety (read-only)

Snapshot (read-only tx): counts, max(updated_at), md5 over `to_jsonb` rows of entities (without `search_vector`),
entity_text_tags, tag_lexicon, entity_relations, import_sources.

| Check | Result | |
|---|---|---|
| `npx tsx scripts/tag.ts --status` | exit 0; `Fields: 2711 — fresh 2711, stale 0, missing 0; orphan rows 0; invalid rows 0`; lexicon built 2026-11-30T16:38:05.344Z; tags md5 `5142957c…`, lexicon (no meta) 11,393 rows md5 `cff35506…` | PASS |
| `npx tsx scripts/tag.ts --dry-run` | exit 0; changed scope: 0 fields, "DRY RUN — nothing written" | PASS |
| `npx tsx scripts/tag.ts --dry-run --entry thrusters` (extra) | exit 0; 10 fields, would insert/update/delete 0, unchanged 10 | PASS |
| Snapshot before vs after both dry runs; `--status` before vs after | identical: entities 448, max(updated_at) `2026-11-30 16:34:35.063972+00`, entities md5 `0fce1f08…`, tags 2,711 `4d1b5714…`, lexicon 11,394 `2c0e8891…`, relations 526 `23793a9f…`, import_sources `41ef9587…` | PASS |
| `npx tsx scripts/db-verify-legacy.ts` | crew_members 6 / ship_subsystems 8 / ship_records 35 unchanged; "OK — no differences." | PASS |
| entities = 448 | 448 | PASS |
| 8 Addendum-edited entries vs `backups/source-name-20261130T163434Z/entities.json` | core, k82aca, lena, napones, olkor, thrusters, warp, yaraslav: every column except `updated_at` equal once the old marker (with the file name) → `[Addendum · unknown]` is applied to the backup body; each has exactly one marker, `[Addendum · unknown]`; `updated_at` = 16:34:35 (trigger, expected) | PASS |
| import_sources | 1 row: id 36, filename `unknown`, origin cli, status done | PASS |
| Full-DB search | `(to_jsonb(row) [- search_vector])::text ILIKE` with five patterns for the parts of the campaign log's file name over entities, entity_relations, import_sources (incl. `content`, `result`, `error`), entity_text_tags, tag_lexicon, auth_throttle: **0** rows each | PASS |

## 4. Source-name code

| Check | Result | |
|---|---|---|
| Uploads | `src/lib/import/handlers.ts:39` → `enqueueImportSource` → `src/lib/data/imports.ts:40` `filename: storedSourceName(input.filename)` | PASS |
| CLI imports | `scripts/import.ts` → pipeline `store.insertPending` → `src/lib/import/write.ts:115` → the same `enqueueImportSource`; `applyImport` builds the plan from the stored row's filename; dry-run previews use the real name only inside `addendumMarker`, which maps it to `unknown` | PASS |
| Markers | `src/lib/import/merge.ts:134-135` `[Addendum · ${storedSourceName(f)}]`; an `unknown` block is always appended, never replaces (`merge.ts:158`); identical text still skipped. Tests `merge.test.ts:101-127` | PASS |
| Page | `EntryView.tsx:55` prints `HIDDEN_SOURCE_NAME` whatever the stored filename | PASS |
| zz-verify exception | `startsWith('zz-verify-')` (case-sensitive) matches `scripts/verify-cleanup.ts:79-84` `filename LIKE 'zz-verify-%'` (also case-sensitive), so test imports stay findable and real names never match | PASS |

- **Minor finding M2 — no unit test for the stored filename.** `storedSourceName` / `enqueueImportSource` is tested
  only indirectly through `addendumMarker`; `handlers.test.ts` mocks `enqueue` and only uses `zz-verify-*` names.
  A future refactor could store the real upload name with the suite still green. Suggested: a `source-name.test.ts`
  (`a.txt` → `unknown`, `C:/x/log.txt` → `unknown`, `zz-verify-a.txt` kept, `ZZ-VERIFY-a.txt` → `unknown`) and an
  `enqueueImportSource` assertion with a fake db that captures the inserted `filename`.
- **Info I1 — docs.** README/CLAUDE.md do not contradict the change, but neither says that imports store
  `unknown` (the Import page list will now show `unknown` for every queued file, so the owner cannot tell queued
  uploads apart by name). Worth one line in README "Import" step 2.
- **Info I2 — name still outside the DB.** (a) `src/lib/import/prompt.ts:69,104` still sends the real file name
  to the Claude CLI in the prompt (not stored, but the model could echo it into extracted text); passing
  `storedSourceName(filename)` would close that. (b) Nine tracked docs (`.gitignore`, `docs/word-linking/01-*`,
  `02-diagnosis.md`, `03-plan.md`, `04-execution-log.md`, `05-verification-1-v1/v2.md`, `05-verification-2-r2b.md`)
  name the campaign log's file; the repo is public, so pushing them reveals the file name. Owner's call.

## Not run

- Cache invalidation with real writes (forbidden; reviewed in code instead, §2).

DB rows written: none.
