# 05 — Verification iteration 2, R2-Q (linking quality)

Verifier `r2q`, 2026-11-30, branch `word-linking`, HEAD `5f267be`. Read-only. Every DB access ran in a READ ONLY
transaction: `linking-eval.ts`, `tag.ts --status`, and two scratch scripts in `.tmp-r2q/` (now deleted). The scratch
scripts dumped `explainText` for every word of every field with the stored tags, plus the name index and the lexicon
forms. I fetched all 448 `/entry/<slug>` pages from the orchestrator's dev server at `http://localhost:3000`. I used
one browser-pane tab of my own; it was reset to desktop size and closed afterwards. No rows were written.

Data: 63,999 words, 0 fields on the fallback. Rendered: 448 pages, all 200, no error markup. 2,876 entry links and
11,655 search links (the same as the Fix round 1b log), 0 self links, 0 links to slugs that do not exist.

## Summary

| # | Check | Result |
|---|---|---|
| 1a | `npx tsx scripts/linking-eval.ts --all` (stored tags) | **PASS**: owner example 24/24; bg 103/103, en 58/58; precision and recall 100 %; 0 fallback |
| 1b | Owner example `/entry/record-19` (rendered) | **PASS** |
| 2a | No lowercase PROPN search links | **PASS** |
| 2b | English words in Bulgarian text (15 spot checks) | **PASS** (2 questions) |
| 2c | Ordinary adjectives not linked as name-derived | **PASS** for `adj-name-derived`; see F2, F3 |
| 2d | три пътя / бели сърца / ледена буря unlinked | **PASS**; but see **F1** |
| 2e | Article-only phrases → their entries | **PASS** |
| 2f | сам / Offline / Online / Effect / dial plain | **PASS** |
| 2g | Мал at a sentence start → entry; Бездната (owner example) → search | **PASS**; see F4 |
| 2h | annunaki-type words → search | **PASS** (1 question) |
| 2i | Other effects of decisions 27–29 and 31 | 1 minor FAIL (F5) and questions; the rest are listed below |
| 3 | Eye review: 10 entries not reviewed in round 1 | done; findings feed F1–F3 and F5 |
| 4 | Search-link underline at rest, entry vs search | **PASS**: 4.67:1 |
| 5 | `npx tsx scripts/tag.ts --status` | **PASS**: exit 0, with checksums |

Totals: **13 PASS, 5 FAIL** (1 major, 4 minor).

## 1. Evaluation and owner example

`npx tsx scripts/linking-eval.ts --all` exited 0. The data are 448 entities, 2,711 tag rows and 11,394 lexicon rows;
the lexicon was built at 2026-11-30T15:31:24Z. Every class in both languages scores 100 %. The owner example scores
24/24, and `крила` is plain by the rule `noun-verb-lookalike`.

Rendered `/entry/record-19`:
- Body search links: exactly Съобщението, Сигналът, пробуждане, детето, Бездната (sentence start) and погледа.
- Every other word of the body is plain, including Утробата, процедурата, люлка, люлката, крила and every verb.
- Summary: Ка-Рекаду → `/entry/character-102`, Року 44.1 → `/entry/44`; Съобщението and помощта → search.

## 2. Round-1 failures and the new general rules

### 2a. Lowercase PROPN search links

There are now 0 lowercase PROPN search links. The lowercase PROPN words that are still linked are all legitimate:
- noun-oov search links: ettin, cervidae, bulette, nalfeshnee, cantrip, nailgun.
- Invented names → entry: коднинг, пейа, warglaive.

### 2b. English words inside Bulgarian text (15 spot checks, all as the English rules say)

