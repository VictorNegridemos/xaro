# Word linking — verification iteration 1, verifier V1 (build)

Date: 2026-11-30. Branch `word-linking` at `3abc65e`, cloned fresh. Merge base with `main`: `b8f3fa1`.

Clone: `git clone --branch word-linking D:/React/xaro <scratchpad>/v1/clone`. `.env` and `.env.local` copied
in (never printed). Commands run from Git Bash in the clone unless stated. **No database writes.** The only
database access was one read-only `npx tsx scripts/tag.ts --status` (a READ ONLY transaction) to confirm the
known crash. At the end the clone's `node_modules`, `.next` and env copies were deleted.

## Summary

| # | Check | Result |
|---|-------|--------|
| 1 | `npm ci` | PASS |
| 2 | `npm run typecheck` | PASS |
| 3 | `npm run lint` | PASS |
| 4 | `npm test` | PASS (396/396) |
| 5 | `npm run build` + route table | PASS |
| 6 | No tagger venv/models/Python caches committed; `.gitignore` covers them | PASS (minor note) |
| 7 | the campaign log (file name: unknown), `docs/word-linking/05-sample-20.md` not committed | PASS (minor note) |
| 8 | Committed excerpts short (public repo) | PASS (one 4-sentence owner quote, already public) |
| 9 | No new npm dependencies vs `main` | PASS |
| 10 | Repo guards (legacy names, `@media`, client imports) | PASS |
| 11 | No `any` / ts-ignore / eslint-disable without reason in new code | PASS (one Python `noqa` without reason, minor) |
| 12 | Client bundle free of linker/lexicon code and DB strings | PASS |
| 13 | README / CLAUDE.md accurate against scripts | PASS with notes |
| 14 | `npm run tag --status` (known bug) | **FAIL — major** (confirmed, root cause found) |

PASS 13, FAIL 1.

## 1–5. The gate

| Command | Exit | Notes |
|---|---|---|
| `npm ci` | 0 | 376 packages. Warnings are deprecation notices (`@esbuild-kit/*`, `eslint@9.39.5`) and "4 moderate vulnerabilities" from `npm audit`. Lockfile is unchanged from `main`, so these are pre-existing. |
| `npm run typecheck` (`next typegen && tsc --noEmit`) | 0 | No diagnostics. |
| `npm run lint` | 0 | No warnings, no errors. |
| `npm test` | 0 | `# tests 396 / suites 43 / pass 396 / fail 0 / cancelled 0 / skipped 0 / todo 0`, ~32.8 s. No runtime warnings in the log. Subtests named "…warning…" are test titles, not emitted warnings. |
| `npm run build` | 0 | Next.js 16.4.6 (Turbopack), compiled in 6.0 s, 16 static pages. No warnings. |

Route table (build output):

```
ƒ /  ƒ /_not-found  ƒ /add_ship_record  ƒ /api/auth/login  ƒ /api/auth/logout  ƒ /api/entries
ƒ /api/entries/[id]  ƒ /api/import  ƒ /api/import/[id]  ƒ /api/search  ƒ /crew_member/[crew_member_id]
ƒ /edit_ship_record/[record_id]  ƒ /entry/[slug]  ƒ /entry/[slug]/edit  ƒ /entry/new  ○ /icon.svg  ƒ /import
ƒ /kodning_weapon_creator  ƒ /login  ○ /robots.txt  ƒ /search  ƒ /ship_record/[record_id]
ƒ /subsystem/[subsystem_id]      ƒ Proxy (Middleware)
```

The feature adds no new route. `/entry/[slug]` stays dynamic.

## 6. Tagger files and `.gitignore` — PASS

- `git ls-files tools/` returns exactly `tools/tagger/{requirements.lock.txt, requirements.txt, setup.ps1, worker.py}`.
- History check: `git rev-list --objects b8f3fa1..HEAD` lists no other path under `tools/`, no `.pyc` and no
  campaign log. `git log --all -- tools/tagger/.venv tools/tagger/models '*.pyc' '*__pycache__*'` is empty. The
  largest blob added by the branch is `docs/word-linking/03-plan.md` (84 KB).
