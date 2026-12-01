# 04 — Execution log: smarter click-a-word linking

## Step 1 — sequential foundation (2026-11-30)

Branch `word-linking`. Plan: `03-plan.md` §1–§7, §6 Step 1. Owner approval of the migration: decision 19.

### What was done

| Area | Files |
|---|---|
| Schema + migration | `src/lib/db/schema.ts` (`entityTextTags`, `tagLexicon`, plan §1.3 verbatim), `drizzle.config.ts` (`tablesFilter` + 2 tables), generated `drizzle/0003_word_linking.sql`, `drizzle/meta/0003_snapshot.json`, `drizzle/meta/_journal.json` |
| Guard / runner | `scripts/lib/migration-guard.ts` (`NEW_TABLES` + 2 names), `scripts/lib/migration-guard.test.ts` (file list, `count('0003_word_linking.sql') === 3`, bad cases `CREATE TABLE "tag_lexicon_x"` and `ALTER TABLE "tag_lexicon" ADD COLUMN`), `scripts/db-migrate.ts` (`NEW_TABLES` + 2 names) |
| Shared types | `src/lib/linking/types.ts`: `UPOS_TAGS`, `UPOS_CODES`, `StoredTokensV1`, `TokenTag`, `EntityTextTagRow`, `Segment`, `LexiconRow`, `LexiconForm`, `LexiconLemma`, `Lexicon`, `NameFormClass`, `NameFormToken`, `NameForm`, `NameIndex`, `NameSourceEntity`, `NameIndexInput`, `TagScope`, `TagOptions`, `TagTimings`, `TagReport`, `TaggerUnavailableError`, `TAGGER_SETUP_HINT` |
| Complete modules (+ tests) | `normalize.ts` (`APOSTROPHES`, `foldHomoglyphs`, `hybridBase`, `unifyApostrophes`, `countScripts`, `normalizeKey`), `tokenize.ts` (`tokenizeField`, `taggerFormOf`, `WORD_PATTERN`, `ADDENDUM_LINE`), `codec.ts` (`encodeTokens`, `validateStoredTokens`, `decodeTokens`, `tokensMatch`, `storedLemma`, `uposToCode`, `codeToUpos`, `isUpos`, `toLexicon`, `EMPTY_LEXICON`), `fields.ts` (`listFields`, `fieldKind`, `isTextField`, `isNameField`, `FIELD_PATTERN`), `config.ts` |
| Fixtures | `fixtures/owner-example.ts` (text, 24 words with labels and hand-written predicted tags), `fixtures/eval-set.ts` (§7: 90 Bulgarian items = 89 scored + `маглев` with `label: null`, 52 English) |
| Stubs | `link.ts` (`linkText` → one plain segment), `name-index.ts` (`buildNameIndex` → empty index), `lexicon.ts` (`buildLexicon` → empty result), `scripts/lib/tagger/run-tagging.ts` (`runTagging` throws `TaggerUnavailableError`), `scripts/tag.ts`, `scripts/linking-eval.ts` (print "not implemented", exit 1) |
| Repo | `package.json` scripts `tag`, `linking:eval` (no dependency change); `.gitignore` (`/tools/tagger/.venv/`, `/tools/tagger/models/`, `__pycache__/`); `eslint.config.mjs` ignores `tools/**`; `tests/repo-guards.test.ts` (+3 tests: ignore lines, `tools/tagger` walk — skipped while the folder does not exist, no `'use client'` file imports `linking/context` or `data/word-links`); `src/lib/import/merge.ts` (`normKey` builds its class from `APOSTROPHES`) |

### Interfaces fixed for Step 2 (where the plan left the exact shape open)

- `buildNameIndex(input: NameIndexInput): NameIndex` with `NameIndexInput = { entities, tags: EntityTextTagRow[], lexicon }`;
  `NameIndex = { forms, byFirst: Map<key|stem, NameForm[]>, byEntity: Map<entityId, NameForm[]> }`.
- `buildLexicon(fields: LexiconSourceField[]): BuildLexiconResult` with `LexiconSourceField = { entityId, field, text,
  tokens }` and `BuildLexiconResult = { rows (form + lemma + meta row), skippedTerms, excludedStale }` (the plan said
  `→ LexiconRow[]`; the counts are needed for the report of §2.5 4d, so the result is an object).
- `runTagging(options: TagOptions, deps: TagDeps): Promise<TagReport>`, `TagOptions = { scope, dryRun, sample?, log }`,
  `TagDeps = { sql: Sql }` (the script connection; stream A may add optional fields only). Import call:
  `runTagging({ scope: { kind: 'changed' }, dryRun: false, log }, { sql: db.sql })`.
- `linkText(input: LinkInput): LinkResult` exactly as §3.4.
- `tokenizeField(text): TokenizedField = { text, words: WordToken[], sentences: TaggerSentence[], paragraphLangs,
  lang, masked }`. `WordToken` has the plan's fields plus `index`, `hybridBase`, `lang` (paragraph language).
  `TaggerSentence = { sentence, paragraph, lang, tokens, wordIndex }` (`wordIndex[i]` = word token index or -1).
- `decodeTokens(stored, surfaces)` needs the surfaces to resolve the `''` lemma; `encodeTokens(surfaces, tags, ranks?)`.

### Interpretations / deviations

1. **Sentence split with closing quotes:** after a `. ! ? …` run, trailing closing quotes (`“ ” " » ’ )`) stay in the
   ending sentence and the split falls after them (`„Четири.“ Пет` → `[„ Четири . “]`, `[Пет]`).
2. **`script`** of a word token is computed on its `taggerForm` (after homoglyph folding), so `K’саро` with Latin K
   is `cyr`; hybrids are `mixed` with `hybrid: true`.
3. **Field `lang`** = languages of the paragraphs that contain word tokens; `none` without word tokens.
4. **`listFields`** leaves out fields without any non-space character (an emptied summary's row becomes an orphan
   and is deleted by `--changed`), non-string attribute values, keys outside `[a-z0-9_]{1,63}`, aliases past
   index 99.
5. **`normKey`** keeps its behaviour exactly: it runs NFKC first, which turns `´` (U+00B4) into space + combining
   accent, so `К´саро` gives `к саро` as before (pinned in `normalize.test.ts`; `merge.test.ts` unchanged, green).
6. **V4 baseline** was measured on this working tree (rendering code still identical to `main`; Step 1 touched no
   rendering file) with `next build` + `next start -p 3100`, not in a separate clone of `main` (a clone would
   need `npm ci`, i.e. an install). Screenshots were not taken (left to Phase 5 V4).
7. `foldHomoglyphs` works per whitespace-separated chunk (so `Ипаг‘ Тангол` folds each part independently).

### Fixture check (read-only, production)

A temporary script (deleted) loaded all 448 entities in a READ ONLY transaction: every one of the 142 eval items'
`sentence` is an exact substring of a field of its `view` entry, every `word` is found on word-token boundaries,
every `entry:<slug>` target exists, and the owner example is the `body` of `record-19` (id 516) and tokenizes
into exactly the 24 fixture words.

### Acceptance checks (actual results)

| Check | Result |
|---|---|
| `npm run db:generate -- --name word_linking` | `drizzle/0003_word_linking.sql`, 3 statements; **byte-identical to plan §0** (only difference: no trailing newline) |
| `npm run db:check` | "Everything's fine" |
| `npm run db:generate` (again) | "No schema changes, nothing to migrate" |
| `node --import tsx --test scripts/lib/migration-guard.test.ts src/lib/linking/*.test.ts src/lib/import/merge.test.ts` | 60 pass, 0 fail |
| `npm run db:backup` | `backups/20261130T130054Z/`; crew_members 6 rows md5 449aea45…, ship_subsystems 8 rows md5 44efa0e3…, ship_records 35 rows md5 bb8110bd… |
| `npm run db:migrate -- --dry-run` | 1 pending (`0003_word_linking`, 3 statements) applied in the transaction; legacy copy 0 inserted; smoke OK (all 3 search indexes used); legacy checksums unchanged inside; after rollback `entity_text_tags`/`tag_lexicon` null, entities 448; "Dry run OK — nothing was kept." |
| `npm run db:migrate` | "Applied. drizzle.__drizzle_migrations now holds 4 row(s)."; counts `{"import_sources":1,"entities":448,"entity_relations":526,"auth_throttle":0,"entity_text_tags":0,"tag_lexicon":0}`; legacy unchanged |
| read-only check | `to_regclass` both non-null, both tables 0 rows, entities 448, 13 constraints on the two tables (2 PK, 10 CHECK, 1 FK) |
| `npm run db:verify-legacy` | "OK — no differences." (all three checksums unchanged) |
| `npm run typecheck` / `npm run lint` / `npm test` | exit 0 / exit 0 / 310 pass, 0 fail |
| `npm run build` | exit 0 (server stopped afterwards; port 3100 free) |

