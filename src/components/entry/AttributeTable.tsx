import type React from 'react'
import type { EntityAttributes } from '@/lib/data/types'
import type { Segment } from '@/lib/linking/types'
import { InteractiveText } from './InteractiveText'
import { humanizeKey } from './interactive-text'
import styles from './EntryView.module.scss'

export interface AttributeTableProps {
  attributes: EntityAttributes
  /** Linked segments per attribute key; a missing key renders as plain text. */
  links: Readonly<Record<string, readonly Segment[]>>
}

/** Key/value table; keys are humanised (`crew_rank` -> "Crew rank"), values are linked text. */
export function AttributeTable({ attributes, links }: AttributeTableProps): React.JSX.Element | null {
  const rows = Object.entries(attributes).filter(([, value]) => typeof value === 'string' && value.trim() !== '')
  if (rows.length === 0) return null
  return (
    <table className={styles.attributes}>
      <caption className={styles.sectionTitle}>Attributes</caption>
      <tbody>
        {rows.map(([key, value]) => (
          <tr key={key}>
            <th scope="row">{humanizeKey(key)}</th>
            <td><InteractiveText segments={links[key] ?? [{ t: value, kind: 'plain' }]} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
