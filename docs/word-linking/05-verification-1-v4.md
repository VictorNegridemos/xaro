# Word linking — verification 1, V4 (UX and performance)

Verifier: `v4`, iteration 1, 2026-11-30. Branch `word-linking` at `3abc65e`. Read-only: no DB rows written, no
project files changed except this report and the screenshots in `docs/word-linking/after/v4-*.jpg`.

Environment: the orchestrator's dev server on http://localhost:3000 (`next dev`), the Browser pane (own tab,
closed afterwards, viewport reset to desktop). No production build was available (port 3100 not listening, and
`next build` in this tree is not allowed for verifiers), so **HTTP timings and page bytes are from the dev server
and are not comparable with the Step 1 baseline** (which used `next start`). The linking cost itself was measured
separately with a read-only script against production (see P3).

Pages: `/entry/record-19`, `/entry/other` (К‘саро, largest), `/entry/thrusters`, `/entry/character-102`
(Ка-Рекаду), `/entry/44` (Року 44); plus `/entry/k82aca` for a before/after comparison.

## Summary

| # | Check | Result |
|---|---|---|
| U1 | Links visibly distinct but calmer than before | PASS |
| U2 | Entry links vs search links distinguishable, not by colour alone | PASS |
| U3 | Hover / focus / active states | PASS (minor notes M2, M3) |
| U4 | Keyboard Tab through the first 10 links of `record-19`, visible focus, Enter opens target | PASS |
| U5 | Link text contrast ≥ 4.5:1 | PASS (14.9:1) |
| U6 | Underline (the only non-hover cue) visibility | **FAIL — minor** (M1) |
| U7 | No horizontal scroll at 1440×900, 844×390, 390×844 (5 pages × 3 sizes) | PASS |
| U8 | Touch targets of inline links | PASS (inline exception; M4) |
| U9 | No error / plain-fallback rendering on tagged pages | PASS |
| P1 | Warm TTFB / bytes vs Step 1 baseline (≤ +10 %) | NOT COMPARABLE (dev server only) |
| P2 | `<a ` count in `article` | PASS (drops sharply) |
| P3 | Cold / reload extra time ≤ 600 ms | PASS (≈ 200 ms extra, script measurement) |

PASS 11 (incl. P2, P3), FAIL 1 (minor), not comparable 1.

## U1 — calmer than before

