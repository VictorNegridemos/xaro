import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { DbOrTx } from '../db/client'
import { enqueueImportSource } from '../data/imports'
import { HIDDEN_SOURCE_NAME, storedSourceName } from './source-name'

test('storedSourceName: ordinary names become "unknown"; zz-verify names are kept (case-sensitive)', () => {
  assert.equal(HIDDEN_SOURCE_NAME, 'unknown')
  for (const name of ['a.txt', 'C:/x/log.txt', 'C:\\x\\campaign log.txt', '', 'ZZ-VERIFY-a.txt', 'x-zz-verify-a.txt']) {
    assert.equal(storedSourceName(name), 'unknown', name)
  }
  assert.equal(storedSourceName('zz-verify-a.txt'), 'zz-verify-a.txt')
})

/** A fake Drizzle db that records the values of the insert and returns them as the inserted row. */
function captureDb(): { db: DbOrTx; inserted: Array<Record<string, unknown>> } {
  const inserted: Array<Record<string, unknown>> = []
  const db = {
    insert: () => ({
      values: (v: Record<string, unknown>) => {
        inserted.push(v)
        return {
          onConflictDoNothing: () => ({
            returning: async () => [{
              id: 1, filename: v.filename, contentHash: v.contentHash, byteSize: v.byteSize, origin: v.origin, status: 'pending',
              error: null, result: null, attempts: 0, createdAt: new Date(0), startedAt: null, processedAt: null,
            }],
          }),
        }
      },
    }),
  }
  return { db: db as unknown as DbOrTx, inserted }
}

test('enqueueImportSource stores "unknown" for ordinary names and keeps zz-verify names', async () => {
  for (const [filename, origin, stored] of [
    ['campaign log.txt', 'upload', 'unknown'],
    ['C:/Users/x/notes.txt', 'cli', 'unknown'],
    ['zz-verify-a.txt', 'upload', 'zz-verify-a.txt'],
  ] as const) {
    const { db, inserted } = captureDb()
    const { source, created } = await enqueueImportSource({ filename, content: 'Текст.\r\n', origin }, db)
    assert.equal(created, true)
    assert.equal(inserted[0]?.filename, stored, filename)
    assert.equal(source.filename, stored)
    assert.equal(inserted[0]?.content, 'Текст.\n') // the content itself is stored unchanged (newlines normalised)
  }
})
