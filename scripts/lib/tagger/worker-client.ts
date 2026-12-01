// Client of tools/tagger/worker.py (plan §2.3): spawns the venv Python, speaks JSON lines, one request in flight,
// startup and per-request timeouts; kills the process on timeout, error or close.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { TaggerUnavailableError, type TagLang, type Upos } from '../../../src/lib/linking/types'

/** One tag per input token: [upos, lemma, isParticiple 0/1]. */
export type WireTag = [Upos, string, 0 | 1]

export interface WorkerInfo {
  /** Worker identity, e.g. `stanza-1.15.1/bg-1.15.0/en-1.15.0` (without `/tok-k`). */
  tagger: string
  torch: string
  loadMs: number
}

export interface TaggerWorker {
  readonly info: WorkerInfo
  tag(lang: TagLang, sentences: string[][]): Promise<WireTag[][]>
  vocab(lang: TagLang, words: string[]): Promise<number[]>
  close(): Promise<void>
}

export interface WorkerSpawnSpec {
  command: string
  args: string[]
  cwd?: string
}

export interface StartWorkerOptions {
  spawnSpec: WorkerSpawnSpec
  startupTimeoutMs?: number
  requestTimeoutMs?: number
  /** Receives the worker's stderr lines (Stanza warnings). */
  onStderr?: (line: string) => void
}

export const STARTUP_TIMEOUT_MS = 120_000
export const REQUEST_TIMEOUT_MS = 120_000

/** Paths of the project-local tagger (plan §2.1). */
export function taggerPaths(root: string, platform: NodeJS.Platform = process.platform) {
  const dir = path.join(root, 'tools', 'tagger')
  return {
    dir,
    python: platform === 'win32' ? path.join(dir, '.venv', 'Scripts', 'python.exe') : path.join(dir, '.venv', 'bin', 'python'),
    worker: path.join(dir, 'worker.py'),
    models: path.join(dir, 'models'),
  }
}

/** Spawn spec of the real worker; TaggerUnavailableError when the venv, worker or models are missing. */
export function resolveWorkerSpec(root: string, exists: (p: string) => boolean = existsSync): WorkerSpawnSpec {
  const p = taggerPaths(root)
  if (!exists(p.python) || !exists(p.worker) || !exists(p.models)) throw new TaggerUnavailableError()
  return { command: p.python, args: ['-I', '-X', 'utf8', p.worker, '--models', p.models], cwd: root }
}

interface Pending {
  id: number
  resolve: (value: Record<string, unknown>) => void
  reject: (error: Error) => void
  timer: NodeJS.Timeout
}

export class WorkerError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'WorkerError'
  }
}

