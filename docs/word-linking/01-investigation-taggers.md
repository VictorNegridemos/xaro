# 01 — Investigation B: tagger options (Bulgarian + English, CPU-only, Windows)

Phase 1 / agent B. Read-only research, 2026-11-30. Nothing was installed. Every version, size and score
below was checked against a current web source (listed at the end). Statements marked **(estimate)** or
**(prediction)** are reasoning, not measurements.

## 1. Summary

| Rank | Option | One line |
|---|---|---|
| 1 | **Stanza 1.15.1** (`bg` BTB + `en` combined) | One library and one API for both languages, current release, Python 3.13 OK, BG UPOS 99.2 / lemma 97.3, ~390 MB of models. |
| 2 | **CLASSLA 2.2.3 (bg) + Stanza (en)** | Best Bulgarian lemmas (F1 98.9, uses the Bulgarian inflectional lexicon), CC BY-SA models; but two packages, no English in CLASSLA, pins `torch<=2.6`. |
| 3 | UDPipe 2 via LINDAT REST | Top accuracy (BG lemma 98.1), zero install; **sends the owner's text to an external server** that may reuse it; models CC BY-NC-SA. |
| 4 | UDPipe 1 in Node/WASM (`udpipe-node`, `udpipe-wasm`) | Only JS route; could run in Node or even on Vercel; clearly weaker (BG UPOS 97.6, lemma 94.6), 2019 models, brand-new one-author npm wrappers. |
| — | UDPipe 2 local | TensorFlow + mBERT, "GPU needed for reasonable performance"; not worth it on this PC. |
| — | Trankit 1.1.2 | Unmaintained (last release Oct 2024), `torch<=2.0.1`, no Python 3.13 wheels; XLM-R models are large. Excluded. |
| — | spaCy 3.8.18 | No official Bulgarian pipeline ("none yet"); community pipelines are old/large/NC. Excluded. |

The assumption in the prompt holds: no strong Bulgarian tagger runs in a Vercel function in practice. The only
JS option (UDPipe 1 WASM) is technically small enough (~0.6 MB engine + 14 MB model) but noticeably less
accurate and would put tagging into every page render or an extra build step. **Tag on the PC, store the
result** remains the right shape.

## 2. This machine (read-only check)

| Command | Result |
|---|---|
| `python --version` | Python 3.13.2 |
| `py -0` | `-V:3.13 *  Python 3.13 (64-bit)` (the only installed Python) |
| `pip --version` | pip 24.3.1 from `C:\Python313\Lib\site-packages\pip` (python 3.13) |
| `python3` | not installed (Windows Store alias stub) |

Python 3.13 is supported by Stanza 1.15.1 (classifiers 3.9–3.13), CLASSLA 2.2.3 (3.8–3.14) and current
PyTorch (2.15.0, Python ≥3.11, `cp313-win_amd64` wheel exists). No second Python is needed. Trankit is the only
candidate that would need an old Python (≤3.10/3.11).

## 3. Candidates in detail

### 3.1 Stanza (Stanford) — recommended

- **Version:** 1.15.1, released 2026-11-14 on PyPI. Models 1.15.0 on Hugging Face (`stanfordnlp/stanza-bg`, `stanza-en`).
- **Licence:** code Apache-2.0. Stanza does not state a separate model licence; the Bulgarian model is trained
  on UD_Bulgarian-BTB, whose licence is **CC BY-NC-SA 3.0**, so treat the BG model as non-commercial to be safe.
  English `combined` includes EWT (CC BY-SA). For a private, non-commercial hobby site this does not matter;
  the stored tags are output, not the model. Model files must not be committed (the repo is public) — they
  live in a git-ignored folder.
- **Install (Windows, after approval):**
  ```powershell
  py -3.13 -m venv tools\tagger\.venv
  tools\tagger\.venv\Scripts\python -m pip install --upgrade pip
  tools\tagger\.venv\Scripts\python -m pip install stanza==1.15.1        # pulls torch (CPU wheel on Windows) + numpy, protobuf, huggingface-hub, ...
  tools\tagger\.venv\Scripts\python -c "import stanza; stanza.download('bg', processors='tokenize,pos,lemma', model_dir='tools/tagger/models'); stanza.download('en', processors='tokenize,mwt,pos,lemma', model_dir='tools/tagger/models')"
  ```
  Restricting `processors` avoids the full `default.zip` (331 MB for bg, 528 MB for en, both include parser/NER).
