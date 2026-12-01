# 03 — Plan: smarter click-a-word linking

Phase 3. Inputs: `WORD_LINKING_PROMPT.md`, `00-owner-decisions.md` (binding, rounds 1–2), the three
`01-investigation-*.md` files, `02-diagnosis.md`, the project rules (`CLAUDE.md`, `README.md`) and the code they
name. Nothing was installed or written; production was not queried again (counts come from the investigation
dump of 448 entities, 2026-11-30). Versions checked on 2026-11-30: `stanza` 1.15.1 on PyPI (2026-11-14, requires
`torch>=1.13.0`, Python ≥3.9); `torch-2.15.0+cpu-cp313-cp313-win_amd64.whl` exists on
`https://download.pytorch.org/whl/cpu`.

---

## 0. Owner checkpoint 2 — summary

**Status: APPROVED by the owner (decision 19, 2026-11-30)**, revised once after the independent review
(`03-plan-review.md`) and the owner's round-3 answers (decisions 16–19). See the Revision log at the end.

**What changes.** Entry pages stop linking every word longer than 3 letters. A grammar tagger (Stanza) runs on
the owner's PC, its result (part of speech, lemma per word) is stored in two new tables, and the site renders:
known entries (names/aliases, incl. Bulgarian inflected forms) → straight to `/entry/<slug>`; other names and
story-relevant nouns → `/search?q=…`; everything else plain. Entry links and search links look different and
calmer than today.

**What gets installed on the PC (after this approval), all inside `tools/tagger/` and git-ignored:**

| Item | Download | On disk |
|---|---|---|
| venv on the existing Python 3.13 | — | ~20 MB |
| `torch==2.15.0+cpu` (CPU-only index) | ~127 MB | ~0.5–0.8 GB |
| `stanza==1.15.1` + its dependencies (numpy, protobuf, huggingface-hub, orjson, emoji, networkx, udtools, …) | ~40 MB | ~150 MB |
| Stanza models: `bg` tokenize+pos+lemma (BTB, with pretrain + charlm) ≈188 MB; `en` tokenize+**mwt**+pos+lemma (combined) ≈199 MB — `mwt` (0.5 MB) is a deviation from decision 1, approved as decision 18 | ~390 MB | ~390 MB |
| **Total** | **≈560 MB** | **≈1.0–1.3 GB** |

RAM while tagging ≈1–1.5 GB. Nothing is installed globally; nothing new is added to `package.json` dependencies.

**Migration SQL** (additive; two new tables, nothing else; full text with explanation in §1.2):

```sql
CREATE TABLE "entity_text_tags" (
	"entity_id" integer NOT NULL,
	"field" text NOT NULL,
	"text_hash" text NOT NULL,
	"tagger" text NOT NULL,
	"lang" text NOT NULL,
	"tokens" jsonb NOT NULL,
	"tagged_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "entity_text_tags_entity_id_field_pk" PRIMARY KEY("entity_id","field"),
	CONSTRAINT "entity_text_tags_field_format" CHECK (field ~ '^(summary|body|name|alias:[0-9]{1,2}|attr:[a-z0-9_]{1,63})$'),
	CONSTRAINT "entity_text_tags_hash_format" CHECK (text_hash ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "entity_text_tags_tagger" CHECK (char_length(tagger) BETWEEN 1 AND 200),
	CONSTRAINT "entity_text_tags_lang" CHECK (lang IN ('bg', 'en', 'mixed', 'none')),
	CONSTRAINT "entity_text_tags_tokens_object" CHECK (jsonb_typeof(tokens) = 'object')
);
--> statement-breakpoint
CREATE TABLE "tag_lexicon" (
	"lang" text NOT NULL,
	"kind" text NOT NULL,
	"term" text NOT NULL,
	"upos" text,
	"lemma" text,
	"n_tokens" integer DEFAULT 0 NOT NULL,
	"n_entries" integer DEFAULT 0 NOT NULL,
	"verb_seen" boolean DEFAULT false NOT NULL,
	"lower_seen" boolean DEFAULT false NOT NULL,
	"participle" boolean DEFAULT false NOT NULL,
	"built_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tag_lexicon_lang_kind_term_pk" PRIMARY KEY("lang","kind","term"),
	CONSTRAINT "tag_lexicon_lang" CHECK (lang IN ('bg', 'en', '*')),
	CONSTRAINT "tag_lexicon_kind" CHECK (kind IN ('form', 'lemma', 'meta')),
	CONSTRAINT "tag_lexicon_term" CHECK (char_length(term) BETWEEN 1 AND 200),
	CONSTRAINT "tag_lexicon_upos" CHECK (upos IS NULL OR upos IN ('ADJ', 'ADP', 'ADV', 'AUX', 'CCONJ', 'DET', 'INTJ', 'NOUN', 'NUM', 'PART', 'PRON', 'PROPN', 'PUNCT', 'SCONJ', 'SYM', 'VERB', 'X')),
	CONSTRAINT "tag_lexicon_counts" CHECK (n_tokens >= 0 AND n_entries >= 0)
);
--> statement-breakpoint
ALTER TABLE "entity_text_tags" ADD CONSTRAINT "entity_text_tags_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE cascade ON UPDATE no action;
```

No existing table is altered; `entities` only gains an incoming foreign key (declared on the new table). Applied
with the guarded runner: `npm run db:backup` → `npm run db:migrate -- --dry-run` → `npm run db:migrate`.

**Duration of the first full tag** (`npm run tag -- --all`, ~65k word tokens + ~25k punctuation tokens + 822
names/aliases): model load 10–30 s, tagging 1–3 min at an estimated 500–2,000 tokens/s on CPU, database write and
lexicon rebuild 10–30 s → **≈2–5 minutes expected, 10 minutes worst case** (estimate; measured and reported at
checkpoint 3 by the dry run over all entries). Re-tagging after one website edit (`--changed`): < 1 minute,
mostly model load.

**How the owner's example will render** (viewing `Посланието на машините`, prediction until tagged):
search links: `Съобщението`, `Сигналът`, `пробуждане`, `детето`, `Утробата`, `Бездната`, `погледа`;
plain: `гласи`, `дойде`, `Започва`, `процедурата`, `люлка`, `люлката`, **`крила`** (verb look-alike rule: the
same form is a verb in "се е крила" in Гличи and Кагрон), `трепери`, `когато`, `срещне`, `стане` and all function
words. `Бездната` starts a sentence, so under decision 13 it is an ordinary noun (search), not the night club.
`детето` is a lower-case ordinary-word alias of Л‘Амалах; under decision 16 it is never an entry link and
follows the noun rule (lemma `дете` in 15 entries → search).

**Evaluation labels:** §7 (89 Bulgarian + 52 English words from real entries, plus the fixed example). All
labels follow the owner's answers (decisions 16–18); no open question remains (§10).

---

## 1. Data model and migration

### 1.1 Why two new tables and no column on `entities`

- Writing tags into `entities` would fire `entities_set_updated_at` on every re-tag (changing the "Updated" date
  shown on pages) and would touch the generated `search_vector` row. A separate table avoids both.
- Staleness is detected per field by a content hash, so website edits need no code path that "marks stale"
  (Vercel cannot run Python anyway): an edited field simply stops matching its stored hash.
- Name matching happens at render time from live names/aliases, so a new entry or alias is linked everywhere on
  the next page view without re-tagging (`01-investigation-matching.md` §4).

### 1.2 Tables

**`entity_text_tags`** — one row per tagged text field of an entity.

| Column | Meaning |
|---|---|
| `entity_id` | FK → `entities.id`, `ON DELETE CASCADE` (deleting an entry — website or `verify:cleanup` — removes its tags) |
| `field` | `summary`, `body`, `name`, `alias:<index into aliases>` (the app allows ≤ 30 aliases, data max is 8; the CHECK accepts 0–99), `attr:<attribute key>` (string values only; keys are `[a-z0-9_]`, max 40 in the app, 63 allowed) |
| `text_hash` | `sha256Hex(field text)` (`src/lib/data/text.ts`), exact string, no normalisation. Row is fresh iff it equals the hash of the current text |
| `tagger` | identity of tagger + models + tokenizer, reported by the worker, e.g. `stanza-1.15.1/bg-1.15.0/en-1.15.0/tok-1`. `--changed` re-tags rows with another value |
| `lang` | `bg` / `en` / `mixed` / `none` (informational: paragraph languages used) |
| `tokens` | `StoredTokensV1` jsonb object, see below |
| `tagged_at` | when the row was last written |

`StoredTokensV1` (columnar; aligned with the **word tokens** of `tokenizeField(text)` of tokenizer version `k`;
no offsets are stored because text hash + tokenizer version guarantee identical tokens; the renderer re-checks
`n`):

```ts
interface StoredTokensV1 {
  v: 1
  k: number        // TOKENIZER_VERSION used
  n: number        // number of word tokens
  u: string        // one UPOS code letter per word token (table below)
  l: string[]      // lemma per token, lower-case NFC; '' when equal to the token's normalised surface
  p: number[]      // indices of tokens with VerbForm=Part
  r?: number[]     // name/alias fields only: per token, rank in the tagger's pretrained vocabulary (0 = absent)
}
// UPOS codes: NOUN n, PROPN p, ADJ a, VERB v, AUX x, ADV d, ADP r, CCONJ c, SCONJ s, DET t, NUM m,
//             PART q, PRON o, INTJ i, PUNCT u, SYM y, X z
```

Size: ≈64k word tokens → `u` 64 KB + lemmas ≈0.6 MB + JSON overhead → ≈1–1.5 MB for all rows before TOAST
compression; ≈3,000 rows (448 × summary/body/name + 374 aliases + ≈1,000 attribute values).

**`tag_lexicon`** — corpus statistics, rebuilt in full by every non-dry `npm run tag` from all fresh text-field rows
(`summary`, `body`, `attr:*`; **not** names/aliases, which would inflate their own counts). Three kinds of rows:

| kind | `term` | columns used |
|---|---|---|
| `form` | normalised lower-case surface (`normalizeKey`, §3.1), per token-script language (`bg` = Cyrillic, `en` = Latin or hybrid base) | `upos` (majority), `lemma` (majority), `n_tokens`, `n_entries` (entities containing the form), `verb_seen` (form tagged VERB or AUX at least once — the verb look-alike rule), `lower_seen` (occurs with a lower-case first letter at least once), `participle` (majority of occurrences have VerbForm=Part) |
| `lemma` | lemma of tokens tagged NOUN (and Latin tokens tagged X in Bulgarian sentences, lemma = surface) | `n_tokens`, `n_entries` = **document frequency** used by rule 2/11/12 (current entry included, as measured in the diagnosis) |
| `meta` | `build` (lang `*`) | `n_tokens` = word tokens counted, `n_entries` = entities counted, `built_at` = build time (cache fingerprint, §3.8) |

