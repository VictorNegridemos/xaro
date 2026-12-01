// The pure linker (plan §3.4): stored tags (or the lexicon fallback) + the name index → text segments.
// Invariant: segments.map((s) => s.t).join('') === text.
import { entryHref, searchHref } from '../search/href'
import { decodeTokens, tokensMatch } from './codec'
import { N_BG, N_EN } from './config'
import { startsUpper, tokenLang, tokenStems } from './name-index'
import { normalizeKey, unifyApostrophes, foldHomoglyphs } from './normalize'
import {
  BG_COLOUR_WORDS, COMPOUND_FUNCTION_PHRASES, EN_ATTRIBUTIVE_WORDS, EN_DAMAGE_TYPES, EN_MODIFIER_NOUNS, EN_INFORMAL_WORDS, GENERIC_NOUNS, PRONOUNS, STATUS_WORDS, isUnitOrNumberWord,
  nameAdjectiveBase, nameAdjectiveStems, nearlyEqual, sameUpToBgArticle,
} from './rules'
import { stemKey } from './stem'
import { tokenizeField, type WordToken } from './tokenize'
import type {
  Lexicon, LexiconForm, NameForm, NameFormToken, NameIndex, Segment, StoredTokensV1, TagLang, TokenTag, Upos,
} from './types'

export type { Segment } from './types'

export interface LinkInput {
  text: string
  /** null = stale or missing → fallback. */
  tags: StoredTokensV1 | null
  index: NameIndex
  /** Form + lemma maps, possibly empty. */
  lexicon: Lexicon
  selfId: number
  /**
   * The text is an attribute value (decisions 34, 39): a value that is exactly a name/alias links to that entry (its
   * start is not a sentence start), and words tagged as nouns without sentence context are decided by their usual
   * class in the entries' prose.
   */
  attribute?: boolean
}

export interface LinkResult {
  segments: Segment[]
  /** True when the text has word tokens but no usable stored tags (fallback rules were used). */
  usedFallback: boolean
}

/** Rendered links of one entry (`getEntryLinks`, plan §3.8). */
export interface EntryLinks {
  summary: Segment[]
  body: Segment[]
  attributes: Record<string, Segment[]>
  usedFallback: boolean
}

export type Decision = 'plain' | 'search' | 'entry'

/** Why a word got its decision (for `linking:eval` and the `--sample` report). */
export type DecisionRule =
  | 'self' | 'entity' | 'shared-name' | 'number' | 'single-letter' | 'pronoun' | 'unit-or-number-word' | 'participle'
  | 'status-word' | 'generic-noun' | 'informal-word' | 'compound-function-word' | 'adj-attributive' | 'damage-type' | 'noun-modifier' | 'propn' | 'noun-df' | 'noun-low-df' | 'noun-oov' | 'noun-verb-lookalike' | 'adj-name-derived' | 'adj'
  | 'other-pos'
  | 'unknown-capitalised' | 'unknown-hybrid' | 'unknown-name-derived' | 'unknown'

export interface WordDecision {
  index: number
  surface: string
  start: number
  end: number
  upos: Upos | null
  lemma: string | null
  decision: Decision
  rule: DecisionRule
  /** Entity of an `entry` decision; first and last word index of the matched span. */
  entityId?: number
  slug?: string
  span?: { first: number; last: number; text: string }
  href?: string
}

export interface ExplainResult {
  words: WordDecision[]
  usedFallback: boolean
}

const GATED_UPOS: ReadonlySet<Upos> = new Set(['VERB', 'AUX', 'PRON', 'DET', 'ADP', 'CCONJ', 'SCONJ', 'PART', 'INTJ', 'ADV'])

interface Info {
  word: WordToken
  key: string
  stems: ReadonlySet<string>
  lang: TagLang
  /** Lexicon form row (lang by script, normalised surface). */
  form: LexiconForm | undefined
  upos: Upos | null
  lemma: string | null
  participle: boolean
  tagged: boolean
  /** Vocabulary rank from the stored tags (0 = not in the tagger's vocabulary); undefined when not stored. */
  rank: number | undefined
}