| Word | Result | Example |
|---|---|---|
| of | plain ×31 | `of` inside the entry name „rug of smothering“ links as part of that span |
| young, red, deep, cold, vicious, uncommon, senior, military, bad | plain (ADJ) | young: event-27; deep: „deep space“ on faction-5 |
| NOW | plain (ADV) | technology-4, 9012 |
| whitelisted, done | plain (participle) | |
| save, merge, build, lead | plain (VERB) | |
| wyrmling | search ×3 (noun, in ≥ 2 entries) | faction, event-2 |
| aboleth | search (noun-oov ×2; PROPN ×1 on character-50) | |
| firmware, update | search (noun, in ≥ 2 entries) | |
| bugbear | plain (1 entry) | |

The rendered pages agree: none of these words is linked except wyrmling and aboleth.

Questions for the owner:
- „своя **custom** софтуер“ (character-80, location-52): `custom` is used as an adjective, but the model tags the
  isolated word as a NOUN, so it becomes a search link.
- „young **bronze** dragon“ (event-27, event-28): `bronze` is a modifier here and is linked to search.

### 2c. Ordinary adjectives

Every `adj-name-derived` link is a real derivation from a name:
- дамортски (all forms, 61 in total), даморски.
- суребски (all forms, 35).
- дисеанските, аматска, ласутски.

The 11 false positives from round 1 are gone: търговски, изследователска, химическа, кралското, аматьорска and the
others.

Ordinary adjectives still get linked by two other routes; see **F2** and **F3**.

### 2d. Owner phrase examples

- „три пътя“: три plain, пътя search.
- „чисто бели сърца“: бели plain, сърца search.
- „ледена буря“: ледена plain, буря search.

None of them links to an entry. But see **F1**.

### 2e. Article-only phrases (decision 31)

These link to their entries:
- „търговския съюз“ → faction-20 (9 spans) and „търговският съюз“ (3).
- „разрушения ускорител“ → technology-4 (10).
- „бинарна система“ → location-11 (9) and „бинарната система“ (5); „бинарната система Апорис“ → location-18.
- „разрушения свят“ → location-12 (11).

I read all 235 distinct multi-word entry spans; spans.txt is in the scratchpad. Apart from F1, they are names or the
owner's own aliases, used in the right sense. Examples:
- „брат й“ → character-37 in „Л‘Амалах и брат й“.
- „огромни машини“ and „машините под планетата“ → character-36.
- „автоматично оръжие“ → pulse-rifle.

Decision 31 added one link that was not in the 33 phrases: „малък warp drive“ → Малкият warp drive (×2). Its contexts,
„планират малък warp drive“ and „могат да построят малък warp drive“, look right.

### 2f. Decision 27

None of these words is linked anywhere in the rendered pages:
- The сам family (сам ×28, сами ×7, сама ×6, само ×118, самият, самата and others): all plain (`pronoun`).
- Offline / offline / Online / онлайн: 27 words, all plain (`status-word`).
- `generic-noun`: Effect (inertia-wave-emitter) and „observer effect“ ×2 (character-8).
- dial: VERB, plain.

### 2g. Decision 28

- Мал at a sentence start → character-36 (10 times; for example location-26 „Мал е направила…“).
- Бездната at a sentence start on record-19 → search.

26 ordinary-class forms are now "name only" at a sentence start:
- People and places: Мал, Моро, Дир, Финки, Ваих, Ягода, Кик, Гра, Селин, Камели, Вен, Дан, Карл, Мани, Бедняка,
  Дадо.
- Others: ЛЕЦ, Року, БЗР, Chak, Jagoda, Kal, Kik, Lena, Migdal, Лена.

I saw none of them used as a common word. The rule misses one Мал-type name; see **F4**.

### 2h. Decision 29

annunaki → search. The rule links 13 words:

| Word | Page | Assessment |
|---|---|---|
| annunaki | ereshkigal | as intended |
| Demort | napones | name-like; fine |
| alky | olkor | „once as an alky“: slang or a typo for "ally", not a name. **Question** |
| ettin, aboleth ×2, bulette, nalfeshnee | | D&D monster kinds; fine |
| cervidae | creature-4 | fine |
| shortsword, flashbang, cantrip, nailgun | | ordinary English game nouns, not invented names. **Question**: keep these search links? |

