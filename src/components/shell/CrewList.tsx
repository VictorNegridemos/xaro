'use client'

import Link from 'next/link'
import { useState } from 'react'
import { StateBlock } from '@/components/ui/StateBlock'
import { cx } from '@/components/ui/cx'
import { Icon } from '@/components/ui/icons'
import type { CrewCard } from '@/lib/data/types'
import styles from './panels.module.scss'

export interface CrewListProps {
  crew: readonly CrewCard[]
  ok: boolean
}

const FIELDS: ReadonlyArray<[label: string, key: 'rank' | 'race' | 'composition' | 'status' | 'expertise']> = [
  ['Rank', 'rank'],
  ['Race', 'race'],
  ['Type', 'composition'],
  ['Status', 'status'],
  ['Expertise', 'expertise'],
]

/** Crew manifest on the /crew page: names link to their entries, one member's details expand at a time. */
export function CrewList({ crew, ok }: CrewListProps): React.JSX.Element {
  const [expandedId, setExpandedId] = useState<number | null>(null)

  if (!ok) return <StateBlock kind="error" title="NO SIGNAL — archive unreachable" />
  if (crew.length === 0) return <StateBlock kind="empty" title="NO SIGNAL — no crew aboard." />

  return (
    <ul className={styles.crewList}>
      {crew.map((member) => {
        const expanded = expandedId === member.id
        const detailId = `crew-${member.id}-detail`
        return (
          <li key={member.id} className={cx(styles.crew, expanded && styles.crewOpen)}>
            <div className={styles.crewRow}>
              <Link href={`/entry/${encodeURIComponent(member.slug)}`} className={styles.crewName}>
                {member.name}
              </Link>
              <button
                type="button"
                className={styles.disclosure}
                aria-expanded={expanded}
                aria-controls={detailId}
                aria-label={`${expanded ? 'Hide' : 'Show'} details of ${member.name}`}
                onClick={() => setExpandedId((current) => (current === member.id ? null : member.id))}
              >
                <Icon name="chevron" className={styles.chevron} />
              </button>
            </div>
            <dl id={detailId} className={styles.crewDetail} hidden={!expanded}>
              {FIELDS.map(([label, key]) => (
                <div key={key} className={styles.kv}>
                  <dt>{label}</dt>
                  <dd>{member[key] || '—'}</dd>
                </div>
              ))}
            </dl>
          </li>
        )
      })}
    </ul>
  )
}