const caseExact = (s: string) => unifyApostrophes(foldHomoglyphs(s).normalize('NFC')).replace(/' +/gu, "'")
const SPACES_ONLY = /^[^\S\n\r]+$/u
/** Whitespace (no line break) and punctuation/quotes only: what may separate the words of an own name (decision 24). */
const SPACES_AND_PUNCT = /^[^\S\n\r]*(?:[\p{P}\p{S}][^\S\n\r]*)+$/u
const squashSep = (s: string) => unifyApostrophes(s.normalize('NFC')).replace(/\s+/gu, '').replace(/[„“”«»"]/gu, '"')

/**
 * May two consecutive name tokens be separated by `gap` in the text? Spaces/tabs always; the same separator the
 * name itself has between these words (quotes and spaces folded: „LAS-32 ‘croc’“, decision 24); on the entry's own
 * page any run of spaces and punctuation without a line break (own names render plain, so this cannot over-link).
 */
function joinAllowed(gap: string, ft: NameFormToken, isSelf: boolean): boolean {
  if (SPACES_ONLY.test(gap)) return true
  if (/[\n\r]/u.test(gap)) return false
  const squashed = squashSep(gap)
  if (squashed !== '' && squashed === squashSep(ft.sep)) return true
  return isSelf && SPACES_AND_PUNCT.test(gap)
}

/** Lexicon `form` term: the normalised surface (as lexicon.ts builds it). */
function lexiconTerm(word: WordToken): string {
  return normalizeKey(word.surface)
}

function buildInfos(words: readonly WordToken[], tags: TokenTag[] | null, lexicon: Lexicon): Info[] {
  return words.map((word, i) => {
    const lang = tokenLang(word)
    const form = lexicon.forms[lang].get(lexiconTerm(word))
    const tag = tags?.[i] ?? null
    const upos = tag ? tag.upos : (form?.upos ?? null)
    const lemma = tag ? tag.lemma : (form?.lemma ?? null)
    return {
      word,
      key: normalizeKey(word.surface),
      stems: new Set(tag ? tokenStems(word, tag.lemma) : tokenStems(word, null)),
      lang,
      form,
      upos,
      lemma,
      participle: tag ? tag.participle : (form?.participle ?? false),
      tagged: tag !== null,
      rank: tag?.rank,
    }
  })
}

/**
 * How a text token matched a name token, strongest first: the same normalised surface; the same tagged dictionary
 * form (lemma) — `даморт` and `Даморти` are both lemma *даморт*; only a shared light stem — `даморт` and
 * `Дамортия` (decision 23).
 */
type Accept = 'exact' | 'lemma' | 'key' | null
const ACCEPT_RANK = { exact: 2, lemma: 1, key: 0 } as const

function keyMatch(info: Info, ft: NameFormToken): 'lemma' | 'key' | null {
  if (info.word.isNumber) return null
  if (info.lemma && ft.lemma && info.lemma === ft.lemma) return 'lemma'
  for (const s of ft.stems) if (info.stems.has(s)) return 'key'
  return null
}

/**
 * Decision 28: a capitalised name that is also a real word (`Мал`, `Моро`, `Року`) links at a sentence start too
 * when the entries use that word only as a name: its corpus form is a noun or proper noun and never written in lower
 * case (lower-case uses inside the entity's own multi-word name or on its own page do not count: decisions 33, 43 —
 * `Беднякът`, which the tagger calls a noun). `Бездната`, `Гласът`, `Планетата` (common nouns in lower case
 * elsewhere) stay ordinary nouns there (decision 13).
 */
const nameOnlyWord = (form: LexiconForm | undefined): boolean =>
  form !== undefined && (form.upos === 'PROPN' || form.upos === 'NOUN') && !form.lowerSeen

/** Inflected (key-only) acceptance is refused for verbs and function words (plan §3.4 step 2). */
const posAllowsKey = (info: Info) => info.upos === null || !GATED_UPOS.has(info.upos)

/**
 * Decision 31: a Cyrillic word that differs from the name word only by the Bulgarian definite article. The word class
 * comes from the name's tag (an adjective `ледена` is not `леден` + short article), else from the text word's tag.
 */
function articleMatch(info: Info, ft: NameFormToken): boolean {
  if (info.word.script !== 'cyr' || info.word.hybrid || info.word.isNumber || !posAllowsKey(info)) return false
  let kind = ft.articleKind
  if (kind === 'any' && ft.ordinary === null) {
    if (info.upos === 'ADJ' || info.participle) kind = 'adj'
    else if (info.upos === 'NOUN' || info.upos === 'PROPN') kind = 'noun'
  }
  return sameUpToBgArticle(info.key, ft.key, kind)
}

function acceptToken(form: NameForm, ft: NameFormToken, info: Info, isSelf: boolean, position: number): Accept {
  const exact = info.key === ft.key
  let result: Accept = null
  if (form.numericPhrase && !isSelf) {
    // Decision 32: a number/unit name („Три пъти“) matches another entry only exactly and capitalised mid-sentence,
    // like an ordinary-word name; the lowercase phrase („три пъти по-дълги“) is plain.
    const head = position > 0 || (startsUpper(info.word.surface) && !info.word.sentenceInitial)
    return exact && head ? 'exact' : null
  }
  switch (form.cls) {
    case 'number':
    case 'lower-phrase':
      result = exact ? 'exact' : null
      break
    case 'two-letter':
    case 'short':
      result = caseExact(info.word.surface) === caseExact(ft.surface) ? 'exact' : null
      break
    case 'ordinary':
      result = exact && startsUpper(info.word.surface) && (!info.word.sentenceInitial || nameOnlyWord(info.form)) ? 'exact' : null
      break
    case 'ordinary-lower':
      result = null
      break
    case 'distinctive':
      result = exact ? 'exact' : posAllowsKey(info) ? keyMatch(info, ft) : null
      break
    case 'phrase':
      // Function words match exactly. Every word of another entry's phrase made only of ordinary words matches
      // exactly or differs only by the Bulgarian definite article (decisions 26, 31: `търговския съюз` → Търговският
      // съюз, never `три пътя` → Три пъти); own names keep inflected matching (they render plain, decision 17⑦).
      if (ft.functionWord) result = exact ? 'exact' : null
      else if (form.ordinaryPhrase && !isSelf) result = exact ? 'exact' : articleMatch(info, ft) ? 'lemma' : null
      else result = exact ? 'exact' : posAllowsKey(info) ? keyMatch(info, ft) : null
      break
  }
  // Step 2a: the entry's own names also match exactly in any case and position.
  if (result === null && isSelf && exact) result = 'exact'
  return result
}

/** `level`: the weakest token acceptance of the match (ACCEPT_RANK). */
interface Match { form: NameForm; length: number; level: number }

function candidatesAt(index: NameIndex, info: Info): NameForm[] {
  const seen = new Set<NameForm>()
  for (const key of [info.key, ...info.stems]) for (const form of index.byFirst.get(key) ?? []) seen.add(form)
  return [...seen]
}

function matchAt(i: number, infos: readonly Info[], text: string, index: NameIndex, selfId: number): Match[] {
  const matches: Match[] = []
  const head = infos[i] as Info
  for (const form of candidatesAt(index, head)) {
    const n = form.tokens.length
    if (i + n > infos.length) continue
    const isSelf = form.entityId === selfId
    let level: number = ACCEPT_RANK.exact
    let ok = true
    for (let j = 0; j < n && ok; j += 1) {
      const info = infos[i + j] as Info
      const ft = form.tokens[j] as NameFormToken
      if (j > 0) {
        const prev = infos[i + j - 1] as Info
        if (!joinAllowed(text.slice(prev.word.end, info.word.start), ft, isSelf)) { ok = false; break }
      }
      const a = acceptToken(form, ft, info, isSelf, j)
      if (a === null) ok = false
      else level = Math.min(level, ACCEPT_RANK[a])
    }
    if (ok) matches.push({ form, length: n, level })
  }
  if (matches.length === 0) return []
  // Longest wins; then the strongest acceptance: all-exact beats same-lemma beats stem-only matches (decision 23:
  // `даморт` → Даморти alone, not Даморти + Дамортия → search). Every entity left at the best level is a candidate
  // (names do not beat aliases across entities: shared names go to search, decision 4).
  const bestLen = Math.max(...matches.map((m) => m.length))
  const longest = matches.filter((m) => m.length === bestLen)
  const bestLevel = Math.max(...longest.map((m) => m.level))
  return longest.filter((m) => m.level === bestLevel)
}

const stemCache = new WeakMap<NameIndex, ReadonlySet<string>>()

/**
 * Adjective stems of the distinctive single-word names (plan §3.4 step 4, refined after verification round 1 F2):
 * invented names only, never the first word of a multi-word name (`Търговският съюз` would make every `търговски`
 * a link).
 */
function nameStems(index: NameIndex): ReadonlySet<string> {
  let stems = stemCache.get(index)
  if (!stems) {
    const out = new Set<string>()
    for (const form of index.forms) {
      const t = form.tokens[0]
      if (form.cls !== 'distinctive' || form.tokens.length !== 1 || !t) continue
      for (const s of nameAdjectiveStems(t.key, t.lemma)) out.add(s)
    }
    stems = out
    stemCache.set(index, stems)
  }
  return stems
}

/**
 * Cyrillic adjective derived from a distinctive name (`дамортски`, `суребска`, `ласутски`, `аматска`): its base
 * (the adjective minus `-ски`/`-ска`/…) is a name stem, give or take one letter. A real derivation, not a shared
 * prefix: `аматьорска`, `изследователска`, `кралското` stay ordinary adjectives.
 */
export function isNameDerivedAdjective(key: string, index: NameIndex): boolean {
  const base = nameAdjectiveBase(key)
  if (base === null || base.length < 4) return false
  const stems = nameStems(index)
  if (stems.has(base)) return true
  for (const s of stems) if (nearlyEqual(s, base)) return true
  return false
}

function afterNumber(i: number, infos: readonly Info[], text: string): boolean {
  const prev = infos[i - 1]
  const cur = infos[i] as Info
  return !!prev && prev.word.isNumber && SPACES_ONLY.test(text.slice(prev.word.end, cur.word.start))
}

/** A letter word follows on the same line, separated by spaces only. */
function beforeWord(i: number, infos: readonly Info[], text: string): boolean {
  const cur = infos[i] as Info
  const next = infos[i + 1]
  return !!next && !next.word.isNumber && /\p{L}/u.test(next.word.surface) && SPACES_ONLY.test(text.slice(cur.word.end, next.word.start))
}

/**
 * Decisions 44, 46: the next word, on the same line and separated by spaces only, is a common noun inside the same
 * sentence (`net worth`, `emergency power`, `habitable зоната`, `Лор бележки`): word i stands in front of it as a
 * modifier. `lowerCyr`: the noun must be a lower-case Cyrillic word.
 */
function beforeNoun(i: number, infos: readonly Info[], text: string, lowerCyr = false): boolean {
  if (!beforeWord(i, infos, text)) return false
  const next = infos[i + 1] as Info
  if (next.upos !== 'NOUN' || next.word.sentenceInitial) return false
  return !lowerCyr || (next.word.script === 'cyr' && /^\p{Ll}/u.test(next.word.surface))
}

/**
 * Decision 45: a colour word coordinated with another colour word („син (научен), лилав“, „син (научен) и лилав“):
 * after an optional parenthesis, a comma or `и`/`или`, then a colour word.
 */
const COORDINATED_WORD = /^[^\S\n\r]*(?:\([^)\n\r]*\)[^\S\n\r]*)?(?:,[^\S\n\r]*|(?:и|или)[^\S\n\r]+)([\p{L}]+)/u

function colourAdjective(i: number, infos: readonly Info[], text: string, attribute: boolean): boolean {
  const info = infos[i] as Info
  if (info.word.script !== 'cyr' || !BG_COLOUR_WORDS.has(info.key)) return false
  if (attribute && infos[i + 1]?.key !== 'на') return true
  const m = COORDINATED_WORD.exec(text.slice(info.word.end))
  return !!m && BG_COLOUR_WORDS.has(normalizeKey(m[1] as string))
}

/** Decision 35: length of a compound preposition/conjunction starting at word i (0 = none). */
function compoundAt(i: number, infos: readonly Info[], text: string): number {
  for (const phrase of COMPOUND_FUNCTION_PHRASES) {
    if (i + phrase.length > infos.length) continue
    let ok = true
    for (let j = 0; j < phrase.length && ok; j += 1) {
      const info = infos[i + j] as Info
      if (info.key !== phrase[j]) ok = false
      else if (j > 0 && !SPACES_ONLY.test(text.slice((infos[i + j - 1] as Info).word.end, info.word.start))) ok = false
    }
    if (ok) return phrase.length
  }
  return 0
}

/** Rule 3 for a word outside any entity match. */
function decideWord(
  i: number, infos: readonly Info[], text: string, lexicon: Lexicon, index: NameIndex, attribute: boolean,
): { decision: Decision; rule: DecisionRule } {
  const info = infos[i] as Info
  const { word, key } = info
  if (word.isNumber) return { decision: 'plain', rule: 'number' }
  if ((word.surface.match(/[\p{L}\p{N}]/gu) ?? []).length <= 1) return { decision: 'plain', rule: 'single-letter' }
  if (PRONOUNS.has(key)) return { decision: 'plain', rule: 'pronoun' }
  if (isUnitOrNumberWord(key, info.lemma, afterNumber(i, infos, text))) return { decision: 'plain', rule: 'unit-or-number-word' }
  if (word.script === 'lat' && !word.hybrid) {
    const s = stemKey(key)
    if (s !== null && s !== key && isUnitOrNumberWord(s, null, false)) return { decision: 'plain', rule: 'unit-or-number-word' }
  }
  if (STATUS_WORDS.has(key)) return { decision: 'plain', rule: 'status-word' }
  if (word.script === 'lat' && EN_DAMAGE_TYPES.has(key)) return { decision: 'plain', rule: 'damage-type' }
  if (colourAdjective(i, infos, text, attribute)) return { decision: 'plain', rule: 'adj' }
  if (tokenLang(word) === 'en' && (GENERIC_NOUNS.has(key) || (info.lemma !== null && GENERIC_NOUNS.has(info.lemma)))) {
    return { decision: 'plain', rule: 'generic-noun' }
  }
  if (word.script === 'lat' && EN_INFORMAL_WORDS.has(key)) return { decision: 'plain', rule: 'informal-word' }
  if (info.upos === null) {
    // Rule 7: unknown form (fallback, not in the lexicon).
    if (startsUpper(word.surface) && !word.sentenceInitial) return { decision: 'search', rule: 'unknown-capitalised' }
    if (word.hybrid) return { decision: 'search', rule: 'unknown-hybrid' }
    if (word.script === 'cyr' && isNameDerivedAdjective(key, index)) return { decision: 'search', rule: 'unknown-name-derived' }
    return { decision: 'plain', rule: 'unknown' }
  }
  if (info.participle) return { decision: 'plain', rule: 'participle' }
  const latinish = word.script === 'lat' || word.hybrid
  let upos: Upos = info.upos
  let tagLemma = info.lemma
  const usual = info.form?.upos ?? null
  if (upos === 'PROPN' && !startsUpper(word.surface)) {
    // A lower-case PROPN is not a name (verification round 1 F1: `има`, `както`, `модифициран`): decide it by the
    // word's usual class in the entries (its lexicon form), else as a common noun under the DF rule.
    if (usual && usual !== 'PROPN' && usual !== 'X') {
      if (info.form?.participle) return { decision: 'plain', rule: 'participle' }
      upos = usual
      tagLemma = info.form?.lemma ?? tagLemma
    } else upos = 'NOUN'
  } else if (upos === 'PROPN' && word.sentenceInitial && info.form?.lowerSeen && usual && usual !== 'PROPN' && usual !== 'X') {
    // Decision 40: at a sentence start the tagger calls verbs, adjectives and nouns proper nouns („Бил е…“,
    // „Тернарна“, „Докинг“, „Бос“). A word the entries also write in lower case with another usual class is decided
    // by that class (known names were matched before this point).
    if (info.form?.participle) return { decision: 'plain', rule: 'participle' }
    upos = usual
    tagLemma = info.form?.lemma ?? tagLemma
  } else if (upos === 'PROPN' && word.sentenceInitial && word.script === 'cyr' && beforeNoun(i, infos, text, true)) {
    // Decision 46: a capitalised sentence-start word directly in front of a lower-case common noun („Лор бележки“ =
    // "lore notes") is a noun used as a modifier, not a name (unknown names were not matched): the noun rule decides.
    upos = 'NOUN'
  } else if (attribute && (upos === 'NOUN' || upos === 'PROPN') && (usual === 'ADJ' || info.form?.participle)) {
    // Decision 39: an attribute value has no sentence around it, so the tagger calls adjectives nouns (Status
    // „мъртъв“, Skin „синя“). Decide it by its usual class in the entries' prose (lexicon form).
    if (info.form?.participle) return { decision: 'plain', rule: 'participle' }
    upos = 'ADJ'
  }
  switch (upos) {
    case 'PROPN':
      return { decision: 'search', rule: 'propn' }
    case 'ADJ':
      return word.script === 'cyr' && isNameDerivedAdjective(key, index)
        ? { decision: 'search', rule: 'adj-name-derived' }
        : { decision: 'plain', rule: 'adj' }
    case 'NOUN':
    case 'X':
    case 'SYM': {
      if (upos !== 'NOUN' && !latinish) return { decision: 'plain', rule: 'other-pos' }
      // Verb look-alike rule: Bulgarian only (decision 11, 17⑤).
      if (info.lang === 'bg' && info.form?.verbSeen) return { decision: 'plain', rule: 'noun-verb-lookalike' }
      // NOUN: the tagged lemma; Latin X/SYM: the normalised surface (hybrids: Latin base), as lexicon.ts counts it.
      const lemma = upos === 'NOUN' ? (tagLemma ?? lexiconTerm(word)) : normalizeKey(word.hybridBase ?? word.surface)
      const df = lexicon.lemmas[info.lang].get(lemma)?.nEntries ?? 0
      // Decision 37: a material/colour/quality word in front of another word is an adjective („custom софтуер“,
      // „bronze dragon“), whatever the isolated-word tag says.
      if (word.script === 'lat' && EN_ATTRIBUTIVE_WORDS.has(key) && beforeWord(i, infos, text)) return { decision: 'plain', rule: 'adj-attributive' }
      // Decisions 44/44a: the owner's English modifier nouns (EN_MODIFIER_NOUNS: „net worth“, „emergency power“,
      // „military grade encryption“, „habitable зоната“) are plain in front of another noun. Other noun + noun pairs
      // („life support“, „warp drive“) keep the noun rules.
      if (word.script === 'lat' && EN_MODIFIER_NOUNS.has(key) && beforeNoun(i, infos, text)) return { decision: 'plain', rule: 'noun-modifier' }
      if (df >= (info.lang === 'bg' ? N_BG : N_EN)) return { decision: 'search', rule: 'noun-df' }
      // Decision 29: a rare English noun the English model does not know (an invented people, `annunaki`) is a
      // name-like word: search link even below N.
      if (upos === 'NOUN' && word.script === 'lat' && !word.hybrid && info.rank === 0 && /^\p{L}{3,}$/u.test(key)) {
        return { decision: 'search', rule: 'noun-oov' }
      }
      return { decision: 'plain', rule: 'noun-low-df' }
    }
    default:
      return { decision: 'plain', rule: 'other-pos' }
  }
}

/** Per-word decisions with the rule that decided each (the linker's core; linkText renders it). */
export function explainText(input: LinkInput): ExplainResult {
  const { text, index, lexicon, selfId } = input
  const field = tokenizeField(text)
  const words = field.words
  const stored = tokensMatch(input.tags, words.length) ? input.tags : null
  const tags = stored ? decodeTokens(stored, words.map((w) => w.surface)) : null
  let infos = buildInfos(words, tags, lexicon)
  const attribute = input.attribute === true
  if (attribute && infos.length > 0) {
    // Decision 34: an attribute value that is exactly a name/alias (Owner „Конникът“): its start is not a sentence start.
    const head = infos[0] as Info
    const trial = [{ ...head, word: { ...head.word, sentenceInitial: false } }, ...infos.slice(1)]
    if (matchAt(0, trial, text, index, selfId).some((m) => m.length === infos.length)) infos = trial
  }
  const out: WordDecision[] = []
  for (let i = 0; i < infos.length;) {
    const info = infos[i] as Info
    const base = { surface: info.word.surface, start: info.word.start, end: info.word.end, upos: info.upos, lemma: info.lemma }
    const matches = matchAt(i, infos, text, index, selfId)
    if (matches.length > 0) {
      const length = matches[0]?.length ?? 1
      const last = infos[i + length - 1] as Info
      const spanText = text.slice(info.word.start, last.word.end)
      const entities = new Map<number, string>()
      for (const m of matches) entities.set(m.form.entityId, m.form.slug)
      let decision: Decision
      let rule: DecisionRule
      let extra: Partial<WordDecision> = {}
      if (entities.has(selfId)) {
        decision = 'plain'; rule = 'self'
      } else if (entities.size === 1) {
        const [[entityId, slug]] = [...entities] as [[number, string]]
        decision = 'entry'; rule = 'entity'
        extra = { entityId, slug, href: entryHref(slug) }
      } else {
        decision = 'search'; rule = 'shared-name'
        extra = { href: searchHref({ q: spanText }) }
      }
      for (let j = 0; j < length; j += 1) {
        const w = infos[i + j] as Info
        out.push({
          index: i + j, surface: w.word.surface, start: w.word.start, end: w.word.end, upos: w.upos, lemma: w.lemma,
          decision, rule, ...extra, span: { first: i, last: i + length - 1, text: spanText },
        })
      }
      i += length
      continue
    }
    const compound = compoundAt(i, infos, text)
    if (compound > 0) {
      for (let j = 0; j < compound; j += 1) {
        const w = infos[i + j] as Info
        out.push({
          index: i + j, surface: w.word.surface, start: w.word.start, end: w.word.end, upos: w.upos, lemma: w.lemma,
          decision: 'plain', rule: 'compound-function-word',
        })
      }
      i += compound
      continue
    }
    const { decision, rule } = decideWord(i, infos, text, lexicon, index, attribute)
    out.push({ index: i, ...base, decision, rule, ...(decision === 'search' ? { href: searchHref({ q: info.word.surface }) } : {}) })
    i += 1
  }
  return { words: out, usedFallback: stored === null && words.length > 0 }
}

/** Invariant: `segments.map((s) => s.t).join('') === text`. Adjacent plain runs are merged. */
export function linkText(input: LinkInput): LinkResult {
  const { text } = input
  const { words, usedFallback } = explainText(input)
  const segments: Segment[] = []
  const pushPlain = (t: string) => {
    if (t === '') return
    const last = segments[segments.length - 1]
    if (last && last.kind === 'plain') last.t += t
    else segments.push({ t, kind: 'plain' })
  }
  let cursor = 0
  for (let k = 0; k < words.length;) {
    const w = words[k] as WordDecision
    if (w.decision === 'plain') { k += 1; continue }
    // words[i].index === i: every word token appears once, in order.
    const first = w.span ? (words[w.span.first] ?? w) : w
    const lastIndex = w.span ? w.span.last : w.index
    const lastWord = words[lastIndex] ?? w
    pushPlain(text.slice(cursor, first.start))
    const t = text.slice(first.start, lastWord.end)
    if (w.decision === 'entry' && w.entityId !== undefined && w.href) segments.push({ t, kind: 'entry', href: w.href, entityId: w.entityId })
    else segments.push({ t, kind: 'search', href: w.href ?? searchHref({ q: t }) })
    cursor = lastWord.end
    k += lastIndex - w.index + 1
  }
  pushPlain(text.slice(cursor))
  return { segments, usedFallback }
}

/** All-plain links (linking failed or disabled). */
export function plainSegments(text: string): Segment[] {
  return text === '' ? [] : [{ t: text, kind: 'plain' }]
}
