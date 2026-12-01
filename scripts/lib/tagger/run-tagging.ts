// runTagging(options, deps): select → tag → write → lexicon (plan §2.5). Callers: scripts/tag.ts and
// scripts/import.ts (after a committed import). Never sets process.exitCode; throws on failure (nothing written:
// the write transaction rolls back) and TaggerUnavailableError when the Python tagger is not installed.
import { performance } from 'node:perf_hooks'
import { encodeTokens, isUpos } from '../../../src/lib/linking/codec'
import { TAGGER_ROUTING_VERSION, TOKENIZER_VERSION } from '../../../src/lib/linking/config'
import { buildLexicon, lexiconLang } from '../../../src/lib/linking/lexicon'
import { normalizeKey } from '../../../src/lib/linking/normalize'
import { tokenizeField, type TaggerSentence, type TokenizedField, type WordToken } from '../../../src/lib/linking/tokenize'
import type { EntityTextTagRow, TagLang, TagOptions, TagReport, Upos } from '../../../src/lib/linking/types'
import type { Sql } from '../script-db'
import { printSampleReport } from './report'
import { selectFields, chooseSample, rowKey, type FieldJob } from './select'
import { resolveWorkerSpec, startWorker, type TaggerWorker } from './worker-client'
import { createSqlTagStore, lexiconSources, type NewTagRow, type Snapshot, type TagStore, type WriteResult } from './write'

export { TaggerUnavailableError } from '../../../src/lib/linking/types'
export type { TagOptions, TagReport, TagScope } from '../../../src/lib/linking/types'

export interface TagDeps {
  /** The script connection (openScriptDb().sql); the caller closes it. Stream A may add optional fields only. */
  sql: Sql
  /** Storage override (tests). Default: SQL store on `sql`. */
  store?: TagStore
  /** Worker factory override (tests). Default: tools/tagger venv worker (TaggerUnavailableError if missing). */
  startWorker?: () => Promise<TaggerWorker>
  /** Project root (default: process.cwd()). */
  root?: string
}

/** A field larger than this many tagger tokens is split at sentence boundaries (plan §2.3). */
export const MAX_REQUEST_TOKENS = 4000

/**
 * Tagger identity stored in `entity_text_tags.tagger`: worker + models, tokenizer version and the version of the
 * Node-side routing of tokens to language models (decision 25). `--changed` re-tags rows with another value.
 */
export function storedTaggerId(workerTagger: string): string {
  const id = `${workerTagger}/tok-${TOKENIZER_VERSION}/route-${TAGGER_ROUTING_VERSION}`
  if (id.length > 200) throw new Error(`tagger id too long: ${id.slice(0, 80)}…`)
  return id
}

/** Groups a field's tagger sentences into requests: per language, in text order, ≤ MAX_REQUEST_TOKENS each. */
export function planRequests(sentences: readonly TaggerSentence[], maxTokens = MAX_REQUEST_TOKENS): Array<{ lang: TagLang; sentences: TaggerSentence[] }> {
  const out: Array<{ lang: TagLang; sentences: TaggerSentence[] }> = []
  for (const lang of ['bg', 'en'] as const) {
    let current: TaggerSentence[] = []
    let size = 0
    for (const s of sentences) {
      if (s.lang !== lang) continue
      if (current.length > 0 && size + s.tokens.length > maxTokens) {
        out.push({ lang, sentences: current })
        current = []
        size = 0
      }
      current.push(s)
      size += s.tokens.length
    }
    if (current.length > 0) out.push({ lang, sentences: current })
  }
  return out
}

/** Names and aliases are tagged as one sentence (plan §2.5 step 3). */
function nameSentences(tf: TokenizedField): TaggerSentence[] {
  if (tf.sentences.length <= 1) return tf.sentences
  const first = tf.sentences[0] as TaggerSentence
  const lang = tf.words[0]?.lang ?? first.lang
  return [{
    sentence: first.sentence, paragraph: first.paragraph, lang,
    tokens: tf.sentences.flatMap((s) => s.tokens), wordIndex: tf.sentences.flatMap((s) => s.wordIndex),
  }]
}

export interface LangStats { tokens: number; ms: number }

/** Language model of a word token by its own script: Latin (not hybrid) → en, Cyrillic → bg; else null (neutral). */
function scriptLang(word: WordToken | undefined): TagLang | null {
  if (!word || word.hybrid) return null
  if (word.script === 'lat') return 'en'
  if (word.script === 'cyr') return 'bg'
  return null
}

