import { useState, type ReactNode } from 'react'
import { CheckIcon, CircleAlertIcon, CircleCheckIcon, CircleDashedIcon, CircleDotIcon, CirclePauseIcon, CircleSlashIcon, ClockIcon, ListChecksIcon, ListTreeIcon, MessageSquareIcon, PlayIcon, PlusIcon, type LucideIcon } from 'lucide-react'
import { Faces, type Doer } from '@/components/agent-face'
import { Chip, Fold, PageTabs, Quiet, SmallHead, useClock, Word } from '@/components/bits'
import { useStore, type Step, type Task, type Work } from '@/lib/api'
import { ago, boardParts, duration, guessWork, PART, plural, progressText, roundOf, statusOf, stepIcon, stepNow, stepSetup, whoOn, whoOnPart, wordOf, workedMs, type Status, type Tone } from '@/lib/format'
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
  if (status === 'upcoming') return <Quiet size="xs" className="relative -mr-2 ml-auto shrink-0" aria-label={`Start ${task.title}`} onClick={() => send('POST', `/tasks/${task.id}/start`, {})}><PlayIcon />Start</Quiet>
  if (status === 'done') return <Word className="ml-auto">{ago(task.doneAt)}</Word>
  if (status === 'working') return <Chip tone="blue" dot="live" className="ml-auto tabular-nums"><span className="sr-only">Working for </span>{duration(workedMs(task.runs))}</Chip>
  const { label, tone } = wordOf(task)
  return <Chip tone={tone} dot className="ml-auto">{label}</Chip>
}
/** Opens the task in the drawer. With `part`, at that sub-task. */
const Name = ({ task, part, className }: { task: Task; part?: string; className?: string }) => <a href={`#/tasks/${task.id}`} onClick={peek(task.id, part)} className={cn('font-medium outline-none after:absolute after:inset-0 after:rounded-[inherit] focus-visible:after:ring-3 focus-visible:after:ring-ring/50', className)}>{part ?? task.title}</a>
/**
 * The faces on a ticket or a line. They lie above the link that covers all of it, so that pointing at them says who they
 * are, and pressing them opens the same.
 */
const On = ({ task, part, who }: { task: Task; part?: string; who: Doer[] }) => who.length > 0 && <a href={`#/tasks/${task.id}`} onClick={peek(task.id, part)} tabIndex={-1} className="relative z-10 flex shrink-0"><Faces who={who} /></a>
/** How many of its sub-tasks are done, with a bar that fills up. */
function Ticked({ task, className }: { task: Task; className?: string }) {
  const list = task.checklist ?? []
  const done = list.filter((item) => item.state === 'done').length
  return list.length > 0 && (
    <span className={cn('flex shrink-0 items-center gap-2 text-xs text-muted-foreground tabular-nums', className)} title={`Checklist: ${done} of ${list.length} done`}>
      <ListChecksIcon aria-label="Checklist" className="size-3.5 shrink-0" />
      <span aria-hidden className="h-1 flex-1 overflow-hidden rounded-full bg-track"><span className="block h-full rounded-full bg-tone-green transition-[width]" style={{ width: `${(done / list.length) * 100}%` }} /></span>
      {done}/{list.length}
    </span>
  )
}
/** Where it belongs: its project, its plan and its issue in Jira. */
const useAbout = (projectId?: string) => {
  const { projectName } = useStore()
  return (task: Task) => [!projectId && projectName(task.projectId), task.group, task.jira?.key].filter(Boolean).join(' · ')
}

