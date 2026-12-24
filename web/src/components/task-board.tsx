import { useState } from 'react'
import { BotIcon, CheckIcon, CircleCheckIcon, ClockIcon, ListTodoIcon, MessageSquareIcon, PlayIcon, PlusIcon, RepeatIcon, WorkflowIcon, type LucideIcon } from 'lucide-react'
import { Chip, StatusChip, useClock } from '@/components/bits'
import { TaskTags } from '@/components/task-extras'
import { TaskLink } from '@/components/task-list'
import { Button } from '@/components/ui/button'
import { useStore, type Step, type Task, type Work } from '@/lib/api'
import { activityOf, ago, busyRuns, duration, guessWork, plural, questionsOf, roundOf, since, statusOf, stepIcon, workedMs } from '@/lib/format'

export type Column = { id: string; name: string; icon: LucideIcon; step?: Step; tasks: Task[] }
/** Up next, every step of the factory, and Done, with the tasks that are there now. */
export function columnsOf(steps: Step[], tasks: Task[]): Column[] {
  const open = tasks.filter((task) => !['upcoming', 'done', 'dismissed'].includes(task.status))
  // A running task keeps the steps it started with, so its step may be gone from the factory.
  const gone = open.filter((task) => !steps.some((step) => step.id === task.step))
  return [
    { id: 'next', name: 'Up next', icon: ListTodoIcon, tasks: tasks.filter((task) => task.status === 'upcoming') },
    ...steps.map((step) => ({ id: step.id, name: step.name, icon: stepIcon(step), step, tasks: open.filter((task) => task.step === step.id) })),
    ...(gone.length ? [{ id: 'gone', name: 'Old steps', icon: WorkflowIcon, tasks: gone }] : []),
    { id: 'done', name: 'Done', icon: CircleCheckIcon, tasks: tasks.filter((task) => task.status === 'done').sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? '')) },
  ]
}

const SHOWN = 20
/** Wide columns side by side. The board scrolls to the side, each column up and down. `data-fill` makes the page as high as the window. */
export function TaskBoard({ steps, tasks, onOpen, onAll, ...add }: { steps: Step[]; tasks: Task[]; onOpen: (id: string) => void; onAll: () => void } & AddTo) {
  useClock(tasks.some((task) => task.status === 'active'))
  return (
    <section data-fill aria-label="Tasks in each step" tabIndex={0} className="side-scroll -mx-4 -mb-4 flex min-h-0 flex-1 items-start gap-3.5 overflow-x-auto px-4 pb-3 outline-none sm:-mx-7 sm:-mb-7 sm:px-7">
      {columnsOf(steps, tasks).map(({ id, name, icon: Icon, tasks: all }) => (
        <section key={id} aria-label={name} className="flex max-h-full w-[304px] shrink-0 flex-col rounded-2xl bg-muted">
          <h2 className="flex items-center gap-2 px-4 pt-3.5 pb-2.5 text-[15px] font-semibold"><Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" /><span className="min-w-0 truncate">{name}</span><span className="ml-auto text-[13px] font-normal text-muted-foreground tabular-nums">{all.length}</span></h2>
          {all.length > 0 ? (
            <ul className="flex min-h-0 flex-col gap-2.5 overflow-y-auto px-2.5 pt-0.5 pb-2.5">
              {(id === 'done' ? all.slice(0, SHOWN) : all).map((task) => <Card key={task.id} task={task} onOpen={onOpen} />)}
            </ul>
          ) : id !== 'next' && <p className="px-4 pb-4 text-[13px] text-muted-foreground">No tasks here now</p>}
          {id === 'next' && <AddTask {...add} />}
          {id === 'done' && all.length > SHOWN && <div className="px-2 pb-2"><Button variant="ghost" className="w-full justify-start text-muted-foreground" onClick={onAll}>See all {all.length}</Button></div>}
        </section>
      ))}
    </section>
  )
}