Raw counts are stored, never booleans like "linkable", so thresholds stay code constants (`N_BG = 3`,
`N_EN = 2`) that can be retuned without re-tagging. Expected size ≈9,000 Bulgarian + ≈600 Latin form rows +
≈5,000 lemma rows, ≈1 MB.

Indexes: the primary keys cover every access path (per-entity rows by `entity_id`; lexicon loaded whole or by
`(lang, kind, term)`). No other index.

### 1.3 Drizzle schema (`src/lib/db/schema.ts`, appended; imports `primaryKey` and `boolean`)

```ts
export const entityTextTags = pgTable('entity_text_tags', {
  entityId: integer('entity_id').notNull().references(() => entities.id, { onDelete: 'cascade' }),
  field: text().notNull(),
  textHash: text('text_hash').notNull(),
  tagger: text().notNull(),
  lang: text().notNull(),
  tokens: jsonb().$type<StoredTokensV1>().notNull(),
  taggedAt: timestamp('tagged_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.entityId, t.field] }),
  check('entity_text_tags_field_format', sql`field ~ '^(summary|body|name|alias:[0-9]{1,2}|attr:[a-z0-9_]{1,63})$'`),
  check('entity_text_tags_hash_format', sql`text_hash ~ '^[0-9a-f]{64}$'`),
  check('entity_text_tags_tagger', sql`char_length(tagger) BETWEEN 1 AND 200`),
  check('entity_text_tags_lang', sql`lang IN ('bg', 'en', 'mixed', 'none')`),
  check('entity_text_tags_tokens_object', sql`jsonb_typeof(tokens) = 'object'`),
])

export const tagLexicon = pgTable('tag_lexicon', {
  lang: text().notNull(),
  kind: text().notNull(),
  term: text().notNull(),
  upos: text(),
  lemma: text(),
  nTokens: integer('n_tokens').notNull().default(0),
  nEntries: integer('n_entries').notNull().default(0),
  verbSeen: boolean('verb_seen').notNull().default(false),
  lowerSeen: boolean('lower_seen').notNull().default(false),
  participle: boolean().notNull().default(false),
  builtAt: timestamp('built_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.lang, t.kind, t.term] }),
  check('tag_lexicon_lang', sql`lang IN ('bg', 'en', '*')`),
  check('tag_lexicon_kind', sql`kind IN ('form', 'lemma', 'meta')`),
  check('tag_lexicon_term', sql`char_length(term) BETWEEN 1 AND 200`),
  check('tag_lexicon_upos', sql`upos IS NULL OR upos IN ('ADJ', 'ADP', 'ADV', 'AUX', 'CCONJ', 'DET', 'INTJ', 'NOUN', 'NUM', 'PART', 'PRON', 'PROPN', 'PUNCT', 'SCONJ', 'SYM', 'VERB', 'X')`),
  check('tag_lexicon_counts', sql`n_tokens >= 0 AND n_entries >= 0`),
])
```

### 1.4 Generating and applying (Step 1, after checkpoint-2 approval)

1. Edit `schema.ts` (above); add `'entity_text_tags', 'tag_lexicon'` to `tablesFilter` in `drizzle.config.ts`.
2. `npm run db:generate -- --name word_linking` → `drizzle/0003_word_linking.sql` + `meta/0003_snapshot.json` +
   journal entry. Compare the file with §0 statement by statement: formatting/constraint order may differ;
   **any semantic difference stops the step** (report, do not hand-patch silently). Expected: 3 statements.
   Then `npm run db:check` → "Everything's fine"; `npm run db:generate` again → "No schema changes".
3. Migration guard (`scripts/lib/migration-guard.ts`):
   `const NEW_TABLES = '(?:import_sources|entities|entity_relations|auth_throttle|entity_text_tags|tag_lexicon)'`.
   No new statement form is needed: `CREATE TABLE "<new table>" (` and the FK form
   `ALTER TABLE "<new table>" ADD CONSTRAINT … REFERENCES "public"."<new table>"(…)` already exist.
   `scripts/lib/migration-guard.test.ts`: file list gains `0003_word_linking.sql`; add
   `assert.equal(count('0003_word_linking.sql'), 3)`; add bad cases `CREATE TABLE "tag_lexicon_x" (…)` and an
   `ALTER TABLE "tag_lexicon" ADD COLUMN …` (both must fail).
4. `scripts/db-migrate.ts`: `NEW_TABLES` gains the two names (row counts before/after the dry run).
5. Production (owner-approved here): `npm run db:backup` (fresh legacy checksums, required by the runner) →
   `npm run db:migrate -- --dry-run` (applies 0003 + legacy copy + smoke inside BEGIN…ROLLBACK; must print
   "Dry run OK — nothing was kept") → `npm run db:migrate` → read-only check:
   `SELECT to_regclass('public.entity_text_tags'), to_regclass('public.tag_lexicon')` both non-null, counts 0;
   `npm run db:verify-legacy` clean.
6. Undo (owner only, not executed, documented in README):
   `BEGIN; DROP TABLE public.entity_text_tags; DROP TABLE public.tag_lexicon; COMMIT;` — only together with
   reverting the code that reads them; the old code never reads these tables, so leaving them is harmless.

Deploy order (owner, later): migration is already live before any code reads the tables; run the full tag
before deploying the new code so the site never shows the untagged fallback for all entries.

---

## 2. Tagger tool

### 2.1 Layout (tracked files only; `.venv/` and `models/` git-ignored)

```
tools/tagger/
  setup.ps1               venv + pinned packages + model download + self-test
  worker.py               the long-running worker (single file; run with python -I)
  requirements.txt        top-level pins: stanza==1.15.1 (torch is installed first from the CPU index)
  requirements.lock.txt   full `pip freeze` written by the first successful setup, committed, used afterwards
  .venv/                  (ignored)
  models/                 (ignored) Stanza model_dir
scripts/tag.ts            npm run tag (CLI: argument parsing, printing)
scripts/lib/tagger/
  args.ts                 parse/validate flags (+ test)
  worker-client.ts        spawn python, JSON-lines protocol, timeouts (+ test with a fake Node worker)
  run-tagging.ts          runTagging(options, deps): select → tag → write → lexicon (+ test with fakes)
  select.ts               which fields to tag for --all/--changed/--entry (pure, + test)
  write.ts                upserts, orphan deletes, lexicon replace (SQL, one transaction)
  report.ts               --sample report, timings, --status checksums
src/lib/linking/lexicon.ts  buildLexicon(current-tagger rows + texts) → LexiconRow[] (pure, + test)
```

`.gitignore` additions (Step 1): `/tools/tagger/.venv/`, `/tools/tagger/models/`, `__pycache__/`.
`eslint.config.mjs` `globalIgnores` gains `'tools/**'`. `tests/repo-guards.test.ts` gains: `.gitignore` contains
both tagger lines; a walk of `tools/tagger/` that skips `.venv/`, `models/` and `__pycache__/` finds exactly the
four tracked names (a walk rather than `git ls-files`, so the test needs no git; it runs on the owner's PC after
setup as well).

### 2.2 `setup.ps1` (PowerShell 5.1, idempotent, `-Force` recreates the venv)

```powershell
param([switch]$Force)
$ErrorActionPreference = 'Stop'
$root   = Split-Path -Parent $MyInvocation.MyCommand.Path
$venv   = Join-Path $root '.venv'
$py     = Join-Path $venv 'Scripts\python.exe'
$models = Join-Path $root 'models'
$lock   = Join-Path $root 'requirements.lock.txt'
if ($Force -and (Test-Path $venv)) { Remove-Item -Recurse -Force $venv }
if (-not (Test-Path $py)) {
  # py launcher first; otherwise "python" on PATH, accepted only if it is 3.13
  $base = if (Get-Command py -ErrorAction SilentlyContinue) { @('py', '-3.13') } else { @('python') }
  & $base[0] $base[1..9] -c "import sys; sys.exit(0 if sys.version_info[:2] == (3, 13) else 1)"
  if ($LASTEXITCODE -ne 0) { throw 'Python 3.13 not found (py -3.13 or python)' }
  & $base[0] $base[1..9] -m venv $venv
}
& $py -m pip install --upgrade pip
if (Test-Path $lock) {
  & $py -m pip install --index-url https://pypi.org/simple --extra-index-url https://download.pytorch.org/whl/cpu -r $lock
} else {
  & $py -m pip install --index-url https://download.pytorch.org/whl/cpu 'torch==2.15.0+cpu'
  & $py -m pip install -r (Join-Path $root 'requirements.txt')
  $frozen = & $py -m pip freeze
  [IO.File]::WriteAllLines($lock, $frozen, (New-Object Text.UTF8Encoding $false))   # UTF-8 without BOM
}
& $py -I -X utf8 (Join-Path $root 'worker.py') --download --models $models
& $py -I -X utf8 (Join-Path $root 'worker.py') --selftest --models $models
"Models: {0:N0} MB" -f ((Get-ChildItem -Recurse $models | Measure-Object Length -Sum).Sum / 1MB)
```

Each native command is followed by `if ($LASTEXITCODE -ne 0) { throw "… failed" }` (omitted above for brevity,
required in the file). `worker.py --download` calls
`stanza.download('bg', model_dir=models, processors='tokenize,pos,lemma')` and
`stanza.download('en', model_dir=models, processors='tokenize,mwt,pos,lemma')` (dependencies — pretrain and
charlm — are resolved by Stanza; English `mwt` is the approved deviation of decision 18). The lock file must contain `torch==2.15.0+cpu`; if pip resolved a CUDA torch
the setup fails (check: `python -c "import torch; assert not torch.cuda.is_available() and '+cpu' in torch.__version__"`).

### 2.3 Worker (`worker.py`) and protocol

- Started by Node: `<venv python> -I -X utf8 tools/tagger/worker.py --models tools/tagger/models`. `-I` implies
  `-E`, so `PYTHONUTF8`/`PYTHONIOENCODING` would be ignored; `-X utf8` is honoured under `-I` and makes every
  `open()` (Stanza's `resources.json` included) UTF-8. The worker also calls
  `sys.stdin/stdout/stderr.reconfigure(encoding='utf-8')`; logs to stderr only; stdout carries exactly one JSON
  object per line; `flush=True` after every line.
- Loads both pipelines once:
  `stanza.Pipeline(lang, dir=models, processors='tokenize,pos,lemma' (en: 'tokenize,mwt,pos,lemma'),
  tokenize_pretokenized=True, download_method=None, use_gpu=False, logging_level='WARN')`;
  torch's default thread count is kept (it already uses physical cores; `os.cpu_count()` would count
  hyper-threads). Loads the `pos` pretrain vocabulary of each language for `vocab`.
