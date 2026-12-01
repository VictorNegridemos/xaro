// Lexicon builder (plan §1.2, §2.5 step 4d). Pure: corpus statistics of the text fields (summary, body, attr:*)
// whose stored rows carry the current tagger. Raw counts only; thresholds stay code constants (config.ts).
import { TOKENIZER_VERSION } from './config'
import { decodeTokens } from './codec'
import { normalizeKey } from './normalize'
import { tokenizeField, type WordToken } from './tokenize'
import { UPOS_TAGS, type LexiconRow, type StoredTokensV1, type TagLang, type Upos } from './types'

/** One text field (summary, body, attr:*) whose stored row has the current tagger (fresh or stale by hash). */
export interface LexiconSourceField {
  entityId: number
  field: string
  /** Current text of the field (forms are read from it). */
  text: string
  tokens: StoredTokensV1
}

export interface BuildLexiconResult {
  /** form + lemma rows plus the `meta`/`build` row (lang `*`). */
  rows: LexiconRow[]
  /** Terms longer than 200 characters that were left out. */
  skippedTerms: number
  /** Fields left out because `tokens.n` (or `k`) no longer matches the current text. */
  excludedStale: number
}

/** `tag_lexicon_term` CHECK: 1..200 characters. */
export const MAX_TERM_LENGTH = 200

const VERBAL: ReadonlySet<Upos> = new Set(['VERB', 'AUX'])
const UPOS_ORDER: ReadonlyMap<Upos, number> = new Map(UPOS_TAGS.map((u, i) => [u, i]))

/**
 * Language of a word token for the lexicon: Cyrillic → `bg`; Latin or hybrid (Latin base + Cyrillic suffix) →
 * `en`; a mixed non-hybrid token by its majority script; tokens without letters (numbers) → null (not counted).
 */
export function lexiconLang(word: Pick<WordToken, 'script' | 'hybrid' | 'taggerForm'>): TagLang | null {
  if (word.hybrid) return 'en'
  if (word.script === 'cyr') return 'bg'
  if (word.script === 'lat') return 'en'
  if (word.script === 'mixed') {
    let cyr = 0
    let lat = 0
    for (const ch of word.taggerForm) {
      if (/\p{Script=Cyrillic}/u.test(ch)) cyr += 1
      else if (/\p{Script=Latin}/u.test(ch)) lat += 1
    }
    return cyr >= lat ? 'bg' : 'en'
  }
  return null
}

interface FormAcc {
  upos: Map<Upos, number>
  /** UPOS counts in summary/body only (sentences); attribute values have no context (decision 39). */
  proseUpos: Map<Upos, number>
  lemma: Map<string, number>
  nTokens: number
  entities: Set<number>
  verbSeen: boolean
  lowerSeen: boolean
  participles: number
}

interface LemmaAcc {
  nTokens: number
  entities: Set<number>
}

function majorityUpos(counts: ReadonlyMap<Upos, number>): Upos | null {
  let best: Upos | null = null
  let bestCount = -1
  for (const [upos, count] of counts) {
    if (count > bestCount || (count === bestCount && best !== null && (UPOS_ORDER.get(upos) ?? 99) < (UPOS_ORDER.get(best) ?? 99))) {
      best = upos
      bestCount = count
    }
  }
  return best
}

function majorityLemma(counts: ReadonlyMap<string, number>): string | null {
  let best: string | null = null
  let bestCount = -1
  for (const [lemma, count] of counts) {
    if (count > bestCount || (count === bestCount && best !== null && lemma < best)) {
      best = lemma
      bestCount = count
    }
  }
  return best
}

const tooLong = (term: string) => term.length > MAX_TERM_LENGTH

/** Names and aliases of one entity (decision 33). */
export interface LexiconNameSource {
  /** Entity id (decision 43); without it only the decision-33 rule applies. */
  id?: number
  name: string
  aliases: readonly unknown[]
}

