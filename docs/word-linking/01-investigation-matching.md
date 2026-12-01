# 01 — Investigation C: matching known entries in text

Phase 1, agent C. Read-only. Production data was read once inside a `read only` transaction (all 448
`entities` rows: name, aliases, summary, body, attributes). The prototype is a throw-away script in the
session scratchpad (no installs, plain Node). Nothing in the project was changed except this file.

## 1. Real conditions (production, measured)

| Measure | Value |
|---|---|
| Entities | 448 (436 mostly Cyrillic text, 12 mostly Latin) |
| Surface forms (names + aliases) | **822** (448 names + 374 aliases; 234 entities have aliases, max 8) |
| Multi-word forms | 431 (2 words: 183, 3: 134, 4: 72, 5: 29, 6+: 13); longest form 54 chars, median 11 |
| Forms with an apostrophe | 29; text of the log uses `‘` 403×, `’` 30×, `'` 3× |
| Forms of 3 letters or fewer | 19 (`Kik Кик Kal FTL Тор БЗР ЛЕЦ Вен Дир Мал Гра тя нея Ог Ал Ка Ву Та Дан`) |
| Forms starting with a lowercase letter | 234 (113 of them single words: `сградата`, `сърцето`, `планетата`, `детето`, `мост`, `коня`, `свещи` …) |
| Mixed-script forms | 10 (`K’саро` with Latin K, `warp системата`, `Огнен chainsaw меч`, `hover танк` …) |
| Same form on two entities | 3: `Propulsion` (8, 9), `Weapons` (10, 11), `Ereshkigal` (15 record, 368 Конникът) |
| Forms with punctuation | 8 (`Сирейн, Залечителя`, `Отвъд мракът, отвъд редът`, `транспортен кораб „Аклис“`, `Року 44.1` …) |
| Names payload (id, slug, name, aliases of all entries, JSON) | 23.6 KB |
| Largest entry | `К‘саро`: 18 979 chars of summary + body + attributes, 3 107 word tokens |

Observations that shape the design:

- The import already stores **inflected forms as aliases** (`Коднинг / коднинга / коднингът`, `Танзин / танзина`,
  `Беднякът / Бедняка`, `Даморти / дамортите`). Inflection handling is still needed (the log has `куба`, `танзин`,
  `планетарните`, `rail cannons`), but exact alias matches carry a lot of the load.
- Many aliases are **descriptive common nouns** written in lowercase (`сградата`, `сърцето`, `детето`, `селището`,
  `храмът`, `съществото`, `метрото`, `градът`), and two are **pronouns** (`тя`, `нея` on *Поглъщащата съзнания*).
  These — not the stemmer — cause most false links (section 4).
- Some capitalised aliases are also ordinary words: `Гласът` (К‘саро), `Света` (Сонмри; `света` = "the world"),
  `Планетата` (Втората планета…), `Андроидът` (Безликия), `Та` (also a conjunction: „Та благодарение на това…“).
- Apostrophe variants are real: `К‘саро` 356×, `Ксаро` 24×, `X’aro` 7×, `K’саро` (Latin K) 3×, `К'саро` 3×;
  `Ипаг‘Тангол` 4× and `Ипаг‘ Тангол` (space after the apostrophe) 2×.
- The owner's example sentence is in the body of `Л‘Амалах` (id 255), whose alias is `детето` — so
  "never link the entry to itself" decides that word in the owner's example.

### 30 example forms (kind, type, form)