- `.gitignore` has `/tools/tagger/.venv/`, `/tools/tagger/models/` and `__pycache__/`.
  `git check-ignore -v` confirms all three. In the main working tree, `git status --ignored tools/` shows
  `.venv/` and `models/` as ignored (`!!`).
- `tests/repo-guards.test.ts` enforces both rules: the ignore lines, and that `tools/tagger` holds exactly four files.
- Minor note: a stray `*.pyc` outside `__pycache__` would not be ignored (`tools/tagger/w.pyc`). Python never
  writes one there, so no action is needed.

## 7. Private files not committed — PASS (minor note)

the campaign log (file name: unknown) and `docs/word-linking/05-sample-20.md` are absent from the clone, from
`git ls-files` and from the branch history.

**Minor:** neither file is git-ignored. In the main tree both show as `??`, alongside the leftover
`.tmp-v2/`, `.tmp-v3/` and `.tmp-v4/` directories. A `git add -A` or `git add .` would commit the private
880 KB campaign log to a public repo.

Suggested fix: add the campaign log's file name (unknown here) to `.gitignore`, and possibly `/docs/word-linking/05-sample-*.md`
and `/.tmp-*/`. Alternatively, move the log outside the repository.

## 8. Committed excerpts (public repo) — PASS

Method: a scratch script compared every file changed since `main` against the campaign log, after collapsing
whitespace. It found the longest verbatim run of at least 40 characters per file. A second script listed
the longest Cyrillic string literals in the changed `.ts`, `.tsx` and `.py` files.

Longest verbatim excerpts from the log:

| Length | File | Text |
|---|---|---|
| 151–152 chars, 4 sentences | `src/lib/linking/fixtures/owner-example.ts:10` (also `WORD_LINKING_PROMPT.md:19`, `docs/word-linking/01-investigation-taggers.md`, `02-diagnosis.md`) | the owner's example `„Сигналът дойде. Започва процедурата … погледа му“` |
| 90 | `docs/word-linking/01-investigation-code-data.md` | one sentence pair, `Станцията е на emergy power … К‘саро не засича живот.` |
| 46 | `tools/tagger/worker.py:224`, `fixtures/eval-set.ts`, `03-plan.md` | sentence fragments |
| ≤ 44 | everything else | — |

- **Longest committed excerpt:** the owner example, 169 chars with its lead-in `Съобщението гласи:`, in
  `src/lib/linking/fixtures/owner-example.ts:10`. It is the only multi-sentence excerpt.
  - The owner supplied it in the spec (`WORD_LINKING_PROMPT.md` §2).
  - It is already public: an anonymous `curl http://localhost:3000/entry/record-19` contains it.
  - It is acceptable under the "prefer text already on the public site" rule.
- Every other test sentence is a single sentence of ≤ 131 chars. The longest is
  `fixtures/eval-set.ts:49` (`На 7 светлинни години екипажът намира дамортски ускорител …`), and it is not
  verbatim from the log.
- The long literals in `src/lib/linking/rules.ts:7,22,41` (1,164 / 871 / 213 chars) are word lists
  (pronouns, time/unit words, numerals), not excerpts.

## 9. npm dependencies — PASS

- `git diff b8f3fa1 HEAD -- package.json`: only two scripts were added, `"tag": "tsx scripts/tag.ts"` and
  `"linking:eval": "tsx scripts/linking-eval.ts"`.
- `dependencies` and `devDependencies` are unchanged. `package-lock.json` has no diff.

## 10. Repo guards — PASS

- `tests/repo-guards.test.ts` passed as part of `npm test`. It now includes "no 'use client' file imports the
  linking context or the word-links data module".
- Independent re-check of legacy names: `grep -rnE "crew_members|ship_subsystems|ship_records" src` outside
  `legacy-keys.ts` finds nothing.