### V4 baseline (plan §8 V4 step 1)

`next start -p 3100`, 5 warm requests each after one warm-up, `curl -w "%{size_download} %{time_starttransfer} %{time_total}"`;
`<a ` counted between `<article` and `</article>`.

| Page | Bytes | TTFB samples (s) | Median TTFB | `<a ` in article |
|---|---|---|---|---|
| `/entry/other` | 668,406 | 0.232, 0.214, 0.189, 0.927, 0.183 | 0.214 | 1,835 |
| `/entry/record-19` | 91,766 | 0.131, 0.127, 0.126, 0.128, 0.127 | 0.127 | 25 |
| `/entry/thrusters` | 107,907 | 0.125, 0.131, 0.128, 0.126, 0.132 | 0.128 | 83 |

## Step 2 — C. Import + edit integration + docs (2026-11-30)

### What was done

| Area | Files |
|---|---|
| Import hook | `scripts/lib/import-tagging.ts` (new) `tagAfterImport(input, deps)`: after a non-dry import with `created + updated > 0` and no `--no-tag`, calls `runTagging({ scope: { kind: 'changed' }, dryRun: false, log }, { sql })` on the import's script connection. `TaggerUnavailableError` → `WARNING: word tagging skipped — tagger not installed (tools/tagger/setup.ps1). The import is saved; …`; any other error → `WARNING: word tagging failed: <safeMessage>. The import is saved; …`. Never throws, never touches the exit code. `runTagging` injectable for tests. `scripts/lib/import-tagging.test.ts` (new): tagger present / missing / other error (DB URL masked) / `--no-tag` / dry run and nothing written. |
| CLI | `scripts/import.ts` calls `tagAfterImport` after `runImport` (exit code set first). `src/lib/import/args.ts`: `--no-tag` → `ImportArgs.noTag`, in `USAGE`; `args.test.ts` +1 test, existing expectations gain `noTag: false`. |
| Website edits | No code (plan §2.7): staleness = `text_hash` ≠ SHA-256 of the current text; no extra write on create/edit; deletes cascade. Documented in README and CLAUDE.md. |
| verify:cleanup | `scripts/verify-cleanup.ts`: counts the `entity_text_tags` rows of the entities it deletes (same predicates, before deleting; they go by cascade), prints them, and after removing any entity prints `Run "npm run tag" (tags the changed fields) to rebuild the word lexicon.` Never writes the tag tables. Snapshot/compare unchanged. |
| Docs | `README.md`: scripts table (`tag`, `linking:eval`), new "Passing flags (Windows PowerShell)", import step 3/4 (`--no-tag`, tagging step and warnings), Search wording, new "Word links" section (rules, install with `setup.ps1`, footprint, usage, after website edits, fallback, retuning, removal SQL). `CLAUDE.md`: app tables + tag-table write rule + `--dry-run` rule, PowerShell `--` rule, `src/lib/linking/`, `word-links.ts`, `scripts/lib/tagger/`, `import-tagging.ts`, `tools/tagger/`, new "Word linking" section (`TOKENIZER_VERSION` bump rule). |

### Deviations

1. **New file outside the ownership list**: `scripts/lib/import-tagging.ts` (+ test). `scripts/import.ts` runs
   `runScript(main)` on import, so the hook could not be unit-tested inside it.
2. **`npm run tag` instead of `npm run tag -- --changed`** in every printed hint (import warnings, verify:cleanup).
   Measured on this PC (Windows PowerShell 5.1.26100, `npm` = `npm.ps1`): a bare `--` is removed before npm sees
   it and npm swallows the following flags. `npm run import -- --help` printed npm's own help; a probe script
   showed `npm run x -- file.txt --dry-run` → argv `["file.txt"]` (the `--dry-run` is lost, i.e. a REAL import),
   `npm run x -- --all --dry-run` → `[]`. `npm.cmd run x -- …` and `npm run x '--' …` pass the flags. Since
   `--changed` is the default scope of `npm run tag` (plan §2.5), the flag-free form is correct in every shell.
   The README documents `npx tsx scripts/<name>.ts --flag` / `npm.cmd` / quoted `'--'` for PowerShell, and
   warns about the existing `npm run import -- … --dry-run` examples.

### Acceptance checks (actual results)

| Check | Result |
|---|---|
| `node --import tsx --test src/lib/import/args.test.ts scripts/lib/import-tagging.test.ts` | 10 pass, 0 fail |
| `npm run import -- --help` (Git Bash) | shows `--no-tag` in both usage lines and the option list |
| `npm run typecheck` | exit 0 |
| `npm run lint` | exit 0 (whole tree at the time of the run) |

No import, tagger or cleanup was run; no database access.

## Step 2 — B. Rendering (2026-11-30)

### Files

| Area | Files |
|---|---|
| Linker (replaces the stubs) | `src/lib/linking/link.ts` (`linkText`, plus `explainText` = per-word decision + rule, `EntryLinks`, `plainSegments`, `isNameDerivedAdjective`), `name-index.ts` (`buildNameIndex(input, options?)`, `classifyForm`, `tokenLang`, `tokenStems`, `defaultOrdinaryMethod`) |
| New pure modules | `src/lib/linking/stem.ts` (Lucene BulgarianStemmer port, English light stemmer, `stemKey`), `rules.ts` (`PRONOUNS`, `TIME_UNITS`, `UNIT_SURFACES`, `UNITS_AFTER_NUMBER`, `NUMBER_WORDS`, `FUNCTION_WORDS`, `isUnitOrNumberWord`, `nameAdjectiveBase`) |
| Server cache | `src/lib/linking/context.ts` (`createLinkingCache(loaders)`; default instance exports `loadLinkingContext`, `getEntryLinks`), `src/lib/data/word-links.ts` (`getLinkingFingerprint`, `listNameSources`, `loadLexicon`, `getEntryTags` + exported query builders) |
| Components | `InteractiveText.tsx` (segments → plain / `.entryLink` / `.searchLink`), `EntryView.tsx` (`links` prop, logged-in fallback note), `AttributeTable.tsx` (`links` prop), `EntryView.module.scss` (`.word` → `.entryLink`, `.searchLink`, `.linkNote`), `interactive-text.ts` (only `humanizeKey` left; no other importer existed), `src/app/entry/[slug]/page.tsx` |
| Eval | `scripts/linking-eval.ts` (`--mode stored|fallback|predicted`, `--all`; READ ONLY transaction) |
| Tests / fixtures | `link.test.ts`, `name-index.test.ts`, `stem.test.ts`, `rules.test.ts`, `context.test.ts`, `src/lib/data/word-links.test.ts` (drizzle.mock SQL shape), `src/components/entry/EntryView.test.tsx`, `interactive-text.test.ts` (rewritten); new fixtures `fixtures/predicted.ts` (owner-example predicted tags + DF lexicon, sanity lists, predicted name tags) and `fixtures/test-entities.ts` |

### Interpretations / deviations

1. **Candidate set at one position:** longest match, then all-exact beats key matches; every entity left at that level
   is a candidate. "Names beat aliases" is not used across entities — it would turn `Ereshkigal` (name of one entry,
   alias of another) into an entry link, against decision 4.
2. **Ordinary-word method:** `buildNameIndex` takes optional `{ method, rankLimit }`; default per language is
   `rank` when `ORDINARY_VOCAB_RANK[lang] > 0`, else `membership` (plan §3.3 fallback). So the placeholders `{0,0}`
   mean membership until Step 3 sets the constants. Membership's lemma branch uses `N + 1` of the form's language.
3. **Classification details:** "letters" for the dropped / two-letter / short classes count letters and digits
   (`гин-21-42` is not dropped, `3-те` is); 1-character single forms are dropped; number forms with < 3 digits are
   dropped (never matched); untagged lower-case single words → ordinary-lower, untagged capitalised → short/distinctive.
4. **Rule 7 extension (fallback, unknown word):** a Cyrillic word with the name-adjective shape whose base matches a
   name is a search link (decision 7), besides capitalised-mid-sentence and hybrids.
