import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sha256Hex } from '../../../src/lib/data/text'
import { tokenizeField } from '../../../src/lib/linking/tokenize'
import { TaggerUnavailableError, type EntityTextTagRow, type TagLang } from '../../../src/lib/linking/types'
import type { Sql } from '../script-db'
import { TAGGER_ROUTING_VERSION, TOKENIZER_VERSION } from '../../../src/lib/linking/config'
import {
  canonical, foreignRuns, MAX_REQUEST_TOKENS, planRequests, runTagging, simulateWrite, storedTaggerId, tagField, type TagDeps,
} from './run-tagging'
import type { FieldJob } from './select'
import type { TaggerWorker, WireTag } from './worker-client'
import type { NewTagRow, Snapshot, TagStore, WriteResult } from './write'

const WORKER_ID = 'fake-1/bg-1/en-1'
const TAGGER = storedTaggerId(WORKER_ID)

/** Fake worker: capitalised → PROPN, digits → NUM, punctuation → PUNCT, words ending in -а/-и → VERB, else NOUN. */
function fakeWorker(calls: Array<{ op: string; lang: TagLang; size: number }> = []): TaggerWorker {
  let closed = false
  return {
    info: { tagger: WORKER_ID, torch: '0+cpu', loadMs: 1 },
    async tag(lang, sentences) {
      if (closed) throw new Error('closed')
      calls.push({ op: 'tag', lang, size: sentences.reduce((n, s) => n + s.length, 0) })
      return sentences.map((s) => s.map((t): WireTag => {
        if (/^\p{P}+$/u.test(t)) return ['PUNCT', t, 0]
        if (/^\p{N}/u.test(t)) return ['NUM', t, 0]
        if (/^\p{Lu}/u.test(t)) return ['PROPN', t.toLowerCase(), 0]
        if (/[аи]$/u.test(t)) return ['VERB', t, 0]
        return ['NOUN', t.toLowerCase(), 0]
      }))
    },
    async vocab(lang, words) {
      calls.push({ op: 'vocab', lang, size: words.length })
      return words.map((w) => (w === 'бездната' ? 47804 : 0))
    },
    async close() { closed = true },
  }
}

interface FakeStore extends TagStore {
  reads: boolean[]
  writes: Array<readonly NewTagRow[]>
}

function fakeStore(snapshot: Snapshot): FakeStore {
  const store: FakeStore = {
    reads: [],
    writes: [],
    async readSnapshot(readOnly) {
      store.reads.push(readOnly)
      return snapshot
    },
    async writeRun(rows, currentTagger): Promise<WriteResult> {
      store.writes.push(rows)
      const sim = simulateWrite(snapshot, rows, currentTagger, new Set())
      return { ...sim, lexiconMs: 0 }
    },
  }
  return store
}

const entities: Snapshot['entities'] = [
  { id: 1, slug: 'record-19', name: 'Посланието на машините', aliases: ['Бездната'], summary: 'Утробата ще стане люлка.', body: 'Бездната трепери. Второ изречение.', attributes: { role: 'вестител' } },
  { id: 2, slug: 'thrusters', name: 'Thrusters', aliases: [], summary: 'Activation takes 1 ns.', body: '', attributes: {} },
]

const sqlStub = {} as Sql
const deps = (store: TagStore, calls?: Array<{ op: string; lang: TagLang; size: number }>): TagDeps => ({ sql: sqlStub, store, startWorker: async () => fakeWorker(calls) })
const quiet = () => {}

test('--dry-run reads in a read-only transaction and never writes', async () => {
  const store = fakeStore({ entities, rows: [] })
  const report = await runTagging({ scope: { kind: 'all' }, dryRun: true, log: quiet }, deps(store))
  assert.deepEqual(store.reads, [true])
  assert.equal(store.writes.length, 0)
  assert.equal(report.dryRun, true)
  assert.equal(report.fieldsTagged, 7)
  assert.equal(report.inserted, 7)
  assert.ok(report.lexiconRows > 0)
  assert.equal(report.tagger, TAGGER)
})

test('a real run writes once with every tagged row', async () => {
  const store = fakeStore({ entities, rows: [] })
  const report = await runTagging({ scope: { kind: 'entry', slugs: ['thrusters'] }, dryRun: false, log: quiet }, deps(store))
  assert.deepEqual(store.reads, [false])
  assert.equal(store.writes.length, 1)
  assert.deepEqual(store.writes[0]?.map((r) => r.field), ['name', 'summary'])
  assert.equal(report.inserted, 2)
})

test('unknown --entry slug fails before the worker starts; missing tagger propagates TaggerUnavailableError', async () => {
  let started = false
  const store = fakeStore({ entities, rows: [] })
  await assert.rejects(
    runTagging({ scope: { kind: 'entry', slugs: ['nope'] }, dryRun: true, log: quiet }, { sql: sqlStub, store, startWorker: async () => { started = true; return fakeWorker() } }),
    /Unknown entry slug/,
  )
  assert.equal(started, false)
  await assert.rejects(
    runTagging({ scope: { kind: 'changed' }, dryRun: false, log: quiet }, { sql: sqlStub, store, startWorker: async () => { throw new TaggerUnavailableError() } }),
    (e: Error) => e instanceof TaggerUnavailableError,
  )
  assert.equal(store.writes.length, 0)
})