- **Model download (from the HF file listing + `resources_1.15.0.json` defaults):**
  - bg: tokenize `btb_nocharlm` 0.6 MB, pos `btb_charlm` 35.6 MB, lemma `btb_nocharlm` 2.4 MB, pretrain `conll17` 108.5 MB, forward+backward charlm `conll17` 40.4 MB → **≈188 MB**.
  - en: tokenize `combined_nocharlm` 0.7, mwt 0.5, pos `combined_charlm` 38.8, lemma `combined_nocharlm` 6.4, pretrain `conll17` 106.7, charlm `1billion` 45.4 → **≈199 MB**.
  - Optional more accurate BG POS: `pos/btb_bert-base-bg` 43 MB + a Bulgarian BERT via `transformers` (extra ~0.5–1 GB, estimate). Not needed to start.
- **PyTorch:** `torch-2.15.0-cp313-cp313-win_amd64.whl` is 126.7 MB (download); installed roughly 0.5–0.8 GB **(estimate)**.
- **RAM:** ~1–1.5 GB for one process holding both languages' POS+lemma models **(estimate)**.
- **Speed:** no current official CPU table. The Stanza paper reports it is about an order of magnitude slower than spaCy on CPU; without the parser (tokenize+pos+lemma only) a modern laptop CPU plausibly does ~500–2,000 tokens/s **(estimate)**. The owner's log is 882 KB = 500,585 characters ≈ 85,500 words (~100k tokens with punctuation) → **≈1–4 minutes** for all of it, model load ~5–15 s. Measure after install.
- **Accuracy (Stanza performance page, v1.5.1 on UD 2.12; the newest page published):**
  - bg_btb: Tokens 99.96, **UPOS 99.16**, XPOS 96.97, UFeats 97.84, **Lemmas 97.28**.
  - en_ewt: Tokens 99.17, **UPOS 96.20**, UFeats 96.39, **Lemmas 96.63** (default `combined` not tabulated; expected similar or better).
- **Outputs:** UPOS, XPOS (BTB tagset), UD features incl. `Definite=Def|Ind`, `Number=Sing|Plur`, `Gender`, and lemmas. Character offsets (`start_char`/`end_char`) per token — useful for storing spans.
- **Unknown invented names:** the POS model uses character LMs + capitalisation, so a capitalised unknown word mid-sentence is very likely PROPN (or NOUN — both link). Lemmas of unknown names come from a seq2seq lemmatiser and can be wrong (e.g. it may strip a final `-а` as if it were an article/feminine ending, or leave the form unchanged) **(prediction)**. Entity matching therefore must not rely on the tagger lemma alone for names (see investigation C).
- **Apostrophes:** the tokenizer is a neural character model trained on standard text; `‘` (U+2018) / `’` (U+2019) inside a word are quote characters to it, so `Гин‘Срак` will often be split into `Гин` `‘` `Срак`, and `X'aro` may become `X` + `'aro` **(prediction)**. Mitigation (recommended): protect known names before tagging (replace apostrophes inside words with a placeholder letter and map back by offset), or pre-tokenise with our own rules and pass `tokenize_pretokenized=True`. Note the log uses several variants for the same name: `К‘саро` 356×, `К‘Саро` 13×, `К'саро` 3×, `K’саро` 3× (Latin K!), `X’aro` 7×.
- **Both languages:** one library, two models (`bg`, `en`). Language choice: Stanza has a `langid` processor / `MultilingualPipeline`, but with only two languages in different scripts a simple **Cyrillic-vs-Latin letter ratio per paragraph** is more reliable and free. Latin words inside a Bulgarian sentence (e.g. `RPG`) are then tagged by the bg model (usually X/PROPN) — acceptable.

### 3.2 CLASSLA (CLARIN.SI fork of Stanza) — strong runner-up for Bulgarian

