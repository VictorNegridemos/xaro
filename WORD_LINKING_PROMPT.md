# X'aro — smarter click-a-word linking: orchestration prompt

You are the **orchestrator** for one feature change in the X'aro website at `D:\React\xaro` (Windows; PowerShell and Git Bash available). Read this whole file before doing anything. You coordinate subagents and keep your own context for decisions, hand-offs and the final report; subagents do the bulk of reading, coding and checking.

Read `D:\React\xaro\CLAUDE.md` and `README.md` first — they bind you and every subagent (production database rules, where things live, the gate, Next.js 16 notes).

---

## 1. Background

- X'aro is the knowledge base of a Dungeons & Dragons sci-fi horror campaign: Next.js 16 / React 19 / strict TypeScript / SCSS modules, Drizzle on Postgres (Prisma Postgres), deployed on Vercel from `main`. Entries live in the `entities` table (`name`, `aliases`, `summary`, `body`, `attributes`, `type`, `slug`, …).
- Most entry text is **Bulgarian** (about 410 of 448 entries came from a Bulgarian campaign log via the Claude import); the older entries are **English**. Both must work.
- Entry pages render `summary`, `body` and attribute values through `src/components/entry/InteractiveText.tsx`, which uses `tokenizeInteractive()` in `src/components/entry/interactive-text.ts`. Today **every word longer than 3 characters** becomes a link to `/search?q=<word>`; the only filter is a 51-word English stop list inherited from the old site. Used by `EntryView.tsx` and `AttributeTable.tsx`.

## 2. The problem (owner's words, condensed)

Almost every word is highlighted. The owner wants **names, locations, items and objects** linked, but not ordinary words. Owner's example (a record body):

> Съобщението гласи: „Сигналът дойде. Започва процедурата по пробуждане на детето. Утробата ще стане люлка, а люлката крила. Бездната ще трепери когато срещне погледа му“.

- Must **not** be linked: `гласи`, `дойде`, `Започва`, `крила`, `трепери`, `когато`, `срещне`, `стане`.
- Linked today and acceptable to stay linked: `Съобщението`, `Сигналът`, `процедурата`, `пробуждане`, `детето`, `Утробата`, `люлка`, `люлката`, `Бездната`, `погледа`.
- Note on `крила`: in this sentence it means "wings" (a noun, with the verb elided). The owner nevertheless wants it plain. Treat this as a known hard case: report how the chosen method handles it and propose options; do not hard-code a one-off exception for this word.

## 3. Decisions already made by the owner (do not re-open)

| Topic | Decision |
|---|---|
| How words are chosen | **Nouns and names via a part-of-speech (grammar) tagger** — verbs, conjunctions, adverbs, pronouns, prepositions and other function words stay plain. |
| Where a link goes | If the word/phrase matches a **known entry** (name or alias, allowing Bulgarian inflected forms such as definite-article endings -ът/-ят/-а/-я/-та/-то/-те and plurals, and English plurals), link **straight to that entry** (`/entry/<slug>`). Otherwise link to the search page as today. |
| Languages | Bulgarian and English text must both be handled. |

A tagger cannot run on Vercel's serverless functions in practice (the strong Bulgarian taggers are Python libraries with large models). The expected shape is therefore: **tag on the owner's PC** (as part of `npm run import` and as a separate re-tag command), **store the result in the database**, and have the site render links from the stored result. Validate this assumption in investigation; if a viable alternative exists, present it at the checkpoint instead of assuming.

## 4. Hard rules

- **Production database.** `DATABASE_URL` is LIVE. Follow every rule in `CLAUDE.md`: never touch `crew_members` / `ship_subsystems` / `ship_records`; drizzle-kit `generate`/`check` only; schema changes only through a new reviewed migration file + `npm run db:migrate` (backup + dry run), **after owner approval**; verification rows marked `zz-verify-…` / `ZZ-VERIFY` and removed. Never print `DATABASE_URL`.
- **Owner checkpoints** (stop and ask, then wait):
  1. **Technology** (end of Phase 1): the specific tagger library/model, its install method (Python version, pip packages, model download size), and any other new dependency. Give arguments for and against each candidate. Nothing is installed on the owner's machine before approval.
  2. **Plan + migration SQL** (end of Phase 3): the plan summary, the exact migration SQL (if any), and how long the one-time re-tag of all ~448 entries will take.
  3. **Before writing tags for all entries to production** (Phase 4): show the dry-run output on a sample.
