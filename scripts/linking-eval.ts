// npm run linking:eval — read-only evaluation of the word linker against src/lib/linking/fixtures/eval-set.ts and
// the owner's example (plan §7, §8 V2). Every statement runs inside a READ ONLY transaction; nothing is written.
//   --mode stored     (default) stored tags and lexicon of production; fields without fresh tags use the fallback
//   --mode fallback   ignore stored text tags (every field uses the fallback rules; name tags still used)
//   --mode predicted  hand-written predicted name tags (sanity lists) and, for the owner example, its predicted
//                     tags and DF lexicon (fixtures/predicted.ts); other fields as in stored mode
//   --all             print every item, not only the wrong ones
import { asc } from 'drizzle-orm'
import { entities, entityTextTags } from '../src/lib/db/schema'
import { loadLexicon } from '../src/lib/data/word-links'
import { sha256Hex } from '../src/lib/data/text'
import { toLexicon, validateStoredTokens } from '../src/lib/linking/codec'
import { EVAL_SET, type EvalItem } from '../src/lib/linking/fixtures/eval-set'
import { OWNER_EXAMPLE_TEXT, OWNER_EXAMPLE_VIEW, OWNER_EXAMPLE_WORDS } from '../src/lib/linking/fixtures/owner-example'
import { OWNER_EXAMPLE_LEXICON_ROWS, ownerExampleTags, predictedNameTags } from '../src/lib/linking/fixtures/predicted'
import { explainText, type WordDecision } from '../src/lib/linking/link'
import { listFields } from '../src/lib/linking/fields'
import { buildNameIndex } from '../src/lib/linking/name-index'
import { tokenizeField } from '../src/lib/linking/tokenize'
import type { EntityTextTagRow, Lexicon, LexiconRow, NameIndex, StoredTokensV1 } from '../src/lib/linking/types'
import { runScript } from './lib/env'
import { openScriptDb } from './lib/script-db'

type Mode = 'stored' | 'fallback' | 'predicted'

function parseArgs(argv: string[]): { mode: Mode; all: boolean } {
  let mode: Mode = 'stored'
  let all = false
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--all') all = true
    else if (a === '--mode') {
      const v = argv[++i]
      if (v !== 'stored' && v !== 'fallback' && v !== 'predicted') throw new Error('--mode must be stored, fallback or predicted')
      mode = v
    } else if (a?.startsWith('--mode=')) {
      return parseArgs([...argv.slice(0, i), '--mode', a.slice(7), ...argv.slice(i + 1)])
    } else if (a === '--help' || a === '-h') {
      console.log('Usage: npm run linking:eval [-- --mode stored|fallback|predicted] [--all]')
      process.exit(0)
    } else throw new Error(`unknown argument ${a}`)
  }
  return { mode, all }
}

interface EntityRow { id: number; slug: string; name: string; aliases: string[]; summary: string; body: string; attributes: Record<string, string> }

interface Outcome { got: string; decision?: WordDecision }

/** Outcome of `word` (first token sequence inside `sentence`) in the explained field. */
function locate(text: string, words: readonly WordDecision[], sentence: string, word: string): Outcome {
  const offset = text.indexOf(sentence)
  if (offset < 0) return { got: 'missing-sentence' }
  const end = offset + sentence.length
  const inside = words.filter((w) => w.start >= offset && w.end <= end)
  const target = tokenizeField(word).words.map((w) => w.surface)
  for (let i = 0; i + target.length <= inside.length; i += 1) {
    if (!target.every((s, j) => inside[i + j]?.surface === s)) continue
    const first = inside[i] as WordDecision
    const last = inside[i + target.length - 1] as WordDecision
    const kind = first.decision === 'entry' ? `entry:${first.slug}` : first.decision
    if (target.length > 1) {
      const span = first.span
      if (!span || span.first !== first.index || span.last !== last.index) return { got: `split(${kind})`, decision: first }
    } else if (first.span && first.span.first !== first.span.last) {
      return { got: `${kind} (in "${first.span.text}")`, decision: first }
    }
    return { got: kind, decision: first }
  }
  return { got: 'missing-word' }
}

interface Score { correct: number; total: number }
const pct = (s: Score) => (s.total === 0 ? '   —  ' : `${((100 * s.correct) / s.total).toFixed(1).padStart(5)}%`)
const classOf = (label: string) => (label.startsWith('entry:') ? 'entry' : label)