function Card({ task, onOpen }: { task: Task; onOpen: (id: string) => void }) {
  const { send } = useStore()
  const questions = questionsOf(task)
  const busy = busyRuns(task)
  const round = roundOf(task)
  const status = statusOf(task)
  const note = status === 'done' ? '' : questions[0]?.question?.text ?? (task.heldBy ? `After ${task.heldBy}` : busy.length > 1 ? '' : activityOf(task) || (task.status === 'upcoming' ? '' : task.runs.at(-1)?.error || ''))
  return (
    <li className="relative flex shrink-0 flex-col gap-2 rounded-xl border bg-card p-3.5 shadow-xs hover:border-ring">
      {status !== 'upcoming' && status !== 'done' && <span>{status === 'answer' ? <Chip tone="amber" dot>Needs you</Chip> : <StatusChip task={task} />}</span>}
      <TaskLink task={task} onOpen={onOpen} className="text-[15px] leading-[1.4] font-medium" />
      {note && <p className="line-clamp-2 text-[13px] leading-[1.45] text-muted-foreground wrap-anywhere">{note}</p>}
      <TaskTags task={task} />
      <div className="flex min-h-5 flex-wrap items-center gap-x-3.5 gap-y-1 text-[13px] text-muted-foreground [&>span]:inline-flex [&>span]:items-center [&>span]:gap-1.5 [&_svg]:size-3.5">
        {status === 'done' ? <span><CheckIcon aria-hidden className="text-tone-green-fg" />{ago(task.doneAt)}</span>
          : status === 'upcoming' ? <span><ClockIcon aria-hidden />Added {ago(task.createdAt)}</span>
          : status === 'answer' ? <span title="How long it has waited for you"><ClockIcon aria-hidden />Waits {since(questions[0].askedAt)}</span>
          : <span title="Time worked"><ClockIcon aria-hidden />{duration(workedMs(task.runs))}</span>}
        {round && <span title={`Round ${round.round} of ${round.max}`}><RepeatIcon aria-hidden /><span className="sr-only">Round</span>{round.round} of {round.max}</span>}
        {busy.length > 1 && <span title={`${plural(busy.length, 'subagent')} at work`}><BotIcon aria-hidden />{busy.length}<span className="sr-only">subagents at work</span></span>}
        {task.comments > 0 && <span title={plural(task.comments, 'comment')}><MessageSquareIcon aria-hidden />{task.comments}<span className="sr-only">{task.comments === 1 ? 'comment' : 'comments'}</span></span>}
        {status === 'upcoming' && <Button size="xs" variant="outline" className="relative ml-auto" onClick={() => send('POST', `/tasks/${task.id}/start`, {})}><PlayIcon />Start</Button>}
      </div>
    </li>
  )
}

/** `work` is the kind of work the board shows. */
type AddTo = { projectId: string; group: string; work: Work; /** The kind of the task that was added. */ onAdd: (work: Work) => void }
/** Stays open after a task is added, for the next one. */
function AddTask({ projectId, group, work, onAdd }: AddTo) {
  const { send } = useStore()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  async function add() {
    if (!title.trim() || busy) return
    setBusy(true)
    const kind = guessWork(title) ?? work
    if (await send('POST', '/tasks', { projectId, title: title.trim(), group, work: kind })) { setTitle(''); onAdd(kind) }
    setBusy(false)
  }
  if (!open) return <div className="px-2 pb-2"><Button variant="ghost" className="w-full justify-start text-muted-foreground hover:bg-foreground/5" onClick={() => setOpen(true)}><PlusIcon />Add a task</Button></div>
  return (
    <form className="flex flex-col gap-2 px-2.5 pb-2.5" onSubmit={(event) => { event.preventDefault(); add() }}>
      <textarea
        autoFocus aria-label="What do you want done?" placeholder="What do you want done?" value={title} onChange={(event) => setTitle(event.target.value)}
        onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false); if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); add() } }}
        className="field-sizing-content min-h-[72px] resize-none rounded-xl border border-control bg-card p-3 text-[15px] leading-[1.4] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      <div className="flex gap-1.5"><Button type="submit" size="sm" disabled={!title.trim() || busy}>Add task</Button><Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>Close</Button></div>
    </form>
  )
}
