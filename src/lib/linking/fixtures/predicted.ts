// Hand-written PREDICTED tag data for tests and `npm run linking:eval -- --mode predicted`, until real tagger
// output exists (word-linking Step 2, stream B). Not measured: DF values are the measured ones of
// 02-diagnosis.md §2.1; name ranks follow the sanity lists of plan §3.3 (1 = in the vocabulary, 0 = absent).
import { sha256Hex } from '../../data/text'
import { encodeTokens } from '../codec'
import { normalizeKey } from '../normalize'
import { tokenizeField } from '../tokenize'
import type { EntityTextTagRow, LexiconRow, NameSourceEntity, StoredTokensV1 } from '../types'
import { OWNER_EXAMPLE_TEXT, OWNER_EXAMPLE_WORDS } from './owner-example'

/** Sanity lists of plan §3.3 (ordinary vs distinctive single-word names). */
export const SANITY_ORDINARY = [
  'Бездната', 'Гласът', 'Света', 'Планетата', 'Андроидът', 'детето', 'сърцето', 'селището', 'сградата', 'кубът',
  'Thrusters', 'Propulsion', 'Weapons', 'Core', 'Warp',
] as const
export const SANITY_DISTINCTIVE = [
  'Коднинг', 'коднинга', 'Танзин', 'танзина', 'Даморти', 'дамортите', 'Дисеанците', 'Етернус', 'Вандър', 'Калдър',
  'Мидга', 'Ласут', 'Олкор', 'К‘саро', 'Тръстерите', 'тръстери', "X'aro", 'Ereshkigal', 'Yaraslav', 'Olkor',
  "Ir'Htelekmari",
] as const

const ORDINARY_KEYS = new Set<string>(SANITY_ORDINARY.map(normalizeKey))
const DISTINCTIVE_KEYS = new Set<string>(SANITY_DISTINCTIVE.map(normalizeKey))

const row = (lang: 'bg' | 'en', kind: 'form' | 'lemma', term: string, nEntries: number, extra: Partial<LexiconRow> = {}): LexiconRow => ({
  lang, kind, term, upos: kind === 'form' ? 'NOUN' : null, lemma: null, nTokens: nEntries, nEntries,
  verbSeen: false, lowerSeen: true, participle: false, ...extra,
})

/** Lexicon of the owner example: noun lemma DF (measured), `крила` seen as a verb ("се е крила"). */
export const OWNER_EXAMPLE_LEXICON_ROWS: readonly LexiconRow[] = [
  row('bg', 'lemma', 'съобщение', 19), row('bg', 'lemma', 'сигнал', 24), row('bg', 'lemma', 'процедура', 2),
  row('bg', 'lemma', 'пробуждане', 3), row('bg', 'lemma', 'дете', 15), row('bg', 'lemma', 'утроба', 2),
  row('bg', 'lemma', 'люлка', 2), row('bg', 'lemma', 'крило', 5), row('bg', 'lemma', 'бездна', 10),
  row('bg', 'lemma', 'поглед', 5),
  row('bg', 'form', 'крила', 5, { lemma: 'крило', verbSeen: true }),
  row('bg', 'form', 'гласи', 3, { upos: 'VERB', lemma: 'глася' }),
  { lang: '*', kind: 'meta', term: 'build', upos: null, lemma: null, nTokens: 0, nEntries: 0, verbSeen: false, lowerSeen: false, participle: false },
]

/** Predicted StoredTokensV1 of the owner example (OWNER_EXAMPLE_WORDS[].predicted). */
export function ownerExampleTags(): StoredTokensV1 {
  const words = tokenizeField(OWNER_EXAMPLE_TEXT).words
  return encodeTokens(words.map((w) => w.surface), OWNER_EXAMPLE_WORDS.map((w) => ({ ...w.predicted, participle: false })))
}

/**
 * Predicted name/alias tag rows: one-word forms get rank 1 (ordinary) when they are in SANITY_ORDINARY, or when
 * they are lower-case and not in SANITY_DISTINCTIVE (the untagged default); else rank 0. Lemma = surface.
 */
export function predictedNameTags(entities: readonly NameSourceEntity[]): EntityTextTagRow[] {
  const out: EntityTextTagRow[] = []
  for (const entity of entities) {
    const fields = [{ field: 'name', text: entity.name }, ...entity.aliases.map((text, i) => ({ field: `alias:${i}`, text }))]
    for (const { field, text } of fields) {
      const words = tokenizeField(text).words
      if (words.length === 0) continue
      const ranks = words.map((w) => {
        if (words.length > 1) return 0
        const key = normalizeKey(w.surface)
        if (ORDINARY_KEYS.has(key)) return 1
        const lower = !/\p{Lu}/u.test(/\p{L}/u.exec(w.surface)?.[0] ?? '')
        return lower && !DISTINCTIVE_KEYS.has(key) ? 1 : 0
      })
      const tags = words.map((w) => ({
        upos: (/\p{Lu}/u.test(w.surface[0] ?? '') ? 'PROPN' : 'NOUN') as 'PROPN' | 'NOUN',
        lemma: normalizeKey(w.surface),
        participle: false,
      }))
      out.push({
        entityId: entity.id, field, textHash: sha256Hex(text), tagger: 'predicted', lang: 'bg',
        tokens: encodeTokens(words.map((w) => w.surface), tags, ranks),
      })
    }
  }
  return out
}
