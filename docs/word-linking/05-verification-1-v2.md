# 05 — Verification iteration 1, V2 (linking quality)

Verifier `v2`, 2026-11-30, branch `word-linking` (HEAD `3abc65e`). Read-only: every DB access went through READ ONLY
transactions (`linking-eval.ts`, `tag.ts --status`, plus scratch scripts in `.tmp-v2/`, which have been deleted). No rows
written. Dev server used: the orchestrator's `http://localhost:3000`, with one browser-pane tab of my own that I closed.

Method in short:
- I fetched all 448 `/entry/<slug>` pages over HTTP (all 200) and parsed the links inside `<article>`.
  `.entryLink` = entry link, `.searchLink` = search link.
- A scratch script ran `explainText` over every summary, body and attribute field with the **stored** tags: 64,009 words,
  0 fields on the fallback. That gives the UPOS and the deciding rule for every word.
- The rendered pages agree with that script. Both show 2,852 entry links and 11,811 search links. (The script also counts
  the words inside multi-word spans, so its entry count is 3,785.)

## Summary

| # | Check | Result |
|---|---|---|
| 1a | `linking-eval` on stored tags | **PASS**: identical to Step 3b |
| 1b | `tag.ts --status` | **FAIL** (minor): crash confirmed, exit 1 |
| 2a | Owner example `/entry/record-19` | **PASS** |
| 2b | No self links (all 448 pages) | **PASS**: 0 |
| 2c | Entry links point to the right entry (sample of 20) | **PASS**: 20/20 |
| 2d | Entry-link targets, full scan of 2,852 links | **FAIL** (minor): 1 wrong target, 1 questionable |
| 3a | Castes Ал/Ка/Та/Ву linked; lowercase `та` plain | **PASS** |
| 3b | Pronoun aliases тя/нея plain | **PASS** |
| 3c | Numbers plain except inside entry names | **PASS** |
| 3d | Time and unit words plain | **PASS** (1 question) |
| 3e | Ordinary adjectives plain; name-derived adjectives linkable | **FAIL** (minor): 11 ordinary adjectives linked |
| 3f | Participles (`оцелели`) plain | **PASS** |
| 3g | Shared names → search; plain on their own pages | **PASS** |
| 3h | `даморт` → faction-10 | **PASS** |
| 3i | `1-ва ЛЕЦ` on creature-5 → entry `1` | **PASS** |
| 3j | `LAS-32 ‘croc’` plain on its own page | **PASS** |
| 3k | Spelling variants → К‘саро's entry | **PASS** |
| 3l | Addendum marker plain | **PASS** |
| 3m | English entries sensible | **PASS with notes** |
| 3n | Latin or mis-tagged words inside Bulgarian text (found during review) | **FAIL** (major): 228 PROPN search links regardless of real part of speech |
| 4 | Eye review: 10 Bulgarian + 5 English entries | done; findings below |
| 5 | Staleness fallback | **PASS** |

Totals: **15 PASS** (1 of them with notes) **and 4 FAIL** (1 major, 3 minor), plus the eye review in check 4.

---

## 1. Evaluation against stored production tags

Command: `npx tsx scripts/linking-eval.ts --all` (exit 0)

- Data loaded: 448 entities, 2,711 `entity_text_tags` rows (822 of them name/alias rows), 11,364 `tag_lexicon` rows,
  lexicon built 2026-11-30T14:53:30Z.
- 0 of 141 items used the fallback.
- Name index: 814 forms.

| | bg entry | bg search | bg plain | en entry | en search | en plain |
|---|---|---|---|---|---|---|
| correct / total | 16/16 | 34/34 | 38/38 | 2/2 | 12/13 | 35/37 |

Linked words (entry + search together):

| Language | Precision | Recall |
|---|---|---|
| Bulgarian | 100 % | 100 % |
| English | 87.5 % | 93.3 % |

- Wrong items: `en-33 Effect` (plain, want search), `en-36 Offline` (search, want plain), `en-52 dial` (PROPN → search,
  want plain).
- Owner example: **24/24**. `крила` is NOUN, lemma `крило`, and stays plain by rule `noun-verb-lookalike` (the lexicon
  form has `verb_seen true`).

Comparison with Step 3b (in-memory dry-run tags): **identical in every cell**, with the same three English misses and
24/24 for the owner example. There is no difference to explain: the real `--all` run produced the same tags and lexicon
as the dry run (the same 2,711 fields and 11,364 lexicon rows).