async function main(): Promise<void> {
  const { mode, all } = parseArgs(process.argv.slice(2))
  const { db, close } = openScriptDb()
  let rows: EntityRow[]
  let tagRows: EntityTextTagRow[]
  let lexiconRows: LexiconRow[]
  try {
    ;({ rows, tagRows, lexiconRows } = await db.transaction(async (tx) => {
      const r = await tx.select({
        id: entities.id, slug: entities.slug, name: entities.name, aliases: entities.aliases, summary: entities.summary,
        body: entities.body, attributes: entities.attributes,
      }).from(entities).orderBy(asc(entities.id))
      const t = await tx.select({
        entityId: entityTextTags.entityId, field: entityTextTags.field, textHash: entityTextTags.textHash,
        tagger: entityTextTags.tagger, lang: entityTextTags.lang, tokens: entityTextTags.tokens,
      }).from(entityTextTags)
      const l = await loadLexicon(tx)
      return { rows: r as EntityRow[], tagRows: t as EntityTextTagRow[], lexiconRows: l }
    }, { accessMode: 'read only' }))
  } finally {
    await close()
  }

  const names = rows.map(({ id, slug, name, aliases }) => ({ id, slug, name, aliases }))
  const nameTagRows = tagRows.filter((t) => t.field === 'name' || t.field.startsWith('alias:'))
  const lexicon = toLexicon(lexiconRows)
  const index: NameIndex = buildNameIndex({ entities: names, tags: mode === 'predicted' ? predictedNameTags(names) : nameTagRows, lexicon })
  const rowsByKey = new Map(tagRows.map((t) => [`${t.entityId}|${t.field}`, t]))
  const bySlug = new Map(rows.map((r) => [r.slug, r]))

  const tagsOf = (entity: EntityRow, field: string, text: string): StoredTokensV1 | null => {
    if (mode === 'fallback') return null
    const row = rowsByKey.get(`${entity.id}|${field}`)
    return row && row.textHash === sha256Hex(text) ? validateStoredTokens(row.tokens) : null
  }

  console.log(`linking:eval — mode ${mode} (read-only)`)
  console.log(`data: ${rows.length} entities, ${tagRows.length} entity_text_tags rows (${nameTagRows.length} name/alias), ${lexiconRows.length} tag_lexicon rows${lexicon.meta?.builtAt ? `, lexicon built ${lexicon.meta.builtAt.toISOString()}` : ''}`)
  console.log(`name index: ${index.forms.length} forms; classes ${JSON.stringify(Object.fromEntries(
    [...index.forms.reduce((m, f) => m.set(f.cls, (m.get(f.cls) ?? 0) + 1), new Map<string, number>())]))}`)

  // ---- owner example (plan §7.0)
  const owner = bySlug.get(OWNER_EXAMPLE_VIEW)
  console.log('\n== Owner example (record-19) ==')
  if (!owner || owner.body !== OWNER_EXAMPLE_TEXT) {
    console.log('  record-19 body differs from the fixture: not scored')
  } else {
    let ownerTags = tagsOf(owner, 'body', owner.body)
    let ownerLexicon: Lexicon = lexicon
    let source = ownerTags ? 'stored tags' : 'fallback (no fresh stored tags)'
    if (mode === 'predicted') {
      ownerTags = ownerExampleTags()
      ownerLexicon = toLexicon([...lexiconRows.filter((r) => r.kind !== 'meta'), ...OWNER_EXAMPLE_LEXICON_ROWS])
      source = 'predicted tags + predicted DF lexicon'
    }
    const ex = explainText({ text: owner.body, tags: ownerTags, index, lexicon: ownerLexicon, selfId: owner.id })
    let ok = 0
    const lines: string[] = []
    OWNER_EXAMPLE_WORDS.forEach((w, i) => {
      const d = ex.words[i]
      const got = d ? (d.decision === 'entry' ? `entry:${d.slug}` : d.decision) : 'missing'
      if (got === w.label) ok += 1
      lines.push(`  ${got === w.label ? ' ' : 'X'} ${w.word.padEnd(12)} ${String(d?.upos ?? '-').padEnd(6)} ${String(d?.lemma ?? '-').padEnd(12)} ${got.padEnd(22)} want ${w.label.padEnd(8)} rule ${d?.rule ?? '-'}`)
    })
    console.log(`  source: ${source}; score ${ok}/${OWNER_EXAMPLE_WORDS.length}`)
    console.log(lines.join('\n'))
    const linked = ex.words.filter((w) => w.decision !== 'plain').map((w) => `${w.surface}→${w.decision === 'entry' ? w.slug : 'search'}`)
    console.log(`  rendered links: ${linked.join(', ') || '(none)'}`)
    const krila = ex.words.find((w) => w.surface === 'крила')
    const krilaForm = ownerLexicon.forms.bg.get('крила')
    console.log(`  крила: ${krila?.decision} (rule ${krila?.rule}; UPOS ${krila?.upos ?? '-'}; lexicon form row ${krilaForm ? `upos ${krilaForm.upos}, verb_seen ${krilaForm.verbSeen}` : 'absent'})`)
  }

  // ---- evaluation set (plan §7.1, §7.2)
  console.log('\n== Evaluation set ==')
  const scores = new Map<string, Score>()
  const bump = (key: string, correct: boolean) => {
    const s = scores.get(key) ?? { correct: 0, total: 0 }
    s.total += 1
    if (correct) s.correct += 1
    scores.set(key, s)
  }
  const pr = new Map<string, { tp: number; fp: number; fn: number }>()
  let fallbackItems = 0
  const lines: string[] = []
  const unscored: string[] = []
  for (const item of EVAL_SET as readonly EvalItem[]) {
    const entity = bySlug.get(item.view)
    let got = 'missing-entity'
    let decision: WordDecision | undefined
    if (entity) {
      const field = listFields(entity).find((f) => f.text.includes(item.sentence))
      if (!field) got = 'missing-sentence'
      else {
        const tags = tagsOf(entity, field.field, field.text)
        if (!tags) fallbackItems += 1
        const ex = explainText({ text: field.text, tags, index, lexicon, selfId: entity.id, attribute: field.kind === 'attr' })
        ;({ got, decision } = locate(field.text, ex.words, item.sentence, item.word))
      }
    }
    const detail = `${item.id.padEnd(6)} ${item.view.padEnd(20)} ${item.word.padEnd(32)} got ${got.padEnd(26)} want ${String(item.label).padEnd(22)} ${decision ? `${decision.upos ?? '-'} ${decision.rule}` : ''}`
    if (item.label === null) { unscored.push(`  (not scored) ${detail}`); continue }
    const correct = got === item.label
    bump(`${item.lang}|${classOf(item.label)}`, correct)
    bump(`${item.lang}|all`, correct)
    const p = pr.get(item.lang) ?? { tp: 0, fp: 0, fn: 0 }
    const wantLinked = item.label !== 'plain'
    const gotLinked = got !== 'plain' && !got.startsWith('missing')
    if (wantLinked && gotLinked) p.tp += 1
    else if (!wantLinked && gotLinked) p.fp += 1
    else if (wantLinked && !gotLinked) p.fn += 1
    pr.set(item.lang, p)
    if (!correct || all) lines.push(`  ${correct ? ' ' : 'X'} ${detail}`)
  }
  console.log(`items using the fallback (no fresh stored tags${mode === 'fallback' ? ', forced' : ''}): ${fallbackItems} of ${EVAL_SET.length}`)
  console.log(all ? 'items:' : 'wrong items:')
  console.log(lines.join('\n') || '  (none)')
  if (unscored.length) console.log(unscored.join('\n'))

  console.log('\n== Scores (target: each class ≥ 90 % per language) ==')
  console.log('  lang  class    correct  total  accuracy')
  let met = true
  for (const lang of ['bg', 'en']) {
    for (const cls of ['entry', 'search', 'plain', 'all']) {
      const s = scores.get(`${lang}|${cls}`) ?? { correct: 0, total: 0 }
      if (cls !== 'all' && s.total > 0 && s.correct / s.total < 0.9) met = false
      console.log(`  ${lang}    ${cls.padEnd(7)} ${String(s.correct).padStart(7)} ${String(s.total).padStart(6)}   ${pct(s)}`)
    }
    const p = pr.get(lang) ?? { tp: 0, fp: 0, fn: 0 }
    const precision = p.tp + p.fp === 0 ? 0 : p.tp / (p.tp + p.fp)
    const recall = p.tp + p.fn === 0 ? 0 : p.tp / (p.tp + p.fn)
    console.log(`  ${lang}    linked (entry+search): precision ${(100 * precision).toFixed(1)}%, recall ${(100 * recall).toFixed(1)}%`)
  }
  console.log(`\ntarget ${met ? 'MET' : 'NOT MET'} (mode ${mode})`)
}

runScript(main)
