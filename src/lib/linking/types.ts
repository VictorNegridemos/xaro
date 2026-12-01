// Shared types of the word-linking feature (docs/word-linking/03-plan.md §1.2, §2, §3).
// Pure: no database, no Node-only imports. Every stream builds on these shapes; change them only through the
// orchestrator.

/** Universal POS tags (UD v2). */
export const UPOS_TAGS = [
  'ADJ', 'ADP', 'ADV', 'AUX', 'CCONJ', 'DET', 'INTJ', 'NOUN', 'NUM', 'PART', 'PRON', 'PROPN', 'PUNCT', 'SCONJ',
  'SYM', 'VERB', 'X',
] as const
export type Upos = (typeof UPOS_TAGS)[number]

/** One code letter per UPOS in `StoredTokensV1.u` (plan §1.2). */
export const UPOS_CODES: Readonly<Record<Upos, string>> = {
  NOUN: 'n', PROPN: 'p', ADJ: 'a', VERB: 'v', AUX: 'x', ADV: 'd', ADP: 'r', CCONJ: 'c', SCONJ: 's', DET: 't',
  NUM: 'm', PART: 'q', PRON: 'o', INTJ: 'i', PUNCT: 'u', SYM: 'y', X: 'z',
}

/**
 * Stored tags of one text field (`entity_text_tags.tokens`), aligned with the word tokens of
 * `tokenizeField(text)` of tokenizer version `k`.
 */
export interface StoredTokensV1 {
  v: 1
  /** TOKENIZER_VERSION used. */
  k: number
  /** Number of word tokens. */
  n: number
  /** One UPOS code letter per word token (UPOS_CODES). */
  u: string
  /** Lemma per token, lower-case NFC; '' when equal to the token's normalised surface (normalizeKey). */
  l: string[]
  /** Indices of tokens with VerbForm=Part, ascending. */
  p: number[]
  /**
   * Name/alias fields, and text fields with English (Latin/hybrid) words (decision 29): per token, 1-based rank
   * in the tagger's pretrained vocabulary (0 = absent) — the rank of the normalised form, else (form absent) the
   * rank of its tagged lemma. Vocabulary language by token script (Cyrillic → bg, Latin/hybrid → en; hybrids use
   * their Latin base).
   */
  r?: number[]
}

/** One decoded tag of a word token. */
export interface TokenTag {
  upos: Upos
  /** Lemma, lower-case NFC, never '' (the normalised surface when stored as ''). */
  lemma: string
  participle: boolean
  /** Vocabulary rank (names/aliases; text fields with English words), 0 = absent; undefined when not stored. */
  rank?: number
}

/** Language of a paragraph as sent to the tagger. */
export type TagLang = 'bg' | 'en'
/** `entity_text_tags.lang`. */
export type FieldLang = 'bg' | 'en' | 'mixed' | 'none'

/** A row of `entity_text_tags` as read by the app and the tagger. */
export interface EntityTextTagRow {
  entityId: number
  field: string
  textHash: string
  tagger: string
  lang: FieldLang
  tokens: StoredTokensV1
  taggedAt?: Date
}

// ---------------------------------------------------------------------------------------------------------
// Rendering

export type Segment =
  | { t: string; kind: 'plain' }
  | { t: string; kind: 'entry'; href: string; entityId: number }
  | { t: string; kind: 'search'; href: string }

// ---------------------------------------------------------------------------------------------------------
// Lexicon (`tag_lexicon`, plan §1.2)

export type LexiconLang = 'bg' | 'en' | '*'
export type LexiconKind = 'form' | 'lemma' | 'meta'

/** A row of `tag_lexicon` (built_at is set by the database default). */
export interface LexiconRow {
  lang: LexiconLang
  kind: LexiconKind
  term: string
  upos: Upos | null
  lemma: string | null
  nTokens: number
  nEntries: number
  verbSeen: boolean
  lowerSeen: boolean
  participle: boolean
  builtAt?: Date | null
}

/** Statistics of one normalised surface form (kind `form`). */
export interface LexiconForm {
  upos: Upos | null
  lemma: string | null
  nTokens: number
  nEntries: number
  verbSeen: boolean
  lowerSeen: boolean
  participle: boolean
}

/** Document frequency of one noun lemma (kind `lemma`). */
export interface LexiconLemma {
  nTokens: number
  nEntries: number
}

/** In-memory lexicon: maps keyed by `term` per language. Built by `toLexicon` (codec.ts). */
export interface Lexicon {
  forms: Readonly<Record<TagLang, ReadonlyMap<string, LexiconForm>>>
  lemmas: Readonly<Record<TagLang, ReadonlyMap<string, LexiconLemma>>>
  /** The `meta`/`build` row; null when the lexicon was never built. */
  meta: { nTokens: number; nEntries: number; builtAt: Date | null } | null
}

// ---------------------------------------------------------------------------------------------------------
// Name index (plan §3.3). Built by `buildNameIndex` (name-index.ts, stream B).

