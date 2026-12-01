"""Word-linking tagger worker (docs/word-linking/03-plan.md §2.3).

Run with the project venv, isolated and in UTF-8 mode:
    .venv/Scripts/python -I -X utf8 tools/tagger/worker.py --models tools/tagger/models            (serve)
    .venv/Scripts/python -I -X utf8 tools/tagger/worker.py --download --models tools/tagger/models (setup)
    .venv/Scripts/python -I -X utf8 tools/tagger/worker.py --selftest --models tools/tagger/models (checks)

Protocol (serve): stdout carries exactly one JSON object per line; logs go to stderr only.
  first line  {"ready":true,"tagger":"stanza-<v>/bg-<v>/en-<v>","torch":"<v>","load_ms":<n>}
  request     {"id":1,"op":"tag","lang":"bg","sentences":[["Съобщението","гласи",...],...]}
  response    {"id":1,"ok":true,"tags":[[["NOUN","съобщение",0],...],...],"ms":<n>}
  request     {"id":2,"op":"vocab","lang":"bg","words":["бездната","коднинг"]}
  response    {"id":2,"ok":true,"ranks":[1834,0]}
  request     {"op":"quit"}  -> exit 0
  any error   {"id":...,"ok":false,"error":"..."}
Input is pretokenized (one list of tokens per sentence); exactly one [upos, lemma, isParticiple] comes back per
input token (asserted per sentence). For an English multi-word token (mwt) the first word whose UPOS is not
PART/AUX/PRON/ADP/DET is reported (else the first word).
"""

import argparse
import json
import os
import sys
import time
import unicodedata

for _stream in (sys.stdin, sys.stdout, sys.stderr):
    try:
        if _stream is sys.stdout:
            _stream.reconfigure(encoding="utf-8", newline="\n")
        else:
            _stream.reconfigure(encoding="utf-8")
    except (AttributeError, ValueError):
        pass

PROCESSORS = {"bg": "tokenize,pos,lemma", "en": "tokenize,mwt,pos,lemma"}
LANGS = ("bg", "en")
MWT_SKIP = {"PART", "AUX", "PRON", "ADP", "DET"}
APOSTROPHES = "'‘’ʼ`´"


def log(*parts):
    print(*parts, file=sys.stderr, flush=True)


