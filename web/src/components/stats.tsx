// The numbers on the Dashboard and on the Overview of a project: how they are read, the tiles of figures and the charts.
import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { useClock } from '@/components/bits'
import { Skeleton } from '@/components/ui/skeleton'
import { useRead, useStore, type Stats } from '@/lib/api'
import { cn } from '@/lib/utils'

export const minute = () => Math.floor(Date.now() / 60_000)

/** What was done. Read again when a task changes, and each minute, as a chat changes no task and a new day starts. */
export function useStats() {
  const { state } = useStore()
  useClock()
  const newest = state.tasks.reduce((latest, task) => (task.updatedAt > latest ? task.updatedAt : latest), '')
  // How many there are too, because removing a task changes no time.
  return useRead<Stats>('/stats', `${newest} ${state.tasks.length} ${minute()}`)
}

const TONES = { amber: 'text-tone-amber-fg', green: 'text-tone-green-fg', red: 'text-tone-red-fg' }
const TINTS = { amber: 'border-tone-amber-line bg-tone-amber-bg', green: 'border-tone-green-line bg-tone-green-bg', red: 'border-tone-red-line bg-tone-red-bg' }
type Colour = keyof typeof TONES
type Figure = { label: string; value?: ReactNode; tone?: Colour; icon: LucideIcon; href?: string; /** A small line under the number. */ note?: ReactNode }

/**
 * Big numbers, each with what it counts, as tiles. A missing one shows a dash. A colour and a tinted tile are only for one
 * that is not zero, and the icon and the name say what it is without them.
 */
export function Figures({ items }: { items: Figure[] }) {
  return (
    <div className="@container shrink-0">
      <dl className="grid grid-cols-2 gap-3 @2xl:grid-cols-4">
        {items.map(({ label, value, tone, icon: Icon, href, note }) => {
          const lit = tone && value ? tone : undefined
          return (
            <div key={label} className={cn('relative flex min-w-0 flex-col gap-1.5 rounded-2xl border bg-card p-4 shadow-xs', lit && TINTS[lit], href && 'transition-[border-color,box-shadow] hover:border-ring hover:shadow-md')}>
              <dt className="flex items-center gap-2 text-[13px] text-muted-foreground">
                <Icon aria-hidden className={cn('size-4 shrink-0', lit && TONES[lit])} />
                {/* The link covers the whole tile. */}
                {href ? <a href={href} className="outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50">{label}</a> : label}
              </dt>
              <dd className={cn('text-3xl font-semibold tracking-tight whitespace-nowrap', lit && TONES[lit])}>{value ?? '–'}</dd>
              {/* Room for two lines where four narrow tiles stand side by side, so nothing moves when the number comes. */}
              {note && <dd className="text-xs text-muted-foreground @2xl:min-h-8 @4xl:min-h-4">{note}</dd>}
            </div>
          )
        })}
      </dl>
    </div>
  )
}

// With a time, or the day would be read as midnight in London.
export const dayName = (day: string, weekday?: 'short') => new Date(`${day}T00:00`).toLocaleDateString('en-GB', { weekday, day: 'numeric', month: 'short' })
const height = (value: number, most: number) => (value ? `max(2px, ${(value / most) * 100}%)` : '0px')
/** What a day says when the mouse is on it. Near an end it stays inside the chart. */
const tip = (at: number, count: number) => cn('pointer-events-none absolute z-10 hidden rounded-md border bg-popover px-2 py-1 text-xs whitespace-nowrap shadow-sm group-hover:block', at < 3 ? 'left-0' : at > count - 4 ? 'right-0' : 'left-1/2 -translate-x-1/2')
export const Dates = ({ days }: { days: string[] }) => <div aria-hidden className="flex justify-between pt-1.5 text-xs text-muted-foreground"><span>{dayName(days[0])}</span><span>{dayName(days.at(-1)!)}</span></div>

