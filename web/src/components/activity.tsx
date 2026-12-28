// The code of a project and what the AI used for it, on the Dashboard and on the Overview of a project.
import { Nothing, useClock } from '@/components/bits'
import { Panel } from '@/components/panels'
import { Dates, dayName, DayBars, minute, Weeks } from '@/components/stats'
import { Skeleton } from '@/components/ui/skeleton'
import { useRead, useStore, type Activity, type Project } from '@/lib/api'
import { activityOf, dollars, lastWeek, plural, short, whole } from '@/lib/format'
import { cn } from '@/lib/utils'

/** Read again every five minutes, and when a project is added or removed. It takes longer than the other numbers, so it comes by itself. */
export function useActivity() {
  const { state } = useStore()
  useClock()
  return useRead<Activity>('/activity', `${Math.floor(minute() / 5)} ${state.projects.map((project) => project.id).join()}`)
}

const plus = (lines?: number) => (lines ? `+${whole(lines)}` : lines)
const minus = (lines?: number) => (lines ? `−${whole(lines)}` : lines)
// Apart enough in light and dark also without telling red from green. Added goes up and removed goes down as well.
const ADDED = 'bg-[#1f9d8a] dark:bg-[#22a98a]'
const REMOVED = 'bg-[#dc2626] dark:bg-[#e5484d]'

export function ActivityNumbers({ data, error, ids }: { data?: Activity; error: string; ids: string[] }) {
  const total = activityOf(data, ids)
  if (!data || !total) return (
    <Panel title="Code and AI use" className="shrink-0">
      {error ? <p className="px-5 pb-5 text-muted-foreground">These numbers could not be read. If Orkovo was just updated, start it again.</p> : (
        <div className="@container px-5 pb-5">
          <p role="status" className="text-muted-foreground">Counting the lines of code and reading the chats</p>
          {/* As high as the two panels that come, side by side or one above the other. */}
          <div className="mt-3 grid gap-5 @4xl:grid-cols-2"><Skeleton className="h-108 rounded-xl @4xl:h-99" /><Skeleton className="h-108 rounded-xl @4xl:h-99" /></div>
        </div>
      )}
    </Panel>
  )
  const { days } = data
  const unpriced = lastWeek(total.unpriced)!
  const notes = [
    total.withoutGit > 0 && (ids.length === 1 ? 'This folder does not use Git, so its changes are not known.' : `${plural(total.withoutGit, 'folder does', 'folders do')} not use Git, so changes there are not known.`),
    total.notRead > 0 && (ids.length === 1 ? 'The code in this folder could not be read.' : `${plural(total.notRead, 'folder')} could not be read, and its code is not counted.`),
  ].filter(Boolean)
  const used = total.prompts.some(Boolean) || total.cost.some(Boolean)
  return (
    <div className="@container shrink-0">
      <div className="grid gap-5 @4xl:grid-cols-2">
        <Panel title="Code" how="Code files only: no documents, data, lock files or built files. Changes are from commits on the branch that is checked out. Counted every 10 minutes." foot={notes.length > 0 && notes.join(' ')}>
          <Numbers
            lead={['Lines of code', total.lines === undefined ? undefined : whole(total.lines)]}
            rest={[
              ['Added in 7 days', plus(lastWeek(total.added)), 'text-tone-green-fg'],
              ['Removed in 7 days', minus(lastWeek(total.removed)), 'text-tone-red-fg'],
              ['Not committed yet', total.dirty && `+${short(total.dirty.added)} −${short(total.dirty.removed)}`],
            ]}
          />
          {total.added && total.removed && (
            total.added.some(Boolean) || total.removed.some(Boolean)
              ? <Changes days={days} added={total.added} removed={total.removed} />
              : <Nothing>No code was committed in the last 14 days.</Nothing>
          )}
        </Panel>
        <Panel
          title="AI use"
          how="Claude does not report credits for a plan, so the cost is an estimate: what the same tokens would cost at Anthropic’s API prices. Prompts are from every chat and task step; tokens and cost are Claude’s only."
          foot={unpriced > 0 && `${short(unpriced)} tokens in 7 days were for a model without a known price, and are not in the cost.`}
        >
          <Numbers
            lead={['Prompts in 7 days', whole(lastWeek(total.prompts)!)]}
            rest={[
              ['Estimated cost in 7 days', dollars(lastWeek(total.cost)!)],
              ['Tokens read in 7 days', short(lastWeek(total.read)!)],
              ['Tokens written in 7 days', short(lastWeek(total.written)!)],
            ]}
          />
          <div className="@container border-t">
            {used && <Weeks className="justify-end px-5 pt-3" />}
            <div className="grid @lg:grid-cols-2">
              <Daily title="Prompts per day" days={days} values={total.prompts} none="No prompts in the last 14 days." />
              <Daily title="Estimated cost per day" days={days} values={total.cost} show={dollars} none="No cost in the last 14 days." />
            </div>
          </div>
        </Panel>
      </div>
    </div>
  )
}

/** One big number, and under it the smaller ones. A colour is only for one that is not zero. */
function Numbers({ lead, rest }: { lead: [label: string, value?: string]; rest: [label: string, value?: string | number, colour?: string][] }) {
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-4 px-5 pb-4">
      <div className="flex w-full flex-col-reverse">
        <dt className="text-[13px] text-muted-foreground">{lead[0]}</dt>
        <dd className="text-4xl font-semibold tracking-tight">{lead[1] ?? '–'}</dd>
      </div>
      {rest.map(([label, value, colour]) => (
        <div key={label} className="flex flex-col-reverse justify-end">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className={cn('text-xl font-semibold tracking-tight whitespace-nowrap', value ? colour : '')}>{value ?? '–'}</dd>
        </div>
      ))}
    </dl>
  )
}