def emit(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n")
    sys.stdout.flush()


def normalize_word(word):
    """Lower-case NFC, every apostrophe variant -> ' (the vocabulary lookup key)."""
    w = unicodedata.normalize("NFC", word).lower()
    for ch in APOSTROPHES:
        w = w.replace(ch, "'")
    return w


# ------------------------------------------------------------------------------------------------------------
# Models


def download(models):
    # Verify TLS against the operating system's certificate store (as pip does), not only certifi's bundle:
    # machines whose antivirus/proxy re-signs HTTPS otherwise fail with CERTIFICATE_VERIFY_FAILED.
    try:
        import truststore

        truststore.inject_into_ssl()
    except ImportError:
        pass
    import stanza

    os.makedirs(models, exist_ok=True)
    for lang in LANGS:
        stanza.download(lang, model_dir=models, processors=PROCESSORS[lang], logging_level="WARN")


def model_version(models, lang):
    """Resources version recorded for this language in the downloaded resources.json."""
    try:
        with open(os.path.join(models, "resources.json"), encoding="utf-8") as fh:
            resources = json.load(fh)
        version = resources.get(lang, {}).get("version") or resources.get("version")
        if version:
            return str(version)
    except (OSError, ValueError):
        pass
    from stanza.resources.common import DEFAULT_RESOURCES_VERSION

    return str(DEFAULT_RESOURCES_VERSION)


class Vocab:
    """1-based rank of a word in the pos processor's pretrained word vocabulary (0 = absent)."""

    def __init__(self, pipeline):
        pos = pipeline.processors["pos"]
        pretrain = getattr(pos, "_pretrain", None) or getattr(pos, "pretrain", None)
        if pretrain is None:
            raise RuntimeError("pos processor has no pretrained vocabulary")
        vocab = pretrain.vocab
        units = list(getattr(vocab, "_id2unit"))
        # Reserved units (<PAD>, <UNK>, <EMPTY>, <ROOT>) come first; ranks count real words only.
        reserved = 0
        while reserved < len(units) and isinstance(units[reserved], str) and units[reserved].startswith("<") and units[reserved].endswith(">"):
            reserved += 1
        self.size = len(units) - reserved
        self.rank = {}
        for i, unit in enumerate(units[reserved:], start=1):
            key = normalize_word(unit)
            if key not in self.rank:
                self.rank[key] = i

    def ranks(self, words):
        return [self.rank.get(normalize_word(w), 0) for w in words]


class Tagger:
    def __init__(self, models):
        import stanza
        import torch

        started = time.perf_counter()
        self.pipelines = {}
        self.vocabs = {}
        for lang in LANGS:
            self.pipelines[lang] = stanza.Pipeline(
                lang,
                dir=models,
                processors=PROCESSORS[lang],
                tokenize_pretokenized=True,
                download_method=None,
                use_gpu=False,
                logging_level="WARN",
            )
            self.vocabs[lang] = Vocab(self.pipelines[lang])
        self.load_ms = int((time.perf_counter() - started) * 1000)
        self.tagger = "stanza-{}/bg-{}/en-{}".format(
            stanza.__version__, model_version(models, "bg"), model_version(models, "en")
        )
        self.torch = torch.__version__

    def tag(self, lang, sentences):
        if lang not in self.pipelines:
            raise ValueError("unknown lang: {!r}".format(lang))
        if not isinstance(sentences, list) or not sentences:
            raise ValueError("sentences must be a non-empty list")
        for s in sentences:
            if not isinstance(s, list) or not s or not all(isinstance(t, str) and t and not any(c.isspace() for c in t) for t in s):
                raise ValueError("every sentence must be a non-empty list of non-empty tokens without whitespace")
        doc = self.pipelines[lang](sentences)
        if len(doc.sentences) != len(sentences):
            raise AssertionError("sentence count {} != {}".format(len(doc.sentences), len(sentences)))
        out = []
        for given, sent in zip(sentences, doc.sentences):
            tokens = sent.tokens
            if len(tokens) != len(given):
                raise AssertionError("token count {} != {} in sentence {!r}".format(len(tokens), len(given), " ".join(given)[:200]))
            row = []
            for surface, token in zip(given, tokens):
                if token.text != surface:
                    raise AssertionError("token {!r} came back as {!r}".format(surface, token.text))
                words = token.words
                if not words:
                    raise AssertionError("token {!r} has no words".format(surface))
                word = next((w for w in words if (w.upos or "X") not in MWT_SKIP), words[0])
                upos = word.upos or "X"
                lemma = unicodedata.normalize("NFC", word.lemma if word.lemma else surface).lower()
                feats = word.feats or ""
                participle = 1 if "VerbForm=Part" in feats.split("|") else 0
                row.append([upos, lemma, participle])
            out.append(row)
        return out

    def vocab(self, lang, words):
        if lang not in self.vocabs:
            raise ValueError("unknown lang: {!r}".format(lang))
        if not isinstance(words, list) or not all(isinstance(w, str) for w in words):
            raise ValueError("words must be a list of strings")
        return self.vocabs[lang].ranks(words)


# ------------------------------------------------------------------------------------------------------------
# Serve


def serve(models):
    try:
        tagger = Tagger(models)
    except Exception as exc:  # noqa: BLE001 - reported to Node, which aborts the run
        emit({"ready": False, "error": "{}: {}".format(type(exc).__name__, exc)})
        return 1
    emit({"ready": True, "tagger": tagger.tagger, "torch": tagger.torch, "load_ms": tagger.load_ms})
    for raw in sys.stdin:
        line = raw.strip()
        if not line:
            continue
        req_id = None
        try:
            req = json.loads(line)
            req_id = req.get("id")
            op = req.get("op")
            if op == "quit":
                return 0
            started = time.perf_counter()
            if op == "tag":
                tags = tagger.tag(req.get("lang"), req.get("sentences"))
                emit({"id": req_id, "ok": True, "tags": tags, "ms": int((time.perf_counter() - started) * 1000)})
            elif op == "vocab":
                emit({"id": req_id, "ok": True, "ranks": tagger.vocab(req.get("lang"), req.get("words"))})
            else:
                raise ValueError("unknown op: {!r}".format(op))
        except Exception as exc:  # noqa: BLE001 - every failure becomes one error line
            emit({"id": req_id, "ok": False, "error": "{}: {}".format(type(exc).__name__, exc)})
    return 0


# ------------------------------------------------------------------------------------------------------------
# Self-test

OWNER_SENTENCE = (
    "Съобщението гласи : „ Сигналът дойде . Започва процедурата по пробуждане на детето . Утробата ще стане люлка , "
    "а люлката крила . Бездната ще трепери когато срещне погледа му “ ."
)
SANITY = {
    "bg": {
        "ordinary": ["Бездната", "Гласът", "Света", "Планетата", "Андроидът", "детето", "сърцето", "селището", "сградата", "кубът"],
        "distinctive": ["Коднинг", "коднинга", "Танзин", "танзина", "Даморти", "дамортите", "Дисеанците", "Етернус", "Вандър",
                        "Калдър", "Мидга", "Ласут", "Олкор", "К'саро", "Тръстерите", "тръстери"],
    },
    "en": {
        "ordinary": ["Thrusters", "Propulsion", "Weapons", "Core", "Warp"],
        "distinctive": ["X'aro", "Ereshkigal", "Yaraslav", "Olkor", "Ir'Htelekmari"],
    },
}
# Each list is one sentence; the marked token must come back as exactly one result (decision 18).
ONE_RESULT_CASES = [
    ("en", ["I", "don't", "know", "."], "don't"),
    ("en", ["The", "ship's", "core", "is", "offline", "."], "ship's"),
    ("en", ["X'aro", "is", "equipped", "with", "rail", "cannons", "."], "X'aro"),
    ("bg", ["Ипаг'Тангол", "е", "тук", "."], "Ипаг'Тангол"),
]


def selftest(models):
    failures = []
    tagger = Tagger(models)
    print("tagger: {}  torch: {}  load: {} ms".format(tagger.tagger, tagger.torch, tagger.load_ms))
    for lang in LANGS:
        print("vocab {}: {} words".format(lang, tagger.vocabs[lang].size))

    owner = [OWNER_SENTENCE.split(" ")]
    started = time.perf_counter()
    tags = tagger.tag("bg", owner)
    print("\nowner example ({} ms):".format(int((time.perf_counter() - started) * 1000)))
    for surface, (upos, lemma, part) in zip(owner[0], tags[0]):
        print("  {:<14} {:<6} {}{}".format(surface, upos, lemma, "  VerbForm=Part" if part else ""))

    print("\none result per input token:")
    for lang, sentence, focus in ONE_RESULT_CASES:
        try:
            result = tagger.tag(lang, [sentence])[0]
            ok = len(result) == len(sentence)
            i = sentence.index(focus)
            print("  {:<3} {:<14} -> {} {}  {}".format(lang, focus, result[i][0], result[i][1], "ok" if ok else "FAIL"))
            if not ok:
                failures.append(focus)
        except Exception as exc:  # noqa: BLE001 - a failing case is reported and counted, the self-test continues
            print("  {:<3} {:<14} -> FAIL {}".format(lang, focus, exc))
            failures.append(focus)

    print("\nvocabulary ranks of the sanity lists (form / lemma when tagged as one-word sentence):")
    for lang, lists in SANITY.items():
        for kind, words in lists.items():
            sentences = [[w] for w in words]
            single = tagger.tag(lang, sentences)
            lemmas = [row[0][1] for row in single]
            ranks = tagger.vocab(lang, words)
            lemma_ranks = tagger.vocab(lang, lemmas)
            for w, row, r, lr in zip(words, single, ranks, lemma_ranks):
                print("  {} {:<11} {:<14} rank {:>7}  {:<6} lemma {:<14} rank {:>7}".format(lang, kind, w, r, row[0][0], row[0][1], lr))

    # Throughput: the owner sentence repeated as 40 sentences in one request.
    batch = owner * 40
    started = time.perf_counter()
    tagger.tag("bg", batch)
    seconds = time.perf_counter() - started
    n = sum(len(s) for s in batch)
    print("\nthroughput bg: {} tokens in {:.2f} s = {:.0f} tokens/s".format(n, seconds, n / seconds if seconds else 0))

    if failures:
        print("\nSELFTEST FAILED: {}".format(", ".join(failures)))
        return 1
    print("\nSELFTEST OK")
    return 0


def main():
    parser = argparse.ArgumentParser(description="Stanza word tagger worker (JSON lines on stdin/stdout).")
    parser.add_argument("--models", required=True, help="Stanza model directory")
    parser.add_argument("--download", action="store_true", help="download the bg and en models and exit")
    parser.add_argument("--selftest", action="store_true", help="run the self-test and exit (0 = ok)")
    args = parser.parse_args()
    if args.download:
        download(args.models)
        return 0
    if args.selftest:
        return selftest(args.models)
    return serve(args.models)


if __name__ == "__main__":
    sys.exit(main())