- **Version:** classla 2.2.3 (PyPI, 2026-08-26), Python ≥3.8, classifiers 3.8–3.14. Code Apache-2.0 (Stanza fork).
- **Languages:** standard Slovenian, Croatian, Serbian, Macedonian, **Bulgarian**. **No English** → English still needs Stanza (same API; both can share one venv).
- **Dependencies:** `torch>=1.13,<=2.6` on Python <3.14 (so torch 2.6.0, wheel 204 MB for cp313-win), `protobuf==4.21.2` (pinned), `reldi-tokeniser==1.0.3` (rule-based tokenizer used for Bulgarian), `obeliks`, numpy ≥2 on 3.13. Stanza accepts torch 2.6, so one shared venv works, but torch is held back to 2.6.
- **Bulgarian models (CLARIN.SI, v2.1, 2023-06-27, licence CC BY-SA 4.0 — no NC clause):**
  - morphosyntax 2.1: XPOS F1 ≈ 96.83 (UPOS not stated; expected ≈99 like Stanza) — 57.4 MB model + 105.8 MB embeddings (CLARIN.SI-embed.bg).
  - lemmatiser 2.1: **lemma F1 ≈ 98.93**, uses the Bulgarian inflectional lexicon (Popov, Simov, Vidinska 1998) for lookup, seq2seq only for OOV — 53 MB.
  - BG total ≈ **216 MB** (plus parser/NER if not restricted).
- **Why it matters here:** lemma errors drop from ~2.7 % (Stanza) to ~1.1 %. Lemmas are what map inflected forms (`люлката` → `люлка`) to entry names. The lexicon also knows that a form is ambiguous (e.g. `крила` = plural of `крило` *and* l-participle of `крия`), which could support an "ambiguous noun/verb form stays plain" rule.
- **Costs:** two toolkits to keep working; older torch pin; the lexicon-based closed-class control of the tagger is documented as Slovenian-only.
- **Install (after approval):** `pip install classla==2.2.3 stanza==1.15.1` in the venv, then `classla.download('bg')` (or restricted processors) and the Stanza `en` download above. RAM/speed similar to Stanza **(estimate)**.

### 3.3 UDPipe 2 (ÚFAL, Charles University)

- **Models:** UD 2.17 (version 251125), licence **CC BY-NC-SA 4.0**. Contextual embeddings: multilingual BERT.
- **Accuracy (raw text):** bulgarian-btb UPOS 99.15, UFeats 97.95, **Lemma 98.06**; english-ewt UPOS 96.75, Lemma 97.13. Best combined numbers of all options.
- **REST service** (`https://lindat.mff.cuni.cz/services/udpipe/`, models `bulgarian-btb-ud-2.17-251125`, `english-ewt-ud-2.17-251125` confirmed in its `/api/models` list): no install at all, just HTTP from Node. **Privacy flag:** every text is sent to an external server in Czechia; the service page states that by using it you agree that data obtained during use may be used to improve their systems; no retention period was found. The campaign log would leave the owner's PC. It is offered "for testing"/non-commercial use, so also no SLA.
- **Local:** source in the `udpipe-2` branch (actively maintained, commits 2026-11-27). Inference needs TensorFlow 2, `ufal.udpipe` (UDPipe 1 for tokenisation), `ufal.chu_liu_edmonds`, plus an mBERT embeddings service; the README says a GPU is needed for reasonable performance. Model archive size not published. Too heavy/fragile for this PC compared with Stanza.

### 3.4 JavaScript / WASM — UDPipe 1

- `udpipe-node` 0.3.0 (npm, 2026-06, MPL-2.0, Node ≥20, 9.9 MB unpacked, bundles an English model and a WASM build of UDPipe 1.4.0) and `udpipe-wasm` 0.1.0 (2026-06, ~0.6 MB, browser/Node, bring-your-own model). Both are new, single-author packages.
- Models: UDPipe 1 UD 2.5 (2019), CC BY-NC-SA; `bulgarian-btb-ud-2.5` 14.4 MB, `english-ewt-ud-2.5` 16.3 MB.
- **Accuracy (raw text):** BG UPOS 97.6, **lemma 94.6**; EN UPOS 93.3, lemma 95.5. Roughly 3× the POS errors and 2× the lemma errors of Stanza on Bulgarian.
- Fast (UDPipe 1 is a small C++ model; thousands of tokens/s natively, **estimate**). Could in theory tag at render time or in a Vercel function (model 14–16 MB per language). Worth keeping as a fallback idea for entries edited on the website (tag at save time in Node), not as the main tagger.
- No other JS option found: no Bulgarian Transformers.js/ONNX POS model is published; English-only JS taggers (wink, compromise, en-pos) do not cover Bulgarian.

