import assert from 'node:assert/strict'
import { test } from 'node:test'
import { encodeTokens } from './codec'
import { buildLexicon, lexiconLang, type LexiconSourceField } from './lexicon'
import { tokenizeField } from './tokenize'
import type { LexiconRow, Upos } from './types'

type T = { upos: Upos; lemma: string; participle?: boolean }

function field(entityId: number, text: string, tags: T[], fieldName = 'body'): LexiconSourceField {
  const words = tokenizeField(text).words
  assert.equal(words.length, tags.length, `fixture: ${text}`)
  return {
    entityId,
    field: fieldName,
    text,
    tokens: encodeTokens(words.map((w) => w.surface), tags.map((t) => ({ upos: t.upos, lemma: t.lemma, participle: t.participle ?? false }))),
  }
}

const find = (rows: LexiconRow[], lang: string, kind: string, term: string) => rows.find((r) => r.lang === lang && r.kind === kind && r.term === term)

test('form and lemma rows: document frequency, majority UPOS, verb_seen, lower_seen, participle', () => {
  const res = buildLexicon([
    field(1, 'Утробата крила.', [{ upos: 'NOUN', lemma: 'утроба' }, { upos: 'NOUN', lemma: 'крило' }]),
    field(2, 'се е крила', [{ upos: 'PRON', lemma: 'се' }, { upos: 'AUX', lemma: 'съм' }, { upos: 'VERB', lemma: 'крия' }]),
    field(3, 'утробата и утробата', [{ upos: 'NOUN', lemma: 'утроба' }, { upos: 'CCONJ', lemma: 'и' }, { upos: 'NOUN', lemma: 'утроба' }]),
    field(3, 'оцелели', [{ upos: 'VERB', lemma: 'оцелея', participle: true }], 'summary'),
  ])
  const krila = find(res.rows, 'bg', 'form', 'крила')
  assert.ok(krila)
  assert.equal(krila.verbSeen, true)
  assert.equal(krila.nEntries, 2)
  assert.equal(krila.nTokens, 2)
  const utroba = find(res.rows, 'bg', 'form', 'утробата')
  assert.equal(utroba?.nTokens, 3)
  assert.equal(utroba?.nEntries, 2)
  assert.equal(utroba?.upos, 'NOUN')
  assert.equal(utroba?.lemma, 'утроба')
  assert.equal(utroba?.lowerSeen, true)
  assert.equal(utroba?.verbSeen, false)
  assert.deepEqual(
    { n: find(res.rows, 'bg', 'lemma', 'утроба')?.nEntries, t: find(res.rows, 'bg', 'lemma', 'утроба')?.nTokens },
    { n: 2, t: 3 },
  )
  // Only NOUN lemmas get lemma rows.
  assert.equal(find(res.rows, 'bg', 'lemma', 'крия'), undefined)
  assert.equal(find(res.rows, 'bg', 'lemma', 'крило')?.nEntries, 1)
  assert.equal(find(res.rows, 'bg', 'form', 'оцелели')?.participle, true)
  const meta = res.rows.at(-1)
  assert.deepEqual([meta?.lang, meta?.kind, meta?.term, meta?.nTokens, meta?.nEntries], ['*', 'meta', 'build', 9, 3])
  assert.equal(res.excludedStale, 0)
  assert.equal(res.skippedTerms, 0)
})

test('Latin tokens are en; X/SYM on Latin or hybrid tokens count as common-noun lemmas (hybrid → Latin base)', () => {
  const res = buildLexicon([
    field(1, 'зареждане на warp-а и dial', [
      { upos: 'NOUN', lemma: 'зареждане' }, { upos: 'ADP', lemma: 'на' }, { upos: 'X', lemma: 'warp-а' },
      { upos: 'CCONJ', lemma: 'и' }, { upos: 'X', lemma: 'dial' },
    ]),
    field(2, 'Warp drive', [{ upos: 'PROPN', lemma: 'warp' }, { upos: 'NOUN', lemma: 'drive' }]),
  ])
  assert.ok(find(res.rows, 'en', 'form', 'warp-а'))
  assert.equal(find(res.rows, 'en', 'lemma', 'warp')?.nEntries, 1)
  assert.equal(find(res.rows, 'en', 'lemma', 'dial')?.nEntries, 1)
  assert.equal(find(res.rows, 'en', 'lemma', 'drive')?.nEntries, 1)
  assert.equal(find(res.rows, 'en', 'form', 'warp')?.lowerSeen, false)
  assert.equal(find(res.rows, 'bg', 'form', 'зареждане')?.nEntries, 1)
})

