// The Overview tab of a project: what it is, its numbers, what needs a look and its newest chats.
import { PlusIcon } from 'lucide-react'
import { ActivityNumbers, useActivity } from '@/components/activity'
import { Nothing, Row, Rows, Section, StateWord } from '@/components/bits'
import { ChatRow, useChats } from '@/components/chat'
import { DoneChart, Figures, useStats } from '@/components/stats'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { useRead, useStore, withSteps, type Context, type Project } from '@/lib/api'
import { ago, countsOf, duration, goingOf, plural, totalOf } from '@/lib/format'
import { peek } from '@/lib/peek'

/** The tasks that are listed here, at most. The rest is in the Tasks tab. */
const MOST = 6

export function ProjectOverview({ project }: { project: Project }) {
  const { state } = useStore()
  const { data, error } = useStats()
  const activity = useActivity()
  // Not the tasks of the store: with a tag chosen, those leave out a project that does not have it.
  const tasks = state.tasks.filter((task) => task.projectId === project.id && task.kind === 'task').map((task) => withSteps(state, task))
  const now = countsOf(tasks)
  const total = totalOf(data, [project.id])
  const going = (['you', 'check', 'working'] as const).flatMap((group) => tasks.filter((task) => goingOf(task) === group).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
  return (
    <>
      <WhatItIs project={project} />
      <Figures items={[['Needs you', now.you, 'amber'], ['Working now', now.working], ['Ready to check', now.check, 'green'], ['Done in the last 7 days', total?.week], ['Up next', now.next], ['All finished tasks', total?.done], ['AI worked in 7 days', total && duration(total.worked)]]} />
      <DoneChart days={data?.days} perDay={total?.perDay} error={error} />
      <ActivityNumbers {...activity} ids={[project.id]} />
      <Section title="Going on" action={<a href={`#/projects/${project.id}/tasks`} className="rounded text-[13px] text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">All tasks</a>}>
        {going.length ? (
          <Rows>
            {going.slice(0, MOST).map((task) => (
              <Row key={task.id} className="relative py-3 hover:bg-muted/40">
                <a href={`#/tasks/${task.id}`} onClick={peek(task.id)} className="min-w-0 flex-1 truncate font-medium after:absolute after:inset-0">{task.title}</a>
                <StateWord task={task} />
              </Row>
            ))}
          </Rows>
        ) : <Nothing>Nothing needs you here, and nothing is being worked on.</Nothing>}
      </Section>
      <Chats project={project} />
    </>
  )
}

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
      {facts.filter((fact) => !!fact).map(([name, value]) => <div key={name} className="flex justify-between gap-6 px-5 py-2.5"><dt className="shrink-0 text-muted-foreground">{name}</dt><dd className="text-right wrap-anywhere">{value}</dd></div>)}
    </dl>
  )
}

function WhatItIs({ project }: { project: Project }) {
  const { data: context, error } = useRead<Context>(`/projects/${project.id}/context`, `${project.filesAt} ${project.notes}`)
  // The page already says that the folder is gone.
  if (project.missing || context?.missing) return null
  return (
    <Section title="What it is" about={context && (context.description || 'This folder has no README or CLAUDE.md that says what it is.')}>
      {context ? <ContextFacts context={context} />
        : <Row role="status" className="text-muted-foreground">{error ? `The folder could not be read. ${error}` : <><Spinner />Reading the folder</>}</Row>}
    </Section>
  )
}

function Chats({ project }: { project: Project }) {
  const { chats } = useChats('', project.id)
  const at = `/projects/${project.id}/chat`
  // A step of a task is in the Tasks tab. An older server sends the chats of every project.
  const newest = chats?.filter((chat) => chat.projectId === project.id && !chat.task).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 3)
  return (
    <Section title="Chats" action={<Button asChild variant="outline" size="sm"><a href={`#${at}/new`}><PlusIcon />New chat</a></Button>}>
      {!newest ? <Row className="justify-center"><Spinner aria-label="Loading" /></Row>
        : newest.length ? <div className="px-5 py-2">{newest.map((chat) => <ChatRow key={chat.id} chat={chat} at={at} short />)}</div>
        : <Nothing>No chats here yet.</Nothing>}
    </Section>
  )
}
