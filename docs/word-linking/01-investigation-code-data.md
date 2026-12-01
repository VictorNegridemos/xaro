# 01 — Investigation A: current code and data

Phase 1, agent A. Read-only. Production was read in one `BEGIN READ ONLY` transaction (`SELECT` on
`entities` only; no legacy table touched). Analysis ran on a local dump in the agent's scratchpad.

## 1. How a word becomes a link today

### Data flow

```
entities row (Postgres)
  -> getEntityBySlug(slug)                 src/lib/data/entities.ts   (selects summary, body, attributes, name, aliases …)
  -> /entry/[slug]/page.tsx                server component, dynamic (isLoggedIn() reads cookies), cache() per request
  -> <EntryView entity canEdit actions>    src/components/entry/EntryView.tsx   (server)
       summary  -> <InteractiveText text={summary} entryName={name}>
       attrs    -> <AttributeTable attributes entryName={name}> -> <InteractiveText text={value} …> per string value
       body     -> <InteractiveText text={body} entryName={name}>   (inside .body, white-space: pre-line)
  -> InteractiveText.tsx (server)          tokenizeInteractive(text, entryName) -> <Link href prefetch={false} className={styles.word}>
  -> interactive-text.ts (pure)            WORD_PATTERN + isWordInteractive + wordSearchHref -> searchHref({ q: word }) => /search?q=<word>
```

### The rule (`src/components/entry/interactive-text.ts`)

- `WORD_PATTERN = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu` — letters/digits with inner `'`, `’` or `-`.
- `isWordInteractive(word, entryName)`: `word.length > 3`, not in the 51-word English `STOP_WORDS`, and
  `word.toLowerCase() !== entryName.toLowerCase()`.
- Every such word links to `/search?q=<word>` (`searchHref` in `src/lib/search/href.ts`). Nothing links to
  `/entry/<slug>` (`entryHref` exists in the same file and is reusable).
- Output: `TextToken[] = { t, href | null }`; joining every `t` gives the text back (tested).

### Defects found in the current rule (besides "every word is linked")