### 3.5 Trankit 1.1.2 — excluded

Accuracy is good (UD 2.5: BG UPOS 99.29 large / 99.18 base, lemma 97.37; EN UPOS 96.65), Apache-2.0. But last
release 2024-10-13, requires `torch>=1.6,<=2.0.1` (no Python 3.12/3.13 wheels), classifiers stop at 3.10, and
XLM-R base/large downloads are ~1–2+ GB **(estimate)** and slow on CPU. Would need a second, old Python.

### 3.6 spaCy 3.8.18 — excluded

Official model list: Bulgarian `bg` — language data only, trained pipelines "none yet". Community pipelines on
Hugging Face: `melaniab/spacy-pipeline-bg` (Apache-2.0, spaCy 3.3/3.4 era, lemmatiser unclear), `mor40/bg_pipeline`
(transformer, 477 MB wheel), `sakelariev/bg_news_sm` (spaCy 3.5 only, CC BY-NC-SA 3.0). None is maintained or
benchmarked against BTB comparably. English would be fine (`en_core_web_sm`), but two unrelated stacks gain nothing.

### 3.7 Other (not in the brief, noted for completeness)

- `bgnlp` (PyPI, Python): Bulgarian POS + lemma; small community project, no published BTB scores comparable to the above.
- **LLM tagging via the Claude CLI the import already uses**: no new dependency, handles invented names and the owner's intent ("names, places, items") directly, could even label `крила` as plain if asked "would a reader click this?". Downsides: non-deterministic, cost/time per entry, not a grammar tagger (the owner decided on a POS tagger). Mention at the checkpoint only as an alternative/complement.

## 4. Comparison table

| | Stanza | CLASSLA (+Stanza en) | UDPipe 2 REST | UDPipe 2 local | UDPipe 1 JS | Trankit | spaCy |
|---|---|---|---|---|---|---|---|
| Version / date | 1.15.1 / 2026-11 | 2.2.3 / 2026-08 | UD 2.17 / 2025-11 | branch 2026-11 | npm 0.1–0.3 / 2026-06 | 1.1.2 / 2024-10 | 3.8.18 / 2026-10 |
| Code licence | Apache-2.0 | Apache-2.0 | (service) | MPL-2.0 | MPL-2.0 | Apache-2.0 | MIT |
| Model licence | not stated; BTB data CC BY-NC-SA 3.0 | CC BY-SA 4.0 | CC BY-NC-SA 4.0 | CC BY-NC-SA 4.0 | CC BY-NC-SA | trained on UD | n/a for bg |
| Python 3.13 | yes | yes | n/a (HTTP) | TF2 dependent | n/a (Node ≥20) | **no** | yes |
| BG + EN in one | yes (2 models) | **no** (bg only) | yes | yes | yes (2 models) | yes | no bg |
| BG UPOS | 99.16 | ≈99 (XPOS 96.83) | 99.15 | 99.15 | 97.6 | 99.18–99.29 | — |
| BG lemma | 97.28 | **98.93** | 98.06 | 98.06 | 94.6 | 97.37 | — |
| EN UPOS / lemma | 96.20 / 96.63 (ewt) | via Stanza | 96.75 / 97.13 | same | 93.3 / 95.5 | 96.65 / 97.25 | — |
| Feats (Definite, Number) | yes | yes | yes | yes | yes | yes | — |
| Model download | ≈188 + 199 MB | ≈216 + 199 MB | 0 | large (not published) + mBERT | 14 + 16 MB | ~1–2 GB (est.) | — |
| Runtime dep. | torch 2.15 (127 MB whl) | torch 2.6 (204 MB whl) | none | TF2 | none | torch ≤2.0.1 | — |
| CPU, ~100k tokens | ~1–4 min (est.) | similar (est.) | network-bound | slow without GPU | seconds (est.) | slow (est.) | — |
| Text leaves PC | no | no | **yes** | no | no | no | no |