const SHOWN = 20
/** One ticket on the board, the same for a task and for a sub-task. */
const TICKET = 'relative flex shrink-0 flex-col gap-2 rounded-xl border bg-card p-3 text-sm shadow-xs transition-[border-color,box-shadow] hover:border-ring hover:shadow-md dark:bg-muted/70'
/** Columns side by side. The board scrolls to the side, each column up and down. `data-fill` makes the page as high as the window. */
function Board(props: Props) {
  const about = useAbout(props.projectId)
  const parts = boardParts(props.tasks)
  const card = (task: Task) => {
    const round = roundOf(task)
    return (
      <li key={task.id} className={TICKET}>
        {about(task) && <span className="truncate text-xs text-muted-foreground" title={about(task)}>{about(task)}</span>}
        <Name task={task} className="line-clamp-3 leading-5 wrap-anywhere" />
        <Ticked task={task} />
        <span className="flex min-h-[22px] flex-wrap items-center gap-x-3 gap-y-1.5">
          {round && <span className="text-xs text-muted-foreground">Round {round.round} of {round.max}</span>}
          <span className="ml-auto flex items-center gap-2"><Doing task={task} /><On task={task} who={whoOn(task)} /></span>
        </span>
      </li>
    )
  }
  return (
    <section data-fill aria-label="Tasks in each step" tabIndex={0} className="side-scroll -mx-6 flex min-h-0 flex-1 gap-3 overflow-x-auto px-6 outline-none">
      {columnsOf(props).map(({ name, step, tasks }) => {
        const all = parts.filter((item) => item.column === name)
        const shown = name === 'Done' ? tasks.slice(0, SHOWN) : tasks
        // In Done, the sub-tasks of open tasks, then only the newest of the finished tasks that are shown.
        const mine = name === 'Done' ? [...all.filter((item) => item.task.status !== 'done'), ...shown.flatMap((task) => all.filter((item) => item.task === task)).slice(0, SHOWN)] : all
        const count = tasks.length + all.length
        const Icon = name === 'Up next' ? CircleDashedIcon : name === 'Done' ? CircleCheckIcon : step ? stepIcon(step) : CircleDotIcon
        return (
          <section key={name} aria-label={name} className="flex max-h-full w-[272px] shrink-0 flex-col rounded-2xl bg-muted/70 dark:bg-muted/30">
            <h2 className="flex items-center gap-2 px-3.5 pt-3 pb-1 text-[13px] font-medium">
              <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{name}</span>
              {count > 0 && <span className="rounded-full bg-background px-2 text-xs font-normal text-muted-foreground tabular-nums">{count}</span>}
            </h2>
            <ul className="flex min-h-0 flex-col gap-2 overflow-y-auto p-2 [scrollbar-width:none]">
              {/* Tasks first, so that sub-tasks do not hang under theirs. */}
              {shown.map(card)}
              {mine.map((item) => <PartCard key={`${item.task.id} ${item.part.title}`} {...item} />)}
              {name === 'Up next' && props.projectId && <li><AddTask projectId={props.projectId} group={props.group ?? ''} work={props.work ?? 'code'} /></li>}
              {!count && !(name === 'Up next' && props.projectId) && <li className="rounded-xl border border-dashed px-3 py-5 text-center text-xs text-muted-foreground">Nothing here</li>}
              {name === 'Done' && (tasks.length > SHOWN || all.length > mine.length) && <li><Quiet onClick={props.onAll}>See all {tasks.length} tasks</Quiet></li>}
            </ul>
          </section>
        )
      })}
    </section>
  )
}