1. **`‘` (U+2018) is not an inner-word character.** 21 of the 32 apostrophes in names/aliases are `‘`
   (`К‘саро`, `Гин‘Срак`, `Л‘Амалах` …). `К‘саро` tokenises as `К` + `саро`, and `саро` is linked (seen in
   sample 408). `ʼ` (U+02BC) is also missing. `normKey` in `src/lib/import/merge.ts` already strips
   `['‘’ʼ`´]` — the two places disagree.
2. **Self-exclusion only works for one-word names.** It compares a single word to the whole name. 263 of 448
   names are multi-word, so parts of the entry's own name are linked (`inertia`, `wave`, `emitter` on
   "Inertia wave emitter"; `Система` on "Система 0172"; `пилонът` on "Гама темпора пилонът"). Aliases are
   never excluded.
3. **Length filter drops real names and nouns**: entries `Тор` (item), `Ог` (planet), plus `сън`, `мъж`,
   `яке` in samples. 19 names/aliases are ≤ 3 characters.
4. **Numbers are linked** (`0172`, `1000`, `000000008` from "0.000000008%").
5. The stop list is English-only; there is no Bulgarian filtering at all.
6. The import addendum marker `[Addendum · <filename>]` (merge.ts) is rendered as body text, so `Addendum` and
   pieces of the filename are linked.

### Server vs client components

| File | Kind | Note |
|---|---|---|
| `src/app/entry/[slug]/page.tsx` | server, dynamic | loads entity + login state |
| `EntryView.tsx`, `AttributeTable.tsx`, `InteractiveText.tsx`, `RelationList.tsx` | server | no `'use client'`; link HTML is fully server-rendered |
| `BackButton.tsx` | client | unrelated |
| `entry-form/EntryForm.tsx`, `AttributeEditor.tsx`, `DeleteEntryButton.tsx` | client | plain textarea editing, no linking |
| `components/search/ResultItem.tsx` | server | shows `summary` as plain text — not linked, unaffected |

Because the linker runs only in server components, any new data it needs (stored tokens, entity name index)
can be loaded server-side in `page.tsx`/`getEntityBySlug` and never ships to the browser beyond the HTML.
`InteractiveText` is used only by `EntryView` and `AttributeTable`; `EntryView` only by `/entry/[slug]`.

### Tests

`src/components/entry/interactive-text.test.ts` (node:test): stop list size 51, `isWordInteractive`,
href encoding, a tokenisation round-trip whose expected linked list is
`["X'aro", 'drifts', 'semi-organic', 'hull', 'groans']` (will change — `drifts`/`groans` are verbs),
`humanizeKey`. No component test of `InteractiveText`/`EntryView`.

## 2. Where entry text is written (staleness sources for stored tags)

| Writer | Path | Fields written | Runs where |
|---|---|---|---|
| Website create | `EntryForm` -> `POST /api/entries` -> `src/lib/entries/handlers.ts` -> `routes.ts` -> `createEntity` | all editable fields | Vercel |
| Website edit | `PUT /api/entries/[id]` -> `updateEntity` | type, name, aliases, summary, body, attributes | Vercel |
| Website delete | `DELETE /api/entries/[id]` -> `deleteEntity` (relations cascade) | — | Vercel |
| Import | `npm run import` -> `scripts/import.ts` -> `runImport` (`src/lib/import/pipeline.ts`) -> `createImportStore(db).applyImport` (`src/lib/import/write.ts`) -> `createEntity` / `updateEntity` in **one transaction** per source | creates + merges (addenda appended to bodies, aliases unioned, summary/attrs filled) | owner's PC |
| Upload | `POST /api/import` only enqueues `import_sources` text; no entity change | — | Vercel |

Notes for the design:
- `updated_at` is maintained by trigger `entities_set_updated_at` (drizzle/0002_triggers.sql) on **every**
  UPDATE of `entities` — it can serve as a staleness signal (compare with a stored "tagged at" / text hash),
  but writing tags into a column on `entities` would itself bump `updated_at` (and change it as shown on the
  page as "Updated"). A separate table, or a content hash instead of a timestamp, avoids that.
- `search_vector` is a generated column over name/aliases/summary/body/attributes; a new column on `entities`
  is not part of it, so it does not affect search.
- An import also changes other entries' **names/aliases** (alias union), which changes entity matching in
  *every* entry's text — matching against names should therefore happen at render time (or the stored
  result must be name-independent: tokens/lemmas/POS only), otherwise a new alias makes all stored links stale.
- `applyImport` is one transaction; tagging could be a step after it (Python worker), not inside it (the
  transaction must stay short and Claude-free; Python is a separate process).
- `revalidatePath('/', 'layout')` runs after website writes; the entry page is dynamic anyway.
- Entry limits: name ≤ 200, aliases ≤ 30 × 200, summary ≤ 500, body ≤ 100,000, attributes ≤ 40 × 1,000
  chars (`src/lib/entries/limits.ts`).

## 3. Every place a change would touch

| Area | Files |
|---|---|
| Rendering (pure) | `src/components/entry/interactive-text.ts` (+ test) — replace rule, fix apostrophes, entry links |
| Rendering (components) | `InteractiveText.tsx` (new props: stored tokens, entity index, own id), `EntryView.tsx`, `AttributeTable.tsx`, `EntryView.module.scss` (`.word`, maybe a distinct style for entry links) |
| Page/data | `src/app/entry/[slug]/page.tsx`; `src/lib/data/entities.ts` (load stored tags; a name/alias index for matching — `listEntityIndex` already returns id/type/name/aliases but not slug); `src/lib/data/types.ts` (`EntityDetail`) |
| Schema | `src/lib/db/schema.ts` + new migration `drizzle/0003_*.sql` (owner-approved; `npm run db:migrate` allow-list in `scripts/lib/migration-guard.ts` may need the new statement form) |
| Tagging tool (new) | `scripts/tag.ts`, a Python worker (e.g. `tools/tagger/`), `package.json` script `tag`, `.gitignore` (venv, models) |
| Import | `scripts/import.ts` and/or `src/lib/import/pipeline.ts` (call tagging for written entity ids after `applyImport`); `ImportResult` may report it |
| Website edits | `src/lib/entries/routes.ts` / `src/lib/data/entities.ts` `updateEntity`/`createEntity` (mark stale, or rely on hash) |
| Shared helpers | `normKey` in `src/lib/import/merge.ts` (apostrophe set) — keep consistent with the tokeniser |
| Guards/cleanup | `tests/repo-guards.test.ts` (if new tables/paths), `scripts/verify-cleanup.ts` (if new table holds verification rows), README, CLAUDE.md |

## 4. Production data (read-only, 448 entities)

### By type and language (language = dominant script in summary+body)

| type | total | Bulgarian (Cyrillic) | English (Latin) |
|---|---|---|---|
| character | 116 | 115 | 1 |
| location | 77 | 77 | 0 |
| faction | 41 | 41 | 0 |
| item | 40 | 40 | 0 |
| other | 39 | 39 | 0 |
| creature | 36 | 36 | 0 |
| event | 30 | 30 | 0 |
| record | 29 | 24 | 5 |
| technology | 22 | 22 | 0 |
| ship_system | 18 | 12 | 6 |
| **total** | **448** | **436** | **12** |

- 24 entries came from the legacy tables, 424 from imports. All 12 English-dominant entries are legacy except
  `biolab-prison-first-level`.
- **Mixed language is common:** 13 entries have > 20 % of letters in the minority script (e.g. `thrusters`:
  English body + Bulgarian addendum, `warp`, `kal-o-dun`), 159 Bulgarian entries contain Latin words, and
  there are mixed-script tokens such as `warp-а`, `airlock-а`, `RPG-та`, `headset-и`, `brute-force-ва`.
  Language must be decided per sentence or per token, not per entry.

### Size

| | summary+body chars | string attribute chars |
|---|---|---|
| all | 379,899 | 10,182 |
| Bulgarian | 377,680 | 9,811 |
| English | 2,219 | 371 |

- Total text to tag ≈ **390,000 characters** (~64,700 word tokens).
- summary+body length per entry: median 564, p90 1,762, p99 4,435, max 18,356. One entry has an empty body.
- Largest entry: id 103 `К‘саро` (slug `other`), 18,565 chars (body 18,237).
- 8 bodies contain `[Addendum · …]` markers.
- The current rule links ≈ 39,500 of 64,700 word tokens (length > 3 alone; ~61 %).

### Names and aliases

| | count | 1 word | 2 | 3 | 4 | 5 | 6+ | multi-word | with apostrophe |
|---|---|---|---|---|---|---|---|---|---|
| names | 448 | 185 | 81 | 86 | 60 | 25 | 11 | 263 (59 %) | 18 |
| aliases | 374 | 206 | 102 | 48 | 12 | 4 | 2 | 168 (45 %) | 11 |
| all | 822 | 391 | 183 | 134 | 72 | 29 | 13 | 431 (52 %) | 29 |

- 234 entities have aliases (max 8). Scripts: 724 Cyrillic, 90 Latin, 8 other (digits etc.).
- Apostrophe characters in names/aliases: `‘` 21, `’` 7, `'` 4. Same name in several spellings:
  `X'aro` / `X’aro` / `K’саро` (Latin K + Cyrillic) / `К‘саро`; the campaign log also writes `Ксаро`.
  `Ипаг‘Тангол` vs alias `Ипаг‘ Тангол` (space after apostrophe).
