// Navigation targets of the shell: Crew and Location are pages like the weapon creator (owner request).
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, test } from 'node:test'
import { NAV_ITEMS, navItemsFor } from './nav'

const ROOT = path.resolve(import.meta.dirname, '..', '..')
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8')

describe('nav items', () => {
  test('Crew and Location are links to /crew and /location, shown to everyone', () => {
    const crew = NAV_ITEMS.find((item) => item.id === 'crew')
    const location = NAV_ITEMS.find((item) => item.id === 'location')
    assert.deepEqual(crew, { id: 'crew', label: 'Crew', href: '/crew', auth: 'any', icon: 'crew' })
    assert.deepEqual(location, { id: 'location', label: 'Location', href: '/location', auth: 'any', icon: 'location' })
  })

  test('ids and hrefs are unique', () => {
    assert.equal(new Set(NAV_ITEMS.map((item) => item.id)).size, NAV_ITEMS.length)
    assert.equal(new Set(NAV_ITEMS.map((item) => item.href)).size, NAV_ITEMS.length)
  })

  test('navItemsFor filters by session state', () => {
    assert.deepEqual(navItemsFor(false).map((item) => item.id), ['home', 'crew', 'location', 'weapon', 'login'])
    assert.deepEqual(navItemsFor(true).map((item) => item.id), ['home', 'crew', 'location', 'weapon', 'new-entry', 'import'])
  })

  test('every nav target has a page (no target collides with the legacy /crew_member redirect)', () => {
    for (const item of NAV_ITEMS) {
      const dir = item.href === '/' ? 'src/app' : path.join('src/app', item.href)
      assert.ok(existsSync(path.join(ROOT, dir, 'page.tsx')), `${item.href} has no page.tsx`)
    }
    assert.ok(existsSync(path.join(ROOT, 'src/app/crew_member/[crew_member_id]/page.tsx')))
  })
})

describe('shell drawers', () => {
  test('only the systems sheet and the N/A sheet remain as drawers', () => {
    const context = read('src/components/shell/shell-context.ts')
    assert.match(context, /export type DrawerId = 'systems' \| 'menu'/)
    const shell = read('src/components/shell/AppShell.tsx')
    assert.doesNotMatch(shell, /CrewPanel|LocationPanel|RightRail|gutter/)
    assert.ok(!existsSync(path.join(ROOT, 'src/components/shell/CrewPanel.tsx')))
    assert.ok(!existsSync(path.join(ROOT, 'src/components/shell/LocationPanel.tsx')))
  })

  test("the sheet toggle reads 'N/A' and masks the Login link as '????' with an accessible name", () => {
    const nav = read('src/components/shell/NavList.tsx')
    assert.match(nav, /export const SHEET_LABEL = 'N\/A'/)
    assert.match(nav, /export const SHEET_LOGIN_TEXT = '\?\?\?\?'/)
    assert.match(nav, /aria-label=\{masked \? entry\.label : undefined\}/)
    assert.doesNotMatch(nav, /label="Menu"/)
  })

  test('page enter and drawer motion use the 200ms token, only under motion-ok', () => {
    assert.match(read('src/styles/_tokens.scss'), /'dur-snap': 200ms/)
    for (const file of ['src/components/shell/AppShell.module.scss', 'src/components/shell/Drawer.module.scss']) {
      const scss = read(file)
      const outside = scss.replace(/@include motion-ok \{[\s\S]*?\n\}/g, '')
      assert.doesNotMatch(outside, /\b(animation|transition)\s*:/, `${file}: motion outside motion-ok`)
      assert.match(scss, /var\(--dur-snap\)/)
    }
  })
})
