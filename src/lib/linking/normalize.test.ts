import assert from 'node:assert/strict'
import { test } from 'node:test'
import { normKey } from '../import/merge'
import { APOSTROPHES, foldHomoglyphs, hybridBase, normalizeKey } from './normalize'

test('APOSTROPHES holds exactly the six variants', () => {
  assert.deepEqual([...APOSTROPHES], ["'", '‘', '’', 'ʼ', '`', '´'])
})

test('normalizeKey unifies every apostrophe variant', () => {
  for (const a of APOSTROPHES) assert.equal(normalizeKey(`X${a}aro`), "x'aro")
})

test('normalizeKey folds Latin look-alikes in Cyrillic words (decision 9)', () => {
  assert.equal(normalizeKey('K’саро'), normalizeKey('К‘саро'))
  assert.equal(normalizeKey('K’саро'), "к'саро")
  assert.equal(foldHomoglyphs('борeща'), 'бореща')
})

test('Latin words, hybrids and balanced tokens are not folded', () => {
  assert.equal(foldHomoglyphs("X'aro"), "X'aro")
  assert.equal(foldHomoglyphs('warp-а'), 'warp-а')
  assert.equal(foldHomoglyphs('Thrusters'), 'Thrusters')
})

test('normalizeKey removes the space after an apostrophe and is NFC + lower-case', () => {
  assert.equal(normalizeKey('Ипаг‘ Тангол'), "ипаг'тангол")
  assert.equal(normalizeKey('Йо'.normalize('NFD')), 'йо')
})

test('hybridBase finds the Latin part of Latin-Cyrillic hybrids only', () => {
  assert.equal(hybridBase('warp-а'), 'warp')
  assert.equal(hybridBase('RPG-та'), 'RPG')
  assert.equal(hybridBase('headset-и'), 'headset')
  assert.equal(hybridBase('Ка-Рекаду'), null)
  assert.equal(hybridBase('warp'), null)
  assert.equal(hybridBase('1-ва'), null)
})

test('normKey of the import builds its class from APOSTROPHES (behaviour unchanged)', () => {
  // NFKC runs first and decomposes ´ (U+00B4) into space + combining accent, as before the shared constant.
  for (const a of APOSTROPHES.replace('´', '')) assert.equal(normKey(`К${a}саро`), 'ксаро')
  assert.equal(normKey('К´саро'), 'к саро')
})
