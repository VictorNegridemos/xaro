// EntryView with linked segments (plan §3.9): entry vs search link classes and the logged-in fallback note.
import '../import/test-scss-stub'
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { AppRouterContext, type AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime'
import type { EntityDetail } from '@/lib/data/types'
import type { EntryLinks } from '@/lib/linking/link'
import { EntryView } from './EntryView'

const router = {
  back: () => {}, forward: () => {}, refresh: () => {}, push: () => {}, replace: () => {}, prefetch: () => {},
} as unknown as AppRouterInstance
const render = (node: ReactNode) => renderToStaticMarkup(<AppRouterContext.Provider value={router}>{node}</AppRouterContext.Provider>)

const entity: EntityDetail = {
  id: 9, type: 'record', name: 'Посланието на машините', slug: 'record-19', aliases: [], summary: 'Кратко.',
  body: 'Срещат Алаби и Мирела.', attributes: { status: 'Алаби' }, sourceId: null, legacyTable: null, legacyId: null,
  createdAt: new Date('2026-01-01T00:00:00Z'), updatedAt: new Date('2026-01-02T00:00:00Z'), relations: [], source: null,
}
const links = (usedFallback: boolean): EntryLinks => ({
  summary: [{ t: 'Кратко.', kind: 'plain' }],
  body: [
    { t: 'Срещат ', kind: 'plain' },
    { t: 'Алаби', kind: 'entry', href: '/entry/character-7', entityId: 3 },
    { t: ' и ', kind: 'plain' },
    { t: 'Мирела', kind: 'search', href: '/search?q=%D0%9C' },
    { t: '.', kind: 'plain' },
  ],
  attributes: { status: [{ t: 'Алаби', kind: 'entry', href: '/entry/character-7', entityId: 3 }] },
  usedFallback,
})
const NOTE = 'Word links are approximate'

describe('EntryView', () => {
  test('entry links and search links get distinct classes; text is intact', () => {
    const html = render(<EntryView entity={entity} canEdit={false} links={links(false)} />)
    assert.match(html, /<a class="entryLink" href="\/entry\/character-7">Алаби<\/a>/)
    assert.match(html, /<a class="searchLink" href="\/search\?q=%D0%9C">Мирела<\/a>/)
    assert.equal((html.match(/class="entryLink"/g) ?? []).length, 2) // body + attribute
    assert.match(html, /Срещат <a/)
    assert.doesNotMatch(html, /class="word"/)
  })
  test('the fallback note shows only when logged in and linking used the fallback', () => {
    assert.match(render(<EntryView entity={entity} canEdit links={links(true)} />), new RegExp(`${NOTE}.*npm run tag\\)`))
    assert.doesNotMatch(render(<EntryView entity={entity} canEdit links={links(false)} />), new RegExp(NOTE))
    assert.doesNotMatch(render(<EntryView entity={entity} canEdit={false} links={links(true)} />), new RegExp(NOTE))
  })
})