- Longest: "Ускорител на частици, задвижен от гама темпора частици" (8 words); many names are descriptive
  phrases ("Втората планета на системата с червеното джудже") that will rarely occur verbatim in text.
- 19 names/aliases ≤ 3 chars: `Kik`, `Тор`, `БЗР`, `Вен`, `Дир`, `Гра`, `Ог`, `Дан`, `Кик`, `Kal`, `FTL`,
  `ЛЕЦ`, `Мал`, **`тя`**, **`нея`**, `Ал`, `Ка`, `Ву`, `Та`.
- **Case-insensitive collisions across entities: 3** — `ereshkigal` (record 15 `ereshkigal` name vs alias of
  character 368 `Конникът`), `propulsion` (8, 9), `weapons` (10, 11). No duplicate names.
- Rough reach (word-bounded, case-insensitive): 324 entities are mentioned verbatim (name or alias) in at least
  one other entry, 9 more only via a crude definite-article/plural stem, 115 not found at all.

## 5. Ten sample bodies (first 300 chars) and current vs wanted links

Full texts are in production; first ~120 chars shown here. "Wanted" = nouns and names per the owner's rule,
my judgement, excluding the entry's own name; uncertain words are under Questions.

| # | id / slug | lang | start of body | linked now | of those nouns | linked non-nouns | wanted | wanted but not linked |
|---|---|---|---|---|---|---|---|---|
| 1 | 9 `thrusters` | en | "Thrusters can be active for up to 12 billion years (0.000000008% energy per year) before energy reserves…" | 22 | 9 | 13 | 9 | 0 |
| 2 | 146 `creature-5` Растенията | bg | "В музеите на планетата има необичайно количество развити растителни организми. Предположението е…" | 26 | 13 | 13 | 13 | 0 |
| 3 | 198 `character-18` Етернус | bg | "Етернус се появява като холограма, когато ниво 5 на някой от двата коридора в Залата на знанието…" | 30 | 15 | 15 | 15 | 0 |
| 4 | 243 `character-30` Огледи | bg | "Огледи е богиня на красотата и самотата. Вандър я излъгва, че под земята има съкровища…" | 27 | 13 | 14 | 13 | 0 |
| 5 | 293 `0172` Система 0172 | bg | "Система 0172 е на 7 светлинни години. Има две жълти звезди, 12 скалисти планети и 3 газови гиганта…" | 31 | 14 | 17 | 15 | 1 (`сън`) |
| 6 | 350 `technology-14` Гама темпора пилонът | bg | "В симулацията пилонът е 50 на 7 метра, вързан за много апаратура. Изглежда да променя цвета си…" | 29 | 14 | 15 | 15 | 1 (`Ог`) |
| 7 | 408 `location-42` Неотбелязаният ускорител… | bg | "На 7 светлинни години екипажът намира дамортски ускорител в ненаселена система с червен свръхгигант…" | 30 | 15 | 15 | 15 | 0 (but `К‘саро` linked as `саро`) |
| 8 | 462 `character-82` Мансал | bg | "Мансал е мъж, висок 2 метра и почти толкова широк. Има доста метал по себе си…" | 32 | 11 | 21 | 13 | 2 (`мъж`, `яке`) |
| 9 | 8 `fusion-drive` | en | "Sub-FTL travel can be active for up to 12 million years (0.000008% energy per year)…" | 11 | 6 | 5 | 7 | 1 (`travel`, stop word) |
| 10 | 11 `inertia-wave-emitter` | en | "X'aro is equipped with 1 inertia wave emitter positioned on the underside of the ship…" | 24 | 15 (3 are own-name parts) | 9 | 13 | 1 (`second`, stop word) |
| | **total** | | | **262** | **125** | **137** | **128** | **6** |