5. **Lexicon lookups follow stream A's `lexicon.ts`:** form term = `normalizeKey(surface)` (hybrids too), lang by
   script (mixed by majority); for Latin/hybrid X/SYM the DF lemma is `normalizeKey(hybridBase ?? surface)`.
6. **Closed lists** include inflected forms of the time/unit words (closed class, so the fallback works without a
   lemma); `тона`/`тон`/`т` only after a number.
7. **`usedFallback`** is true only for fields that have word tokens and no usable tags (an all-punctuation field
   never shows the note). Fallback note text says `npm run tag` (orchestrator request from stream C).
8. The repo guard (no `'use client'` file imports `linking/context` or `data/word-links`) already existed from Step 1;
   unchanged and green.

### Acceptance checks (actual results)

| Check | Result |
|---|---|
| `node --import tsx --test "src/lib/linking/*.test.ts" src/components/entry/interactive-text.test.ts src/components/entry/EntryView.test.tsx` (+ `src/lib/data/word-links.test.ts`, `tests/repo-guards.test.ts`) | all pass (98 at the time of the run; link tests later 28/28) |
| `npm run typecheck` / `npm run lint` | exit 0 / exit 0 (whole tree, with streams A and C in progress) |
| `npm test` | 384 pass, 0 fail |
| Owner example, predicted tags (unit test and `--mode predicted`) | **24/24**; links: Съобщението, Сигналът, пробуждане, детето, Утробата, Бездната, погледа (all search); `крила` plain by the verb look-alike rule |

### `npm run linking:eval` (production read-only: 448 entities, 0 tag rows, 0 lexicon rows)

| Mode | bg entry | bg search | bg plain | en entry | en search | en plain | owner example |
|---|---|---|---|---|---|---|---|
| stored (= fallback, nothing tagged yet) | 14/16 | 2/35 | 37/38 | 2/2 | 0/13 | 36/37 | 16/24 |
| fallback | 14/16 | 2/35 | 37/38 | 2/2 | 0/13 | 36/37 | 16/24 |
| predicted (predicted name ranks; eval set still untagged) | 15/16 | 2/35 | 37/38 | 2/2 | 0/13 | 36/37 | 24/24 |

Search recall is ~0 without a lexicon by design (§3.6: empty lexicon → only entity matches and capitalised
mid-sentence unknown words). Real scores need Step 3's tagging. In fallback, the owner example shows `гласи` →
К‘саро (stem `глас` = `Гласът`, no POS gate without a lexicon) and `Бездната` → club (untagged name = distinctive);
both are resolved by tags/lexicon.

**Label conflict (for the owner):** `creature-5` „…около 1-ва ЛЕЦ…“: entity `1` is named `1-ва ЛЕЦ`, so the
longest-match rule links `1-ва ЛЕЦ` as one span to that entry; the labels expect `1-ва` plain and `ЛЕЦ` → location-7.

## Step 2 — A. Tagger (2026-11-30)

### Files

`tools/tagger/{setup.ps1, worker.py, requirements.txt, requirements.lock.txt}` (`.venv/`, `models/` git-ignored,
`git check-ignore` confirms), `scripts/tag.ts`, `scripts/lib/tagger/{args, worker-client, select, run-tagging, write,
report}.ts` + tests `{args, worker-client, select, run-tagging}.test.ts`, `src/lib/linking/lexicon.ts` +
`lexicon.test.ts`.

### Install (owner decision 19)

- venv on `C:\Python313` (3.13.2) via `py -3.13`; `torch==2.15.0+cpu` from the PyTorch CPU index, `stanza==1.15.1`
  (+ deps); lock written by setup (37 lines, UTF-8 without BOM, contains `torch==2.15.0+cpu`). CPU check passes
  (`2.15.0+cpu`, `cuda.is_available() == False`, 16 torch threads by default).
- Download: pip ≈160 MB (torch wheel 126.6 MB); models 369 MiB (bg: pretrain 108.5 MB, pos 35.6, charlm 2×20.2,
  lemma 2.4, tokenize 0.6; en: pretrain 106.7, pos 38.8, charlm 2×22.7, lemma 6.4, mwt 0.5, tokenize 0.7;
  `resources.json` 0.5). On disk: venv 739 MiB, models 369 MiB → **≈1.1 GB**.
- `setup.ps1` second run (lock path) is idempotent, exit 0.

### Deviations / interpretations

1. **TLS:** `stanza.download` failed with `CERTIFICATE_VERIFY_FAILED` (this PC's HTTPS is re-signed; pip works
   because it uses the OS store). `worker.py --download` now calls `truststore.inject_into_ssl()` (truststore is
   already a pip/Stanza dependency): verification against the Windows certificate store, not disabled.
2. **English MWT with pretokenized input does not expand** (`don't` → one word, ADV, lemma `don't`; `ship's` → NOUN
   `ship`). One result per token holds either way; the worker still picks the first non-PART/AUX/PRON/ADP/DET word
   if a token is ever expanded.
3. **`r` (vocabulary rank) = rank of the normalised form, or of its tagged lemma when the form is absent** (needed for
   `Андроидът`: form absent, lemma `андроид` rank 24,744). Hybrids use their Latin base. Vocabulary language by
   token script (Cyrillic → bg, Latin/hybrid → en). `types.ts` doc of `r` should say so (orchestrator).
4. Lexicon lemma rows for Latin/hybrid `X`/`SYM` tokens use `normalizeKey(hybridBase ?? surface)`. Token language
   for the lexicon = script (mixed non-hybrid tokens by majority); number-only tokens make no rows (they count in
   `meta.n_tokens`). Majority ties: UPOS by UD order, lemma alphabetically. `participle` = more than half the
   occurrences.
5. `--entry` slug check is "no whitespace", unknown slugs abort before the worker starts. Orphans are deleted in every
   scope. `--status` rejects other flags. The `--sample` report renders through the real `buildNameIndex`/`linkText`
   and prints per word: UPOS, lemma, decision, and facts (DF, `verb_seen`, `VerbForm=Part`), not a rule name
   (`linkText` returns no rule).
6. Write SQL uses `jsonb_to_recordset` batches (200 tag rows / 1,000 lexicon rows); `RETURNING (xmax = 0)` counts
   inserts vs updates. It was validated with `EXPLAIN` (no ANALYZE) inside a READ ONLY transaction — it has **never
   executed** (no non-dry run in Step 2).
7. **PowerShell drops `--`** in `npm run tag -- --dry-run` (npm swallows the flags → a real run). Every run here used
   `npx tsx scripts/tag.ts …`; the usage text says so.

### Ordinary-word test (plan §3.3, sanity lists) — `worker.py --selftest`

Vocabulary size 249,995 (bg and en). Ranks (form / lemma):
- bg ordinary: Бездната 47,804 · Гласът 8,788 · Света 237 · Планетата 4,176 · **Андроидът 0 / андроид 24,744** ·
  детето 836 · сърцето 975 · селището 4,799 · сградата 1,571 · кубът 122,968. bg distinctive (16): all **0**, lemmas 0.
- en ordinary: Thrusters 58,953 · Propulsion 12,601 · Weapons 2,871 · Core 1,618 · Warp 17,070. en distinctive (5):
  all 0.
- Primary (rank of the form only): **fails bg** (Андроидът = 0 like the distinctive names). With `r` as in
  deviation 3 any cut ≥ 122,968 (bg) / ≥ 58,953 (en) separates; the largest separating cut is the whole vocabulary,
  i.e. membership. Fallback (membership, `r > 0`): **separates both lists**.
- **Chosen: membership** (= `ORDINARY_VOCAB_RANK = { bg: 0, en: 0 }` with stream B's `defaultOrdinaryMethod`, or
  equivalently `{ bg: 249995, en: 249995 }` with the rank method).

### Measurements (production, dry runs only)

| Run | Result |
|---|---|
| `--status` before | 2,711 fields, all missing; `entity_text_tags` 0 rows md5 `d41d8cd9…`, `tag_lexicon` 0 rows md5 `d41d8cd9…`, built_at never |
| `--entry record-19 --dry-run --sample 1` | 3 fields, 36 word tokens, 10.5 s wall (worker start 6.2 s) |
| `--all --dry-run --sample 20` | 2,711 fields of 448 entries, 65,674 word tokens; bg 74,861 tagger tokens in 199.7 s (375 tok/s), en 1,463 in 10.0 s; would insert 2,711; lexicon 11,364 rows, 0 terms skipped; **wall 3 min 42 s** (tagging 211 s, lexicon 0.3 s) |
| `--status` after each dry run | identical (0 / 0 rows, same md5, built_at never) |