| | | |
|---|---|---|
| name character `Jagoda Migdal` | alias character `Три пъти мигни` | alias character `Три пъти` |
| name character `Chak Marak` | alias character `Чак‘Марак` | name character `Kal O'Dun` |
| alias character `O'Dun` | alias character `Кал‘Одун` | name character `Ir'Htelekmari` |
| name other `К‘саро` | alias other `X’aro` / `X'aro` | alias other `K’саро` (Latin K) |
| alias ship_system `Третично задвижване` | alias ship_system `warp системата` | name ship_system `Inertia wave emitter` |
| alias character `Гин‘Срак` | alias … `Екипажът на Гин‘Срак` | alias … `Ипаг‘ Тангол` |
| alias … `Адските измерения на X’aro` | name … `Посланието на К‘саро в ковчега` | name item `Тор` (aliases `торове`, `торусите`) |
| alias character `Мал`, `детето` (Л‘Амалах) | alias creature `тя`, `нея` | alias record `Ал`, `Ка`, `Ву`, `Та` |
| alias item `пръстенът` | alias event `бурите` | alias other `танзина` |
| name location `Сградата на брата на Мал` (alias `сградата`) | alias other `3-те` | name character `Сирейн` (alias `Сирейн, Залечителя`) |

## 2. Options

### 2.1 Making inflected forms meet

| Option | How | For | Against |
|---|---|---|---|
| **A. Lemma matching** | Tag text and entry names with the same tagger; compare lemma sequences (spaCy's `PhraseMatcher(attr="LEMMA")` / `EntityRuler` is the standard example of matching token sequences on a chosen attribute — https://spacy.io/api/phrasematcher) | Handles irregular stems (`метра`→`метър` vs `метрото`→`метро`, no false collision); gives UPOS for a gate (drop VERB/PRON/CCONJ) | Taggers guess lemmas of unseen invented names (`Калдър`, `Даррадр`) inconsistently between the name in isolation and the name in a sentence; needs the tagger (PC only); untagged text (edited on the website) has no lemmas |
| **B. Bulgarian light stemmer** | Strip article / plural / final vowel from both sides. Reference: Savoy, *Searching Strategies for the Bulgarian Language* (Information Retrieval, 2007), implemented as Lucene `BulgarianStemmer` (https://lucene.apache.org/core/9_9_0/analysis/common/org/apache/lucene/analysis/bg/BulgarianStemmer.html; rules read from the Lucene source: `ища`, article `ият/ът/то/те/та/ия/ят`, plural `овци/ове/еве→й/ища/та/ци→к/зи→г/еи→я/си→х/и`, then final `я`, `а/о/е`, minimum lengths 4–7). Nakov's BulStem (2003) is a heavier, rule-learned alternative | Pure TypeScript, ~40 lines, runs anywhere (also on Vercel and for untagged text); deterministic | Over-conflates unrelated words (`гласи` verb → `Гласът`; `метра` → `метрото`) and under-conflates some (`планети` ≠ `планета` under Savoy); no POS |
| **C. Prefix / trigram fuzzy** | `pg_trgm` similarity or "same first N letters" | Catches typos | Far too loose for linking (`Мал`/`мала`/`малко`, `Ка`/`Как`); no notion of word classes; a link must be right, not "similar". **Rejected** for linking (keep it for search) |
| English | `'s`/`’s`, `-ies→y`, `-ches/-shes/-ses/-xes`, `-s` (not `-ss`), min stem 3; Porter/Snowball are overkill for 12 English entries | `rail cannons` → *Rail cannon* works | Irregular plurals (none in the data) |

### 2.2 Finding multi-word names

Token-sequence trie (a word-level Aho–Corasick; Aho & Corasick, *Efficient string matching*, CACM 18(6), 1975;
FlashText, Singh 2017, arXiv:1711.00046, is the same idea with longest-match-wins over word tokens). With 822 forms
and texts of ≤3 100 tokens, a plain trie walked from each token (O(tokens × longest form)) is already ~2 ms
(section 5); failure links of full Aho–Corasick are not needed. Rules:

- Leftmost, then **longest match wins**; matches never overlap (`планетарните защити на Растек` wins over
  `Растек`; `селището Грон` over `Грон`).
- Tokens inside a phrase may be separated only by whitespace — punctuation ends the phrase (prevents
  `… Вара. Калдър` matching across sentences). Consequence: forms containing a comma (`Сирейн, Залечителя`)
  never match as a whole; their shorter alias (`Сирейн`) does.
- Word tokeniser = today's `WORD_PATTERN` widened to all apostrophe characters and an optional space after an
  apostrophe: `[\p{L}\p{N}]+(?:['‘’`ʼ´-]\s?[\p{L}\p{N}]+)*`. Note Unicode word segmentation (UAX #29) treats
  `’` and `'` as word-internal but **not** `‘` (U+2018), which this data uses most; do not rely on `Intl.Segmenter`
  for names.
