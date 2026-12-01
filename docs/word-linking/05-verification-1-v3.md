# Word-linking verification, iteration 1 — V3 data safety

Verifier `v3`, 2026-11-30, branch `word-linking` (HEAD `3abc65e`). Every command was run from `D:\React\xaro`
with `npx tsx …` (never `npm run … -- …`). State snapshots: a temporary read-only script
(`.tmp-v3/state.ts`, removed when done) that prints, inside a READ ONLY transaction:

- `entities`: count, `max(updated_at)`, md5 of `ROW(id,name,slug,aliases,summary,body,attributes,updated_at)`
  ordered by id (includes `updated_at`, so a trigger firing would change it), plus the md5 that
  `verify:cleanup` uses;
- `entity_relations`, `import_sources`: count + md5;
- `entity_text_tags`: count, md5 of `ROW(entity_id,field,text_hash,tagger,lang,tokens)` **and** the same with
  `tagged_at`;
- `tag_lexicon`: count, md5 of `ROW(lang,kind,term,upos,lemma,n_tokens,n_entries,verb_seen,lower_seen,participle)`
  (all rows, meta included), the meta row's `built_at` and `(n_tokens, n_entries)`;
- ZZ-VERIFY entity count, `auth_throttle` count.

## Summary

| # | Check | Result |
|---|---|---|
| 1 | Legacy tables unchanged (start and end) | PASS |
| 2 | `entities` unchanged by tagging; `updated_at` trigger did not fire | PASS |
| 3a | `tag.ts` (changed) with nothing to do | PASS (0 rows; lexicon rewritten to identical content, `built_at` bumped — by design) |
| 3b | `tag.ts --all` idempotent | PASS (0 inserted / 0 updated / 2711 unchanged; tags md5 incl. `tagged_at` identical) |
| 3c | `--dry-run` writes nothing (changed, `--entry` with real work, `--all`) | PASS |
| 4 | Staleness flow with one ZZ-VERIFY entity, cleanup, restore | PASS |
| 5 | `--status` crash | **FAIL (minor)** — cause found, fix below |
| 6 | Migration guard / repo guard / drizzle-kit refusal | PASS (live `drizzle-kit push/studio` invocation not run — see 6) |

PASS 7, FAIL 1 (minor).

## 1. Legacy tables

`npx tsx scripts/db-verify-legacy.ts` at the start and again at the end:

```
Legacy tables vs backup 20261130T130054Z:
  crew_members: 6 rows, md5 449aea455cfa5dc63630b6900da10602 — unchanged
  ship_subsystems: 8 rows, md5 44efa0e3c840e42c0481f7b115100c3a — unchanged
  ship_records: 35 rows, md5 bb8110bd90477e95bd1f8f855fa8cb57 — unchanged
OK — no differences.
```

Equal to the values in `docs/overhaul/01-investigation-data.md:392-394` and `04-execution-log.md:37-39`
(6/8/35, `449aea45…`, `44efa0e3…`, `bb8110bd…`). `--coverage`: "0 rows without the expected number of copies — OK."
(crew 6, records 10, subsystems 8; 25 records excluded under O1). `--drift`: "No drift." **PASS**

Also checked: no file under `scripts/lib/tagger/`, `src/lib/linking/`, `src/lib/data/word-links.ts` names a legacy
table; the only writes in the tagger are `INSERT/UPDATE/DELETE` on `entity_text_tags` and `tag_lexicon`
(`scripts/lib/tagger/write.ts:111-159`).

## 2. `entities` unchanged by tagging

Start (`s0`) and end (`s9`, after all runs below and the ZZ-VERIFY round trip):

| | start | end |
|---|---|---|
| count | 448 | 448 |
| `max(updated_at)` | 2026-11-25 02:47:21.683733+00 | same |
| md5 incl. `updated_at` | `bb4537c097382061ad793a25017ec4f4` | same |
| md5 (verify:cleanup columns) | `5cab6eb4a606efea6928e0dd0a50108e` | same |
| entity_relations | 526 `b1ae5c8c…` | same |
| import_sources | 1 `18b86978…` | same |

`max(updated_at)` is from 2026-11-25, before the production `--all` run of 2026-11-30 (tag rows' `tagged_at`
14:53:30): neither that run nor the four runs of this verification fired the `updated_at` trigger. During the
ZZ-VERIFY flow the test entity's `updated_at` stayed at its create time through `--entry` tagging and changed
only on the data-layer edit (15:01:43 → 15:02:53), and stayed through the re-tag. `verify:cleanup --compare`
against the snapshot taken before the ZZ flow: "OK — equal to verify-20261130T150137Z.json." **PASS**

## 3. Idempotency and dry run

