# X'aro

Ship computer of the X'aro: crew, ship systems, a searchable archive of entries (characters, places,
systems, records, …), a `.txt` import that uses the local Claude CLI, and the Kodning weapon creator.

Next.js 16 (App Router, React 19, TypeScript strict), SCSS modules, Drizzle ORM on PostgreSQL
(`postgres` driver), `iron-session` for the single-password login, `zod` for validation,
`node:test` + `tsx` for tests. Deployed on Vercel.

## Setup

Requires Node 22.x.

```sh
npm ci
cp .env.example .env.local   # then fill in the values (see below)
npm run dev                  # http://localhost:3000
```

### Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `DATABASE_URL` | `.env` / `.env.local`, Vercel | PostgreSQL connection string |
| `AUTH_PASSWORD_HASH` | `.env.local`, Vercel | scrypt hash of the login password (`scrypt:N:r:p:<salt hex>:<hash hex>`, no `$`) |
| `SESSION_SECRET` | `.env.local`, Vercel | 64 hex characters; encrypts the session cookie |
| `CLAUDE_BIN` | local only, optional | path to the `claude` executable when it is not on `PATH` |
| `IMPORT_MODEL` | local only, optional | Claude model alias for the import |
| `IMPORT_TIMEOUT_MS` | local only, optional | timeout of one Claude call |
| `IMPORT_STUB_FILE` | local only, testing | use this JSON file as the model reply; Claude is not called |

