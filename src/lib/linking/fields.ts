// The taggable text fields of an entity (plan §1.2 `field`). Pure.
import type { EntityAttributes } from '../data/types'

export type FieldKind = 'name' | 'alias' | 'summary' | 'body' | 'attr'

export interface EntityField {
  /** `name`, `alias:<i>`, `summary`, `body` or `attr:<key>` (matches the entity_text_tags_field_format CHECK). */
  field: string
  kind: FieldKind
  text: string
}

export interface FieldSource {
  name: string
  aliases: readonly string[]
  summary: string
  body: string
  attributes: EntityAttributes | Record<string, unknown>
}

/** Same rule as the database CHECK `entity_text_tags_field_format`. */
export const FIELD_PATTERN = /^(summary|body|name|alias:[0-9]{1,2}|attr:[a-z0-9_]{1,63})$/
const ATTR_KEY = /^[a-z0-9_]{1,63}$/
const MAX_ALIAS_INDEX = 99

const hasText = (s: string) => /\S/u.test(s)

/**
 * Fields in a fixed order: name, alias:0…, summary, body, attr:<key> (keys sorted). Fields without any
 * non-space character, non-string attribute values, attribute keys outside `[a-z0-9_]{1,63}` and aliases past
 * index 99 are left out (they are never tagged; their rows, if any, are orphans).
 */
export function listFields(entity: FieldSource): EntityField[] {
  const out: EntityField[] = []
  if (hasText(entity.name)) out.push({ field: 'name', kind: 'name', text: entity.name })
  entity.aliases.forEach((alias, i) => {
    if (i <= MAX_ALIAS_INDEX && typeof alias === 'string' && hasText(alias)) out.push({ field: `alias:${i}`, kind: 'alias', text: alias })
  })
  if (hasText(entity.summary)) out.push({ field: 'summary', kind: 'summary', text: entity.summary })
  if (hasText(entity.body)) out.push({ field: 'body', kind: 'body', text: entity.body })
  const keys = Object.keys(entity.attributes).filter((key) => ATTR_KEY.test(key)).sort()
  for (const key of keys) {
    const value = (entity.attributes as Record<string, unknown>)[key]
    if (typeof value === 'string' && hasText(value)) out.push({ field: `attr:${key}`, kind: 'attr', text: value })
  }
  return out
}

/** Kind of a stored field name, or null when it is not a valid field name. */
export function fieldKind(field: string): FieldKind | null {
  if (!FIELD_PATTERN.test(field)) return null
  if (field === 'name' || field === 'summary' || field === 'body') return field
  return field.startsWith('alias:') ? 'alias' : 'attr'
}

/** Text fields feed the lexicon; names/aliases do not (plan §1.2). */
export function isTextField(field: string): boolean {
  const kind = fieldKind(field)
  return kind === 'summary' || kind === 'body' || kind === 'attr'
}

/** Name or alias field (`name`, `alias:<i>`). */
export function isNameField(field: string): boolean {
  const kind = fieldKind(field)
  return kind === 'name' || kind === 'alias'
}