/** Starts the worker and waits for its `ready` line. */
export function startWorker(options: StartWorkerOptions): Promise<TaggerWorker> {
  const startupTimeoutMs = options.startupTimeoutMs ?? STARTUP_TIMEOUT_MS
  const requestTimeoutMs = options.requestTimeoutMs ?? REQUEST_TIMEOUT_MS
  const { command, args, cwd } = options.spawnSpec

  return new Promise((resolveStart, rejectStart) => {
    let child: ChildProcessWithoutNullStreams
    try {
      child = spawn(command, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
    } catch (error) {
      rejectStart(error instanceof Error ? error : new Error(String(error)))
      return
    }
    child.stdin.setDefaultEncoding('utf8')
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')

    const stderrTail: string[] = []
    let stderrBuf = ''
    child.stderr.on('data', (chunk: string) => {
      stderrBuf += chunk
      let nl: number
      while ((nl = stderrBuf.indexOf('\n')) >= 0) {
        const line = stderrBuf.slice(0, nl).replace(/\r$/, '')
        stderrBuf = stderrBuf.slice(nl + 1)
        stderrTail.push(line)
        if (stderrTail.length > 20) stderrTail.shift()
        options.onStderr?.(line)
      }
    })
    const tail = () => (stderrTail.length ? ` — worker stderr: ${stderrTail.slice(-5).join(' | ')}` : '')

    let started = false
    let closed = false
    let exited = false
    let nextId = 1
    let pending: Pending | null = null
    let chain: Promise<unknown> = Promise.resolve()

    const startTimer = setTimeout(() => {
      fail(new WorkerError(`tagger worker did not start within ${startupTimeoutMs} ms${tail()}`))
    }, startupTimeoutMs)

    function kill() {
      if (!exited) {
        try {
          child.kill()
        } catch {
          // already gone
        }
      }
    }

    function fail(error: Error) {
      clearTimeout(startTimer)
      closed = true
      if (!started) rejectStart(error)
      if (pending) {
        clearTimeout(pending.timer)
        pending.reject(error)
        pending = null
      }
      kill()
    }

    child.on('error', (error) => fail(new WorkerError(`tagger worker failed: ${error.message}`)))
    child.on('exit', (code, signal) => {
      exited = true
      if (!closed || pending || !started) {
        fail(new WorkerError(`tagger worker exited (code ${code ?? 'null'}${signal ? `, ${signal}` : ''})${tail()}`))
      }
    })

    let outBuf = ''
    child.stdout.on('data', (chunk: string) => {
      outBuf += chunk
      let nl: number
      while ((nl = outBuf.indexOf('\n')) >= 0) {
        const line = outBuf.slice(0, nl).replace(/\r$/, '').trim()
        outBuf = outBuf.slice(nl + 1)
        if (line) onLine(line)
      }
    })

    function onLine(line: string) {
      let msg: Record<string, unknown>
      try {
        const parsed: unknown = JSON.parse(line)
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('not an object')
        msg = parsed as Record<string, unknown>
      } catch {
        fail(new WorkerError(`tagger worker wrote a non-JSON line: ${line.slice(0, 200)}`))
        return
      }
      if (!started) {
        if (msg.ready !== true) {
          fail(new WorkerError(`tagger worker failed to load: ${String(msg.error ?? line.slice(0, 200))}${tail()}`))
          return
        }
        started = true
        clearTimeout(startTimer)
        resolveStart(api({
          tagger: String(msg.tagger ?? ''),
          torch: String(msg.torch ?? ''),
          loadMs: typeof msg.load_ms === 'number' ? msg.load_ms : 0,
        }))
        return
      }
      const current = pending
      if (!current || msg.id !== current.id) {
        fail(new WorkerError(`tagger worker answered an unexpected id: ${String(msg.id)}`))
        return
      }
      clearTimeout(current.timer)
      pending = null
      if (msg.ok !== true) current.reject(new WorkerError(`tagger worker error: ${String(msg.error ?? 'unknown')}`))
      else current.resolve(msg)
    }

    function request(body: Record<string, unknown>): Promise<Record<string, unknown>> {
      const run = () => new Promise<Record<string, unknown>>((resolve, reject) => {
        if (closed) {
          reject(new WorkerError('tagger worker is closed'))
          return
        }
        const id = nextId++
        const timer = setTimeout(() => {
          fail(new WorkerError(`tagger worker request ${id} timed out after ${requestTimeoutMs} ms`))
        }, requestTimeoutMs)
        pending = { id, resolve, reject, timer }
        child.stdin.write(`${JSON.stringify({ id, ...body })}\n`)
      })
      const next = chain.then(run, run)
      chain = next.catch(() => undefined)
      return next
    }

    function api(info: WorkerInfo): TaggerWorker {
      return {
        info,
        async tag(lang, sentences) {
          const res = await request({ op: 'tag', lang, sentences })
          const tags = res.tags
          if (!Array.isArray(tags) || tags.length !== sentences.length) {
            throw new WorkerError(`tagger worker returned ${Array.isArray(tags) ? tags.length : 'no'} sentences for ${sentences.length}`)
          }
          tags.forEach((row: unknown, i) => {
            const expected = sentences[i]?.length ?? 0
            if (!Array.isArray(row) || row.length !== expected) {
              throw new WorkerError(`tagger worker returned ${Array.isArray(row) ? row.length : 'no'} tags for ${expected} tokens`)
            }
            for (const t of row as unknown[]) {
              if (!Array.isArray(t) || t.length !== 3 || typeof t[0] !== 'string' || typeof t[1] !== 'string' || (t[2] !== 0 && t[2] !== 1)) {
                throw new WorkerError(`tagger worker returned a malformed tag: ${JSON.stringify(t).slice(0, 100)}`)
              }
            }
          })
          return tags as WireTag[][]
        },
        async vocab(lang, words) {
          const res = await request({ op: 'vocab', lang, words })
          const ranks = res.ranks
          if (!Array.isArray(ranks) || ranks.length !== words.length || !ranks.every((r) => Number.isInteger(r) && r >= 0)) {
            throw new WorkerError('tagger worker returned malformed vocabulary ranks')
          }
          return ranks as number[]
        },
        async close() {
          if (closed) return
          closed = true
          clearTimeout(startTimer)
          if (exited) return
          await new Promise<void>((resolve) => {
            const timer = setTimeout(() => {
              kill()
              resolve()
            }, 5_000)
            child.once('exit', () => {
              clearTimeout(timer)
              resolve()
            })
            try {
              child.stdin.end(`${JSON.stringify({ op: 'quit' })}\n`)
            } catch {
              kill()
            }
          })
        },
      }
    }
  })
}