Full real run estimate: ≈3.7 min + write (14 upsert + 12 lexicon batches, est. 10–30 s) → **≈4–4.5 min**.
Throughput is per-field-request bound (2,711 requests ≈ 78 ms each; the self-test batch does 1,400–1,750 tok/s).

### Owner example (record-19 body, real tags, full-corpus lexicon of the dry run)

UPOS equal to `OWNER_EXAMPLE_WORDS.predicted` for 23/24 (`когато` ADV, predicted SCONJ). Lemmas differ for
`Започва` (`започвам-(се)`), `срещне` (`срещна-(се)`), `ще` ×2 (`ще`, predicted `ща`), `му` (`мой`, predicted `той`).
`крила` → NOUN `крило` in context (VERB when the whole example is one sentence in the self-test); form `verb_seen`,
lemma DF 5 → plain. Lemma DF: съобщение 19, сигнал 24, процедура 2, пробуждане 3, дете 15, **утроба 2** (predicted 3),
люлка 2, бездна 10, поглед 5. Rendering with stream B's linker at the time: 23/24 labels; **`Утробата` plain (DF 2)**
instead of search — for the orchestrator (label/threshold, or a tagging difference in one entry).

### Tests

`node --import tsx --test "scripts/lib/tagger/*.test.ts" src/lib/linking/lexicon.test.ts` → 32 pass, 0 fail;
`tests/repo-guards.test.ts` 14 pass (tools/tagger walk finds exactly the four tracked files). `tsc` and `eslint` clean
on stream-A files.

## Step 3 — integration and sample (2026-11-30)

### Integration (commit `4dc10a3`)

- `config.ts`: new `ORDINARY_WORD_METHOD = { bg: 'membership', en: 'membership' }` (stream A's sanity-list
  result); `ORDINARY_VOCAB_RANK` stays `{ 0, 0 }` (only used by the rank method). `buildNameIndex` defaults to
  `ORDINARY_WORD_METHOD`; `defaultOrdinaryMethod(rankLimit)` is used only when a caller passes `rankLimit`.
- `types.ts`: `StoredTokensV1.r` documented as form rank, else lemma rank (vocabulary language by script).
- `report.ts` (`--sample`): prints the deciding rule from `explainText` next to each decision (`… search [noun-df]`).
- README: install footprint as measured (≈530 MB download, ≈1.1 GB on disk), full tag ≈4–5 min, PowerShell note
  recommends `npx tsx scripts/<name>.ts --flags` first. CLAUDE.md already matched.

### Fixes found by the dry run (commit `37f9e9a`)

1. **`Ог` dropped:** the name alone is tagged `PRON` (rank 47,054), so the single-word `PRON/DET` drop of
   §3.3 class 1 removed it before the two-letter class 3. A capitalised two-letter name is now never dropped for
   its UPOS (`PRONOUNS` still drops `тя`/`нея`). Test added.
2. **Membership = stored rank > 0 only.** The plan's extra branch "NOUN, lemma ≠ surface, lemma DF ≥ N + 1 →
   ordinary" (stream B deviation 2) classified invented names used in many entries as ordinary words: `Даморти`
   (lemma даморт, DF 52), `Дисеанците` (DF 4), `тръстери`; so `дамортите`, `дисеанците` lost their entry links
   (17②) and `Тръстерите` on its own page became a search link (17⑦). Stream A's `r` already falls back to the
   lemma rank (`Андроидът` → 24,744), which the branch was meant to cover. The membership test was rewritten.
   Effect on the eval set: bg entry 12/16 → 15/16, bg plain 36/38 → 37/38.

### Gate (after both commits)

`npm run typecheck` exit 0 · `npm run lint` exit 0 · `npm test` 394 pass, 0 fail · `npm run build` exit 0 (no
dev server running).

### Checkpoint 3 dry run (no writes)

- `npx tsx scripts/tag.ts --status` before = after the official dry run = after the analysis dry run (byte-identical):
  `entity_text_tags` 0 rows md5 `d41d8cd98f00b204e9800998ecf8427e`, `tag_lexicon` 0 rows, same md5, built_at never.
- `npx tsx scripts/tag.ts --all --dry-run --sample 20` (exit 0): 2,711 fields / 448 entries / 65,674 word tokens;
  bg 74,861 tagger tokens in 171.7 s (436 tok/s), en 1,463 in 9.5 s; would insert 2,711; lexicon 11,364 rows;
  **total 190.2 s** (worker 6.2 s, tagging 182.3 s, lexicon 0.3 s). Sample: the 20 entries of `chooseSample`
  (incl. `record-19`, `character-36`).
- Analysis: a scratch script (deleted; `.tmp-step3/`) repeated the dry run with the exported pieces
  (`readSnapshot(true)` in a READ ONLY transaction, `startWorker`, `selectFields`, `tagField`, `simulateWrite`;
  `writeRun` never called) and dumped rows + lexicon to the session scratchpad; a second scratch script rendered the
  sample and ran the eval set with `linking-eval.ts`'s logic against these in-memory tags (the real
  `linking:eval` reads only stored tags, still empty).
- Output for the owner: `docs/word-linking/05-sample-20.md` (**not committed** — plan §6 Step 3.3: it quotes entry
  text; the owner decides).

### Results (in-memory tags, code at `37f9e9a`)

| | bg entry | bg search | bg plain | en entry | en search | en plain | owner example |
|---|---|---|---|---|---|---|---|
| correct / total | 15/16 | 34/35 | 37/38 | 2/2 | 12/13 | 35/37 | 23/24 |
| accuracy | 93.8 % | 97.1 % | 97.4 % | 100 % | 92.3 % | 94.6 % | |

Linked precision / recall: bg 98.0 % / 98.0 %, en 87.5 % / 93.3 %. Every class meets the ≥ 90 % target. Wrong:
`1-ва ЛЕЦ` (one span → entity `1`; labels: `1-ва` plain, `ЛЕЦ` → location-7), `студа` (plain: verb look-alike from
„…а Калдър студа.“ in character-26), `Effect` (en DF 1), `Offline` (en NOUN DF 7), `dial` (PROPN). Owner example:
`Утробата` plain (lemma DF 2: „утроби“ in faction-17 is lemmatised *утроб*). `маглев` (not scored): search.

All entries: 2,834 entry links + 11,835 search links of 63,999 words (≈23 %), old rule 39,007 links.

### Owner decisions needed (detail and numbers in 05-sample-20.md)

A. `Утробата`: keep N = 3 (plain) · N = 2 for bg (+1,020 search links in 303 entries, but `процедурата`,
`люлка`, `люлката` become links, owner example 21/24) · DF counted per stem of the lemma, N = 3 (+166 search
links, `Утробата` linked, `процедурата`/`люлка` plain; lexicon-build change, no migration).
B. `1-ва ЛЕЦ` → entry `1` (exact name) or `1-ва` plain + `ЛЕЦ` → location-7.
C. `студа` plain by one tagger verb reading — accept, or require the verb use in ≥ 2 entries (rule keeps 79 noun
occurrences plain today).
D. `даморт` (singular, 18×) → search (matches Даморти and Дамортия by stem) — accept or link to faction-10.

Known defect for Phase 5: `las-32-croc` — own name `LAS-32 ‘croc’` not matched (the `‘` between the tokens fails
the spaces-only join), so `LAS-32` is a search link on its own page.

No non-dry tag was run; nothing was pushed.

## Step 3b — round 4 decisions (2026-11-30)

Owner decisions 20–24 (`00-owner-decisions.md`, round 4).

### Code

- **Decision 23 (`даморт` → faction-10), general rule** (`link.ts` `matchAt`/`keyMatch`, `name-index.ts`,
  `types.ts`): name tokens now keep their tagged lemma (`NameFormToken.lemma`, null when the name has no fresh
  tags). Token acceptance has three levels: `exact` (same normalised surface) > `lemma` (same tagged lemma as the
  name token) > `key` (shared light stem only). Among the longest matches only those at the best level stay
  candidates (was: exact vs key). `даморт`/`Даморти`/`дамортите` all have lemma *даморт*; `Дамортия` has lemma
  *дамортия* and shares only the stem, so `даморт` → Даморти alone. A tie at the best level still goes to search
  (decision 4). The rule only narrows a candidate set, so it can turn a search (shared) or self-plain span into an
  entry link, never move a link to a different entry or turn an entry link into search.
