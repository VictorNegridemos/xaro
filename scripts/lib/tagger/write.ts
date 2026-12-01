// SQL side of `npm run tag` (plan §2.5 steps 1 and 4): reads, the one write transaction (upserts, orphan
// deletes, lexicon replace) and the read-only --status figures. Only entity_text_tags and tag_lexicon are
// written; entities is only read.
import { performance } from 'node:perf_hooks'
import { buildLexicon, type BuildLexiconResult, type LexiconSourceField } from '../../../src/lib/linking/lexicon'
import { isTextField } from '../../../src/lib/linking/fields'
import { validateStoredTokens } from '../../../src/lib/linking/codec'
import type { EntityTextTagRow, FieldLang, StoredTokensV1 } from '../../../src/lib/linking/types'
import type { Sql, TxSql } from '../script-db'
import { currentFields, rowKey, type EntitySource } from './select'

export const UPSERT_BATCH = 200
export const LEXICON_BATCH = 1000

/** A row produced by this run. */
export interface NewTagRow {
  entityId: number
  field: string
  textHash: string
  tagger: string
  lang: FieldLang
  tokens: StoredTokensV1
}

export interface Snapshot {
  entities: EntitySource[]
  rows: EntityTextTagRow[]
}

export interface WriteResult {
  inserted: number
  updated: number
  unchanged: number
  deleted: number
  skippedEdited: number
  lexicon: BuildLexiconResult
  lexiconMs: number
}

/** Storage used by runTagging; the SQL implementation below, fakes in tests. */
export interface TagStore {
  /** Entities and all stored rows. `readOnly` → inside a READ ONLY transaction (dry run). */
  readSnapshot(readOnly: boolean): Promise<Snapshot>
  /** Step 4 in one transaction. Never called by a dry run. */
  writeRun(rows: readonly NewTagRow[], currentTagger: string): Promise<WriteResult>
}

type Db = Sql | TxSql

async function readEntities(db: Db): Promise<EntitySource[]> {
  const rows = await db<Array<{ id: number; slug: string; name: string; aliases: string[] | null; summary: string | null; body: string | null; attributes: unknown }>>`
    SELECT id, slug, name, aliases, summary, body, attributes FROM public.entities ORDER BY id`
  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    aliases: r.aliases ?? [],
    summary: r.summary ?? '',
    body: r.body ?? '',
    attributes: typeof r.attributes === 'object' && r.attributes !== null && !Array.isArray(r.attributes) ? (r.attributes as Record<string, unknown>) : {},
  }))
}

/**
 * A `timestamptz` read by a raw query. openScriptDb() wraps the client with drizzle(sql), and drizzle's postgres-js
 * driver replaces the client's date/time parsers with the identity, so raw queries return `'2026-11-30
 * 14:53:30.146574+00'` strings, not Dates. Normalises both shapes; null for null/undefined or an unparsable value.
 */
export function toDate(value: Date | string | null | undefined): Date | null {
  if (value === null || value === undefined) return null
  const d = value instanceof Date ? value : new Date(String(value).trim().replace(' ', 'T').replace(/([+-]\d\d)$/u, '$1:00'))
  return Number.isNaN(d.getTime()) ? null : d
}

async function readRows(db: Db): Promise<EntityTextTagRow[]> {
  const rows = await db<Array<{ entity_id: number; field: string; text_hash: string; tagger: string; lang: FieldLang; tokens: unknown; tagged_at: Date | string | null }>>`
    SELECT entity_id, field, text_hash, tagger, lang, tokens, tagged_at FROM public.entity_text_tags ORDER BY entity_id, field`
  const out: EntityTextTagRow[] = []
  for (const r of rows) {
    const tokens = validateStoredTokens(r.tokens)
    // An invalid tokens object is kept with an impossible shape so it never counts as fresh/unchanged.
    out.push({
      entityId: r.entity_id, field: r.field, textHash: r.text_hash, tagger: r.tagger, lang: r.lang,
      tokens: tokens ?? ({ v: 1, k: -1, n: -1, u: '', l: [], p: [] } as unknown as StoredTokensV1), taggedAt: toDate(r.tagged_at) ?? undefined,
    })
  }
  return out
}