- **Alignment guard:** for every sentence the worker asserts `len(result) == len(input tokens)` and fails the
  request otherwise (Node then aborts the run, nothing written).
- First line: `{"ready":true,"tagger":"stanza-1.15.1/bg-<ver>/en-<ver>","torch":"2.15.0+cpu","load_ms":12345}`
  (the Node side appends `/tok-<TOKENIZER_VERSION>` to form the stored `tagger` string).
- Requests (one in flight; Node waits for the matching `id`):
  - `{"id":1,"op":"tag","lang":"bg","sentences":[["Съобщението","гласи",":","„","Сигналът",…],…]}` →
    `{"id":1,"ok":true,"tags":[[["NOUN","съобщение",0],["VERB","глася",0],["PUNCT",":",0],…],…],"ms":812}`
    — one `[upos, lemma, isParticiple]` per **input token**. For a multi-word token (English MWT) the worker
    reports the first word whose UPOS is not PART/AUX/PRON/ADP/DET (else the first word); lemma lower-cased.
  - `{"id":2,"op":"vocab","lang":"bg","words":["бездната","коднинг"]}` → `{"id":2,"ok":true,"ranks":[1834,0]}`
    (1-based index in the pretrain vocabulary of the normalised lower-case word, 0 if absent).
  - `{"op":"quit"}` → exits 0. Any exception → `{"id":…,"ok":false,"error":"…"}`; Node aborts the run (nothing
    written).
- `--selftest`: tags the owner's sentence, prints UPOS/lemma per word, the vocab ranks of both sanity lists
  (§3.3), tokens/s; **asserts** that the English pretokenized inputs `don't`, `ship's`, `X'aro` (each as one
  token in a sentence) and the Bulgarian tagger form `Ипаг'Тангол` each return exactly one result (decision 18);
  exits 1 on any failed assertion, else 0.
- Node side (`worker-client.ts`): resolves the python path (`.venv/Scripts/python.exe` on Windows,
  `.venv/bin/python` elsewhere); if missing → `TaggerUnavailableError('Tagger not installed: run
  powershell -ExecutionPolicy Bypass -File tools/tagger/setup.ps1')`. Startup timeout 120 s, per-request
  timeout 120 s, kills the process on timeout/exit. **Batch unit = one field**: the sentences of one field (per
  language) form one `tag` request and are never padded together with another field's sentences, so a field's
  tags do not depend on which other fields are in the run (`--entry`, `--changed` and `--all` give identical
  rows). A field larger than 4,000 tokens is split at sentence boundaries in a fixed way.

### 2.4 Pretokenisation and language choice (Node, `src/lib/linking/tokenize.ts`, Step 1)

`tokenizeField(text)` returns word tokens with `{start, end, surface, paragraph, sentence, sentenceInitial,
isNumber, script: 'cyr'|'lat'|'mixed'|'none', hybrid, taggerForm}` and, per sentence, the tagger token list:
the word tokens' `taggerForm`s plus one extra token for **every non-whitespace code point** that is not covered by
a word token or by a masked Addendum line (punctuation, `%`, `~`, `/`, `+`, `№`, `_`, emoji as one code point —
never a lone surrogate). The same function is used by the tagger run and by the renderer, so stored tag index *i*
is rendered word token *i*. `taggerForm` = homoglyph-folded surface, every apostrophe variant replaced by `'`,
internal whitespace removed (`Ипаг‘ Тангол` → `Ипаг'Тангол`), so no token sent to Stanza contains a space;
rendering always uses the original surface. Tests: round trip, `99/100%`, `~C`, an emoji, `№`, `Ипаг‘ Тангол`.

- Word pattern (TOKENIZER_VERSION 1):
  `/\p{N}+(?:[.,]\p{N}+)+|[\p{L}\p{M}\p{N}]+(?:(?:‘ (?=\p{Lu})|[-'‘’ʼ`´])[\p{L}\p{M}\p{N}]+)*/gu`
  — decimals stay one token (`44.1`, `1.95`); every apostrophe variant `' ‘ ’ ʼ ` ´` and the hyphen are
  word-internal; a single space after U+2018 is allowed only before a capital (`Ипаг‘ Тангол`). This fixes the
  U+2018 split (`К‘саро` was `К` + `саро`).
- **Addendum marker**: lines matching `^\[Addendum · [^\]\n]*\]$` (m flag) are masked before matching: they
  produce no word tokens and render as plain text.
- Paragraph = text between `\n`. **Language per paragraph**: count Cyrillic vs Latin letters (after masking);
  `cyr >= lat` → `bg`, else `en`; a paragraph without letters is sent with `bg`. Field `lang` = `bg`, `en`,
  `mixed` (both used) or `none` (no word tokens).
- Sentences: split at newlines and after `.`, `!`, `?`, `…` (runs) followed by whitespace, a closing quote
  (`“ ” " » ’ )`) or the end. `sentenceInitial` = first word token of a sentence, or the previous non-space
  character is one of `„ “ " « ( [ : — – • *` or a line-start `-`.
- Homoglyph folding (for tagger input and keys only, 1 char → 1 char): in a token with more Cyrillic than Latin
  letters, the Latin confusables `A B C E H K M O P T X a c e o p x y` become Cyrillic (`K’саро` → `К’саро`,
  `борeща` → `борeща` with Cyrillic е). `hybrid` = a Latin part followed by `-` and a Cyrillic suffix
  (`warp-а`, `RPG-та`, `headset-и`); hybrids are not folded; their key base is the Latin part.
- Field texts are tagged as stored (no NFC rewrite of the text; keys are NFC-normalised).

### 2.5 `npm run tag` (`scripts/tag.ts` → `runTagging`)

Scope (exactly one; default `--changed`):

| Flag | Fields tagged |
|---|---|
| `--changed` | every field with no row, a different `text_hash`, or a different `tagger`; rows of fields that no longer exist (removed attribute, fewer aliases) are deleted |
| `--all` | every field of every entity (re-tag) |
| `--entry <slug>` (repeatable) | every field of these entities |

Modifiers: `--dry-run` (tag in memory, compute writes and lexicon, print the plan; **opens only a READ ONLY
transaction, writes nothing**), `--sample <n>` (after the run, print a per-word report for *n* entities chosen
deterministically: ids sorted, every ⌊count/n⌋-th, always including `record-19` and `character-36` for the owner's
example; report = each word, UPOS, lemma, decision `entry:<slug>` / `search` / `plain` and the rule that decided
it, using the lexicon of this run), `--status` (read-only: counts of fresh/stale/missing/orphan fields, lexicon
row counts and the two checksums of §8 V3; tags nothing), `--help`.

Run sequence:
1. Read all entities (`id, slug, name, aliases, summary, body, attributes`) and all `entity_text_tags` keys
   (`entity_id, field, text_hash, tagger`) — plain read.
2. Start the worker (`ready` gives the tagger id). Select fields (`select.ts`).
3. Tag: per field → `tokenizeField` → per paragraph language → batched `tag` requests; names/aliases as one
   sentence each, plus one `vocab` request per language for their word tokens (stored as `r`). Encode
   `StoredTokensV1`.
4. Write (skipped with `--dry-run`), **one transaction**:
   a. `SELECT id, name, aliases, summary, body, attributes FROM entities` again; drop any tagged field whose hash
      no longer equals the current text (edited meanwhile; stays stale, reported).
   b. `INSERT … ON CONFLICT (entity_id, field) DO UPDATE SET text_hash, tagger, lang, tokens, tagged_at = now()
      WHERE entity_text_tags.text_hash IS DISTINCT FROM EXCLUDED.text_hash OR … tagger … OR … tokens …`
      (unchanged rows are not rewritten → `--all` twice is a no-op on this table), batches of 200 rows.
   c. Delete orphan rows (field no longer exists).
   d. Lexicon: load all text-field rows whose `tagger` is current — fresh **and** stale by hash, because a
      website-edited field still describes nearly the same text; dropping it would flip unrelated words between
      linked and plain. The old text is not stored, so a stale row contributes only when its `n` still equals
      the word-token count of the current text (forms are read from the current text, tags from the row);
      otherwise it is left out and counted in the report. `--changed` leaves no stale rows, so it is the
      recommended mode after website edits. `buildLexicon`, `DELETE FROM
      tag_lexicon`, insert in batches of 1,000, plus the `meta` row. Terms longer than 200 characters (the
      `tag_lexicon_term` CHECK) are skipped and counted in the report, so one odd token never aborts a run.
5. Print: fields tagged / rows inserted / updated / unchanged / deleted / skipped-as-edited, lexicon rows, and
   timings (model load, tagging per language with tokens/s, write, lexicon, total). `quit` the worker.

Every mode, including `--entry`, rebuilds the lexicon (it is cheap and keeps DF consistent).

Idempotency: tagging is deterministic on CPU for the same input; step 4b skips identical rows and the lexicon is
rebuilt from identical rows, so the checksums (§8 V3) are equal after a second `--all`. Because the batch unit
is one field (§2.3), a field's row does not depend on the scope of the run; V3 checks this with `--entry`
followed by `--all`.

Exit codes: 0 ok; 1 error (nothing written: the transaction rolls back); 2 tagger not installed.

### 2.6 `npm run import` integration (`scripts/import.ts`)

After `runImport` returns, if not `--dry-run`, not `--no-tag` (new flag, documented in `USAGE`), and
`totals.created + totals.updated > 0`: call `runTagging({ scope: { kind: 'changed' }, dryRun: false, log })` on
the same script connection. `--changed` tags exactly the fields the import wrote (their hashes changed) plus any
website edits since the last run, and rebuilds the lexicon. Errors never change the import's exit code
(the import is already committed):
- `TaggerUnavailableError` → `WARNING: word tagging skipped — tagger not installed (tools/tagger/setup.ps1). The
  import is saved; run "npm run tag -- --changed" later.`
- any other error → `WARNING: word tagging failed: <safe message>. The import is saved; run "npm run tag --
  --changed".`
`src/lib/import/args.ts` gains `--no-tag` (+ test). Pipeline code (`pipeline.ts`, `write.ts`) is unchanged.

### 2.7 Website edits

No route change: create/edit/delete keep working as today; an edited field becomes stale by hash and renders
with the fallback (§3.6) until `npm run tag -- --changed`. Deleting an entry cascades its tag rows. A logged-in
user sees a one-line note on an entry whose fields use the fallback (§3.9).

---

## 3. Rendering

### 3.1 Shared normalisation (`src/lib/linking/normalize.ts`, Step 1)

- `APOSTROPHES = "'‘’ʼ`´"` (one constant; used by the tokenizer and by `normKey`).
- `normalizeKey(surface)`: fold homoglyphs (§2.4) → NFC → lower-case → every apostrophe variant → `'` → remove a
  space after `'`. Used for exact matching and lexicon terms.
