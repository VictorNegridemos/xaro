// Flags of `npm run tag` (plan §2.5). Pure.
import type { TagScope } from '../../../src/lib/linking/types'

export const TAG_USAGE = `Usage: npm run tag [-- <options>]
  (PowerShell drops the "--" of "npm run tag -- …": there use  npx tsx scripts/tag.ts <options>)

Scope (one; default --changed):
  --changed          fields with no row, a different text hash or another tagger; deletes rows of removed fields
  --all              every field of every entry (re-tag)
  --entry <slug>     every field of this entry (repeatable)
Modifiers:
  --dry-run          tag in memory and print the plan; READ ONLY transaction, writes nothing
  --sample <n>       print a per-word report for n entries (always includes record-19 and character-36 in scope)
Other:
  --status           read-only: fresh/stale/missing/orphan fields, lexicon rows, checksums; tags nothing
  --help             this text

Exit codes: 0 ok, 1 error (nothing written), 2 tagger not installed (tools/tagger/setup.ps1).`

export interface TagArgs {
  scope: TagScope
  dryRun: boolean
  sample?: number
  status: boolean
}

export type ParsedTagArgs =
  | { ok: true; help: true }
  | { ok: true; help: false; args: TagArgs }
  | { ok: false; error: string }

const SLUG = /^[^\s-]\S{0,199}$/u

export function parseTagArgs(argv: readonly string[]): ParsedTagArgs {
  let changed = false
  let all = false
  const slugs: string[] = []
  let dryRun = false
  let sample: number | undefined
  let status = false

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? ''
    switch (arg) {
      case '--help':
      case '-h':
        return { ok: true, help: true }
      case '--changed':
        changed = true
        break
      case '--all':
        all = true
        break
      case '--dry-run':
        dryRun = true
        break
      case '--status':
        status = true
        break
      case '--entry': {
        const slug = argv[i + 1]
        if (slug === undefined || slug.startsWith('--')) return { ok: false, error: '--entry needs a slug.' }
        if (!SLUG.test(slug)) return { ok: false, error: `Not a valid slug: ${slug}` }
        if (!slugs.includes(slug)) slugs.push(slug)
        i += 1
        break
      }
      case '--sample': {
        const raw = argv[i + 1]
        if (raw === undefined || !/^[1-9][0-9]{0,3}$/.test(raw)) return { ok: false, error: '--sample needs a whole number from 1 to 9999.' }
        sample = Number(raw)
        i += 1
        break
      }
      default:
        return { ok: false, error: `Unknown argument: ${arg}` }
    }
  }

  const scopes = Number(changed) + Number(all) + Number(slugs.length > 0)
  if (scopes > 1) return { ok: false, error: 'Use only one of --changed, --all, --entry.' }
  if (status && (scopes > 0 || dryRun || sample !== undefined)) {
    return { ok: false, error: '--status takes no other option.' }
  }
  const scope: TagScope = all ? { kind: 'all' } : slugs.length > 0 ? { kind: 'entry', slugs } : { kind: 'changed' }
  const args: TagArgs = { scope, dryRun, status }
  if (sample !== undefined) args.sample = sample
  return { ok: true, help: false, args }
}
