// Read-only data access of the word linker (plan §3.8). Server and tsx scripts only (uses getDb); never import
// from a 'use client' file (repo guard). Every function takes an optional db/tx as its last argument.
import { asc, eq, like, or, sql } from 'drizzle-orm'
import { getDb, type DbOrTx } from '../db/client'
import { entities, entityTextTags, tagLexicon } from '../db/schema'
import { isUpos } from '../linking/codec'
import type { EntityTextTagRow, FieldLang, LexiconKind, LexiconLang, LexiconRow, NameSourceEntity } from '../linking/types'

/** One statement: entity count, last entity update, lexicon build time (plan §3.8). */
export const fingerprintQuery = () => sql`SELECT
  (SELECT count(*) FROM public.entities)::int AS n,
  (SELECT max(updated_at) FROM public.entities) AS u,
  (SELECT built_at FROM public.tag_lexicon WHERE lang = '*' AND kind = 'meta' AND term = 'build') AS b`

const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : v === null || v === undefined ? '-' : String(v))

/** Changes on every entity create/update/delete and on every tag run. */
export async function getLinkingFingerprint(db: DbOrTx = getDb()): Promise<string> {
  const rows = (await db.execute(fingerprintQuery())) as unknown as Array<{ n: unknown; u: unknown; b: unknown }>
  const row = rows[0]
  return `${iso(row?.n)}|${iso(row?.u)}|${iso(row?.b)}`
}

const tagColumns = {
  entityId: entityTextTags.entityId,
  field: entityTextTags.field,
  textHash: entityTextTags.textHash,
  tagger: entityTextTags.tagger,
  lang: entityTextTags.lang,
  tokens: entityTextTags.tokens,
} as const

type RawTagRow = { entityId: number; field: string; textHash: string; tagger: string; lang: string; tokens: unknown }
const toTagRow = (r: RawTagRow): EntityTextTagRow => ({ ...r, lang: r.lang as FieldLang, tokens: r.tokens as EntityTextTagRow['tokens'] })

export const nameEntitiesQuery = (db: DbOrTx) => db
  .select({ id: entities.id, slug: entities.slug, name: entities.name, aliases: entities.aliases })
  .from(entities).orderBy(asc(entities.id))

export const nameTagsQuery = (db: DbOrTx) => db
  .select(tagColumns).from(entityTextTags)
  .where(or(eq(entityTextTags.field, 'name'), like(entityTextTags.field, 'alias:%')))

/** Names and aliases of every entity plus their stored `name` / `alias:i` tag rows. */
export async function listNameSources(db: DbOrTx = getDb()): Promise<{ entities: NameSourceEntity[]; tags: EntityTextTagRow[] }> {
  const [rows, tags] = await Promise.all([nameEntitiesQuery(db), nameTagsQuery(db)])
  return { entities: rows, tags: tags.map(toTagRow) }
}

export const lexiconQuery = (db: DbOrTx) => db.select({
  lang: tagLexicon.lang, kind: tagLexicon.kind, term: tagLexicon.term, upos: tagLexicon.upos, lemma: tagLexicon.lemma,
  nTokens: tagLexicon.nTokens, nEntries: tagLexicon.nEntries, verbSeen: tagLexicon.verbSeen,
  lowerSeen: tagLexicon.lowerSeen, participle: tagLexicon.participle, builtAt: tagLexicon.builtAt,
}).from(tagLexicon)

/** Every `tag_lexicon` row (≈15k). */
export async function loadLexicon(db: DbOrTx = getDb()): Promise<LexiconRow[]> {
  const rows = await lexiconQuery(db)
  return rows.map((r) => ({
    ...r,
    lang: r.lang as LexiconLang,
    kind: r.kind as LexiconKind,
    upos: isUpos(r.upos) ? r.upos : null,
  }))
}

export const entryTagsQuery = (entityId: number, db: DbOrTx) => db
  .select(tagColumns).from(entityTextTags).where(eq(entityTextTags.entityId, entityId))

/** Stored tag rows of one entity (all fields). */
export async function getEntryTags(entityId: number, db: DbOrTx = getDb()): Promise<EntityTextTagRow[]> {
  return (await entryTagsQuery(entityId, db)).map(toTagRow)
}

export const entryTagsBySlugQuery = (slug: string, db: DbOrTx) => db
  .select(tagColumns).from(entityTextTags)
  .innerJoin(entities, eq(entities.id, entityTextTags.entityId))
  .where(eq(entities.slug, slug))

/** Stored tag rows of one entity by its slug: one query that needs no entity id, so it runs beside the entity query. */
export async function getEntryTagsBySlug(slug: string, db: DbOrTx = getDb()): Promise<EntityTextTagRow[]> {
  return (await entryTagsBySlugQuery(slug, db)).map(toTagRow)
}
