// How much of a plan is used, in the menu and beside a chat.
import type { Limit } from '@/lib/api'
import { when } from '@/lib/format'
import { cn } from '@/lib/utils'

export const Meter = ({ label, used, className }: { label: string; used: number; className?: string }) => <span role="meter" aria-label={label} aria-valuenow={used} aria-valuemin={0} aria-valuemax={100} className={cn('block h-1 overflow-hidden rounded-full bg-track', className)}><span className={cn('block h-full rounded-full', used >= 90 ? 'bg-tone-amber' : 'bg-muted-foreground')} style={{ width: `${Math.min(100, used)}%` }} /></span>

/** One limit: how much of it is used, and when it starts again. `name` is what shows, `label` says it in full. `note` is one more line. */
export const LimitRow = ({ name, label = name, limit, note }: { name: string; label?: string; limit: Limit; note?: string }) => (
  <div className="flex flex-col gap-1.5">
    <div className="flex justify-between gap-3"><span className="font-medium">{name}</span><span className="text-muted-foreground tabular-nums">{limit.used}% used</span></div>
    <Meter label={label} used={limit.used} className="h-[5px]" />
    {note && <span className="tabular-nums">{note}</span>}
    {limit.resets && <span className="text-muted-foreground">Starts again {when(limit.resets)}</span>}
  </div>
)
