import assert from 'node:assert/strict'
import { test } from 'node:test'
import { OWNER_EXAMPLE_TEXT, OWNER_EXAMPLE_WORDS } from './fixtures/owner-example'
import { APOSTROPHES } from './normalize'
import { tokenizeField, type TokenizedField } from './tokenize'

const surfaces = (r: TokenizedField) => r.words.map((w) => w.surface)

/** Every non-space code point of the text appears in exactly one tagger token, masked lines excepted. */
function assertRoundTrip(text: string): void {
  const r = tokenizeField(text)
  for (const w of r.words) assert.equal(text.slice(w.start, w.end), w.surface)
  const fromTokens = r.sentences.flatMap((s) => s.tokens.map((t, i) => {
    const wi = s.wordIndex[i] ?? -1
    return wi >= 0 ? (r.words[wi]?.surface ?? '') : t
  })).join('').replace(/\s+/gu, '')
  let visible = text
  for (const [s, e] of [...r.masked].reverse()) visible = visible.slice(0, s) + visible.slice(e)
  assert.equal(fromTokens, visible.replace(/\s+/gu, ''))
  // every word token is in exactly one tagger sentence, in order
  const order = r.sentences.flatMap((s) => s.wordIndex.filter((i) => i >= 0))
  assert.deepEqual(order, r.words.map((w) => w.index))
  for (const s of r.sentences) for (const t of s.tokens) assert.doesNotMatch(t, /\s/u)
}

test('the owner example tokenizes into its 24 words', () => {
  const r = tokenizeField(OWNER_EXAMPLE_TEXT)
  assert.deepEqual(surfaces(r), OWNER_EXAMPLE_WORDS.map((w) => w.word))
  assert.equal(r.lang, 'bg')
  assert.deepEqual(r.sentences[0]?.tokens.slice(0, 5), ['Съобщението', 'гласи', ':', '„', 'Сигналът'])
  assertRoundTrip(OWNER_EXAMPLE_TEXT)
})

test('sentenceInitial: sentence starts, after „ and :, not mid-sentence', () => {
  const r = tokenizeField(OWNER_EXAMPLE_TEXT)
  const initial = r.words.filter((w) => w.sentenceInitial).map((w) => w.surface)
  assert.deepEqual(initial, ['Съобщението', 'Сигналът', 'Започва', 'Утробата', 'Бездната'])
  const dash = tokenizeField('Ред\n- Ала бала — Нещо (Друго) [Трето] • Пето * Шесто; Седмо')
  assert.deepEqual(dash.words.filter((w) => w.sentenceInitial).map((w) => w.surface), ['Ред', 'Ала', 'Нещо', 'Друго', 'Трето', 'Пето', 'Шесто'])
  assert.equal(tokenizeField('a-b Ала').words[1]?.sentenceInitial, false)
})

test('sentences split after . ! ? … runs before space, closing quote or end; decimals do not split', () => {
  const r = tokenizeField('Едно. Две!? Три… „Четири.“ Пет 44.1 шест')
  assert.deepEqual(r.words.map((w) => w.sentence), [0, 1, 2, 3, 4, 4, 4])
  assert.deepEqual(r.sentences.find((s) => s.sentence === 3)?.tokens, ['„', 'Четири', '.', '“'])
})

test('apostrophe names are one token (U+2018 bug fixed) and taggerForm unifies them', () => {
  for (const name of ['К‘саро', 'Гин‘Срак', 'X’aro', 'K’саро']) assert.deepEqual(surfaces(tokenizeField(`Да ${name} е`)), ['Да', name, 'е'])
  for (const a of APOSTROPHES) {
    const r = tokenizeField(`X${a}aro`)
    assert.equal(r.words.length, 1)
    assert.equal(r.words[0]?.taggerForm, "X'aro")
  }
  const ipag = tokenizeField('при Ипаг‘ Тангол днес').words[1]
  assert.equal(ipag?.surface, 'Ипаг‘ Тангол')
  assert.equal(ipag?.taggerForm, "Ипаг'Тангол")
  // a space after U+2018 joins only before a capital
  assert.equal(tokenizeField('Ипаг‘ тангол').words.length, 2)
  const latinK = tokenizeField('K’саро').words[0]
  assert.equal(latinK?.taggerForm, "К'саро")
  assert.equal(latinK?.script, 'cyr')
})