/** A sub-task as a ticket of its own, with a tag above it that opens its task. */
function PartCard({ task, part, held }: ReturnType<typeof boardParts>[number]) {
  const { label, tone } = held ? { label: 'Waiting', tone: 'plain' as const } : PART[part.state]
  return (
    <li className={TICKET}>
      {/* Above the link of the sub-task, which covers the whole ticket. */}
      <a href={`#/tasks/${task.id}`} onClick={peek(task.id)} title={`Go to the task “${task.title}”`} className="relative z-10 flex max-w-full self-start rounded-full outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"><Chip className="max-w-full min-w-0 shrink bg-muted/60 text-muted-foreground"><ListTreeIcon aria-hidden className="shrink-0" /><span className="sr-only">Sub-task of </span><span className="truncate">{task.title}</span></Chip></a>
      <Name task={task} part={part.title} className="line-clamp-3 leading-5 wrap-anywhere" />
      <span className="flex min-h-[22px] flex-wrap items-center gap-x-3 gap-y-1.5">
        <Chip tone={tone} dot={part.state === 'now' ? 'live' : true}>{label}</Chip>
        <span className="ml-auto flex items-center gap-3">
          {part.comments > 0 && <span className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums" title={plural(part.comments, 'comment')}><MessageSquareIcon aria-label="Comments" className="size-3.5" />{part.comments}</span>}
          <On task={task} part={part.title} who={whoOnPart(task, part)} />
        </span>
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

/** The mark in front of a line, by how the task is doing. */
const MARK: Record<Status, [LucideIcon, string]> = {
  answer: [CircleAlertIcon, 'text-tone-amber-fg'], check: [CircleCheckIcon, 'text-tone-green-fg'], working: [CircleDotIcon, 'text-tone-blue-fg'], failed: [CircleAlertIcon, 'text-tone-red-fg'],
  held: [ClockIcon, 'text-muted-foreground'], limit: [ClockIcon, 'text-muted-foreground'], upcoming: [CircleDashedIcon, 'text-muted-foreground'],
  stopped: [CirclePauseIcon, 'text-muted-foreground'], done: [CheckIcon, 'text-muted-foreground'], dismissed: [CircleSlashIcon, 'text-muted-foreground'],
}
/** Some lines in one frame. */
const Lines = ({ children }: { children: ReactNode }) => <div className="lined @container overflow-hidden rounded-xl border bg-card shadow-xs dark:bg-muted/40">{children}</div>
function Line({ task, about, step = true }: { task: Task; about: string; /** Says where it is. */ step?: boolean }) {
  const [Icon, tone] = MARK[statusOf(task)]
  const under = [about, step && ['active', 'stopped', 'failed'].includes(task.status) && progressText(task)].filter(Boolean).join(' · ')
  return (
    <div className="relative flex min-h-[52px] items-center gap-3 px-3.5 py-2 text-sm hover:bg-muted/60">
      <Icon aria-hidden className={cn('size-4 shrink-0', tone)} />
      <span className="flex min-w-0 flex-1 flex-col">
        <Name task={task} className="truncate focus-visible:after:ring-inset" />
        {under && <span className="truncate text-xs text-muted-foreground">{under}</span>}
      </span>
      <Ticked task={task} className="w-28 max-sm:hidden" />
      {/* The room is kept also without faces, so the bars stay under each other. A narrow list has no room for it. */}
      <span className="flex w-24 shrink-0 justify-end @max-xl:hidden"><On task={task} who={whoOn(task)} /></span>
      <span className="flex w-28 shrink-0 justify-end max-sm:w-auto"><Doing task={task} /></span>
    </div>
  )
}

const GROUPS: [string, Tone, Status[]][] = [['Needs your answer', 'amber', ['answer', 'failed']], ['Ready to check', 'green', ['check']], ['Working', 'blue', ['working', 'held', 'limit']], ['Up next', 'plain', ['stopped', 'upcoming']], ['Finished', 'plain', ['done']]]
const DOT: Record<Tone, string> = { plain: 'bg-ring', amber: 'bg-tone-amber', blue: 'bg-tone-blue', green: 'bg-tone-green', red: 'bg-tone-red' }
function List({ tasks, projectId }: Props) {
  const about = useAbout(projectId)
  const [all, setAll] = useState(false)
  const sorted = [...tasks].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const gone = sorted.filter((task) => task.status === 'dismissed')
  const groups = GROUPS.map(([name, tone, has]) => ({ name, tone, items: sorted.filter((task) => has.includes(statusOf(task))) })).filter(({ items }) => items.length)
  return (
    <div className="mx-auto flex w-full max-w-[860px] flex-col gap-5">
      {!tasks.length && <p className="pt-10 text-center text-sm text-muted-foreground">No tasks yet.</p>}
      {groups.map(({ name, tone, items }) => (
        <section key={name} aria-label={name} className="flex flex-col gap-1">
          <SmallHead className="px-1 text-foreground"><span aria-hidden className={cn('size-2 rounded-full', DOT[tone])} />{name}<span className="font-normal text-muted-foreground tabular-nums">{items.length}</span></SmallHead>
          <Lines>{(all || name !== 'Finished' ? items : items.slice(0, SHOWN)).map((task) => <Line key={task.id} task={task} about={about(task)} />)}</Lines>
          {!all && name === 'Finished' && items.length > SHOWN && <Quiet className="self-start" onClick={() => setAll(true)}>See all {items.length}</Quiet>}
        </section>
      ))}
      {gone.length > 0 && <Fold name="No longer needed" info={gone.length}><Lines>{gone.map((task) => <Line key={task.id} task={task} about={about(task)} />)}</Lines></Fold>}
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
        {open.tasks.length ? <Lines>{open.tasks.slice(0, open.name === 'Done' ? SHOWN : undefined).map((task) => <Line key={task.id} task={task} about={about(task)} step={false} />)}</Lines> : <p className="py-2 text-sm text-muted-foreground">No tasks here now.</p>}
        {open.name === 'Done' && open.tasks.length > SHOWN && <Quiet className="-ml-2.5" onClick={props.onAll}>See all {open.tasks.length}</Quiet>}
      </section>
    </>
  )
}
