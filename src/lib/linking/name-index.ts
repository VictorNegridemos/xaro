// Name index (plan §3.3): every entity's name and aliases, tokenized and classified. Pure apart from hashing
// (stored name/alias tags are used only when their text hash still matches the live text).
import { sha256Hex } from '../data/text'
import { decodeTokens, tokensMatch, validateStoredTokens } from './codec'
import { MIN_NUMBER_ALIAS_DIGITS, ORDINARY_VOCAB_RANK, ORDINARY_WORD_METHOD } from './config'
import { countScripts, normalizeKey } from './normalize'
import { FUNCTION_WORDS, PRONOUNS, isNumericNameWord } from './rules'
import { stemKey } from './stem'
import { tokenizeField, type WordToken } from './tokenize'
import type {
  EntityTextTagRow, Lexicon, NameForm, NameFormClass, NameFormToken, NameIndex, NameIndexInput, TagLang, TokenTag,
} from './types'

export type { NameIndex, NameIndexInput } from './types'

/**
 * Ordinary-word test (plan §3.3). `rank`: ordinary ⇔ vocabulary rank in 1..limit. `membership` (the chosen
 * method): ordinary ⇔ rank > 0. The stored rank is the form's, else its lemma's (stream A), which covers inflected
 * ordinary words such as `Андроидът`; the plan's extra "lemma DF ≥ N + 1" branch is not used — with real tags it
 * turned invented names used in many entries (`Даморти`, `Дисеанците`, lemma DF 52 / 4) into ordinary words,
 * against decision 17②.
 */
export type OrdinaryMethod = 'rank' | 'membership'

export interface NameIndexOptions {
  method?: Readonly<Record<TagLang, OrdinaryMethod>>
  rankLimit?: Readonly<Record<TagLang, number>>
}

/** The rank method where a limit is given, else membership (used when only `rankLimit` is passed). */
export function defaultOrdinaryMethod(rankLimit = ORDINARY_VOCAB_RANK): Record<TagLang, OrdinaryMethod> {
  return { bg: rankLimit.bg > 0 ? 'rank' : 'membership', en: rankLimit.en > 0 ? 'rank' : 'membership' }
}

const alnumCount = (s: string) => (s.match(/[\p{L}\p{N}]/gu) ?? []).length
const digitCount = (s: string) => (s.match(/\p{N}/gu) ?? []).length
const firstLetter = (s: string) => /\p{L}/u.exec(s)?.[0] ?? ''
export const startsUpper = (s: string): boolean => /\p{Lu}/u.test(firstLetter(s))
const NON_CONTENT = new Set(['PRON', 'DET'])
const FUNCTION_UPOS = new Set(['ADP', 'CCONJ', 'SCONJ', 'DET', 'PART'])

/**
 * Language of a word token for lexicon/vocabulary lookups (same rule as lexicon.ts): Cyrillic → bg; Latin and
 * hybrids → en; a mixed token by its majority script; no letters → bg.
 */
export function tokenLang(word: Pick<WordToken, 'script' | 'hybrid' | 'taggerForm'>): TagLang {
  if (word.hybrid || word.script === 'lat') return 'en'
  if (word.script !== 'mixed') return 'bg'
  const { cyr, lat } = countScripts(word.taggerForm)
  return cyr >= lat ? 'bg' : 'en'
}

/** Stems of a token: stem(key) ∪ stem(lemma) ∪ stem(hybrid base) (plan §3.2). */
export function tokenStems(word: Pick<WordToken, 'surface' | 'hybridBase'>, lemma: string | null): string[] {
  const out = new Set<string>()
  const add = (s: string | null) => { if (s) out.add(s) }
  add(stemKey(normalizeKey(word.surface)))
  if (lemma) add(stemKey(lemma))
  if (word.hybridBase) add(stemKey(normalizeKey(word.hybridBase)))
  return [...out]
}

export interface ClassifyContext {
  lexicon: Lexicon
  method: Readonly<Record<TagLang, OrdinaryMethod>>
  rankLimit: Readonly<Record<TagLang, number>>
}

/** null = untagged (no fresh stored tag for this form). */
function isOrdinary(word: WordToken, tag: TokenTag | null, ctx: ClassifyContext): boolean | null {
  if (!tag) return null
  const lang = tokenLang(word)
  const rank = tag.rank ?? 0
  if (ctx.method[lang] === 'rank') return rank > 0 && rank <= ctx.rankLimit[lang]
  return rank > 0
}

