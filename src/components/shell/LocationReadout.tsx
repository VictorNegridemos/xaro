// Static location readout on the /location page (no star map, [O2]; plan 7.6). Server component.
import { cx } from '@/components/ui/cx'
import { LOCATION_READOUT } from '@/lib/ship-constants'
import styles from './panels.module.scss'

export function LocationReadout(): React.JSX.Element {
  return (
    <>
      <dl className={styles.location}>
        {LOCATION_READOUT.map((row) => (
          <div key={row.label} className={cx(styles.kv, styles.locationRow, row.emphasis && styles.emphasis)}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
      <p className={styles.locationFoot} aria-hidden="true">
        <span>NAV LOCK</span><span>— — —</span><span>DRIFT</span>
      </p>
    </>
  )
}