- **Downloads.** Python packages and models are installed only after checkpoint 1 approval, into a project-local virtual environment (e.g. `tools/tagger/.venv`, git-ignored), never globally. Model files are not committed.
- **Git.** Work on a new branch `word-linking` from `main` (`git fetch` first; the local checkout may be on the old `overhaul` branch — switch to an up-to-date `main` before branching). Commit locally after each completed workstream; end every commit message with the attribution line given in the session's system reminder. **Do not push, open a PR, merge or deploy** unless the owner asks.
- **No silent scope cuts.** Anything not done or not verified goes into the final report.
- Check current documentation for every library before using it (versions, licences, Bulgarian support, model sizes, CPU-only performance on Windows).
- Use the project's own conventions: SCSS mixins, `requireApiAuth` for any new mutating route, typed data access in `src/lib/data/`, pure functions with `node:test` + `tsx` tests.

## 5. How to work

- Every phase role below is a **separate subagent** with a self-contained brief: goal, files/areas, what is known, what to return, which files it may write. Independent work runs **in parallel** (send those agent calls in one message); parallel agents get disjoint file ownership and do not run git commands that change the tree.
- Subagents write their output to `docs/word-linking/`: `01-investigation-*.md`, `02-diagnosis.md`, `03-plan.md`, `04-execution-log.md`, `05-verification-<n>-*.md`.
- Treat subagent reports as claims; spot-check important ones (run the tests, read the diff) before building on them.
- Only one `next dev` can run per working tree; if several agents need the app, start one shared dev server yourself and tell them to use it.

## 6. Phases

### Phase 1 — Investigation (read-only, 3 agents in parallel)

- **A. Current code and data.** Read `interactive-text.ts`, `InteractiveText.tsx`, `EntryView.tsx`, `AttributeTable.tsx`, their tests, the import pipeline (`scripts/import.ts`, `src/lib/import/*`), entry create/edit (`src/lib/entries/*`, `src/components/entry-form/*`) and the schema (`src/lib/db/schema.ts`). Read-only queries on production: count entries by language (Cyrillic vs Latin text), total characters of summary+body+attribute text, distribution of name/alias lengths, how many names are multi-word, and 10 sample bodies (truncated). Write `01-investigation-code-data.md`.
- **B. Tagger options.** Research part-of-speech taggers/lemmatisers that support **Bulgarian and English**, CPU-only on Windows: at least CLASSLA, Stanza, UDPipe (incl. UDPipe 2 REST service — note it sends text to an external server, so flag privacy), spaCy (check whether a Bulgarian pipeline exists), and any JS/WASM option. For each: licence, install steps, model size, Python version, accuracy on Bulgarian UD (UPOS + lemma), speed on CPU, whether it gives lemmas (needed to match inflected forms to entry names), and how it handles proper nouns / names it has never seen. Install nothing; read docs and papers. Write `01-investigation-taggers.md` with a recommendation.
- **C. Matching entries in text.** Research how to find mentions of known entries (names + aliases, multi-word) in Bulgarian and English text: lemma-based matching using the tagger's lemmas, suffix rules for the Bulgarian definite article and plurals, Aho-Corasick or trie over token sequences, handling of `‘ ' ’` apostrophes in names like `Гин‘Срак` / `X'aro`, overlapping matches (longest wins), and avoiding links to the entry being viewed. Write `01-investigation-matching.md` with a recommended algorithm.

**Owner checkpoint 1 (technology):** present the tagger candidates with pros/cons and your recommendation, the install footprint, and any other new dependency. Wait for the owner's choice.

### Phase 2 — Diagnosis (1 agent)