test('a worker failure aborts the run: nothing is written', async () => {
  const store = fakeStore({ entities, rows: [] })
  const broken: TaggerWorker = { ...fakeWorker(), async tag() { throw new Error('worker error: boom') } }
  await assert.rejects(runTagging({ scope: { kind: 'all' }, dryRun: false, log: quiet }, { sql: sqlStub, store, startWorker: async () => broken }), /boom/)
  assert.equal(store.writes.length, 0)
})

test('staleness: --changed re-tags only edited fields and fields of another tagger; re-run is a no-op', async () => {
  const first = fakeStore({ entities, rows: [] })
  await runTagging({ scope: { kind: 'all' }, dryRun: false, log: quiet }, deps(first))
  const rows = (first.writes[0] ?? []).map((r) => ({ ...r }) as EntityTextTagRow)
  // Website edit of record-19's summary; thrusters' name row from an older tagger.
  const edited = entities.map((e) => (e.id === 1 ? { ...e, summary: 'Утробата ще стане люлка. Ново.' } : e))
  const older = rows.map((r) => (r.entityId === 2 && r.field === 'name' ? { ...r, tagger: 'stanza-old/tok-1' } : r))
  const second = fakeStore({ entities: edited, rows: older })
  const report = await runTagging({ scope: { kind: 'changed' }, dryRun: false, log: quiet }, deps(second))
  assert.deepEqual(second.writes[0]?.map((r) => `${r.entityId}:${r.field}`), ['1:summary', '2:name'])
  assert.equal(report.updated, 2)
  // Identical re-tag: --all reports everything unchanged.
  const third = fakeStore({ entities, rows })
  const again = await runTagging({ scope: { kind: 'all' }, dryRun: true, log: quiet }, deps(third))
  assert.deepEqual([again.inserted, again.updated, again.unchanged, again.deleted], [0, 0, 7, 0])
})

test('batch unit = one field: --entry and --all give identical rows; requests never mix fields', async () => {
  const callsAll: Array<{ op: string; lang: TagLang; size: number }> = []
  const all = fakeStore({ entities, rows: [] })
  await runTagging({ scope: { kind: 'all' }, dryRun: false, log: quiet }, deps(all, callsAll))
  const one = fakeStore({ entities, rows: [] })
  await runTagging({ scope: { kind: 'entry', slugs: ['record-19'] }, dryRun: false, log: quiet }, deps(one))
  const pick = (rows: readonly NewTagRow[] | undefined) => (rows ?? []).filter((r) => r.entityId === 1).map((r) => canonical(r))
  assert.deepEqual(pick(one.writes[0]), pick(all.writes[0]))
  // 7 fields → 7 tag requests (each field is one language here), plus one vocab request per name/alias field and
  // per text field with English words (`Activation takes 1 ns.`, decision 29).
  assert.equal(callsAll.filter((c) => c.op === 'tag').length, 7)
  assert.equal(callsAll.filter((c) => c.op === 'vocab').length, 4)
})

test('tagField: one tag per word token, punctuation dropped, names one sentence with ranks', async () => {
  const job = (field: string, kind: FieldJob['kind'], text: string): FieldJob => ({ entityId: 1, slug: 'x', field, kind, text, hash: sha256Hex(text) })
  const body = await tagField(job('body', 'body', 'Бездната трепери. Второ.'), fakeWorker(), TAGGER)
  assert.equal(body.row.tokens.n, 3)
  assert.equal(body.row.tokens.u, 'pvp')
  assert.equal(body.row.tokens.r, undefined)
  assert.equal(body.row.lang, 'bg')
  const calls: Array<{ op: string; lang: TagLang; size: number }> = []
  const alias = await tagField(job('alias:0', 'alias', 'Бездната'), fakeWorker(calls), TAGGER)
  assert.deepEqual(alias.row.tokens.r, [47804])
  const name = await tagField(job('name', 'name', 'Mr. Ипаг‘ Тангол'), fakeWorker(calls), TAGGER)
  assert.equal(name.row.tokens.n, 2) // Mr + Ипаг‘ Тангол
  // One request for the whole name as one sentence, plus the Latin `Mr` re-tagged with the English model.
  assert.deepEqual(calls.filter((c) => c.op === 'tag').map((c) => `${c.lang}:${c.size}`), ['bg:1', 'bg:3', 'en:1'])
  const mixed = await tagField(job('body', 'body', 'Текст на български.\nEnglish text here.'), fakeWorker(), TAGGER)
  assert.equal(mixed.row.lang, 'mixed')
  const empty = await tagField(job('attr:x', 'attr', '—'), fakeWorker(), TAGGER)
  assert.equal(empty.row.tokens.n, 0)
  assert.equal(empty.row.lang, 'none')
})

