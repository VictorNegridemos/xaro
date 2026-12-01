import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { TagDeps, TagOptions, TagReport } from './tagger/run-tagging'
import { TaggerUnavailableError } from './tagger/run-tagging'
import { tagAfterImport, type ImportTaggingDeps } from './import-tagging'
import type { Sql } from './script-db'

const fakeSql = { fake: true } as unknown as Sql

const REPORT: TagReport = {
  dryRun: false, tagger: 'stanza-test/tok-1', fieldsSelected: 3, fieldsTagged: 3, wordTokens: 42,
  inserted: 3, updated: 0, unchanged: 0, deleted: 0, skippedEdited: 0, lexiconRows: 10,
  lexiconSkippedTerms: 0, lexiconExcludedStale: 0,
  timings: { loadMs: 1, tagMs: 1, writeMs: 1, lexiconMs: 1, totalMs: 4 },
}

function harness(behaviour: 'ok' | 'missing' | 'error') {
  const lines: string[] = []
  const calls: { options: TagOptions; deps: TagDeps }[] = []
  const deps: ImportTaggingDeps = {
    sql: fakeSql,
    log: (line) => lines.push(line),
    runTagging: async (options, tagDeps) => {
      calls.push({ options, deps: tagDeps })
      if (behaviour === 'missing') throw new TaggerUnavailableError()
      if (behaviour === 'error') throw new Error('connect failed postgres://user:secret@host/db')
      return REPORT
    },
  }
  return { lines, calls, deps }
}

const written = { created: 2, updated: 1 }

test('tagger present: runs --changed, not dry, on the same connection', async () => {
  const h = harness('ok')
  const outcome = await tagAfterImport({ dryRun: false, noTag: false, totals: written }, h.deps)
  assert.deepEqual(outcome, { kind: 'tagged', report: REPORT })
  assert.equal(h.calls.length, 1)
  assert.deepEqual(h.calls[0]?.options.scope, { kind: 'changed' })
  assert.equal(h.calls[0]?.options.dryRun, false)
  assert.equal(h.calls[0]?.deps.sql, fakeSql)
  assert.ok(!h.lines.some((line) => line.startsWith('WARNING')))
})

test('tagger missing: warning, no throw', async () => {
  const h = harness('missing')
  const outcome = await tagAfterImport({ dryRun: false, noTag: false, totals: written }, h.deps)
  assert.deepEqual(outcome, { kind: 'unavailable' })
  const warning = h.lines.find((line) => line.startsWith('WARNING'))
  assert.ok(warning?.includes('tagger not installed'))
  assert.ok(warning?.includes('tools/tagger/setup.ps1'))
  assert.ok(warning?.includes('The import is saved'))
  assert.ok(warning?.includes('"npm run tag" (tags the changed fields)'))
})

test('other tagging error: warning with a safe message, no throw', async () => {
  const h = harness('error')
  const outcome = await tagAfterImport({ dryRun: false, noTag: false, totals: { created: 0, updated: 1 } }, h.deps)
  assert.equal(outcome.kind, 'failed')
  const warning = h.lines.find((line) => line.startsWith('WARNING'))
  assert.ok(warning?.includes('word tagging failed'))
  assert.ok(!warning?.includes('secret'), 'connection string masked')
})

test('--no-tag: tagger not called, hint printed', async () => {
  const h = harness('ok')
  const outcome = await tagAfterImport({ dryRun: false, noTag: true, totals: written }, h.deps)
  assert.deepEqual(outcome, { kind: 'skipped', reason: 'no-tag' })
  assert.equal(h.calls.length, 0)
  assert.ok(h.lines.some((line) => line.includes('--no-tag')))
})

test('dry run or nothing written: tagger not called, nothing printed', async () => {
  const h = harness('ok')
  assert.deepEqual(await tagAfterImport({ dryRun: true, noTag: false, totals: written }, h.deps), { kind: 'skipped', reason: 'dry-run' })
  assert.deepEqual(await tagAfterImport({ dryRun: false, noTag: false, totals: { created: 0, updated: 0 } }, h.deps),
    { kind: 'skipped', reason: 'nothing-written' })
  assert.equal(h.calls.length, 0)
  assert.deepEqual(h.lines, [])
})