/** Lexicon sources: text fields whose row carries the current tagger, with the field's CURRENT text. */
export function lexiconSources(
  entities: readonly EntitySource[],
  rows: ReadonlyArray<Pick<EntityTextTagRow, 'entityId' | 'field' | 'tagger' | 'tokens'>>,
  currentTagger: string,
): LexiconSourceField[] {
  const text = new Map(currentFields(entities).map((f) => [rowKey(f.entityId, f.field), f.text]))
  const out: LexiconSourceField[] = []
  for (const r of rows) {
    if (r.tagger !== currentTagger || !isTextField(r.field)) continue
    const t = text.get(rowKey(r.entityId, r.field))
    if (t === undefined) continue
    out.push({ entityId: r.entityId, field: r.field, text: t, tokens: r.tokens })
  }
  return out.sort((a, b) => a.entityId - b.entityId || (a.field < b.field ? -1 : a.field > b.field ? 1 : 0))
}

async function writeInTx(tx: TxSql, rows: readonly NewTagRow[], currentTagger: string): Promise<WriteResult> {
  // a. Re-read the live texts; a field edited while tagging stays stale.
  const entities = await readEntities(tx)
  const live = new Map(currentFields(entities).map((f) => [rowKey(f.entityId, f.field), f.hash]))
  const fresh = rows.filter((r) => live.get(rowKey(r.entityId, r.field)) === r.textHash)
  const skippedEdited = rows.length - fresh.length

  // b. Upserts; identical rows are not rewritten.
  let inserted = 0
  let updated = 0
  for (let i = 0; i < fresh.length; i += UPSERT_BATCH) {
    const batch = fresh.slice(i, i + UPSERT_BATCH).map((r) => ({
      entity_id: r.entityId, field: r.field, text_hash: r.textHash, tagger: r.tagger, lang: r.lang, tokens: r.tokens,
    }))
    const res = await tx<Array<{ inserted: boolean }>>`
      INSERT INTO public.entity_text_tags AS t (entity_id, field, text_hash, tagger, lang, tokens)
      SELECT x.entity_id, x.field, x.text_hash, x.tagger, x.lang, x.tokens
      FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb)
        AS x(entity_id integer, field text, text_hash text, tagger text, lang text, tokens jsonb)
      ON CONFLICT (entity_id, field) DO UPDATE SET
        text_hash = EXCLUDED.text_hash, tagger = EXCLUDED.tagger, lang = EXCLUDED.lang, tokens = EXCLUDED.tokens,
        tagged_at = now()
      WHERE t.text_hash IS DISTINCT FROM EXCLUDED.text_hash
         OR t.tagger IS DISTINCT FROM EXCLUDED.tagger
         OR t.lang IS DISTINCT FROM EXCLUDED.lang
         OR t.tokens IS DISTINCT FROM EXCLUDED.tokens
      RETURNING (xmax = 0) AS inserted`
    for (const r of res) {
      if (r.inserted) inserted += 1
      else updated += 1
    }
  }
  const unchanged = fresh.length - inserted - updated

  // c. Orphans (field no longer exists).
  const keys = await tx<Array<{ entity_id: number; field: string }>>`SELECT entity_id, field FROM public.entity_text_tags`
  const liveKeys = new Set(live.keys())
  const orphans = keys.filter((k) => !liveKeys.has(rowKey(k.entity_id, k.field)))
  let deleted = 0
  if (orphans.length > 0) {
    const res = await tx`
      DELETE FROM public.entity_text_tags t
      USING jsonb_to_recordset(${JSON.stringify(orphans)}::jsonb) AS d(entity_id integer, field text)
      WHERE t.entity_id = d.entity_id AND t.field = d.field`
    deleted = res.count
  }

  // d. Lexicon from all current-tagger text rows (fresh, and stale whose n still matches).
  const stored = await readRows(tx)
  const started = performance.now()
  const lexicon = buildLexicon(lexiconSources(entities, stored, currentTagger), entities)
  const lexiconMs = performance.now() - started
  await tx`DELETE FROM public.tag_lexicon`
  for (let i = 0; i < lexicon.rows.length; i += LEXICON_BATCH) {
    const batch = lexicon.rows.slice(i, i + LEXICON_BATCH).map((r) => ({
      lang: r.lang, kind: r.kind, term: r.term, upos: r.upos, lemma: r.lemma, n_tokens: r.nTokens,
      n_entries: r.nEntries, verb_seen: r.verbSeen, lower_seen: r.lowerSeen, participle: r.participle,
    }))
    await tx`
      INSERT INTO public.tag_lexicon (lang, kind, term, upos, lemma, n_tokens, n_entries, verb_seen, lower_seen, participle)
      SELECT x.lang, x.kind, x.term, x.upos, x.lemma, x.n_tokens, x.n_entries, x.verb_seen, x.lower_seen, x.participle
      FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb)
        AS x(lang text, kind text, term text, upos text, lemma text, n_tokens integer, n_entries integer,
             verb_seen boolean, lower_seen boolean, participle boolean)`
  }
  return { inserted, updated, unchanged, deleted, skippedEdited, lexicon, lexiconMs }
}