- `normKey` in `src/lib/import/merge.ts` keeps its behaviour (apostrophes removed, NFKC) but builds its character
  class from `APOSTROPHES` (alignment fix; `merge.test.ts` unchanged and green).

### 3.2 Keys and stems (`src/lib/linking/stem.ts`)

- Bulgarian: port of the Savoy light stemmer (Lucene `BulgarianStemmer`: `ища`; articles `ият ът то те та ия ят`;
  plurals `овци ове еве ища та ци→к зи→г еи→я си→х и`; then final `я`, `а/о/е`; minimum lengths as in Lucene).
- English: `’s`/`'s` removed; `ies→y`; `ches/shes/ses/xes→` minus `es`; final `s` (not `ss`, stem ≥ 3).
- A token's key set = `{stem(normalizeKey(surface))}` ∪ `{stem(lemma)}` when tagged with a lemma; hybrids add
  `stem(latin base)`.

### 3.3 Name index (`src/lib/linking/name-index.ts`)

Built from every entity's `name` and `aliases` (live) plus their stored tags (`name`, `alias:i` rows) when fresh.
Each form is tokenized with `tokenizeField` and classified **in this order** (first class that applies wins):

| # | Class | Condition | Matching rule |
|---|---|---|---|
| 1 | dropped | pronoun (stored UPOS PRON/DET, or in `PRONOUNS`, §3.5); lower-case form of ≤ 3 letters; empty; contains a comma (only its shorter aliases can match) | never matched (`тя`, `нея`), not even as self |
| 2 | number | all tokens are numbers/digit-led (`0172`, `3532`, `6719`, `3-те`) | exact, only if it has ≥ 3 digits (decision 17③); `3-те` never |
| 3 | two-letter | one token of exactly 2 letters, capitalised (`Ал Ка Та Ву Ог`) | **case-sensitive exact, any position, any UPOS** (decisions 6, 14; lower-case `та` never matches) |
| 4 | ordinary-lower | one token, ordinary word (test below), **stored lower-case** (`детето`, `сърцето`, `централата`, `ускорителя`, `селото`, `мост`, `комар`, `свещи`) | **never an entry match** (decision 16): the word falls through to the noun rule (§3.4 step 3) — except on the entity's own page (step 2a) |
| 5 | ordinary | one token, ordinary word, stored capitalised (`Бездната`, `Гласът`, `Света`, `Планетата`, `Андроидът`, `Мал`, `Тор`, `Огледи`, `Thrusters`, `Propulsion`, `Core`) | **exact normalised spelling, capitalised in the text, and not `sentenceInitial`** (decision 13; 17①) |
| 6 | short | one token of 3 letters, not ordinary (`ЛЕЦ`, `Дир`, `Вен`, `FTL`, `Kik`) | case-sensitive exact, any position |
| 7 | distinctive | one token, ≥ 4 letters, not ordinary, either case (`Коднинг`, `коднинга`, `дамортите`, `тръстери`, `Вандър`, `К‘саро`, `X'aro`) | exact (normalised, case-insensitive) **or** key match, any position (decision 17②) |
| 8 | phrase | ≥ 2 tokens starting with a capital (`Дамортски ускорител`, `Року 44.1`; `Ка-Рекаду` is one token) | each token exact or key match (case-insensitive); tokens that are function words in the form (`на`, `of`, `the`) exact only |
| 9 | lower phrase | ≥ 2 tokens, form starts lower-case (`галактическата империя Дамортия`, `дамортското оръжие`, `warp системата`) | every token exact (decision 3), case-insensitive |

`Мал` (alias of Л‘Амалах; `мал` = small) and `Тор` are classified ordinary if the vocabulary has them, else short
— a unit test pins both outcomes for a given rank table.

**Ordinary-word test** (per language of the form's script; `ORDINARY_VOCAB_RANK = { bg, en }`, two constants
because the two vocabularies have unrelated rank scales):
- *Primary (vocabulary rank):* ordinary ⇔ stored rank `r` of the single token is `> 0` and `≤ ORDINARY_VOCAB_RANK[lang]`.
- *Fallback (if no rank cut separates the sanity lists):* ordinary ⇔ the normalised form or its tagged lemma is
  **present** in the vocabulary (`r > 0`, membership instead of a cut), **or** the form is tagged NOUN with a
  lemma different from the surface and that lemma's `lemma` row has `n_entries ≥ N_BG + 1` (one more than the
  noun threshold, as a proxy for "used in entries other than the owner entity", which the lexicon does not record).
- *Untagged form* (entry created on the website, not yet tagged): capitalised → distinctive; lower-case single
  word → treated as ordinary-lower (no entry link) until tagged.

Sanity lists (Step 2 acceptance; worker `--selftest` prints ranks for both):
- bg ordinary = `Бездната, Гласът, Света, Планетата, Андроидът, детето, сърцето, селището, сградата, кубът`;
  bg distinctive = `Коднинг, коднинга, Танзин, танзина, Даморти, дамортите, Дисеанците, Етернус, Вандър, Калдър,
  Мидга, Ласут, Олкор, К‘саро, Тръстерите, тръстери`;
- en ordinary = `Thrusters, Propulsion, Weapons, Core, Warp`; en distinctive = `X'aro, Ereshkigal, Yaraslav, Olkor,
  Ir'Htelekmari`.
Choose per language the largest rank that separates the lists. If the primary method cannot separate a list, try
the fallback; the chosen method **must** separate both lists. If neither does, stop and report to the orchestrator
— no method that fails the sanity lists is shipped. Record the method and constants in the execution log.

Each form also records `entityId`, `slug`, `isName`. Two entities sharing a normalised form (`Propulsion`,
`Weapons`, `Ereshkigal`) keep both candidates.

### 3.4 The pure linker (`src/lib/linking/link.ts`)

```ts
export type Segment =
  | { t: string; kind: 'plain' }
  | { t: string; kind: 'entry'; href: string; entityId: number }
  | { t: string; kind: 'search'; href: string }
export interface LinkInput {
  text: string
  tags: StoredTokensV1 | null      // null = stale or missing → fallback
  index: NameIndex
  lexicon: Lexicon                 // form + lemma maps, possibly empty
  selfId: number
}
export function linkText(input: LinkInput): { segments: Segment[]; usedFallback: boolean }
```

Invariant: `segments.map(s => s.t).join('') === text` (tested). Adjacent plain runs are merged.

Steps:

1. `tokenizeField(text)`. If `tags` is given but `tags.k !== TOKENIZER_VERSION` or `tags.n !== words.length`, treat
   as `null` (fallback).
2a. **Own names first (decision 10, 17⑦).** Every form of `selfId` (name and aliases, all classes except
   *dropped*) is also tried with one extra acceptance rule: exact normalised token sequence, **any case, any
   position**. Such a span renders **plain**. It takes part in the longest-match competition of step 2 like any
   other candidate (a longer match of another entity still wins). This makes `Thrusters` at a sentence start on
   the Thrusters page, `Propulsion` on Fusion drive, `Бездната` on the Бездната page and `детето` on the
   Л‘Амалах page plain instead of falling through to the noun rule.