test('numbers, decimals and digit-led tokens', () => {
  const r = tokenizeField('Року 44.1 има 1.95 и 12 и 1-ва и 3-те и 0172')
  assert.deepEqual(surfaces(r), ['Року', '44.1', 'има', '1.95', 'и', '12', 'и', '1-ва', 'и', '3-те', 'и', '0172'])
  assert.deepEqual(r.words.filter((w) => w.isNumber).map((w) => w.surface), ['44.1', '1.95', '12', '1-ва', '3-те', '0172'])
})

test('extra tagger tokens: 99/100%, ~C, an emoji, №', () => {
  const r = tokenizeField('dial от 0 до 99/100% при ~C 😀 №5')
  assert.deepEqual(r.sentences[0]?.tokens, ['dial', 'от', '0', 'до', '99', '/', '100', '%', 'при', '~', 'C', '😀', '№', '5'])
  assertRoundTrip('dial от 0 до 99/100% при ~C 😀 №5')
  assert.ok(r.sentences[0]?.tokens.every((t) => !/^[\uD800-\uDFFF]$/u.test(t)), 'no lone surrogate')
})

test('Addendum marker lines are masked: no word tokens, no tagger tokens', () => {
  const text = 'Първи ред.\n[Addendum · unknown]\nВтори ред.'
  const r = tokenizeField(text)
  assert.deepEqual(surfaces(r), ['Първи', 'ред', 'Втори', 'ред'])
  assert.equal(r.masked.length, 1)
  assert.equal(text.slice(...(r.masked[0] as [number, number])), '[Addendum · unknown]')
  assert.ok(r.sentences.every((s) => !s.tokens.includes('[')))
  assertRoundTrip(text)
  // Older markers named the file; any name is still masked.
  const named = 'Първи ред.\n[Addendum · some-log.txt]\nВтори ред.'
  assert.deepEqual(surfaces(tokenizeField(named)), ['Първи', 'ред', 'Втори', 'ред'])
})

test('paragraph language and field language', () => {
  const r = tokenizeField('Thrusters can be active.\nТръстерите са активни.\n12 %')
  assert.deepEqual(r.paragraphLangs, ['en', 'bg', 'bg'])
  assert.equal(r.lang, 'mixed')
  assert.equal(tokenizeField('Only English here.').lang, 'en')
  assert.equal(tokenizeField('— … !').lang, 'none')
  assert.equal(tokenizeField('').lang, 'none')
  const mixed = tokenizeField('имат dial от')
  assert.deepEqual(mixed.words.map((w) => w.lang), ['bg', 'bg', 'bg'])
  assert.deepEqual(mixed.words.map((w) => w.script), ['cyr', 'lat', 'cyr'])
})

test('hybrids keep their Latin base and are not folded', () => {
  const w = tokenizeField('на warp-а и RPG-та').words
  assert.equal(w[1]?.hybrid, true)
  assert.equal(w[1]?.hybridBase, 'warp')
  assert.equal(w[1]?.taggerForm, 'warp-а')
  assert.equal(w[3]?.hybridBase, 'RPG')
  assert.equal(w[0]?.hybrid, false)
})

test('round trip on mixed text with CRLF, tabs and many symbols', () => {
  assertRoundTrip('Ка-Рекаду\r\nпревежда\t„текст“ (с) [x] — 5 € @ # & ^ _ 😀‍🔥 №1 ʼ ´ `\n\n')
  assertRoundTrip('X’aro is equipped with 2 rail cannons positioned on each side of the ship.')
})

test('tokenization is deterministic', () => {
  assert.deepEqual(tokenizeField(OWNER_EXAMPLE_TEXT), tokenizeField(OWNER_EXAMPLE_TEXT))
})
