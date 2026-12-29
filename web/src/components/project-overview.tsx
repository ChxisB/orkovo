// The Overview tab of a project: what needs you, its plans, what goes on, its code and AI use, and on the side what it is, more numbers and its newest chats.
import { useState } from 'react'
import { CircleCheckIcon, FlagIcon, HandIcon, LoaderIcon, MessageSquareIcon, PlusIcon } from 'lucide-react'
import { ActivityNumbers, useActivity } from '@/components/activity'
import { Nothing, Row, Rows, StateWord } from '@/components/bits'
import { ChatRow, useChats } from '@/components/chat'
import { JiraTrouble } from '@/components/jira'
import { Hero, Panel, StepBar } from '@/components/panels'
import { Figures, FinishedDays, useStats } from '@/components/stats'
import { PlanBar, plansOf } from '@/components/task-extras'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Spinner } from '@/components/ui/spinner'
import { useRead, useStore, withSteps, type Context, type Project, type Task } from '@/lib/api'
import { ago, countsOf, duration, goingOf, headlineOf, plural, progressText, totalOf, weekChange } from '@/lib/format'
import { peek } from '@/lib/peek'

/** The tasks that are listed here, at most. The rest is in the Chats tab. */
const MOST = 6

export function ProjectOverview({ project }: { project: Project }) {
  const { state } = useStore()
  const { data, error } = useStats()
  const activity = useActivity()
  const context = useRead<Context>(`/projects/${project.id}/context`, `${project.filesAt} ${project.notes}`)
  // The page already says that the folder is gone.
  const gone = project.missing || context.data?.missing
  // Not the tasks of the store: with a tag chosen, those leave out a project that does not have it.
  const tasks = state.tasks.filter((task) => task.projectId === project.id && task.kind === 'task').map((task) => withSteps(state, task))
  const now = countsOf(tasks)
  const total = totalOf(data, [project.id])
  /** A number that is still read keeps its place. One that could not be read shows a dash. */
  const reading = !total && !error
  const going = (['you', 'check', 'working'] as const).flatMap((group) => tasks.filter((task) => goingOf(task) === group).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
  const all = `#/projects/${project.id}/chat`
  const about = context.data && (context.data.description || 'This folder has no README or CLAUDE.md that says what it is.')
  return (
    <>
      <JiraTrouble project={project} />
      <Hero
        headline={headlineOf(now)}
        text={!gone && (about ? <p title={about} className="line-clamp-3 wrap-anywhere">{about}</p> : !context.error && <Skeleton className="h-3.5 w-72 max-w-full" />)}
        actions={<>
          <Button asChild size="lg"><a href={`#/tasks/new/${project.id}`}><PlusIcon data-icon="inline-start" />New task</a></Button>
          <Button asChild size="lg" variant="outline"><a href={`#/projects/${project.id}/chat/new`}><MessageSquareIcon data-icon="inline-start" />New chat</a></Button>
        </>}
      >
        <FinishedDays days={data?.days} perDay={total?.perDay} error={error} />
      </Hero>
      <Figures items={[
        { label: 'Needs you', value: now.you, tone: 'amber', icon: HandIcon, href: all },
        { label: 'Working now', value: now.working, icon: LoaderIcon, href: all },
        { label: 'Ready to check', value: now.check, tone: 'green', icon: CircleCheckIcon, href: all },
        { label: 'Done in the last 7 days', value: reading ? <Skeleton className="h-9 w-12" /> : total?.week, icon: FlagIcon, href: all, note: reading ? <Skeleton className="h-4 w-36 max-w-full" /> : total ? weekChange(total.perDay) : 'Could not be read' },
      ]} />
      {/* Two columns when there is room. Without it, the side comes after the main part. */}
      <div className="@container shrink-0">
        <div className="grid items-start gap-5 @4xl:grid-cols-3">
          <div className="flex min-w-0 flex-col gap-5 @4xl:col-span-2">
            <Plans project={project} tasks={tasks} />
            <Panel title="Going on" action={<a href={all} className="rounded text-[13px] text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">All tasks</a>}>
              {going.length ? (
                <Rows>
                  {going.slice(0, MOST).map((task) => <TaskRow key={task.id} task={task} />)}
                </Rows>
              ) : <Nothing>Nothing needs you here, and nothing is being worked on.</Nothing>}
            </Panel>
            <ActivityNumbers {...activity} ids={[project.id]} />
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            {!gone && <WhatItIs {...context} />}
            <Panel title="In numbers">
              <dl className="lined border-t">
                {[['Up next', now.next], ['All finished tasks', total?.done], ['AI worked in 7 days', total && duration(total.worked)]].map(([name, value]) => (
                  <div key={name} className="flex items-baseline justify-between gap-4 px-5 py-2.5">
                    <dt className="text-[13px] text-muted-foreground">{name}</dt>
                    <dd className="text-xl font-semibold tracking-tight whitespace-nowrap">{value ?? '–'}</dd>
                  </div>
                ))}
              </dl>
            </Panel>
            <Chats project={project} />
          </div>
        </div>
      </div>
    </>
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
    <Panel title="Plans">
      <Row className="border-t"><PlanBar project={project} tasks={tasks} value={plan} onChange={setChosen} /></Row>
      {plan && <Rows className="max-h-80 overflow-y-auto">{mine.map((task) => <TaskRow key={task.id} task={task} />)}</Rows>}
    </Panel>
  )
}

/** One task of a list here: the step it is at, and how it is doing. */
const TaskRow = ({ task }: { task: Task }) => (
  <Row className="relative py-3 hover:bg-muted/40">
    <div className="min-w-0 flex-1">
      {/* The link covers the whole row. */}
      <a href={`#/tasks/${task.id}`} onClick={peek(task.id)} className="block truncate font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset">{task.title}</a>
      <p className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground"><StepBar task={task} /><span className="truncate">{progressText(task)}</span></p>
    </div>
    <StateWord task={task} />
  </Row>
)

/** What Git and the files say about a project. */
export function ContextFacts({ context: { stack, git } }: { context: Context }) {
  const facts = [
    stack.length > 0 && ['Made with', stack.join(', ')],
    ...(git
      ? [['Branch', git.branch], ['Not saved yet', git.changed ? plural(git.changed, 'file') : 'Nothing'], git.worktrees.length > 0 && ['Worktrees', `${git.worktrees.length} open`], git.lastCommit && ['Last commit', `${git.lastCommit.subject}, ${ago(git.lastCommit.when)}`]]
      : [['Git', 'Not used here, so tasks work in the folder itself, one at a time']]),
  ]
  return (
    <dl className="lined text-[13px]">
      {facts.filter((fact) => !!fact).map(([name, value]) => <div key={name} className="flex justify-between gap-6 px-5 py-2.5"><dt className="shrink-0 text-muted-foreground">{name}</dt><dd className="min-w-0 text-right wrap-anywhere">{value}</dd></div>)}
    </dl>
  )
}

function WhatItIs({ data, error }: { data?: Context; error: string }) {
  return (
    <Panel title="What it is">
      <div className="border-t">
        {data ? <ContextFacts context={data} />
          : <Row role="status" className="text-muted-foreground wrap-anywhere">{error ? `The folder could not be read. ${error}` : <><Spinner />Reading the folder</>}</Row>}
      </div>
    </Panel>
  )
}

function Chats({ project }: { project: Project }) {
  const { chats } = useChats('', project.id)
  const at = `/projects/${project.id}/chat`
  // A step of a task belongs to its task. An older server sends the chats of every project.
  const newest = chats?.filter((chat) => chat.projectId === project.id && !chat.task).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 3)
  return (
    <Panel title="Chats">
      {!newest ? <Row className="justify-center border-t"><Spinner aria-label="Loading" /></Row>
        : newest.length ? <div className="border-t px-5 py-2">{newest.map((chat) => <ChatRow key={chat.id} chat={chat} at={at} short />)}</div>
        : <Nothing>No chats here yet.</Nothing>}
    </Panel>
  )
}