- **Decision 24 (own names across quotes)**: `NameFormToken.sep` keeps the name's own text between two tokens.
  Two text tokens may join when separated by spaces/tabs (as before), or by the name's own separator (whitespace
  removed, apostrophe and double-quote variants folded), or — only for the viewed entity's own forms — by any run
  of spaces and punctuation without a line break (own names render plain, so this cannot over-link).
- **Decisions 20, 21, 22 — labels only**: eval set `1-ва ЛЕЦ` is one item → `entry:1` (was `1-ва` plain + `ЛЕЦ`
  → location-7; Bulgarian items 89 → 88), `студа` → plain; owner example `Утробата` → plain (predicted fixture
  DF 2 as measured); `context.test.ts` checks `Сигналът` search and `Утробата` plain. Plan §7 tables and §3.4
  step 2 annotated accordingly. No change to counting (20) or to the verb look-alike rule (22).
- Tests: `link.test.ts` — lemma tie-break (real-tag name rows: Даморти lemma даморт → entry; without a shared
  lemma → search; lemma tie between two entities → search; exact surface still wins), own name across ‘ ’ / ' /
  „ “ plain on `las-32-croc`, linked elsewhere with the name's separator, comma/newline still split; fixture
  entities `las-32-croc` and `1` added; `1-ва ЛЕЦ` → entry:1.

### Measurement (all 448 entries, in-memory dry-run tags; old = linker at `89a8580`, new = this commit)

Scratch scripts (`.tmp-step3b/`, deleted) used the Step 3 dump of the dry-run tags and lexicon (scratchpad; the
live entities were verified identical to the dump, read-only) and rendered summary, body and attributes of every
entry with both linkers. Word-level changes: **18 search → entry** (all `даморт` 17× and `Даморт` 1×, →
faction-10; e.g. napones „Жив даморт, открит в криосън…“, character-18 „Даморт, който се явява като
холограм…“), **6 search → plain** (own names: `LAS-32` on las-32-croc, `LAP-4` on lap-4-viper, `LAR-12` on
lar-12-cheetah, `автоматизиран` on item-28 „автоматизиран транспортен кораб „Аклис““, `стая` 2× on location-54
„стая за „снимки““), 7 words plain → plain inside those newly recognised own-name spans. Nothing else changed.
Totals: entry links 2,834 → 2,852, search links 11,835 → 11,811, plain words 48,397 → 48,403 (63,999 words).

### Dry run and eval

- `npx tsx scripts/tag.ts --status` before = after (byte-identical): `entity_text_tags` 0 rows, `tag_lexicon`
  0 rows, md5 `d41d8cd98f00b204e9800998ecf8427e`, built_at never. No non-dry tag was run.
- `npx tsx scripts/tag.ts --all --dry-run --sample 20` exit 0: 2,711 fields / 448 entries / 65,674 words; bg
  74,861 tokens in 172.6 s, en 1,463 in 10.0 s; would insert 2,711, lexicon 11,364 rows; total 193.1 s. Sample:
  `даморт` → entry:faction-10 [entity]; `LAS-32`, `croc` on las-32-croc plain [self]; `Утробата` plain (DF 2).
- In-memory eval (Step 3 method, `linking-eval.ts` logic on the dry-run tags): owner example **24/24**.

| | bg entry | bg search | bg plain | en entry | en search | en plain |
|---|---|---|---|---|---|---|
| correct / total | 16/16 | 34/34 | 38/38 | 2/2 | 12/13 | 35/37 |

Linked precision / recall: bg 100 % / 100 %, en 87.5 % / 93.3 %. Wrong: `Effect`, `Offline`, `dial` (English, as
in Step 3). `docs/word-linking/05-sample-20.md` updated (still not committed).

## Fix round 1 — B (UI underline, docs, ignore rules)

- **V4 U6 / M1 (search-link underline too faint):** `.searchLink` in `src/components/entry/EntryView.module.scss`
  now uses `underline dotted var(--c-line-strong)` (1px, offset 0.25em) instead of `--c-line`. Existing token, no
  new token. Measured from computed styles: rgb(98,128,114) = **4.67:1** on `--c-void` (was 1.64:1); 4.46:1 on
  `--c-hull` (calculated). Entry links unchanged (solid `--c-phosphor-dim`, 6.39:1), so the kinds still differ by
  line style (dotted vs solid) and by hue/brightness, not by colour alone. The verifier's 60 % mix (≈3.1:1) was
  rejected: it drops to 2.97:1 on `--c-hull`. Calmness now comes from the far lower link count, not a fainter line.
  Hover/focus unchanged (hover checked: `Съобщението` → accent text, solid accent underline).
- Browser (own tab): `record-19` and `other` at 1440×900 and 390×844 — every `.searchLink` (8 on record-19,
  527 on other) computes `dotted rgb(98,128,114)`, every `.entryLink` `solid rgb(111,158,63)`; no horizontal
  scroll. At 390×844 (DPR 2) the dotted line is clearly visible at rest next to the solid green entry underline.
  The 1440×900 pane screenshot is downscaled, so the 1× judgement rests on the measured 4.67:1 (≥ 3:1, WCAG 1.4.11).
- **CLAUDE.md:** `npm run tag -- --status` → `npx tsx scripts/tag.ts --status` (PowerShell `--` pitfall, V1 notes).
- **.gitignore:** added the campaign log's file name (unknown here) and `/.tmp-*/` (V1 check 7). The campaign log no longer
  shows as `??`. `docs/word-linking/05-sample-20.md` left as is (not in scope).
- **tools/tagger/worker.py:270:** `# noqa: BLE001 - a failing case is reported and counted, the self-test continues`
  (comment only).
- Checks: `node --import tsx --test tests/repo-guards.test.ts` 14/14 pass. `npm run lint` reports 10 errors / 2
  warnings, all in agent A's untracked scratch `.tmp-a/{diff,dump}.ts` (not in this change; `.tmp-*` is now
  git-ignored but ESLint still scans it — remove the folder or add `.tmp-*/**` to ESLint `globalIgnores`). No lint
  issue in the changed files. Not committed.

## Fix round 1 — A (tagger routing, linker rules, owner decisions 25–30)

Not committed. Production writes: only `entity_text_tags` / `tag_lexicon` (one `npx tsx scripts/tag.ts --all`).

- **`--status` crash (V1 14, V2 1b, V3 5):** `scripts/lib/tagger/write.ts` gains `toDate()`; `readStatus` (`built_at`)
  and `readRows` (`tagged_at`, the only other raw-SQL timestamp in the tagger scripts) normalise the strings that
  drizzle's postgres-js driver leaves in raw queries. New `scripts/lib/tagger/status.test.ts` (string timestamps →
  `readStatus` → `printStatus`). Live: `--status` exit 0, prints the build time and both checksums.
- **Decision 25 / V2 F1 (routing):** `run-tagging.ts` `foreignRuns()` — after the paragraph-language pass, every
  run of Latin-script words inside a Bulgarian sentence (and Cyrillic words inside an English one) is re-tagged as
  its own sentence with its own language's model (punctuation inside a run is sent; numbers, hybrids `warp-а` and
  mixed tokens end a run). No `worker.py` change. `TAGGER_ROUTING_VERSION = 2` (config.ts) is appended to the stored
  tagger id (`…/tok-1/route-2`), so `--changed` re-tags old rows and the lexicon counts only new ones;
  `TOKENIZER_VERSION` unchanged (tokenisation did not change). Linker guard: a **lower-case PROPN** is not a name —
  decided by its lexicon form's usual UPOS (има VERB, както ADV, модифициран participle), else as a NOUN under the
  DF rule. Re-tag changed 469 word tags (449 Latin, 20 Cyrillic; PROPN→NOUN 266, PROPN→ADJ 30, PROPN→VERB 23, …).
  Lower-case PROPN search links 227 → 0; lower-case Latin search words now come only from noun-df 311 / noun-oov 12.
