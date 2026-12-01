# 02 — Diagnosis

Phase 2. Inputs: `00-owner-decisions.md` (binding), `01-investigation-code-data.md`, `01-investigation-taggers.md`,
`01-investigation-matching.md`. Nothing was installed and no tagger was run. Production was read once in a
`READ ONLY` transaction (`SELECT … FROM entities`, 448 rows, 2026-11-30); all counts below come from that dump and
from the campaign log (file name: unknown), computed with throw-away Node scripts in the session scratchpad.

Labels: **(measured)** = counted on real data; **(prediction)** = reasoned from Stanza/BTB documentation, to be
checked after the tagger is installed.

## 0. Findings that change the picture

1. **Rule 2 (noun frequency) cannot make `крила` plain while keeping `Утробата` linked.** The lemma `крило`
   ("wing", noun) is in **5** entries, `утроба` in **3** (measured, by hand-checked forms, section 2). Any N
   that unlinks `крила` (N ≥ 6) also unlinks `Утробата`, `пробуждане`, `погледа`, `процедурата`, `люлка`.
   The campaign log shows the same order (крил- nouns 9×, утроб- 3×). The owner must choose (Question 1);
   a generic extra rule that does separate them is proposed in section 2.4.
2. **`Бездната` in the owner's sentence matches the entry `Бездната` (id 458, a night club in Венор).** Under
   "names are always linked" it goes straight to the club page, although the sentence means "the abyss".
   Lower-case `бездната` (the abyss) also appears in К‘саро and Никс Танаморти (Question 2).
3. **The example sentence is in two entries**: record 516 `Посланието на машините` (its whole body — the
   "record body" the owner quoted) and character 255 `Л‘Амалах`. `детето` is an alias of 255, so it links to
   Л‘Амалах when viewed in 516 and is plain (self) when viewed in 255. The duplication also raises the
   document frequency of every word in the sentence by one.

## 1. The owner's example, word by word

> Съобщението гласи: „Сигналът дойде. Започва процедурата по пробуждане на детето. Утробата ще стане люлка, а люлката крила. Бездната ще трепери когато срещне погледа му“.

UPOS / lemma are **predictions** (BTB conventions; table from `01-investigation-taggers.md` §5). DF = number of
entries whose text contains the noun lemma (**measured**, section 2). "View 516" is the record the owner quoted.

| Word | UPOS (pred.) | Lemma (pred.) | Entity match | DF | Outcome, view 516 | Outcome, view 255 |
|---|---|---|---|---|---|---|
| Съобщението | NOUN | съобщение | none (444 "Загадъчното съобщение до Аклис" is multi-word, not matched) | 19 | **search** | **search** |
| гласи | VERB | глася | `Гласът` (alias of К‘саро) is an ordinary-word alias → exact spelling only (decision 3): no match | — | plain | plain |
| Сигналът | NOUN (PROPN possible after `„`) | сигнал | none | 24 | **search** | **search** |
| дойде | VERB | дойда | — | — | plain | plain |
| Започва | VERB | започвам | — | — | plain | plain |
| процедурата | NOUN | процедура | none | 2 | search if N ≤ 2 | same |
| по, на | ADP | | — | — | plain | plain |
| пробуждане | NOUN | пробуждане | none | 3 | search if N ≤ 3 | same |
| детето | NOUN | дете | alias of 255 `Л‘Амалах`, exact spelling (decision 3) | (15) | **entry `/entry/character-36`** | plain (self, decision 10) |
| Утробата | NOUN | утроба | none | 3 | search if N ≤ 3 | same |
| ще | AUX | ща | — | — | plain | plain |
| стане | VERB | стана | — | — | plain | plain |
| люлка, люлката | NOUN | люлка | none | 2 | search if N ≤ 2 | same |
| а | CCONJ | | — | — | plain | plain |
| **крила** | NOUN (VERB `крия` possible) | крило | none (122 `Крилатата цивилизация` = adjective `крилат`, other lemma) | **5** | search if N ≤ 5 (and §2.4 rule not adopted); plain if tagged VERB | same |
| Бездната | NOUN | бездна | **name of 458 `Бездната` (club)**, exact | (10) | **entry `/entry/location-51`** (wrong sense) | same |
| трепери | VERB | треперя | — | — | plain | plain |
| когато | ADV / SCONJ | | — | — | plain | plain |
| срещне | VERB | срещна | — | — | plain | plain |
| погледа | NOUN (VERB aorist "looked" possible, unlikely here) | поглед | none | 5 | search if N ≤ 5 | same |
| му | PRON | той | — | — | plain | plain |

