// Pretokenisation shared by the tagger run and the renderer (plan §2.4). Pure and deterministic: stored tag
// index i is word token i of tokenizeField(text) of the same TOKENIZER_VERSION. Changing anything here
// requires bumping TOKENIZER_VERSION (config.ts).
import { APOSTROPHES, countScripts, foldHomoglyphs, hybridBase, unifyApostrophes } from './normalize'
import type { FieldLang, TagLang } from './types'

export { TOKENIZER_VERSION } from './config'

/**
 * Word pattern of TOKENIZER_VERSION 1: decimals stay one token; apostrophe variants and the hyphen are
 * word-internal; one space after U+2018 is allowed only before a capital (`Ипаг‘ Тангол`).
 */
export const WORD_PATTERN = new RegExp(
  `\\p{N}+(?:[.,]\\p{N}+)+|[\\p{L}\\p{M}\\p{N}]+(?:(?:‘ (?=\\p{Lu})|[-${APOSTROPHES}])[\\p{L}\\p{M}\\p{N}]+)*`, 'gu')

/** `[Addendum · unknown]` (older: `[Addendum · <file>]`) marker lines written by the import: no word tokens, rendered as plain text. */
export const ADDENDUM_LINE = /^\[Addendum · [^\]\n]*\]$/gmu

const SENTENCE_END = new Set(['.', '!', '?', '…'])
const CLOSING_QUOTES = new Set(['“', '”', '"', '»', '’', ')'])
/** A word after one of these (ignoring spaces) starts a sentence-like unit. */
const OPENERS = new Set(['„', '“', '"', '«', '(', '[', ':', '—', '–', '•', '*'])

export type TokenScript = 'cyr' | 'lat' | 'mixed' | 'none'

export interface WordToken {
  /** Index of this word token in the field (= stored tag index). */
  index: number
  /** UTF-16 offsets in the field text; text.slice(start, end) === surface. */
  start: number
  end: number
  surface: string
  /** Line index (paragraph = text between `\n`). */
  paragraph: number
  /** Sentence index in the field. */
  sentence: number
  /** First word of its sentence, or preceded (ignoring spaces) by „ “ " « ( [ : — – • * or a line-start `-`. */
  sentenceInitial: boolean
  /** Digit-led (`12`, `44.1`, `1-ва`, `3-те`). */
  isNumber: boolean
  /** Script of the letters of `taggerForm` (after homoglyph folding). */
  script: TokenScript
  /** Latin part + `-` + Cyrillic suffix (`warp-а`). */
  hybrid: boolean
  /** The Latin part of a hybrid, else null. */
  hybridBase: string | null
  /** Folded surface, every apostrophe variant → `'`, internal whitespace removed (`Ипаг'Тангол`). */
  taggerForm: string
  /** Language of the token's paragraph. */
  lang: TagLang
}

/** One sentence as sent to the tagger: word tokens' taggerForms plus one token per other non-space code point. */
export interface TaggerSentence {
  sentence: number
  paragraph: number
  lang: TagLang
  tokens: string[]
  /** Per tagger token: index of the word token, or -1 for punctuation/symbol tokens. */
  wordIndex: number[]
}

export interface TokenizedField {
  text: string
  words: WordToken[]
  /** Sentences that contain at least one tagger token, in text order. */
  sentences: TaggerSentence[]
  /** Per paragraph (line) language. */
  paragraphLangs: TagLang[]
  /** `bg` / `en` / `mixed` (paragraphs with word tokens in both) / `none` (no word tokens). */
  lang: FieldLang
  /** Masked Addendum marker ranges [start, end). */
  masked: Array<[number, number]>
}

function scriptOf(s: string): TokenScript {
  const { cyr, lat } = countScripts(s)
  if (cyr > 0 && lat > 0) return 'mixed'
  if (cyr > 0) return 'cyr'
  if (lat > 0) return 'lat'
  return 'none'
}

/** taggerForm of a surface (plan §2.4). */
export function taggerFormOf(surface: string): string {
  return unifyApostrophes(foldHomoglyphs(surface)).replace(/\s+/gu, '')
}

interface Piece { start: number; end: number; word: number }

