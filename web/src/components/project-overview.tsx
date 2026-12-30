// The Overview tab of a project: what needs you, what goes on, its plans, what was finished each day and what the folder is.
import { useState } from 'react'
import { SquarePenIcon } from 'lucide-react'
import { SmallHead, StateWord, TaskLine } from '@/components/bits'
import { JiraTrouble } from '@/components/jira'
import { Unsent } from '@/components/message-box'
import { dayName, Figures, useStats } from '@/components/stats'
import { PlanBar, plansOf } from '@/components/task-extras'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useRead, useStore, type Context, type Project, type Task } from '@/lib/api'
import { ago, countsOf, goingOf, headlineOf, plural, progressText, totalOf } from '@/lib/format'
import { cn } from '@/lib/utils'

/** The tasks that are listed here, at most. The rest is on the Chats page. */
const MOST = 6

export function ProjectOverview({ project }: { project: Project }) {
  const { tasks: every } = useStore()
  const { data, error } = useStats()
  const context = useRead<Context>(`/projects/${project.id}/context`, `${project.filesAt} ${project.notes}`)
  // The page already says that the folder is gone.
  const gone = project.missing || context.data?.missing
  const tasks = every.filter((task) => task.projectId === project.id)
  const now = countsOf(tasks)
  const total = totalOf(data, [project.id])
  const going = (['you', 'check', 'working'] as const).flatMap((group) => tasks.filter((task) => goingOf(task) === group).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
  const about = context.data && (context.data.description || 'This folder has no README or CLAUDE.md that says what it is.')
  return (
    <>
      <JiraTrouble project={project} />
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-60 flex-1">
          <h2 className="text-[22px] leading-snug font-semibold tracking-tight">{headlineOf(now)}</h2>
          {!gone && (about ? <p title={about} className="line-clamp-2 text-sm text-muted-foreground wrap-anywhere">{about}</p> : !context.error && <Skeleton className="mt-1 h-3.5 w-72 max-w-full" />)}
        </div>
        <Button asChild><a href={`#/projects/${project.id}/chat/new`}><SquarePenIcon data-icon="inline-start" />New chat<Unsent id={`new chat ${project.id}`} className="text-primary-foreground/70" /></a></Button>
      </div>
      <Figures items={[
        { label: 'Needs you', value: now.you, tone: 'amber' },
        { label: 'Working now', value: now.working },
        { label: 'Ready to check', value: now.check, tone: 'green' },
        { label: 'Done in 7 days', value: total ? total.week : error ? undefined : <Skeleton className="h-8 w-10" /> },
      ]} />
      <section aria-label="Going on" className="shrink-0">
        <SmallHead className="text-xs" action={<a href={`#/chats/of/${project.id}`} className="rounded text-foreground underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">All tasks</a>}>Going on</SmallHead>
        {going.slice(0, MOST).map((task) => <TaskLine key={task.id} task={task} about={progressText(task)}><StateWord task={task} /></TaskLine>)}
        {!going.length && <p className="border-t py-2.5 text-[13px] text-muted-foreground">Nothing needs you here, and nothing is being worked on.</p>}
      </section>
      <Plans project={project} tasks={tasks} />
      <div className="@container shrink-0">
        <div className="grid items-start gap-x-10 gap-y-5 @xl:grid-cols-2">
          <Finished days={data?.days} perDay={total?.perDay} error={error} />
          {!gone && (
            <section aria-label="About">
              <SmallHead className="text-xs">About</SmallHead>
              {context.data ? <ContextFacts context={context.data} bare />
                : <p role="status" className="text-[13px] text-muted-foreground wrap-anywhere">{context.error ? `The folder could not be read. ${context.error}` : 'Reading the folder'}</p>}
            </section>
          )}
        </div>
      </div>
    </>
  )
}

/** A bar for each of the last 7 days. */
function Finished({ days, perDay, error }: { days?: string[]; perDay?: number[]; error: string }) {
  const week = perDay?.slice(-7)
  const most = Math.max(1, ...(week ?? []))
  return (
    <section aria-label="Finished each day">
      <SmallHead className="text-xs">Finished each day</SmallHead>
      {days && week ? (
        <ol className="flex h-21 items-end justify-between">
          {days.slice(-7).map((day, at) => (
            <li key={day} title={`${week[at]} on ${dayName(day, 'short')}`} className="flex w-10 flex-col items-center gap-1.5 text-xs text-muted-foreground">
              <span className="sr-only">{dayName(day, 'short')}: {week[at]}</span>
              <span aria-hidden className="w-5.5 origin-bottom rounded-t-[3px] bg-data motion-safe:animate-grow" style={{ height: 2 + (week[at] / most) * 54 }} />
              <span aria-hidden>{new Date(`${day}T00:00`).toLocaleDateString('en-GB', { weekday: 'short' })}</span>
            </li>
          ))}
        </ol>
      ) : error ? <p className="text-[13px] text-muted-foreground">These numbers could not be read.</p> : <Skeleton className="h-21" />}
    </section>
  )
}

/** One plan at a time: how far it is, whether it runs by itself, and its tasks, the first to start on top. */
function Plans({ project, tasks }: { project: Project; tasks: Task[] }) {
  const [chosen, setChosen] = useState('')
  const plans = plansOf(tasks)
  if (!plans.length) return null
  // The only plan there is needs no choosing.
  const plan = plans.includes(chosen) ? chosen : plans.length === 1 ? plans[0] : ''
  const mine = tasks.filter((task) => task.group === plan && task.status !== 'dismissed').sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  return (
    <section aria-label="Plans" className="flex shrink-0 flex-col gap-2.5">
      <PlanBar project={project} tasks={tasks} value={plan} onChange={setChosen} />
      {plan && (
        <>
          <span aria-hidden className="h-1 overflow-hidden rounded-full bg-track"><span className="block h-full bg-tone-green" style={{ width: `${(mine.filter((task) => task.status === 'done').length / (mine.length || 1)) * 100}%` }} /></span>
          <details>
            <summary className="w-fit cursor-pointer rounded text-[13px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">Tasks of this plan</summary>
            <div className="mt-2 max-h-80 overflow-y-auto">{mine.map((task) => <TaskLine key={task.id} task={task} about={progressText(task)}><StateWord task={task} /></TaskLine>)}</div>
          </details>
        </>
      )}
    </section>
  )
}

/** What Git and the files say about a project. */
export function ContextFacts({ context: { stack, git }, bare }: { context: Context; /** Without lines and space at the sides. */ bare?: boolean }) {
  const facts = [
    stack.length > 0 && ['Made with', stack.join(', ')],
    ...(git
      ? [['Branch', git.branch], ['Not saved yet', git.changed ? plural(git.changed, 'file') : 'Nothing'], git.worktrees.length > 0 && ['Worktrees', `${git.worktrees.length} open`], git.lastCommit && ['Last commit', `${git.lastCommit.subject}, ${ago(git.lastCommit.when)}`]]
      : [['Git', 'Not used here, so tasks work in the folder itself, one at a time']]),
  ]
  return (
    <dl className={cn('text-[13px]', !bare && 'lined')}>
      {facts.filter((fact) => !!fact).map(([name, value]) => <div key={name} className={cn('flex justify-between gap-6', bare ? 'py-0.5' : 'px-5 py-2.5')}><dt className="shrink-0 text-muted-foreground">{name}</dt><dd className="min-w-0 text-right wrap-anywhere">{value}</dd></div>)}
    </dl>
  )
}
