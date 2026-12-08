'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LogoutButton } from '@/components/auth/LogoutButton'
import { cx } from '@/components/ui/cx'
import { Icon } from '@/components/ui/icons'
import { NAV_ITEMS, type NavItem } from '@/lib/nav'
import { DrawerToggle } from './DrawerToggle'
import styles from './NavList.module.scss'
import { useShell } from './shell-context'
import { useDrawerSwipe } from './useDrawerSwipe'

function item(id: NavItem['id']): NavItem {
  const found = NAV_ITEMS.find((entry) => entry.id === id)
  if (found === undefined) throw new Error(`nav item ${id} missing`)
  return found
}

function isCurrent(pathname: string, href: string): boolean {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`)
}

export interface NavLinkProps {
  entry: NavItem
  className?: string
  /** Visible text in place of the label; the label stays the accessible name (aria-label). */
  text?: string
}

export function NavLink({ entry, className, text }: NavLinkProps): React.JSX.Element {
  const pathname = usePathname()
  const masked = text !== undefined && text !== entry.label
  return (
    <Link
      href={entry.href}
      className={cx(styles.item, className)}
      aria-current={isCurrent(pathname, entry.href) ? 'page' : undefined}
      aria-label={masked ? entry.label : undefined}
      title={masked ? undefined : entry.label}
    >
      <Icon name={entry.icon} className={styles.icon} />
      <span className={styles.label}>{masked ? text : entry.label}</span>
    </Link>
  )
}

/** Login link or Logout control, whichever applies. `loginText` masks the visible Login label. */
export function AuthControl({ loggedIn, className, loginText }: { loggedIn: boolean; className?: string; loginText?: string }): React.JSX.Element {
  return loggedIn ? (
    <div className={cx(styles.logout, className)}><LogoutButton /></div>
  ) : (
    <NavLink entry={item('login')} className={className} text={loginText} />
  )
}

/** Label of the portrait sheet toggle and title of the sheet (owner request). */
export const SHEET_LABEL = 'N/A'
/** Visible text of the Login link inside the N/A sheet; its accessible name stays "Login". */
export const SHEET_LOGIN_TEXT = '????'

/**
 * The main navigation (plan 7.4). One list for the three layouts; CSS shows and orders the items:
 * desktop  — vertical list: Crew, Location, Weapon creator, Add entry*, Import*, Login / Logout
 *            (Home is the ship bar's brand link);
 * landscape — left icon rail: Home, Crew, Location, Weapon creator, Add entry*, Import*, Login / Logout;
 * portrait — bottom row of five: Crew, Location, Home, Weapon creator, N/A (sheet: Add entry*, Import*,
 *            Login / Logout). Swiping the row up opens the N/A sheet.
 */
export function NavList({ loggedIn }: { loggedIn: boolean }): React.JSX.Element {
  const { layout, open, openDrawer } = useShell()
  const swipe = useDrawerSwipe({
    enabled: layout === 'portrait' && open === null,
    onUp: () => openDrawer('menu'),
  })

  return (
    <nav className={styles.nav} aria-label="Main" {...swipe}>
      <ul className={styles.list}>
        <li className={cx(styles.li, styles.home)}><NavLink entry={item('home')} /></li>
        <li className={cx(styles.li, styles.crew)}><NavLink entry={item('crew')} /></li>
        <li className={cx(styles.li, styles.location)}><NavLink entry={item('location')} /></li>
        <li className={cx(styles.li, styles.weapon)}><NavLink entry={item('weapon')} /></li>
        {loggedIn ? (
          <>
            <li className={cx(styles.li, styles.secondary)}><NavLink entry={item('new-entry')} /></li>
            <li className={cx(styles.li, styles.secondary)}><NavLink entry={item('import')} /></li>
          </>
        ) : null}
        <li className={cx(styles.li, styles.auth)}><AuthControl loggedIn={loggedIn} className={styles.authItem} /></li>
        <li className={cx(styles.li, styles.menu)}><DrawerToggle drawer="menu" label={SHEET_LABEL} icon="menu" /></li>
      </ul>
    </nav>
  )
}

/** Portrait N/A sheet: Add entry*, Import*, Login (shown as "????") / Logout. */
export function MenuList({ loggedIn }: { loggedIn: boolean }): React.JSX.Element {
  return (
    <ul className={styles.menuList}>
      {loggedIn ? (
        <>
          <li><NavLink entry={item('new-entry')} className={styles.menuItem} /></li>
          <li><NavLink entry={item('import')} className={styles.menuItem} /></li>
        </>
      ) : null}
      <li><AuthControl loggedIn={loggedIn} className={styles.menuItem} loginText={SHEET_LOGIN_TEXT} /></li>
    </ul>
  )
}