/**
 * Decision 25: runs of word tokens written in the other language's script inside a sentence (English words in a
 * Bulgarian sentence, Bulgarian words in an English one) are re-tagged as sentences of their own with their own
 * language's model. A run is a maximal sequence of such words, with the punctuation between them; numbers,
 * hybrids (`warp-а`) and mixed-script tokens end a run and keep the sentence's tags.
 */
export function foreignRuns(sentences: readonly TaggerSentence[], words: readonly WordToken[]): TaggerSentence[] {
  const out: TaggerSentence[] = []
  for (const s of sentences) {
    let run: { lang: TagLang; tokens: string[]; wordIndex: number[] } | null = null
    const flush = () => {
      if (run) {
        // Trailing punctuation is not part of the run.
        while (run.wordIndex.length > 0 && (run.wordIndex[run.wordIndex.length - 1] ?? -1) < 0) { run.wordIndex.pop(); run.tokens.pop() }
        if (run.wordIndex.length > 0) out.push({ sentence: s.sentence, paragraph: s.paragraph, lang: run.lang, tokens: run.tokens, wordIndex: run.wordIndex })
      }
      run = null
    }
    s.tokens.forEach((token, ti) => {
      const wi = s.wordIndex[ti] ?? -1
      if (wi < 0) {
        if (run) { run.tokens.push(token); run.wordIndex.push(-1) }
        return
      }
      const lang = scriptLang(words[wi])
      if (lang === null || lang === s.lang) { flush(); return }
      if (run && run.lang !== lang) flush()
      if (!run) run = { lang, tokens: [], wordIndex: [] }
      run.tokens.push(token)
      run.wordIndex.push(wi)
    })
    flush()
  }
  return out
}

export interface TaggedField {
  row: NewTagRow
  tokenized: TokenizedField
}

/** Tags one field (one request per language chunk; the result never depends on other fields). */
export async function tagField(job: FieldJob, worker: TaggerWorker, tagger: string, stats?: Record<TagLang, LangStats>): Promise<TaggedField> {
  const tf = tokenizeField(job.text)
  const isName = job.kind === 'name' || job.kind === 'alias'
  const words = tf.words
  const tags: Array<{ upos: Upos; lemma: string; participle: boolean } | undefined> = new Array(words.length)
  const sentences = isName ? nameSentences(tf) : tf.sentences
  // Pass 1: every sentence with its paragraph's model; pass 2: foreign-script runs with their own model (they
  // replace the pass-1 tags of their words, decision 25).
  const passes: Array<{ sentences: TaggerSentence[]; override: boolean }> = [
    { sentences, override: false },
    { sentences: foreignRuns(sentences, words), override: true },
  ]
  for (const pass of passes) {
    const retagged = new Set<number>()
    for (const req of planRequests(pass.sentences)) {
      const started = performance.now()
      const result = await worker.tag(req.lang, req.sentences.map((s) => s.tokens))
      if (stats) {
        stats[req.lang].ms += performance.now() - started
        stats[req.lang].tokens += req.sentences.reduce((n, s) => n + s.tokens.length, 0)
      }
      req.sentences.forEach((s, si) => {
        const row = result[si] ?? []
        if (row.length !== s.tokens.length) throw new Error(`${job.slug} ${job.field}: ${row.length} tags for ${s.tokens.length} tokens`)
        s.wordIndex.forEach((wi, ti) => {
          if (wi < 0) return
          const t = row[ti]
          if (!t) throw new Error(`${job.slug} ${job.field}: missing tag`)
          const twice = pass.override ? retagged.has(wi) : tags[wi] !== undefined
          if (twice) throw new Error(`${job.slug} ${job.field}: word ${wi} tagged twice`)
          retagged.add(wi)
          const upos = isUpos(t[0]) ? t[0] : 'X'
          tags[wi] = { upos, lemma: t[1] === '' ? normalizeKey(words[wi]?.surface ?? '') : t[1], participle: t[2] === 1 }
        })
      })
    }
  }
  const full = tags.map((t, i) => {
    if (!t) throw new Error(`${job.slug} ${job.field}: word ${i} (${words[i]?.surface ?? '?'}) has no tag`)
    return t
  })
  const surfaces = words.map((w) => w.surface)

  let ranks: number[] | undefined
  if (words.length > 0 && (isName || words.some((w) => lexiconLang(w) === 'en'))) {
    // Rank of the normalised form, or of its lemma when the form is absent (plan §3.3, Step 2 measurement). Names
    // and aliases always; text fields with English (Latin/hybrid) words too, for the out-of-vocabulary rule
    // (decision 29).
    ranks = new Array<number>(words.length).fill(0)
    const byLang = new Map<TagLang, number[]>()
    words.forEach((w, i) => {
      const lang = lexiconLang(w) ?? w.lang
      byLang.set(lang, [...(byLang.get(lang) ?? []), i])
    })
    for (const [lang, idx] of byLang) {
      const forms = idx.map((i) => normalizeKey(words[i]?.hybridBase ?? words[i]?.surface ?? ''))
      const lemmas = idx.map((i) => full[i]?.lemma ?? '')
      const res = await worker.vocab(lang, [...forms, ...lemmas])
      idx.forEach((i, k) => {
        const formRank = res[k] ?? 0
        ranks![i] = formRank > 0 ? formRank : (res[idx.length + k] ?? 0)
      })
    }
  }
  const tokens = encodeTokens(surfaces, full, ranks)
  return { row: { entityId: job.entityId, field: job.field, textHash: job.hash, tagger, lang: tf.lang, tokens }, tokenized: tf }
}