### 1b. `--status` crash — FAIL (minor)

`npx tsx scripts/tag.ts --status` prints the field, tagger and lexicon lines (fresh 2711, stale 0, missing 0, orphan 0,
invalid 0), then `FAILED — TypeError: status.metaBuiltAt.toISOString is not a function (nothing written)` with exit
code **1**. The checksum lines are never printed.

- Code: `scripts/lib/tagger/write.ts:216` types `built_at` as `Date`; `scripts/lib/tagger/report.ts:109` calls
  `.toISOString()`.
- Probable cause: `openScriptDb()` wraps the connection with `drizzle(sql)`. drizzle's postgres-js driver replaces the
  timestamp parsers, so `timestamptz` comes back as a string. `src/lib/data/word-links.ts` already guards against this
  with its `iso()` helper.
- Fix: `new Date(meta.built_at)` in `readStatus`, or `built_at::text` and print as is. Add a test with a string value.
- Reproduce: `npx tsx scripts/tag.ts --status`.

## 2. Rendering over HTTP

### 2a. Owner example (`http://localhost:3000/entry/record-19`) — PASS

The body renders as follows. `{{…}}` marks a search link; everything unmarked is plain:

> {{Съобщението}} гласи: „{{Сигналът}} дойде. Започва процедурата по {{пробуждане}} на {{детето}}. Утробата ще стане
> люлка, а люлката крила. {{Бездната}} ще трепери когато срещне {{погледа}} му“.

- Exactly Съобщението, Сигналът, пробуждане, детето, Бездната and погледа are search links.
- Бездната at the sentence start goes to search (decision 13).
- Утробата, процедурата, люлка, люлката, крила and every verb and conjunction are plain.
- The summary line links Ка-Рекаду → `/entry/character-102` and Року 44.1 → `/entry/44`.
- There is no link to `/entry/record-19`.
- I also checked this in the browser pane. Entry links are underlined; search links look like normal text at rest.

### 2b. Self links — PASS

0 of 2,852 entry links across all 448 pages point to the page's own slug. 0 point to a slug that does not exist.

### 2c. Sample of 20 entry links (10 entries × 2, pseudo-random) — PASS

Every link was compared with the target entry's name and aliases:

| Page | Link text → target | Matches |
|---|---|---|
| triple-blink | „метрото на разрушения свят“ → location-25 | name „Метрото на разрушения свят“ |
| triple-blink | „левитиращия тзел“ → character-38 | name „Левитиращият тзел“ |
| character-42 | „Алаги“ → character-21 (×2) | name „Алаги“ |
| faction-38 | „сателита на Верикатсу“ → item-32 | name „Сателитът на Верикатсу“ |
| faction-38 | „Амат“ → faction-34 | alias „Амат“ |
| location-31 | „система 8271“ → 8271 | name „Система 8271“ |
| location-31 | „К‘саро“ → other | name |
| record-13 | „Ваих“ → location-45 | name |
| record-13 | „Яилвис“ → character-68 | name |
| item-6 | „съюза Суребу“ → faction-13 | alias „съюза Суребу“ |
| item-6 | „Суребу“ → faction-13 | name |
| item-33 | „Тератон“ → faction-40 | name |
| item-33 | „Венор“ → location-49 | name |
| record-12 | „Иркала“ → character-67 | name |
| record-12 | „Ерешкигал“ → character-63 | alias |
| character-4 | „Сонмри“ → faction-7 (×2) | name |
| faction-7 | „Камели“ → character-4 | name |
| faction-7 | „К‘саро“ → other | name |

### 2d. Full scan of all 2,852 entry links — FAIL (minor)

A heuristic flagged 7 links whose text does not match the target's name or alias word for word. On reading them:

- **Wrong target:** on `/entry/1` (summary and body), the text „Има **три пътя** за влизане…“ ("three ways in") links
  `три пътя` → `/entry/triple-blink`.
  - That entry's alias is „Три пъти“ ("three times").
  - `пътя` and `пъти` share the lemma *път*, so the lemma-level match accepts the phrase.
  - The alias is made only of ordinary words.
  - Suggested fix: a name or alias whose tokens are all ordinary words (rank > 0) should match only on its exact
    surface, or only when capitalised mid-sentence, as decisions 13 and 16 already require for single words.