/** Classes of §3.3 in their order (first that applies wins). `dropped` forms are never put in the index. */
export type NameFormClass =
  | 'dropped' | 'number' | 'two-letter' | 'ordinary-lower' | 'ordinary' | 'short' | 'distinctive' | 'phrase'
  | 'lower-phrase'

export interface NameFormToken {
  /** Surface as written in the name/alias. */
  surface: string
  /** normalizeKey(surface). */
  key: string
  /** Stems used for key (inflected) matching; may be empty. */
  stems: string[]
  /** Function word inside a phrase (`на`, `of`, `the`): exact match only. */
  functionWord: boolean
  /** Tagged dictionary form (lemma) of the token; null when the name has no fresh tags (decision 23 tie-break). */
  lemma: string | null
  /** Text between the previous token and this one in the name/alias as written ('' for the first token). */
  sep: string
  /** In the tagger's vocabulary (rank > 0), i.e. an ordinary word; null when the name has no fresh tags. */
  ordinary: boolean | null
  /**
   * Word class for definite-article variants (decision 31) from the name's tag: `adj` (ADJ or a participle), `noun`
   * (NOUN, PROPN), else `any` (also when the name has no fresh tags).
   */
  articleKind: 'noun' | 'adj' | 'any'
}

export interface NameForm {
  entityId: number
  slug: string
  /** true for the entity's name, false for an alias. */
  isName: boolean
  /** The name/alias text as stored. */
  text: string
  cls: Exclude<NameFormClass, 'dropped'>
  tokens: NameFormToken[]
  /**
   * A multi-word name whose content words (not function words, not numbers) are all ordinary words: it matches only
   * on its exact spelling or with the Bulgarian definite article added/removed, never by other inflection
   * (decisions 26, 31: `търговския съюз` → „Търговският съюз“, `три пътя` ≠ „Три пъти“).
   */
  ordinaryPhrase: boolean
  /**
   * Decision 32: a multi-word name made only of numbers, number/cardinal words and unit words („Три пъти“). Like an
   * ordinary-word name it matches another entry only exactly and capitalised in the middle of a sentence.
   */
  numericPhrase?: boolean
}

export interface NameIndex {
  forms: readonly NameForm[]
  /** Forms by the key (normalizeKey) of their first token, and by each stem of their first token. */
  byFirst: ReadonlyMap<string, readonly NameForm[]>
  /** Forms per entity (own names, step 2a). */
  byEntity: ReadonlyMap<number, readonly NameForm[]>
}

/** Name sources (live `entities` columns). */
export interface NameSourceEntity {
  id: number
  slug: string
  name: string
  aliases: string[]
}

/** Input of `buildNameIndex`: live names plus their stored `name` / `alias:i` tag rows. */
export interface NameIndexInput {
  entities: readonly NameSourceEntity[]
  /** Rows with field `name` or `alias:<i>`; stale rows (hash mismatch) are ignored by the builder. */
  tags: readonly EntityTextTagRow[]
  lexicon: Lexicon
}

// ---------------------------------------------------------------------------------------------------------
// Tagging run (`npm run tag`, `scripts/lib/tagger/run-tagging.ts`, plan §2.5)

export type TagScope =
  | { kind: 'changed' }
  | { kind: 'all' }
  | { kind: 'entry'; slugs: string[] }

export interface TagOptions {
  scope: TagScope
  /** Tag in memory, compute writes and lexicon, print the plan; read-only transaction only. */
  dryRun: boolean
  /** Print a per-word report for this many entities after the run (`--sample <n>`). */
  sample?: number
  log: (line: string) => void
}

export interface TagTimings {
  loadMs: number
  tagMs: number
  writeMs: number
  lexiconMs: number
  totalMs: number
}

export interface TagReport {
  dryRun: boolean
  /** Stored tagger identity, e.g. `stanza-1.15.1/bg-1.15.0/en-1.15.0/tok-1`. */
  tagger: string
  fieldsSelected: number
  fieldsTagged: number
  wordTokens: number
  inserted: number
  updated: number
  unchanged: number
  deleted: number
  /** Fields edited on the website while the run was tagging (left stale). */
  skippedEdited: number
  lexiconRows: number
  /** Terms longer than 200 characters left out of the lexicon. */
  lexiconSkippedTerms: number
  /** Stale rows left out of the lexicon because their `n` no longer matches the current text. */
  lexiconExcludedStale: number
  timings: TagTimings
}

export const TAGGER_SETUP_HINT = 'powershell -ExecutionPolicy Bypass -File tools/tagger/setup.ps1'

/** The Python tagger is not installed (exit code 2 of `npm run tag`; a warning in `npm run import`). */
export class TaggerUnavailableError extends Error {
  constructor(message = `Tagger not installed: run ${TAGGER_SETUP_HINT}`) {
    super(message)
    this.name = 'TaggerUnavailableError'
  }
}
