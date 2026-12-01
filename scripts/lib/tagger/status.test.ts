import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sha256Hex } from '../../../src/lib/data/text'
import { encodeTokens } from '../../../src/lib/linking/codec'
import type { Sql } from '../script-db'
import { printStatus } from './report'
import { readStatus, toDate } from './write'

// Raw queries on openScriptDb()'s client return timestamptz as strings (drizzle's postgres-js driver turns the
// date parsers off), which made `npm run tag -- --status` crash in verification round 1.
const PG_TEXT = '2026-11-30 14:53:30.146574+00'

test('toDate normalises Date, postgres text and nullish values', () => {
  assert.equal(toDate(PG_TEXT)?.toISOString(), '2026-11-30T14:53:30.146Z')
  assert.equal(toDate('2026-11-30 14:53:30+05:30')?.toISOString(), '2026-11-30T09:23:30.000Z')
  const d = new Date('2026-01-02T03:04:05Z')
  assert.equal(toDate(d), d)
  assert.equal(toDate(null), null)
  assert.equal(toDate(undefined), null)
  assert.equal(toDate('not a date'), null)
})

/** A fake script connection answering readStatus's queries; timestamps come back as strings like the real one. */
function fakeSql(): Sql {
  const body = 'Тор е тук.'
  const tokens = encodeTokens(['Тор', 'е', 'тук'], [
    { upos: 'PROPN', lemma: 'тор', participle: false }, { upos: 'AUX', lemma: 'съм', participle: false },
    { upos: 'ADV', lemma: 'тук', participle: false },
  ])
  const tx = (strings: TemplateStringsArray) => {
    const q = strings.join('?')
    if (q.includes('FROM public.entities')) {
      return Promise.resolve([{ id: 1, slug: 'item', name: 'Тор', aliases: [], summary: '', body, attributes: {} }])
    }
    if (q.includes('SELECT entity_id, field, text_hash')) {
      return Promise.resolve([{ entity_id: 1, field: 'body', text_hash: sha256Hex(body), tagger: 't/tok-1', lang: 'bg', tokens, tagged_at: PG_TEXT }])
    }
    if (q.includes('GROUP BY lang, kind')) return Promise.resolve([{ lang: '*', kind: 'meta', rows: 1 }])
    if (q.includes('SELECT built_at')) return Promise.resolve([{ built_at: PG_TEXT }])
    return Promise.resolve([{ rows: 1, md5: 'abc' }])
  }
  const sql = { begin: (_mode: string, fn: (t: typeof tx) => unknown) => fn(tx) }
  return sql as unknown as Sql
}

test('--status reads string timestamps and prints the build time and both checksums', async () => {
  const status = await readStatus(fakeSql())
  assert.ok(status.metaBuiltAt instanceof Date)
  const lines: string[] = []
  printStatus(status, (l) => lines.push(l))
  assert.ok(lines.includes('Lexicon built at: 2026-11-30T14:53:30.146Z'), lines.join('\n'))
  assert.ok(lines.some((l) => l.startsWith('Checksum entity_text_tags: 1 rows, md5 abc')))
  assert.ok(lines.some((l) => l.startsWith('Checksum tag_lexicon (without meta): 1 rows')))
  assert.match(lines[0] ?? '', /fresh 1, stale 0, missing 1/u)
})