test('numbers make no lexicon rows but count as word tokens', () => {
  const res = buildLexicon([field(1, '12 планети', [{ upos: 'NUM', lemma: '12' }, { upos: 'NOUN', lemma: 'планета' }])])
  assert.equal(find(res.rows, 'bg', 'form', '12'), undefined)
  assert.equal(res.rows.at(-1)?.nTokens, 2)
})

test('terms longer than 200 characters are skipped and counted (distinct terms)', () => {
  const long = 'а'.repeat(201)
  const ok = 'б'.repeat(200)
  const res = buildLexicon([
    field(1, `${long} ${long} ${ok}`, [{ upos: 'NOUN', lemma: long }, { upos: 'NOUN', lemma: long }, { upos: 'NOUN', lemma: ok }]),
  ])
  assert.equal(res.skippedTerms, 1)
  assert.ok(res.rows.every((r) => r.term.length <= 200))
  assert.ok(find(res.rows, 'bg', 'form', ok))
  assert.ok(find(res.rows, 'bg', 'lemma', ok))
})

test('stale rows: included when n still matches the current text, excluded (and counted) otherwise', () => {
  const tagged = field(1, 'Утробата трепери', [{ upos: 'NOUN', lemma: 'утроба' }, { upos: 'VERB', lemma: 'треперя' }])
  // Same word count, edited text: forms come from the current text, tags from the row.
  const sameN: LexiconSourceField = { ...tagged, text: 'Бездната трепери' }
  // Different word count: excluded.
  const otherN: LexiconSourceField = { ...tagged, entityId: 2, text: 'Бездната ще трепери' }
  // Other tokenizer version: excluded.
  const otherK: LexiconSourceField = { ...tagged, entityId: 3, tokens: { ...tagged.tokens, k: 99 } }
  const res = buildLexicon([sameN, otherN, otherK])
  assert.equal(res.excludedStale, 2)
  assert.ok(find(res.rows, 'bg', 'form', 'бездната'))
  assert.equal(find(res.rows, 'bg', 'form', 'утробата'), undefined)
  assert.equal(find(res.rows, 'bg', 'lemma', 'утроба')?.nEntries, 1)
  assert.equal(res.rows.at(-1)?.nEntries, 1)
})

test('rows are sorted by lang, kind, term with the meta row last; deterministic', () => {
  const input = [
    field(2, 'Ядро core', [{ upos: 'NOUN', lemma: 'ядро' }, { upos: 'X', lemma: 'core' }]),
    field(1, 'Ад', [{ upos: 'NOUN', lemma: 'ад' }]),
  ]
  const a = buildLexicon(input).rows
  const b = buildLexicon([...input].reverse()).rows
  assert.deepEqual(a, b)
  const keys = a.slice(0, -1).map((r) => `${r.lang}|${r.kind}|${r.term}`)
  assert.deepEqual(keys, [...keys].sort())
})

test('lexiconLang: Cyrillic bg, Latin and hybrids en, numbers none', () => {
  const [cyr, lat, hyb, num] = tokenizeField('Утроба core warp-а 12').words
  assert.equal(lexiconLang(cyr!), 'bg')
  assert.equal(lexiconLang(lat!), 'en')
  assert.equal(lexiconLang(hyb!), 'en')
  assert.equal(lexiconLang(num!), null)
})