- **Decision 26 / V2 F3:** `NameForm.ordinaryPhrase` (every content word of a multi-word name has vocabulary rank
  > 0): another entry's such phrase matches exact spelling only; on its own page inflected matching stays (plain).
  **Loss is larger than the owner example suggested — 33 distinct spans (≈ 180 words leave entry spans), e.g.**
  „търговския съюз“ (Търговският съюз ×10), „разрушения ускорител“ (×19), „транспортната зала“ (Транспортна зала),
  „Бинарна система“ (Бинарната система ×9), „справедливия разцвет“, „дара на знанието/звездите“, „поздрава към
  Пазителя“, „склада на наемниците“, „черен кон“, „ледена буря“, „три пътя“, „бели сърца“. 27 of the 33 differ from
  the name only by the definite article (`-ът/-а/-ия/-та`); only 6 differ in number/word (три пътя, бели сърца,
  ледена буря, тъмните течности, оръжието на наемника, комари с размер на птица). **Question for the owner:**
  allow article-only variants (would keep the 27, still reject all three owner examples)?
- **V2 F2:** `isNameDerivedAdjective` now uses only single-word distinctive names and needs a real derivation: the
  adjective base equals a name stem (`nameAdjectiveStems`: key/lemma minus vowel/article/plural/-ец ending) or
  differs by one letter (≥ 5 letters, `nearlyEqual`, keeps `даморски`). Removed: изследователска ×3,
  изследователски ×2, изследователско, търговски ×2, кралското, химическа, аматьорска (11); all true ones kept.
- **Decision 27:** `сам/сама/само/сами/самия/…` added to PRONOUNS (emphatic pronoun) — 15 words (сам ×13, сами ×2)
  search → plain. `STATUS_WORDS` (online offline standby онлайн офлайн) — 22 words (offline ×10, Offline ×8, Online
  ×4). `GENERIC_NOUNS` (en: effect, thing, way, kind, sort, lot + plurals; like time/light in 17④) — needed because
  after the re-tag `effect` reaches DF 2 („observer effect“ in character-8): effect ×2 → plain, `Effect` stays plain.
  `dial` → plain via the re-tag (English model: VERB). Units: `sv msv` added (`66 Sv`).
- **Decision 28:** an `ordinary`-class name links at a sentence start too when its corpus form is a PROPN never
  written in lower case (`nameOnlyWord`); Бездната/Гласът/Планетата/Warp/FTL (lower-case uses) unchanged. 29 words
  changed to entry: Мал ×10, Моро ×3, Дир ×3, Финки ×3, Ваих ×3, Ягода ×2, Кик, Гра, Селин, Камели.
- **Decision 29:** `noun-oov` — an English (Latin, letters only, ≥ 3) NOUN below N whose stored vocabulary rank is
  0 → search. Text fields with English words now store `r` (ranks). Links: annunaki, Demort, alky, ettin,
  shortsword, cervidae, aboleth ×2, bulette, flashbang, nalfeshnee, cantrip, nailgun (13 words).
- **Eval labels** (`fixtures/eval-set.ts`): Effect → plain; +annunaki search; +сам, Мал (sentence start), три/пътя,
  бели/сърца, частица, Самоубиец, търговски, аматьорска, има, както, модифициран (bg); +of, young, red,
  interdimensional, Online (en). 160 items. Unit tests: 7 new link tests, rules, routing, status.
- **Re-tag:** `npx tsx scripts/tag.ts --all` exit 0: 2,711 fields, 65,674 words; bg 74,886 tagger tokens / 185 s,
  en 2,142 / 16 s; updated 2,711, inserted/deleted 0; lexicon 11,394 rows; 213.7 s. `--status`: fresh 2,711,
  tagger `stanza-1.15.1/bg-1.15.0/en-1.15.0/tok-1/route-2`, tags md5 d0aa5e61… → 7799e54e…, lexicon md5
  13f77b0a… → 0332174a…, built 2026-11-30T15:31:24Z.
- **Eval (stored tags):** owner example 24/24; bg 101/101, en 58/58 (precision/recall 100 % both); 0 fallback.
- **Rendered (dev server, all 448 pages, 200, no error markup, 0 self links):** entry links 2,852 → **2,803**,
  search links 11,811 → **11,740**. Word level: entry words 3,785 → 3,630, search words 11,811 → 11,740.
- **Safety:** entities 448, max(updated_at) 2026-11-25 02:47:21.683733+00, full-row md5 81f4b1bc… before = after;
  relations/import_sources unchanged; `db-verify-legacy` OK (6/8/35, unchanged).
- **Gate:** typecheck 0, lint 0, `npm test` 408/408. Scratch `.tmp-a/` deleted.

## Fix round 1b — decision 31 (article-only variants of ordinary-word phrases)

Linker only; no re-tag, no production writes (one read-only snapshot transaction for the measurement).

- **Rule:** in another entry's `ordinaryPhrase` (decision 26) a content word now matches when it equals the name
  word or differs from it **only by the Bulgarian definite article** (`rules.ts` `sameUpToBgArticle`,
  `bgArticleForms`): both keys Cyrillic, ≥ 3 letters, and some indefinite base B has both words in
  {B} ∪ articled(B). Articled forms: noun after a consonant `-ът -а -ят -я -та` (съюзът, съюза, денят, нощта), after
  `-й` `-я -ят` (героя); `-а/-я` + `-та`; `-о/-у/-ю` + `-то`; `-е` + `-то/-те`; `-и` + `-те` (бурите, станциите),
  noun `-и` + `-то`; adjective/participle after a consonant `-ия -ият`, with the fleeting `е/ъ` dropped (черен →
  черния, малък → малкия, двустранен → двустранния), adjective `-и` + `-я -ят` (търговския). The word class
  (`NameFormToken.articleKind`) comes from the name's tag: ADJ/participle → adjective forms only, NOUN/PROPN → noun
  forms only, else both. Text words must pass the usual POS gate (no verbs/function words). Acceptance level
  `lemma` (between exact and stem). Function words and numbers still match exactly; own names unchanged.
- **Still plain (tests):** три пътя / Три пъти, чисто бели сърца / Бялото сърце, ледена буря / Ледените бури, and
  the other three number/word changes (тъмните течности, оръжието на наемника, комари с размер на птица).
- **Measured (stored tags, all 448 entries, `explainText` as the pages use it, plus every page from the dev
  server):** all **27** article-only phrases of the 33 came back (търговския съюз ×17 words, разрушения ускорител
  ×20, разрушения свят ×22, бинарна система ×18, транспортната зала ×12, справедливия разцвет ×8, атентата срещу
  съвета на търговския съюз, дара на звездите/знанието, двойно затъмнение, двустранния мост, експеримента със
  сферите, кръга на науката, народа на Ог, астероида към Ог, неизвестен софтуер от сателита, планета с руини,
  поздрав/поздрава към Пазителя, пулса от третата планета, пътя на осемте ангела, склада на наемниците, станции
  около 4-тата планета, третичното задвижване, цивилизация с два пола, черен кон, and „Амат“ → Амат корпорацията
  ×2, which comes back because „склада на наемниците“ again takes the words before „на Амат“). The 6 others stay
  unlinked. **One new link** not in the 33: „малък warp drive“ → Малкият warp drive (×2, character-8,
  character-25; малък/малкият is article-only). No other decision changed.
- **Totals:** word level entry 3,630 → **3,803**, search 11,740 → **11,655**, fallback fields 0. Rendered (448
  pages, 200, no error markup, 0 self links): entry links 2,803 → **2,876**, search links 11,740 → **11,655**.
- **Eval:** +2 items (faction-13 „търговския съюз“ → faction-20, item-12 „разрушения ускорител“ → technology-4);
  три пътя / бели сърца items unchanged (plain/search). Owner example 24/24; bg 103/103, en 58/58 (162 items,
  precision/recall 100 %), 0 fallback.
- **Tests:** rules (34 article pairs both ways, 18 negatives), link (decision 31 phrase test; decision 26 test now
  expects „Дара на знанието“ → item-11). **Gate:** typecheck 0, lint 0, `npm test` 410/410. Scratch `.tmp-1b/`
  deleted.

## Fix round 2 — verification round 2 (owner decisions 32–41)

Reports: `05-verification-2-r2q.md` (F1–F5, questions 1–7), `05-verification-2-r2b.md` (warm TTFB +48–54 %). Production
writes: one `npx tsx scripts/tag.ts --all` (lexicon rebuild needed for decisions 33 and 39; tag rows unchanged).

### Rules (general, no one-word exceptions where a rule exists)

- **41 performance:** `getEntryTagsBySlug(slug)` (`word-links.ts`, `entity_text_tags` ⋈ `entities` on slug) is started
  by `/entry/[slug]` in the first `Promise.all` with the entity, session and fingerprint queries
  (`loadEntryTags`, never rejects); `getEntryLinks(entity, context, tagRows)` uses those rows (rows of another entity
  are ignored; an error → plain text, logged, as before). Without rows it still reads them by id, now in parallel
  with the context. Also a bounded cache (200 entries) of rendered links keyed by fingerprint + entity id + sha256 of
  the entity's texts: every tag run rebuilds the lexicon (fingerprint), every entity change moves count/updated_at,
  and the text hash guards the rest.