So today about **52 % of links are not nouns** (verbs, adjectives, adverbs, conjunctions, numbers), while
recall of nouns is already ~95 %; the gap is almost entirely precision. Verbs dominate the false links
(`появява`, `излъгва`, `приключва`, `намира`, `depleted`, `ordered`), then adjectives (`жълти`,
`дамортски`, `tactical`), adverbs/conjunctions (`когато`, `докато`, `почти`, `unless`), pronouns (`някой`,
`него`, `която`, `чиито`) and numbers.

Entities that a direct entry link would hit in these samples: `Алаби` (151), `Залата на знанието` (176,
multi-word), `Вандър` (242), `Ог`, `К‘саро` (103), `Олкор` (via `Корабът на Олкор` / `Olkor` 47),
`дамортски ускорител` (186 `Дамортски ускорител`, inflected/lower-case), `Етернус` (198), `X'aro` (alias of 103).

## 6. Five representative paragraphs from the campaign log (file name: unknown)

(≈ 882 KB, 1,748 lines; source of the imported entries. Paraphrased/abbreviated; do not commit.)

1. Narrative GM prose: the party hears voices, is teleported into transparent 2×2 m cubes in a dark hall,
   with a small object "във формата на Тор" — names (`Тор`) mid-sentence, metric numbers, English loan words
   inline (`flat`, `дарквижън`).
