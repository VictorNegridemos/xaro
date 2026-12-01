# 03 — Plan review (independent reviewer)

Reviewed: `03-plan.md` (all 929 lines) against `WORD_LINKING_PROMPT.md`, `00-owner-decisions.md` (binding),
`02-diagnosis.md`, `CLAUDE.md`, `src/lib/db/schema.ts`, `drizzle/*`, `scripts/db-migrate.ts`,
`scripts/lib/migration-guard.ts` (+ test), `src/components/entry/*`, `src/app/entry/[slug]/page.tsx`,
`scripts/import.ts`, `scripts/verify-cleanup.ts`.

Checks run (read-only):
- PyPI JSON for `stanza`: 1.15.1 is the latest (2026-11-14), `requires_python >=3.9`, `torch>=1.13.0`. Confirmed.
- `https://download.pytorch.org/whl/cpu/torch/`: `torch-2.15.0+cpu-cp313-cp313-win_amd64.whl` exists (newest). Confirmed.
- Production, one `READ ONLY` transaction (`.tmp-planrev` script, deleted afterwards): every one of the 38 eval sentences
  in §7 is an exact substring of the named entry's summary or body (once the decorative `„`, `"` and `…` are removed);
  every target slug exists and names the expected entity; max 8 aliases per entity; 368 attribute keys, all match
  `^[a-z0-9_]{1,63}$`, all values strings; shared forms are exactly `ereshkigal`, `propulsion`, `weapons`;
  **112 aliases are single lower-case words** (e.g. `детето`, `сърцето`, `мост`, `централата`, `селото`, `градът`,
  `метрото`, `гривна`, `комар`, `свещи`, `ускорителя`, `дамортите`, `коднинга`, `тръстери`).

Totals: **3 blockers, 12 should-fix, 9 nits.**

---

## Blockers

### B1 — Decision 3 is made void for lower-case aliases (§0, §3.3 class *ordinary*, §7.0, §7.1 row 82, §10 Q1)
**Problem.** Decision 3 explicitly names `детето` and `сърцето` (both stored lower-case) as aliases that link to their
entry when the text has the exact spelling. Decision 13 refines it for "exact name/alias spelling such as
`Бездната`, `Гласът`, `Света`, `Планетата`" (all stored capitalised): entry only when capitalised mid-sentence.
The plan applies 13 to every ordinary-word form, so a lower-case alias can link only when it is written
*capitalised* mid-sentence. That is no longer its exact spelling, so decision 3 has no case left. The effect is not
limited to `детето`: it covers the ordinary-word share of the **112 lower-case single-word aliases** (`централата`,
`ускорителя`, `селото`, `мостът`, `метрото` …), which will never link to their entries. Q1 presents this as a
one-word question, so the owner cannot see the whole scope.
**Correction.**
1. Make the classification depend on how the alias is stored. Add a sub-class *ordinary-lower*: an ordinary-word
   form stored lower-case. Its rule follows decision 3: case-insensitive exact normalised spelling, at any position.
   Decision 13 applies only to ordinary-word forms stored capitalised. Put the choice behind one constant
   (`LOWER_ORDINARY_ALIAS_RULE = 'exact' | 'as-noun'`).
2. Rewrite Q1 to cover the whole class: give the count and 8–10 examples, including risky ones (`мост`, `комар`,
   `свещи`, `гривна`, which would link everywhere in that exact form), and state both outcomes. The recommended
   default is `'exact'`, because it is the literal reading of decision 3 and of the owner's own `детето` example.
3. Mark §7.0 `детето` and §7.1 row 82 `сърцето` (alias of `item-19`, stored lower-case; it is not †-marked today)
   with † and give both labels: `entry:character-36` / `entry:item-19` under `'exact'`, `search` under `'as-noun'`.
   Update the §0 example rendering to match.