Baseline (`s0`): `entity_text_tags` 2711 rows on 448 entities, md5 (no ts) `7fc3a01875bf0ffe1ac33856a547d5f8`,
md5 (with `tagged_at`) `2d10ebc8cf386c60d530477bd9c839ae`; `tag_lexicon` 11364 rows, md5 `af0e51b8a73bbf3c8e1f32929ddb4b0d`,
meta `(63999,448)`, `built_at` 14:53:30.146574.

| Command | Output (key lines) | State diff vs previous |
|---|---|---|
| `npx tsx scripts/tag.ts` | scope changed: 0 fields; inserted 0, updated 0, unchanged 0, deleted 0; lexicon rows written 11364; total 14.5 s | only `built_at` (→ 14:56:38) |
| `npx tsx scripts/tag.ts --all` | 2711 fields / 65,674 word tokens re-tagged (231 s); **inserted 0, updated 0, unchanged 2711, deleted 0**; lexicon 11364; total 243.9 s | only `built_at` (→ 15:00:56); tags md5 **with `tagged_at`** identical (identical rows are not rewritten) |
| `npx tsx scripts/tag.ts --dry-run` | "DRY RUN — nothing written (read-only transaction only)"; would write 11364 lexicon rows | **identical** (incl. `built_at`) |
| `npx tsx scripts/tag.ts --entry zz-verify-v3-staleness --dry-run` (4 missing fields, real work) | would insert 4; lexicon would be 11368 | **identical** |
| `npx tsx scripts/tag.ts --all --dry-run` | 2711 fields re-tagged (197.7 s); would insert 0, update 0, unchanged 2711, delete 0; lexicon 11364 | **identical** (incl. `built_at`) |
| `npx tsx scripts/tag.ts --entry other --dry-run` (scope independence, read-only) | 35 fields; would insert 0, update 0, unchanged 35 (rows do not depend on the run scope) | identical |

**PASS.** Observations (not failures — plan §2.5 line 409 says every non-dry run rebuilds the lexicon):

- A run with nothing to do still starts the Python worker (≈7–11 s) and rewrites all 11,364 lexicon rows,
  which bumps `built_at`. `built_at` is part of the server's linking fingerprint
  (`src/lib/data/word-links.ts:10-13`), so every no-op `npm run tag` invalidates the linking cache of the running
  site once. Harmless; an optional improvement is to skip the worker when the scope is empty and skip the lexicon
  replace when its content is unchanged.

## 4. Staleness flow (one ZZ-VERIFY entity)

| Step | Command / action | Result |
|---|---|---|
| snapshot | `npx tsx scripts/verify-cleanup.ts --snapshot` | `backups/verify-20261130T150137Z.json`: entities 448 `5cab6eb4…`, relations 526 `b1ae5c8c…` |
| create | temp script → `createEntity()` from `src/lib/data/entities.ts` (name `ZZ-VERIFY V3 staleness`, type other, attribute `zz_verify`, short Bulgarian summary/body) | id 527, slug `zz-verify-v3-staleness` |
| status | `npx tsx scripts/tag.ts --status` | "Fields: 2715 — fresh 2711, stale 0, **missing 4**" (then the known crash, see 5) |
| render (missing) | `curl http://localhost:3000/entry/zz-verify-v3-staleness` | HTTP 200, 109,992 B, no error markup; fallback links: `двигателите`, `кораба` → `/search?q=…`, verb `провери` plain |
| dry run | `--entry zz-verify-v3-staleness --dry-run` | see 3 — nothing written |
| tag | `npx tsx scripts/tag.ts --entry zz-verify-v3-staleness` | inserted 4; lexicon 11368 (+3 bg/form, +1 en/form from the test entity) |
| status | `--status` | "fresh 2715, stale 0, missing 0" |
| edit | temp script → `updateEntity()` (body + " и откри повреда") | `updated_at` 15:01:43 → 15:02:53 |
| status | `--status` | "fresh 2714, **stale 1**, missing 0" |
| render (stale) | `curl …/entry/zz-verify-v3-staleness` | HTTP 200, 110,806 B, no error markup; body rendered through the fallback: `двигателите`, `кораба`, summary `проверка` search links, new words `откри повреда` plain (fallback rule 7 — unknown forms stay plain). The logged-in note "Word links are approximate…" was not checked (needs a login). |
| re-tag | `npx tsx scripts/tag.ts` | "Scope changed: 1 field(s) of 1 entr(y/ies)"; updated 1 |
| status | `--status` | "fresh 2715, stale 0, missing 0" |
| cleanup | `npx tsx scripts/verify-cleanup.ts` | "marked entities 1, … entity_text_tags 4 (cascade)" + hint to run `npm run tag` |
| after cleanup | `--status` | fields 2711 fresh, 2711 tag rows, 0 orphan — tags cascaded. **Lexicon still held the test terms** (bg/form 8334, bg/lemma 2155, en/form 640 = 11371 rows) until the next run, as documented by the hint |
| lexicon rebuild | `npx tsx scripts/tag.ts` | lexicon 11364 rows |
| compare | `npx tsx scripts/verify-cleanup.ts --compare` | "OK — equal to verify-20261130T150137Z.json." |
| final state | state script `s9` vs `s0` | all values identical except lexicon `built_at` (15:04:04); tags md5 with `tagged_at` identical; lexicon md5 + meta `(63999,448)` identical; ZZ count 0; `/entry/zz-verify-v3-staleness` → 404 |

