import type { Metadata } from 'next'

import { CrewList } from '@/components/shell/CrewList'
import { PageFrame } from '@/components/shell/PageFrame'
import styles from '@/components/shell/panels.module.scss'
import { Panel } from '@/components/ui/Panel'
import { getCrewManifest } from '@/lib/data/shell'

export const metadata: Metadata = {
  title: 'Crew manifest — X\'aro',
}

// Content only: the shell comes from the root layout. Read at request time like every route (K14).
export default async function CrewPage() {
  const { crew, ok } = await getCrewManifest()
  return (
    <PageFrame title="Crew manifest" kicker="Personnel · aboard">
      <Panel title={ok ? `${crew.length} on record` : 'Manifest'} className={styles.flush}>
        <CrewList crew={crew} ok={ok} />
      </Panel>
    </PageFrame>
  )
}