- **Questionable** (see Questions for the owner): `чисто бели сърца` (attribute `sign` of faction-25) →
  `/entry/item-19` „Бялото сърце“.
- Plausible inflected matches (OK):
  - `ледена буря` → event-4 „Ледените бури“
  - `черен кон` → creature-21 „Черният кон“
  - `дара на знанието` → item-11
  - `дара на звездите` → item-10

## 3. Rule checks on real pages

| Rule | Evidence |
|---|---|
| **Castes** | 50 links, all → `/entry/record-15` „Класовите префикси на Венор“ (aliases Ал, Ка, Ву, Та): Ка 22, Та 16, Ал 6, Ву 6. Example: `/entry/location-49` „Бездомните **Та** живеят…“ — the tagger says CCONJ, the link is still made (decision 14). Lowercase `та` is never linked on any page (0). A synthetic sentence through the production index, „…с Та и с Ал, Ка и Ву, та после…“, links the four castes and leaves `та` plain. |
| **Pronouns** | 0 links on тя, нея, той, него, му, ѝ, го and similar (5,015 words plain by rule `pronoun`). |
| **Numbers** | 2,270 words plain by rule `number`. Number-only links appear only where the number is an entry name or alias with 3+ digits (decision 17③). Examples: `/entry/location-42` 3532 → `/entry/3532` (alias „3532“); `/entry/location-39` „Ускорител 6719“ → `/entry/6719`; `/entry/character-74` 21-42 → creature-4 (alias „21-42“). The only search links containing digits are `CO2` (location-5) and `v3`. |
| **Time and units** | 1,125 words plain by rule `unit-or-number-word`. Example: `/entry/character-7` „Висок е 3.5 метра“ is plain. No link on годин*, ден, час*, минут*, км, метр*, милиард, light or time. |
| **Ordinary vs name-derived adjectives** | 4,929 adjectives plain. Name-derived adjectives are links: дамортски 29, суребски 15, ласутски 3, аматска 3 and others (`/entry/character-48` „{{суребска}} {{колония}}“). **FAIL, 11 false positives:** see F2 below. |
| **Participles** | 2,116 words plain by rule `participle`. Plain `оцелели` occurs 9 times. Its only link is `/entry/location-25` „„оцелели тук““ → location-27, where „оцелели тук“ is an alias (the inscription on the door), so this is correct. |
| **Shared names** | Ereshkigal, Propulsion and Weapons occur in text only on their own pages. They are plain there: `/entry/ereshkigal`, `/entry/fusion-drive` and `/entry/thrusters` („Propulsion system“), `/entry/rail-cannon` and `/entry/inertia-wave-emitter` („Weapons system“). Elsewhere „Weapons“ is only an attribute label. Synthetic sentences through the production index give `Ereshkigal`, `Propulsion` and `Weapons` → search in both a Bulgarian and an English sentence. |
| **даморт** | 17× `даморт` + 1× `Даморт` → `/entry/faction-10`. Example: `/entry/character-18`. A synthetic „един даморт“ also goes → faction-10, while `дамортски` → search. |
| **1-ва ЛЕЦ** | `/entry/creature-5`: „1-ва ЛЕЦ“ is one span → `/entry/1`. `ЛЕЦ` on its own → location-7 (`/entry/item`); `ЛЕЦ-овете` → location-7 (`/entry/location-6`). |
| **LAS-32 ‘croc’** | `/entry/las-32-croc`: no link on LAS-32 or croc, in the summary, the body or the alias line. |
| **Spelling variants** | 327 links `К‘саро` → `/entry/other` across the site. The variants `K’саро` (Latin K) and `Ксаро` occur only on К‘саро's own page, where they are plain as its own aliases. Synthetic: `K’саро` (Latin K), `К'саро`, `` К`саро ``, `Кʼсаро`, `К´саро` → all `/entry/other`. |
| **Addendum marker** | The Addendum marker (today `[Addendum · unknown]`) is plain on all 8 pages that have it (core, k82aca, lena, napones, olkor, thrusters, warp, yaraslav). |
| **English entries** | Reviewed in check 4. Sensible apart from the known misses `Offline` / `Online` (tagged NOUN, ≥ 2 entries, so linked) and `Effect`. |

### F1 (major): PROPN means "always a search link", but the Bulgarian tagger tags Latin words as PROPN

