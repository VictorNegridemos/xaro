// SQL shape of the word-links queries (no database: drizzle.mock).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drizzle } from 'drizzle-orm/postgres-js'
import { PgDialect } from 'drizzle-orm/pg-core'
import * as schema from '../db/schema'
import { entryTagsQuery, fingerprintQuery, lexiconQuery, nameEntitiesQuery, nameTagsQuery } from './word-links'

const db = drizzle.mock({ schema })

test('fingerprint: count + max(updated_at) of entities and the lexicon build time, one statement', () => {
  const q = new PgDialect().sqlToQuery(fingerprintQuery())
  assert.match(q.sql, /count\(\*\) FROM public\.entities/)
  assert.match(q.sql, /max\(updated_at\) FROM public\.entities/)
  assert.match(q.sql, /built_at FROM public\.tag_lexicon WHERE lang = '\*' AND kind = 'meta' AND term = 'build'/)
  assert.deepEqual(q.params, [])
})

test('name sources read only id, slug, name, aliases and name/alias tag rows', () => {
  const names = nameEntitiesQuery(db).toSQL()
  assert.match(names.sql, /^select "id", "slug", "name", "aliases" from "entities" order by "entities"\."id" asc$/)
  assert.doesNotMatch(names.sql, /search_vector/)
  const tags = nameTagsQuery(db).toSQL()
  assert.match(tags.sql, /from "entity_text_tags" where \("entity_text_tags"\."field" = \$1 or "entity_text_tags"\."field" like \$2\)/)
  assert.deepEqual(tags.params, ['name', 'alias:%'])
})

test('lexicon and entry tags', () => {
  assert.match(lexiconQuery(db).toSQL().sql, /from "tag_lexicon"$/)
  const entry = entryTagsQuery(42, db).toSQL()
  assert.match(entry.sql, /from "entity_text_tags" where "entity_text_tags"\."entity_id" = \$1$/)
  assert.deepEqual(entry.params, [42])
})
