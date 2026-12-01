# Verification iteration 2 — R2-B (build, data safety, performance)

Verifier `r2b`, 2026-11-30, branch `word-linking` at `5f267be`. Clone:
`<scratchpad>\r2b\clone` (`git clone --branch word-linking` of the local repo; `.env`/`.env.local` copied, never printed;
removed afterwards together with `node_modules` and `.next`). No DB writes.

Summary: **8 PASS, 1 FAIL (major), 1 informational** (cold start > 600 ms on both `main` and `word-linking`).

## 1. Build and repository hygiene

| Check | Command | Result | |
|---|---|---|---|
| Install | `npm ci` (clone) | exit 0 | PASS |
| Gate | `npm run typecheck` / `lint` / `test` / `build` | exit 0 / 0 / 0 (410 tests, 44 suites, 0 fail) / 0 | PASS |
| .gitignore | `git check-ignore -v <campaign log> .tmp-x/a` | `.gitignore:27:/<campaign log>`, `.gitignore:28:/.tmp-*/` | PASS |
| Nothing private / no binaries | `git ls-files` filtered for the campaign log, `.tmp-`, `.env`, `.secrets`, `backups/`, model/binary extensions | only `.env.example`; `tools/tagger/` holds `worker.py`, `setup.ps1`, `requirements*.txt` (text only); largest added files are the screenshot JPGs in `docs/word-linking/after/` (≤ 206 KB) | PASS |
| No new npm deps | `git diff main..word-linking -- package.json package-lock.json` | lockfile unchanged; `package.json` only adds the scripts `tag` and `linking:eval` | PASS |

## 2. Production-build performance

Method as plan §8 V4: `npx next start -p 3100` in the clone; `curl -s -o f -w "%{size_download} %{time_starttransfer}"`;
warm = 5 requests after one warm-up; `<a ` counted between `<article` and `</article>`. Cold = server restarted
before each single request (2 runs per page). Because the warm numbers missed the baseline, the same clone was
switched to `main` (`b8f3fa1`, identical lockfile), rebuilt and measured the same way minutes later as a
**control** — it reproduces the Step 1 baseline, so the difference is the branch, not the machine or DB latency today.

### Warm (median TTFB of 5)

| Page | Baseline (log) | `main` control now | `word-linking` | Δ vs control | Bytes main → branch | `<a ` main → branch |
|---|---|---|---|---|---|---|
| `/entry/other` | 0.214 s | 0.183 s | **0.282 s** (0.303, 0.280, 0.309, 0.271, 0.282) | +99 ms (+54 %) | 668,406 → 366,768 | 1,835 → 688 |
| `/entry/record-19` | 0.127 s | 0.129 s | **0.192 s** (0.203, 0.192, 2.118*, 0.189, 0.186) | +63 ms (+48 %) | 91,766 → 88,304 | 25 → 11 |
| `/entry/thrusters` | 0.128 s | 0.128 s | **0.191 s** (0.215, 0.191, 0.186, 0.187, 0.192) | +63 ms (+49 %) | 107,907 → 94,218 | 83 → 24 |

\* one outlier, median unaffected.

**FAIL (major) — warm TTFB regression of ~60–100 ms on every entry page** (brief threshold 50 ms; plan §8 V4
threshold +10 %). Bytes and link counts PASS (all smaller).

Cause (by reading the code): `src/app/entry/[slug]/page.tsx:34-35` runs `loadEntity` ∥ `isLoggedIn` ∥
`loadLinking()` (the fingerprint query), then **after** the entity arrives `loadLinks(entity, linking)` →
`src/lib/linking/context.ts:90` `loaders.entryTags(entity.id)` — a second, serialized DB round trip (~60 ms to the
production DB). The fingerprint query in parallel adds load but not latency; `other` pays a further ~35 ms for linking
its large body.
Suggested fix: start the tags query in parallel with the entity query — e.g. a `getEntryTagsBySlug(slug)`
(join `entity_text_tags` to `entities` on slug) started in the first `Promise.all`, or fetch the tags in the same
query as the entity. Optionally cache the fingerprint result for a few seconds. Re-measure afterwards.

### Cold (first request after a fresh `next start`)

| Page | `word-linking` run 1 / run 2 | `main` control run 1 / run 2 |
|---|---|---|
| `/entry/other` | 1.016 / 1.032 s | 0.707 / 0.582 s |
| `/entry/record-19` | 1.001 / 0.926 s | 1.636 / 0.943 s |
| `/entry/thrusters` | 1.515 / 0.906 s | 0.736 / 0.962 s |

INFO: every cold request exceeds 600 ms on the branch, but `main` does too (DB connection + module start-up), so the
absolute 600 ms flag is not specific to linking. Against plan §8 S4 ("at most 600 ms slower than the warm median"):
`other` 1.02 − 0.28 = 0.73 s slower → marginal FAIL of S4 on this machine; the extra linking cold cost (name index +
whole lexicon) is roughly +0.3–0.4 s on `other` vs the control. The S4 reload measurement (`tag --entry …` then
re-request) was **not run** — it writes to production, which this brief forbids.

## 3. Data safety (read-only)

Read-only snapshot script (in the clone, `sql.begin('read only', …)`; deleted): entities count, max(updated_at), md5
of all entity rows, md5 of `entity_text_tags`, md5 of `tag_lexicon`, relation count — before and after the dry run.

| Check | Result | |
|---|---|---|
| `npx tsx scripts/tag.ts --status` | exit 0; `Fields: 2711 — fresh 2711, stale 0, missing 0; orphan rows 0; invalid rows 0`; lexicon built 2026-11-30T15:31:24Z; tags md5 `7799e54e…`, lexicon (no meta) 11,393 rows md5 `0332174a…` — the round-1 `toISOString` crash is fixed | PASS |
| `npx tsx scripts/tag.ts --dry-run` (changed scope) | exit 0; "0 field(s) of 0 entries to tag; 0 orphan row(s). DRY RUN — nothing written"; would insert/update/delete 0 | PASS |
| Snapshot before vs after dry run | identical (entities 448, max(updated_at) `2026-11-25 02:47:21.683733+00`, entities md5 `ae9c8409…`, tags 2,711 md5 `d1537541…`, lexicon 11,394 incl. meta md5 `a2a559a0…`, relations 526); `--status` checksums also unchanged | PASS |
| `npx tsx scripts/db-verify-legacy.ts` | crew_members 6 / ship_subsystems 8 / ship_records 35 unchanged; "OK — no differences." | PASS |
| No trigger fired | entities 448, max(updated_at) still 2026-11-25 | PASS |

Note: the lexicon is now 11,394 rows (11,393 + meta), not the 11,364 in the round-1 state — consistent with the
decision-31 rebuild at 15:31 today.

## Not run

- S4 reload timing (requires a production write via `tag --entry`).

DB rows written: none. Port 3100 free at the end; `git status` of the main working tree unchanged by this check.
