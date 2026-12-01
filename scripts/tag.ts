// npm run tag [-- --changed | --all | --entry <slug> …] [--dry-run] [--sample <n>] [--status] (plan §2.5).
// In Windows PowerShell "npm run tag -- --dry-run" loses the "--" (npm swallows the flags): there run
//   npx tsx scripts/tag.ts --all --dry-run
// Exit codes: 0 ok; 1 error (nothing written); 2 tagger not installed.
import { loadEnv, safeMessage } from './lib/env'
import { openScriptDb } from './lib/script-db'
import { parseTagArgs, TAG_USAGE } from './lib/tagger/args'
import { printStatus } from './lib/tagger/report'
import { runTagging, TaggerUnavailableError } from './lib/tagger/run-tagging'
import { readStatus } from './lib/tagger/write'

async function main(): Promise<number> {
  const parsed = parseTagArgs(process.argv.slice(2))
  if (!parsed.ok) {
    console.error(`${parsed.error}\n\n${TAG_USAGE}`)
    return 1
  }
  if (parsed.help) {
    console.log(TAG_USAGE)
    return 0
  }
  const { args } = parsed
  loadEnv()
  const db = openScriptDb()
  const log = (line: string) => console.log(line)
  try {
    if (args.status) {
      printStatus(await readStatus(db.sql), log)
      return 0
    }
    const options = { scope: args.scope, dryRun: args.dryRun, log, ...(args.sample !== undefined ? { sample: args.sample } : {}) }
    log(`npm run tag — scope ${args.scope.kind}${args.scope.kind === 'entry' ? ` (${args.scope.slugs.join(', ')})` : ''}${args.dryRun ? ', DRY RUN' : ''}`)
    await runTagging(options, { sql: db.sql })
    return 0
  } catch (error) {
    if (error instanceof TaggerUnavailableError) {
      console.error(error.message)
      return 2
    }
    console.error(`FAILED — ${safeMessage(error)} (nothing written)`)
    return 1
  } finally {
    await db.close()
  }
}

main().then(
  (code) => { process.exitCode = code },
  (error: unknown) => {
    console.error(`FAILED — ${safeMessage(error)}`)
    process.exitCode = 1
  },
)
