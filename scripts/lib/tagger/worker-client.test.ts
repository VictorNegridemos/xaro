// Protocol tests with a fake worker written in Node (no Python needed).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { TaggerUnavailableError } from '../../../src/lib/linking/types'
import { resolveWorkerSpec, startWorker, taggerPaths, WorkerError, type WorkerSpawnSpec } from './worker-client'

/** A fake worker: ready line, then echo tags (NOUN + lower-case lemma) and ranks (= word length). */
const FAKE = String.raw`
const mode = process.argv[1] || 'ok'
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n')
if (mode === 'noready') { out({ ready: false, error: 'models missing' }); process.exit(1) }
if (mode === 'silent') { setInterval(() => {}, 1000) } else {
if (mode === 'crash-start') { process.stderr.write('Traceback: boom\n'); process.exit(3) }
out({ ready: true, tagger: 'fake-1/bg-1/en-1', torch: '0+cpu', load_ms: 7 })
let buf = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (chunk) => {
  buf += chunk
  let nl
  while ((nl = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, nl); buf = buf.slice(nl + 1)
    const req = JSON.parse(line)
    if (req.op === 'quit') process.exit(0)
    if (mode === 'hang') continue
    if (mode === 'die') process.exit(5)
    if (mode === 'short') { out({ id: req.id, ok: true, tags: req.sentences.map((s) => s.slice(1).map((t) => ['NOUN', t, 0])), ms: 1 }); continue }
    if (mode === 'wrongid') { out({ id: req.id + 100, ok: true, tags: [], ms: 1 }); continue }
    if (req.op === 'tag') {
      if (req.lang === 'xx') { out({ id: req.id, ok: false, error: 'ValueError: unknown lang' }); continue }
      // Windows line ending on purpose: the client must strip \r.
      process.stdout.write(JSON.stringify({ id: req.id, ok: true, tags: req.sentences.map((s) => s.map((t) => ['NOUN', t.toLowerCase(), 0])), ms: 1 }) + '\r\n')
    } else if (req.op === 'vocab') {
      out({ id: req.id, ok: true, ranks: req.words.map((w) => w.length) })
    }
  }
})}
`

const spec = (mode: string): WorkerSpawnSpec => ({ command: process.execPath, args: ['-e', FAKE, mode] })

test('ready line, tag and vocab round trips (UTF-8, CRLF tolerated), several requests queued', async () => {
  const w = await startWorker({ spawnSpec: spec('ok') })
  try {
    assert.deepEqual(w.info, { tagger: 'fake-1/bg-1/en-1', torch: '0+cpu', loadMs: 7 })
    const [a, b, c] = await Promise.all([
      w.tag('bg', [['Съобщението', 'гласи', ':'], ['Ипаг\'Тангол']]),
      w.vocab('bg', ['бездната', 'к\'саро']),
      w.tag('en', [['X\'aro', 'don\'t']]),
    ])
    assert.deepEqual(a, [[['NOUN', 'съобщението', 0], ['NOUN', 'гласи', 0], ['NOUN', ':', 0]], [['NOUN', 'ипаг\'тангол', 0]]])
    assert.deepEqual(b, [8, 6])
    assert.deepEqual(c, [[['NOUN', 'x\'aro', 0], ['NOUN', 'don\'t', 0]]])
  } finally {
    await w.close()
  }
})

test('worker error response rejects that request only', async () => {
  const w = await startWorker({ spawnSpec: spec('ok') })
  try {
    await assert.rejects(w.tag('xx' as 'bg', [['a']]), /unknown lang/)
    assert.deepEqual(await w.vocab('en', ['abc']), [3])
  } finally {
    await w.close()
  }
})

test('one result per token is enforced on the Node side too', async () => {
  const w = await startWorker({ spawnSpec: spec('short') })
  try {
    await assert.rejects(w.tag('bg', [['a', 'b']]), /1 tags for 2 tokens/)
  } finally {
    await w.close()
  }
})

test('startup failures: not ready, crash (stderr tail in the message), startup timeout', async () => {
  await assert.rejects(startWorker({ spawnSpec: spec('noready') }), /failed to load: models missing/)
  await assert.rejects(startWorker({ spawnSpec: spec('crash-start') }), (e: Error) => e instanceof WorkerError && /exited \(code 3\).*Traceback: boom/.test(e.message))
  await assert.rejects(startWorker({ spawnSpec: spec('silent'), startupTimeoutMs: 300 }), /did not start within 300 ms/)
})

test('request timeout kills the worker; later requests fail', async () => {
  const w = await startWorker({ spawnSpec: spec('hang'), requestTimeoutMs: 300 })
  await assert.rejects(w.tag('bg', [['a']]), /timed out after 300 ms/)
  await assert.rejects(w.vocab('bg', ['a']), /closed/)
  await w.close()
})

test('worker exit during a request and an unexpected id reject', async () => {
  const dying = await startWorker({ spawnSpec: spec('die') })
  await assert.rejects(dying.tag('bg', [['a']]), /exited \(code 5\)/)
  await dying.close()
  const wrong = await startWorker({ spawnSpec: spec('wrongid') })
  await assert.rejects(wrong.tag('bg', [['a']]), /unexpected id/)
  await wrong.close()
})

test('missing venv, worker or models → TaggerUnavailableError; spec runs python -I -X utf8', () => {
  const p = taggerPaths('/root', 'win32')
  assert.match(p.python, /\.venv[\\/]Scripts[\\/]python\.exe$/)
  assert.match(taggerPaths('/root', 'linux').python, /\.venv[\\/]bin[\\/]python$/)
  assert.throws(() => resolveWorkerSpec('/nowhere', () => false), (e: Error) => e instanceof TaggerUnavailableError)
  const s = resolveWorkerSpec('/root', () => true)
  assert.deepEqual(s.args.slice(0, 3), ['-I', '-X', 'utf8'])
  assert.ok(s.args.includes('--models'))
})
