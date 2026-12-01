// Which fields a run tags (plan §2.5 scope table), which rows are orphans, and the --sample choice. Pure.
import { sha256Hex } from '../../../src/lib/data/text'
import { listFields, type FieldKind, type FieldSource } from '../../../src/lib/linking/fields'
import type { EntityTextTagRow, TagScope } from '../../../src/lib/linking/types'

export interface EntitySource extends FieldSource {
  id: number
  slug: string
}

/** Key columns of a stored row (enough for selection). */
export type ExistingKey = Pick<EntityTextTagRow, 'entityId' | 'field' | 'textHash' | 'tagger'>

export interface FieldJob {
  entityId: number
  slug: string
  field: string
  kind: FieldKind
  text: string
  hash: string
}

export interface Selection {
  jobs: FieldJob[]
  /** Stored rows whose field no longer exists (removed attribute, fewer aliases, emptied text). */
  orphans: Array<{ entityId: number; field: string }>
  /** `--entry` slugs that match no entity. */
  unknownSlugs: string[]
  /** Entities in scope (ids ascending). */
  scopeIds: number[]
}

export const rowKey = (entityId: number, field: string) => `${entityId}\u0000${field}`

/** Current fields of every entity with their hashes, in entity-id order then listFields order. */
export function currentFields(entities: readonly EntitySource[]): FieldJob[] {
  const out: FieldJob[] = []
  for (const e of [...entities].sort((a, b) => a.id - b.id)) {
    for (const f of listFields(e)) {
      out.push({ entityId: e.id, slug: e.slug, field: f.field, kind: f.kind, text: f.text, hash: sha256Hex(f.text) })
    }
  }
  return out
}

/**
 * `--changed`: fields with no row, another text hash or another tagger. `--all`: every field. `--entry`: every
 * field of those entities. Orphans are computed over all entities in every scope (they are never valid).
 */
export function selectFields(
  entities: readonly EntitySource[],
  existing: readonly ExistingKey[],
  scope: TagScope,
  currentTagger: string,
): Selection {
  const fields = currentFields(entities)
  const live = new Set(fields.map((f) => rowKey(f.entityId, f.field)))
  const stored = new Map(existing.map((r) => [rowKey(r.entityId, r.field), r]))

  let unknownSlugs: string[] = []
  let inScope: (job: FieldJob) => boolean
  let scopeIds: number[]
  if (scope.kind === 'entry') {
    const bySlug = new Map(entities.map((e) => [e.slug, e.id]))
    unknownSlugs = scope.slugs.filter((s) => !bySlug.has(s))
    const ids = new Set(scope.slugs.flatMap((s) => (bySlug.has(s) ? [bySlug.get(s) as number] : [])))
    inScope = (job) => ids.has(job.entityId)
    scopeIds = [...ids].sort((a, b) => a - b)
  } else if (scope.kind === 'all') {
    inScope = () => true
    scopeIds = entities.map((e) => e.id).sort((a, b) => a - b)
  } else {
    inScope = (job) => {
      const row = stored.get(rowKey(job.entityId, job.field))
      return !row || row.textHash !== job.hash || row.tagger !== currentTagger
    }
    scopeIds = []
  }
  const jobs = fields.filter(inScope)
  if (scope.kind === 'changed') scopeIds = [...new Set(jobs.map((j) => j.entityId))].sort((a, b) => a - b)

  const orphans = existing
    .filter((r) => !live.has(rowKey(r.entityId, r.field)))
    .map((r) => ({ entityId: r.entityId, field: r.field }))
    .sort((a, b) => a.entityId - b.entityId || (a.field < b.field ? -1 : a.field > b.field ? 1 : 0))
  return { jobs, orphans, unknownSlugs, scopeIds }
}

/** Slugs of the owner's example (plan §2.5 --sample): always included when they are in scope. */
export const SAMPLE_ALWAYS = ['record-19', 'character-36'] as const

/**
 * Deterministic sample of `n` entities among `scopeIds`: the SAMPLE_ALWAYS entities in scope first, then every
 * ⌊count/n⌋-th id (ascending) until n are chosen. Returned ascending.
 */
export function chooseSample(scopeIds: readonly number[], slugOf: ReadonlyMap<number, string>, n: number): number[] {
  const ids = [...scopeIds].sort((a, b) => a - b)
  const chosen = new Set<number>()
  for (const id of ids) {
    if (chosen.size >= n) break
    if ((SAMPLE_ALWAYS as readonly string[]).includes(slugOf.get(id) ?? '')) chosen.add(id)
  }
  const step = Math.max(1, Math.floor(ids.length / n))
  for (let i = 0; i < ids.length && chosen.size < n; i += step) chosen.add(ids[i] as number)
  for (let i = 0; i < ids.length && chosen.size < n; i += 1) chosen.add(ids[i] as number)
  return [...chosen].sort((a, b) => a - b)
}
