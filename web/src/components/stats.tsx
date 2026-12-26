// The numbers on the Dashboard and on the Overview of a project: how they are read, the row of figures and the chart.
import { Nothing, Section, useClock } from '@/components/bits'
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
/** Big numbers in a row, each with what it counts. A missing one shows a dash, and a colour is only for one that is not zero. */
export function Figures({ items, bare }: { items: [label: string, value: number | string | undefined, tone?: keyof typeof TONES][]; /** Inside a box that has its own border. */ bare?: boolean }) {
  return (
    <dl className={cn('flex flex-wrap gap-px overflow-hidden bg-border', !bare && 'rounded-xl border')}>
      {items.map(([label, value, tone]) => (
        // At most four in a line.
        <div key={label} className="flex min-w-36 flex-1 basis-[23%] flex-col-reverse justify-end gap-0.5 bg-card px-5 py-4">
          <dt className="text-[13px] text-muted-foreground">{label}</dt>
          <dd className={cn('text-3xl font-semibold tracking-tight whitespace-nowrap', tone && value ? TONES[tone] : '')}>{value ?? '–'}</dd>
        </div>
      ))}
    </dl>
  )
}

// With a time, or the day would be read as midnight in London.
export const dayName = (day: string, weekday?: 'short') => new Date(`${day}T00:00`).toLocaleDateString('en-GB', { weekday, day: 'numeric', month: 'short' })
const height = (value: number, most: number) => (value ? `max(2px, ${(value / most) * 100}%)` : '0px')
/** What a day says when the mouse is on it. Near an end it stays inside the chart. */
const tip = (at: number, count: number) => cn('pointer-events-none absolute z-10 hidden rounded-md border bg-popover px-2 py-1 text-xs whitespace-nowrap shadow-sm group-hover:block', at < 3 ? 'left-0' : at > count - 4 ? 'right-0' : 'left-1/2 -translate-x-1/2')
export const Dates = ({ days }: { days: string[] }) => <div aria-hidden className="flex justify-between pt-1.5 text-xs text-muted-foreground"><span>{dayName(days[0])}</span><span>{dayName(days.at(-1)!)}</span></div>

/** One bar for each day, with the highest one named. */
export function DayBars({ days, values, label, show = String }: { days: string[]; values: number[]; label: string; show?: (value: number) => string }) {
  const most = Math.max(0, ...values)
  const peak = values.lastIndexOf(most)
  return (
    <div className="px-5 pt-2 pb-3">
      <ol aria-label={label} className="flex h-36 gap-0.5 border-b pt-7">
        {values.map((value, at) => (
          // The whole height of a day answers to the mouse, not only its bar.
          <li key={days[at]} className="group relative flex min-w-0 flex-1 flex-col items-center justify-end">
            <span className="sr-only">{dayName(days[at], 'short')}: {show(value)}</span>
            <span aria-hidden className={cn(tip(at, days.length), 'mb-1.5')} style={{ bottom: height(value, most) }}>
              <span className="font-medium tabular-nums">{show(value)}</span> <span className="text-muted-foreground">on {dayName(days[at], 'short')}</span>
            </span>
            {at === peak && <span aria-hidden className="absolute mb-1 text-xs whitespace-nowrap text-muted-foreground tabular-nums group-hover:hidden" style={{ bottom: height(value, most) }}>{show(value)}</span>}
            <span aria-hidden className="w-full max-w-6 rounded-t-[4px] bg-muted-foreground group-hover:bg-foreground" style={{ height: height(value, most) }} />
          </li>
        ))}
      </ol>
      <Dates days={days} />
    </div>
  )
}

/** Finished tasks for each of the last 14 days. */
export function DoneChart({ days, perDay, error }: { days?: string[]; perDay?: number[]; error: string }) {
  return (
    <Section title="Finished per day" about="Tasks finished in the last 14 days.">
      {!days || !perDay ? <Nothing>{error ? 'These numbers could not be read.' : 'Reading the numbers'}</Nothing>
        : !perDay.some(Boolean) ? <Nothing>No task was finished in the last 14 days.</Nothing>
        : <DayBars days={days} values={perDay} label="Finished tasks on each day" />}
    </Section>
  )
}