const nameKeys = (text: string) => tokenizeField(text).words.map((w) => normalizeKey(w.surface))

/**
 * Decision 43: on an entity's own page a lower-case use of its own one-word name or alias (the chant „да живее
 * беднякът!“ on Беднякът's page) is the name, not the word used as a common word: it does not set lower_seen.
 * Returns the one-word name keys per entity id.
 */
function ownSingleNames(names: readonly LexiconNameSource[]): Map<number, Set<string>> {
  const out = new Map<number, Set<string>>()
  for (const entity of names) {
    if (typeof entity.id !== 'number') continue
    const singles = [entity.name, ...entity.aliases]
      .filter((t): t is string => typeof t === 'string')
      .map(nameKeys)
      .filter((k) => k.length === 1)
      .map((k) => k[0] as string)
    if (singles.length > 0) out.set(entity.id, new Set(singles))
  }
  return out
}

/**
 * Decision 33: lower-case uses of an entity's one-word name inside that entity's own multi-word name („храбрия
 * откривател“ for „Храбрия“) are the name itself, not the word used as a common word: they do not set lower_seen.
 * Returns, per first key, the multi-word key sequences and the one-word name keys of the same entity they contain.
 */
function ownNameSequences(names: readonly LexiconNameSource[]): Map<string, Array<{ keys: string[]; singles: Set<string> }>> {
  const out = new Map<string, Array<{ keys: string[]; singles: Set<string> }>>()
  for (const entity of names) {
    const texts = [entity.name, ...entity.aliases].filter((t): t is string => typeof t === 'string')
    const all = texts.map(nameKeys)
    const singles = new Set(all.filter((k) => k.length === 1).map((k) => k[0] as string))
    if (singles.size === 0) continue
    for (const keys of all) {
      if (keys.length < 2 || !keys.some((k) => singles.has(k))) continue
      const list = out.get(keys[0] as string) ?? []
      list.push({ keys, singles })
      out.set(keys[0] as string, list)
    }
  }
  return out
}

/** Word indexes of a field that lie inside an own multi-word name and are that entity's one-word name. */
function insideOwnName(keys: readonly string[], sequences: ReturnType<typeof ownNameSequences>): Set<number> {
  const out = new Set<number>()
  keys.forEach((key, i) => {
    for (const seq of sequences.get(key) ?? []) {
      if (!seq.keys.every((k, j) => keys[i + j] === k)) continue
      seq.keys.forEach((k, j) => { if (seq.singles.has(k)) out.add(i + j) })
    }
  })
  return out
}

/**
 * Builds `form` and `lemma` rows per language plus the `meta`/`build` row. A field contributes only when its
 * stored `k` equals TOKENIZER_VERSION and its `n` equals the word-token count of the current text (forms are
 * read from the current text, tags from the row); otherwise it is counted in `excludedStale`.
 * Lemma rows: tokens tagged NOUN (tagged lemma), and Latin/hybrid tokens tagged X or SYM (lemma = the normalised
 * surface, the Latin base for hybrids) — the linker treats those as common nouns. Rows are sorted by
 * (lang, kind, term). Terms over 200 characters are skipped and counted (distinct terms).
 */
