# Owner decisions (2026-11-30) — binding for every later phase

Checkpoint 1 (technology) and word-rule questions, answered by the owner:

1. **Tagger: Stanza** (one library for Bulgarian and English), installed into a project-local, git-ignored venv on the owner's PC (`tools/tagger/.venv`), CPU only, Python 3.13 (already installed). Only the tokenize, pos and lemma processors/models. No UDPipe online service.
2. **Ordinary nouns:** names (proper nouns and known entry names/aliases) are always linked. An ordinary (common) noun is linked **only if its lemma appears in the text of at least N entries** (N tuned on the evaluation set; this is how one-off nouns such as "крила" stay plain while story-relevant nouns such as "Утробата", "Бездната" stay linked). No hard-coded exception for "крила".
3. **Ordinary-word aliases** (e.g. "детето", "планетата", "сърцето", "Гласът", "Света") link straight to their entry **only when the text has the exact spelling of the alias** (case-insensitive apostrophe-normalised exact form). Other forms of the word are treated as ordinary nouns under rule 2.
4. **Names shared by two entries** (Ereshkigal, Propulsion, Weapons, or any future duplicate) link to the **search page**, not to an entry.
5. **Keep plain:** the pronoun aliases "тя" / "нея" (and pronouns generally); **numbers** (unless part of a matched entry name such as "Ускорител 6719"); **time and unit words** (years, days, hours, km, метра, часа …).
6. **Exception — caste prefixes stay linked:** "Ал", "Ка", "Та", "Ву" are castes (each a separate caste) and must be linked (as names) even though they are 2 letters. Caveat to handle: "та" is also the Bulgarian conjunction "and" — link only the caste use (capitalised and tagged as noun/proper noun or used as a name prefix), never the lowercase conjunction.
7. **Adjectives from names** (e.g. "дамортски") were NOT ticked as plain → treat as linkable (to search, or to an entry if they match one).
8. **Verb forms used as nouns** (substantivised participles, e.g. "оцелели") → **keep plain**.
9. **Spelling variants** of one name (any apostrophe variant ‘ ’ ' ` ʼ ´, and Latin letters that look like Cyrillic ones, e.g. "K’саро" with Latin K) count as the **same name**.
10. Already decided in the prompt: known entry → link straight to `/entry/<slug>`; everything else linked → search page; Bulgarian and English both handled; the entry never links to itself.

## Round 2 (after the diagnosis, 2026-11-30)

11. **Ordinary-noun threshold:** Bulgarian N = 3 entries **plus the verb look-alike rule** — a common noun stays plain if the same written form is tagged as a verb anywhere in the entries (so "крила" plain via "се е крила"; "процедурата", "люлка" plain by N; "Утробата", "пробуждане", "погледа" linked). Decision 2 is refined accordingly.
12. **English threshold:** N = 2 entries.
13. **Names that are also ordinary words** (exact entry name/alias spelling such as "Бездната", "Гласът", "Света", "Планетата"): link to the entry **only when capitalised in the middle of a sentence**. At a sentence start or in lowercase they are treated as ordinary nouns (rule 11 → search link or plain). This refines decision 3. (Distinctive invented names — not ordinary words — keep matching at any position.)
14. **Caste "Та":** every capitalised standalone "Та" is the caste and is linked, even if the tagger says conjunction; lowercase "та" stays plain.
15. **Ordinary adjectives** (e.g. "жълти", "космически") stay **plain**; only adjectives derived from names (e.g. "дамортски") or matching an entry can link. This refines decision 7.

## Round 3 — checkpoint 2 (2026-11-30)

16. **Lowercase ordinary-word aliases** (e.g. "детето", "централата", "ускорителя", "селото", "мост", "комар", "свещи"): **never** a direct entry link; they follow the ordinary-noun rule (11/12 → search link or plain). This overrides decision 3 for lowercase aliases. Capitalised ordinary-word names follow decision 13. Distinctive invented names follow ②.
17. The planner's eight small-case defaults are **accepted as listed in 03-plan.md §10 Q2–Q10**: ① real-word names (Огледи, Тор, Вара) → entry only when capitalised mid-sentence; ② invented names written lowercase (дамортите, коднинг) → entry anywhere; ③ number aliases → entry only with 3+ digits, never "3-те"; ④ милиард/милион/billion/million and English "time"/"light" plain; ⑤ verb look-alike rule Bulgarian only; ⑥ "маглев" follows the tagger; ⑦ on an entry's own page its own names/aliases are plain, even shared ones; ⑧ single words of the entry's own multi-word name follow the normal noun rule.
18. **English `mwt` model: included** (deviation from tokenize/pos/lemma only), with a self-test that exactly one result per input token comes back.
19. **Checkpoint 2 APPROVED:** install Stanza + CPU PyTorch + bg/en models into git-ignored `tools/tagger/`, and apply the additive migration adding `entity_text_tags` and `tag_lexicon` (backup + dry run first). Checkpoint 3 (sample of 20 before tagging all entries) still applies.

## Round 4 — checkpoint 3 sample (2026-11-30)

20. **"Утробата"**: keep N = 3 counted by lemma as built; it stays plain. No change to counting.
21. **"1-ва ЛЕЦ"**: the exact entry name wins — the whole phrase links to that entry (update the evaluation labels accordingly).
22. **Verb look-alike rule**: keep as is (one verb use anywhere is enough; "студа" stays plain).
23. **"даморт"** (singular) should link to the faction **Даморти** (faction-10), not to search. Implement as a general rule, not a one-word exception (e.g. when a stem/lemma match is ambiguous between entries, prefer the entry whose name is the plural/collective form of the matched lemma, or another principled tie-break) — and report what else the rule changes.
24. Defect to fix: an entry's own name containing quotes between words (e.g. „LAS-32 ‘croc’“ on `las-32-croc`) must be recognised so it renders plain on its own page.

## Round 5 — after verification round 1 (2026-11-30)

25. **English words inside Bulgarian text:** tag them with the **English** model (re-tag), then apply the English rules (nouns in ≥ 2 entries → search; adjectives, verbs, prepositions such as "of", adverbs plain). They must no longer become search links just because the Bulgarian model calls them PROPN.
26. **Multi-word phrases made only of ordinary words** link to an entry **only on exact spelling** of a name/alias (so "три пътя" ≠ "Три пъти", "чисто бели сърца" ≠ "Бялото сърце"; accepted loss: "ледена буря" no longer → "Ледените бури").
27. **Plain:** "сам" (as in "ще регенерира сам за час"), the status words "Offline"/"Online", and English "Effect" and "dial". Implement through general rules (word classes/lists), not one-off exceptions where a principled rule exists; report how.
28. **"Мал"-type names** (a person/entity name that is also a real word) link to their entry **at a sentence start too**. This must NOT change decision 13 for ordinary-word names like "Бездната" in the owner example (which stays → search at a sentence start) — find and document the principled distinction (e.g. whether the lowercase form is itself a common noun in the entries/lexicon), and report every word whose behaviour changes.
29. **"annunaki"**: rare English words that are not in the English vocabulary (invented names of peoples, etc.) link to **search** even below N = 2. Report what else this rule links.
30. Unchanged: "частица/частици" stays a search link; "Самоубиец" stays plain.

## Round 6 (2026-11-30)

31. Refines decision 26: an ordinary-word phrase also links to its entry when it differs from the entry's name/alias **only by the Bulgarian definite article** (-ът/-ят/-а/-я/-та/-то/-те and the plural article forms) on its words — e.g. "търговския съюз" → Търговски съюз, "разрушения ускорител", "бинарна система". Other inflection differences still do not match ("три пътя" ≠ "Три пъти", "чисто бели сърца" ≠ "Бялото сърце", "ледена буря" ≠ "Ледените бури").

## Round 7 — after verification round 2 (2026-11-30)

32. Lowercase „три пъти“ (number + unit word) never links to Triple Blink; such phrases (number/unit words) match an entry only when capitalised mid-sentence like other ordinary-word names. Plain otherwise.
33. „Храбрия“ at a sentence start → its entry (character-43), like Мал — the decision-28 name-only test must not be defeated by the word appearing lowercase inside the entry's own multi-word name.
34. An attribute value that is exactly an entry name/alias (e.g. Owner: „Конникът“) links to that entry (the value start is not a sentence start for decision 13).
35. Compound prepositions such as „благодарение на“ are plain (general list of compound prepositions/conjunctions).
36. „омедовия“ (adjective from the name Омед) → search, like дамортски — the name-derived-adjective rule must cover it.
37. English adjectival uses „custom“, „bronze“ (and similar POS-adjective uses) → plain.
38. „alky“ → plain (slang, not a name); shortsword, flashbang, cantrip, nailgun stay search links.
39. Adjective attribute values (e.g. Status „мъртъв“, „синя“) mis-tagged as nouns → plain; the unit „ly“ (light-years) → plain (add to units).
40. Also fix (verifier finding, no owner choice needed): capitalised sentence-start words mis-tagged PROPN (e.g. „Бил е…“, „Тернарна“, „Докинг“, „Бос“) must not automatically become search links — decide them by their usual part of speech / noun rule.
41. Performance: entry pages must not be slower than before by more than ~10% warm (start the tags query in parallel with the entity query or join it).

## Round 8 — after verification round 3 (2026-12-01)

42. Fixed expressions are plain: „от време на време“, „в близост до“, „в момента“, „в замяна на“, „под формата на“, „в края на“, „на път“, „на име“ (extend the compound-expression list of decision 35).
43. „Беднякът“ at a sentence start → its entry (character-60), like Мал/Храбрия (a chant on its own page writing it lowercase must not defeat the name-only test).
44. English nouns used as modifiers before another word are plain in that position: „net worth“, „emergency power“, „piercing/slashing“, „military grade“, „habitable зоната“.
45. „мъртъв“ plain everywhere (body text too), and the attribute value „син (научен)“ (blue) plain.
46. „Лор бележки“ (record-10) plain.
47. Remove the campaign log's file name from the committed documents: replace it with "unknown" (the .gitignore rule must still name the file).
48. When done: push `word-linking`, open a PR and merge it into main (Vercel deploys).
44a. Decision 44 narrowed (2026-12-01): no general noun + noun rule. Only the named words are plain in front of another
    noun — net (net worth), emergency (emergency power), military/grade (military grade), habitable — plus the D&D
    damage types (piercing, slashing, bludgeoning, …), which are plain everywhere. All other English noun + noun uses
    (life support, warp drive/система, energy, firmware, root, ML, maintenance, …) keep their previous behaviour.