export function tokenizeField(text: string): TokenizedField {
  // 1. Masked Addendum lines.
  const masked: Array<[number, number]> = []
  for (const m of text.matchAll(ADDENDUM_LINE)) masked.push([m.index, m.index + m[0].length])
  const maskedAt = new Uint8Array(text.length)
  for (const [s, e] of masked) maskedAt.fill(1, s, e)
  // Masked characters become spaces for matching, so positions stay identical.
  let visible = ''
  for (let i = 0; i < text.length; i += 1) visible += maskedAt[i] ? ' ' : text[i]

  // 2. Paragraphs (lines) and their language.
  const lineStarts = [0]
  for (let i = 0; i < text.length; i += 1) if (text[i] === '\n') lineStarts.push(i + 1)
  const paragraphOf = (pos: number): number => {
    let lo = 0
    let hi = lineStarts.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if ((lineStarts[mid] ?? 0) <= pos) lo = mid
      else hi = mid - 1
    }
    return lo
  }
  const paragraphLangs: TagLang[] = lineStarts.map((start, p) => {
    const end = p + 1 < lineStarts.length ? (lineStarts[p + 1] ?? text.length) - 1 : text.length
    const { cyr, lat } = countScripts(visible.slice(start, end))
    return cyr >= lat ? 'bg' : 'en'
  })

  // 3. Sentence boundaries: positions where a new sentence starts.
  const breaks = new Set<number>()
  for (let i = 0; i < visible.length; i += 1) {
    const ch = visible[i] ?? ''
    if (ch === '\n') {
      breaks.add(i + 1)
      continue
    }
    if (!SENTENCE_END.has(ch)) continue
    let j = i
    while (j < visible.length && SENTENCE_END.has(visible[j] ?? '')) j += 1
    const next = visible[j]
    if (next !== undefined && !/\s/u.test(next) && !CLOSING_QUOTES.has(next)) {
      i = j - 1
      continue
    }
    while (j < visible.length && CLOSING_QUOTES.has(visible[j] ?? '')) j += 1
    breaks.add(j)
    i = j - 1
  }
  const sortedBreaks = [...breaks].sort((a, b) => a - b)
  /** Number of sentence starts at or before pos (binary search). */
  const sentenceOf = (pos: number): number => {
    let lo = 0
    let hi = sortedBreaks.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if ((sortedBreaks[mid] ?? 0) <= pos) lo = mid + 1
      else hi = mid
    }
    return lo
  }

  // 4. Word tokens.
  const words: WordToken[] = []
  const covered = new Uint8Array(text.length)
  const pieces: Piece[] = []
  for (const m of visible.matchAll(WORD_PATTERN)) {
    const start = m.index
    const end = start + m[0].length
    const surface = text.slice(start, end)
    const taggerForm = taggerFormOf(surface)
    const base = hybridBase(surface)
    const paragraph = paragraphOf(start)
    covered.fill(1, start, end)
    pieces.push({ start, end, word: words.length })
    words.push({
      index: words.length,
      start,
      end,
      surface,
      paragraph,
      sentence: sentenceOf(start),
      sentenceInitial: false,
      isNumber: /^\p{N}/u.test(surface),
      script: scriptOf(taggerForm),
      hybrid: base !== null,
      hybridBase: base,
      taggerForm,
      lang: paragraphLangs[paragraph] ?? 'bg',
    })
  }

  // 5. sentenceInitial.
  for (let w = 0; w < words.length; w += 1) {
    const word = words[w]
    if (!word) continue
    const prevWord = words[w - 1]
    if (!prevWord || prevWord.sentence !== word.sentence) {
      word.sentenceInitial = true
      continue
    }
    let i = word.start - 1
    while (i >= 0 && /\s/u.test(visible[i] ?? '') && visible[i] !== '\n') i -= 1
    const prev = i >= 0 ? (visible[i] ?? '') : '\n'
    if (prev === '\n') {
      word.sentenceInitial = true
    } else if (OPENERS.has(prev)) {
      word.sentenceInitial = true
    } else if (prev === '-') {
      let k = i - 1
      while (k >= 0 && /\s/u.test(visible[k] ?? '') && visible[k] !== '\n') k -= 1
      word.sentenceInitial = k < 0 || visible[k] === '\n'
    }
  }

  // 6. Extra tagger tokens: every non-whitespace code point outside word tokens and masked lines.
  for (let i = 0; i < text.length;) {
    const cp = text.codePointAt(i) ?? 0
    const len = cp > 0xffff ? 2 : 1
    if (!covered[i] && !maskedAt[i] && !/\s/u.test(String.fromCodePoint(cp))) {
      pieces.push({ start: i, end: i + len, word: -1 })
    }
    i += len
  }
  pieces.sort((a, b) => a.start - b.start)

  // 7. Tagger sentences.
  const sentences: TaggerSentence[] = []
  const bySentence = new Map<number, TaggerSentence>()
  for (const piece of pieces) {
    const sentence = sentenceOf(piece.start)
    let entry = bySentence.get(sentence)
    if (!entry) {
      const paragraph = paragraphOf(piece.start)
      entry = { sentence, paragraph, lang: paragraphLangs[paragraph] ?? 'bg', tokens: [], wordIndex: [] }
      bySentence.set(sentence, entry)
      sentences.push(entry)
    }
    entry.tokens.push(piece.word >= 0 ? (words[piece.word]?.taggerForm ?? '') : text.slice(piece.start, piece.end))
    entry.wordIndex.push(piece.word)
  }

  const used = new Set(words.map((w) => w.lang))
  const lang: FieldLang = words.length === 0 ? 'none' : used.size > 1 ? 'mixed' : (used.values().next().value ?? 'bg')
  return { text, words, sentences, paragraphLangs, lang, masked }
}