export function buildLexicon(fields: readonly LexiconSourceField[], names: readonly LexiconNameSource[] = []): BuildLexiconResult {
  const sequences = ownNameSequences(names)
  const ownSingles = ownSingleNames(names)
  const forms: Record<TagLang, Map<string, FormAcc>> = { bg: new Map(), en: new Map() }
  const lemmas: Record<TagLang, Map<string, LemmaAcc>> = { bg: new Map(), en: new Map() }
  const skipped = new Set<string>()
  const entities = new Set<number>()
  let excludedStale = 0
  let wordTokens = 0

  for (const field of fields) {
    const tokenized = tokenizeField(field.text)
    if (field.tokens.k !== TOKENIZER_VERSION || field.tokens.n !== tokenized.words.length) {
      excludedStale += 1
      continue
    }
    const tags = decodeTokens(field.tokens, tokenized.words.map((w) => w.surface))
    entities.add(field.entityId)
    const prose = !field.field.startsWith('attr:')
    const ownName = sequences.size > 0 ? insideOwnName(tokenized.words.map((w) => normalizeKey(w.surface)), sequences) : new Set<number>()
    tokenized.words.forEach((word, i) => {
      const tag = tags[i]
      if (!tag) return
      wordTokens += 1
      const lang = lexiconLang(word)
      if (lang === null) return

      const term = normalizeKey(word.surface)
      if (tooLong(term)) {
        skipped.add(term)
      } else {
        let acc = forms[lang].get(term)
        if (!acc) {
          acc = { upos: new Map(), proseUpos: new Map(), lemma: new Map(), nTokens: 0, entities: new Set(), verbSeen: false, lowerSeen: false, participles: 0 }
          forms[lang].set(term, acc)
        }
        acc.nTokens += 1
        acc.entities.add(field.entityId)
        acc.upos.set(tag.upos, (acc.upos.get(tag.upos) ?? 0) + 1)
        if (prose) acc.proseUpos.set(tag.upos, (acc.proseUpos.get(tag.upos) ?? 0) + 1)
        acc.lemma.set(tag.lemma, (acc.lemma.get(tag.lemma) ?? 0) + 1)
        if (VERBAL.has(tag.upos)) acc.verbSeen = true
        if (/^\p{Ll}/u.test(word.surface) && !ownName.has(i) && !ownSingles.get(field.entityId)?.has(term)) acc.lowerSeen = true
        if (tag.participle) acc.participles += 1
      }

      let lemma: string | null = null
      if (tag.upos === 'NOUN') lemma = tag.lemma
      else if ((tag.upos === 'X' || tag.upos === 'SYM') && lang === 'en') lemma = normalizeKey(word.hybridBase ?? word.surface)
      if (lemma === null || lemma === '') return
      if (tooLong(lemma)) {
        skipped.add(lemma)
        return
      }
      let lacc = lemmas[lang].get(lemma)
      if (!lacc) {
        lacc = { nTokens: 0, entities: new Set() }
        lemmas[lang].set(lemma, lacc)
      }
      lacc.nTokens += 1
      lacc.entities.add(field.entityId)
    })
  }

  const rows: LexiconRow[] = []
  for (const lang of ['bg', 'en'] as const) {
    for (const term of [...forms[lang].keys()].sort()) {
      const acc = forms[lang].get(term)
      if (!acc) continue
      const lemma = majorityLemma(acc.lemma)
      rows.push({
        lang,
        kind: 'form',
        term,
        upos: majorityUpos(acc.proseUpos.size > 0 ? acc.proseUpos : acc.upos),
        lemma: lemma !== null && !tooLong(lemma) ? lemma : null,
        nTokens: acc.nTokens,
        nEntries: acc.entities.size,
        verbSeen: acc.verbSeen,
        lowerSeen: acc.lowerSeen,
        participle: acc.participles * 2 > acc.nTokens,
      })
    }
    for (const term of [...lemmas[lang].keys()].sort()) {
      const acc = lemmas[lang].get(term)
      if (!acc) continue
      rows.push({
        lang, kind: 'lemma', term, upos: null, lemma: null, nTokens: acc.nTokens, nEntries: acc.entities.size,
        verbSeen: false, lowerSeen: false, participle: false,
      })
    }
  }
  rows.sort((a, b) => (a.lang === b.lang ? (a.kind === b.kind ? cmp(a.term, b.term) : cmp(a.kind, b.kind)) : cmp(a.lang, b.lang)))
  rows.push({
    lang: '*', kind: 'meta', term: 'build', upos: null, lemma: null, nTokens: wordTokens, nEntries: entities.size,
    verbSeen: false, lowerSeen: false, participle: false,
  })
  return { rows, skippedTerms: skipped.size, excludedStale }
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}