export function createSqlTagStore(sql: Sql): TagStore {
  return {
    async readSnapshot(readOnly) {
      if (!readOnly) return { entities: await readEntities(sql), rows: await readRows(sql) }
      return sql.begin('read only', async (tx) => ({ entities: await readEntities(tx), rows: await readRows(tx) }))
    },
    async writeRun(rows, currentTagger) {
      return sql.begin((tx) => writeInTx(tx, rows, currentTagger))
    },
  }
}

// ------------------------------------------------------------------------------------------------------------
// --status (read-only)

export interface TagStatus {
  fields: number
  fresh: number
  stale: number
  missing: number
  orphan: number
  invalid: number
  taggers: Array<{ tagger: string; rows: number }>
  lexicon: Array<{ lang: string; kind: string; rows: number }>
  metaBuiltAt: Date | null
  tagsChecksum: { rows: number; md5: string }
  lexiconChecksum: { rows: number; md5: string }
}

export async function readStatus(sql: Sql): Promise<TagStatus> {
  return sql.begin('read only', async (tx) => {
    const entities = await readEntities(tx)
    const rows = await readRows(tx)
    const fields = currentFields(entities)
    const stored = new Map(rows.map((r) => [rowKey(r.entityId, r.field), r]))
    const live = new Set(fields.map((f) => rowKey(f.entityId, f.field)))
    let fresh = 0
    let stale = 0
    let missing = 0
    for (const f of fields) {
      const r = stored.get(rowKey(f.entityId, f.field))
      if (!r) missing += 1
      else if (r.textHash === f.hash) fresh += 1
      else stale += 1
    }
    const orphan = rows.filter((r) => !live.has(rowKey(r.entityId, r.field))).length
    const invalid = rows.filter((r) => r.tokens.k < 0).length
    const taggerCounts = new Map<string, number>()
    for (const r of rows) taggerCounts.set(r.tagger, (taggerCounts.get(r.tagger) ?? 0) + 1)

    const lexicon = await tx<Array<{ lang: string; kind: string; rows: number }>>`
      SELECT lang, kind, count(*)::int AS rows FROM public.tag_lexicon GROUP BY lang, kind ORDER BY lang, kind`
    const [meta] = await tx<Array<{ built_at: Date | string | null }>>`
      SELECT built_at FROM public.tag_lexicon WHERE lang = '*' AND kind = 'meta' AND term = 'build'`
    const [tags] = await tx<Array<{ rows: number; md5: string }>>`
      SELECT count(*)::int AS rows,
             md5(coalesce(string_agg(entity_id || '|' || field || '|' || text_hash || '|' || tagger || '|' || lang || '|' || tokens::text,
                                     E'\n' ORDER BY entity_id, field), '')) AS md5
      FROM public.entity_text_tags`
    const [lex] = await tx<Array<{ rows: number; md5: string }>>`
      SELECT count(*)::int AS rows,
             md5(coalesce(string_agg(lang || '|' || kind || '|' || term || '|' || coalesce(upos, '') || '|' || coalesce(lemma, '') || '|' ||
                                     n_tokens || '|' || n_entries || '|' || verb_seen || '|' || lower_seen || '|' || participle,
                                     E'\n' ORDER BY lang, kind, term), '')) AS md5
      FROM public.tag_lexicon WHERE kind <> 'meta'`
    return {
      fields: fields.length, fresh, stale, missing, orphan, invalid,
      taggers: [...taggerCounts].map(([tagger, n]) => ({ tagger, rows: n })).sort((a, b) => b.rows - a.rows),
      lexicon: [...lexicon],
      metaBuiltAt: toDate(meta?.built_at),
      tagsChecksum: { rows: tags?.rows ?? 0, md5: tags?.md5 ?? '' },
      lexiconChecksum: { rows: lex?.rows ?? 0, md5: lex?.md5 ?? '' },
    }
  })
}