**PASS.** Lexicon note: deleting an entity leaves its words in `tag_lexicon` (DF counts) until the next
non-dry `npm run tag`; the cleanup script says so. Entity id 527 was consumed from the sequence (no visible effect).

Side observation for V2 (not data safety): with fresh tags, `повреда` (a noun) in the test body still rendered
plain. Not investigated here.

## 5. `--status` crash — FAIL (minor)

Reproduction: `npx tsx scripts/tag.ts --status` →

```
Fields: 2711 — fresh 2711, stale 0, missing 0; orphan rows 0; invalid rows 0
Tagger stanza-1.15.1/bg-1.15.0/en-1.15.0/tok-1: 2711 row(s)
Lexicon: */meta 1, bg/form 8329, bg/lemma 2154, en/form 639, en/lemma 241
FAILED — TypeError: status.metaBuiltAt.toISOString is not a function (nothing written)
```

exit code 1. The two checksum lines that plan §8 V3 relies on are never printed.

Cause: `openScriptDb()` (`scripts/lib/script-db.ts:19`) wraps the postgres.js client with `drizzle(sql, …)`, and
drizzle's postgres-js driver mutates the shared client so timestamp types come back as raw strings
(`node_modules/drizzle-orm/postgres-js/driver.js:16-19`: parsers for 1184/1114/… set to `(val) => val`). So the raw
`sql` query in `readStatus` (`scripts/lib/tagger/write.ts:216-217`) returns `built_at` as the string
`"2026-11-30 14:53:30.146574+00"` (probe: `typeof` = `string`, `pg_typeof` = timestamptz), typed as `Date` and
stored in `metaBuiltAt` (`write.ts:233`); `printStatus` calls `.toISOString()` on it at
`scripts/lib/tagger/report.ts:109`. Unit tests use fakes with real `Date`s, so they don't catch it.

Suggested fix (either):

- `write.ts:216-217/233`: select `built_at::text` (type it as `string | null`) or normalise:
  `metaBuiltAt: meta?.built_at ? new Date(meta.built_at) : null`; or
- `report.ts:109`: format defensively (`new Date(String(status.metaBuiltAt)).toISOString()`), as
  `src/lib/data/word-links.ts:15` (`iso()`) already does for the fingerprint.

Plus a test that runs `readStatus` → `printStatus` with `built_at` as a string. Same latent issue (unused today):
`readRows` stores `tagged_at` as `taggedAt: Date` (`write.ts:65,73`) but it is a string too.

Severity minor: no data risk, but `--status` (the documented check after website edits and in the verification
plan) exits 1 and hides its checksums.

## 6. Guards

- `node --import tsx --test scripts/lib/migration-guard.test.ts tests/repo-guards.test.ts`: 35 pass, 0 fail
  (includes "package.json has no script that could reach the live schema (push, pull, introspect, studio)" and
  "drizzle.config.ts holds no path to the database"; legacy names only in `src/lib/data/legacy-keys.ts`).
- Probe of `checkMigrationSql()` (`scripts/lib/migration-guard.ts`): `drizzle/0003_word_linking.sql` ALLOWED;
  refused: `UPDATE public.crew_members …`, `DROP TABLE "ship_records"`, `INSERT INTO "tag_lexicon" …`,
  `DROP TABLE "entity_text_tags"`, `ALTER TABLE "entities" ADD COLUMN …`, an FK from `entity_text_tags` to
  `crew_members`, and a hidden second statement `DELETE FROM crew_members`.
- `drizzle.config.ts`: throws for any command other than `generate`/`check`; no credentials;
  `tablesFilter` lists only the 6 new tables.
- Not run: a live `npx drizzle-kit push` / `studio` invocation to watch the config throw — the session's
  permission classifier refused the command. Covered statically by the config code and the repo-guard tests.

**PASS** (static).

## Not run

- Plan §8 V3 "Import path" (stub import of a ZZ-VERIFY file, `.venv` renamed to provoke the warning): outside
  this brief's allowed writes (an import and renaming a project directory).
- Live `drizzle-kit push/studio` refusal (permission denied, see 6).
- Logged-in rendering of the fallback note (needs a login).

## Database rows written

One entity `ZZ-VERIFY V3 staleness` (id 527) with 4 `entity_text_tags` rows — removed by `verify:cleanup`
(cascade); tag runs rewrote `tag_lexicon` to identical content (only `built_at` differs); one snapshot file
`backups/verify-20261130T150137Z.json` (git-ignored). Final state equal to the start apart from `built_at`.
