import { useState } from 'react'
import { ListChecksIcon, MessageSquareIcon, PlayIcon, PlusIcon } from 'lucide-react'
import { Chip, Fold, LineRow, PageTabs, Quiet, SmallHead, useClock, Word } from '@/components/bits'
import { useStore, type Part, type Step, type Task, type Work } from '@/lib/api'
import { ago, boardParts, duration, guessWork, PART, plural, progressText, roundOf, statusOf, stepNow, stepSetup, wordOf, workedMs, type Status } from '@/lib/format'
import { peek } from '@/lib/peek'
import { cn } from '@/lib/utils'

const VIEWS = [{ id: 'board', name: 'Board' }, { id: 'list', name: 'List' }, { id: 'flow', name: 'Flow' }]
/** The view you chose last, on every page with tasks. */
export function useView() {
  const [view, setView] = useState(() => localStorage.getItem('orkovo-view') ?? 'board')
  const show = (next: string) => { localStorage.setItem('orkovo-view', next); setView(next) }
  return { view, show, tabs: <PageTabs label="How to show the tasks" value={view} onChange={show} tabs={VIEWS} /> }
}

type Props = {
  tasks: Task[]
  /** These always have a place. Other steps only while a task is in them. */ steps: Step[]
  /** On the page of one project, so its name is not repeated. */ projectId?: string
  /** Shows everything that is done. */ onAll: () => void
  /** The plan and the kind of work a new task gets. */ group?: string; work?: Work
}
type Column = { name: string; step?: Step; tasks: Task[] }
function columnsOf({ steps, tasks }: Props): Column[] {
  const open = tasks.filter((task) => !['upcoming', 'done', 'dismissed'].includes(task.status))
  const at = (task: Task) => stepNow(task)?.name ?? 'Other steps'
  const names = [...new Set([...steps.map((step) => step.name), ...open.map(at)])]
  return [
    { name: 'Up next', tasks: tasks.filter((task) => task.status === 'upcoming') },
    ...names.map((name) => ({ name, step: steps.find((step) => step.name === name), tasks: open.filter((task) => at(task) === name) })),
    { name: 'Done', tasks: tasks.filter((task) => task.status === 'done').sort((a, b) => Number(b.ready ?? false) - Number(a.ready ?? false) || (b.doneAt ?? '').localeCompare(a.doneAt ?? '')) },
  ]
}

export function TaskViews({ view, ...props }: Props & { view: string }) {
  useClock(props.tasks.some((task) => task.status === 'active'))
  return view === 'list' ? <List {...props} /> : view === 'flow' ? <Flow {...props} /> : <Board {...props} />
}

/** How long it works, what it needs, or when it was done. */
function Doing({ task }: { task: Task }) {
  const { send } = useStore()
  const status = statusOf(task)
  if (status === 'upcoming') return <Quiet size="xs" className="relative -mr-2 shrink-0" aria-label={`Start ${task.title}`} onClick={() => send('POST', `/tasks/${task.id}/start`, {})}><PlayIcon />Start</Quiet>
  if (status === 'working') return <Word tone="blue" live><span className="sr-only">Working for </span>{duration(workedMs(task.runs))}</Word>
  if (status === 'done') return <Word>{ago(task.doneAt)}</Word>
  const { label, tone } = wordOf(task)
  return <Word tone={tone}>{label}</Word>
}
/** Opens the task in the drawer. With `part`, at that sub-task. */
const Name = ({ task, part, className }: { task: Task; part?: string; className?: string }) => <a href={`#/tasks/${task.id}`} onClick={peek(task.id, part)} className={cn('font-medium outline-none after:absolute after:inset-0 after:rounded-[inherit] focus-visible:after:ring-3 focus-visible:after:ring-ring/50', className)}>{part ?? task.title}</a>
/** How many of its sub-tasks are done. */
function Ticked({ task }: { task: Task }) {
  const list = task.checklist ?? []
  const done = list.filter((item) => item.state === 'done').length
  return list.length > 0 && <span className="flex shrink-0 items-center gap-1 text-[13px] text-muted-foreground tabular-nums" title={`Checklist: ${done} of ${list.length} done`}><ListChecksIcon aria-label="Checklist" className="size-3.5" />{done}/{list.length}</span>
}
/** Where it belongs: its project, its plan and its issue in Jira. */
const useAbout = (projectId?: string) => {
  const { projectName } = useStore()
  return (task: Task) => [!projectId && projectName(task.projectId), task.group, task.jira?.key].filter(Boolean).join(' · ')
}

