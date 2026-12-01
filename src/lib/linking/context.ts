// Server-side linking context (plan §3.8): a module-level cache of the name index and lexicon, keyed by a cheap
// fingerprint query, and getEntryLinks. Imported only by src/app/entry/[slug]/page.tsx (never by a 'use client'
// file: repo guard). Linking never breaks a page: any error renders the entry as plain text.
import { sha256Hex } from '../data/text'
import {
  getEntryTags, getEntryTagsBySlug, getLinkingFingerprint, listNameSources, loadLexicon,
} from '../data/word-links'
import { toLexicon, validateStoredTokens } from './codec'
import { linkText, plainSegments, type EntryLinks } from './link'
import { buildNameIndex } from './name-index'
import type { EntityTextTagRow, Lexicon, LexiconRow, NameIndex, NameSourceEntity, Segment } from './types'

export type { EntryLinks } from './link'

export interface LinkingData {
  fingerprint: string
  index: NameIndex
  lexicon: Lexicon
}

export interface LinkingLoaders {
  fingerprint: () => Promise<string>
  load: () => Promise<{ entities: NameSourceEntity[]; tags: EntityTextTagRow[]; lexiconRows: LexiconRow[] }>
  entryTags: (entityId: number) => Promise<EntityTextTagRow[]>
  /** The same rows by slug, so the page can start the query in parallel with the entity query (decision 41). */
  entryTagsBySlug?: (slug: string) => Promise<EntityTextTagRow[]>
  logError?: (message: string) => void
  /** Rendered links kept per fingerprint + entity text (default 200 entries; 0 = no cache). */
  linksCacheSize?: number
}

export interface LinkedEntity {
  id: number
  summary: string
  body: string
  attributes: Readonly<Record<string, string>>
}

function safeMessage(error: unknown): string {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  return text.replace(/postgres(?:ql)?:\/\/\S+/gi, '[database url hidden]')
}

/** All-plain links of an entity (linking failed). */
export function plainLinks(entity: LinkedEntity): EntryLinks {
  const attributes: Record<string, Segment[]> = {}
  for (const [key, value] of Object.entries(entity.attributes)) if (typeof value === 'string') attributes[key] = plainSegments(value)
  return { summary: plainSegments(entity.summary), body: plainSegments(entity.body), attributes, usedFallback: true }
}

export interface LinkingCache {
  /** Cached index + lexicon; reloads when the fingerprint changes. Rejects when loading fails (not cached). */
  getContext: () => Promise<LinkingData>
  /** Never rejects: resolves to the context or to the error. */
  loadContext: () => Promise<LinkingData | Error>
  /** Never rejects: resolves to the entry's stored tag rows or to the error (start it with the entity query). */
  loadEntryTags: (slug: string) => Promise<EntityTextTagRow[] | Error>
  /**
   * Never rejects: on any error the entry renders as plain text (logged). `tagRows`: the rows from loadEntryTags (by
   * slug); when omitted they are read by entity id.
   */
  getEntryLinks: (entity: LinkedEntity, context?: LinkingData | Error, tagRows?: EntityTextTagRow[] | Error) => Promise<EntryLinks>
}

const toError = (error: unknown): Error => (error instanceof Error ? error : new Error(String(error)))

