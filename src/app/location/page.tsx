import type { Metadata } from 'next'

import { LocationReadout } from '@/components/shell/LocationReadout'
import { PageFrame } from '@/components/shell/PageFrame'
import styles from '@/components/shell/panels.module.scss'
import { Panel } from '@/components/ui/Panel'

export const metadata: Metadata = {
  title: 'Current location — X\'aro',
}

// Content only: the shell comes from the root layout. The readout is static ([O2]).
export default function LocationPage() {
  return (
    <PageFrame title="Current location" kicker="Navigation · readout">
      <Panel title="Position fix" className={styles.flush}>
        <LocationReadout />
      </Panel>
    </PageFrame>
  )
}