## Failures

### F1 (major): the lowercase phrase „три пъти“ ("three times") links to the character Triple Blink

`triple-blink` has the alias „Три пъти“. The exact-spelling match of decision 26 is case-insensitive, so ordinary text
links to that entry:
- `/entry/character-38`: „пръстите му са поне [[три пъти]] по-дълги от човешките“.
- `/entry/creature-24`: „скок до [[три пъти]] скоростта“.

Both are wrong entry links. The owner's own example (три пътя ≠ Три пъти) shows that this alias is not meant to
catch the common phrase. `пъти` is even in `UNIT_SURFACES` (`src/lib/linking/rules.ts:39`), and `три` is a number
word. The phrase is accepted at `src/lib/linking/link.ts:201` before the word rules run.

Suggested fix: a phrase whose content words are all numbers, number words or unit words should match only when it is
capitalised mid-sentence, or never as a lowercase match. That keeps „Три пъти мигни“ and the mid-sentence
„Три пъти“ links. Owner question Q1.

### F2 (minor): a capitalised PROPN mis-tag at a sentence start becomes a search link whatever its real class

`link.ts:320` corrects only lowercase PROPN. At a sentence start the tagger also tags verbs and adjectives as PROPN:

| Page | Text | Real class |
|---|---|---|
| `/entry/character-84` | „{{Бил}} е много активен в политически форуми“ | AUX/verb |
| `/entry/location-46` | „{{Тернарна}} звездна система…“ | ADJ |
| `/entry/item-4` | „{{Докинг}} точките са затворени“ | ADJ in the lexicon |

The same route also links low-DF nouns that the noun rule would leave plain: „{{Бос}} от последната вълна“
(demon-lord-of-rats, 2 entries < N = 3).

Suggested fix: for a sentence-initial PROPN whose lexicon form has `lowerSeen` and a usual UPOS other than PROPN,
decide by that usual class, mirroring the lowercase rule. Known names are already matched earlier.

### F3 (minor): adjective attribute values tagged NOUN become search links

Short attribute values lose the sentence context, so the model tags these adjectives as nouns:
- `мъртъв`: 7 Status attribute values and 3 times in bodies (for example `/entry/character-38`, Status „{{мъртъв}}“).
- `синя`: faction-11, location-39.
- `Тайна`: location-38.

These are ordinary adjectives, which decision 15 keeps plain. For `мъртъв` the lexicon form itself is NOUN (13
entries), so the lexicon cannot correct it.

Suggested fix: a lemma or word list of adjectives, or tag attribute values together with their label.

### F4 (minor): „Храбрия“ (character-43's alias) misses at a sentence start

„Храбрия“ is used only as the name of character-43. It is lowercase only inside „храбрия откривател“, which is
character-43's full name. So `lowerSeen` is true and the decision 28 test (`nameOnlyWord`, `link.ts:156`) fails.

At a sentence start it gives inconsistent results: 6 search links and 1 plain word, while mid-sentence it links to the
entry. The pages:
- item-16, character-45 (×2), character-47, event-11, event-12, jagoda-migdal.
- On character-45, „Храбрия му препоръчва…“ is plain (tagged ADJ).

Suggested fix: ignore lowercase uses that occur inside a matched name of the same entity when computing name-only.
Owner question Q2.

### F5 (minor): the unit „ly“ (light-years) is a search link

`/entry/technology-8` attributes: „1 kg / 100 {{ly}}“; the distance attribute has it a second time. Decision 5 keeps
units plain.

Suggested fix: add `ly` (and `lyr`) to `TIME_UNITS` in `rules.ts:34`.

## 3. Eye review (own browser tab plus the rendered link markup)

The entries were picked by a seeded random choice from bodies of 60–250 words, excluding every entry named in
05-sample-20.md and the round-1 reports. That excludes all six mostly-English entries with more than 20 words, so the
two English picks are the next most English ones.