- `@media`: there is none in any `src/**/*.scss` outside `src/styles/`.
- Client components:
  - All 24 files whose first statement is `'use client'` were checked for imports. They import only
    `import type …` from `@/lib/data/types`. None imports `lib/linking/*`, `lib/data/word-links`, `lib/db` or
    the codec.
  - `InteractiveText.tsx`, `EntryView.tsx` and `AttributeTable.tsx` are server components and import only the
    type `Segment`/`EntryLinks` from `lib/linking`.
  - `context.ts` and `word-links.ts` mention `'use client'` only in comments.

## 11. `any` / ts-ignore / eslint-disable — PASS (minor note)

- `git diff b8f3fa1 HEAD -- '*.ts' '*.tsx' '*.mjs'` has no added `: any`, `as any`, `<any>`, `@ts-ignore`,
  `@ts-expect-error`, `@ts-nocheck` or `eslint-disable`. The only regex hit is the English word "any" in a comment.
- `eslint.config.mjs` adds `tools/**` to `globalIgnores`. The directory holds only Python and PowerShell, so
  this is reasonable.
- Python `tools/tagger/worker.py` has three `# noqa: BLE001`. Two give a reason (lines 192, 215).
  **Minor:** line 270 (`except Exception as exc:  # noqa: BLE001`, in the self-test loop) has none.
  Suggested: `# noqa: BLE001 - a failing case is reported and counted, the self-test continues`.
- `as unknown as StoredTokensV1` at `scripts/lib/tagger/write.ts:73` is a sentinel for invalid rows
  (`k: -1`). It is not an `any`.

## 12. Client bundle — PASS

The clone's `.next/static` (1.5 MB) was searched with `grep -rl` for these strings. All had 0 hits:

- table and column names: `tag_lexicon`, `entity_text_tags`, `verb_seen`, `text_hash`, `legacy_table`,
  `search_vector`, `zz_verify`
- config constants: `N_BG`, `TOKENIZER_VERSION`
- secrets and drivers: `DATABASE_URL`, `SESSION_SECRET`, `AUTH_PASSWORD`, `postgres`, `drizzle`
- linker identifiers and rule ids, which survive minification as string literals: `buildNameIndex`,
  `linkText`, `noun-verb-lookalike`, `unknown-capitalised`, `adj-name-derived`, `noun-low-df`, `shared-name`
- other markers: `Addendum`, `stanza`, `BTB`, `lexicon`
- Cyrillic from `rules.ts`, fixtures and names (`хиляда`, `годината`, `Съобщението`, `крила`, `Даморти`,
  `Бездната`), including the `\u0445\u0438\u043b` escaped form

The single `sha256` hit is zod's `sha256_hex` format regex, a pre-existing dependency.

## 13. README / CLAUDE.md against the scripts — PASS with notes

Verified as accurate:

- **`npm run tag` flags** match `scripts/lib/tagger/args.ts`: `--changed` (default), `--all`,
  `--entry <slug>` (repeatable), `--dry-run`, `--sample <n>`, `--status`, `--help`. One scope only;
  `--status` takes no other option.
- **Exit codes** 0, 1 and 2 match `scripts/tag.ts`.
- **`npm run import --no-tag`** exists in `src/lib/import/args.ts:50`. "The tagging step never changes the
  import result" is covered by tests 9 and 10 in `import-tagging.test.ts`.
- **`npm run linking:eval`** is documented as read-only, and its `--mode stored|fallback|predicted` and
  `--all` options match `scripts/linking-eval.ts`.
- **`setup.ps1`**:
  - It needs Python 3.13, via `py -3.13` or `python` checked for 3.13.
  - `-Force` recreates the venv and keeps the models.
  - It installs CPU-only torch (`torch==2.15.0+cpu`, asserted `+cpu` and no CUDA) and `stanza==1.15.1`.
    `requirements.txt` and `requirements.lock.txt` agree.
  - It runs `worker.py --download` and `--selftest`; both flags exist in `worker.py`'s argparse.
  - It installs nothing globally.