2. **Entity matching**, left to right; at each word token try every form whose first token accepts it; extend
   while the next form token accepts the next text token and the two text tokens are separated only by
   spaces/tabs (no newline, no punctuation; Step 3b, decision 24: also the name's own separator with quote variants
   folded, and on the entity's own page any spaces/punctuation without a newline). Accept rules per class (§3.3). **Inflected (key-only) acceptance is
   refused** for a text token whose UPOS (tagged) or lexicon majority UPOS (fallback) is VERB, AUX, PRON, DET, ADP,
   CCONJ, SCONJ, PART, INTJ or ADV (kills `гласи`→`Гласът`, `вари`→`Вара`); exact-surface acceptance of
   distinctive/short/two-letter/phrase forms ignores UPOS (invented names are often mis-tagged).
   Keep the **longest** match at this position; ties: candidates whose tokens all matched exactly beat key
   matches (Step 3b, decision 23: exact > same tagged lemma > stem only), then names beat aliases. Result:
   - candidate set contains `selfId` → whole span **plain** (decision 10; includes shared names viewed on one of
     their own entries — decision 17⑦);
   - exactly one entity → `entry` link `entryHref(slug)` on the whole span;
   - several entities → `search` link `searchHref({ q: span text })` (decision 4).
   Matched tokens are consumed (no overlap); continue after the span.
3. **Every other word token**, first rule that applies:
   1. number (`isNumber`, digit-led such as `1-ва`, `4-тата`) or a single letter → plain (decision 5);
   2. normalised form in `PRONOUNS`, or form/lemma in `TIME_UNITS` / `NUMBER_WORDS` (§3.5) → plain;
   3. resolve `(upos, lemma, participle)`: tagged → from `tags`; fallback → from lexicon `form` row of
      `(lang by script, normalizeKey(surface))` (majority values); unknown → go to rule 7;
   4. `participle` → plain (decision 8);
   5. by UPOS:
      - `PROPN` → search (names always linked, no threshold);
      - `NOUN`, or `X`/`SYM` on a Latin or hybrid token → **common noun**: plain if Bulgarian (Cyrillic) and the
        form row has `verb_seen` (decision 11, verb look-alike); else search if `lemma` row
        `(lang, lemma)` has `n_entries >= N` with `N = 3` for Cyrillic tokens, `N = 2` for Latin/hybrid tokens
        (decisions 11, 12); else plain;
      - `ADJ` → search if **name-derived** (below), else plain (decision 15);
      - anything else → plain;
   6. (fallback only, tagged text never reaches here)
   7. unknown form (fallback, not in the lexicon): search if capitalised and not `sentenceInitial` (probable new
      name) or hybrid; else plain.
   Search links use `searchHref({ q: surface as written })`.
4. **Name-derived adjective** (Cyrillic): surface matches
   `/^(.{4,}?)[сшц]к(?:и|а|о|ия|ият|ата|ото|ите)$/` → base `b` (`дамортски`→`даморт`, `ласутски`→`ласут`,
   `аматска`→`амат`, `суребски`→`суреб`); name-derived iff some **distinctive** or **phrase-head** name token
   (§3.3) whose normalised form starts with `b`, or whose stem is a prefix of `b`, exists (min length 4).
   `електрически` stays plain because `Електрическа` in a name is an ordinary word (and not a phrase head);
   `космически`, `човешки` have no matching name token. Unit tests pin `електрически` plain and `дамортски`,
   `ласутски`, `аматска` search, so a later rule change cannot regress them silently.
5. **Single words of the entry's own multi-word name** (`Система` on „Система 0172") follow rule 3 like any other
   word (decision 17⑧).
6. **Verb look-alike rule is Bulgarian only** (decision 17⑤); English nouns are not checked against `verb_seen`.
7. **`маглев`-type modifiers** follow the tagger (decision 17⑥): NOUN → noun rule, ADJ → plain.

Constants (`src/lib/linking/config.ts`): `N_BG = 3`, `N_EN = 2`, `ORDINARY_VOCAB_RANK = { bg, en }` (tuned),
`MIN_NUMBER_ALIAS_DIGITS = 3`, `TOKENIZER_VERSION = 1`, `STORED_TOKENS_VERSION = 1`.

### 3.5 Closed lists (`src/lib/linking/rules.ts`) — classes, not one-off exceptions

- `PRONOUNS` (bg/en personal, possessive-clitic, demonstrative, interrogative/relative): `аз ти той тя то ние вие
  те мен мене теб тебе него нея нас вас тях ме го я ни ви ги ми му ѝ й им си се себе този тази това тези онзи
  онази онова онези кой коя кое кои който която което които чий чийто чиято чието чиито … / i me you he him she
  her it we us they them this that these those who whom which what`.
- `TIME_UNITS` (lemmas and abbreviations): `година ден час минута секунда седмица месец век десетилетие метър
  километър сантиметър милиметър фут фийт миля килограм грам литър процент градус км м кг см мм ч мин сек`;
  surface `пъти` (not lemma `път`, which also means road); surface `тона`/`т` only directly after a number (lemma
  `тон` also means "tone", which stays a noun); English `year day hour minute second sec week month decade century
  ns ps ms s km m cm mm kg g t kt ton gton meter metre mile au percent times time light` (`time`, `light` per
  decision 17④).
- `NUMBER_WORDS`: `хиляда милион милиард трилион thousand hundred million billion trillion` (decision 17④).

### 3.6 Fallback for stale/untagged fields

Per field, not per entry: a field whose row is missing, whose `text_hash` differs, or whose `tokens` fail the
check of §3.4 step 1 uses `tags = null`. Entity matching is identical (keys from surfaces; POS gate from lexicon
majority). Other words follow rule 3 with the lexicon's majority UPOS/lemma; unknown words follow rule 7. An empty
lexicon (before the first tag) degrades to: entity matches + capitalised mid-sentence unknown words, everything
else plain — never "everything linked", never an error.

### 3.7 Owner decisions → implementation (checklist for tests)

| # | Decision | Where |
|---|---|---|
| 1/18 | Stanza bg+en, tokenize/pos/lemma (+ English mwt, one result per token), CPU, venv | §2 |
| 2/11 | common noun linked iff lemma DF ≥ 3 (bg) and form never tagged VERB/AUX | §3.4 3.5 |
| 3/13 | capitalised ordinary-word names: exact spelling, capitalised, not sentence-initial | §3.3 class *ordinary* |
| 16 | lower-case ordinary-word aliases never entry-link; noun rule instead | §3.3 class *ordinary-lower* |
| 17 | ① real-word names mid-sentence only ② lower-case invented names anywhere ③ number aliases ≥ 3 digits ④ number words, `time`, `light` plain ⑤ verb look-alike bg only ⑥ `маглев` follows tagger ⑦ own names plain ⑧ own-name parts normal | §3.3 classes 2, 4, 5, 7; §3.4 steps 2a, 5–7; §3.5 |
| 4 | shared names → search | §3.4 step 2 |
| 5 | pronouns, numbers, time/unit words plain; numbers inside names fine | §3.3 dropped/number, §3.4 3.1–3.2 |
| 6/14 | castes Ал/Ка/Та/Ву linked, capitalised standalone `Та` always, lower-case `та` never | §3.3 *two-letter* |
| 7/15 | adjectives plain unless name-derived or part of an entry match | §3.4 step 4 |
| 8 | participles plain | §3.4 3.4 (`VerbForm=Part`) |
| 9 | apostrophe variants and Latin look-alikes = same name | §2.4, §3.1 |
| 10 | known entry → `/entry/<slug>`, else search; no self links | §3.4 step 2 |
| 12 | English N = 2 | §3.4 3.5 |

### 3.8 Data loading and server-side caching

`src/lib/data/word-links.ts` (typed data access, optional `db` last argument):
- `getLinkingFingerprint(db)`: one query
  `SELECT (SELECT count(*) FROM public.entities) AS n, (SELECT max(updated_at) FROM public.entities) AS u,
  (SELECT built_at FROM public.tag_lexicon WHERE lang='*' AND kind='meta' AND term='build') AS b`
  (`updated_at` changes on every entity update via the trigger; count catches deletes; `b` changes on every tag
  run).
- `listNameSources(db)`: `id, slug, name, aliases` of all entities + `entity_text_tags` rows with
  `field = 'name' OR field LIKE 'alias:%'` (~25 KB + ~60 KB).
- `loadLexicon(db)`: all `tag_lexicon` rows (≈15k, ≈1 MB) → `Map`s.
- `getEntryTags(entityId, db)`: rows of one entity (typ. 5 KB, max ~100 KB).

`src/lib/linking/context.ts`: module-level cache `{ fingerprint, index, lexicon }` with a single in-flight
promise (no stampede); **the in-flight promise is cleared when it rejects**, so a failed load is retried on the
next request instead of being cached. Every entry request runs the fingerprint query (in parallel with
`getEntityBySlug`); if it equals the cached one, the cached index/lexicon are reused; otherwise both are reloaded
and the index rebuilt (~2 ms CPU). The whole lexicon (≈1 MB) is kept rather than per-page term queries, because
it is reused by every page of a warm instance; the cost of a reload (cold start, or the first view after any
website edit or tag run) is measured in V4 with a stated target (≤ 600 ms extra server time on the reload
request).

**Failure rule:** `getEntryLinks` catches any error of the linking path (fingerprint, loaders, linker), logs it
with `console.error` (no secrets; the DB URL is never in the message), and returns all-plain segments for every
field (`usedFallback: true`). An entry page never fails because of linking; a unit test injects a failing loader.

**Server-only boundary:** the `server-only` package is not installed and no new dependency is added. `context.ts`
is imported only from `src/app/entry/[slug]/page.tsx` (it uses `getDb()`, which cannot run in the browser, and
`InteractiveText`/`EntryView` are server components). `word-links.ts` stays importable by tsx scripts
(`linking-eval.ts`), like the other modules of `src/lib/data/`. A repo-guard test (Step 1) asserts that no file
with `'use client'` imports `src/lib/linking/context` or `src/lib/data/word-links`. This invalidates correctly for website writes **and** for PC-side `npm run import` / `npm run tag`
(which cannot call `revalidateTag`). `'use cache'` is not used: it needs `cacheComponents` and tag revalidation
from the PC is impossible (`node_modules/next/dist/docs/01-app/03-api-reference/01-directives/use-cache.md`).
Per request: `cache()` from React wraps `getEntryLinks(entity)`.

`getEntryLinks(entity)` (server) returns `{ summary, body, attributes: Record<key, Segment[]>, usedFallback }`.

### 3.9 Components

- `src/app/entry/[slug]/page.tsx`: loads entity + login state + linking context in parallel, then
  `getEntryLinks`; passes `links` to `EntryView`.
- `EntryView.tsx` / `AttributeTable.tsx`: take `Segment[]` instead of raw text for summary, body and attribute
  values; `entryName` props removed. When `canEdit && usedFallback`, the footer shows
  `Word links are approximate: this entry changed since the last tagging (npm run tag -- --changed).`
  A unit test (`EntryView.test.tsx`, using the existing `src/components/import/test-scss-stub` like
  `EntryForm.test.tsx`) renders `EntryView` with `react-dom/server` `renderToStaticMarkup` for
  `canEdit && usedFallback`, `canEdit && !usedFallback` and `!canEdit && usedFallback`; only the first shows the
  note.
- `InteractiveText.tsx`: renders segments: plain → text; `entry` → `<Link prefetch={false}
  className={styles.entryLink}>`; `search` → `<Link prefetch={false} className={styles.searchLink}>`.
- `interactive-text.ts`: keeps `humanizeKey`; `STOP_WORDS`, `isWordInteractive`, `tokenizeInteractive`,
  `WORD_PATTERN`, `wordSearchHref` are removed (tests rewritten; `search-eval`/others do not import them —
  verify with grep in Step 2).

### 3.10 Visual treatment (`EntryView.module.scss`; tokens and mixins only, no `@media`)

```scss
// A word that is an entry: reads as text with a quiet solid underline in the dim accent.
.entryLink {
  @include focus-ring;
  color: inherit;
  text-decoration: underline solid var(--c-phosphor-dim);
  text-decoration-thickness: 1px;
  text-underline-offset: 0.2em;
  @include hover { &:hover { color: var(--accent); text-decoration-color: var(--accent); } }
}
// A word that searches: fainter dotted underline (calmer than today's --c-line-strong).
.searchLink {
  @include focus-ring;
  color: inherit;
  text-decoration: underline dotted var(--c-line);
  text-decoration-thickness: 1px;
  text-underline-offset: 0.25em;
  @include hover { &:hover { color: var(--accent); text-decoration: underline solid var(--accent); } }
}
.linkNote { margin: 0; color: var(--c-text-faint); font-size: var(--fs-xs); }
```

`.word` is removed. Links stay distinguishable from text without colour (underline), keyboard focus uses the
existing ring. If `--c-line` dotted turns out invisible on `--c-hull` at 390 px (V4), use `--c-line-strong` at
0.6 opacity via `color-mix` — decided in V4, not now.

---

## 4. Existing bugs fixed (from `01-investigation-code-data.md` §1)

| Bug | Fix | Test (in `link.test.ts` / `tokenize.test.ts`) |
|---|---|---|
| U+2018 (and ʼ, `, ´) split words: `К‘саро` → `саро` linked | word pattern §2.4 with `APOSTROPHES` | `К‘саро`, `Гин‘Срак`, `Ипаг‘ Тангол`, `X’aro`, `K’саро` (Latin K) are one token and link to their entries |
| own-name check only for one-word names | self check on the matched entity (whole span), aliases included | "X'aro is equipped with 2 rail cannons" viewed on Rail cannon → `rail cannons` plain; "Inertia wave emitter" not split |
| ≤ 3-letter names/nouns dropped | no length filter; two-letter/short classes | `Ог`, `Тор`, `ЛЕЦ`, `Ка`, `Та` link; `сън`, `мъж` follow the noun rule |
| numbers linked | rule 3.1; numbers only inside matched names | `0172` in "Система 0172" (other entry) links as part of the name; `12`, `1-ва`, `0.000000008` plain |
| Addendum marker linked | masking §2.4 | `[Addendum · unknown]` (any file name) renders as one plain run |
| `normKey` vs tokenizer apostrophes disagree | shared `APOSTROPHES` | `merge.test.ts` unchanged; tokenizer test iterates `APOSTROPHES` |

---

## 5. README and CLAUDE.md; verify:cleanup

**README.md** (stream C):
- Scripts table: `npm run tag [-- --changed | --all | --entry <slug> …] [--dry-run] [--sample <n>] [--status]`,
  `npm run linking:eval`.
- New section **Word links**: what is linked (rules in plain words, examples), entry vs search link look, the
  tagger setup (`powershell -ExecutionPolicy Bypass -File tools/tagger/setup.ps1`, footprint, offline after
  setup), "after editing entries on the website run `npm run tag -- --changed`", fallback behaviour, how to retune
  `N_BG`/`N_EN` (code constants, no re-tag), how to remove the feature (owner-only SQL of §1.4.6).
- Import workflow: step 4 notes that the import tags what it wrote (`--no-tag` to skip; warning if the tagger is
  missing).
- Search section: "Clicking a word in an entry searches for it" → "Linked words in an entry open the entry or a
  search".

**CLAUDE.md** (stream C):
- Database rules: the app's tables become `entities`, `entity_relations`, `import_sources`, `auth_throttle`,
  `entity_text_tags`, `tag_lexicon`; tag tables are written only by `npm run tag` (and the import's tagging step);
  `--dry-run` before any change to the tagger on production.
- Where things live: `src/lib/linking/` (tokenizer, linker, name index — pure), `src/lib/data/word-links.ts`,
  `scripts/lib/tagger/`, `tools/tagger/` (Python; `.venv/` and `models/` never committed).
- A rule: changing `tokenize.ts` requires bumping `TOKENIZER_VERSION` (stored rows become stale → fallback until
  re-tag).

**verify:cleanup** (stream C): marked entities are deleted as today; their tag rows go by `ON DELETE CASCADE`.
After deleting, the script prints `Run "npm run tag -- --changed" to rebuild the word lexicon.` when any entity
was removed. Verification never writes `tag_lexicon` rows by hand. The snapshot/compare of `entities` and
`entity_relations` is unchanged (tag tables are checked with `npm run tag -- --status` checksums instead).

---

## 6. Workstreams

### Step 1 — sequential (one agent), after checkpoint-2 approval

Owns (creates or edits):
`src/lib/db/schema.ts`, `drizzle/0003_word_linking.sql`, `drizzle/meta/*` (generated), `drizzle.config.ts`,
`scripts/lib/migration-guard.ts`, `scripts/lib/migration-guard.test.ts`, `scripts/db-migrate.ts`,
`src/lib/linking/types.ts` (StoredTokensV1, UPOS codes, Segment, LexiconRow, Lexicon, NameIndex type, TagOptions,
TagReport, TaggerUnavailableError), `src/lib/linking/normalize.ts` (+test), `src/lib/linking/tokenize.ts`
(+test, complete — both streams depend on it), `src/lib/linking/codec.ts` (+test: encode/decode/validate
StoredTokensV1; **`toLexicon(rows: LexiconRow[]): Lexicon`** complete — the row-to-Map conversion used by both
stream A's `report.ts` and stream B's `context.ts`), `src/lib/linking/fields.ts` (+test: `listFields(entity)`),
`src/lib/linking/config.ts` (with `ORDINARY_VOCAB_RANK = { bg: 0, en: 0 }` placeholders),
`src/lib/linking/fixtures/owner-example.ts`, `src/lib/linking/fixtures/eval-set.ts` (§7 verbatim),
**stubs** `src/lib/linking/link.ts` (`linkText` returning one plain segment), `src/lib/linking/name-index.ts`
(`buildNameIndex` returning an empty index), `src/lib/linking/lexicon.ts` (`buildLexicon` returning `[]`),
`scripts/lib/tagger/run-tagging.ts` (`runTagging` throwing `TaggerUnavailableError`), `scripts/tag.ts` and
`scripts/linking-eval.ts` (print "not implemented", exit 1), `package.json` (scripts `tag`, `linking:eval`),
`.gitignore`, `eslint.config.mjs`, `tests/repo-guards.test.ts` (tagger ignore lines, `tools/tagger` walk, no
`'use client'` file imports `linking/context` or `data/word-links`), `src/lib/import/merge.ts` (normKey uses
`APOSTROPHES`).
Also: applies the migration to production (§1.4), records V4 baselines (§8 V4 step 1) and commits.

Acceptance:
```sh
npm run db:generate -- --name word_linking && npm run db:check && npm run db:generate   # last: "No schema changes"
node --import tsx --test scripts/lib/migration-guard.test.ts src/lib/linking/*.test.ts src/lib/import/merge.test.ts
npm run db:backup && npm run db:migrate -- --dry-run && npm run db:migrate
npm run db:verify-legacy
npm run typecheck && npm run lint && npm test && npm run build
```

### Step 2 — three parallel streams (disjoint files; no git commands that change the tree)

**A. Tagger tool** — owns `tools/tagger/**` (tracked files), `scripts/tag.ts`, `scripts/lib/tagger/**`
(replaces the stub), `src/lib/linking/lexicon.ts` (+`lexicon.test.ts`). Runs `setup.ps1` (installation approved
by checkpoint 1 + this checkpoint). Reads but does not edit `tokenize.ts`/`types.ts`/`codec.ts` (a needed change
goes to the orchestrator).
Acceptance:
```powershell
powershell -ExecutionPolicy Bypass -File tools/tagger/setup.ps1
tools\tagger\.venv\Scripts\python -I -X utf8 tools\tagger\worker.py --selftest --models tools\tagger\models   # exit 0: one result per token for don't / ship's / X'aro / Ипаг'Тангол
tools\tagger\.venv\Scripts\python -c "import torch; assert '+cpu' in torch.__version__ and not torch.cuda.is_available()"
git check-ignore tools/tagger/.venv tools/tagger/models
npm run tag -- --help
npm run tag -- --entry record-19 --dry-run --sample 1     # prints tags of the owner's sentence, writes nothing
npm run tag -- --status
node --import tsx --test "scripts/lib/tagger/*.test.ts" src/lib/linking/lexicon.test.ts
```
Plus: the ranks of both sanity lists (§3.3), the chosen method and `ORDINARY_VOCAB_RANK = { bg, en }` reported
to the orchestrator (the constants live in `config.ts`, set in Step 3 by the orchestrator). If neither method
separates both lists, stream A stops and reports. `lexicon.test.ts` covers: terms > 200 characters skipped and
counted; stale rows with matching `n` included, others excluded.

**B. Rendering** — owns `src/lib/linking/{link,name-index,stem,rules,context}.ts` (+tests),
`src/lib/data/word-links.ts` (+test of SQL shape where feasible), `src/components/entry/{InteractiveText.tsx,
EntryView.tsx, EntryView.test.tsx, AttributeTable.tsx, EntryView.module.scss, interactive-text.ts,
interactive-text.test.ts}`, `src/app/entry/[slug]/page.tsx`, `scripts/linking-eval.ts`.
Tests: owner example with hand-written predicted tags (§0 outcome exactly, `крила` plain via a lexicon fixture
with `verb_seen`), every row of §3.7, §4 table, the class order of §3.3 (`Мал`, `Тор` with a given rank table;
`детето` never an entry link on another page and plain on Л‘Амалах's page), step 2a (`Thrusters` sentence-initial
on Thrusters → plain; `Propulsion` on Fusion drive → plain), overlapping names (`селището Грон` beats `Грон`),
shared names (fixture), name-derived adjectives incl. `електрически` plain, join invariant on 1,000 random slices
of fixture texts, fallback with empty lexicon, fallback with lexicon, stale-row detection (`k`/`n` mismatch),
linking failure → all-plain segments, rejected in-flight promise cleared, `EntryView` fallback note.
Acceptance:
```sh
node --import tsx --test "src/lib/linking/*.test.ts" src/components/entry/interactive-text.test.ts src/components/entry/EntryView.test.tsx
npm run typecheck && npm run lint
```

**C. Import + edit integration + docs** — owns `scripts/import.ts`, `src/lib/import/args.ts` (+ its test),
`scripts/verify-cleanup.ts`, `README.md`, `CLAUDE.md`. Calls only the `runTagging` signature from Step 1.
Acceptance:
```sh
node --import tsx --test src/lib/import/args.test.ts
npm run import -- --help          # shows --no-tag
npm run typecheck && npm run lint
```

### Step 3 — sequential integration (orchestrator or one agent)

1. Set `ORDINARY_VOCAB_RANK = { bg, en }` (and the method) from stream A's report; wire `report.ts` to the real
   `linkText`/`buildNameIndex`.
2. Gate: `npm run typecheck && npm run lint && npm test && npm run build`.
3. Owner checkpoint 3: `npm run tag -- --all --dry-run --sample 20` (tags all 448 in memory, builds the lexicon,
   writes nothing; prints the sample report and timings). Confirm with `npm run tag -- --status` that the
   checksums are unchanged (still empty tables). Present the output (in the session, not committed — it quotes
   entry text) with the measured duration.
4. After approval: `npm run verify:cleanup -- --snapshot` → `npm run tag -- --all` → `npm run tag -- --status`
   (0 stale/missing) → `npm run verify:cleanup -- --compare` (entities/relations equal) →
   `npm run db:verify-legacy` → `npm run linking:eval` → record counts, durations, scores in
   `04-execution-log.md`; commit.

---

## 7. Evaluation set

Fixed in `src/lib/linking/fixtures/eval-set.ts` as
`{ id, lang, view: <slug of the entry being viewed>, sentence: <exact substring of a field>, word, label }`
with `label` = `entry:<slug>` | `search` | `plain`. `npm run linking:eval` (read-only) loads the live entities,
tags, lexicon and index, renders the field containing `sentence`, and locates `word` **case-sensitively on
word-token boundaries** (the first word-token sequence of the sentence whose surfaces equal `word`'s tokens; so
`FTL` never hits the earlier `ftl`), then compares. A multi-word `word` must be one linked span. In the fixture,
`sentence` is stored **exactly as in the field**: the decorative `„`, `"` and `…` shown in the tables below are
display only and are not part of the fixture strings (all sentences were verified as exact substrings by the
reviewer once these are removed). Sentences are single sentences from entries already on the public site; the
long row 38–45 sentence is trimmed in the fixture to the clause „На 7 светлинни години екипажът намира дамортски
ускорител в ненаселена система с червен свръхгигант с диаметър 2 милиарда километра“ plus the separate clause „и
изпечени планети около него“ (both exact substrings).

**Targets:** owner example 24/24 (fixed case, also a unit test with predicted tags); per language, each class
(entry, search, plain) ≥ 90 % correct; reported also as precision/recall of "linked" (entry+search) per
language. All labels follow the owner's decisions 1–18; none is open. `маглев` (decision 17⑥: follows the tagger)
is reported but not scored. N and `ORDINARY_VOCAB_RANK` may be retuned only to the extent the owner's labels
require.

### 7.0 Fixed case — the owner's example (view `record-19`)

`Съобщението` search · `гласи` plain · `Сигналът` search · `дойде` plain · `Започва` plain · `процедурата` plain
(DF 2) · `по` plain · `пробуждане` search (DF 3) · `на` plain · `детето` search (decision 16) · `Утробата` plain (lemma DF 2; decision 20) ·
`ще` plain · `стане` plain · `люлка` plain (DF 2) · `а` plain · `люлката` plain · `крила` plain (verb look-alike) ·
`Бездната` search (sentence-initial ordinary-word name) · `трепери` plain · `когато` plain · `срещне` plain ·
`погледа` search (DF 5) · `му` plain · (`ще` second) plain.

### 7.1 Bulgarian (88 words; 89 before decision 21 merged `1-ва ЛЕЦ`)

| # | view | sentence | word → label |
|---|---|---|---|
| 1–5 | record-19 | „Съобщението, което Ка-Рекаду превежда с помощта на Року 44.1." | `Ка-Рекаду` entry:character-102 · `което` plain · `превежда` plain · `помощта` search · `Року 44.1` entry:44 |
| 6–10 | character-82 | „Има ласутски имплант, който подсилва ефекта на стероидите." | `ласутски` search (name-derived: Ласут) · `имплант` search · `подсилва` plain · `ефекта` search · `стероидите` plain (DF 2) |
| 11–13 | character-82 | „Кожата му е аматска и регенерира." | `Кожата` search · `аматска` search (Амат) · `регенерира` plain |
| 14–18 | character-82 | „Носи бели очила и яке на секции с ярко жълти копчета." | `бели` plain · `очила` search (DF 4) · `яке` plain (DF 2) · `жълти` plain · `копчета` plain (DF 2) |
| 19–25 | creature-5 | „Алаби е чувал истории за растения в гората около 1-ва ЛЕЦ, които се движат и се хранят с едри бозайници." | `Алаби` entry:character-7 · `чувал` plain · `истории` search · `гората` search · `1-ва ЛЕЦ` entry:1 (exact entry name, decision 21) · `бозайници` search (DF 4) |
| 26–29 | creature-5 | „Може да има оцелели, прикрити в подземни структури." | `оцелели` plain (participle) · `прикрити` plain · `подземни` plain · `структури` search (DF 5) |
| 30–33 | creature-5 | „Според К‘саро част от планетата има завишена маса…" | `К‘саро` entry:other · `планетата` search (lower-case ordinary word, decision 16) · `завишена` plain · `маса` search |
| 34–37 | 0172 | „Има две жълти звезди, 12 скалисти планети и 3 газови гиганта." | `две` plain · `звезди` search · `скалисти` plain · `гиганта` search |
| 38–45 | location-42 | „На 7 светлинни години екипажът намира дамортски ускорител в ненаселена система с червен свръхгигант с диаметър 2 милиарда километра и изпечени планети около него." | `години` plain · `екипажът` search · `намира` plain · `дамортски ускорител` entry:technology-4 · `свръхгигант` search (DF 5) · `диаметър` plain (DF 2) · `километра` plain · `изпечени` plain |
| 46–47 | location-42 | „Олкор дава координатите му." | `Олкор` entry:olkor · `координатите` search |
| 48–51 | character-18 | „Той приветства цивилизацията от името на галактическата империя Дамортия…" | `приветства` plain · `цивилизацията` search · `името` search · `галактическата империя Дамортия` entry:location-9 |
| 52–54 | character-18 | „Той казва, че дамортите са само една от фракциите в галактиката…" | `дамортите` entry:faction-10 (17②) · `фракциите` search · `галактиката` search |
| 55–58 | character-30 | „Вандър я излъгва, че под земята има съкровища, хваща я в капан…" | `Вандър` entry:character-29 · `излъгва` plain · `съкровища` plain (DF 2) · `капан` search (DF 5) |
| 59–60 | technology-14 | „Жителите на Ог все още не са успели да създадат пилона." | `Ог` entry:location-39 · `успели` plain |
| 61–63 | location-49 | „…мръсните тайни на някой Ка или Ал могат да те издигнат много." | `тайни` search (DF 6) · `Ка` entry:record-15 · `Ал` entry:record-15 |
| 64–67 | location-49 | „Бездомните Та живеят около изпускащите топлина тръби." | `Та` entry:record-15 · `Бездомните` plain (DF 2) · `топлина` search · `тръби` search |
| 68–71 | character-80 | „За да прекоси 3100 километра, се е крила по маглев станциите под ледниците в продължение на дни." | `крила` plain (verb) · `станциите` search · `ледниците` plain (DF 2) · `дни` plain |
| 72–74 | core | „Резервът от коднинг на К‘саро е нисък." | `Резервът` search · `коднинг` entry:technology (17②) · `нисък` plain |
| 75–76 | yaraslav | „Гласът на К‘саро съобщава…" | `Гласът` search (sentence-initial ordinary name) · `съобщава` plain |
| 77–81 | character-27 | „Калдър е един от боговете близнаци, създатели на света, и носи студа." | `Калдър` plain (self) · `боговете` search · `близнаци` search (DF 5) · `света` search (lower-case ordinary word; the alias `Света` of Сонмри is capitalised, decision 13) · `студа` plain (verb look-alike, decision 22) |
| 82–83 | character-33 | „Като малка се удавя, сърцето й спира и не диша." | `сърцето` search (lower-case ordinary alias of Бялото сърце, decision 16) · `удавя` plain |
| 84–86 | faction-23 | „После тя и зоната около нея стават перфектно черни…" | `тя` plain · `зоната` search · `нея` plain |
| 87 | olkor | „Пита ги какво мислят за дамортите и дисеанците…" | `дисеанците` entry:faction-23 (17②) |
| 88–89 | thrusters | „Тръстерите са активни след зареждане на коднинг и имат dial от 0 до 99/100%." | `Тръстерите` plain (self: alias `тръстери`) · `активни` plain |

(88 scored Bulgarian words; `маглев` in row 68–71 is reported, not scored — decision 17⑥.)

### 7.2 English (52 words)

| # | view | sentence | word → label |
|---|---|---|---|
| 1–7 | thrusters | "Thrusters can be active for up to 12 billion years (0.000000008% energy per year) before energy reserves are depleted." | `Thrusters` plain (self, step 2a) · `active` plain · `billion` plain (17④) · `years` plain · `energy` search · `reserves` search · `depleted` plain |
| 8–11 | thrusters | "Activation of the system takes 1 ns." | `Activation` search (DF 3) · `system` search · `takes` plain · `ns` plain |
| 12–16 | thrusters | "Evasive and tactical maneuvers are done automatically unless specifically ordered not to." | `Evasive` plain · `tactical` plain · `maneuvers` plain (DF 1) · `automatically` plain · `ordered` plain |
| 17–18 | thrusters | "Automation reaction time is 12 ps." | `Automation` plain (DF 1) · `reaction` plain (DF 1) · `time` plain (17④) |
| 19–23 | rail-cannon | "X'aro is equipped with 2 rail cannons positioned on each side of the ship." | `X'aro` entry:other · `equipped` plain · `rail cannons` plain (self) · `side` plain (DF 1) · `ship` search |
| 24–27 | inertia-wave-emitter | "Effective range is 1 light second (300 000 km)." | `Effective` plain · `range` search · `light` plain (17④) · `second` plain · `km` plain |
| 28–32 | inertia-wave-emitter | "Wave travels at ~C. Effect radius is 1000 km." | `Wave` search (DF 2) · `travels` plain · `C` plain · `Effect` search · `radius` search |
| 33–34 | fusion-drive | "Propulsion system, Offline." | `Propulsion` plain (own alias, shared; step 2a, 17⑦) · `Offline` plain |
| 35–40 | warp-drone-matrix | "The drones can detect waves and matter at light speed and then travel back to the ship at ftl speeds alerting it to incoming objects allowing FTL evasion." | `drones` plain (DF 1) · `matter` plain (DF 1) · `speed` search (DF 2) · `travel` plain (verb) · `FTL` entry:warp · `objects` plain |
| 41–43 | ereshkigal | "Ereshkigal is the queen of the Other world and leader of the annunaki." | `Ereshkigal` plain (own name, shared with Конникът; 17⑦) · `queen` plain · `leader` plain |
| 44–46 | strong-cat | "The cat is strong. Mari thinks so" | `cat` plain · `strong` plain · `Mari` search (PROPN) |
| 47–49 | ir-htelekmari | "Privileged crew." / "Expertise: Infiltration and Intelligence Gathering." | `crew` search · `Privileged` plain · `Expertise` search |
| 50 | thrusters | „…и имат dial от 0 до 99/100%." | `dial` plain (Latin, DF 1) |

There is no real sentence where a shared name appears outside its own entries (Ereshkigal is written
`Ерешкигал` in Bulgarian entries), so "shared → search" is covered by a unit test fixture only.

---

## 8. Verification plan (Phase 5)

Shared setup: the orchestrator starts one dev server (`npm run dev`) for V2/V4 browser checks; V1's build runs
in a separate clone.

**V1 Build**
```sh
# Git Bash; the clone lives outside the working tree so the dev server is not disturbed
git clone --local /d/React/xaro "$TEMP/xaro-v1" && cd "$TEMP/xaro-v1" && git checkout word-linking
cp /d/React/xaro/.env .env    # needed by build-time data access; never committed (ignored)
npm ci && npm run typecheck && npm run lint && npm test && npm run build     # all exit 0
git ls-files tools/tagger            # exactly: requirements.lock.txt requirements.txt setup.ps1 worker.py
git ls-files | grep -Ei "\.venv|tools/tagger/models|\.pt$|\.zip$"   # empty
git check-ignore -v tools/tagger/.venv tools/tagger/models          # both ignored (in the main tree)
git status --porcelain              # the campaign log untracked, never staged
```

**V2 Linking quality**
- `npm run linking:eval` → per language, per class accuracy; precision/recall of linked words; owner example
  24/24 with the exact rendered spans; print what happened to `крила` (UPOS in 255/516, `verb_seen` of the form,
  rule that decided).
- Browser (dev server), read the rendered links with `read_page`/`get_page_text`: 10 random Bulgarian entries
  (seeded list printed by the verifier) and 5 English (`thrusters`, `rail-cannon`, `inertia-wave-emitter`,
  `warp-drone-matrix`, `ereshkigal`): every entry link's target page is the entity named; no link to the page's
  own slug (`document.querySelectorAll('a[href="/entry/<slug>"]')` inside `article` empty); verbs/function words
  not linked; `[Addendum · …]` unlinked.
- Read-only SQL: no `entry` link to self is possible by construction; additionally
  `SELECT count(*) FROM entity_text_tags t LEFT JOIN entities e ON e.id = t.entity_id WHERE e.id IS NULL` = 0.

**V3 Data safety**
- Legacy: `npm run db:verify-legacy` and `npm run db:verify-legacy -- --drift` clean (checksums vs `backups/`).
- Entities unchanged: `npm run verify:cleanup -- --snapshot` before the full tag, `-- --compare` after → equal.
- `--dry-run` writes nothing: `npm run tag -- --status` (prints
  `count, md5(string_agg(entity_id||'|'||field||'|'||text_hash||'|'||tagger||'|'||lang||'|'||tokens::text, E'\n' ORDER BY entity_id, field))`
  for `entity_text_tags` and the same over `lang,kind,term,upos,lemma,n_tokens,n_entries,verb_seen,lower_seen,participle`
  for `tag_lexicon` excluding `kind='meta'`) → `npm run tag -- --all --dry-run` → `--status` again: identical,
  and the `meta` row's `built_at` unchanged.
- Idempotent: `npm run tag -- --all` twice; second run reports 0 inserted / 0 updated / 0 deleted; checksums
  equal (lexicon rebuilt to identical content).
- Scope independence (batch unit = field): `npm run tag -- --entry other` then `npm run tag -- --all` → the
  second run reports 0 updated rows and the checksums are unchanged (К‘саро's rows do not depend on what else was
  in the run).
- Import path: `npm run verify:cleanup -- --snapshot`; `IMPORT_STUB_FILE=<stub json with a ZZ-VERIFY entity>`
  `npm run import -- zz-verify-wordlinks.txt` → import output shows the tagging step and its counts;
  `npm run tag -- --status` 0 stale; then rename `.venv` temporarily (`tools/tagger/.venv` → `.venv-off`), import a
  second `zz-verify-…` file → WARNING printed, exit code 0, entity saved; restore `.venv`; `npm run verify:cleanup`
  → marked rows gone (tags cascaded), `npm run tag -- --changed` rebuilds the lexicon, `-- --compare` equal,
  `--status` checksums equal to the values before the verification.
- Website edit staleness, **agent part** (no login needed): while the `ZZ-VERIFY` entity from the import step
  still exists, a temporary script in `.tmp-v3/` (deleted afterwards) calls `updateEntity` from
  `src/lib/data/entities.ts` to append one sentence to its body (exactly what `PUT /api/entries/<id>` does) →
  `npm run tag -- --status` reports exactly 1 stale field → the anonymous page `/entry/<its slug>` renders with
  sane fallback links (entity names linked, verbs plain, no error) → `npm run tag -- --changed` → `--status` 0
  stale; then the cleanup above.
- **Logged-in note**: covered by the `EntryView.test.tsx` unit test (§3.9); the owner may additionally check it in
  the browser while logged in. Agents never enter the owner's password.

**V4 UX**
- Step 1 baseline (before rendering changes, production build `npm run build && npm start -- -p 3100` in the V1
  clone of `main`, so it does not collide with the dev server on 3000): for `/entry/other` (largest),
  `/entry/record-19`, `/entry/thrusters`:
  `curl -s -o /dev/null -w "%{size_download} %{time_starttransfer} %{time_total}\n" http://localhost:3100/entry/…`
  × 5 (median) and the count of `<a ` inside `article`. Same after, on `word-linking` (port 3100). Pass: bytes and
  median TTFB (warm) not worse by > 10 % (link count expected to drop sharply).
- **Cold/reload measurement** (S4): restart `npm start -- -p 3100`, then time the first request to `/entry/other`
  (cold: name index + whole lexicon loaded); then run `npm run tag -- --entry thrusters` (changes the fingerprint)
  and time the next request again (reload). Pass: each is at most 600 ms slower than the warm median of the same
  page; report the numbers. If it fails, switch `loadLexicon` to per-page terms (`WHERE (lang, kind, term) IN …`)
  and measure again.
- Screenshots at 1440×900, 844×390, 390×844 of `record-19`, `other`, `thrusters`: entry links and search links
  distinguishable from each other and from text, calmer than the dotted `--c-line-strong` of today (compare with
  baseline screenshots), no layout shift, long words wrap (`overflow-wrap: anywhere` kept).
- Keyboard: Tab through the first 10 links of `record-19`: visible focus ring on both link kinds, order follows
  text; Enter opens the target.

---

## 9. Risks specific to this plan

1. **Vocabulary rank as the ordinary-word test** is unverified (pretrain vocab order). Mitigation: per-language
   sanity lists + documented fallback (§3.3), decided in Step 2 with evidence; neither passing = stop.
2. **Tagger behaviour on this text** (sentence-initial invented names, `Та`, Latin words) — castes and
   distinctive names do not depend on UPOS; measured in checkpoint 3 and V2.
3. **Verb look-alike rule is corpus-wide**: a new entry using a noun form as a verb unlinks it everywhere. The
   `--sample` report and `linking:eval` show the count of noun forms affected (`verb_seen` among NOUN-majority
   forms) after the first tag.
4. **Fingerprint query** adds one small round trip per entry view; `max(updated_at)` scans 448 rows (no index,
   deliberately not altering `entities`). Measured in V4; if it matters, an index on `entities(updated_at)` is a
   later, separately approved migration.
5. **Tokenizer drift** between tag time and render time → stale rows. Guarded by `TOKENIZER_VERSION` + `n` check;
   both fall back safely.
6. **Production tables are filled before the deploy.** The full tag writes `entity_text_tags`/`tag_lexicon` on
   production while the live site still runs the old code. Harmless: the old code never reads these tables; the
   new linking appears only when the owner deploys the branch.
7. **Decision 16 lowers entry-link recall** for the 112 lower-case single-word aliases (most are ordinary words:
   `централата`, `ускорителя`, `селото`, `мост`): they become search links or plain, by the owner's choice.

---

## 10. Questions for the owner — all answered (round 3)

| Former question | Owner answer | Where applied |
|---|---|---|
| Q1 `детето` and the other lower-case ordinary-word aliases | Never a direct entry link; noun rule instead (decision 16) | §3.3 class 4, §7.0, §7.1 rows 30–33, 77–83 |
| Q2 real-word names (`Огледи`, `Тор`, `Вара`) | Entry link only when capitalised mid-sentence (17①) | §3.3 class 5 |
| Q3 lower-case invented names (`дамортите`, `коднинг`, `дисеанците`) | Entry link anywhere (17②) | §3.3 class 7, §7.1 rows 52, 72, 87 |
| Q4 number aliases | Entry only with ≥ 3 digits; never `3-те` (17③) | §3.3 class 2 |
| Q5/Q6 number words, English `time`/`light` | Plain (17④) | §3.5, §7.2 rows 1, 17–18, 24–27 |
| Q7 verb look-alike in English | Bulgarian only (17⑤) | §3.4 rules 3.5 and 6 |
| Q8 `маглев` | Follows the tagger (17⑥); not scored | §3.4 rule 7, §7.1 |
| Q9 shared name on its own entry | Plain (17⑦) | §3.4 steps 2 and 2a |
| Q10 own-name parts | Normal noun rule (17⑧) | §3.4 rule 5 |
| English `mwt` | Included, one result per token asserted (decision 18) | §0, §2.2, §2.3 |

No open questions remain.

---

## Revision log (one revision after `03-plan-review.md` and owner decisions 16–19)

| Item | Change |
|---|---|
| Owner 16 (and review B1) | The reviewer proposed linking lower-case aliases exactly (decision 3); the owner chose otherwise. New class 4 *ordinary-lower*: lower-case ordinary-word single-word aliases never entry-link and follow the noun rule. §0 example, §7.0 `детето`, §7.1 `сърцето`/`планетата`/`света` labelled accordingly, without † |
| Owner 17 | Q2–Q10 defaults written into §3.3–§3.5 and §7; all † removed; §10 turned into an answer table; `time`, `light` added to the English unit list and as scored rows (EN 50 → 52 words) |
| Owner 18 / S1 | `mwt` shown as the approved deviation (§0 table, §2.2); `--selftest` asserts one result per token for `don't`, `ship's`, `X'aro`, `Ипаг'Тангол` |
| Owner 19 | §0 marked approved |
| B2 | New step 2a: the entry's own names/aliases match exactly in any case/position and render plain; `ORDINARY_VOCAB_RANK` per language; English sanity lists; tests for `Thrusters`/`Propulsion` |
| B3 | Fallback ordinary test changed to vocabulary membership or (NOUN, lemma ≠ surface, lemma DF ≥ N_BG + 1); the chosen method must pass both sanity lists, else stop and report |
| S2 | `taggerForm` per token (folded, `'`-normalised, no internal space); worker asserts result length per sentence |
| S3 | Worker and setup run `python -I -X utf8`; stderr reconfigured too |
| S4 | In-flight promise cleared on rejection; linking errors → all-plain page, never a 500; `server-only` not added (not installed; no new dependency) — replaced by a repo-guard test; cold/reload measurement with a 600 ms target in V4, per-page lexicon loading as the documented fallback |
| S5 | V3 staleness split: agent edits a `ZZ-VERIFY` entity via `updateEntity`; logged-in note covered by `EntryView.test.tsx` |
| S6 | `toLexicon(rows)` added to Step 1 (`codec.ts`) |
| S7 | Tagger extra tokens = every non-whitespace code point not in a word token or the masked Addendum line; tests for `99/100%`, `~C`, emoji, `№` |
| S8 | Eval lookup case-sensitive on word-token boundaries; fixture sentences stored without decorative quotes/ellipsis; long sentence trimmed |
| S9 | Class order stated explicitly (1–9); `Мал`/`Тор` test |
| S10 | `buildLexicon` skips terms > 200 characters and reports them |
| S11 | Batch unit = one field; V3 check `--entry other` then `--all` |
| S12 | Lexicon built from current-tagger rows incl. stale rows whose `n` still matches; `--changed` recommended |
| N1 | `тон` removed from lemma list; `тона`/`т` only after a number |
| N2 | Repo-guard walk skips `__pycache__/`, explained |
| N3 | Baseline server on port 3100 |
| N4 | `setup.ps1` falls back from `py -3.13` to `python` after a 3.13 check |
| N5 | Lock file written as UTF-8 without BOM |
| N6 | torch default thread count kept |
| N7 | `alias:` prose fixed |
| N8 | `електрически` explicit test |
| N9 | Risk 6 added (tables filled before deploy, harmless) |

**Migration SQL: unchanged** (the review found it valid; no item required a change).