### B2 — The algorithm cannot produce the "self" labels for ordinary-word names (§3.4 step 2, §3.3, §7.2 rows 1, 33)
**Problem.** The self check (candidate set contains `selfId` → plain) runs only when a form *matches*. English
names that are common words (`Thrusters`, `Propulsion`, also `Core`, `Warp`, `Weapons`) will almost certainly be
in the en pretrain vocabulary, so they fall in the *ordinary* class. At a sentence start they do not match.
`Thrusters can be active…` (view `thrusters`) and `Propulsion system, Offline.` (view `fusion-drive`) then go to
rule 3 (NOUN, DF ≥ 2) and become **search** links, but §7.2 labels them `plain (self)`. The same applies to
`Бездната` at a sentence start on the Бездната page. So the fixed labels are unreachable as designed, and an
entry's own name turns into a link on its own page, which goes against the intent of decision 10.
`ORDINARY_VOCAB_RANK` is also one constant tuned only on a Bulgarian sanity list, although the en and bg
vocabularies have unrelated rank scales.
**Correction.**
1. Add step 2a before the class rules. Any span whose normalised form exactly equals a name or alias of `selfId`
   renders plain, whatever its case, position or class (pronoun-dropped forms excepted).
2. Make the rank threshold per language (`ORDINARY_VOCAB_RANK = { bg, en }`). Add an English sanity list:
   ordinary = `Thrusters, Propulsion, Weapons, Core, Warp`; distinctive = `X'aro, Ereshkigal, Yaraslav, Olkor,
   Ir'Htelekmari`.
3. Add a unit test for both rows.

### B3 — The fallback for the ordinary/distinctive cut contradicts the sanity list (§3.3 last paragraph)
**Problem.** The documented fallback says "ordinary ⇔ the form starts lower-case, or …". The sanity list requires
the lower-case invented forms `коднинга`, `дамортите`, `тръстери` to be *distinctive*, and eval rows 52, 72, 87
and 88 depend on that (`дамортите`, `коднинг`, `дисеанците`, the `тръстери` self match). If the vocabulary-rank
method fails, the fallback silently breaks the sanity list and §10 Q3.
**Correction.** Change the fallback to: ordinary ⇔ the normalised form (or its tagged lemma) is *present* in the
pretrain vocabulary (rank > 0, i.e. membership instead of a rank cut), **or** the form is tagged NOUN with a lemma
different from the surface and that lemma has a `lemma` row with `n_entries ≥ N_BG` in entries other than the
owner entity. Acceptance: the sanity list must separate under whichever method is chosen. If neither method
separates it, stop and report to the orchestrator; do not ship a method that fails it.

---

## Should-fix

