// /entry/[slug] (plan 4.3): every field, attributes, linked entries, source file; Edit and Delete
// only when logged in (the API checks the session again). Word links: plan §3.8–§3.9.
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import type React from 'react'
import { cache } from 'react'
import { EntryView } from '@/components/entry/EntryView'
import { DeleteEntryButton } from '@/components/entry-form/DeleteEntryButton'
import { PageFrame } from '@/components/shell/PageFrame'
import { Panel } from '@/components/ui/Panel'
import { isLoggedIn } from '@/lib/auth/session'
import { getEntityBySlug } from '@/lib/data/entities'
import { getEntryLinks, loadEntryTags, loadLinkingContext } from '@/lib/linking/context'

// The slug format of the entities_slug_format check; anything else cannot exist, so no query is made.
const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/

const validSlug = (slug: string) => slug.length <= 100 && SLUG_PATTERN.test(slug)

const loadEntity = cache(async (slug: string) => (validSlug(slug) ? getEntityBySlug(slug) : null))

// Per request. All never reject: a linking failure renders the entry as plain text. The tag rows are read by slug in
// parallel with the entity query (decision 41), not after it.
const loadLinking = cache(() => loadLinkingContext())
const loadTags = cache(async (slug: string) => (validSlug(slug) ? loadEntryTags(slug) : []))
const loadLinks = cache(getEntryLinks)

export async function generateMetadata({ params }: PageProps<'/entry/[slug]'>): Promise<Metadata> {
  const entity = await loadEntity((await params).slug)
  return { title: entity ? `${entity.name} — X'aro` : `Record not found — X'aro` }
}

export default async function EntryPage({ params }: PageProps<'/entry/[slug]'>): Promise<React.JSX.Element> {
  const { slug } = await params
  const [entity, loggedIn, linking, tags] = await Promise.all([loadEntity(slug), isLoggedIn(), loadLinking(), loadTags(slug)])
  if (!entity) notFound()
  const links = await loadLinks(entity, linking, tags)
  return (
    <PageFrame width="measure">
      <Panel as="div">
        <EntryView
          entity={entity}
          canEdit={loggedIn}
          links={links}
          actions={loggedIn ? <DeleteEntryButton id={entity.id} name={entity.name} /> : null}
        />
      </Panel>
    </PageFrame>
  )
}
