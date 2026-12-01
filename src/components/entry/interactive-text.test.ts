import assert from 'node:assert/strict'
import { test } from 'node:test'
import { humanizeKey } from './interactive-text'

test('humanizeKey', () => {
  assert.equal(humanizeKey('crew_rank'), 'Crew rank')
  assert.equal(humanizeKey('member of'), 'Member of')
  assert.equal(humanizeKey('__'), '__')
})
