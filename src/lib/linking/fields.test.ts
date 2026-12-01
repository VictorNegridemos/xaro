import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FIELD_PATTERN, fieldKind, isNameField, isTextField, listFields } from './fields'

test('listFields returns name, aliases, summary, body and string attributes in a fixed order', () => {
  const fields = listFields({
    name: 'К‘саро',
    aliases: ['Гласът', '  ', "X'aro"],
    summary: 'Кораб.',
    body: '',
    attributes: { status: 'Online', Bad: 'x', weird_key: '   ', class_name: 'Frigate', n: 5 as unknown as string },
  })
  assert.deepEqual(fields.map((f) => f.field), ['name', 'alias:0', 'alias:2', 'summary', 'attr:class_name', 'attr:status'])
  assert.deepEqual(fields.map((f) => f.kind), ['name', 'alias', 'alias', 'summary', 'attr', 'attr'])
  assert.equal(fields.find((f) => f.field === 'alias:2')?.text, "X'aro")
  for (const f of fields) assert.match(f.field, FIELD_PATTERN)
})

test('aliases past index 99 and keys longer than 63 characters are left out', () => {
  const aliases = Array.from({ length: 101 }, (_, i) => `A${i}`)
  const fields = listFields({ name: 'n', aliases, summary: '', body: '', attributes: { ['a'.repeat(64)]: 'x', ['b'.repeat(63)]: 'y' } })
  assert.equal(fields.filter((f) => f.kind === 'alias').length, 100)
  assert.deepEqual(fields.filter((f) => f.kind === 'attr').map((f) => f.field), [`attr:${'b'.repeat(63)}`])
})

test('field kinds', () => {
  assert.equal(fieldKind('body'), 'body')
  assert.equal(fieldKind('alias:12'), 'alias')
  assert.equal(fieldKind('attr:status'), 'attr')
  assert.equal(fieldKind('alias:123'), null)
  assert.equal(fieldKind('attr:Status'), null)
  assert.equal(isTextField('summary'), true)
  assert.equal(isTextField('attr:x'), true)
  assert.equal(isTextField('name'), false)
  assert.equal(isNameField('alias:0'), true)
  assert.equal(isNameField('body'), false)
})