Reads all Phase 1 files and the owner's choice. Produces `02-diagnosis.md`: how the owner's example would be tagged by the chosen tagger (run nothing yet — reason from docs; mark as prediction), expected failure cases (`крила`, elided verbs, capitalised sentence starts, invented names, English/Bulgarian mixed sentences, very short words like `Тор`), where tags should be stored (new table vs column on `entities`; staleness when an entry is edited on the website, where Python cannot run), what happens to text that has no stored tags yet (fallback rule), and risks.

### Phase 3 — Plan (1 planning agent, then 1 reviewing agent)

- The planner writes `03-plan.md`: data model and exact migration SQL (additive only); the tagging script (`npm run tag` with `--all`, `--changed`, `--dry-run`, `--entry <slug>`), how `npm run import` calls it, how stale or missing tags are detected and handled (including the fallback for entries edited on the website until the next `npm run tag`), the rendering logic (pure function: stored tokens + entity matches → links), link targets (entry vs search), the README/CLAUDE.md updates, the workstreams with **disjoint file ownership** and which run in parallel, and acceptance checks — including the owner's example sentence as a fixed test case and a labelled evaluation set (at least 40 Bulgarian and 20 English words drawn from real entries, each labelled "link" / "plain" per the owner's rule) with a target score.
- A second agent reviews the plan against this prompt and the diagnosis; the planner revises once.

**Owner checkpoint 2:** plan summary, migration SQL, re-tag duration estimate, the evaluation set's labels for the owner to correct. Wait for approval.

### Phase 4 — Execution

- **Step 1 (sequential):** branch, migration (backup → dry run → apply, per `CLAUDE.md`), shared types and stubs for the parallel streams.
- **Step 2 (parallel, disjoint files):**
  - **Tagger tool:** project-local venv setup script, the Python tagging worker, the `npm run tag` Node wrapper, writes to the new storage in transactions, `--dry-run` writes nothing.
  - **Rendering:** new pure tokeniser/linker replacing the over-eager rule in `interactive-text.ts`, entity matching, link targets, fallback for untagged text, unit tests (owner's example, evaluation set fixtures, apostrophe names, overlapping names, the entry's own name).
  - **Import and edit integration:** `npm run import` runs tagging for the entries it writes; entries created or edited on the website are marked stale; README and CLAUDE.md updated.
- **Step 3 (sequential):** integrate, then a dry run of `npm run tag --all` on a sample of 20 entries; **owner checkpoint 3** with that output; after approval run it for all entries and record counts and duration.

### Phase 5 — Verification and fix loop (max 3 iterations)

Fresh verifier agents that did not write the code, told to find failures, run **in parallel**; then fixing agents (parallel only if files are disjoint); repeat until all pass or 3 iterations are used. Anything still failing goes into the final report unembellished.

- **V1 Build:** `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` (build in a separate clone so a running dev server is not disturbed); no tagger/model files committed; venv git-ignored.
- **V2 Linking quality:** the evaluation set scored against stored production tags (precision and recall of "link" words, per language); the owner's example renders exactly the expected links, and the `крила` outcome is reported; 10 random Bulgarian and 5 English entries reviewed by eye in the browser; entity matches go to the right entry; no entry links to itself.
- **V3 Data safety:** legacy tables unchanged (checksums as in `README.md`/`docs/overhaul`); entities unchanged except the intended new tag data; `--dry-run` writes nothing; re-running `npm run tag --all` is idempotent; verification rows removed.
- **V4 UX:** entry pages at 1440×900, 844×390 and 390×844 — links visibly distinct but calmer than before, keyboard focus works, page weight and render time of a long entry not worse than before (measure).

## 7. Definition of done and final report

- Ordinary words are plain; names, locations, items and objects (nouns and names per the tagger) are links; known entries link straight to their entry page; both languages work.
- Work committed on `word-linking`, not pushed.
- Final report to the owner, short and concrete: what changed; evaluation scores; how the owner's example renders now (and what happened to `крила`); how to re-tag after editing on the website (`npm run tag --changed`); install footprint on the PC; anything not done or not verified; and whether to push / open a PR.
