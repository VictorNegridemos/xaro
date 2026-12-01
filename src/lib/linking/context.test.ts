import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sha256Hex } from '../data/text'
import { createLinkingCache, type LinkingLoaders } from './context'
import { OWNER_EXAMPLE_LEXICON_ROWS, ownerExampleTags } from './fixtures/predicted'
import { OWNER_EXAMPLE_TEXT } from './fixtures/owner-example'
import { TEST_ENTITIES, idOf } from './fixtures/test-entities'
import type { EntityTextTagRow } from './types'

const self = idOf('record-19')
const entity = { id: self, summary: 'Срещат Алаби.', body: OWNER_EXAMPLE_TEXT, attributes: { status: 'Алаби е тук', note: '' } }
const bodyRow: EntityTextTagRow = { entityId: self, field: 'body', textHash: sha256Hex(OWNER_EXAMPLE_TEXT), tagger: 't', lang: 'bg', tokens: ownerExampleTags() }

function loaders(overrides: Partial<LinkingLoaders> = {}) {
  const calls = { fingerprint: 0, load: 0, entryTags: 0 }
  const logged: string[] = []
  let fp = 'fp-1'
  const l: LinkingLoaders = {
    fingerprint: async () => { calls.fingerprint += 1; return fp },
    load: async () => { calls.load += 1; return { entities: [...TEST_ENTITIES], tags: [], lexiconRows: [...OWNER_EXAMPLE_LEXICON_ROWS] } },
    entryTags: async () => { calls.entryTags += 1; return [bodyRow] },
    logError: (m) => { logged.push(m) },
    ...overrides,
  }
  return { l, calls, logged, setFp: (v: string) => { fp = v } }
}

test('the index and lexicon are cached per fingerprint and reloaded when it changes', async () => {
  const { l, calls, setFp } = loaders()
  const cache = createLinkingCache(l)
  const [a, b] = await Promise.all([cache.getContext(), cache.getContext()])
  assert.equal(a, b) // one in-flight load, no stampede
  assert.equal(calls.load, 1)
  await cache.getContext()
  assert.equal(calls.load, 1)
  assert.equal(calls.fingerprint, 3) // every request checks the fingerprint
  setFp('fp-2')
  const c = await cache.getContext()
  assert.equal(calls.load, 2)
  assert.notEqual(c, a)
})

test('a rejected load is not cached: the next request retries', async () => {
  let fail = true
  const { l, calls } = loaders()
  const base = l.load
  const cache = createLinkingCache({ ...l, load: async () => { calls.load += 1; if (fail) throw new Error('boom'); return base() } })
  await assert.rejects(cache.getContext(), /boom/)
  fail = false
  const ctx = await cache.getContext()
  assert.ok(ctx.index.forms.length > 0)
  assert.ok(calls.load >= 2)
  const r = await cache.loadContext()
  assert.ok(!(r instanceof Error))
})

test('getEntryLinks: fresh tags used per field, stale/missing fields fall back', async () => {
  const { l } = loaders()
  const cache = createLinkingCache(l)
  const links = await cache.getEntryLinks(entity)
  assert.equal(links.body.map((s) => s.t).join(''), OWNER_EXAMPLE_TEXT)
  assert.ok(links.body.some((s) => s.kind === 'search' && s.t === 'Сигналът'))
  assert.ok(!links.body.some((s) => s.kind !== 'plain' && s.t === 'Утробата')) // lemma DF 2 (owner decision 20)
  assert.ok(links.summary.some((s) => s.kind === 'entry' && s.t === 'Алаби'))
  assert.deepEqual(Object.keys(links.attributes).sort(), ['note', 'status'])
  assert.equal(links.usedFallback, true) // summary and status have no rows
  const onlyBody = await cache.getEntryLinks({ ...entity, summary: '', attributes: {} })
  assert.equal(onlyBody.usedFallback, false)
  const edited = await cache.getEntryLinks({ ...entity, summary: '', attributes: {}, body: `${OWNER_EXAMPLE_TEXT} ` })
  assert.equal(edited.usedFallback, true) // hash differs → fallback
})