Outcomes by threshold (view 516; "+H" = with the homograph rule of §2.4):

| | N = 2 | **N = 3 + H (recommended)** | N = 3 | N = 6 |
|---|---|---|---|---|
| Linked | Съобщението, Сигналът, процедурата, пробуждане, детето→entry, Утробата, люлка, люлката, крила, Бездната→entry, погледа | Съобщението, Сигналът, пробуждане, детето→entry, Утробата, Бездната→entry, погледа | as +H plus **крила** | Съобщението, Сигналът, детето→entry, Бездната→entry |
| Must-not words linked | крила | **none** (prediction: needs `крила` tagged VERB in 457/484) | крила | none |
| "Story" nouns lost | — | процедурата, люлка/люлката | процедурата, люлка/люлката | Утробата, пробуждане, погледа, процедурата, люлка |

All 7 other must-not words (`гласи`, `дойде`, `Започва`, `трепери`, `когато`, `срещне`, `стане`) are plain under
every option, provided Stanza tags them as predicted (high confidence: common verbs/adverbs).

The record's summary, "Съобщението, което Ка-Рекаду превежда с помощта на Року 44.1.", predicts: `Съобщението`
search, `Ка-Рекаду` → entry 507 (one hyphenated token), `Року 44` → its entry (alias `Року 44`; `.1` stays
plain because punctuation ends a phrase), `помощта` search (common), `което`/`превежда` plain.

## 2. Rule 2 — document frequency and the threshold N

### 2.1 Measured DF of the example's nouns (entries containing a form of the lemma)

Forms were found by prefix and checked by hand in context (verbs and other lemmas removed):

| Prefix | Forms found (entries) | Same-lemma DF | Note |
|---|---|---|---|
| крил- | крила 5, крилата 2, крилатата 2, крилато 2, крил 1, крилати 1, крилатите 1, крило 1 (13 entries) | **крило = 5** (122, 255, 297, 446, 516) | `се е крила` = verb `крия` in 457, 484; `е крил` verb in 103; `крилат*` = adjective |
| утроб- | утробата 2, утроби 1 | **утроба = 3** (255, 271, 516) | 271: "изкуствените утроби" |
| бездн- | бездната 10, бездна 1 | 10 | mostly the club; abyss sense in 103, 426, 255/516 |
| люлк- | люлка 2, люлката 2 | **2** | only the duplicated sentence |
| дет- | дете 6, детето 3, детски 2, детството 2, детерминизма 1, детайлите 1 | **дете = 15** incl. irregular plural деца/децата | prefix alone is wrong: other lemmas |
| процедур- | процедурата 2 | **2** | only the duplicated sentence |
| пробужд- | пробуждане 2, пробуждането 1 | **3** | |
| сигнал- | сигнал 13, сигнали 6, сигналите 5, сигналът 2, сигнала 1 | **24** | |
| съобщени- | съобщение 15, съобщението 5, съобщения 1 | **19** | |
| поглед- | поглед 3, погледа 2 | **5** | verb forms (погледна…) do not occur in entries |

The light (Savoy/Lucene) stemmer is **not** a usable DF approximation: it gives `крил` DF 12 (merges the verb and
the adjective `крилат`) and `дет` 9 (misses `деца`). DF must be computed from tagger lemmas.

### 2.2 Global distribution (Cyrillic tokens, Savoy stems as a rough proxy for lemmas, all parts of speech)

| DF ≥ | stems kept | share of all Cyrillic word tokens covered |
|---|---|---|
| 1 | 5,739 | 100 % |
| 2 | 3,183 (55 %) | 94.6 % |
| 3 | 2,142 (37 %) | 89.8 % |
| 4 | 1,617 (28 %) | 86.0 % |
| 5 | 1,286 (22 %) | 82.8 % |
| 6 | 1,081 (19 %) | 80.2 % |
| 10 | 585 (10 %) | 70.9 % |