/** Canonical JSON (sorted keys) for comparing stored jsonb with a new object. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>
    return `{${Object.keys(obj).filter((k) => obj[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(obj[k])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

export interface SimulatedWrite extends Omit<WriteResult, 'lexiconMs'> {
  /** Rows as they would be after the run (stored rows overlaid with this run's rows, orphans removed). */
  after: Array<Pick<EntityTextTagRow, 'entityId' | 'field' | 'textHash' | 'tagger' | 'lang' | 'tokens'>>
}

/** What a write would do, computed in memory from the snapshot (dry run; also the base of the --sample report). */
export function simulateWrite(snapshot: Snapshot, rows: readonly NewTagRow[], currentTagger: string, orphanKeys: ReadonlySet<string>): SimulatedWrite {
  const stored = new Map(snapshot.rows.map((r) => [rowKey(r.entityId, r.field), r]))
  let inserted = 0
  let updated = 0
  let unchanged = 0
  const after = new Map<string, SimulatedWrite['after'][number]>()
  for (const r of snapshot.rows) after.set(rowKey(r.entityId, r.field), r)
  for (const r of rows) {
    const key = rowKey(r.entityId, r.field)
    const old = stored.get(key)
    if (!old) inserted += 1
    else if (old.textHash === r.textHash && old.tagger === r.tagger && old.lang === r.lang && canonical(old.tokens) === canonical(r.tokens)) unchanged += 1
    else updated += 1
    after.set(key, r)
  }
  let deleted = 0
  for (const key of orphanKeys) if (after.delete(key)) deleted += 1
  const afterRows = [...after.values()].sort((a, b) => a.entityId - b.entityId || (a.field < b.field ? -1 : a.field > b.field ? 1 : 0))
  const lexicon = buildLexicon(lexiconSources(snapshot.entities, afterRows, currentTagger), snapshot.entities)
  return { inserted, updated, unchanged, deleted, skippedEdited: 0, lexicon, after: afterRows }
}

const fmtMs = (ms: number) => `${(ms / 1000).toFixed(1)} s`

