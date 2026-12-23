import type { ReactNode } from 'react'
import { PageTabs } from '@/components/bits'
import { go } from '@/lib/api'

const TABS = [{ id: '', name: 'General' }, { id: '/standards', name: 'Standards' }, { id: '/design', name: 'Design systems' }]

export function SettingsTabs({ value, children }: { value: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <PageTabs label="Parts of the settings" value={value} tabs={TABS} onChange={(tab) => go(`/settings${tab}`)} />
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  )
}