/** Fake worker that marks the model in the lemma: `<lemma>@bg` / `<lemma>@en`; bg says PROPN for Latin words. */
function langWorker(calls: Array<{ lang: TagLang; sentences: string[][] }>): TaggerWorker {
  return {
    info: { tagger: WORKER_ID, torch: '0+cpu', loadMs: 1 },
    async tag(lang, sentences) {
      calls.push({ lang, sentences })
      return sentences.map((s) => s.map((t): WireTag => {
        if (/^\p{P}+$/u.test(t)) return ['PUNCT', t, 0]
        if (/^\p{N}/u.test(t)) return ['NUM', t, 0]
        if (lang === 'bg' && /\p{Script=Latin}/u.test(t)) return ['PROPN', `${t.toLowerCase()}@bg`, 0]
        return [t === 'of' ? 'ADP' : 'NOUN', `${t.toLowerCase()}@${lang}`, 0]
      }))
    },
    async vocab(_lang, words) { return words.map((w) => (w === 'annunaki' ? 0 : 7)) },
    async close() {},
  }
}

test('decision 25: Latin runs inside Bulgarian sentences (and Cyrillic runs in English ones) use their own model', async () => {
  const job = (text: string): FieldJob => ({ entityId: 1, slug: 'x', field: 'body', kind: 'body', text, hash: sha256Hex(text) })
  const calls: Array<{ lang: TagLang; sentences: string[][] }> = []
  const text = 'Той прави sleight of hand (interdimensional) пред другите играчи, докато warp-а работи и 12 young dragons летят над планината. Край.'
  const tagged = await tagField(job(text), langWorker(calls), TAGGER)
  const tf = tokenizeField(text)
  const lemmas = tf.words.map((w, i) => `${w.surface}=${tagged.row.tokens.l[i] || '-'}`)
  assert.deepEqual(lemmas.filter((l) => l.includes('@en')), [
    'sleight=sleight@en', 'of=of@en', 'hand=hand@en', 'interdimensional=interdimensional@en', 'young=young@en', 'dragons=dragons@en',
  ])
  assert.ok(lemmas.includes('warp-а=warp-а@bg'), 'a hybrid keeps the sentence model')
  // Runs: punctuation inside a run is sent, around it is not; a number ends a run.
  assert.deepEqual(calls.filter((c) => c.lang === 'en').flatMap((c) => c.sentences), [['sleight', 'of', 'hand', '(', 'interdimensional'], ['young', 'dragons']])
  // A text field with English words stores vocabulary ranks (decision 29).
  assert.equal(tagged.row.tokens.r?.length, tf.words.length)

  const en: typeof calls = []
  const back = await tagField(job('The ship is near Ваих station and the дамортите fleet.'), langWorker(en), TAGGER)
  assert.deepEqual(en.filter((c) => c.lang === 'bg').flatMap((c) => c.sentences), [['Ваих'], ['дамортите']])
  assert.match(back.row.tokens.l.join(' '), /ваих@bg/u)
  assert.deepEqual(foreignRuns(tokenizeField('Само български думи.').sentences, tokenizeField('Само български думи.').words), [])
})

test('the stored tagger id carries the tokenizer and routing versions', () => {
  assert.equal(TAGGER, `${WORKER_ID}/tok-${TOKENIZER_VERSION}/route-${TAGGER_ROUTING_VERSION}`)
})

test('planRequests: per language in text order, split at sentence boundaries at the token limit', () => {
  const sentence = Array.from({ length: 30 }, (_, i) => `дума${i}`).join(' ') + '.'
  const text = Array.from({ length: 300 }, () => sentence).join(' ')
  const tf = tokenizeField(text)
  const reqs = planRequests(tf.sentences)
  assert.ok(reqs.length > 1)
  for (const r of reqs) assert.ok(r.sentences.reduce((n, s) => n + s.tokens.length, 0) <= MAX_REQUEST_TOKENS)
  assert.equal(reqs.flatMap((r) => r.sentences).length, tf.sentences.length)
  assert.deepEqual(planRequests(tf.sentences), reqs, 'deterministic')
  const huge = planRequests(tf.sentences, 5)
  assert.equal(huge.length, tf.sentences.length, 'an oversized sentence goes alone')
})

test('simulateWrite: unchanged detection ignores jsonb key order; orphans counted as deleted', () => {
  const tokens = { v: 1 as const, k: 1, n: 1, u: 'n', l: [''], p: [] }
  const stored: EntityTextTagRow = { entityId: 2, field: 'summary', textHash: sha256Hex('Activation takes 1 ns.'), tagger: TAGGER, lang: 'en', tokens: { p: [], l: [''], u: 'n', n: 1, k: 1, v: 1 } }
  const orphan: EntityTextTagRow = { ...stored, field: 'attr:gone' }
  const sim = simulateWrite({ entities, rows: [stored, orphan] }, [{ ...stored, tokens }], TAGGER, new Set(['2\u0000attr:gone']))
  assert.deepEqual([sim.inserted, sim.updated, sim.unchanged, sim.deleted], [0, 0, 1, 1])
  assert.equal(sim.after.length, 1)
})