- Key normalisation: NFC, lowercase, fold `‘ ’ ` ʼ ´` to `'`, drop a space after `'`; optionally fold Latin
  homoglyphs inside mixed-script tokens (Unicode TR39 confusables: `K’саро` → `К'саро`). With folding,
  `Ксаро` (no apostrophe) still needs its own alias — it has one.
- The tagger (PC side) must keep `Гин‘Срак` as one token; if it splits on `‘`, the stored token offsets must be
  re-joined before matching (check in Phase 2).

### 2.3 Ambiguity rules

- **Same form on several entities** (`Weapons`, `Propulsion`, `Ereshkigal`): prefer an exact-surface match over a
  stem match (this already resolves `дамортите` → *Даморти* instead of *Даморти/Дамортия*), then a name over an
  alias; if more than one entity is still left, link to search (`/search?q=<phrase>`) rather than guess.
- **Very short forms (≤3 letters)**: exact, case-sensitive match only, no inflection; forms of ≤2 letters are
  not matched at all unless the owner wants them (see questions). `Тор` stays linked, lowercase `тор`
  (fertiliser / "a torus" in lowercase notes) does not.
- **Lowercase descriptive aliases**: exact as written only (no stemming, no case folding of other words to them).
- **Name that is also a common word** (`Гласът`, `Света`, `Андроидът`, `Планетата`): with tags, require the
  matched head token to be NOUN/PROPN/ADJ/NUM (kills `гласи` VERB, `Та` CCONJ, `нея` PRON); without tags, only
  the casing rule helps. Remaining cases are content decisions for the owner.
- **Self link**: a match whose entity is the entry being viewed renders as plain text (not a search link), as
  today's `isWordInteractive` does for the entry's own name.

## 3. Prototype

Scratch script (session scratchpad `c/proto2.mjs`): tokenise, build a trie over per-token keys of all 822 forms
(forms of ≤2 letters skipped), walk longest-match, apply the rules above. Three modes compared on 4 excerpts of
the campaign log (file name: unknown) (3 000 chars each at 5 %, 30 %, 55 %, 80 % of the file, ~2 000 tokens total),
3 English bodies (`Warp drone matrix`, `Rail cannon`, `Inertia wave emitter`) and the owner's sentence (viewed
as entry 255).

| Mode | Matches in log excerpts | Looked wrong (by hand) | Unsure | Precision (approx.) |
|---|---|---|---|---|
| exact (normalised surface only) | 94 | ~12 (generic aliases, `нея`) | 3 | ~85 % |
| custom stem, no policy | 114 | ~22 | 5 | ~76 % |
| **custom stem + policy** (lowercase aliases exact only, pronoun aliases dropped, exact-surface preferred) | 99 | ~10 | 2 | **~88 %** |
| Savoy (Lucene) stem + policy | 100 | ~10 (different ones) | 2 | ~88 % |

English bodies: 3 matches each in every mode (`FTL` → *Warp*, `X'aro` → *К‘саро*, `rail cannons` /
`inertia wave emitter` → self → plain, `Weapons` ambiguous + self → plain).

Recall: no capitalised name in the excerpts went unmatched except words that are not entries (`Земя`,
`Боговете`, `ENCOUNTER`, `AI`, sentence starts). Lowercase misses are hard to count automatically; those seen are
listed below.

### Hits (correct)

