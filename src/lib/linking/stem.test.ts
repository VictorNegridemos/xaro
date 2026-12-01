import assert from 'node:assert/strict'
import { test } from 'node:test'
import { stemBg, stemEn, stemKey } from './stem'

test('Bulgarian light stemmer (Lucene BulgarianStemmer port)', () => {
  const cases: Array<[string, string]> = [
    ['гласът', 'глас'], ['гласи', 'глас'], ['тръстерите', 'тръстер'], ['тръстери', 'тръстер'],
    ['дамортите', 'даморт'], ['даморти', 'даморт'], ['дамортия', 'даморт'], ['коднинга', 'коднинг'],
    ['коднингът', 'коднинг'], ['ласутите', 'ласут'], ['градища', 'град'], ['вара', 'вар'], ['вари', 'вари'],
    ['ог', 'ог'], ['тор', 'тор'], ['човеци', 'човек'], ['богове', 'богов'],
  ]
  for (const [word, stem] of cases) assert.equal(stemBg(word), stem, word)
})

test('English stemmer', () => {
  const cases: Array<[string, string]> = [
    ['cannons', 'cannon'], ['ship\'s', 'ship'], ['bodies', 'body'], ['matches', 'match'], ['boxes', 'box'],
    ['glass', 'glass'], ['bus', 'bus'], ['thrusters', 'thruster'], ['ftl', 'ftl'],
  ]
  for (const [word, stem] of cases) assert.equal(stemEn(word), stem, word)
})

test('stemKey picks the stemmer by script; numbers and mixed keys are not stemmed', () => {
  assert.equal(stemKey('гласът'), 'глас')
  assert.equal(stemKey('cannons'), 'cannon')
  assert.equal(stemKey('44.1'), null)
  assert.equal(stemKey('warp-а'), null)
})