/** The last 7 days have the strong colour, the 7 before them the soft one. */
const shade = (at: number, count: number) => (at < count - 7 ? 'bg-data-before' : 'bg-data')
/** Says which colour of the bars is which week. */
export const Weeks = ({ className }: { className?: string }) => (
  <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground', className)}>
    {[['Last 7 days', 'bg-data'], ['7 days before', 'bg-data-before']].map(([name, colour]) => <span key={name} className="flex items-center gap-1.5"><span aria-hidden className={cn('size-2.5 rounded-[3px]', colour)} />{name}</span>)}
  </div>
)

/** One bar for each day, with the highest one named. */
export function DayBars({ days, values, label, show = String, title, legend = true, className }: { days: string[]; values: number[]; label: string; show?: (value: number) => string; /** A heading above the bars. */ title?: string; /** Off where one legend is shared. */ legend?: boolean; className?: string }) {
  const most = Math.max(0, ...values)
  const peak = values.lastIndexOf(most)
  return (
    <div className={cn('px-5 pt-2 pb-3', className)}>
      {(title || legend) && (
        <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1">
          {title && <h3 className="mr-auto text-[13px] text-muted-foreground">{title}</h3>}
          {legend && <Weeks />}
        </div>
      )}
      <ol aria-label={label} className="flex h-36 gap-0.5 border-b pt-7">
        {values.map((value, at) => (
          // The whole height of a day answers to the mouse, not only its bar.
          <li key={days[at]} className="group relative flex min-w-0 flex-1 flex-col items-center justify-end">
            <span className="sr-only">{dayName(days[at], 'short')}: {show(value)}</span>
            <span aria-hidden className={cn(tip(at, days.length), 'mb-1.5')} style={{ bottom: height(value, most) }}>
              <span className="font-medium tabular-nums">{show(value)}</span> <span className="text-muted-foreground">on {dayName(days[at], 'short')}</span>
            </span>
            {at === peak && <span aria-hidden className="absolute mb-1 text-xs whitespace-nowrap text-muted-foreground tabular-nums group-hover:hidden" style={{ bottom: height(value, most) }}>{show(value)}</span>}
            <span aria-hidden className={cn('w-full max-w-6 origin-bottom rounded-t-[4px] group-hover:brightness-85 motion-safe:animate-grow dark:group-hover:brightness-125', shade(at, values.length))} style={{ height: height(value, most) }} />
          </li>
        ))}
      </ol>
      <Dates days={days} />
    </div>
  )
}

/** The same days, small and without labels, with one sentence for a screen reader. Without values it only keeps its place. */
export function Spark({ values, label }: { values?: number[]; label: string }) {
  const most = Math.max(0, ...(values ?? []))
  return (
    <div className="flex h-7 items-end justify-between gap-0.5">
      <span className="sr-only">{label}</span>
      {/* A day with nothing keeps a short grey mark, so the two weeks can still be told apart. */}
      {values?.map((value, at) => <span key={at} aria-hidden className={cn('max-w-6 min-w-0 flex-1 origin-bottom rounded-t-[2px] motion-safe:animate-grow', value ? shade(at, values.length) : 'bg-track')} style={{ height: value ? height(value, most) : 2 }} />)}
    </div>
  )
}

/** Finished tasks for each of the last 14 days, for the panel at the top, or why there is no chart. */
export function FinishedDays({ days, perDay, error }: { days?: string[]; perDay?: number[]; error: string }) {
  if (days && perDay?.some(Boolean)) return <DayBars className="p-0" title="Tasks finished in the last 14 days" days={days} values={perDay} label="Finished tasks on each day" />
  return (
    // As high as the chart, so the page does not jump.
    <div className="relative grid min-h-46.5 place-items-center text-center text-sm text-muted-foreground">
      {!perDay && !error && <Skeleton className="absolute inset-0 rounded-xl" />}
      <p className="relative">{perDay ? 'No task was finished in the last 14 days.' : error ? 'These numbers could not be read.' : 'Reading the numbers'}</p>
    </div>
  )
}
