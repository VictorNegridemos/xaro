// Printing for `npm run tag`: the --sample per-word report (plan §2.5) and --status. The sample report renders
// through the real buildNameIndex/linkText with the lexicon of this run, so it shows what the site would show.
import { decodeTokens, toLexicon, tokensMatch, validateStoredTokens } from '../../../src/lib/linking/codec'
import { isNameField, isTextField } from '../../../src/lib/linking/fields'
import { lexiconLang } from '../../../src/lib/linking/lexicon'
import { explainText, linkText, type WordDecision } from '../../../src/lib/linking/link'
import { buildNameIndex } from '../../../src/lib/linking/name-index'
import { normalizeKey } from '../../../src/lib/linking/normalize'
import { tokenizeField } from '../../../src/lib/linking/tokenize'
import type { EntityTextTagRow, Lexicon, LexiconRow, NameIndex, Segment } from '../../../src/lib/linking/types'
import { currentFields, rowKey, type EntitySource } from './select'
import type { TagStatus } from './write'

type StoredRow = Pick<EntityTextTagRow, 'entityId' | 'field' | 'textHash' | 'tagger' | 'lang' | 'tokens'>

export interface SampleReportInput {
  ids: readonly number[]
  entities: readonly EntitySource[]
  /** Rows as after the run. */
  rows: readonly StoredRow[]
  lexiconRows: readonly LexiconRow[]
  log: (line: string) => void
}

/** Decision of the segment covering [start, end): `entry:<slug>`, `search` or `plain`. */
export function decisionAt(segments: readonly Segment[], start: number, slugById: ReadonlyMap<number, string>): string {
  let pos = 0
  for (const s of segments) {
    const end = pos + s.t.length
    if (start >= pos && start < end) {
      if (s.kind === 'entry') return `entry:${slugById.get(s.entityId) ?? s.entityId}`
      return s.kind
    }
    pos = end
  }
  return 'plain'
}

function facts(lexicon: Lexicon, surface: string, lemma: string, upos: string, lang: 'bg' | 'en' | null): string {
  if (!lang) return ''
  const form = lexicon.forms[lang].get(normalizeKey(surface))
  const parts: string[] = []
  if (upos === 'NOUN' || upos === 'X' || upos === 'SYM') {
    const df = lexicon.lemmas[lang].get(lemma)?.nEntries ?? lexicon.lemmas[lang].get(normalizeKey(surface))?.nEntries ?? 0
    parts.push(`DF ${df}`)
  }
  if (form?.verbSeen && upos !== 'VERB' && upos !== 'AUX') parts.push('verb_seen')
  return parts.join(', ')
}

export function printSampleReport(input: SampleReportInput): void {
  const { log } = input
  const lexicon = toLexicon(input.lexiconRows)
  const slugById = new Map(input.entities.map((e) => [e.id, e.slug]))
  const nameRows = input.rows.filter((r) => isNameField(r.field)) as EntityTextTagRow[]
  let index: NameIndex
  try {
    index = buildNameIndex({ entities: input.entities.map((e) => ({ id: e.id, slug: e.slug, name: e.name, aliases: [...e.aliases] })), tags: nameRows, lexicon })
  } catch (error) {
    log(`(name index unavailable: ${error instanceof Error ? error.message : String(error)})`)
    index = { forms: [], byFirst: new Map(), byEntity: new Map() }
  }
  const stored = new Map(input.rows.map((r) => [rowKey(r.entityId, r.field), r]))
  const fields = currentFields(input.entities.filter((e) => input.ids.includes(e.id)))

  log('')
  log(`=== Sample report: ${input.ids.length} entr(y/ies) — word, UPOS, lemma, decision [rule] (facts) ===`)
  for (const id of input.ids) {
    const entity = input.entities.find((e) => e.id === id)
    if (!entity) continue
    log('')
    log(`## ${entity.slug} — ${entity.name}`)
    for (const f of fields.filter((x) => x.entityId === id && isTextField(x.field))) {
      const row = stored.get(rowKey(id, f.field))
      const tf = tokenizeField(f.text)
      const valid = row && row.textHash === f.hash ? validateStoredTokens(row.tokens) : null
      const tags = tokensMatch(valid, tf.words.length) ? valid : null
      const decoded = tags ? decodeTokens(tags, tf.words.map((w) => w.surface)) : null
      let segments: Segment[]
      let rules = new Map<number, WordDecision>()
      try {
        segments = linkText({ text: f.text, tags, index, lexicon, selfId: id, attribute: f.field.startsWith('attr:') }).segments
        rules = new Map(explainText({ text: f.text, tags, index, lexicon, selfId: id, attribute: f.field.startsWith('attr:') }).words.map((d) => [d.index, d]))
      } catch (error) {
        log(`  (linkText failed: ${error instanceof Error ? error.message : String(error)})`)
        segments = [{ t: f.text, kind: 'plain' }]
      }
      log(`  [${f.field}]${tags ? '' : ' (no fresh tags: fallback)'}`)
      tf.words.forEach((w, i) => {
        const t = decoded?.[i]
        const upos = t?.upos ?? '-'
        const lemma = t?.lemma ?? '-'
        const decision = decisionAt(segments, w.start, slugById)
        const rule = rules.get(i)?.rule
        const note = [t?.participle ? 'VerbForm=Part' : '', t ? facts(lexicon, w.surface, t.lemma, t.upos, lexiconLang(w)) : '']
          .filter(Boolean).join(', ')
        log(`    ${w.surface.padEnd(18)} ${upos.padEnd(6)} ${lemma.padEnd(18)} ${decision}${rule ? ` [${rule}]` : ''}${note ? `  (${note})` : ''}`)
      })
    }
  }
  log('')
}

export function printStatus(status: TagStatus, log: (line: string) => void): void {
  log(`Fields: ${status.fields} — fresh ${status.fresh}, stale ${status.stale}, missing ${status.missing}; orphan rows ${status.orphan}; invalid rows ${status.invalid}`)
  if (status.taggers.length === 0) log('Taggers: (no rows)')
  for (const t of status.taggers) log(`Tagger ${t.tagger}: ${t.rows} row(s)`)
  log(`Lexicon: ${status.lexicon.length === 0 ? '(empty)' : status.lexicon.map((l) => `${l.lang}/${l.kind} ${l.rows}`).join(', ')}`)
  log(`Lexicon built at: ${status.metaBuiltAt ? status.metaBuiltAt.toISOString() : '(never)'}`)
  log(`Checksum entity_text_tags: ${status.tagsChecksum.rows} rows, md5 ${status.tagsChecksum.md5}`)
  log(`Checksum tag_lexicon (without meta): ${status.lexiconChecksum.rows} rows, md5 ${status.lexiconChecksum.md5}`)
}
