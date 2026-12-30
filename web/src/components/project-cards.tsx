// The projects of the Dashboard as cards: what goes on in each, and what was done there.
import type { ReactNode } from 'react'
import { Word } from '@/components/bits'
import { Spark } from '@/components/stats'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useStore, type Activity, type Project } from '@/lib/api'
import { activityOf, ago, dollars, duration, lastWeek, whole, type countsOf, type totalOf } from '@/lib/format'
import { chatsOf } from '@/lib/kept'
import { cn } from '@/lib/utils'

/** A project with its numbers. `done` is nothing while they are read. */
export type ProjectLine = ReturnType<typeof countsOf> & { project: Project; last: string; done: ReturnType<typeof totalOf> }

type Extra = { activity?: Activity; /** The finished tasks are still read. */ reading: boolean }

export function ProjectCards({ lines, ...extra }: { lines: ProjectLine[] } & Extra) {
  return (
    <div className="@container">
      <ul className="grid gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
        {lines.map((line) => <Card key={line.project.id} {...line} {...extra} />)}
      </ul>
    </div>
  )
}

function Card({ project, last, you, working, check, next, done, activity, reading }: ProjectLine & Extra) {
  const used = activityOf(activity, [project.id])
  const { state } = useStore()
  return (
    <li className="relative flex min-w-0 flex-col gap-3 rounded-2xl border bg-card p-4 text-sm shadow-xs transition-[border-color,box-shadow] hover:border-ring hover:shadow-md">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {/* The link covers the whole card. */}
          <h3 className="flex"><a href={`#/projects/${project.id}`} title={project.name} className="min-w-0 truncate text-[15px] font-semibold tracking-tight outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50">{project.name}</a></h3>
          {project.missing && <p className="text-xs text-tone-red-fg">Folder is gone</p>}
        </div>
        <Button asChild variant="outline" size="xs" className="relative"><a href={`#${chatsOf(project.id, state.tasks)}`}>Chat<span className="sr-only"> in {project.name}</span></a></Button>
      </div>
      <p className="flex flex-wrap gap-x-3 gap-y-1">
        {you > 0 && <Word tone="amber">{you} {you === 1 ? 'needs' : 'need'} you</Word>}
        {working > 0 && <Word tone="blue" live>{working} working</Word>}
        {check > 0 && <Word tone="green">{check} to check</Word>}
        {next > 0 && <Word>{next} up next</Word>}
        {you + working + check + next === 0 && <Word>Nothing going on</Word>}
      </p>
      {reading ? <Skeleton className="h-7" />
        : <Spark values={done?.perDay} label={done ? `Tasks finished per day: ${done.week} in the last 7 days, ${lastWeek(done.perDay.slice(0, -7))} in the 7 days before.` : 'Finished tasks could not be read.'} />}
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5 border-t pt-3">
        <Fact name="Done in 7 days">{done?.week}</Fact>
        <Fact name="AI worked in 7 days">{done && duration(done.worked)}</Fact>
        <Fact name="Lines of code">{used?.lines === undefined ? undefined : whole(used.lines)}</Fact>
        <Fact name="Changed in 7 days">
          {used?.added && used.removed && <><Lines sign="+" count={lastWeek(used.added)!} className="text-tone-green-fg" /> <Lines sign="−" count={lastWeek(used.removed)!} className="text-tone-red-fg" /></>}
        </Fact>
        <Fact name="Prompts in 7 days">{used && whole(lastWeek(used.prompts)!)}</Fact>
        <Fact name="Estimated cost in 7 days">{used && dollars(lastWeek(used.cost)!)}</Fact>
      </dl>
      <p className="mt-auto text-xs text-muted-foreground">Last activity: {done ? ago(last) || 'Nothing yet' : '–'}</p>
    </li>
  )
}

/** One number of a card. A dash keeps its place while it is read, or when it is not known. */
const Fact = ({ name, children }: { name: string; children?: ReactNode }) => (
  <div className="min-w-0">
    <dt className="text-xs text-muted-foreground">{name}</dt>
    <dd className="truncate font-medium">{children ?? '–'}</dd>
  </div>
)

const Lines = ({ sign, count, className }: { sign: string; count: number; className: string }) => <span className={cn(count ? className : 'text-muted-foreground')}>{sign}{whole(count)}</span>
