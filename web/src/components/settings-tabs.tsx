import type { ReactNode } from 'react'
import { PageTabs } from '@/components/bits'
import { Page } from '@/components/page'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { go, useStore, type Side } from '@/lib/api'
import { SPACE } from '@/lib/format'

const TABS = [{ id: '', name: 'AI accounts' }, { id: '/factory', name: 'Factory' }, { id: '/standards', name: 'Standards' }, { id: '/design', name: 'Design systems' }, { id: '/computer', name: 'This computer' }]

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

/** One part of the settings. All parts are next to the title. */
export function SettingsPage({ part, about, className, children }: { part: string; about?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <Page title={useSettings().title} about={about} className={className} badge={<PageTabs label="Parts of the settings" value={part} tabs={TABS} onChange={(tab) => go(`/settings${tab}`)} />}>
      {children}
    </Page>
  )
}