const SHOWN = 20
/** Columns side by side. The board scrolls to the side, each column up and down. `data-fill` makes the page as high as the window. */
function Board(props: Props) {
  const about = useAbout(props.projectId)
  const parts = boardParts(props.tasks)
  const card = (task: Task) => {
    const round = roundOf(task)
    return (
      <li key={task.id} className="relative flex shrink-0 flex-col gap-3 rounded-xl border bg-card px-4 py-3.5 text-sm hover:border-ring">
        <Name task={task} className="leading-[1.45] wrap-anywhere" />
        <span className="flex min-h-5 items-center justify-between gap-3 text-[13px] text-muted-foreground"><span className="mr-auto truncate" title={about(task)}>{round ? `Round ${round.round} of ${round.max}` : about(task)}</span><Ticked task={task} /><Doing task={task} /></span>
      </li>
    )
  }
  return (
    <section data-fill aria-label="Tasks in each step" tabIndex={0} className="side-scroll -mx-6 flex min-h-0 flex-1 gap-5 overflow-x-auto px-6 outline-none">
      {columnsOf(props).map(({ name, tasks }) => {
        const mine = parts.filter((item) => item.column === name)
        const shown = name === 'Done' ? tasks.slice(0, SHOWN) : tasks
        // In Done, sub-tasks come after what waits for a look. In a step, each one comes under its task.
        const ready = shown.filter((task) => task.ready).length
        return (
          <section key={name} aria-label={name} className="flex max-h-full w-[252px] shrink-0 flex-col gap-2">
            <h2 className="flex items-center justify-between px-1 text-[13px] font-medium">{name}<span className="font-normal text-muted-foreground tabular-nums">{tasks.length + mine.length || ''}</span></h2>
            <ul className="-mx-1 flex min-h-0 flex-col gap-2.5 overflow-y-auto p-1 [scrollbar-width:none]">
              {name === 'Done'
                ? [...shown.slice(0, ready).map(card), ...mine.map((item) => <PartCard key={`${item.task.id} ${item.part.title}`} {...item} />), ...shown.slice(ready).map(card)]
                : shown.flatMap((task) => [card(task), ...mine.filter((item) => item.task === task).map((item) => <PartCard key={`${task.id} ${item.part.title}`} {...item} />)])}
              {name === 'Up next' && props.projectId && <li><AddTask projectId={props.projectId} group={props.group ?? ''} work={props.work ?? 'code'} /></li>}
              {name === 'Done' && tasks.length > SHOWN && <li><Quiet onClick={props.onAll}>See all {tasks.length}</Quiet></li>}
            </ul>
          </section>
        )
      })}
    </section>
  )
}

/** One sub-task on the board, set in a little so that it reads as part of a task. */
function PartCard({ task, part }: { task: Task; part: Part }) {
  const { label, tone } = PART[part.state]
  return (
    <li className="relative ml-3 flex shrink-0 flex-col gap-1.5 rounded-xl border bg-card px-3.5 py-2.5 text-[13px] hover:border-ring">
      <Name task={task} part={part.title} className="leading-[1.45] wrap-anywhere" />
      <span className="truncate text-muted-foreground" title={task.title}>{task.title}</span>
      <span className="flex items-center gap-2">
        <Chip className="bg-muted/60">Subtasks</Chip>
        {part.comments > 0 && <span className="flex items-center gap-1 text-muted-foreground tabular-nums" title={plural(part.comments, 'comment')}><MessageSquareIcon aria-label="Comments" className="size-3.5" />{part.comments}</span>}
        <Word tone={tone} live={part.state === 'now'} className="ml-auto">{label}</Word>
      </span>
    </li>
  )
}

/** Stays open after a task is added, for the next one. */
function AddTask({ projectId, group, work }: { projectId: string; group: string; work: Work }) {
  const { send } = useStore()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  async function add() {
    if (!title.trim() || busy) return
    setBusy(true)
    if (await send('POST', '/tasks', { projectId, title: title.trim(), group, work: guessWork(title) ?? work })) setTitle('')
    setBusy(false)
  }
  if (!open) return <Quiet className="w-full justify-start" onClick={() => setOpen(true)}><PlusIcon />Add a task</Quiet>
  return (
    <textarea
      autoFocus aria-label="What do you want done?" placeholder="What do you want done? Press Enter to add it." value={title} readOnly={busy} onChange={(event) => setTitle(event.target.value)}
      onBlur={() => !title.trim() && setOpen(false)}
      onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false); if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); add() } }}
      className="block field-sizing-content min-h-[84px] w-full resize-none rounded-xl border border-control bg-card px-4 py-3.5 text-sm leading-[1.45] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
    />
  )
}

