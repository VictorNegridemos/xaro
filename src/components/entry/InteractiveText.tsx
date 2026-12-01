// Linked text of an entry (plan §3.9): plain runs, links to known entries and links to the search page.
// Server component: keyboard-reachable, middle-click works, text selection works.
import Link from 'next/link'
import type React from 'react'
import type { Segment } from '@/lib/linking/types'
import styles from './EntryView.module.scss'

export interface InteractiveTextProps {
  segments: readonly Segment[]
}

export function InteractiveText({ segments }: InteractiveTextProps): React.JSX.Element {
  return (
    <>
      {segments.map((segment, index) => {
        if (segment.kind === 'plain') return segment.t
        const className = segment.kind === 'entry' ? styles.entryLink : styles.searchLink
        return <Link key={index} href={segment.href} prefetch={false} className={className}>{segment.t}</Link>
      })}
    </>
  )
}