2. In-world quotes from the ship AI: `К‘саро: „една част на планетата има необичайно завишена маса…“` —
   speaker-colon form, a name with `‘`, Bulgarian typographic quotes `„ “`.
3. Terse scene notes with heavy code-switching: "Станцията е на emergy power и изглежда life support да е
   изключен. К‘саро не засича живот." — English noun phrases (with typos) inside Bulgarian grammar.
4. Telegraphic lists without verbs: "Бинарна система. Трета планета. Атмосфера 82% неон, 9% кислород…" and
   "Ускорител 6719. Планета Ог. Лайдир и Боидхе." — sentence-initial capitals everywhere, many
   nouns-only fragments, short names (`Ог`).
5. Whole English paragraphs ("In order to survive in this place they have to imagine the creature…") and game
   mechanics ("1д6 кой от тях…", "Perception 15+"). Spelling variants of names (`Ксаро`, `Хтелекимари` vs
   entry `Ir'Htelekmari`).

Character: informal, typo-rich, Bulgarian with frequent English insertions, inconsistent apostrophes and name
spellings, many verbless fragments — hard input for a tagger trained on news-style Bulgarian UD.

## 7. Questions for the owner

1. **Pronoun aliases.** Entity 323 `Поглъщащата съзнания` has aliases `тя` and `нея` ("she", "her"). With entry
   matching, every `тя`/`нея` in any entry would link to it. Best guess: never link pronouns even if they are
   aliases (and/or remove those aliases).
2. **Colliding names.** `Ereshkigal` is record 15's name and an alias of character 368 `Конникът`; `propulsion`
   (8, 9) and `weapons` (10, 11) are shared too. Which entry should a mention link to — the one whose *name*
   it is (best guess), or the search page?
3. **Own name inside the entry.** Should the entry's own name and aliases (also inflected, e.g. `пилонът` in
   "Гама темпора пилонът", `Растенията`/`растенията`) be plain? Best guess: plain (only the full name/alias
   match, not single parts like `Система` in "Система 0172").
4. **Adjectives derived from names**: "дамортски ускорител", "дамортските карти" (entity `Дамортски
   ускорител`, faction `Даморти`). The whole phrase `дамортски ускорител` matches an entry; should a bare
   `дамортските` (adjective) link? Best guess: link only as part of a matched entry phrase, otherwise plain.
5. **Substantivised adjectives/participles**: "Може да има **оцелели**" (= survivors). Best guess: plain unless
   the tagger says NOUN.
6. **Numbers and numerals**: `0172` (part of name "Система 0172"), `милиарда`, `million`, `4-тата`. Best guess:
   plain, except inside a matched entry name.
7. **Time and unit nouns** currently on the English stop list (`years`, `seconds`, `travel` as a noun) and units
   (`km`, `ns`, `ps`): link as nouns or keep a stop list of generic nouns? Best guess: keep a small generic-noun
   stop list (time units, measures) in both languages.
8. **Import marker** `[Addendum · <filename>]` in 8 bodies: best guess plain (never linked).
9. **Very common generic nouns** (`планета`, `система`, `екипажът`, `energy`, `system`) — they are nouns, so the
   rule links them; is that acceptable, or should frequency-based demotion apply? Best guess: link (rule as
   stated), revisit after seeing the result.