## 5. Prediction: owner's example with Stanza `bg` (top candidate)

> Съобщението гласи: „Сигналът дойде. Започва процедурата по пробуждане на детето. Утробата ще стане люлка, а люлката крила. Бездната ще трепери когато срещне погледа му“.

**(prediction — reasoned from BTB conventions; verb lemmas in BTB are the 1st person singular present form)**

| Word | UPOS | Lemma | Feats of note | Linked? |
|---|---|---|---|---|
| Съобщението | NOUN | съобщение | Def, Sing | **link** |
| гласи | VERB | глася | | plain |
| Сигналът | NOUN (small chance PROPN after `„`) | сигнал | Def, Sing | **link** |
| дойде | VERB | дойда | | plain |
| Започва | VERB | започвам | | plain |
| процедурата | NOUN | процедура | Def, Sing | **link** |
| по | ADP | по | | plain |
| пробуждане | NOUN | пробуждане | Ind, Sing | **link** |
| на | ADP | на | | plain |
| детето | NOUN | дете | Def, Sing | **link** |
| Утробата | NOUN | утроба | Def, Sing | **link** |
| ще | AUX | ща | | plain |
| стане | VERB | стана | | plain |
| люлка | NOUN | люлка | Ind, Sing | **link** |
| а | CCONJ | а | | plain |
| люлката | NOUN | люлка | Def, Sing | **link** |
| **крила** | **NOUN** (most likely; plausible alternative VERB, lemma `крия`, l-participle "hid") | крило | Ind, **Plur** | **link** (if NOUN) |
| Бездната | NOUN | бездна | Def, Sing | **link** |
| ще | AUX | ща | | plain |
| трепери | VERB | треперя | | plain |
| когато | ADV (BTB treats it as a relative adverb; SCONJ possible) | когато | | plain |
| срещне | VERB | срещна | | plain |
| погледа | NOUN | поглед | Def (short article), Sing | **link** |
| му | PRON | той | | plain |

Result under "NOUN + PROPN linked": all eight must-not-link words (`гласи`, `дойде`, `Започва`, `трепери`,
`когато`, `срещне`, `стане`) are plain **except `крила`**, and all ten "acceptable" words are linked. `крила`
is grammatically a noun here, so a correct tagger *will* tag it NOUN; if it mis-tags it as the verb `крия` the
owner gets what he wants by accident. CLASSLA would predict the same (lemma `крило` from the lexicon).

