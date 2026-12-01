import assert from 'node:assert/strict'
import { test } from 'node:test'
import { decodeTokens, EMPTY_LEXICON, encodeTokens, toLexicon, tokensMatch, validateStoredTokens } from './codec'
import { TOKENIZER_VERSION } from './config'
import { UPOS_CODES, UPOS_TAGS, type LexiconRow } from './types'

test('every UPOS has a distinct one-letter code', () => {
  const codes = UPOS_TAGS.map((u) => UPOS_CODES[u])
  assert.equal(new Set(codes).size, UPOS_TAGS.length)
  assert.ok(codes.every((c) => c.length === 1))
})

test('encode → validate → decode round trip', () => {
  const surfaces = ['Сигналът', 'дойде', 'оцелели', 'K’саро']
  const stored = encodeTokens(surfaces, [
    { upos: 'NOUN', lemma: 'сигнал', participle: false },
    { upos: 'VERB', lemma: 'дойда', participle: false },
    { upos: 'ADJ', lemma: 'Оцелели', participle: true },
    { upos: 'PROPN', lemma: "к'саро", participle: false },
  ])
  assert.deepEqual(stored, { v: 1, k: TOKENIZER_VERSION, n: 4, u: 'nvap', l: ['сигнал', 'дойда', '', ''], p: [2] })
  assert.deepEqual(validateStoredTokens(JSON.parse(JSON.stringify(stored))), stored)
  const decoded = decodeTokens(stored, surfaces)
  assert.deepEqual(decoded.map((t) => [t.upos, t.lemma, t.participle]), [
    ['NOUN', 'сигнал', false], ['VERB', 'дойда', false], ['ADJ', 'оцелели', true], ['PROPN', "к'саро", false],
  ])
  assert.equal(decoded[0]?.rank, undefined)
})

test('ranks are stored for names and decoded', () => {
  const stored = encodeTokens(['Бездната'], [{ upos: 'NOUN', lemma: 'бездна', participle: false }], [1834])
  assert.deepEqual(stored.r, [1834])
  assert.equal(decodeTokens(stored, ['Бездната'])[0]?.rank, 1834)
  assert.throws(() => encodeTokens(['a'], [], undefined))
  assert.throws(() => encodeTokens(['a'], [{ upos: 'X', lemma: 'a', participle: false }], [1, 2]))
})

test('validateStoredTokens rejects malformed objects', () => {
  const good = { v: 1, k: 1, n: 2, u: 'nv', l: ['', ''], p: [] }
  assert.ok(validateStoredTokens(good))
  for (const bad of [
    null, [], 'x', { ...good, v: 2 }, { ...good, n: 3 }, { ...good, u: 'nQ' }, { ...good, l: [''] }, { ...good, l: [1, 2] },
    { ...good, p: [2] }, { ...good, p: [1, 1] }, { ...good, p: [-1] }, { ...good, r: [1] }, { ...good, r: [1, -1] },
    { ...good, k: 1.5 },
  ]) {
    assert.equal(validateStoredTokens(bad), null, JSON.stringify(bad))
  }
})

test('tokensMatch checks tokenizer version and word count', () => {
  const s = { v: 1 as const, k: TOKENIZER_VERSION, n: 2, u: 'nn', l: ['', ''], p: [] }
  assert.equal(tokensMatch(s, 2), true)
  assert.equal(tokensMatch(s, 3), false)
  assert.equal(tokensMatch({ ...s, k: TOKENIZER_VERSION + 1 }, 2), false)
  assert.equal(tokensMatch(null, 0), false)
})

test('toLexicon builds per-language maps and the meta row', () => {
  const base = { upos: null, lemma: null, nTokens: 0, nEntries: 0, verbSeen: false, lowerSeen: false, participle: false }
  const builtAt = new Date('2026-11-30T00:00:00Z')
  const rows: LexiconRow[] = [
    { ...base, lang: 'bg', kind: 'form', term: 'крила', upos: 'NOUN', lemma: 'крило', nTokens: 5, nEntries: 4, verbSeen: true },
    { ...base, lang: 'bg', kind: 'lemma', term: 'утроба', nTokens: 4, nEntries: 3 },
    { ...base, lang: 'en', kind: 'form', term: 'energy', upos: 'NOUN', lemma: 'energy', nTokens: 9, nEntries: 3, lowerSeen: true },
    { ...base, lang: 'en', kind: 'lemma', term: 'energy', nTokens: 9, nEntries: 3 },
    { ...base, lang: '*', kind: 'meta', term: 'build', nTokens: 64000, nEntries: 448, builtAt },
  ]
  const lex = toLexicon(rows)
  assert.equal(lex.forms.bg.get('крила')?.verbSeen, true)
  assert.equal(lex.forms.bg.get('крила')?.upos, 'NOUN')
  assert.equal(lex.lemmas.bg.get('утроба')?.nEntries, 3)
  assert.equal(lex.forms.en.get('energy')?.lowerSeen, true)
  assert.equal(lex.lemmas.en.get('energy')?.nEntries, 3)
  assert.equal(lex.forms.en.has('крила'), false)
  assert.deepEqual(lex.meta, { nTokens: 64000, nEntries: 448, builtAt })
  assert.equal(EMPTY_LEXICON.meta, null)
  assert.equal(EMPTY_LEXICON.forms.bg.size, 0)
})