| # | Section | Problem | Correction |
|---|---|---|---|
| S1 | §0 table, §2.2, §2.3 | The plan adds `mwt` to the English pipeline. Decision 1 says "Only the tokenize, pos and lemma processors/models". This is a deviation, but it is not presented as one. | List it at checkpoint 2 as a deviation that needs approval: Stanza requires/auto-adds `mwt` for English, the extra size is small, and the worker keeps 1:1 token alignment by reducing each MWT to one representative word. Have `--selftest` assert that `don't`, `ship's`, `X'aro` each return exactly one result. |
| S2 | §2.4, §2.3 | The word pattern allows a space inside a token (`Ипаг‘ Тангол`). That token is sent unchanged to Stanza with `tokenize_pretokenized=True`, and tokens containing spaces are undefined behaviour in Stanza's pretokenized path (risk of a token-count mismatch, which means a whole-field fallback). | Send a *tagger form* per token: homoglyph-folded, apostrophe variants turned into `'`, internal whitespace removed. Render from the original surface. Have the worker assert `len(result) == len(input)` per sentence and fail the request otherwise. |
| S3 | §2.3 | `python -I` implies `-E`, so `PYTHONUTF8=1` and `PYTHONIOENCODING` are **ignored**. Only stdin/stdout are reconfigured. Stderr logging and any `open()` without an explicit encoding inside Stanza (e.g. `resources.json`) use cp1252 on Windows. | Start the worker with `python -I -X utf8 worker.py …` (`-X` is honoured under `-I`), and reconfigure stderr too. Do the same in `setup.ps1`. |
| S4 | §3.8 | The whole lexicon (≈15k rows, ≈1 MB) is loaded per serverless instance on cold start and after **every** website edit or tag run (the fingerprint changes). V4 measures only warm medians. If a linking load fails, the page error is not specified, and a failed in-flight promise could stay cached. | (a) Either load only the page's terms (`WHERE (lang,kind,term) IN …`, as the diagnosis proposed; the name index can stay cached) or keep the whole load but add a **cold** measurement to V4 (first request after a fingerprint change, target stated). (b) Clear the in-flight promise on rejection. (c) On any linking error, render the entry with all-plain segments and log the error; the entry page must never 500 because of linking. (d) `context.ts` and `word-links.ts` start with `import 'server-only'`. |
| S5 | §8 V3 "Website edit staleness" | The step requires logging in to the dev server. Verifier agents may not enter the owner's real password, and the production password cannot be swapped for a test one. As written, V3 cannot be run by agents. | Split the step. (a) Agent part: a script edits a `ZZ-VERIFY` entity's body through the data layer (`src/lib/data/entities.ts` update function), then checks the anonymous page renders sane fallback links and `npm run tag -- --status` reports 1 stale, then `--changed` → 0 stale. (b) The logged-in note is checked by the owner in the browser, or by a unit test of `EntryView` with `canEdit && usedFallback`. |
| S6 | §6 Step 2 A/B | Turning `LexiconRow[]` into the `Lexicon` maps is needed by both stream A (`report.ts`, `--sample` decisions) and stream B (`context.ts`). Neither owns a shared function, so it gets written twice or becomes a cross-stream edit. | Step 1 adds `toLexicon(rows)` (complete, with a test) to `src/lib/linking/codec.ts` or a new Step-1-owned `lexicon-map.ts`. |
| S7 | §2.4, §2.3 | "One token per non-space punctuation character" leaves symbols, `%`, `~`, `/`, `+`, `№`, `_` and emoji (surrogate pairs) undefined. | Define tagger extra tokens as "every non-whitespace **code point** not covered by a word token or the masked Addendum line". Add a tokenize test with `99/100%`, `~C`, an emoji and `№`. |
| S8 | §7 intro | The eval harness "finds the first occurrence of `word`" with no case or boundary rule. In row 35–40, `FTL` would hit `ftl` earlier in the sentence under a case-insensitive search. The fixture text also carries decorative `„`, `"` and `…` that are not in the stored text. | Match case-sensitively on word-token boundaries. Store `sentence` exactly as in the field, without the leading `„`/`"` or trailing `…` (all 38 verified present once these are stripped). |
| S9 | §3.3 table, §3.4 | The class order is implied, not stated: ordinary is tested before short/distinctive, and two-letter before ordinary. `Мал` (alias of Л‘Амалах; `мал` = small) and `Тор` depend on it. | State the order explicitly: dropped → number → two-letter → ordinary(-lower, B1) → short → distinctive → phrase / lower phrase. Add a test for `Мал`. |
| S10 | §2.5 step 4d, §2.1 | `tag_lexicon_term` CHECK (≤ 200 chars): one very long token (URL fragment, hyphen chain) aborts the whole tag run. | `buildLexicon` skips terms longer than 200 characters and counts them in the report. |
| S11 | §2.5, idempotency | Batches differ between `--changed`/`--entry` and `--all`. If Stanza's output depends on batch padding, `--all` after `--changed` rewrites rows. The V3 idempotency test (`--all` twice) would not detect this. | Tag each field as its own batch unit (sentences of one field never padded together with another field's), or add a V3 check that `--entry X` and then `--all` leave X's row unchanged. |
| S12 | §2.5 step 4d | The lexicon is rebuilt only from *fresh* rows. After `--entry` (or while some fields are website-edited), stale fields drop out of DF, so unrelated words can flip from linked to plain. | Build from all rows whose `tagger` is current (stale rows still describe nearly the same text), or document this explicitly and recommend `--changed`. |

## Nits

| # | Section | Note |
|---|---|---|
| N1 | §3.5 | `тон` is in `TIME_UNITS` but also means "tone". Use only `т`/`тона` after a number, or accept it and note it. |
| N2 | §2.1 | The repo-guard walk of `tools/tagger/` should also ignore `__pycache__/`, or use `git ls-files` (it runs on the owner's PC too). |
| N3 | §8 V4 | The baseline `npm start` in the clone collides with the dev server on port 3000. Use `npm start -- -p 3100`. |
| N4 | §2.2 | `py -3.13` assumes the py launcher. Fall back to `python` after checking `sys.version_info[:2] == (3, 13)`. |
| N5 | §2.2 | PS 5.1 `Out-File -Encoding utf8` writes a BOM into `requirements.lock.txt`. pip tolerates it, but write it with `[IO.File]::WriteAllLines(..., (New-Object Text.UTF8Encoding $false))` for a clean diff. |
| N6 | §2.3 | `torch.set_num_threads(os.cpu_count())` counts hyper-threads. Use physical cores, or leave the torch default. |
| N7 | §1.2 | The `alias:` text says "0–29". The data maximum is 8 and the CHECK allows 0–99, which is fine; fix the prose. |
| N8 | §3.4 step 4 | The name-derived adjective rule excludes `електрически` only because `Електрическа` is not a phrase *head*. Add it as an explicit test so a later rule change does not regress it. |
| N9 | §9 | Add a risk: the first full tag changes linking on the live site only after deploy, but `tag_lexicon` is written before the deploy. Harmless (the old code ignores it); say so. |

---

## Per-check summary

1. **Owner decisions.** I walked the owner's example (24 words) and these cases by hand: Ка-Рекаду, Року 44.1
   (alias `Року 44.1` exists, so it matches as one token), ласутски, аматска, ЛЕЦ, оцелели, К‘саро, дамортски
   ускорител, галактическата империя Дамортия, Ка/Ал/Та, крила (Гличи), Гласът, Калдър (self), тя/нея, X'aro,
   rail cannons (self), FTL, Thrusters, Propulsion, Ereshkigal. Decisions 2, 4, 5, 6/14, 7/15, 8, 9, 11, 12 and 13
   (capitalised forms) are implemented as written. Decision 3 vs 13 → B1. Decision 10 for sentence-initial
   ordinary names → B2. Decision 1 vs `mwt` → S1.
2. **Migration.** Valid PostgreSQL 17, additive (two new tables, one FK from a new table to `entities`), no legacy
   names. It passes the current guard forms once `NEW_TABLES` is extended (the `CREATE TABLE "…" (` and FK patterns
   already match; the `"` after the alternation stops `tag_lexicon_x`). `db-migrate.ts` `NEW_TABLES` handles a
   missing table (`to_regclass` null before and after the dry run). I expect drizzle-kit 0.31 to generate exactly
   3 statements (composite PK inline). The CASCADE FK is sensible. No extra index is needed at this size.
3. **Tagger.** The versions are installable (verified). Alignment issues → S1, S2, S7. Encoding → S3. Failure
   handling, the read-only dry run and the import warning are adequate. Idempotency: S11, S12.
4. **Rendering.** It is server-only and adds no client bundle (`InteractiveText` is a server component; `next/link`
   is already shipped). Per-request fingerprint invalidation is correct for multiple instances and for PC-side
   writes. Cost and failure handling → S4. Self and shared names → B2 (shared names are fine).
5. **Workstreams.** File ownership is disjoint. Missing shared helper → S6. The acceptance commands are runnable
   (Node 22 accepts quoted `--test` globs). V3's login step → S5.
6. **Evaluation set.** 89 BG + 50 EN words; slugs and sentences verified against production. Labels are
   consistent except B1 (row 82 and §7.0 `детето` need †), B2 (EN rows 1 and 33 unreachable) and S8 (lookup
   rule). Excerpts are single sentences from public entry pages, which is acceptable; the long row 38 sentence
   could be trimmed to the clause around `дамортски ускорител`.
7. **Verification.** V1–V4 are covered. V3 needs S5. V4 needs a cold-cache measurement (S4).
8. **Scope and technology.** No new technology beyond Stanza/torch and their dependencies (`mwt` model → S1).
   No silent scope cut found, apart from the B1 effect on the 112 lower-case aliases.