- **32:** `NameForm.numericPhrase` — a multi-word name made only of numbers, cardinal words (`CARDINAL_WORDS`),
  NUMBER_WORDS and unit words (or tagged NUM). On another entry's page it matches only exactly and with its first word
  capitalised mid-sentence (like decision 13); otherwise its words fall to the word rules (plain). „Три пъти мигни“
  (has a verb) is not such a name. Own page unchanged (self).
- **33:** lexicon builder — a lower-case token inside an occurrence of a multi-word name/alias of entity E whose key is
  one of E's one-word names/aliases does not set `lower_seen` („храбрия откривател“ → „Храбрия“ stays name-only, so
  decision 28 applies). A common lower-case use elsewhere still counts. `buildLexicon(fields, names)`; the tagger
  passes the entities.
- **34:** `LinkInput.attribute` (set for `attr:*` fields by the page, `linking-eval`, the `--sample` report): when the
  whole value is one name/alias match, its first word is not treated as a sentence start.
- **35:** `COMPOUND_FUNCTION_PHRASES` (bg: благодарение на, вследствие на, в резултат на, в продължение на, по време на,
  по отношение на, в зависимост от, независимо от, с изключение на, в сравнение с, за сметка на, в случай на, по
  повод на, с оглед на, в рамките на, в качеството на, в името на, въпреки че, в случай че; en: because of, instead
  of, in spite of, on behalf of, in front of, in terms of, by means of, in case of, thanks to) → every word plain
  (rule `compound-function-word`), checked after entity matching. „с помощта на“ is deliberately **not** listed:
  the owner example keeps `помощта` a search link (record-19 summary).
- **36:** `nameAdjectiveBase` also strips the possessive suffix `-ов/-ев` (+ -а/-о/-и/-ия/-ият/-ата/-ото/-ите), so
  adjectives from distinctive names (омедов, омедовия) pass the existing name-stem test; готовия/новия/суровия do not.
- **37:** `EN_ATTRIBUTIVE_WORDS` (materials, colours, custom/standard/basic/premium/…) → plain (`adj-attributive`)
  when another word follows on the same line; „made of bronze“ keeps the noun rules.
- **38:** `EN_INFORMAL_WORDS` (alky, druggie, junkie, wino, …; slang nouns outside the English vocabulary) → plain
  before the decision-29 OOV rule. No structural signal separates `alky` from invented kinds such as `aboleth`, so a
  word-class list. shortsword, flashbang, cantrip, nailgun unchanged (search).
- **39:** lexicon form `upos` is now the majority over summary/body tokens when the form occurs there (else over all,
  i.e. attribute-only forms unchanged); counts unchanged. In an attribute value a NOUN/PROPN whose usual class is ADJ
  (or participle) is decided as an adjective. `ly lyr` added to `TIME_UNITS`.
- **40:** a sentence-initial PROPN whose lexicon form is written in lower case elsewhere (`lower_seen`) and has another
  usual class (not PROPN, not X) is decided by that class (mirrors the lower-case PROPN rule). Also: the lower-case
  PROPN rule no longer takes X as a "usual class" (X = no class; keeps `cervidae` → search under decision 29 after
  the 39 majority change).

### Measured (all 448 entries; stored tags; `explainText` exactly as the page calls it; old = `33f04c4` + old lexicon)

The new lexicon was first rebuilt in memory from the stored tags (with the old builder this reproduces every
stored-lexicon decision), then written by the re-tag; the dump from production after the re-tag is identical.

| Decision | Words changed (visible / rule only) | Examples |
|---|---|---|
| 32 | 4 / 0 | character-38 „три пъти по-дълги“, creature-24 „до три пъти скоростта“: entry:triple-blink → plain. faction-21 / character-40 „Три пъти мигни“ unchanged (entry) |
| 33 | 7 / 0 | Храбрия → character-43 at sentence starts: item-16, event-11, event-12, character-45 ×2 (one was plain), character-47, jagoda-migdal |
| 34 | 7 / 0 | attribute values search → entry: Owner/Rider „Конникът“ (item-22, creature-21) → character-63; Affiliation „Бунтовниците“ (character-10, -11) → faction-8; Residence/Location „Полусферата“ (character-73, item-34) → location-62; Origin „Бездната“ (item-31) → location-51 |
| 35 | 64 / 150 | search → plain: време ×37 („по време на“), рамките ×15, благодарение ×6, продължение ×3, сметка ×2, случай ×1; the other 150 words of these phrases were already plain |
| 36 | 3 / 0 | plain → search: омедовия (item-22), омедов (character-63, creature-21) |
| 37 | 4 / 2 | search → plain: custom (character-80, location-52), bronze (event-27, event-28); gold (event-2 ×2, already plain) |
| 38 | 1 / 0 | alky (olkor) search → plain |
| 39 | 11 / 4 | search → plain: Status мъртъв ×7 (character-3, -10, -35, -38, -67, -89, -103), синя ×2 (faction-11 Skin, location-39 Vegetation), ly ×2 (technology-8, 6719); лилав/двойки already plain |
| 40 | 6 / 14 | search → plain: Тернарна (location-46), Бил (character-84), Докинг (item-4), Бос (demon-lord-of-rats), Zero-g (location-29), Мил (character-58: „Мил е с нея“ = "is kind to her", subject dropped). 14 sentence-initial nouns (Коридор, Код, Хакер, Тишина, Мрак, Раса, Енергия, Дрон, Андроид, Дома, Космоса, STR, Aboleth) now decided by the noun rule: all still search |

Nothing else changed (277 changed word rows in total, 107 visible). Body uses of мъртъв tagged NOUN („пада мъртъв“,
character-89; „излиза само мъртъв“, location-33) stay search links: decision 39 covers attribute values only.

- **Totals (word level):** entry 3,803 → **3,813**, search 11,655 → **11,559**, plain 48,541 → 48,627; fallback fields 0.
- **Rendered (dev server, all 448 pages, all 200, no error markup, 0 self links, 0 links to unknown slugs):** entry
  links 2,876 → **2,888**, search links 11,655 → **11,559**.
- **Eval (`npx tsx scripts/linking-eval.ts`, stored):** owner example **24/24**; bg 120/120, en 62/62 (182 items, +20
  for decisions 32–40), precision/recall 100 % both; 0 fallback.
- **Re-tag:** `npx tsx scripts/tag.ts --all` exit 0 — 2,711 fields, 65,674 words; rows inserted 0, updated 0,
  unchanged 2,711, deleted 0; lexicon 11,394 rows, built 2026-11-30T16:21:48Z; 195.9 s. `--status`: fresh 2,711,
  tags md5 7799e54e… (unchanged), lexicon md5 0332174a… → **cff35506…**.
- **Safety:** entities 448, max(updated_at) 2026-11-25 02:47:21.683733+00, full-row md5 55bb1dd8…, relations 526,
  import_sources 1, tag-row md5 e50842d0… — identical before and after; `db-verify-legacy` OK (6/8/35 unchanged).

### Performance (production build, separate clone, `next start -p 3100`, warm median TTFB of 5 after one warm-up, two rounds each)

| Page | `main` b8f3fa1 | branch (this round) | branch, links cache off |
|---|---|---|---|
| /entry/other | 0.184 / 0.175 s | **0.151 / 0.146 s** (−17 %) | 0.182 / 0.180 s (+1 %) |
| /entry/record-19 | 0.129 / 0.127 s | **0.127 / 0.127 s** (−1 %) | 0.127 / 0.128 s (±0 %) |
| /entry/thrusters | 0.129 / 0.128 s | **0.128 / 0.126 s** (−1 %) | 0.128 / 0.128 s (±0 %) |

The parallel tag query alone brings every page back to `main` (r2b: +48–54 %); the links cache makes repeat views of
large entries faster than `main`. Clone, `node_modules`, `.next` and env copies removed; port 3100 free.

- **Tests:** link (7 new: decisions 32, 34–40; the decision-26 test's „Три пъти“ moved mid-sentence), lexicon (33,
  39), context (41: rows by slug, errors, cache), rules. **Gate:** typecheck 0, lint 0, `npm test` 422/422.