/** Class of one name/alias form, first class that applies (plan §3.3, order 1–9). */
export function classifyForm(text: string, words: readonly WordToken[], tags: readonly TokenTag[] | null, ctx: ClassifyContext): NameFormClass {
  if (words.length === 0 || text.includes(',')) return 'dropped'
  const single = words.length === 1
  const first = words[0] as WordToken
  const tag0 = tags?.[0] ?? null
  const key0 = normalizeKey(first.surface)
  const alnum = alnumCount(text.replace(/\s+/gu, ''))
  const upper = startsUpper(text)
  const hasLetter = /\p{L}/u.test(text)
  // 1. dropped (a capitalised two-letter name is never dropped for its UPOS: `Ог` alone is tagged PRON)
  if (single && PRONOUNS.has(key0)) return 'dropped'
  if (single && tag0 !== null && NON_CONTENT.has(tag0.upos) && !(upper && alnum === 2)) return 'dropped'
  if (hasLetter && !upper && alnum <= 3) return 'dropped'
  if (single && alnum <= 1) return 'dropped'
  // 2. number (≥ 3 digits, else never matched)
  if (words.every((w) => w.isNumber)) return digitCount(text) >= MIN_NUMBER_ALIAS_DIGITS ? 'number' : 'dropped'
  if (single) {
    // 3. two-letter (castes Ал Ка Та Ву, Ог)
    if (upper && alnum === 2) return 'two-letter'
    const ordinary = isOrdinary(first, tag0, ctx)
    if (!upper) {
      // 4. ordinary-lower; an untagged lower-case word is treated as ordinary until tagged
      return ordinary === false ? 'distinctive' : 'ordinary-lower'
    }
    if (ordinary === true) return 'ordinary' // 5
    return alnum === 3 ? 'short' : 'distinctive' // 6, 7
  }
  return upper ? 'phrase' : 'lower-phrase' // 8, 9
}

function articleKind(tag: TokenTag | null): NameFormToken['articleKind'] {
  if (!tag) return 'any'
  if (tag.upos === 'ADJ' || tag.participle) return 'adj'
  return tag.upos === 'NOUN' || tag.upos === 'PROPN' ? 'noun' : 'any'
}

function freshTags(row: EntityTextTagRow | undefined, text: string, words: readonly WordToken[]): TokenTag[] | null {
  if (!row || row.textHash !== sha256Hex(text)) return null
  const stored = validateStoredTokens(row.tokens)
  if (!tokensMatch(stored, words.length)) return null
  return decodeTokens(stored, words.map((w) => w.surface))
}

export function buildNameIndex(input: NameIndexInput, options: NameIndexOptions = {}): NameIndex {
  const rankLimit = options.rankLimit ?? ORDINARY_VOCAB_RANK
  const method = options.method ?? (options.rankLimit ? defaultOrdinaryMethod(options.rankLimit) : ORDINARY_WORD_METHOD)
  const ctx: ClassifyContext = { lexicon: input.lexicon, rankLimit, method }
  const rows = new Map<string, EntityTextTagRow>()
  for (const row of input.tags) rows.set(`${row.entityId}|${row.field}`, row)

  const forms: NameForm[] = []
  const byFirst = new Map<string, NameForm[]>()
  const byEntity = new Map<number, NameForm[]>()
  const push = <K>(map: Map<K, NameForm[]>, key: K, form: NameForm) => {
    const list = map.get(key)
    if (list) { if (!list.includes(form)) list.push(form) } else map.set(key, [form])
  }

  for (const entity of input.entities) {
    const sources: Array<{ field: string; text: string; isName: boolean }> = [
      { field: 'name', text: entity.name, isName: true },
      ...entity.aliases.map((text, i) => ({ field: `alias:${i}`, text, isName: false })),
    ]
    for (const source of sources) {
      if (typeof source.text !== 'string') continue
      const words = tokenizeField(source.text).words
      const tags = freshTags(rows.get(`${entity.id}|${source.field}`), source.text, words)
      const cls = classifyForm(source.text, words, tags, ctx)
      if (cls === 'dropped') continue
      const multi = words.length > 1
      const tokens: NameFormToken[] = words.map((w, i) => {
        const key = normalizeKey(w.surface)
        const tag = tags?.[i] ?? null
        return {
          surface: w.surface,
          key,
          stems: w.isNumber ? [] : tokenStems(w, tag ? tag.lemma : null),
          functionWord: multi && (FUNCTION_WORDS.has(key) || (tag !== null && FUNCTION_UPOS.has(tag.upos))),
          lemma: tag ? tag.lemma : null,
          sep: i === 0 ? '' : source.text.slice((words[i - 1] as WordToken).end, w.start),
          ordinary: tag ? isOrdinary(w, tag, ctx) : null,
          articleKind: articleKind(tag),
        }
      })
      const content = tokens.filter((t, i) => !t.functionWord && !(words[i] as WordToken).isNumber)
      const ordinaryPhrase = multi && content.length > 0 && content.every((t) => t.ordinary === true)
      const numericPhrase = multi && tokens.some((t) => !t.functionWord) && tokens.every((t, i) => t.functionWord || isNumericNameWord(t.key, t.lemma) || (tags?.[i]?.upos === 'NUM'))
      const form: NameForm = {
        entityId: entity.id, slug: entity.slug, isName: source.isName, text: source.text, cls, tokens, ordinaryPhrase,
        ...(numericPhrase ? { numericPhrase } : {}),
      }
      forms.push(form)
      const head = tokens[0] as NameFormToken
      push(byFirst, head.key, form)
      for (const stem of head.stems) push(byFirst, stem, form)
      push(byEntity, entity.id, form)
    }
  }
  return { forms, byFirst, byEntity }
}