test('linking failure → all-plain segments, logged, never thrown', async () => {
  for (const broken of [
    { fingerprint: async () => { throw new Error('connect failed postgres://user:secret@host/db') } },
    { entryTags: async () => { throw new Error('tags failed') } },
  ] as Array<Partial<LinkingLoaders>>) {
    const { l, logged } = loaders(broken)
    const cache = createLinkingCache(l)
    const links = await cache.getEntryLinks(entity)
    assert.deepEqual(links.body, [{ t: OWNER_EXAMPLE_TEXT, kind: 'plain' }])
    assert.deepEqual(links.attributes.status, [{ t: 'Алаби е тук', kind: 'plain' }])
    assert.deepEqual(links.attributes.note, [])
    assert.equal(links.usedFallback, true)
    assert.equal(logged.length, 1)
    assert.ok(!logged[0]?.includes('secret'))
  }
  const { l } = loaders()
  const cache = createLinkingCache(l)
  const links = await cache.getEntryLinks(entity, new Error('context failed'))
  assert.deepEqual(links.summary, [{ t: 'Срещат Алаби.', kind: 'plain' }])
})

test('decision 41: tag rows by slug are used as given (no second query), other entities\' rows ignored, errors → plain', async () => {
  const { l, calls, logged } = loaders()
  const cache = createLinkingCache({ ...l, entryTagsBySlug: async (slug) => (slug === 'record-19' ? [bodyRow, { ...bodyRow, entityId: self + 1 }] : []) })
  const tags = await cache.loadEntryTags('record-19')
  assert.ok(!(tags instanceof Error))
  const links = await cache.getEntryLinks(entity, await cache.loadContext(), tags)
  assert.equal(calls.entryTags, 0)
  assert.ok(links.body.some((s) => s.kind === 'search' && s.t === 'Сигналът'))
  const failing = createLinkingCache({ ...l, entryTagsBySlug: async () => { throw new Error('tags by slug failed') } })
  const err = await failing.loadEntryTags('record-19')
  assert.ok(err instanceof Error)
  const plain = await failing.getEntryLinks({ ...entity, summary: 'x' }, await failing.loadContext(), err)
  assert.deepEqual(plain.body, [{ t: OWNER_EXAMPLE_TEXT, kind: 'plain' }])
  assert.equal(logged.length, 1)
})

test('decision 41: rendered links are cached per fingerprint, entity text and tag rows', async () => {
  const { l, calls, setFp } = loaders()
  const cache = createLinkingCache(l)
  const fresh = { ...entity, summary: '', attributes: {} } // body only, with a fresh row: no fallback
  const a = await cache.getEntryLinks(fresh)
  const b = await cache.getEntryLinks(fresh)
  assert.equal(a.usedFallback, false)
  assert.equal(a, b)
  const edited = await cache.getEntryLinks({ ...fresh, summary: 'Срещат Алаби отново.' })
  assert.notEqual(edited, a)
  setFp('fp-2')
  const reloaded = await cache.getEntryLinks(fresh)
  assert.notEqual(reloaded, a)
  assert.deepEqual(reloaded, a)
  assert.equal(calls.load, 2)
  const off = createLinkingCache({ ...l, linksCacheSize: 0 })
  assert.notEqual(await off.getEntryLinks(fresh), await off.getEntryLinks(fresh))
})

test('verification round 3 M1: links from other tag rows or from the fallback are not served from the cache', async () => {
  const { l } = loaders()
  const cache = createLinkingCache(l)
  const ctx = await cache.loadContext()
  const fresh = { ...entity, summary: '', attributes: {} }
  // Rows read before a tag run (old hash: the body falls back) under the fingerprint read after it.
  const staleRow = { ...bodyRow, textHash: sha256Hex('older text') }
  const old = await cache.getEntryLinks(fresh, ctx, [staleRow])
  assert.equal(old.usedFallback, true)
  assert.notEqual(await cache.getEntryLinks(fresh, ctx, [staleRow]), old) // fallback results are not cached
  const now = await cache.getEntryLinks(fresh, ctx, [bodyRow])
  assert.equal(now.usedFallback, false) // the fresh rows are used, not a cached fallback rendering
  assert.equal(await cache.getEntryLinks(fresh, ctx, [bodyRow]), now)
  const retagged = await cache.getEntryLinks(fresh, ctx, [{ ...bodyRow, tagger: 't2' }])
  assert.notEqual(retagged, now) // another tagger: another key
})