Old rule (screenshot `docs/overhaul/after/v2-entry-k82aca-390x844.jpg`): nearly every word of the body has a dotted
`--c-line-strong` (#628072) underline. Now (`docs/word-linking/after/v4-k82aca-390x844.jpg`, same entry): a few
solid dim-green entry underlines (`корекционното съоръжение`, `К‘саро`, attribute `Корекционно съоръжение`) and
faint dotted underlines on ordinary nouns (`същество`, `ниво`, `сигурност`, `обвивка`); verbs, adjectives and
function words plain. Counts (article, all three sizes identical):

| Page | entry | search | other `<a>` (relations etc.) |
|---|---|---|---|
| record-19 | 2 | 8 | 1 |
| other | 134 (57 distinct targets) | 527 | 37 |
| thrusters | 5 | 21 | 1 |
| character-102 | 17 | 42 | 6 |
| 44 | 7 | 13 | 2 |

## U2 — entry vs search links

Computed styles at 1440×900 on `record-19` (`getComputedStyle`):

- entry (`Ка-Рекаду`): `color` rgb(213,224,216) (= surrounding text), `underline solid rgb(111,158,63) 1px`, offset 0.2em.
- search (`Съобщението`): same text colour, `underline dotted rgb(42,56,48) 1px`, offset 0.25em.

They differ by line style (solid vs dotted) and by underline colour/brightness, so not by colour alone. Visible
in `v4-record-19-390x844.jpg` and `v4-44-390x844.jpg`.

## U3 — hover / focus / active

- Hover (mouse over `Ка-Рекаду` and `Съобщението`): both become `color` rgb(166,240,90) (`--accent`) with a solid
  accent underline; cursor pointer. Hover colour on the page background: ≈ 14:1.
- Focus: `:focus-visible` → `outline: 2px solid rgb(166,240,90)`, offset 2px, on both kinds (zoomed screenshot
  confirms a clear box around `Ка-Рекаду`).
- Active: no dedicated `:active` style (same as before the change) — acceptable.

## U4 — keyboard

Steps: load `/entry/record-19` at 1440×900, click empty panel area, Tab ×11, a `focusin` listener recorded each
target. Order: `Съобщението`(s) → `Ка-Рекаду`(e) → `помощта`(s) → `Року 44.1`(e) → `Съобщението`(s) →
`Сигналът`(s) → `пробуждане`(s) → `детето`(s) → `Бездната`(s) → `погледа`(s) → relation `Л‘Амалах`. Text order;
every one `:focus-visible` with the 2px accent outline. Shift+Tab ×9 back to `Ка-Рекаду`, Enter →
`/entry/character-102` ("Ка-Рекаду — X'aro"). On `/entry/44` a focused search link `AI` + Enter →
`/search?q=AI`. PASS.

## U5 — text contrast

Link text = body text #d5e0d8 on #050706: **14.9:1** (≥ 4.5:1). Unchanged from plain text by design.

## U6 — underline visibility (FAIL, minor)

The search-link underline is `--c-line` #2a3830, 1px dotted: **1.64:1** against the page background
(#050706; ≈ 1.5:1 against `--c-hull` #0b0f0d). The link text has the same colour as the surrounding text, so this
faint dotted line is the only cue before hover/focus. On a 2× display (390×844 screenshots) it is visible but
faint; at 1× (the downscaled 1440×900 and 844×390 screenshots) the search links of the summary/body
(`Партито`, `кораба`, `system`, `energy` …) are practically indistinguishable from plain text. The entry
underline (#6f9e3f) is 6.4:1 and clearly visible everywhere.

- Severity: minor (matches the plan §3.9 style exactly and the owner asked for "calmer"; it is a discoverability
  issue, not a WCAG text-contrast failure — WCAG 1.4.1 is met by the underline being present, but a 1.6:1 line is
  weak; 1.4.11's 3:1 is the usual bar for such cues).
- Where: `src/components/entry/EntryView.module.scss` `.searchLink` (`text-decoration: underline dotted var(--c-line)`).
- Reproduce: any entry at 1440×900 on a 1× monitor; compare `Корабът` (search) with `коднинг` (entry) in
  `v4-other-1440x900.jpg`.
- Suggested fix (owner's call): a dotted underline between `--c-line` and the old `--c-line-strong`, e.g.
  `color-mix(in srgb, var(--c-line-strong) 60%, var(--c-line))` (≈ 3:1), keeping it dotted so it stays calmer
  than the old rule thanks to the far lower link count.

## U7 — horizontal scroll

For all 5 pages at 1440×900, 844×390 and 390×844: `documentElement.scrollWidth === clientWidth` (1440 / 844 /
390) and 0 elements under `main` extend past the viewport. `overflow-wrap: anywhere` still on the text container.
Long multi-word entry links (`аварията при разбития ускорител`, `biolab prison first level`) wrap across lines
without overflow (widest link at 390: 314 px). PASS. No layout shift possible from linking: the links are in the
server HTML (no client step).

## U8 — touch targets

Inline link boxes are 21–23 px tall (line-height ≈ 29 px at 390). Narrowest: `AI` 17×21, `Ка` 19×21, `Ал` 20×21
CSS px (`/entry/44`, 390×844). Below 24×24, but WCAG 2.5.8 exempts inline links in a sentence; there is ≈ 8 px of
line gap between rows. Acceptable (M4: two-letter caste names are small to tap; no action proposed).

## U9 — no error / fallback rendering

- All 15 page loads returned the entry; `approximate` note absent (it renders only for logged-in users, so I also
  checked server-side below); no "linking failed"/500 text in any of the 18 curl-fetched HTML files.
- Read-only script (below) ran `getEntryLinks` for **all 448 entities** through the real cache code:
  `usedFallback` = **0**, no `logError` calls.

## P1 — warm TTFB and bytes (dev server; not comparable)

`curl -s -o <file> -w "%{http_code} %{size_download} %{time_starttransfer} %{time_total}" http://localhost:3000/entry/<slug>`,
1 first request + 5 warm:

| Page | first TTFB | warm TTFB samples (s) | warm median | bytes (dev) | baseline (prod) median / bytes |
|---|---|---|---|---|---|
| other | 2.211 | 1.656, 1.821, 2.031, 2.044, 2.243 | 2.031 | 508,246 | 0.214 / 668,406 |
| record-19 | 1.074 | 0.781, 0.288, 0.822, 0.838, 0.333 | 0.781 | 115,018 | 0.127 / 91,766 |
| thrusters | 0.786 | 0.323, 0.745, 0.299, 0.761, 0.291 | 0.323 | 124,486 | 0.128 / 107,907 |

Dev-mode HTML carries dev scripts and is rendered without production optimisations, so neither column can be held
against the `next start` baseline (dev `record-19`/`thrusters` are larger than the prod baseline while `other` is
24 % smaller — the dev overhead dominates small pages). **To close P1, run the plan's procedure on a production
build** (`next build` + `next start -p 3100`, which verifiers may not do here). Article HTML (dev): other 135,191
chars, record-19 3,768, thrusters 6,639.

## P2 — `<a ` count in `article`

| Page | baseline | now |
|---|---|---|
| other | 1,835 | 698 |
| record-19 | 25 | 11 |
| thrusters | 83 | 27 |

## P3 — cold / reload cost

I could not restart the dev server or change the fingerprint (no DB writes, no `npm run tag`). The first request
I observed (`other`, 2.211 s) was probably not cold (the server had been used by others). Instead a read-only
script (`SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY`, verified `default_transaction_read_only = on`)
imported `createLinkingCache` and the real loaders from `src/lib/data/word-links.ts` and timed them against
production from this machine (same network path as the dev server). Script:
`…/scratchpad/v4/time-linking.ts` (temporary `.tmp-v4/` in the repo deleted).

| Step | ms |
|---|---|
| fingerprint query (per request) | 34.0, 29.7 |
| `listNameSources` (448 entities, 822 name/alias tag rows) | 174.9 |
| `loadLexicon` (11,364 rows) | 146.7 |
| `getContext` cold (both loads in parallel + index build) | **229.1** |
| `getContext` warm (fingerprint only) | 30.8 |
| `getEntryLinks(other)` warm cache | 296.7 (first) / 110.7 (earlier run) |
| `getEntryLinks(record-19)` / `(thrusters)` warm | 59.9 / 59.7 |
| `getEntryLinks(other)` on a fresh cache (cold total) | 349.7 (403.5 in an earlier run) |

Cold extra ≈ 229 − 31 ≈ **200 ms** (≤ 600 ms target): PASS. Note the per-request fingerprint round trip
(~30 ms) runs in parallel with `getEntityBySlug`, so it adds little to warm TTFB.

## Minor notes

- M1 = U6 (search underline 1.64:1).
- M2: on hover both link kinds look identical (accent text + solid accent underline), so the kind is only visible
  before hover — fine, noted for the owner.
- M3: no `:active` style (unchanged from before).
- M4: two-letter inline targets (`Ка`, `Ал`, `AI`) ≈ 19×21 px.
- The Next.js dev indicator ("N") overlaps the "CREW" nav item at 390×844 — dev only, not in production.

## Questions for the owner (seen while checking, outside V4's scope)

- `сам` linked as a search link in `/entry/other`: "К‘саро ще регенерира **сам** за час, …" — here it is an
  adverb/pronoun ("by itself"); best guess: plain.
- `Offline` linked as a search link in `/entry/thrusters` (summary "Propulsion system, **Offline**." and the
  `Status` attribute) — adjective/state; best guess: plain.

## Not run

- P1 against a production build (needs `next build`/`next start`; not allowed for verifiers here).
- A true cold request on the HTTP server and the reload after `npm run tag -- --entry thrusters` (would need a
  server restart or a DB write); replaced by the script measurement in P3.
- `tag.ts --status` crash confirmation (outside V4).