| Entry | Wrong links | Wrong plain | Notes |
|---|---|---|---|
| technology-8 | `ly` ×2 (F5) | — | lowercase `warp` → search (decision 16); гама темпора частици → other-10; Треди and Ак‘Рог → entries |
| character-38 | „три пъти“ → triple-blink (F1); Status `мъртъв` (F3) | — | Тзел, Л‘Амалах, брат й and Гривната с остриета are correct |
| technology-9 | — | — | own alias Машинките plain; „Паячко сам“ plain; Тензинът → other-16. Q4: `благодарение` |
| faction-23 | — | — | Дисеан, дамортите, „капсулите на Дисеан“, „нинкигал комуникация“ correct; `дукса` (lowercase alias) → search; „power armor“ → search (English nouns) |
| location-23 | — | — | own alias plain; Ягода ×4 → entry; „white egret orchid“ → creature-12 |
| record-18 | — | — | „машините под планетата“ → character-36; Крол (PROPN) → search |
| item-24 | — | — | дамортски → search; 3532 → entry; 0247 plain |
| item-22 | — | (Q3) | Q3: Owner attribute „Конникът“ |
| the-joy-eater (en) | — | — | all plain, which is correct for this text |
| lena (en) | — | — | K82ACA and X'aro → entries; Science (PROPN) → search; Officer plain; own name ЛЕНА plain |

## 4. Underline visibility — PASS

Measured with `getComputedStyle` on `/entry/character-38`, in my own tab at 375×812, then reset to desktop and closed:
- `.searchLink`: `underline dotted rgb(98,128,114) 1px`, offset 4.5px. The background of every search link is
  rgb(5,7,6). Contrast **4.67:1** (≥ 3:1).
- `.entryLink`: `underline solid rgb(111,158,63) 1px`. Contrast 6.39:1.

The two kinds differ by line style and by hue, and both were clearly visible at rest in the screenshot.

## 5. `--status` — PASS

`npx tsx scripts/tag.ts --status` exited 0:
- fresh 2711, stale 0, missing 0, orphan 0, invalid 0.
- tagger `stanza-1.15.1/bg-1.15.0/en-1.15.0/tok-1/route-2`.
- lexicon built 2026-11-30T15:31:24.383Z.
- checksums: entity_text_tags 2711 rows, md5 7799e54e7f2c08f943c3603c961736dd; tag_lexicon 11393 rows, md5
  0332174a728e695c43611771a2fced6b.

These match the Fix round 1 log.

## Questions for the owner

1. **„три пъти“ in lowercase** („пръстите му са поне три пъти по-дълги“, character-38; „скок до три пъти скоростта“,
   creature-24). It links to Triple Blink today. My guess: plain or search, never the entry (F1).
2. **„Храбрия“ at a sentence start** („Храбрия се оплаква, че не са евтини.“, item-16). Today it is a search link,
   and once plain. My guess: the entry character-43, as for Мал (F4).
3. **Attribute value equal to an ordinary-word name**: item-22 Owner „Конникът“ is a search link (decision 13, value
   start), while the summary's „Конникът пише…“ goes to character-63. My guess: the entry for a whole attribute value.
4. **„благодарение на“** ("thanks to", a compound preposition): „Прототипът е създаден благодарение на странен
   артефакт“ (technology-9). Today it is a search link. My guess: plain.
5. **„омедовия под“** (item-22; also „гладкия омедов под“ on character-63): this adjective from the name Омед is
   plain. Decision 15 allows name-derived adjectives to link. My guess: search.
6. **`custom`** („своя custom софтуер“) and **`bronze`** („young bronze dragon“): today both are search links. My
   guess: plain (adjectival use).
7. **Decision 29 side effects**: `alky` („once as an alky“, olkor) and `shortsword`, `flashbang`, `cantrip`,
   `nailgun` are search links although they are not invented names. My guess: alky plain; the others are acceptable.