export function createLinkingCache(loaders: LinkingLoaders): LinkingCache {
  let cached: LinkingData | null = null
  let inflight: { fingerprint: string; promise: Promise<LinkingData> } | null = null
  const log = loaders.logError ?? ((message: string) => console.error(message))
  const linksCacheSize = loaders.linksCacheSize ?? 200
  // Rendered links are a pure function of the context (fingerprint: entity count, last entity update, lexicon build
  // = every tag run), the entity's texts and its tag rows (written only by tag runs): cached per fingerprint + text +
  // the rows' field/text hash/tagger; results that used the fallback are not cached.
  const linksCache = new Map<string, EntryLinks>()

  async function getContext(): Promise<LinkingData> {
    const fingerprint = await loaders.fingerprint()
    if (cached && cached.fingerprint === fingerprint) return cached
    if (inflight && inflight.fingerprint === fingerprint) return inflight.promise
    const promise = (async () => {
      const data = await loaders.load()
      const lexicon = toLexicon(data.lexiconRows)
      const index = buildNameIndex({ entities: data.entities, tags: data.tags, lexicon })
      return { fingerprint, index, lexicon }
    })()
    const entry = { fingerprint, promise }
    inflight = entry
    promise.then(
      (data) => { if (inflight === entry) { cached = data; inflight = null } },
      () => { if (inflight === entry) inflight = null }, // a failed load is retried on the next request
    )
    return promise
  }

  async function loadContext(): Promise<LinkingData | Error> {
    try {
      return await getContext()
    } catch (error) {
      return toError(error)
    }
  }

  async function loadEntryTags(slug: string): Promise<EntityTextTagRow[] | Error> {
    try {
      return await (loaders.entryTagsBySlug ?? (async () => { throw new Error('entryTagsBySlug not configured') }))(slug)
    } catch (error) {
      return toError(error)
    }
  }

  async function getEntryLinks(entity: LinkedEntity, context?: LinkingData | Error, tagRows?: EntityTextTagRow[] | Error): Promise<EntryLinks> {
    try {
      // Without rows from loadEntryTags, read them by id in parallel with the context (errors are rethrown below).
      const byId = tagRows === undefined ? loaders.entryTags(entity.id).catch(toError) : null
      const ctx = await (context ?? getContext())
      if (ctx instanceof Error) throw ctx
      const loaded = tagRows ?? await (byId as Promise<EntityTextTagRow[] | Error>)
      if (loaded instanceof Error) throw loaded
      const rows = loaded.filter((row) => row.entityId === entity.id)
      // The key also covers the entity's tag rows (field, text hash, tagger): the fingerprint and the rows are read
      // in separate snapshots, so a tag run committing between them must not store links built from the old rows
      // under the new fingerprint (verification round 3, M1).
      const rowsKey = rows.map((row) => `${row.field}:${row.textHash}:${row.tagger}`).sort().join('|')
      const cacheKey = linksCacheSize > 0
        ? `${ctx.fingerprint}|${entity.id}|${sha256Hex(JSON.stringify([entity.summary, entity.body, entity.attributes, rowsKey]))}`
        : ''
      const hit = cacheKey ? linksCache.get(cacheKey) : undefined
      if (hit) {
        linksCache.delete(cacheKey)
        linksCache.set(cacheKey, hit)
        return hit
      }
      const byField = new Map(rows.map((row) => [row.field, row]))
      let usedFallback = false
      const link = (field: string, text: string): Segment[] => {
        const row = byField.get(field)
        const tags = row && row.textHash === sha256Hex(text) ? validateStoredTokens(row.tokens) : null
        const result = linkText({ text, tags, index: ctx.index, lexicon: ctx.lexicon, selfId: entity.id, attribute: field.startsWith('attr:') })
        if (result.usedFallback) usedFallback = true
        return result.segments
      }
      const attributes: Record<string, Segment[]> = {}
      for (const [key, value] of Object.entries(entity.attributes)) if (typeof value === 'string') attributes[key] = link(`attr:${key}`, value)
      const links = { summary: link('summary', entity.summary), body: link('body', entity.body), attributes, usedFallback }
      // Fallback results (stale or missing tags) are not cached either (M1: they are the visible symptom of the race).
      if (cacheKey && !usedFallback) {
        linksCache.set(cacheKey, links)
        while (linksCache.size > linksCacheSize) linksCache.delete(linksCache.keys().next().value as string)
      }
      return links
    } catch (error) {
      log(`[word-links] linking failed for entity ${entity.id}; rendering plain text. ${safeMessage(error)}`)
      return plainLinks(entity)
    }
  }

  return { getContext, loadContext, loadEntryTags, getEntryLinks }
}

const defaultCache = createLinkingCache({
  fingerprint: () => getLinkingFingerprint(),
  load: async () => {
    const [names, lexiconRows] = await Promise.all([listNameSources(), loadLexicon()])
    return { ...names, lexiconRows }
  },
  entryTags: (entityId) => getEntryTags(entityId),
  entryTagsBySlug: (slug) => getEntryTagsBySlug(slug),
})

/** Never rejects; start it in parallel with the entity query. */
export const loadLinkingContext = defaultCache.loadContext
/** Never rejects; start it in parallel with the entity query (decision 41). */
export const loadEntryTags = defaultCache.loadEntryTags
/** Never rejects; all-plain on any error. */
export const getEntryLinks = defaultCache.getEntryLinks