Without `AUTH_PASSWORD_HASH` or `SESSION_SECRET` the site fails closed: everything is readable, nobody
can log in, and every write returns 401. Scripts load `.env.local`, then `.env`; they never print values.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run typecheck` | `next typegen && tsc --noEmit` |
| `npm run lint` | ESLint (flat config) |
| `npm test` | all unit tests (`node --test` with `tsx`) |
| `npm run set-password` | change the login password (see below) |
| `npm run import -- …` | import `.txt` files through the local Claude CLI (see below); tags the changed fields afterwards |
| `npm run tag [-- --changed \| --all \| --entry <slug> …] [--dry-run] [--sample <n>] [--status]` | word tagging for entry links (see [Word links](#word-links)); no flag = `--changed` |
| `npm run linking:eval` | the word-link evaluation set (read-only) |
| `npm run search:eval` | the search test queries, in a read-only transaction |
| `npm run db:backup` | export + checksums of the three legacy tables to `backups/<timestamp>/` |
| `npm run db:copy-legacy [-- --dry-run]` | copy new legacy rows into `entities` (idempotent; rows already copied and the O1 exclusions are skipped; the dry run rolls back) |
| `npm run db:verify-legacy [-- --coverage \| --drift]` | read-only checks of the legacy tables against the backup; `--coverage` and `--drift` treat the O1 exclusions as expected-absent |
| `npm run db:generate` / `db:check` | drizzle-kit `generate` / `check` only |
| `npm run db:migrate [-- --dry-run]` | guarded migration runner (backup first; dry run rolls back) |
| `npm run verify:cleanup [-- --snapshot \| --compare \| --throttle]` | remove marked verification rows from the NEW tables (their word-tag rows go by cascade; then run `npm run tag` to rebuild the lexicon) |

drizzle-kit `push`, `pull`, `introspect`, `migrate` and `studio` are disabled on purpose: the database is
production and holds the legacy tables.

### Passing flags (Windows PowerShell)

In **Windows PowerShell 5.1** `npm` is the `npm.ps1` shim, and PowerShell removes a bare `--` before npm sees
it. npm then takes the flags after it as its own settings and the script runs **without** them:
`npm run import -- file.txt --dry-run` becomes a **real import**, `npm run tag -- --all --dry-run` becomes a
plain (writing) `npm run tag`, `npm run verify:cleanup -- --snapshot` becomes the cleanup. Every
`npm run x -- --flag` in this README is written for Git Bash / cmd / PowerShell 7. In Windows PowerShell run the
script directly with `npx tsx scripts/<name>.ts --flags` (recommended), or use one of the other two forms:

```powershell
npx tsx scripts/tag.ts --all --dry-run          # run the script directly (the npm script is "tsx scripts/<name>.ts")
npm.cmd run tag -- --all --dry-run              # the .cmd shim keeps the --
npm run tag '--' --all --dry-run                # a quoted -- is passed through
```

`npm run tag` with no flag is safe everywhere: its default is `--changed`.

## Login

One password, no user accounts. `/login` asks for the access code; the session cookie is HTTP-only,
`SameSite=Lax`, `Secure` in production, valid 30 days. Add entry, Import, Edit and Delete appear only
when logged in, and every write route checks the session on the server.

**Throttling:** 5 attempts per 15 minutes per client address (stored hashed in `auth_throttle`). The
6th and later attempts in the window are refused **even with the correct password**, until the window
ends (the response says how long).

**Trusted proxy required:** the throttle takes the client address from `X-Real-IP` / `X-Forwarded-For`,
and the same-origin check of the write routes compares `Origin` with `X-Forwarded-Host` (then `Host`).
On Vercel the platform overwrites these headers. When self-hosting, run the app only behind a reverse
proxy that overwrites (not appends to) `X-Real-IP`, `X-Forwarded-For` and `X-Forwarded-Host`; otherwise
a client can set them and get fresh throttle buckets.

**Change the password:**

```sh
npm run set-password                 # asks twice, writes AUTH_PASSWORD_HASH to .env.local
```

Then copy the new `AUTH_PASSWORD_HASH` into Vercel and redeploy. A password change logs out every
session (the session stores a fingerprint of the hash). `-- --generate` creates a phone-friendly password;
`-- --rotate-secret` also replaces `SESSION_SECRET`.

## Entries

`/entry/new` and `/entry/<slug>/edit` (login required) edit name, type, aliases (one per line), summary,
text and attributes (key/value rows; keys are lower-case `a-z`, `0-9`, `_`). The slug is fixed when an
entry is created, so renaming keeps its address. Delete asks for confirmation and also removes the
entry's links to other entries. API: `POST /api/entries`, `PUT` / `DELETE /api/entries/<id>`.

## Import workflow

The website only **queues** files; processing runs on the owner's PC with the Claude Code CLI on the
subscription account. The deployed site never calls Claude.

1. Install the Claude CLI once (Windows PowerShell): `irm https://claude.ai/install.ps1 | iex`. Open a new
   terminal, run `claude` and log in with the subscription account; `claude auth status --text` checks it.
   Make sure `ANTHROPIC_API_KEY` is **not** set, or the CLI bills the API instead.
2. Queue a file: log in, open **Import**, upload a `.txt` (≤ 1 MiB). It is stored as `pending`.
   Or import a local file directly (step 3, first form). Where records come from is not revealed: every
   import source is stored, shown (Import list, `Source:` on entry pages, `[Addendum · …]` markers) and named
   in the prompt to Claude as **"unknown"**, whatever the file was called (only `zz-verify-*` test files keep
   their name, for `verify:cleanup`). Queued uploads can therefore not be told apart by name.