test('decision 33: lower-case uses inside the same entity\'s multi-word name do not set lower_seen', () => {
  const names = [{ name: 'Храбрия откривател', aliases: ['храбреца', 'Храбрия'] }, { name: 'Бездната', aliases: [] }]
  const p = { upos: 'PROPN' as Upos, lemma: 'храбрия' }
  const n = { upos: 'NOUN' as Upos, lemma: 'откривател' }
  const inName = buildLexicon([
    field(1, 'Срещат храбрия откривател.', [{ upos: 'VERB', lemma: 'срещам' }, p, n]),
    field(2, 'Храбрия идва.', [p, { upos: 'VERB', lemma: 'идвам' }]),
  ], names)
  assert.equal(find(inName.rows, 'bg', 'form', 'храбрия')?.lowerSeen, false)
  assert.equal(find(inName.rows, 'bg', 'form', 'откривател')?.lowerSeen, true) // not a one-word name of the entity
  const elsewhere = buildLexicon([
    field(1, 'Срещат храбрия откривател.', [{ upos: 'VERB', lemma: 'срещам' }, p, n]),
    field(2, 'храбрия воин', [{ upos: 'ADJ', lemma: 'храбър' }, { upos: 'NOUN', lemma: 'воин' }]),
  ], names)
  assert.equal(find(elsewhere.rows, 'bg', 'form', 'храбрия')?.lowerSeen, true) // a common use elsewhere still counts
  // Without names (old callers) nothing changes.
  assert.equal(find(buildLexicon([field(1, 'Срещат храбрия откривател.', [{ upos: 'VERB', lemma: 'срещам' }, p, n])]).rows, 'bg', 'form', 'храбрия')?.lowerSeen, true)
})

test('decision 43: a lower-case use of an entity\'s own one-word name on its own page does not set lower_seen', () => {
  const n = { upos: 'NOUN' as Upos, lemma: 'бедняк' }
  const v = { upos: 'VERB' as Upos, lemma: 'живея' }
  const names = [{ id: 1, name: 'Беднякът', aliases: ['Бедняка'] }, { id: 2, name: 'Засадата', aliases: [] }]
  const own = buildLexicon([field(1, 'да живее беднякът', [{ upos: 'PART', lemma: 'да' }, v, n]), field(2, 'Беднякът чака.', [n, v])], names)
  assert.equal(find(own.rows, 'bg', 'form', 'беднякът')?.lowerSeen, false)
  const other = buildLexicon([field(2, 'да живее беднякът', [{ upos: 'PART', lemma: 'да' }, v, n])], names)
  assert.equal(find(other.rows, 'bg', 'form', 'беднякът')?.lowerSeen, true) // on another page it is a common use
  // Without entity ids (old callers) nothing changes.
  const noIds = buildLexicon([field(1, 'да живее беднякът', [{ upos: 'PART', lemma: 'да' }, v, n])], names.map(({ name, aliases }) => ({ name, aliases })))
  assert.equal(find(noIds.rows, 'bg', 'form', 'беднякът')?.lowerSeen, true)
})

test('decision 39: the usual UPOS of a form comes from summary/body when it occurs there, else from attribute values', () => {
  const adj = { upos: 'ADJ' as Upos, lemma: 'мъртъв' }
  const noun = { upos: 'NOUN' as Upos, lemma: 'мъртъв' }
  const res = buildLexicon([
    field(1, 'мъртъв', [noun], 'attr:status'), field(2, 'мъртъв', [noun], 'attr:status'), field(3, 'мъртъв', [noun], 'attr:status'),
    field(4, 'Той е мъртъв.', [{ upos: 'PRON', lemma: 'той' }, { upos: 'AUX', lemma: 'съм' }, adj]),
    field(5, 'синя', [adj], 'attr:skin'),
  ])
  assert.equal(find(res.rows, 'bg', 'form', 'мъртъв')?.upos, 'ADJ')
  assert.equal(find(res.rows, 'bg', 'form', 'мъртъв')?.nTokens, 4) // counts unchanged
  assert.equal(find(res.rows, 'bg', 'form', 'синя')?.upos, 'ADJ') // attribute-only form: all its tags
})
