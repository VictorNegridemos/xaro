# 05 — Verification iteration 3 (final), R3-Q (linking quality)

Verifier `r3q`, 2026-11-30, branch `word-linking`, HEAD `a8c3b3e`. Read-only. Every DB access ran in a READ ONLY
transaction: `scripts/linking-eval.ts`, plus two scratch scripts in `.tmp-r3q/` (now deleted). One script dumped
`explainText` for every word of every non-name field, with the stored tags, exactly as the page calls it. The other
counted the entity sources. I fetched all 448 `/entry/<slug>` pages from the orchestrator's dev server at
`http://localhost:3000`. I used one browser-pane tab of my own and closed it afterwards. **No rows were written.**

Scratch outputs are in `C:\Users\nkara\AppData\Local\Temp\claude\babdbf6c0deb4596\2ba05b36-9dcf-4842-a31f-141d6e8b8940\scratchpad\r3q\`:
- `words.tsv`: every word with its decision, rule, UPOS and context.
- `all.txt`: every rendered page, with `[[entry→slug]]` and `{{search}}` marked.
- `spans.txt`: the multi-word entry spans.

## Summary

| # | Check | Result |
|---|---|---|
| 1a | `npx tsx scripts/linking-eval.ts` | **PASS**: owner example 24/24; bg 120/120, en 62/62; precision and recall 100 %; 0 fallback |
| 1b | `/entry/record-19` rendered | **PASS** |
| 2a | Round-2 failures and the round-7 answers, on the real pages | **PASS** (every item) |
| 2b | Other effects of decision 35 (compound prepositions) | **FAIL minor** (F1) and questions |
| 2c | Other effects of decision 37 (English attributive adjectives) | **FAIL minor** (F2) and questions |
| 2d | Other effects of decision 38 (informal words) | **PASS**: only `alky` is affected |
| 2e | Other effects of decision 39 (adjective attribute values) | **FAIL minor** (F3) |
| 2f | Other effects of decision 40 (sentence-start PROPN) | **PASS** (1 question) |
| 3 | Regression of the round-1 and round-2 checks | **PASS** |
| 4 | Source name hidden | **PASS** |
| 5 | Eye review of 8 new entries (6 bg, 2 en) | done; no wrong entry links; questions below |

Totals: **9 PASS, 3 FAIL** (all minor). There are no blockers and no major failures.

The word decisions are identical to the orchestrator's post-fix-round-2 dump (`scratchpad\fr2\after-stored.tsv`):
63,999 words, 0 differences in decision, rule or UPOS. Word totals are entry 3,813, search 11,559 and plain 48,627.

## 1. Evaluation and owner example — PASS

`npx tsx scripts/linking-eval.ts` exited 0.
- Data: 448 entities, 2,711 tag rows, 11,394 lexicon rows; lexicon built 2026-11-30T16:38:05Z.
- Name index: 814 forms.
- Owner example: 24/24, and `крила` is plain by the rule `noun-verb-lookalike`.
- Scores: bg entry 24/24, search 39/39, plain 57/57; en entry 2/2, search 13/13, plain 47/47.
- Fallback items: 0 of 183.

Rendered `/entry/record-19` (exact links as the decisions require):
- Summary: {Съобщението}, [Ка-Рекаду→character-102], {помощта}, [Року 44.1→44].
- Body search links: Съобщението, Сигналът, пробуждане, детето, Бездната (sentence start) and погледа.
- Every other body word is plain: Утробата, процедурата, люлка, люлката, крила and every verb.

## 2a. Round-2 failures and the owner's round-7 answers, on the real pages — PASS

Checked in the rendered HTML of all 448 pages and in `words.tsv`.

| Decision | Result |
|---|---|
| 32 „три пъти“ in lowercase | Plain on character-38 („поне три пъти по-дълги“) and creature-24 („до три пъти скоростта“). „Три пъти мигни“ still → triple-blink (faction-21, character-40). The span set equals round 2 minus `три пъти → triple-blink` only (234 spans) |
| 33 Храбрия at a sentence start | → character-43 on every other page (item-16, event-11, event-12, character-45 ×2, character-47, jagoda-migdal). The only plain uses are on character-43 itself (`self`) |
| 34 attribute value Конникът | item-22 Owner and creature-21 Rider → `/entry/character-63`. The plain uses are only on character-63 (`self`) |
| 35 благодарение на / по време на | Plain: благодарение ×6, време ×37, рамките ×15 (`compound-function-word`, 214 words in total) |
| 36 омедовия | → search on item-22; омедов → search on character-63 and creature-21 (`adj-name-derived`) |
| 37 custom / bronze | Plain (`adj-attributive`): custom on character-80 and location-52; bronze on event-27 and event-28. `gold` on event-2 is also plain |
| 38 alky | Plain (`informal-word`) on olkor. shortsword, flashbang, cantrip and nailgun stay search links |
| 39 мъртъв / синя / ly | All 7 Status „мъртъв“ values are plain; синя ×14 plain (faction-11 „бледо синя“, location-39 „тъмно синя“); ly ×2 plain (`unit-or-number-word`) |
| 40 Бил / Тернарна / Докинг / Бос | All plain: Бил (participle), Тернарна (adj), Докинг (adj), Бос (noun-low-df). Мил ×2 and Zero-g are also plain |

## 2b–2f. Sampling the new general rules across all 448 pages

### F1 (minor): decision 35's list misses „в близост до“ and similar compound prepositions

`COMPOUND_FUNCTION_PHRASES` is a closed list. „в близост до“ ("near") is a compound preposition of the same kind
as „благодарение на“, but `близост` is still a search link 7 times, on location-46, item-26, 6719, record-7,
location-22 and location-35.

Reproduce: in `/entry/location-46`, look for „в {{близост}} до“.

Suggested fix: add „в близост до“, and decide the idioms in Q1 and add them too.

Other fixed phrases whose noun is still a search link:

| Phrase | Linked word | Count | Pages |
|---|---|---|---|
| „от време на време“ ("from time to time", adverbial) | време | 14 | olkor |
| „в момента“ ("currently") | момента | 2 | other, 44 |
| „в замяна (на)“ | замяна | 3 | character-80, character-36, record-9 |
| „под формата на“ | формата | 1 | other-3 |
| „в края на“ | края | 2 | record-10, record-12 |
| „на път“ ("on its way", event-18 „с флагшип на път“) | път | — | event-18 |
| „на име“ ("named", character-52 „животно на име Мадра“) | име | — | character-52 |

„с помощта на“ is a search link on purpose (owner example). I found no false positive of the list itself: every one
of the 214 matched words is inside a real compound function phrase.

### F2 (minor): an English adjective mis-tagged NOUN is still a search link

„в **habitable** зоната“ (9012, 9012-2) is a search link (`noun-df`, NOUN). It is an adjectival use exactly like
`custom`, but `habitable` is not in `EN_ATTRIBUTIVE_WORDS`.

Suggested fix: add `habitable`, or treat an English word whose vocabulary class is adjective as attributive.

Other English modifier uses that are search links, for the owner to decide (Q2):
- `net` in „net worth“ (character-83, character-102).
- `emergency` in „emergency power“ (technology-7, item-18).
- `piercing` and `slashing` as damage types (pulse-rifle, rug-of-smothering, mortisium-warglaive).
- `grade` in „military grade encryption“ (character-80, faction-38).

### F3 (minor): decision 39 misses the attribute value „син“ ("blue")

`/entry/location-13`, Corridors „{{син}} (научен), лилав (културен)“: `син` → search (`noun-df`, NOUN). The lexicon's
usual class for `син` is NOUN ("son"), so the ADJ test of decision 39 cannot catch it. `лилав` in the same value is
plain.

Suggested fix: a colour-adjective list (син/синя/синьо/сини, червен …) for attribute values, or tag the value
together with its label.

In body text, `мъртъв` is still a search link 3 times:
- location-33 „излиза само мъртъв“.
- character-60 „го намира мъртъв“.
- character-89 „пада мъртъв“.

This is documented in the execution log as outside decision 39, but it contradicts decision 15 (ordinary adjectives
plain). See Q3.

### Decision 38: only `alky` is affected — PASS

`informal-word` fires once, on olkor.

### Decision 40 — PASS

The 167 `propn` search links in Cyrillic are names or acronyms:
- Names: Руко, Хайзенберг, Навие-Стокс, Хасхиг, Крол, Фуинко, Земята and others.
- Acronyms: ИИ, ДНК, ОХ, РПГ.
- The record-7 phase names Тишина, Мрак and Огън, which are capitalised proper uses.

No verb or adjective remains. One borderline case: „**Лор** бележки за страха…“ (record-10 summary; „Лор“ = "lore")
is a search link. See Q4.

## 3. Regression — PASS

- **Pages:** all 448 pages return 200 and contain no error markup. They have 2,888 entry links and 11,559 search
  links, the same as the Fix round 2 log. There are 0 self links and 0 links to unknown slugs.
- **No lowercase PROPN search links:** the `propn` rule links 0 lowercase words. The lowercase PROPN words that are
  linked are noun-oov search links (ettin, cervidae, bulette, nalfeshnee, cantrip, nailgun) and invented names that
  link to their entries (warglaive, коднинг, пейа).
- **English in Bulgarian text:** `of` is plain ×31, and links only inside the names „rug of smothering“ and „demon
  lord of rats“. Effect and dial are plain.
- **Ordinary phrases:**
  - Exact only: three phrases stay unlinked; пътя ×20, сърца ×5 and буря ×4 are search links.
  - Article-only variants link to their entries. „търговския съюз“ → faction-20 (event-18), and „бялото сърце“ →
    item-19 (event-13).
- **Castes:** Ал, Ка, Та and Ву → record-15 (6/22/16/6). They are plain only on their own page.
- **Pronouns:** тя/Тя/нея are plain ×295. The сам family is plain.
- **Numbers:** numbers link only inside name spans (Року 41, Cargo 2, 6 космически станции) or as aliases of 3 or
  more digits.
- **Units:** the only linked unit word is `пъти` inside „Три пъти мигни“.
- **Shared names:** Ereshkigal, Propulsion and Weapons occur only on their own pages, where they are plain.
  `репрограматора` is a `shared-name` search link.
- **даморт:** → faction-10 ×18.
- **Status words:** Offline and Online are plain ×27.

## 4. Source name — PASS

- 0 of 448 page HTMLs contain the campaign log's file name, in either the HTML or the RSC payload.
- The DB (read-only) has 0 entities whose text contains the campaign log's file name, and `import_sources` #36 has filename `unknown`.
- Every one of the 424 entities with a `source_id` shows `Source: unknown`. The 24 entities without a source show no
  Source line.
- `[Addendum · unknown]` appears exactly once on each of core, k82aca, lena, napones, olkor, thrusters, warp and
  yaraslav. It is plain on every page: it is masked and produces no word, and no link touches it.

## 5. Eye review (own browser tab plus the rendered link markup)

The pages were picked by a seeded random choice from bodies of 60–250 words that are mostly Bulgarian and whose slug
appears in no `docs/word-linking/*.md`. The two English picks are the only mostly-English bodies that were not
reviewed before. Both are very short.

| Entry | Wrong links | Wrong plain | Notes |
|---|---|---|---|
| event-18 | (Q5) `път` in „флагшип на път“ | — | Растек, търговския съюз, Бедняка, Нортиа, Суребу → entries; суребски → search. Q6: sentence-start „Беднякът“ → search |
| item-13 | — | — | Ариансу/Арйансу → faction-14; Дамортски → search |
| event-13 | — | — | „родното място на К‘саро“ → location-34; Безликия → character; „бялото сърце“ → item-19 |
| character-105 | — | — | own name Та-Бери plain; Та-Скали, Ву-Тейх, Ал-Каликомод and емералдинка → entries |
| other-29 | — | — | own aliases мъглата / дълбоката мъгла plain; „другия свят“ → x-aro (the owner's own lowercase alias); анунаки → faction-25 |
| character-52 | (Q5) `име` in „на име Мадра“ | — | Ифреан, Мадра, суребец, Олка → entries; Фуинко → search |
| alex-is-an-intergalactic-horror (en) | — | — | `nightmare` → search (noun, in ≥ 2 entries) |
| interspace-deathgoop (en) | — | — | Htelek and Mari → search (PROPN) |

The page `/entry/event-18` in the browser pane: it rendered correctly, and the entry and search underlines were
visible. The tab was closed.

## Questions for the owner

1. **Fixed idioms with a noun** (see F1). Should the noun be plain, as for „по време на“?
   - „от време на време едно от тях светва в зелено“ (olkor, 14 words).
   - „В момента К‘саро няма оръжия“ (other).
   - „в замяна на“, „под формата на“, „в края на“.

   My guess: plain for all; „в близост до“ certainly plain.
2. **English nouns used as modifiers:**
   - „net worth“ (character-102), „emergency power“ (technology-7).
   - „3d4 piercing“ (pulse-rifle), „military grade encryption“ (character-80).

   My guess: `habitable` plain (F2); net, piercing and slashing plain; emergency and grade are acceptable either
   way.
3. **Body `мъртъв`** („Изведнъж пада мъртъв“, character-89; „излиза само мъртъв“, location-33; „го намира мъртъв“,
   character-60). These are search links today. My guess: plain, as an ordinary adjective (decision 15).
4. **„Лор бележки за страха от празнотата на космоса“** (record-10 summary). „Лор“ = lore, and it is a search link
   today. My guess: plain or search are both acceptable. It is a common noun with a low DF, so plain.
5. **„с флагшип на път“** (event-18, "on its way") and **„животно на име Мадра“** (character-52, "named"). Both
   nouns are search links. My guess: plain (idioms).
6. **„Беднякът“ at a sentence start** („Беднякът очаква 11 фрегати…“, event-18; also character-43 and
   technology-12).
   - Today it is a search link at a sentence start, while it → character-60 mid-sentence and in the form „Бедняка“.
   - Its lowercase use „да живее беднякът!“ (on its own page) is the name in a chant, which sets `lower_seen`.

   My guess: the entry character-60, as for Мал and Храбрия (decision 28/33).