function Daily({ title, days, values, show, none }: { title: string; days: string[]; values: number[]; show?: (value: number) => string; none: string }) {
  return (
    <div className="min-w-0">
      {values.some(Boolean) ? <DayBars days={days} values={values} show={show} title={title} label={title} legend={false} className="pt-3" /> : (
        <>
          <h3 className="px-5 pt-3 text-[13px] text-muted-foreground">{title}</h3>
          <p className="px-5 py-6 text-muted-foreground">{none}</p>
        </>
      )}
    </div>
  )
}

/** Lines added above the middle line and removed below it, on the same scale. */
function Changes({ days, added, removed }: { days: string[]; added: number[]; removed: number[] }) {
  const tallest = [Math.max(...added), Math.max(...removed)]
  const peaks = [added.lastIndexOf(tallest[0]), removed.lastIndexOf(tallest[1])]
  // Each side is as high as its own tallest day needs, so little is left empty. The smaller one keeps some room.
  const [up, down] = tallest.map((side) => Math.max(side, Math.max(...tallest) / 5))
  const tall = (lines: number, side: number) => (lines ? `max(2px, ${(lines / side) * 100}%)` : '0px')
  return (
    <div className="border-t px-5 pt-3 pb-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted-foreground">
        <h3 className="mr-auto">Lines changed per day</h3>
        {[['Added', ADDED], ['Removed', REMOVED]].map(([name, colour]) => <span key={name} className="flex items-center gap-1.5 text-xs"><span aria-hidden className={cn('size-2.5 rounded-[3px]', colour)} />{name}</span>)}
      </div>
      <ol aria-label="Lines added and removed on each day" className="mt-2 flex h-44 gap-0.5">
        {days.map((day, at) => (
          <li key={day} className="group relative flex min-w-0 flex-1 flex-col py-5">
            <span className="sr-only">{dayName(day, 'short')}: {added[at]} added, {removed[at]} removed</span>
            <span aria-hidden className={cn('pointer-events-none absolute top-0 z-10 hidden rounded-md border bg-popover px-2 py-1 text-xs whitespace-nowrap shadow-sm group-hover:block', at < 3 ? 'left-0' : at > days.length - 4 ? 'right-0' : 'left-1/2 -translate-x-1/2')}>
              <span className="font-medium tabular-nums">+{whole(added[at])} −{whole(removed[at])}</span> <span className="text-muted-foreground">on {dayName(day, 'short')}</span>
            </span>
            <span aria-hidden className="relative flex min-h-0 basis-0 flex-col items-center justify-end border-b" style={{ flexGrow: up }}>
              {at === peaks[0] && added[at] > 0 && <span className="absolute mb-0.5 text-xs whitespace-nowrap text-muted-foreground tabular-nums group-hover:hidden" style={{ bottom: tall(added[at], up) }}>+{short(added[at])}</span>}
              <span className={cn('w-full max-w-6 origin-bottom rounded-t-[4px] motion-safe:animate-grow', ADDED)} style={{ height: tall(added[at], up) }} />
            </span>
            <span aria-hidden className="relative flex min-h-0 basis-0 flex-col items-center" style={{ flexGrow: down }}>
              <span className={cn('w-full max-w-6 origin-top rounded-b-[4px] motion-safe:animate-grow', REMOVED)} style={{ height: tall(removed[at], down) }} />
              {at === peaks[1] && removed[at] > 0 && <span className="absolute mt-0.5 text-xs whitespace-nowrap text-muted-foreground tabular-nums" style={{ top: tall(removed[at], down) }}>−{short(removed[at])}</span>}
            </span>
          </li>
        ))}
      </ol>
      <Dates days={days} />
    </div>
  )
}

const COLUMNS = ['Lines of code', 'Added', 'Removed', 'Prompts', 'Estimated cost']

export function ActivityByProject({ data, projects }: { data?: Activity; projects: Project[] }) {
  return (
    <Panel title="Code and AI use by project" foot="Lines of code are as they are now. The rest is for the last 7 days.">
      <div className="@container overflow-x-auto border-t">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="text-xs text-muted-foreground *:px-1.5 *:py-2.5 *:align-bottom *:font-medium">
              <th scope="col" className="pl-4! text-left">Project</th>
              {COLUMNS.map((name) => <th key={name} scope="col" className="text-right last:pr-4!">{name}</th>)}
            </tr>
          </thead>
          <tbody>
            {projects.map((project) => {
              const one = activityOf(data, [project.id]) // dashes while it is read
              const values = one && [
                one.lines === undefined ? undefined : whole(one.lines),
                plus(lastWeek(one.added)), minus(lastWeek(one.removed)),
                whole(lastWeek(one.prompts)!), dollars(lastWeek(one.cost)!),
              ]
              return (
                <tr key={project.id} className="border-t tabular-nums *:px-1.5 *:py-3 hover:bg-muted/40">
                  <th scope="row" className="pl-4! text-left font-normal">
                    <a href={`#/projects/${project.id}`} title={project.name} className="block max-w-36 truncate rounded text-sm font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 @5xl:max-w-64">{project.name}</a>
                  </th>
                  {COLUMNS.map((name, at) => <td key={name} className={cn('text-right whitespace-nowrap last:pr-4!', !values?.[at] && 'text-muted-foreground')}>{values?.[at] ?? '–'}</td>)}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}