function Line({ task, about, step = true }: { task: Task; about: string; /** Says where it is. */ step?: boolean }) {
  return (
    <LineRow className="min-h-10">
      <Name task={task} className="max-w-[360px] min-w-0 truncate font-normal" />
      <span className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">{about}</span>
      {step && ['active', 'stopped', 'failed'].includes(task.status) && <span className="shrink-0 text-[13px] text-muted-foreground">{progressText(task)}</span>}
      <Ticked task={task} />
      <Doing task={task} />
    </LineRow>
  )
}

const GROUPS: [string, Status[]][] = [['Needs your answer', ['answer', 'failed']], ['Ready to check', ['check']], ['Working', ['working', 'held', 'limit']], ['Up next', ['stopped', 'upcoming']], ['Finished', ['done']]]
function List({ tasks, projectId }: Props) {
  const about = useAbout(projectId)
  const [all, setAll] = useState(false)
  const sorted = [...tasks].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const gone = sorted.filter((task) => task.status === 'dismissed')
  const groups = GROUPS.map(([name, has]) => ({ name, items: sorted.filter((task) => has.includes(statusOf(task))) })).filter(({ items }) => items.length)
  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col gap-5">
      {!tasks.length && <p className="pt-10 text-center text-sm text-muted-foreground">No tasks yet.</p>}
      {groups.map(({ name, items }) => (
        <section key={name} aria-label={name}>
          <SmallHead>{name}</SmallHead>
          {(all || name !== 'Finished' ? items : items.slice(0, SHOWN)).map((task) => <Line key={task.id} task={task} about={about(task)} />)}
          {!all && name === 'Finished' && items.length > SHOWN && <Quiet className="-ml-2.5" onClick={() => setAll(true)}>See all {items.length}</Quiet>}
        </section>
      ))}
      {gone.length > 0 && <Fold name="No longer needed" info={gone.length}>{gone.map((task) => <Line key={task.id} task={task} about={about(task)} />)}</Fold>}
    </div>
  )
}

/** Every step is a circle with the number of tasks in it. Press one to see them. */
function Flow(props: Props) {
  const about = useAbout(props.projectId)
  const [picked, setPicked] = useState('')
  const columns = columnsOf(props).map((column) => {
    const count = (...which: Status[]) => column.tasks.filter((task) => which.includes(statusOf(task))).length
    const you = count('answer', 'failed'), check = count('check'), busy = count('working')
    const note = you ? { tone: 'amber' as const, text: `${you} ${you === 1 ? 'needs' : 'need'} you` } : check ? { tone: 'green' as const, text: `${check} to check` } : busy ? { tone: 'blue' as const, text: `${busy} working` } : undefined
    return { ...column, you, check, busy, note }
  })
  const open = columns.find(({ name }) => name === picked) ?? columns.find(({ you }) => you) ?? columns.find(({ check }) => check) ?? columns.find(({ busy }) => busy) ?? columns.find(({ tasks }) => tasks.length) ?? columns[0]
  return (
    <>
      <div role="group" aria-label="Steps" className="mx-auto flex w-full max-w-[1000px] pt-9">
        {columns.map((column, at) => (
          <button key={column.name} type="button" aria-pressed={column === open} onClick={() => setPicked(column.name)} className="group relative flex min-w-0 flex-1 flex-col items-center gap-1 text-[13px] outline-none">
            {at > 0 && <span aria-hidden className={cn('absolute top-7 right-[calc(50%+38px)] h-px w-[calc(100%-76px)] bg-ring', column.busy && 'bg-tone-blue')} />}
            <span className="mb-1.5 grid size-14 place-items-center rounded-full border border-control bg-card text-lg font-medium tabular-nums group-hover:border-foreground group-focus-visible:ring-3 group-focus-visible:ring-ring/50 group-aria-pressed:border-foreground group-aria-pressed:bg-foreground group-aria-pressed:text-background">{column.tasks.length}</span>
            <span className="max-w-full truncate px-1 font-medium">{column.name}</span>
            <span className="min-h-[18px]">{column.note && <Word tone={column.note.tone}>{column.note.text}</Word>}</span>
          </button>
        ))}
      </div>
      <section aria-label={open.name} className="mx-auto mt-6 w-full max-w-[720px]">
        <SmallHead action={props.projectId && open.step && <span className="truncate">{stepSetup(open.step)}</span>}>{open.name}</SmallHead>
        {open.tasks.length ? open.tasks.slice(0, open.name === 'Done' ? SHOWN : undefined).map((task) => <Line key={task.id} task={task} about={about(task)} step={false} />) : <p className="py-2 text-sm text-muted-foreground">No tasks here now.</p>}
        {open.name === 'Done' && open.tasks.length > SHOWN && <Quiet className="-ml-2.5" onClick={props.onAll}>See all {open.tasks.length}</Quiet>}
      </section>
    </>
  )
}
