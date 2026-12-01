import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  bgArticleForms, sameUpToBgArticle, type BgArticleKind,
  COMPOUND_FUNCTION_PHRASES, FUNCTION_WORDS, GENERIC_NOUNS, PRONOUNS, STATUS_WORDS, isNumericNameWord, isUnitOrNumberWord, nameAdjectiveBase,
  nameAdjectiveStems, nearlyEqual,
} from './rules'

test('pronouns and function words', () => {
  for (const w of ['тя', 'нея', 'му', 'който', 'they']) assert.ok(PRONOUNS.has(w), w)
  assert.ok(FUNCTION_WORDS.has('на') && FUNCTION_WORDS.has('of'))
})

test('closed lists: units, number words, тона only after a number', () => {
  assert.equal(isUnitOrNumberWord('години', null, false), true)
  assert.equal(isUnitOrNumberWord('километра', 'километър', false), true)
  assert.equal(isUnitOrNumberWord('пъти', 'път', false), true)
  assert.equal(isUnitOrNumberWord('пътя', 'път', false), false) // road
  assert.equal(isUnitOrNumberWord('тона', 'тон', true), true)
  assert.equal(isUnitOrNumberWord('тона', 'тон', false), false)
  assert.equal(isUnitOrNumberWord('милиарда', null, false), true)
  assert.equal(isUnitOrNumberWord('light', null, false), true)
  assert.equal(isUnitOrNumberWord('energy', null, false), false)
  assert.equal(isUnitOrNumberWord('sv', 'sv', true), true) // sievert (66 Sv)
})

test('name-derived adjective base', () => {
  assert.equal(nameAdjectiveBase('дамортски'), 'даморт')
  assert.equal(nameAdjectiveBase('ласутски'), 'ласут')
  assert.equal(nameAdjectiveBase('аматска'), 'амат')
  assert.equal(nameAdjectiveBase('дамортските'), 'даморт')
  assert.equal(nameAdjectiveBase('електрически'), 'електриче')
  assert.equal(nameAdjectiveBase('жълти'), null)
})

test('сам and status words are closed classes (decision 27)', () => {
  for (const w of ['сам', 'сама', 'сами']) assert.ok(PRONOUNS.has(w), w)
  for (const w of ['online', 'offline']) assert.ok(STATUS_WORDS.has(w), w)
  assert.ok(!STATUS_WORDS.has('effect'))
  assert.ok(GENERIC_NOUNS.has('effect') && !GENERIC_NOUNS.has('radius'))
})

test('adjective stems of a name and the one-letter tolerance (verification round 1 F2)', () => {
  assert.ok(nameAdjectiveStems('даморти', 'даморт').includes('даморт'))
  assert.ok(nameAdjectiveStems('суребу', 'суребу').includes('суреб'))
  assert.ok(nameAdjectiveStems('дисеанците', 'дисеанец').includes('дисеан'))
  assert.deepEqual(nameAdjectiveStems('ог', null), [])
  assert.equal(nearlyEqual('даморт', 'дамор'), true)
  assert.equal(nearlyEqual('амат', 'аматьор'), false)
  assert.equal(nearlyEqual('амат', 'амот'), false) // under 5 letters: exact only
  assert.equal(nearlyEqual('суреб', 'сурев'), true)
})

test('Bulgarian definite article variants (decision 31)', () => {
  const yes: Array<[string, string, BgArticleKind]> = [
    // the words that differ in the 27 phrases recovered after decision 26 (text word first)
    ['търговския', 'търговският', 'adj'], ['съюз', 'съюзът', 'noun'], ['атентата', 'атентатът', 'noun'],
    ['съвета', 'съвет', 'noun'], ['бинарна', 'бинарната', 'adj'], ['дара', 'дарът', 'noun'],
    ['двойно', 'двойното', 'adj'], ['двустранния', 'двустранен', 'adj'], ['експеримента', 'експериментът', 'noun'],
    ['кръга', 'кръгът', 'noun'], ['народа', 'народът', 'noun'], ['астероида', 'астероидът', 'noun'],
    ['неизвестен', 'неизвестният', 'adj'], ['планета', 'планетата', 'noun'], ['руини', 'руините', 'noun'],
    ['поздрав', 'поздравът', 'noun'], ['поздрава', 'поздравът', 'noun'], ['пулса', 'пулсът', 'noun'],
    ['пътя', 'пътят', 'noun'], ['разрушения', 'разрушеният', 'adj'], ['склада', 'складът', 'noun'],
    ['справедливия', 'справедливият', 'adj'], ['станции', 'станциите', 'noun'], ['транспортната', 'транспортна', 'adj'],
    ['третичното', 'третично', 'adj'], ['цивилизация', 'цивилизацията', 'noun'], ['два', 'двата', 'any'],
    ['черен', 'черният', 'adj'], ['малък', 'малкият', 'adj'], ['герой', 'героят', 'noun'], ['нощ', 'нощта', 'noun'],
    ['поле', 'полето', 'noun'], ['мъже', 'мъжете', 'noun'], ['сферите', 'сфери', 'noun'],
  ]
  for (const [a, b, kind] of yes) {
    assert.equal(sameUpToBgArticle(a, b, kind), true, `${a} ~ ${b}`)
    assert.equal(sameUpToBgArticle(b, a, kind), true, `${b} ~ ${a}`)
  }
  const no: Array<[string, string, BgArticleKind]> = [
    ['пътя', 'пъти', 'noun'], ['пътя', 'пъти', 'any'], ['бели', 'бялото', 'adj'], ['бели', 'бялото', 'any'],
    ['сърца', 'сърце', 'noun'], ['ледена', 'ледените', 'adj'], ['ледена', 'ледените', 'any'], ['буря', 'бури', 'noun'],
    ['буря', 'бурите', 'any'], ['тъмните', 'тъмната', 'adj'], ['течности', 'течност', 'noun'], ['оръжието', 'оръжията', 'noun'],
    ['наемника', 'наемниците', 'noun'], ['комари', 'комарът', 'noun'], ['ледена', 'леден', 'adj'], ['съюз', 'съюз', 'noun'],
    ['effect', 'effects', 'any'], ['ог', 'ога', 'noun'],
  ]
  for (const [a, b, kind] of no) assert.equal(sameUpToBgArticle(a, b, kind), false, `${a} !~ ${b} (${kind})`)
  assert.deepEqual(bgArticleForms('съюз', 'noun'), ['съюзът', 'съюза', 'съюзят', 'съюзя', 'съюзта'])
  assert.deepEqual(bgArticleForms('черен', 'adj'), ['черения', 'череният', 'черния', 'черният'])
})

test('round 7: number/unit name words, ly, possessive name adjectives, compound prepositions', () => {
  for (const w of ['три', 'пъти', '3', 'two', 'години']) assert.ok(isNumericNameWord(w, null), w)
  for (const w of ['мигни', 'blink', 'път']) assert.ok(!isNumericNameWord(w, null), w)
  assert.ok(isUnitOrNumberWord('ly', null, false) && isUnitOrNumberWord('lyr', null, false))
  assert.equal(nameAdjectiveBase('омедовия'), 'омед')
  assert.equal(nameAdjectiveBase('омедов'), 'омед')
  assert.equal(nameAdjectiveBase('дамортски'), 'даморт')
  assert.equal(nameAdjectiveBase('нов'), null)
  assert.ok(COMPOUND_FUNCTION_PHRASES.some((p) => p.join(' ') === 'благодарение на'))
  assert.ok(!COMPOUND_FUNCTION_PHRASES.some((p) => p.includes('помощта')))
})