Reading: N = 3 drops the long tail (63 % of distinct stems) but only ~10 % of running words; N = 6 drops ~20 % of
running words. The noun-only share can only be measured after tagging.

### 2.3 English

English text is small (12 English entries; 170 entries contain some Latin words; 544 distinct Latin words, only
88 with DF ≥ 3). With a shared N = 3 most English nouns of `thrusters` (`maneuver`, `automation`, `reaction`,
`billion`) would go plain. **N must be per language** — proposed N_en = 2 (or no threshold) and tuned on the
evaluation set. The Addendum marker (then `[Addendum · <file name>]`, today `[Addendum · unknown]`) contributed `addendum` and the
words of the file name with DF 8 — strip it before tagging and before DF.

### 2.4 Proposal for `крила` (generic, no word list): the corpus homograph rule

"A common noun stays plain if the same surface form (lower-case, normalised) is tagged VERB or AUX anywhere in the
tagged corpus." In the entries, `крила` occurs as a verb in 457 and 484 ("се е крила" — reflexive + auxiliary +
l-participle, a pattern Stanza should tag VERB with high confidence, **prediction**), so the noun `крила` in
255/516 goes plain; `Утробата`, `погледа`, `пробуждане` have no verb homograph in the corpus and stay linked.
Costs: some real nouns that share a form with a verb (`мина`, `стана`-type homographs) go plain; the effect is
corpus-wide and changes when entries change (a new entry using `погледа` as a verb would unlink the noun
`погледа` everywhere). Measure the count of affected noun forms after the first tagging.

### 2.5 Recommendation

- **N_bg = 3 (lemma in ≥ 3 entries, the current entry included) + the homograph rule**, final value tuned on the
  evaluation set; **N_en = 2**. Store raw DF numbers (not a boolean) so N is a code constant that can be
  retuned without re-tagging.
- Trade-off: N = 2 keeps almost every noun (only true one-offs go plain); N = 3 also unlinks nouns that appear
  only in one passage copied into two entries (`процедурата`, `люлка`); N ≥ 6 is needed for `крила` without the
  homograph rule and costs the story nouns the owner named.
- Consider counting DF over distinct sentences rather than entries (the example sentence and import addenda are
  duplicated across entries), or excluding the current entry. Both are easy once tokens are stored; decide on the
  evaluation set.

## 3. Failure cases and how the rules handle them

