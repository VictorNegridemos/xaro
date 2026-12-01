// The word-tagging step of `npm run import` (word-linking plan §2.6). After a committed, non-dry import that
// created or updated entries, run `runTagging({ scope: changed })` on the same script connection. The import is
// already saved, so nothing here may change its exit code: a missing tagger or a tagging error only prints a
// warning. `runTagging` is injected so the tests can replace it.
import { safeMessage } from './env'
import { runTagging as realRunTagging, TaggerUnavailableError, type TagDeps, type TagOptions, type TagReport } from './tagger/run-tagging'

// `npm run tag` with no flag = `--changed`. Deliberately without `-- --changed`: Windows PowerShell 5.1 drops the
// `--` before npm sees it, and npm then swallows the flag (README, "Passing flags").
export const TAG_LATER_COMMAND = 'npm run tag'

export interface ImportTaggingInput {
  dryRun: boolean
  noTag: boolean
  totals: { created: number; updated: number }
}

export type ImportTaggingOutcome =
  | { kind: 'skipped'; reason: 'dry-run' | 'no-tag' | 'nothing-written' }
  | { kind: 'tagged'; report: TagReport }
  | { kind: 'unavailable' }
  | { kind: 'failed'; message: string }

export interface ImportTaggingDeps extends TagDeps {
  log: (line: string) => void
  runTagging?: (options: TagOptions, deps: TagDeps) => Promise<TagReport>
}

export async function tagAfterImport(input: ImportTaggingInput, deps: ImportTaggingDeps): Promise<ImportTaggingOutcome> {
  const { log } = deps
  if (input.dryRun) return { kind: 'skipped', reason: 'dry-run' }
  if (input.totals.created + input.totals.updated === 0) return { kind: 'skipped', reason: 'nothing-written' }
  if (input.noTag) {
    log(`Word tagging skipped (--no-tag). Run "${TAG_LATER_COMMAND}" later.`)
    return { kind: 'skipped', reason: 'no-tag' }
  }
  const run = deps.runTagging ?? realRunTagging
  log('Word tagging of the changed fields (as npm run tag) …')
  try {
    const report = await run({ scope: { kind: 'changed' }, dryRun: false, log }, { sql: deps.sql })
    return { kind: 'tagged', report }
  } catch (error) {
    if (error instanceof TaggerUnavailableError) {
      log(`WARNING: word tagging skipped — tagger not installed (tools/tagger/setup.ps1). The import is saved; run "${TAG_LATER_COMMAND}" (tags the changed fields) later.`)
      return { kind: 'unavailable' }
    }
    const message = safeMessage(error)
    log(`WARNING: word tagging failed: ${message}. The import is saved; run "${TAG_LATER_COMMAND}" (tags the changed fields).`)
    return { kind: 'failed', message }
  }
}
