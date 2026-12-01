import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sha256Hex } from '../data/text'
import { EMPTY_LEXICON, encodeTokens, toLexicon } from './codec'
import { SANITY_DISTINCTIVE, SANITY_ORDINARY, predictedNameTags } from './fixtures/predicted'
import { buildNameIndex, classifyForm, defaultOrdinaryMethod, type ClassifyContext } from './name-index'
import { tokenizeField } from './tokenize'
import type { EntityTextTagRow, NameSourceEntity, TokenTag, Upos } from './types'

const membership: ClassifyContext = { lexicon: EMPTY_LEXICON, method: { bg: 'membership', en: 'membership' }, rankLimit: { bg: 0, en: 0 } }
const rankCtx = (bg: number, en = 0): ClassifyContext => ({ lexicon: EMPTY_LEXICON, method: { bg: 'rank', en: 'rank' }, rankLimit: { bg, en } })

function cls(text: string, ctx: ClassifyContext, tag?: Partial<TokenTag>) {
  const words = tokenizeField(text).words
  const tags = tag ? words.map((w) => ({ upos: 'PROPN' as Upos, lemma: w.surface.toLowerCase(), participle: false, rank: 0, ...tag })) : null
  return classifyForm(text, words, tags, ctx)
}

test('class order of plan §3.3', () => {
  assert.equal(cls('тя', membership), 'dropped')
  assert.equal(cls('Нея', membership), 'dropped') // pronoun
  assert.equal(cls('мал', membership), 'dropped') // lower-case ≤ 3
  assert.equal(cls('Сирейн, Залечителя', membership), 'dropped') // comma
  assert.equal(cls('Ксаро', membership, { upos: 'PRON' }), 'dropped')
  assert.equal(cls('0172', membership), 'number')
  assert.equal(cls('3-те', membership), 'dropped')
  assert.equal(cls('21', membership), 'dropped') // < 3 digits
  assert.equal(cls('Та', membership), 'two-letter')
  assert.equal(cls('Ог', membership, { rank: 5 }), 'two-letter') // before the ordinary test
  assert.equal(cls('Ог', membership, { upos: 'PRON', rank: 47054 }), 'two-letter') // real tag of the name alone
  assert.equal(cls('детето', membership), 'ordinary-lower') // untagged lower-case
  assert.equal(cls('детето', membership, { rank: 120 }), 'ordinary-lower')
  assert.equal(cls('дамортите', membership, { rank: 0 }), 'distinctive') // tagged invented name (17②)
  assert.equal(cls('Бездната', membership, { rank: 900 }), 'ordinary')
  assert.equal(cls('Бездната', membership), 'distinctive') // untagged capitalised
  assert.equal(cls('ЛЕЦ', membership, { rank: 0 }), 'short')
  assert.equal(cls('Коднинг', membership, { rank: 0 }), 'distinctive')
  assert.equal(cls('Дамортски ускорител', membership), 'phrase')
  assert.equal(cls('Року 44.1', membership), 'phrase')
  assert.equal(cls('галактическата империя Дамортия', membership), 'lower-phrase')
})

test('Мал and Тор: ordinary when the vocabulary has them, else short (given rank table)', () => {
  const ranks: Record<string, number> = { Мал: 2400, Тор: 0 }
  for (const [word, rank] of Object.entries(ranks)) {
    const expected = rank > 0 ? 'ordinary' : 'short'
    assert.equal(cls(word, membership, { rank }), expected, `${word} membership`)
    assert.equal(cls(word, rankCtx(5000), { rank }), expected, `${word} rank ≤ 5000`)
  }
  assert.equal(cls('Мал', rankCtx(1000), { rank: 2400 }), 'short') // rank above the limit
})

test('membership: ordinary ⇔ stored rank > 0 (form rank, else lemma rank); lemma DF does not count', () => {
  const lexicon = toLexicon([{ lang: 'bg', kind: 'lemma', term: 'даморт', upos: null, lemma: null, nTokens: 300, nEntries: 52, verbSeen: false, lowerSeen: true, participle: false }])
  const ctx = { ...membership, lexicon }
  // Real Step 3 tags: invented names used in many entries stay distinctive (decision 17②).
  assert.equal(cls('Даморти', ctx, { upos: 'NOUN', lemma: 'даморт', rank: 0 }), 'distinctive')
  assert.equal(cls('дамортите', ctx, { upos: 'NOUN', lemma: 'даморт', rank: 0 }), 'distinctive')
  // Form absent from the vocabulary, lemma present: the stored rank is the lemma's (24,744) → ordinary.
  assert.equal(cls('Андроидът', ctx, { upos: 'NOUN', lemma: 'андроид', rank: 24744 }), 'ordinary')
})

test('default method: rank where a limit is configured, else membership', () => {
  assert.deepEqual(defaultOrdinaryMethod({ bg: 0, en: 0 }), { bg: 'membership', en: 'membership' })
  assert.deepEqual(defaultOrdinaryMethod({ bg: 20000, en: 0 }), { bg: 'rank', en: 'membership' })
})

test('the predicted sanity-list ranks separate ordinary from distinctive names', () => {
  const entities: NameSourceEntity[] = [...SANITY_ORDINARY, ...SANITY_DISTINCTIVE].map((name, i) => ({ id: i + 1, slug: `e-${i + 1}`, name, aliases: [] }))
  const index = buildNameIndex({ entities, tags: predictedNameTags(entities), lexicon: EMPTY_LEXICON }, { method: { bg: 'membership', en: 'membership' } })
  const byText = new Map(index.forms.map((f) => [f.text, f.cls]))
  for (const name of SANITY_ORDINARY) assert.match(byText.get(name) ?? '', /^ordinary/, name)
  for (const name of SANITY_DISTINCTIVE) assert.match(byText.get(name) ?? '', /^(distinctive|short)$/, name)
})

test('buildNameIndex: stale name tags (hash mismatch) are ignored; byFirst holds keys and stems', () => {
  const entity: NameSourceEntity = { id: 7, slug: 'location-51', name: 'Бездната', aliases: ['тя'] }
  const row = (text: string): EntityTextTagRow => ({
    entityId: 7, field: 'name', textHash: sha256Hex(text), tagger: 't', lang: 'bg',
    tokens: encodeTokens(['Бездната'], [{ upos: 'NOUN', lemma: 'бездна', participle: false }], [900]),
  })
  const fresh = buildNameIndex({ entities: [entity], tags: [row('Бездната')], lexicon: EMPTY_LEXICON }, { method: { bg: 'membership', en: 'membership' } })
  assert.equal(fresh.forms.length, 1) // тя dropped
  assert.equal(fresh.forms[0]?.cls, 'ordinary')
  assert.ok(fresh.byFirst.get('бездната')?.length)
  assert.ok(fresh.byFirst.get('бездн')?.length)
  assert.equal(fresh.byEntity.get(7)?.length, 1)
  const stale = buildNameIndex({ entities: [entity], tags: [row('Бездна')], lexicon: EMPTY_LEXICON }, { method: { bg: 'membership', en: 'membership' } })
  assert.equal(stale.forms[0]?.cls, 'distinctive')
})

test('phrase function words are exact-only tokens', () => {
  const index = buildNameIndex({ entities: [{ id: 1, slug: 'x', name: 'Посланието на машините', aliases: ['Rug of smothering'] }], tags: [], lexicon: EMPTY_LEXICON })
  assert.deepEqual(index.forms.map((f) => f.tokens.map((t) => t.functionWord)), [[false, true, false], [false, true, false]])
})
