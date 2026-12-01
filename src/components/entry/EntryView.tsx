// The detail view of one entry (plan 4.3; word links plan §3.9). Server component.
import type React from 'react'
import type { EntityDetail } from '@/lib/data/types'
import type { EntryLinks } from '@/lib/linking/link'
import { Button } from '@/components/ui/Button'
import { TypeBadge } from '@/components/ui/TypeBadge'
import { entryHref } from '@/lib/search/href'
import { HIDDEN_SOURCE_NAME } from '@/lib/import/source-name'
import { AttributeTable } from './AttributeTable'
import { BackButton } from './BackButton'
import { InteractiveText } from './InteractiveText'
import { RelationList } from './RelationList'
import styles from './EntryView.module.scss'

export interface EntryViewProps {
  entity: EntityDetail
  /** True when logged in: shows the Edit link. The server checks the session again on every write. */
  canEdit: boolean
  /** Linked segments of summary, body and attribute values (getEntryLinks). */
  links: EntryLinks
  /** Further controls for logged-in users (Delete). Rendered only when canEdit is true. */
  actions?: React.ReactNode
}

function DateStamp({ date }: { date: Date }): React.JSX.Element {
  const iso = date.toISOString()
  return <time dateTime={iso}>{iso.slice(0, 10)}</time>
}

export function EntryView({ entity, canEdit, links, actions }: EntryViewProps): React.JSX.Element {
  return (
    <article className={styles.entry} aria-labelledby="entry-name">
      <header className={styles.header}>
        <TypeBadge type={entity.type} />
        <h1 id="entry-name" className={styles.name}>{entity.name}</h1>
        {entity.aliases.length > 0 ? (
          <p className={styles.aliases}>
            <span className={styles.label}>Also known as</span> {entity.aliases.join(' · ')}
          </p>
        ) : null}
        {entity.summary ? (
          <p className={styles.summary}><InteractiveText segments={links.summary} /></p>
        ) : null}
      </header>

      <AttributeTable attributes={entity.attributes} links={links.attributes} />

      {entity.body ? (
        <div className={styles.body}><InteractiveText segments={links.body} /></div>
      ) : null}

      <RelationList relations={entity.relations} />

      <footer className={styles.meta}>
        {entity.source ? <p><span className={styles.label}>Source:</span> {HIDDEN_SOURCE_NAME}</p> : null}
        <p>
          <span className={styles.label}>Filed</span> <DateStamp date={entity.createdAt} />
          {' · '}
          <span className={styles.label}>Updated</span> <DateStamp date={entity.updatedAt} />
        </p>
        {canEdit && links.usedFallback ? (
          <p className={styles.linkNote}>
            Word links are approximate: this entry changed since the last tagging (npm run tag).
          </p>
        ) : null}
      </footer>

      <div className={styles.actions}>
        <BackButton />
        {canEdit ? <Button href={`${entryHref(entity.slug)}/edit`} variant="primary">Edit</Button> : null}
        {canEdit ? actions : null}
      </div>
    </article>
  )
}