3. Process on the PC, in the project folder:
   ```sh
   npm run import -- path/to/file.txt --dry-run   # show the plan; writes NOTHING
   npm run import -- path/to/file.txt             # import one file
   npm run import -- --pending                    # process the upload queue
   npm run import -- --pending --retry-failed     # also retry failed uploads
   ```
   `--force` re-imports a file whose content was already imported (otherwise a no-op); `--model <alias>`
   picks the model; `--no-tag` skips the word tagging of step 4. In Windows PowerShell write
   `npx tsx scripts/import.ts path/to/file.txt --dry-run` (see [Passing flags](#passing-flags-windows-powershell)):
   there `npm run import -- path/to/file.txt --dry-run` loses `--dry-run` and imports for real.
4. Read the summary: created / updated / relations / skipped, plus notes. An alias match with a
   **different type** is not merged; it is created and reported as "possible duplicate of `<slug>`" —
   check those by hand. Long files are split on paragraph boundaries; each source is written in one
   transaction; invalid model output is retried twice, then the source is marked `failed`.
   When entries were created or updated (and neither `--dry-run` nor `--no-tag` is given), the import then
   tags the changed fields for word links, exactly like `npm run tag`. This step never changes the import's
   result or exit code: if the tagger is not installed it prints
   `WARNING: word tagging skipped — tagger not installed …`, on any other error `WARNING: word tagging failed: …`;
   the import is saved either way — run `npm run tag` later.

Sample files are in `samples/`.

## Search

`/search?q=…&type=…` and `GET /api/search` combine full-text rank with trigram similarity; names and
aliases rank highest. Linked words in an entry open the entry or a search (see [Word links](#word-links)).

Known limits:

- Typo tolerance covers names and aliases only; a misspelt word that occurs only in a body is not corrected.
- A hit found only through the apostrophe-folded form (`xaro` in a body) is listed, but its snippet shows
  the start of the text without a highlight.
- One- and two-character queries match names by prefix but not aliases (`ft` does not find Warp via `FTL`).
- A snippet can start inside an apostrophe word ("aro is equipped…" for "X'aro is…").

**Tuning later.** `entities.search_vector` is generated from the SQL function
`xaro_entity_search_vector`. Change weights with `CREATE OR REPLACE FUNCTION …`, then recompute with
`UPDATE entities SET name = name` — note this also bumps `updated_at` on every row (trigger). A change to
`xaro_array_to_text` additionally needs `REINDEX INDEX entities_aliases_trgm_idx`. Run
`npm run search:eval` afterwards.

## Word links

Words in an entry's summary, text and attribute values are linked by rules that use a grammar tagger
(Stanza: part of speech and base form per word). The tagger runs **only on the PC**; its result is stored in
`entity_text_tags` (per entity and field) and `tag_lexicon` (corpus counts), and the site only reads them.

What is linked:

- **Entry names and aliases** → straight to `/entry/<slug>` (quiet solid underline). Bulgarian inflected forms
  and every apostrophe variant (`К‘саро`, `K’саро` with a Latin K) count. Names that are also ordinary words
  (`Бездната`, `Гласът`, `Thrusters`) link only when capitalised in the middle of a sentence; lower-case
  ordinary-word aliases (`детето`, `мост`) never link to the entry. The castes `Ал`, `Ка`, `Та`, `Ву` link when
  capitalised. A name shared by two entries links to a search. An entry never links to itself.
- **Other names and story-relevant nouns** → `/search?q=…` (fainter dotted underline): proper nouns always;
  a common noun only if its base form occurs in at least `N_BG = 3` entries (Bulgarian) / `N_EN = 2` (English),
  and — Bulgarian only — never if the same written form is tagged as a verb anywhere (`крила`). Adjectives made
  from names (`дамортски`) link to a search.
- **Plain:** verbs, participles used as nouns, adverbs, pronouns, conjunctions, prepositions, ordinary
  adjectives, numbers (except inside a name such as `Ускорител 6719`), time and unit words, `[Addendum · …]`
  marker lines.

**Install the tagger** (once, in Windows PowerShell, in the project folder; needs Python 3.13):

```powershell
powershell -ExecutionPolicy Bypass -File tools/tagger/setup.ps1          # -Force recreates the venv
```

It creates `tools/tagger/.venv` (CPU-only PyTorch + Stanza, pinned by `requirements.lock.txt`) and downloads
the Bulgarian and English models into `tools/tagger/models` — ≈530 MB download (pip ≈160 MB, models ≈370 MB),
≈1.1 GB on disk (venv ≈740 MB + models ≈370 MB, measured), nothing
installed globally, both folders git-ignored. After setup it works offline; tagging needs ≈1–1.5 GB RAM.

**Run it:**

```sh
npm run tag                         # = --changed: fields that are new, edited or tagged by an older tagger
npm run tag -- --all                # re-tag everything (≈4–5 minutes for 448 entries: ≈3.7 min tagging + writes)
npm run tag -- --entry record-19    # one entry (repeatable)
npm run tag -- --all --dry-run      # tag in memory and print the plan; writes NOTHING
npm run tag -- --entry record-19 --dry-run --sample 1   # per-word report: tag, base form, decision, rule
npm run tag -- --status             # read-only: fresh / stale / missing / orphan fields, checksums
```

In Windows PowerShell write `npx tsx scripts/tag.ts --all --dry-run` and so on — see
[Passing flags](#passing-flags-windows-powershell). Every run that writes also rebuilds `tag_lexicon`. Exit
codes: 0 ok, 1 error (nothing written), 2 tagger not installed.

**After editing entries on the website, run `npm run tag`** (= `--changed`). The website cannot run the
tagger. Each stored row keeps a SHA-256 hash of the field text it was made from; a field created or edited on
the website simply no longer matches its hash, so nothing has to mark it stale and the website writes nothing
extra. Until the next `npm run tag`, such a field is linked by a **fallback** (entry names still match; other
words use the lexicon's majority tag; unknown capitalised words mid-sentence link to a search) and a logged-in
user sees a one-line note under the entry. Deleting an entry deletes its tag rows (`ON DELETE CASCADE`).
`npm run import` tags what it wrote by itself.

**Retuning.** `N_BG`, `N_EN` and the other thresholds are code constants in `src/lib/linking/config.ts`;
the lexicon stores raw counts, so a change needs no re-tag — deploy and it applies. A change to the word
splitting (`src/lib/linking/tokenize.ts`) must bump `TOKENIZER_VERSION`; every stored row is then stale
(fallback) until `npm run tag` re-tags it.

**Removing the feature** (owner only, together with reverting the code that reads the tables; the old code
never reads them, so leaving them is harmless):

```sql
-- !!! NOT EXECUTED. OWNER ONLY.
BEGIN; DROP TABLE public.entity_text_tags; DROP TABLE public.tag_lexicon; COMMIT;
```

## Deploying (owner)

Agents never push or deploy. In Vercel: add `AUTH_PASSWORD_HASH` and `SESSION_SECRET` (from
`.env.local`); keep `DATABASE_URL`; no Output Directory override; Node.js 22.x. Right after a deploy, on
the PC: `npm run db:backup`, `npm run db:copy-legacy -- --dry-run` (shows what would be inserted), then
`npm run db:copy-legacy` (picks up records added on the old site meanwhile),
`npm run db:verify-legacy -- --coverage` and `-- --drift`, and fix by hand any record it lists as changed.

The 25 test and duplicate records removed under owner decision O1 (legacy `ship_records` ids 2–9, 11, 12,
14–23, 26, 27, 29, 34, 35; copies deleted from `entities` on 2026-11-24, backup in
`backups/o1-delete-20261124T161525Z/`) are listed in `src/lib/data/legacy-exclusions.ts`. The copy never
inserts them again, `--coverage` expects them to have no copy, and `--drift` lists changes to them only as
information. To bring one back, remove its id from that list and run the copy.

## Legacy tables

`crew_members`, `ship_subsystems` and `ship_records` are the old site's tables. They are read only by the
backup, copy and verify scripts; the application uses `entities` only (old URLs such as
`/ship_record/<id>` redirect through `entities.legacy_table` / `legacy_id`). When the new site is live
and the drift check is clean, they can be dropped:

```sql
-- !!! NOT EXECUTED. OWNER ONLY, after the new site is deployed,
-- !!! "npm run db:copy-legacy" has been re-run, and "npm run db:verify-legacy -- --drift" is clean.
-- !!! Keep the backups/ folder. There is no undo.
BEGIN;
DROP TABLE public.crew_members;      -- also drops its indexes and identity sequence
DROP TABLE public.ship_subsystems;
DROP TABLE public.ship_records;
DROP SEQUENCE IF EXISTS public.ship_subsystems_id_seq;
DROP SEQUENCE IF EXISTS public.records_id_seq;
COMMIT;
```

No code change is needed afterwards.
