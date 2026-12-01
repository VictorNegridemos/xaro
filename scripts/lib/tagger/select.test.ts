import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sha256Hex } from '../../../src/lib/data/text'
import { chooseSample, currentFields, selectFields, type EntitySource, type ExistingKey } from './select'

const TAGGER = 'stanza-x/bg-1/en-1/tok-1'

const entities: EntitySource[] = [
  { id: 2, slug: 'b', name: 'Бета', aliases: ['Б2'], summary: 'Кратко.', body: '', attributes: { role: 'пилот', n: 3 } },
  { id: 1, slug: 'a', name: 'Алфа', aliases: [], summary: '', body: 'Текст.', attributes: {} },
]

const key = (entityId: number, field: string, text: string, tagger = TAGGER): ExistingKey => ({ entityId, field, textHash: sha256Hex(text), tagger })

test('currentFields: id order, listFields order, hashes', () => {
  const fields = currentFields(entities)
  assert.deepEqual(fields.map((f) => `${f.slug}:${f.field}`), ['a:name', 'a:body', 'b:name', 'b:alias:0', 'b:summary', 'b:attr:role'])
  assert.equal(fields[1]?.hash, sha256Hex('Текст.'))
})

test('--changed: missing rows, other hash, other tagger; orphans of removed fields', () => {
  const existing: ExistingKey[] = [
    key(1, 'name', 'Алфа'), // fresh
    key(1, 'body', 'Стар текст.'), // edited on the website → stale
    key(2, 'name', 'Бета', 'stanza-old/tok-1'), // other tagger
    key(2, 'summary', 'Кратко.'), // fresh
    key(2, 'attr:role', 'пилот'), // fresh
    key(2, 'alias:1', 'изтрит'), // orphan (fewer aliases)
    key(2, 'attr:old', 'x'), // orphan (removed attribute)
  ]
  const s = selectFields(entities, existing, { kind: 'changed' }, TAGGER)
  assert.deepEqual(s.jobs.map((j) => `${j.slug}:${j.field}`), ['a:body', 'b:name', 'b:alias:0'])
  assert.deepEqual(s.orphans, [{ entityId: 2, field: 'alias:1' }, { entityId: 2, field: 'attr:old' }])
  assert.deepEqual(s.scopeIds, [1, 2])
})

test('--changed with everything fresh selects nothing', () => {
  const existing = currentFields(entities).map((f) => key(f.entityId, f.field, f.text))
  const s = selectFields(entities, existing, { kind: 'changed' }, TAGGER)
  assert.equal(s.jobs.length, 0)
  assert.equal(s.orphans.length, 0)
})

test('--all tags every field; --entry only those entities and reports unknown slugs', () => {
  const existing = currentFields(entities).map((f) => key(f.entityId, f.field, f.text))
  assert.equal(selectFields(entities, existing, { kind: 'all' }, TAGGER).jobs.length, 6)
  const e = selectFields(entities, existing, { kind: 'entry', slugs: ['b', 'zz'] }, TAGGER)
  assert.deepEqual(e.jobs.map((j) => j.field), ['name', 'alias:0', 'summary', 'attr:role'])
  assert.deepEqual(e.unknownSlugs, ['zz'])
  assert.deepEqual(e.scopeIds, [2])
})

test('chooseSample: owner-example entries first, then every ⌊count/n⌋-th id, deterministic', () => {
  const ids = Array.from({ length: 100 }, (_, i) => i + 1)
  const slugOf = new Map(ids.map((id) => [id, id === 57 ? 'record-19' : id === 90 ? 'character-36' : `e-${id}`]))
  const s = chooseSample(ids, slugOf, 5)
  assert.equal(s.length, 5)
  assert.ok(s.includes(57) && s.includes(90))
  assert.deepEqual(s, chooseSample([...ids].reverse(), slugOf, 5))
  assert.deepEqual(chooseSample([57], slugOf, 1), [57])
  assert.deepEqual(chooseSample([3, 4], slugOf, 10), [3, 4])
})