| Case | Data (measured) | Handling |
|---|---|---|
| **Caste prefixes vs conjunction `та`** | Standalone `Ка` 24× / 13 entries, `Та` 18× / 13, `Ал` 8× / 6, `Ву` 8× / 4. **All 18 standalone `Та` in entries are the caste**, 4 of them sentence-initial ("Та са боклуци.", "Та започват…", "Та често…"). Lowercase standalone `та` in entries: 0 (only `U-та`, `RPG-та`, which are single tokens). Hyphenated caste names: 205× in 58 entries (`Ка-Рекаду`, `Ву-Щому`, `Ал-Тера`), most are entries themselves. Log: 3 sentence-initial conjunction `Та` + lowercase word. | Short forms match case-sensitively and exactly, so lowercase `та` never links. Decision 6 wants capitalised **and** NOUN/PROPN (or name prefix: next token is a capitalised name, "Та Кагрон"). Risk: Stanza may tag sentence-initial "Та са боклуци" as CCONJ (**prediction**: `та` is a frequent BTB conjunction) and lose a correct caste link (Question 3). Hyphenated `Ка-Рекаду` is one token and matches its own entry; the `Ка` inside is not linked separately. In entry 450 (the caste record) the prefixes are self → plain. |
| **Sentence-initial capitals** | 5,404 capitalised word tokens are sentence-initial vs 1,965 mid-sentence (73 %). | Tagged text: the tagger decides (capital at start is normal in its training data). Untagged fallback: a capital at sentence start is no evidence of a name; only a mid-sentence capital is. Ordinary-word aliases are case-insensitive (decision 3), so `Сърцето` at a sentence start still matches the alias `сърцето`. |
| **Invented names mis-tagged** | e.g. `Огледи е богиня…` (Огледи looks like a noun plural/imperative), many names sentence-initial. | Entity names win before the POS rule: a proper-name form that is not an ordinary word matches whatever its UPOS (the POS gate applies only to ordinary-word aliases, short forms and caste prefixes). Non-entity names tagged VERB/ADJ (**prediction**: mostly sentence-initial) would go plain; mitigation: a capitalised mid-sentence token whose lower-case form never occurs lower-case in the corpus is treated as PROPN. |
| **Mixed BG/EN, `warp-а`** | 12 mixed-script tokens in 10 entries: `warp-а`, `RPG-та`, `headset-и`, `cloaker-а`, `U-та`; 159 Bulgarian entries contain Latin words; 13 entries are > 20 % minority script. | Language per sentence by script ratio (tagger choice). Latin words inside Bulgarian sentences get UPOS from the bg model (X/PROPN/NOUN, **prediction**); treat `X` as noun-like for Latin words (search link) unless in the English stop list. Hybrid `latin-cyrillic` tokens: split into base + Bulgarian suffix for matching (`warp-а` → entity `Warp`), and treat as a noun (an article/plural suffix on a foreign root marks a noun). |
| **Apostrophe names split by the tokenizer** | 459 apostrophe words in 117 entries (`Чак‘Марак`, `Кал‘Одун`, `Ir'Htelekmari`), `Ипаг‘ Тангол` with a space. | **Pretokenise (recommended):** Node tokenises with the project's own word pattern (all apostrophe variants, optional space after the apostrophe), sends tokens and sentence breaks to Stanza with `tokenize_pretokenized=True`. One tokenizer for tagging and rendering, so stored offsets align 1:1 with rendered tokens and no re-joining is needed. Cost: sentence splitting is ours (`.!?…` + quotes + newlines; keep decimals `1.70`, `44.1` inside one sentence). English clitics (`ship's`) reach the en model unsplit — minor. |
| **Latin look-alike letters** | `K’саро` (Latin K) in names; `борeща` (Latin `e`) in entry 189. | Fold Latin homoglyphs inside mixed-script tokens to Cyrillic (UTS #39 confusables subset: `A B E K M H O P C T X a c e o p x y`). Folding is one character for one character, so offsets are unchanged: fold the text sent to the tagger and the matching keys, render the original. |
| **Addendum marker** | `[Addendum · <file>]` in 8 bodies. | Mask with spaces (same length) before tagging and DF; render plain. |
| **Numbers in entry names** | 31 entities have a name/alias with digits; 9 aliases are only a number (`0172`, `6719`, `9012`, `21-42`, `3-те` …). 2,401 pure-number tokens. | Numbers are plain except inside a matched entry form (decision 5). A number-only alias is an entry form, so a bare `0172` links to Система 0172 (useful: system IDs). `3-те` (alias of `Трите съдби`, "the three") is the one risky numeric alias; it occurs once. `Року 44.1` matches only as `Року 44` because `.` ends a phrase. |
| **Adjectives from names** (decision 7) | Heuristic (`-ски/-ска/-шки/-цки…` whose stem begins an entity name word): 142 hits, mostly correct (`дамортски` 43, `дамортските` 13, `суребски` 15, `аматска`, `ласутски`, `дисеански`) with a few false (`войски`, `електрически`, `треска`); 247 other `-ски` words (`космически`, `човешки`) correctly not matched. | ADJ (tagged) whose stem prefixes a PROPN/entity-name word → link (entry if it is part of a matched entry form, e.g. `дамортски ускорител`, else search). Use the tag (ADJ) to drop non-adjectives (`войски`, `треска` are nouns — they then fall under rule 2). Ordinary adjectives plain (Question 4). |
| **Substantivised participles** (decision 8, plain) | `оцелелите`, `оцелели` (DF 16). | UD Bulgarian marks participles with `VerbForm=Part`; BTB tags them VERB (or ADJ) and, as far as the documentation shows, keeps `VerbForm=Part` when they are used as nouns (**prediction** — verify on 10 real cases after install). Rule: plain if `VerbForm=Part`, whatever the UPOS. Store that flag. Lexicalised nouns of participle origin tagged NOUN without the feature would still link (acceptable). |
| **Time and unit words** (decision 5, plain) | In entries: години 225, метра 76, километра 68, час 62, дни 52, км 51, часа 39, минути 39, ден 38, фийта 31, пъти 30, кг 29, секунди 28, секунда 26, година 22, минута 16, метър 10 …; English years, seconds, km, ns, ps. | A lemma stop list (година, ден, час, минута, секунда, седмица, месец, век, метър, километър, сантиметър, милиметър, фут, миля, тон, килограм, грам, литър, процент + abbreviations км, м, кг, см, мм, ns, ps, AU) plus the surface form `пъти` (its lemma `път` also means "road", keep that linkable). These have high DF, so rule 2 alone would link them. |
| **Very short words** | `Тор`, `Ог`, `Дир`, `Вен` (entries); `сън`, `мъж`, `яке` (nouns). | No length filter any more. Entity forms ≤ 3 letters match case-sensitively and exactly (`Тор` yes, `тор` no). Short common nouns follow rule 2 like any noun. Pronoun aliases `тя`/`нея` are never matched (decision 5). |
| **Common words that are entry names** | `Бездната` (club), and the ordinary-word aliases `Гласът`, `Света`, `Планетата`, `Андроидът`, `сърцето`, `селището`. | Aliases: exact spelling only (decision 3). Names: recommend case-sensitive matching for a name whose lower-case form occurs in the corpus as a common NOUN, so `бездната` (the abyss, lowercase in 103 and 426) does not link to the club; the sentence-initial `Бездната` in the example still does (Question 2). |

## 4. Storage

### 4.1 Separate table, not a column on `entities`

- `entities_set_updated_at` is `BEFORE UPDATE ON public.entities` for every row update. Tags in a column would bump
  `updated_at` (shown as "Updated" on the page) on every re-tag, and would make `updated_at` useless as an edit
  signal. A separate table avoids both and keeps `search_vector` untouched.
- Staleness is detected by a **content hash per text field**, not by timestamps (`updated_at` also changes on
  type/name-only edits).
- The migration guard (`scripts/lib/migration-guard.ts`) only allows `CREATE TABLE` for names in `NEW_TABLES`;
  the new table names must be added there (and to `tests/repo-guards.test.ts` / `verify-cleanup` if relevant).
  No `ALTER TABLE entities` is needed. Additive only.

### 4.2 What is stored

Table `entity_text_tags` (sketch for the planner):

| Column | Content |
|---|---|
| `entity_id` | FK → `entities.id` ON DELETE CASCADE |
| `field` | `summary`, `body`, `attr:<key>` (one row per string attribute value; array index if a value is a list), `name`, `alias:<normalised alias>` |
| `text_hash` | sha256 (hex, 16–32 chars) of the exact field text after NFC — stale when it differs |
| `tagger` | version string (Stanza + model + our tokenizer/normaliser version) — bump to invalidate everything |
| `tokens` | jsonb, word tokens only (punctuation is derivable from the text between offsets): start, end, UPOS, lemma (omit when equal to the lower-case surface), flags (`P` = `VerbForm=Part`; optional `F` = sentence-initial) |
| `lang` | `bg` / `en` / `mixed` (informational) |
| `tagged_at` | timestamp |

Not needed: XPOS, Case, Gender, Definite, Number (matching uses surface forms and lemmas; definiteness is
irrelevant to the decided rules). A columnar layout (`{s:[…], e:[…], u:"NNVA…", l:[…], f:"…"}`) keeps it small.

**Size (measured on the dump):** 64,231 word tokens; a naive JSON array `[start, length, "UPOS", "lemma"]` per token
is ≈ 1.8 MB for all entries; jsonb ≈ 2–3 MB before TOAST compression (estimate); typical entry ≈ 4–6 KB, largest
(К‘саро, 3,107 tokens) ≈ 100 KB. Name/alias rows: 822 short forms, negligible.

**Names and aliases are tagged too** (same run, each form in isolation as one sentence). Tagger lemmas of invented
names are unreliable in isolation (**prediction**), so matching keys for proper-name forms should be the light
stem of the normalised surface on both sides; lemmas are used for the common-word parts of multi-word names
(`Дамортски ускорител` ↔ `дамортския ускорител`) and to classify a form as an ordinary-word alias (lemma/UPOS
NOUN, not PROPN) or a pronoun alias (PRON).

### 4.3 Lexicon / DF table (computed at tag time)

Table `tag_lexicon`, rebuilt in full at the end of every `npm run tag` run (any mode) from all stored tokens, in
one transaction: key = normalised lower-case surface form (+ lang); columns: majority UPOS, majority lemma,
`lemma_entries` (DF of that lemma), `verb_seen` (form tagged VERB/AUX somewhere — the homograph rule),
`lower_seen` (form occurs lower-case — the invented-name rule). ≈ 9,000 Bulgarian + ~600 Latin forms (measured
distinct forms: 8,979), ≈ 1 MB.

It serves three purposes with one indexed lookup per page (`WHERE form = ANY($forms_of_this_page)`): rule 2 DF, the
homograph rule, and the untagged fallback (section 5).

Staleness: DF reflects the state at the last tag run. An entry edited on the website keeps contributing its old
lemmas until the next run; with ~448 entries one edit moves a DF by at most 1, so the effect is small and
self-corrects at the next `npm run tag --changed` (which always rebuilds the lexicon).

## 5. Untagged or stale text (edits on the website)

Per field: if no row exists or `text_hash` differs from the current text, render that field with the fallback;
other fields of the same entry keep their tags.

Fallback rule:
1. Entity matching runs exactly as for tagged text (normalised surface/stem keys, longest wins, decision 3 exact
   aliases, short forms case-sensitive, castes capitalised only, pronoun aliases never, duplicates → search, self
   → plain); without a POS gate.
2. Other tokens: look up the normalised form in `tag_lexicon`. Link to search if the majority UPOS is PROPN, or
   NOUN with `lemma_entries ≥ N`, not `verb_seen` (if the homograph rule is adopted), not a time/unit lemma, not a
   participle; ADJ name-derived as in section 3.
3. Unknown forms: link to search only if capitalised **and not sentence-initial** (a probable new name) or a
   Latin+Cyrillic-suffix hybrid; otherwise plain. Numbers plain.

Expected quality (**prediction**, partly measured): leave-one-out, 90.4 % of word tokens of an entry have a form
that occurs in another entry; for an edited entry its own previous version is in the lexicon too, so coverage is
higher. Errors: context-ambiguous forms decided by majority (`крила` noun vs verb, `погледа`), and new lowercase
nouns left plain. Entity links are unaffected (they do not need tags; the matching investigation measured ~88 %
precision untagged). The page never fails or shows "everything linked" — it degrades to slightly fewer, mostly
correct links until `npm run tag --changed`.

Alternative (not recommended now): per-paragraph hashes inside a field so an edit only invalidates the changed
paragraph — more complex storage for a case the lexicon already covers.

## 6. Rendering

- Server-side only (EntryView/AttributeTable/InteractiveText are server components; nothing new ships to the
  browser except fewer `<a>` elements).
- Per entry page, in addition to today's entity query: (1) the entry's `entity_text_tags` rows (typ. 5 KB, max
  ~100 KB); (2) the name index — id, slug, name, aliases + their stored keys for all entries (≈ 25–40 KB, 822
  forms); (3) `tag_lexicon` rows for the page's distinct forms (≤ ~1,300 for the largest entry). (2) and (3)
  can run in parallel; wrap in React `cache()` per request.
- CPU: trie build ~1.3 ms, matching ~2.3 ms for the largest entry (measured in investigation C); POS rule is a
  linear pass. Cost is dominated by the extra DB round trip(s), not CPU.
- Caching across requests: the page is dynamic (login state). The name index could later use Next 16
  `'use cache'` with a tag revalidated by website writes — but `npm run tag`/`npm run import` run on the PC and
  cannot call `revalidateTag`, so a short cache life is needed. Recommend uncached first; measure in V4 (check
  `node_modules/next/dist/docs/` before using `'use cache'`).
- Link targets: unique entity match → `/entry/<slug>` (`entryHref`); same form on several entities (Weapons,
  Propulsion, Ereshkigal) → `/search?q=<phrase as written>`; viewed entry → plain; other linked words →
  `/search?q=<surface word>` as today. Optionally give entry links a distinct style from search links (V4).

## 7. Risks (ranked)

1. **Rule 2 does not deliver the owner's intended `крила`/`Утробата` split** (measured DF 5 vs 3). Needs an owner
   choice; the homograph rule depends on Stanza tagging `се е крила` as VERB (prediction).
2. **Names that are ordinary words link to the wrong entry** (`Бездната` → night club in the owner's own example;
   `Гласът`, `Света`, `Планетата` exact forms). Rules reduce but cannot remove it.
3. **Tagger behaviour on this text is unmeasured**: informal, typo-rich, code-switched, verbless fragments; UPOS
   99 % on news-style BTB will be lower here. Sentence-initial invented names, Latin words in Bulgarian
   sentences (X), and `Та` at sentence start (CCONJ vs caste) are the likely error spots.
4. **Staleness after website edits**: links degrade to the lexicon fallback until the owner runs
   `npm run tag --changed`; the owner may forget. The page should not show anything to readers; consider an
   indicator for logged-in users.
5. **DF quirks**: duplicated passages inflate DF; English corpus too small for a shared N; DF changes when other
   entries change (a word can become linked/unlinked without its entry being edited).
6. **Offset alignment** between Node tokenisation, folding/masking and Python: any mismatch corrupts rendering.
   Mitigated by pretokenising in Node and character-for-character folding; needs a round-trip test
   (join of segments = original text, as today).
7. **Production writes**: two new tables via the guarded migration; the guard's `NEW_TABLES` must be extended;
   tag writes are large but only to the new tables. Re-tag must be idempotent.
8. **Render cost**: +1–2 queries per entry page; small payloads. Low.

## Questions for the owner

1. **`крила` vs `Утробата`.** Measured: the noun lemma `крило` is in 5 entries, `утроба` in 3, so a frequency
   threshold alone cannot make `крила` plain and keep `Утробата` linked. Choose:
   (a) N = 3 **plus a homograph rule** — a common noun stays plain if the same written form is used as a verb
   anywhere in the entries (`крила` is a verb in "се е крила", Гличи/Кагрон) — *recommended*; result:
   `крила`, `процедурата`, `люлка` plain; `Утробата`, `пробуждане`, `погледа` linked;
   (b) N = 3 without it — `крила` stays linked;
   (c) N = 6 — `крила` plain but also `Утробата`, `пробуждане`, `погледа`, `процедурата`, `люлка`.
   Sentence: „…Утробата ще стане люлка, а люлката крила.“ Best guess: (a).
2. **`Бездната`** in „Бездната ще трепери когато срещне погледа му“ matches the entry `Бездната` (the club in
   Венор), so it would link to the club page. Accept (names always link), or should a name that is also an
   ordinary word link to its entry only when it is capitalised **mid-sentence** (at a sentence start it would
   then be treated as an ordinary noun → search)? Best guess: the mid-sentence rule for such names, plus
   lowercase `бездната` (the abyss, in К‘саро) never linking to the club.
3. **Caste `Та` at a sentence start.** All 18 standalone `Та` in the entries are the caste, 4 at a sentence start
   ("Та са боклуци.", „Та започват от 1 милиард“). If Stanza tags them as the conjunction, may every capitalised
   standalone `Та` be treated as the caste (the log has ~3 sentence-initial conjunction uses, e.g. „Та
   благодарение на това…“, which would then be wrongly linked)? Best guess: yes.
4. **Ordinary adjectives** (`жълти`, `космически`, `древен`) — plain? Decision 7 covers only adjectives from
   names. Best guess: plain.
5. **English threshold.** There are only 12 English entries; the same N would unlink most English nouns (e.g.
   `maneuver`, `automation` in Thrusters). Use a lower N for English (2) or link every English noun? Best guess:
   N = 2, tuned on the evaluation set.