`link.ts:274-275` sends every PROPN to search. Inside Bulgarian sentences the Bulgarian model tags almost every Latin
word as PROPN, so English words of any part of speech become links. There are 228 lowercase PROPN search links (213
Latin, 15 Cyrillic).

Examples:

| Word | Page | Context |
|---|---|---|
| `of` | `/entry/character-80` | „sleight **of** hand“ |
| `young` | `/entry/event-27` | „**young** bronze dragon“ |
| `red` | `/entry/faction` | „**red** dragon wyrmling“ |
| `interdimensional` | `/entry/creature-13` | „force (**interdimensional**)“ |
| `deep` | | |
| `cold` | | |
| `vicious` | | |
| `uncommon` | | |
| `senior` | | |
| `military` | | |
| `custom` | | |
| `whitelisted` | | |
| `save` | | |
| `merge` | | |
| `build` | | |
| `lead` | | |
| `worth` | | |
| `now`, `done`, `bad` | `/entry/technology-4` | „(9012, **NOW**)“ |

Cyrillic words that the tagger mis-tags as PROPN become links in the same way:

| Word | Page | Context |
|---|---|---|
| `има` (verb) | `/entry/rug-of-smothering` | „В енкаунтъра **има** 10…“ |
| `както` (conjunction) | `/entry/rug-of-smothering` | |
| `резистентност` | `/entry/rug-of-smothering` | |
| `модифициран` (participle) | `/entry/creature-4` | attribute species |

These words are adjectives, prepositions, verbs and conjunctions. The owner's rule wants them plain.

Suggested fix (needs an owner or planner decision):
- A lowercase PROPN should not count as a name. Treat it as NOUN under the DF rule, or plain.
- And/or: re-tag Latin-script runs inside Bulgarian paragraphs with the English model, or use the English lexicon's UPOS
  for the lemma.

Capitalised PROPN (real names) would be unaffected.

### F2 (minor): `isNameDerivedAdjective` matches ordinary adjectives

`src/lib/linking/link.ts:239-244` accepts an adjective when its base is a prefix of a name's head (`h.key.startsWith(base)`)
or when its base starts with any name stem of 4+ letters (`base.startsWith(s)`). Ordinary adjectives that begin a
multi-word name, or that share a prefix with a short name, therefore become search links:

| Adjective | Pages | Matched name |
|---|---|---|
| `изследователска` ×3, `изследователски` ×2, `изследователско` ×1 | `/entry/location-62`, `/entry/faction-33` | „Изследователската станция в Хекса“, „Изследователският кораб на Наму“ |
| `търговски` ×2 | `/entry/item-6` „Търговски кораб на Суребу“ (also confirmed in the browser) | „Търговският съюз“ |
| `химическа` ×1 | `/entry/item-28` „химическа лаборатория“ | „Химическата лаборатория на Аклис“ |
| `кралското` ×1 | `/entry/faction-28` | stem of „Кралицата“ |
| `аматьорска` ×1 | `/entry/character-83` | stem of „Амат“ |

Suggested fix:
- Derive the base only from single-word, distinctive names (class `distinctive`, rank 0), never from the first word of a
  multi-word phrase.
- Require the base to equal the name stem, give or take a letter, instead of a prefix match. Under that rule `амат` +
  `ска` still matches, but `аматьор` does not.

### F3 (minor): wrong-target phrase alias

`три пътя` → triple-blink (see 2d).

## 4. Eye review (10 Bulgarian and 5 English entries)

Entries picked pseudo-randomly from bodies longer than 200 characters. Only 12 entries are mostly English and most have
short bodies, so the five English ones are almost all of them. I read the rendered link markup of each page; I opened
`record-19` and `item-6` in the browser pane.

