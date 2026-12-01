import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseTagArgs } from './args'

const ok = (argv: string[]) => {
  const r = parseTagArgs(argv)
  assert.ok(r.ok && !r.help, JSON.stringify(r))
  return r.args
}
const bad = (argv: string[]) => {
  const r = parseTagArgs(argv)
  assert.equal(r.ok, false, JSON.stringify(r))
}

test('default scope is --changed, not a dry run', () => {
  assert.deepEqual(ok([]), { scope: { kind: 'changed' }, dryRun: false, status: false })
})

test('scopes and modifiers', () => {
  assert.deepEqual(ok(['--all', '--dry-run', '--sample', '20']), { scope: { kind: 'all' }, dryRun: true, sample: 20, status: false })
  assert.deepEqual(ok(['--entry', 'record-19', '--entry', 'other', '--entry', 'record-19', '--dry-run']).scope,
    { kind: 'entry', slugs: ['record-19', 'other'] })
  assert.deepEqual(ok(['--changed']).scope, { kind: 'changed' })
  assert.equal(ok(['--status']).status, true)
})

test('help', () => {
  assert.deepEqual(parseTagArgs(['--help']), { ok: true, help: true })
  assert.deepEqual(parseTagArgs(['--all', '-h']), { ok: true, help: true })
})

test('errors: two scopes, missing values, unknown flags, --status with others', () => {
  bad(['--all', '--changed'])
  bad(['--all', '--entry', 'x'])
  bad(['--entry'])
  bad(['--entry', '--dry-run'])
  bad(['--sample'])
  bad(['--sample', '0'])
  bad(['--sample', 'abc'])
  bad(['--dryrun'])
  bad(['all'])
  bad(['--status', '--dry-run'])
  bad(['--status', '--all'])
})