Options for `крила` (no one-off exception):
1. Accept it as linked (it is a noun; the search link is harmless).
2. **Ambiguity rule:** keep plain any common noun whose surface form is also a verb form (detectable with
   CLASSLA's inflectional lexicon or by also running a cheap "is this form a verb anywhere?" lookup). Also
   catches e.g. `стана`/`мина`-type homographs. Costs some recall.
3. **Indefinite common nouns plain unless they match an entry:** link PROPN, definite nouns, and anything
   matching a known entry; plain indefinite NOUNs (`крила`, `люлка`, `пробуждане`). `люлка`/`пробуждане` are
   only "acceptable", not required, so the example still passes. Larger effect on the whole site — needs the
   evaluation set to judge.
4. **Search-hit rule:** link a common noun to search only if its lemma occurs in at least N other entries
   (computed at tag time); rare generic nouns stay plain.

## 6. Ranked recommendation and install footprint

1. **Stanza 1.15.1, `bg` (BTB) + `en` (combined), tokenize+pos+lemma only.** One dependency, both languages,
   current, Python 3.13 on this PC, offline, deterministic, ~99 % UPOS on Bulgarian.
   - Footprint: venv `tools/tagger/.venv` (git-ignored) with `stanza==1.15.1` + `torch` 2.15.0 CPU (127 MB wheel,
     ~0.5–0.8 GB installed, estimate) + numpy/protobuf/huggingface-hub etc. Models ≈ **388 MB** (bg 188 + en 199)
     in a git-ignored folder. Total disk ≈ **1–1.3 GB** (estimate). RAM ≈ 1–1.5 GB while tagging (estimate).
     Full re-tag of ~100k tokens ≈ 1–4 min (estimate).
2. **CLASSLA 2.2.3 for Bulgarian + Stanza 1.15.1 for English** — choose this if lemma quality (entry matching of
   inflected forms) turns out to be the bottleneck, or the CC BY-SA licence is preferred.
   - Footprint: same venv with `classla==2.2.3` + `stanza==1.15.1`, torch pinned to **2.6.0** (204 MB wheel,
     ~0.8–1 GB installed, estimate), `reldi-tokeniser`, `obeliks`, `protobuf==4.21.2`. Models ≈ **415 MB**
     (CLASSLA bg ≈216 + Stanza en ≈199). Total ≈ 1.3–1.6 GB (estimate).
3. UDPipe 2 REST — only if the owner accepts sending the text to LINDAT (privacy + NC + no SLA).
4. UDPipe 1 WASM in Node — only as a lower-quality fallback for tagging entries saved on the website.

Both top choices are Stanza-API compatible, so the tagging worker can be written once and switch the Bulgarian
backend by a flag; starting with 1 and measuring against the evaluation set is cheap.

## 7. Questions for the owner

1. **`крила`**: which option in §5 (1 accept / 2 ambiguity rule / 3 indefinite nouns plain unless an entry /
   4 search-hit rule)? Best guess: 3 or 4, decided on the evaluation set.
2. **Adjectives** (e.g. `Червената` in a place name, `древен`): plain unless part of a known entry name? Best guess: plain.
3. **Numbers and units** (`3`, `двама`, `метра`): plain? Best guess: numbers plain, unit nouns follow the noun rule.
4. **Privacy:** is sending the campaign text to an external NLP server (UDPipe REST) acceptable at all? Best guess: no.
5. **Mixed-script spellings** like `K’саро` (Latin K) and `К'саро` (ASCII apostrophe): treat as the same name as `К‘саро`? Best guess: yes (normalise before matching).

## Sources

- Stanza PyPI metadata (1.15.1, 2026-11-14): https://pypi.org/pypi/stanza/json
- Stanza performance table (v1.5.1 / UD 2.12): https://stanfordnlp.github.io/stanza/performance.html
- Stanza Bulgarian / English model files: https://huggingface.co/stanfordnlp/stanza-bg , https://huggingface.co/stanfordnlp/stanza-en ; defaults: https://raw.githubusercontent.com/stanfordnlp/stanza-resources/main/resources_1.15.0.json
- UD_Bulgarian-BTB licence: https://github.com/UniversalDependencies/UD_Bulgarian-BTB
- CLASSLA: https://github.com/clarinsi/classla (README, README.closed_classes.md), https://pypi.org/pypi/classla/json
- CLASSLA Bulgarian models: https://www.clarin.si/repository/xmlui/handle/11356/1849 (morphosyntax 2.1), https://www.clarin.si/repository/xmlui/handle/11356/1850 (lemmatiser 2.1)
- PyTorch wheels: https://pypi.org/pypi/torch/2.15.0/json , https://pypi.org/pypi/torch/2.6.0/json
- UDPipe 2: https://ufal.mff.cuni.cz/udpipe/2 , https://ufal.mff.cuni.cz/udpipe/2/models , https://raw.githubusercontent.com/ufal/udpipe/udpipe-2/README.md , https://lindat.mff.cuni.cz/services/udpipe/ , https://lindat.mff.cuni.cz/policy
- UDPipe 1 models (UD 2.5): https://ufal.mff.cuni.cz/udpipe/1/models ; model files: https://github.com/jwijffels/udpipe.models.ud.2.5
- npm: https://www.npmjs.com/package/udpipe-node , https://www.npmjs.com/package/udpipe-wasm
- Trankit: https://pypi.org/pypi/trankit/json , https://trankit.readthedocs.io/en/latest/performance.html
- spaCy: https://spacy.io/usage/models ; community: https://huggingface.co/melaniab/spacy-pipeline-bg , https://huggingface.co/mor40/bg_pipeline , https://huggingface.co/sakelariev/bg_news_sm
- Stanza speed vs spaCy: https://arxiv.org/abs/2003.07082