| Entry | Wrongly linked | Wrongly plain | Notes |
|---|---|---|---|
| `/entry/character-7` | — | — | Пелиб and Ганти (unknown names) → search; Моро → entry. Own name Алаби is plain. „3.5 метра“ is plain. |
| `/entry/creature-13` | `interdimensional` (F1) | — | Мрака/Мрак (phase name) → search; Тзел → faction-16; aboleth → search. |
| `/entry/location-9` | — | — | Own name Дамортия and the alias „галактическата империя Дамортия“ are plain; дамортите → faction-10. |
| `/entry/faction-31` | — | (Q) `Самоубиец` | Ог → location-39; Ргиаб, Дъмаг → entries; own name Мидга is plain. |
| `/entry/technology-3` | — | — | алфа темпора → other-5; димезий → other-3; съществото отвъд → creature-4; own name лантанел/Лантанелът is plain. |
| `/entry/location-21` | — | — | коднинг/коднинга → technology. |
| `/entry/location-47` | — | — | дамортите → faction-10; Олкор, Напонес → entries; own name „Никс Танаморти“ is plain. |
| `/entry/location-26` | — | — | (Q) „{{Мал}} е направила…“ (sentence start → search) vs „…оставени от [[Мал]]“ (→ character-36). |
| `/entry/character-9` | — | — | Треди → character-8; „арктическата засада“ → event-2; own aliases plain. |
| `/entry/character-48` | — | — | суребец → faction-13; Крога, Ифреан, Мичеарт, Дунмахру, Йоспа, Безликия → entries. |
| `/entry/rail-cannon` | `Offline` (known en-36) | — | X'aro → other. Own alias Weapons is plain. |
| `/entry/inertia-wave-emitter` | `Offline` | — | „light second“ plain (decision 17④). |
| `/entry/alpha-tempora-monolayer` | `Online` (summary; the same word in the attribute is plain) | — | (Q) „crystalized {{alpha}} tempora particles“ — only `alpha` is linked. |
| `/entry/warp-drone-matrix` | `Online` | — | `FTL` → warp entry mid-sentence, search at the sentence start (decision ①); lowercase `warp`/`ftl` → search. |
| `/entry/ereshkigal` | — | (Q) `annunaki` | „{{Queen}} of {{Lies}}“ → search; own name plain. |

## 5. Staleness fallback — PASS

How a field is matched to its tags:
- `src/lib/linking/context.ts` `getEntryLinks` uses a field's stored tags only if
  `row.textHash === sha256Hex(text)` of the **live** text. Otherwise `tags = null`, and `linkText` uses the lexicon
  fallback and sets `usedFallback`.
- The tagger writes the same `sha256Hex(f.text)` (`scripts/lib/tagger/select.ts:40`).
- Name and alias tags use the same hash check (`name-index.ts:110`).
- The cache fingerprint includes `max(updated_at)` (`src/lib/data/word-links.ts:10-13`), so the name index rebuilds after
  any website edit.

Demonstrated without writing anything:
- A scratch script called the real `createLinkingCache` (production loaders, read-only) on `record-19`.
- With the stored body: `usedFallback=false`.
- With an **in-memory** body that had one trailing space added, or with `Сигналът` → `Сигналът нов`:
  `usedFallback=true`.
- The fallback produced the same six owner-example links, and `крила` stayed plain through the lexicon form row.
- No production entry was edited.

## Questions for the owner

1. **`бели сърца` → „Бялото сърце“ (item-19)?** faction-25, attribute `sign`: „чисто бели сърца“ ("pure white hearts").
   It links by lemma to the item „Бялото сърце“. My guess: wrong (a description, not the item).
2. **`частица` / `частици` as a measure?** For example „излъчва 1 частица димезий в секунда“ (`/entry/1`) and „до 10
   частици/сек“ (`/entry/item`). Today it is a search link (DF high). My guess: it is a count noun, so linking is
   acceptable.
3. **Sentence-start real-word names:** „Мал е направила безопасни места…“ (`/entry/location-26`) gives a search link,
   while „…оставени от Мал“ goes to character-36. This is correct under decision 17①, but it may look inconsistent.
   Keep it?
4. **`Самоубиец` plain?** „Самоубиец от Мидга извършва атентат.“ (`/entry/faction-31`) is plain because the noun
   appears in fewer than 3 entries. My guess: plain is correct under decision 11.
5. **English `annunaki` plain?** „leader of the annunaki“ (`/entry/ereshkigal`): tagged NOUN, appears in 1 entry, so
   plain. It is arguably a name (a people). My guess: link to search.
6. **„crystalized alpha tempora particles“** (`/entry/alpha-tempora-monolayer`): `alpha` → search, `tempora` plain. Should
   the English phrase „alpha tempora“ link to other-5 (Bulgarian alias „алфа темпора“)? That would need an English alias
   on other-5, which is content, not code.
7. **For F1:** for English words inside Bulgarian text (monster names such as `wyrmling`, `aboleth` and `bugbear`, game
   terms such as `firmware` and `update`), should lowercase Latin nouns still link to search when they appear in at least
   2 entries? Adjectives, prepositions and verbs would go plain.