`К‘саро` / `Ксаро` / `X'aro` → К‘саро; `Третично задвижване` and `FTL` → Warp; `коднинг` → Коднинг;
`Танзина` → Танзин; `хогва зверовете`, `Хогва` → Хогва зверовете; `Вара`, `Калдър`, `Логра`, `Вандър`, `Огледи`,
`Алдин`, `Дир`, `Вен` (short, exact) → their entries; `селището Грон` → Грон (longest wins over `Грон`);
`планетарните защити на Растек` → Планетарната защитна система на Растек; `Генерал Крога` → Крога;
`беднякът` / `бедняка` → Беднякът; `дамортите` → Даморти (ambiguity resolved by exact surface); `гин-21-42` →
Съществото отвъд; `biolab prison first level`, `rug of smothering`, `Horned devil` (English names inside
Bulgarian text); `rail cannons` → Rail cannon (English plural); owner's sentence: `Бездната` → Бездната,
`детето` → self (Л‘Амалах) → plain.

### False hits (remaining with the recommended policy, untagged)

| Text | Linked to | Why | Fixed by |
|---|---|---|---|
| `2 планети`, `3 планети`, `11 планети`, `Планети с живот`, `ресурси на планетата` (Растек) | Втората планета на бинарната система (alias `Планетата`) | capitalised generic alias + stemming | owner decision on the alias; not by POS (it is a noun) |
| `Съобщението гласи` (owner's sentence) | К‘саро (alias `Гласът`) | stem `глас` | POS gate (VERB); Savoy stemmer also avoids it |
| `Създатели на света` | Сонмри (alias `Света`) | case-insensitive stem match | case-sensitive rule for capitalised one-word forms that are common words, or lemma (`свят`) |
| `Сърцето й спира` | Бялото сърце (alias `сърцето`) | exact generic alias | owner decision on generic aliases |
| `в селището – на 82` | Храмът-кула в джунглата (alias `селището`) | exact generic alias | same |
| `виждат андроид` (unsure) | Безликия (alias `Андроидът`) | capitalised generic alias | same |

Removed by the policy (were false in "stem, no policy"): `нея` ×2 (pronoun alias), `градове` → Селото/Венор,
`същества` ×5 → Съществото отвъд, `метра` ×2 → Метрото на разрушения свят, `селища`, `храм` ×2 → the jungle
temple (it was a different temple on Растек). Only a tagger's POS gate fixes `Та` used as a conjunction
(53 standalone `Та` in the log).

### Misses (caused by the policy)

- `бури` (alias `бурите`, Ледените бури) — correct in context, lost because lowercase aliases are exact-only.
- `дамортско оръжие` (alias `дамортското оръжие`) — lost for the same reason.
- `куба` / `куб` (alias `кубът` of К‘саро; 12 occurrences in the log) — lost for the same reason.
- Stem alternations that neither stemmer bridges: `планети` ≠ `планета` under Savoy; `суребци`/`Суребу`.
- With lemma keys (tagger), all four become matchable again, because the lemma of `бури` equals the lemma of
  `бурите` — this is the main gain of lemma matching over stem matching here.

## 4. Where to compute

| | Tag time on the PC (store matches) | **Render time on the server (store tokens, match on render)** |
|---|---|---|
| Staleness | Every new / renamed entry or alias makes all stored matches stale; adding one entry would require re-tagging or re-matching all 448 | Always current: a new entry is linked everywhere on the next render |
| Website edits (no Python) | Stale until `npm run tag` | Text tokens of an edited entry are stale, but matching still runs (fallback: stem keys on raw text) |
| Cost per render | none | one query for the name index (822 forms, 23.6 KB; the same query for every page, cacheable) + trie build 1.3 ms + match **2.3 ms for the largest entry** (`К‘саро`, 3 107 tokens, 230 matches) on this PC, Node 22 |
| Complexity | Python must know entity IDs / ambiguity rules | Matching is a pure TS function, unit-testable with `node:test` |

Recommendation: **match at render time on the server**. The tagger (PC) stores, per text, the tokens with their
lemma and UPOS; the name index needs per-token keys of names/aliases too — store the tagger's lemmas for each
entity's name and aliases alongside its text tags (computed in the same `npm run tag` run), and fall back to the
light stem of the surface form for names that have no stored lemma yet (new entries). The render-time cost
(~4 ms for the worst entry, ~1 ms typical) is negligible against the database round trip.

## 5. Recommended algorithm and data shape

```ts
// Built per request (or per process with cache invalidation on entity create/edit/import).
interface NameForm {
  entityId: number; slug: string
  form: string            // as stored
  keys: string[]          // per token: lightStem(lemma ?? normalise(surface))
  exact: string[]         // per token: normalise(surface)
  isName: boolean         // name vs alias
  proper: boolean         // starts with an uppercase letter
  short: boolean          // one token, <= 3 letters
}
// Stored per text by the tagger (PC); offsets into the original string.
interface StoredToken { start: number; end: number; lemma: string; upos: string }

type Segment = { t: string; href: string | null; entityId?: number }
function linkText(text: string, tokens: StoredToken[] | null, index: NameTrie, selfId: number): Segment[]
```

Steps:

1. **Normalise** tokens: NFC, lowercase, apostrophes → `'`, no space after `'`, Latin homoglyphs folded inside
   mixed-script tokens. Key = light stem of (lemma if tagged, else surface). Use one stemmer on both sides
   (custom list or the Savoy rules — same measured precision; Savoy is the citable one, port it).
2. **Skip forms** of ≤2 letters and pronoun aliases (pending owner answers).
3. **Walk the trie** from each token; phrase tokens separated by whitespace only; keep the longest end whose
   candidate set survives the filters:
   - `short` forms: case-sensitive exact surface only;
   - lowercase (`!proper`) forms: exact surface, or lemma equality when tagged (not stem);
   - `proper` forms: key match;
   - tagged text: the last token of the match must be NOUN, PROPN, ADJ, NUM or X (not VERB, AUX, PRON, ADP,
     CCONJ, SCONJ, ADV, DET, PART, INTJ).
4. **Resolve**: candidates with exact surface win; then names over aliases; one entity left → `/entry/<slug>`;
   several → `/search?q=<phrase>`; entity = viewed entry → plain text.
5. Tokens not inside a match go to the POS rule (nouns/names → search link, others plain) — outside this report.
6. Untagged text (edited on the website): same matching with surface keys (no POS gate); measured ~88 % precision
   on the samples.

Tests to carry into the plan: owner's sentence in entry 255 (`детето` plain, `гласи` plain, `Бездната` linked);
`Ипаг‘ Тангол` / `Ипаг‘Тангол` / `К'саро` / `X’aro` all → their entries; `селището Грон` → Грон (longest);
`Weapons` → search (ambiguous); `rail cannons` → Rail cannon; `Та благодарение…` → plain; `тор` → not Тор.

## Questions for the owner

1. **Generic lowercase aliases** (234 forms, e.g. `сградата`, `сърцето`, `детето`, `селището`, `храмът`, `мост`,
   `коня`, `свещи`, `планетата`). Example: „Сърцето й спира и не диша.“ currently links to *Бялото сърце*.
   Link them (a) never, (b) only when written exactly as the alias (my guess, recommended), or (c) with
   inflection too?
2. **Pronoun aliases** `тя` / `нея` on *Поглъщащата съзнания*: „Около нея има 3 планети“ links to the creature.
   My guess: never link pronouns.
3. **Two-letter class prefixes** `Ал`, `Ка`, `Ву`, `Та` (record *Класовите префикси на Венор*; `Ка` 109×,
   `Та` 53× in the log; „Та благодарение на това има ресурсите…“ is a conjunction). Link them at all? My guess:
   no; keep `Ог` (planet) linked when capitalised.
4. **Same alias on two entries**: `Weapons` (Rail cannon, Inertia wave emitter), `Propulsion` (ids 8, 9),
   `Ereshkigal` (record 15 and *Конникът*). Link to search (my guess) or to one chosen entry?
5. **Capitalised aliases that are common words**: `Гласът` (К‘саро), `Света` (Сонмри — „Създатели на света“),
   `Планетата` (Втората планета… — „Засичат 2 планети“), `Андроидът` (Безликия — „виждат андроид“). Should
   these match inflected / lowercase forms? My guess: exact surface only.
