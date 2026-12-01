// Tunable constants of the word linker (plan §3.4). Thresholds are code constants on purpose: the lexicon stores
// raw counts, so changing a value here needs no re-tag.

/** Bulgarian (Cyrillic) common nouns are linked when their lemma occurs in at least this many entries (decision 11). */
export const N_BG = 3
/** English (Latin / hybrid) common nouns: document-frequency threshold (decision 12). */
export const N_EN = 2

/**
 * Ordinary-word test of a single-token name/alias (plan §3.3). Measured in Step 2 (stream A, `worker.py --selftest`,
 * vocabulary 249,995 per language): a rank cut on the form alone fails Bulgarian (`Андроидът` has form rank 0 like
 * the distinctive names); with `r` = form rank, else lemma rank, every cut ≥ 122,968 (bg) / ≥ 58,953 (en) separates
 * the sanity lists, the largest being the whole vocabulary. So the method is **membership** for both languages:
 * ordinary ⇔ rank > 0 (or a NOUN whose lemma ≠ surface has lemma DF ≥ N + 1).
 */
export const ORDINARY_WORD_METHOD: Readonly<{ bg: 'rank' | 'membership'; en: 'rank' | 'membership' }> = {
  bg: 'membership',
  en: 'membership',
}

/** Rank limit of the `rank` method (unused while ORDINARY_WORD_METHOD is membership; 0 = no limit configured). */
export const ORDINARY_VOCAB_RANK: Readonly<{ bg: number; en: number }> = { bg: 0, en: 0 }

/** Number-only aliases link only with at least this many digits (decision 17③). */
export const MIN_NUMBER_ALIAS_DIGITS = 3

/** Bump on every change of tokenize.ts: stored rows of an older version become stale (fallback until re-tag). */
export const TOKENIZER_VERSION = 1

/**
 * Bump on every change of how the tagging run routes tokens to the language models (run-tagging.ts): it is part
 * of the stored tagger id, so `npm run tag` (--changed) re-tags older rows and the lexicon counts only new ones.
 * 2: Latin-script runs inside Bulgarian sentences (and Cyrillic runs inside English ones) are tagged with their
 * own language's model (decision 25).
 */
export const TAGGER_ROUTING_VERSION = 2

/** `StoredTokensV1.v`. */
export const STORED_TOKENS_VERSION = 1
