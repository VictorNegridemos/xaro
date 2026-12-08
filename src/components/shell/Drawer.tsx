'use client'

import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { cx } from '@/components/ui/cx'
import { Icon } from '@/components/ui/icons'
import styles from './Drawer.module.scss'
import { drawerDomId, useShell, type DrawerId } from './shell-context'
import { useDrawerSwipe } from './useDrawerSwipe'

/** top: the systems sheet under the ship bar; bottom: the portrait N/A sheet. */
export type DrawerEdge = 'top' | 'bottom'

export interface DrawerProps {
  id: DrawerId
  edge: DrawerEdge
  title: ReactNode
  className?: string
  children: ReactNode
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * One drawer of the shell (plan 7.4). Moves by transform and opacity only; closed it is visibility: hidden
 * (and inert after hydration), so it is neither focusable nor announced. Opening focuses the
 * heading, Tab stays inside, Escape and the scrim close it (handled by AppShell).
 */
export function Drawer({ id, edge, title, className, children }: DrawerProps): React.JSX.Element {
  const { open, layout, close } = useShell()
  const isOpen = open === id
  const headingRef = useRef<HTMLHeadingElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const headingId = `${drawerDomId(id)}-title`

  useEffect(() => {
    if (isOpen) headingRef.current?.focus({ preventScroll: true })
  }, [isOpen])

  // Swipe toward the edge on the sheet's grab handle closes it.
  const handleSwipe = useDrawerSwipe({
    enabled: isOpen,
    onUp: edge === 'top' ? () => close(true) : undefined,
    onDown: edge === 'bottom' ? () => close(true) : undefined,
  })

  function onKeyDown(event: KeyboardEvent<HTMLElement>): void {
    if (event.key !== 'Tab' || !isOpen || rootRef.current === null) return
    const items = Array.from(rootRef.current.querySelectorAll<HTMLElement>(FOCUSABLE))
      .filter((el) => el.offsetParent !== null || el === document.activeElement)
    const first = items[0]
    const last = items[items.length - 1]
    if (first === undefined || last === undefined) return
    const active = document.activeElement
    if (event.shiftKey && (active === first || active === headingRef.current)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && active === last) {
      event.preventDefault()
      first.focus()
    }
  }

  // Closed drawers are inert once the layout is known (CSS visibility covers the first paint).
  const inert = !isOpen && layout !== null

  return (
    <div
      ref={rootRef}
      id={drawerDomId(id)}
      className={cx(styles.drawer, styles[edge], className)}
      data-drawer={id}
      data-open={isOpen ? '' : undefined}
      aria-labelledby={headingId}
      role={isOpen ? 'dialog' : undefined}
      aria-modal={isOpen ? true : undefined}
      inert={inert}
      onKeyDown={onKeyDown}
    >
      {edge === 'bottom' ? (
        <div className={styles.handle} {...handleSwipe} aria-hidden="true"><span /></div>
      ) : null}
      <header className={styles.header}>
        <h2 ref={headingRef} id={headingId} tabIndex={-1} className={styles.title}>{title}</h2>
        <Button
          variant="icon"
          aria-label="Close panel"
          className={styles.close}
          onClick={() => close(true)}
        >
          <Icon name="close" />
        </Button>
      </header>
      <div className={styles.body}>{children}</div>
      {edge === 'top' ? (
        <div className={styles.handle} {...handleSwipe} aria-hidden="true"><span /></div>
      ) : null}
    </div>
  )
}
