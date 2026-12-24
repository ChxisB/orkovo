import type { ReactNode } from 'react'
import { PageTabs } from '@/components/bits'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { go, useStore, type Side } from '@/lib/api'
import { SPACE } from '@/lib/format'

const TABS = [{ id: '/standards', name: 'Standards' }, { id: '/design', name: 'Design systems' }, { id: '/computer', name: 'This computer' }]

/** The title and the way back, so it is always clear whose settings these are. */
export function useSettings() {
  const { space } = useStore()
  const title = `${SPACE[space].name} settings`
  return { title, trail: [[title, '/settings']] as [string, string][] }
}

/** Whether a standard or design system is for this side only, or for both. */
export function SideChoice({ id, value, onChange }: { id: string; value: Side; onChange: (value: Side) => void }) {
  const { space } = useStore()
  return (
    <Select value={value || 'both'} onValueChange={(next) => onChange(next === 'both' ? '' : (next as Side))}>
      <SelectTrigger id={id} className="w-full min-w-44 bg-background text-foreground"><SelectValue /></SelectTrigger>
      <SelectContent><SelectItem value={space}>Only {SPACE[space].name}</SelectItem><SelectItem value="both">Work and Personal</SelectItem></SelectContent>
    </Select>
  )
}

export function SettingsTabs({ value, children }: { value: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <PageTabs label="Parts of the settings" value={value} tabs={[{ id: '', name: 'General' }, ...TABS]} onChange={(tab) => go(`/settings${tab}`)} />
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  )
}