- **Constants:** `N_BG = 3`, `N_EN = 2` and `TOKENIZER_VERSION` are in `src/lib/linking/config.ts`, as documented.
- **The PowerShell note**, tested in Windows PowerShell 5.1.26100 in the clone with `--help`, which exits
  before any DB access:
  - `npx tsx scripts/tag.ts --help` prints usage.
  - `npm.cmd run tag -- --help` prints usage, exit 0.
  - `npm run tag '--' --help` prints usage, exit 0.

  All three documented forms work. I did not test the bare `npm run tag -- …` form, because losing the flag
  would start a writing `--changed` run on production.

Notes (minor, documentation):

- `CLAUDE.md` (Database rules) says to "compare `npm run tag -- --status` before/after". That form is the
  dangerous one in PowerShell 5.1: the flag is dropped, so it becomes a writing `npm run tag`. The warning
  follows two bullets later. Suggest writing it as `npx tsx scripts/tag.ts --status`.
- The `--status` comparison that README and CLAUDE.md both prescribe does not work today (check 14).
- Not verified (needs the tagger / a real run): the timing (≈4–5 min for `--all`) and the disk/download sizes.

## 14. `tag --status` crash — FAIL (major)

**Reproduction:** in the clone, run `npx tsx scripts/tag.ts --status`. It is read-only and opens a READ ONLY
transaction. Output:

```
Fields: 2711 — fresh 2711, stale 0, missing 0; orphan rows 0; invalid rows 0
Tagger stanza-1.15.1/bg-1.15.0/en-1.15.0/tok-1: 2711 row(s)
Lexicon: */meta 1, bg/form 8329, bg/lemma 2154, en/form 639, en/lemma 241
FAILED — TypeError: status.metaBuiltAt.toISOString is not a function (nothing written)
```

The exit code is 1, and the checksum lines are never printed.

**Root cause:**

- `scripts/lib/tagger/write.ts:216` types the raw query as `{ built_at: Date }`, and
  `scripts/lib/tagger/report.ts:109` calls `.toISOString()` on it.
- `openScriptDb()` (`scripts/lib/script-db.ts:19`) wraps the same postgres.js client with `drizzle(sql)`.
  drizzle-orm's postgres-js driver (`node_modules/drizzle-orm/postgres-js/driver.js:17-18`) replaces the
  client's parsers for the date/time types (OIDs 1184, 1114, 1082, …) with an identity parser.
- As a result, raw `sql` queries on that client return `timestamptz` as a **string**, not a `Date`.
- The same mistyping exists for `tagged_at: Date` at `write.ts:65`, which flows into `taggedAt?: Date` in
  `src/lib/linking/types.ts:65`. It is latent: no Date method is called on it.
- No unit test covers `printStatus`/`readStatus` with a real driver; there is no `report.test.ts`.

**Impact:** `--status` is the documented before/after safety check (CLAUDE.md, README). It exits 1 every time
the lexicon has been built, which is the case now. The count lines print, but the two checksums meant for
comparison never do.

**Suggested fix:**

- Type `built_at` and `tagged_at` as `string | Date` and normalise them. For example:
  `metaBuiltAt: meta ? new Date(meta.built_at) : null`. The `iso()` helper in `src/lib/data/word-links.ts:15`
  already handles both types.
- Alternatively, select `built_at::text`.
- Add a `report.test.ts` that feeds a string timestamp to `printStatus`.

## Checks not run

- Live UI and linking correctness: other verifiers own these, and this brief covers the build.
- The bare PowerShell `npm run tag -- --flag` form: running it would write to production.
- `setup.ps1` and timing/size figures: they need installs and long runs that the brief does not cover.

## Cleanup

- Deleted from the clone: `node_modules/`, `.next/`, `.env`, `.env.local`.
- Scratch scripts `lit.py` and `log.py` stay in the scratchpad `v1/` folder.
- No project file was modified except this report.
- No `.tmp-v1` directory was created.