export async function runTagging(options: TagOptions, deps: TagDeps): Promise<TagReport> {
  const { log } = options
  const totalStart = performance.now()
  const store = deps.store ?? createSqlTagStore(deps.sql)
  const start = deps.startWorker ?? (() => startWorker({ spawnSpec: resolveWorkerSpec(deps.root ?? process.cwd()) }))

  // 1. Read (dry run: inside a READ ONLY transaction).
  const snapshot = await store.readSnapshot(options.dryRun)
  if (options.scope.kind === 'entry') {
    const known = new Set(snapshot.entities.map((e) => e.slug))
    const unknown = options.scope.slugs.filter((s) => !known.has(s))
    if (unknown.length > 0) throw new Error(`Unknown entry slug(s): ${unknown.join(', ')}`)
  }

  // 2. Worker (its ready line gives the tagger id) and selection.
  const loadStart = performance.now()
  const worker = await start()
  const loadMs = performance.now() - loadStart
  const tagger = storedTaggerId(worker.info.tagger)
  log(`Tagger: ${tagger} (torch ${worker.info.torch}), model load ${fmtMs(worker.info.loadMs)}, worker start ${fmtMs(loadMs)}`)

  let tagMs = 0
  let writeMs = 0
  let lexiconMs = 0
  const stats: Record<TagLang, LangStats> = { bg: { tokens: 0, ms: 0 }, en: { tokens: 0, ms: 0 } }
  const tagged: NewTagRow[] = []
  let wordTokens = 0
  let selection: ReturnType<typeof selectFields>
  try {
    selection = selectFields(snapshot.entities, snapshot.rows, options.scope, tagger)
    log(`Scope ${options.scope.kind}: ${selection.jobs.length} field(s) of ${selection.scopeIds.length} entr(y/ies) to tag; ${selection.orphans.length} orphan row(s).`)

    // 3. Tag, one field at a time.
    const tagStart = performance.now()
    let done = 0
    for (const job of selection.jobs) {
      const { row } = await tagField(job, worker, tagger, stats)
      tagged.push(row)
      wordTokens += row.tokens.n
      done += 1
      if (done % 250 === 0) log(`  tagged ${done}/${selection.jobs.length} fields`)
    }
    tagMs = performance.now() - tagStart
  } finally {
    await worker.close()
  }
  for (const lang of ['bg', 'en'] as const) {
    const s = stats[lang]
    if (s.tokens > 0) log(`  ${lang}: ${s.tokens} tagger tokens in ${fmtMs(s.ms)} (${Math.round(s.tokens / Math.max(s.ms / 1000, 0.001))} tokens/s)`)
  }

  const orphanKeys = new Set(selection.orphans.map((o) => rowKey(o.entityId, o.field)))
  const lexStart = performance.now()
  const simulated = simulateWrite(snapshot, tagged, tagger, orphanKeys)
  const simulatedMs = performance.now() - lexStart

  let result: Omit<WriteResult, 'lexiconMs'>
  if (options.dryRun) {
    result = simulated
    lexiconMs = simulatedMs
    log('DRY RUN — nothing written (read-only transaction only).')
  } else {
    // 4. One write transaction.
    const writeStart = performance.now()
    const written = await store.writeRun(tagged, tagger)
    writeMs = performance.now() - writeStart - written.lexiconMs
    lexiconMs = written.lexiconMs
    result = written
  }

  const report: TagReport = {
    dryRun: options.dryRun,
    tagger,
    fieldsSelected: selection.jobs.length,
    fieldsTagged: tagged.length,
    wordTokens,
    inserted: result.inserted,
    updated: result.updated,
    unchanged: result.unchanged,
    deleted: result.deleted,
    skippedEdited: result.skippedEdited,
    lexiconRows: result.lexicon.rows.length,
    lexiconSkippedTerms: result.lexicon.skippedTerms,
    lexiconExcludedStale: result.lexicon.excludedStale,
    timings: { loadMs, tagMs, writeMs, lexiconMs, totalMs: 0 },
  }

  const verb = options.dryRun ? 'would be ' : ''
  log(`Fields tagged: ${report.fieldsTagged} (${report.wordTokens} word tokens)`)
  log(`Rows ${verb}inserted ${report.inserted}, ${verb}updated ${report.updated}, unchanged ${report.unchanged}, ${verb}deleted ${report.deleted}, skipped as edited ${report.skippedEdited}`)
  log(`Lexicon rows ${verb === '' ? '' : 'that would be '}written: ${report.lexiconRows} (terms > 200 chars skipped: ${report.lexiconSkippedTerms}, stale fields excluded: ${report.lexiconExcludedStale})`)

  if (options.sample !== undefined && options.sample > 0) {
    const slugOf = new Map(snapshot.entities.map((e) => [e.id, e.slug]))
    const ids = chooseSample(selection.scopeIds, slugOf, options.sample)
    printSampleReport({ ids, entities: snapshot.entities, rows: simulated.after, lexiconRows: simulated.lexicon.rows, log })
  }

  report.timings.totalMs = performance.now() - totalStart
  const t = report.timings
  log(`Timings: worker start ${fmtMs(t.loadMs)}, tagging ${fmtMs(t.tagMs)}, write ${fmtMs(t.writeMs)}, lexicon ${fmtMs(t.lexiconMs)}, total ${fmtMs(t.totalMs)}`)
  return report
}