## Source name removed (owner request, 2026-11-30)

Owner: do not reveal where records come from (chose "Both": hide it on the page and remove it from the data).

- **Code.** `src/lib/import/source-name.ts`: `HIDDEN_SOURCE_NAME = 'unknown'`, `storedSourceName()` (keeps
  `zz-verify-*` names so `verify:cleanup` still finds test imports). `EntryView` always shows `Source: unknown`.
  `enqueueImportSource` (upload route and `scripts/import.ts`) stores the hidden name; the real path is still used
  to read the local file. `addendumMarker()` writes `[Addendum · unknown]`; because that marker no longer
  identifies a file, an `unknown` addendum is always appended, never replaces an earlier block (identical text is
  still skipped). The linker's marker mask already accepted any name; it now documents `unknown` and a test keeps
  an old-style named marker masked. Tests updated (merge, tokenize, link).
- **Data (one transaction, asserted).** Read-only search over every text/jsonb/array column of `entities`,
  `entity_relations`, `import_sources`, `auth_throttle`, `entity_text_tags`, `tag_lexicon` found the file name only
  in the Addendum marker of 8 bodies (core, k82aca, lena, napones, olkor, thrusters, warp, yaraslav; one marker
  each) and in `import_sources.filename` (#36). Backup: `backups/source-name-20261130T163434Z/`. Marker replaced in
  the 8 bodies (exactly 8 rows; every other column identical; `updated_at` bumped by the trigger, expected);
  `import_sources.filename` → `unknown` (1 row; `content_hash` unchanged, no unique constraint on filename).
  Afterwards 0 occurrences. Legacy tables untouched.
- **Re-tag.** `npx tsx scripts/tag.ts --all`: 2,711 fields, updated 8, unchanged 2,703; `--status` fresh 2,711;
  `linking-eval` target met (100 %, 0 fallback); `db-verify-legacy` OK; entities 448.

## Final fixes (round 8, 2026-12-01)

Owner decisions 42–47 and the round-3 verification findings (r3b M1, M2, I1, I2). Measured over all 448 entries
(63,999 words; stored tags; `explainText` exactly as the page calls it), before = HEAD `1d25e32` with the stored
lexicon, after = the re-built lexicon (the in-memory rebuild and the stored lexicon after the re-tag give identical
decisions). 161 visible changes in total (plus 168 rule-only changes of words that were already plain).

| Decision | How (general rule) | Words changed (visible) | Examples |
|---|---|---|---|
| 42 | `COMPOUND_FUNCTION_PHRASES` (rules.ts) gains „от време на време“, „в близост до“, „в момента“, „в замяна на“, „под формата на“, „в края на“, „на път“, „на име“ and the variants „към момента“, „в замяна“, „във формата на“; the longest phrase at a word wins | 56 search → plain | време ×14 (olkor), момента ×13, близост ×8, формата ×5, замяна ×5, име ×6, края ×3, път ×4 (event-18 „с флагшип на път“, location-40 „на път да“, item-28). Side effect: „потвърждение на име и локация“ (entry `1`) is plain too |
| 43 | lexicon: a lower-case use of an entity's own one-word name/alias **on its own page** does not set `lower_seen` (`LexiconNameSource.id`); the decision-28 name-only test accepts a NOUN form as well as PROPN (the tagger calls „Беднякът“ a noun) | 5 → entry | Беднякът → character-60 at sentence starts (event-18, technology-12, character-43); also Пазителят → creature-3 (event, „Пазителят тръгва към тях“) and Машинките → technology-9 (record-6, „Машинките са неуязвими“), both never written in lower case |
| 44 | `noun-modifier`: a Latin word decided as a noun, directly in front of a common noun (same line, spaces only, not a sentence start) is plain; not for words outside the English vocabulary (rank 0, decision 29: grick). `EN_DAMAGE_TYPES` (bludgeoning piercing slashing necrotic radiant psychic) plain | 88 + 6 search → plain | net ×3, emergency ×2, grade ×2, habitable ×2, piercing ×4, slashing ×2; also life ×13 („life support“), warp ×11 („warp система“, „warp drive“), energy ×6, firmware ×5, root ×5, ML ×4, maintenance ×4, challenger ×3, bonus ×3, dragon ×3, hyperspace ×3, power/security/shadow/flayer/support/travel ×2 |
| 45 | `STATUS_WORDS` gains the dead/alive states (мъртъв мъртва мъртво мъртви жив жива живо живи dead alive deceased); `BG_COLOUR_WORDS`: a colour word is an adjective in an attribute value unless `на` follows („син на Дорсиртис“ = son), and anywhere when coordinated with another colour word | 3 + 2 search → plain | мъртъв (character-60, character-89, location-33); син on location-13 (attribute Corridors and summary „в син (научен) и лилав (културен) коридор“). „син на Ка-Еспи“ etc. stay search |
| 46 | a capitalised sentence-start Cyrillic PROPN directly in front of a lower-case common noun is decided by the noun rule | 1 search → plain | „Лор бележки“ (record-10) |
| 47 | the campaign log's file name replaced by "unknown"/"the campaign log" wording in every tracked doc; `.gitignore` keeps the exact rule | — | a case-insensitive `git grep` for the name finds only `.gitignore:27`. Git history of this unpushed branch is not rewritten: earlier commits still contain the name |

Totals (word level): entry 3,813 → **3,818**, search 11,559 → **11,399**, plain 48,627 → 48,782; fallback fields 0.

- **M1 (cache race):** `getEntryLinks` reads the tag rows before the cache lookup; the key adds the rows'
  `field:textHash:tagger`, and results that used the fallback are never cached. Test in `context.test.ts`.
- **M2:** `src/lib/import/source-name.test.ts`: `storedSourceName` (`a.txt`, paths, `ZZ-VERIFY-…` → `unknown`;
  `zz-verify-a.txt` kept) and `enqueueImportSource` with a fake db capturing the inserted `filename`.
- **I1:** README (Import step 2) and CLAUDE.md say sources are stored and shown as "unknown".
- **I2:** `buildPrompt` sends `storedSourceName(filename)` ("unknown"; zz-verify names kept), never the real name.
- **Tests:** link (round-8 block: 42–46; the decision-39 prose case now uses `болен`), lexicon (43), context (M1),
  prompt (I2), source-name (M2). Eval set +22 items (bg 135, en 69).
- **Re-tag:** lexicon builder changed, so `npx tsx scripts/tag.ts --all --dry-run` first (status identical before and
  after), then `--all`: 2,711 fields, rows inserted/updated/deleted 0, unchanged 2,711; lexicon 11,394 rows, built
  2026-12-01T00:37:57Z. `--status`: fresh 2,711; tags md5 `5142957c…` (unchanged), lexicon md5 `cff35506…` → `383a2ec5…`.
- **Eval:** `npx tsx scripts/linking-eval.ts`: owner example 24/24; bg 135/135, en 69/69, precision/recall 100 %;
  0 fallback.
- **Pages (one dev server, all 448 `/entry/<slug>`):** all 200, no error markup, 0 self links, 0 links to unknown
  slugs, 0 occurrences of the campaign log's file name; entry links 2,888 → **2,893**, search links 11,559 → **11,399**.
  (Port 3000 was briefly taken at start-up, so `next dev` ran on 3001; stopped afterwards.)
- **Safety:** `db-verify-legacy` OK (6/8/35 unchanged); entities 448; tag rows unchanged (md5 `5142957c…`).

### Decision 44a (owner narrowed 44, 2026-12-01)

The general English noun + noun rule is replaced by the word list `EN_MODIFIER_NOUNS` (net emergency military grade
habitable), plain only directly in front of a noun; `EN_DAMAGE_TYPES` unchanged (plain everywhere). The lexicon builder
is unchanged, so there was no re-tag. 79 words return to search links compared with `ba7cac9`: life ×13, warp ×11,
energy ×6, firmware ×5, root ×5, maintenance ×4, ML ×4, hyperspace/dragon/challenger/bonus ×3, travel/support/shadow/
security/power/flayer ×2, ship, railgun, prison, fire, engineering, crew's, alpha ×1. Totals: entry 3,818, search
**11,478**, plain **48,703**. Eval: owner example 24/24, bg 135/135, en 71/71 (+2 items: life, warp), 100 %, 0
fallback. Pages (one dev server, port 3000, stopped afterwards): 448 × 200, entry links 2,893, search links **11,478**,
0 self links, 0 unknown slugs, 0 occurrences of the file name.
