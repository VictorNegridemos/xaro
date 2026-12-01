# CLAUDE.md — notes for agent sessions

Read `README.md` first. History and decisions: `docs/overhaul/` (`03-plan.md` = the design,
`04-execution-log.md` = what was actually built and every deviation).

## Next.js 16

This Next.js version differs from older training data (`proxy.ts` instead of middleware, async
`params`/`searchParams`, `PageProps<'/route'>` types from `next typegen`, …). Read the version-matched docs
in `node_modules/next/dist/docs/` before using an API. `agentRules: false` is set in `next.config.ts`, so
`next dev` does not write an `AGENTS.md`.

## Database rules (production database — read before touching anything)

- `DATABASE_URL` points at the LIVE production database. Never print it.
- drizzle-kit runs **`generate` and `check` only**. Never `push`, `pull`, `introspect`, `migrate` or
  `studio` (the config refuses them; keep it that way). Schema changes go through a new migration file
  reviewed by the owner and `npm run db:migrate` (guarded: allow-list of statement forms, backup, dry run).
- The legacy tables `crew_members`, `ship_subsystems`, `ship_records` are **read-only**. Only the
  backup/copy/verify scripts read them. Never write, alter or drop them (the drop SQL in the README is for
  the owner).
- In `src/`, those three names may appear **only** in `src/lib/data/legacy-keys.ts`, and only as values
  bound as query parameters (compared with `entities.legacy_table`), never as SQL identifiers.
  `tests/repo-guards.test.ts` enforces this.
- The app uses the new tables only: `entities`, `entity_relations`, `import_sources`, `auth_throttle`,
  `entity_text_tags`, `tag_lexicon`. `search_vector` is generated: never select or write it. Slugs never change
  after creation.
- The word-tag tables (`entity_text_tags`, `tag_lexicon`) are written **only** by `npm run tag` (and the tagging
  step of `npm run import`); the website and `verify:cleanup` never write them (entity deletes cascade to tag
  rows). Before any change to the tagger or to how tags are written runs on production, run it with
  `--dry-run` first (read-only transaction) and compare `npx tsx scripts/tag.ts --status` before/after.
- Test data written to production must be marked (`ZZ-VERIFY …` names, `zz_verify` attribute, or
  `zz-verify-*` import filenames) and removed with `npm run verify:cleanup`
  (`-- --snapshot` before, `-- --compare` after).
- **Windows PowerShell 5.1 drops a bare `--`** (`npm` is `npm.ps1`), so `npm run x -- --dry-run` runs `x`
  WITHOUT `--dry-run` — a real write. From PowerShell run `npx tsx scripts/<name>.ts --flag` or
  `npm.cmd run x -- --flag`; Git Bash is unaffected. `npm run tag` with no flag (= `--changed`) is safe.

## Where things live

- `src/app/` routes. Pages render content only — never their own `<main>`; the shell (`AppShell`,
  rendered once by `layout.tsx`) provides `main#content`. Wrap page content in `PageFrame`
  (`src/components/shell/PageFrame.tsx`) and `Panel`.
- Import sources are stored and shown as **"unknown"** (`src/lib/import/source-name.ts`, `storedSourceName`): the
  real file name is used only to read the file — never stored, rendered, written into `[Addendum · …]` markers or
  sent to Claude. Only `zz-verify-*` test names are kept.
- `src/app/api/` route handlers. Logic lives in testable factories (`src/lib/entries/handlers.ts`,
  `src/lib/import/handlers.ts`) whose **first step is `requireApiAuth(request)`** (same-origin + session).
  Every new mutating route must do the same; protected pages call `requirePageAuth(path)`.
- `src/lib/data/` typed data access (every function takes an optional `db`/`tx` last argument);
  `src/lib/db/` client and Drizzle schema; `src/lib/auth/` session, password, throttle;
  `src/lib/search/` search SQL and parsing; `src/lib/import/` the Claude import pipeline;
  `src/lib/entries/` entry schema/limits/handlers; `src/lib/weapon/` weapon creator logic;
  `src/lib/linking/` word links (tokenizer, codec, name index, linker — pure; `context.ts` is the server-side
  cache, imported only by the entry page); `src/lib/data/word-links.ts` the tag-table reads.
- `src/components/ui/` the design-system primitives (`Button`, `Field`, `Panel`, `StateBlock`, …);
  `shell/`, `entry/`, `entry-form/`, `search/`, `import/`, `auth/`, `weapon/`.
- `scripts/` local tsx scripts (`scripts/lib/script-db.ts` for a connection). `scripts/tag.ts` +
  `scripts/lib/tagger/` (`runTagging`: select → tag → write → lexicon); `scripts/lib/import-tagging.ts` the
  import's tagging step (a missing tagger is a warning, never an import failure).
- `tools/tagger/` the Python tagger (Stanza; `setup.ps1`, `worker.py`, requirements). `.venv/` and `models/`
  are git-ignored and never committed; the site never runs Python.
- There is no root `loading.tsx` on purpose: streaming would turn `notFound()` / `redirect()` /
  `permanentRedirect()` into HTTP 200 with an in-body redirect. Add `loading.tsx` only to routes that
  never redirect or 404 (as `/search` does).

## Weapon creator

The rules and data are frozen: `src/lib/weapon/data.ts` is a verbatim copy of the old tables (never
reformat it; ESLint formatting rules are off for it). Every change must keep
`src/lib/weapon/golden.test.ts` green against `docs/overhaul/baseline/weapon-creator-golden.json`.
Under the Devouring specialisation the type select and Smart checkbox are `disabled` (owner decision O3).

## Word linking

Plan and decisions: `docs/word-linking/` (`00-owner-decisions.md` is binding, `03-plan.md` the design,
`04-execution-log.md` what was built). Changing `src/lib/linking/tokenize.ts` (word splitting, sentence or
language rules) **requires bumping `TOKENIZER_VERSION`** in `src/lib/linking/config.ts`: stored rows are aligned
to the tokenizer's word tokens, so they become stale and render with the fallback until `npm run tag` re-tags
them. Thresholds (`N_BG`, `N_EN`, …) are code constants; the lexicon stores raw counts, so no re-tag is needed.
Website edits need no extra write: a field is stale when its SHA-256 no longer equals `text_hash`.

## Styles

SCSS modules only, tokens as CSS custom properties (`src/styles/_tokens.scss`). Breakpoints exist only as
the mixins `desktop`, `landscape`, `portrait` (plus `hover`, `coarse`, `motion-ok`, `reduced-motion`) in
`src/styles/_layout.scss`; `@media` is not allowed in component modules (repo guard). Partials in
`src/styles/` emit no CSS. Use `@use 'index' as *;`.

## Commands

```sh
npm run typecheck && npm run lint && npm test && npm run build   # the gate; all must exit 0
npm run dev                                                       # one dev server per working tree
```

Work on a branch, commit locally; never push, deploy or change Vercel unless the owner asks. Never commit
`.env*` (except `.env.example`), `.secrets/` or `backups/`.
