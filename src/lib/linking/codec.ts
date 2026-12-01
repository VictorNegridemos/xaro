// Encoding/decoding of StoredTokensV1 and the lexicon rows → Maps conversion (plan §1.2, §3.4 step 1). Pure.
import { STORED_TOKENS_VERSION, TOKENIZER_VERSION } from './config'
import { normalizeKey } from './normalize'
import {
  UPOS_CODES, UPOS_TAGS,
  type Lexicon, type LexiconForm, type LexiconLemma, type LexiconRow, type StoredTokensV1, type TagLang,
  type TokenTag, type Upos,
} from './types'

const CODE_TO_UPOS: ReadonlyMap<string, Upos> = new Map(UPOS_TAGS.map((upos) => [UPOS_CODES[upos], upos]))

export function isUpos(value: unknown): value is Upos {
  return typeof value === 'string' && (UPOS_TAGS as readonly string[]).includes(value)
}

export function uposToCode(upos: Upos): string {
  return UPOS_CODES[upos]
}

export function codeToUpos(code: string): Upos | null {
  return CODE_TO_UPOS.get(code) ?? null
}

/** Lemma as stored: lower-case NFC, '' when equal to the normalised surface. */
export function storedLemma(lemma: string, surface: string): string {
  const l = lemma.normalize('NFC').toLowerCase()
  return l === normalizeKey(surface) ? '' : l
}

/**
 * Builds the stored object for one field. `tags[i]` belongs to the word token with surface `surfaces[i]`;
 * `ranks` for name/alias fields and for text fields with English words (decision 29).
 */
export function encodeTokens(
  surfaces: readonly string[],
  tags: ReadonlyArray<{ upos: Upos; lemma: string; participle: boolean }>,
  ranks?: readonly number[],
): StoredTokensV1 {
  if (tags.length !== surfaces.length) throw new Error(`encodeTokens: ${tags.length} tags for ${surfaces.length} tokens`)
  if (ranks && ranks.length !== surfaces.length) throw new Error(`encodeTokens: ${ranks.length} ranks for ${surfaces.length} tokens`)
  const stored: StoredTokensV1 = {
    v: STORED_TOKENS_VERSION,
    k: TOKENIZER_VERSION,
    n: surfaces.length,
    u: tags.map((t) => UPOS_CODES[t.upos]).join(''),
    l: tags.map((t, i) => storedLemma(t.lemma, surfaces[i] ?? '')),
    p: tags.flatMap((t, i) => (t.participle ? [i] : [])),
  }
  if (ranks) stored.r = [...ranks]
  return stored
}

const isNonNegInt = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0

/** Shape check of a jsonb value; returns it typed, or null when it is not a valid StoredTokensV1. */
export function validateStoredTokens(value: unknown): StoredTokensV1 | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const v = value as Record<string, unknown>
  if (v.v !== STORED_TOKENS_VERSION || !isNonNegInt(v.k) || !isNonNegInt(v.n)) return null
  const n = v.n
  if (typeof v.u !== 'string' || v.u.length !== n) return null
  for (const ch of v.u) if (!CODE_TO_UPOS.has(ch)) return null
  if (!Array.isArray(v.l) || v.l.length !== n || !v.l.every((x) => typeof x === 'string')) return null
  if (!Array.isArray(v.p)) return null
  let last = -1
  for (const x of v.p) {
    if (!isNonNegInt(x) || x >= n || x <= last) return null
    last = x
  }
  if (v.r !== undefined && (!Array.isArray(v.r) || v.r.length !== n || !v.r.every(isNonNegInt))) return null
  return value as StoredTokensV1
}

/** True when the stored tags can be used for these word tokens (same tokenizer version and count). */
export function tokensMatch(stored: StoredTokensV1 | null, wordCount: number): stored is StoredTokensV1 {
  return stored !== null && stored.k === TOKENIZER_VERSION && stored.n === wordCount
}

/** Decodes every token; `surfaces[i]` resolves an empty stored lemma. Assumes a validated object. */
export function decodeTokens(stored: StoredTokensV1, surfaces: readonly string[]): TokenTag[] {
  const participles = new Set(stored.p)
  const out: TokenTag[] = []
  for (let i = 0; i < stored.n; i += 1) {
    const lemma = stored.l[i] ?? ''
    const tag: TokenTag = {
      upos: CODE_TO_UPOS.get(stored.u[i] ?? '') ?? 'X',
      lemma: lemma === '' ? normalizeKey(surfaces[i] ?? '') : lemma,
      participle: participles.has(i),
    }
    if (stored.r) tag.rank = stored.r[i] ?? 0
    out.push(tag)
  }
  return out
}

/** Converts `tag_lexicon` rows into lookup maps (used by report.ts and context.ts). Unknown langs are ignored. */
export function toLexicon(rows: readonly LexiconRow[]): Lexicon {
  const forms: Record<TagLang, Map<string, LexiconForm>> = { bg: new Map(), en: new Map() }
  const lemmas: Record<TagLang, Map<string, LexiconLemma>> = { bg: new Map(), en: new Map() }
  let meta: Lexicon['meta'] = null
  for (const row of rows) {
    if (row.kind === 'meta') {
      if (row.lang === '*' && row.term === 'build') {
        meta = { nTokens: row.nTokens, nEntries: row.nEntries, builtAt: row.builtAt ?? null }
      }
      continue
    }
    if (row.lang !== 'bg' && row.lang !== 'en') continue
    if (row.kind === 'form') {
      forms[row.lang].set(row.term, {
        upos: isUpos(row.upos) ? row.upos : null,
        lemma: row.lemma,
        nTokens: row.nTokens,
        nEntries: row.nEntries,
        verbSeen: row.verbSeen,
        lowerSeen: row.lowerSeen,
        participle: row.participle,
      })
    } else if (row.kind === 'lemma') {
      lemmas[row.lang].set(row.term, { nTokens: row.nTokens, nEntries: row.nEntries })
    }
  }
  return { forms, lemmas, meta }
}

/** An empty lexicon (before the first tag run). */
export const EMPTY_LEXICON: Lexicon = toLexicon([])
