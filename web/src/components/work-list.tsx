// The list of the Chats page and of a project: the chats, and one line for each task that is not a TODO of one of them.
// It is where work is found.
import { ListChecksIcon } from 'lucide-react'
import { Faces } from '@/components/agent-face'
import { Fold, LineRow, Quiet, SmallHead, useClock, Word } from '@/components/bits'
import { ChatRow } from '@/components/chat'
import { useStore, type Chat, type Task } from '@/lib/api'
import { inGroups, whoOn, wordOf, type Listed } from '@/lib/format'
import { cn } from '@/lib/utils'

/** These can be long, so they start closed. */
const FOLDED = ['Up next', 'No longer needed']

type Props = {
  /** Undefined while they are read. The tasks that no chat made show already. */ chats?: Chat[]; tasks: Task[]; search?: string
  /** The address the chats live under. */ at?: string; /** Leaves out the project, for the list inside a project. */ short?: boolean; /** The chat that is open. */ current?: string
  /** What to say with nothing to list. */ none: string
}
export function WorkList({ chats, tasks, search = '', at, short, current, none }: Props) {
  const { projectName } = useStore()
  useClock()
  const words = search.trim().toLowerCase()
  const has = ({ chat, task }: Listed) => (chat ? `${chat.title} ${chat.project}` : `${task.title} ${projectName(task.projectId)} ${task.group} ${task.jira?.key ?? ''}`).toLowerCase().includes(words)
  // A search looks through every task, so that each can be found.
  const groups = inGroups(chats, tasks, Boolean(words)).flatMap(([name, all]) => {
    const items = all.filter(has)
    return items.length ? [{ name, items }] : []
  })
  const rows = (items: Listed[]) => (
    <ul>
      {items.map((item) => (item.chat
        ? <li key={item.chat.id}><ChatRow chat={item.chat} todo={item.todo} at={at} short={short} current={item.chat.id === current} /></li>
        : <li key={item.task.id}><TaskRow task={item.task} short={short} /></li>))}
    </ul>
  )
  return (
    <>
      {groups.map(({ name, items }) => (FOLDED.includes(name)
        // A search opens them, so that nothing it found stays out of sight.
        ? <Fold key={`${name} ${Boolean(words)}`} name={name} info={items.length} start={Boolean(words)}>{rows(items)}</Fold>
        : <section key={name} aria-label={name}><SmallHead>{name}</SmallHead>{rows(items)}</section>))}
      {chats && !groups.length && <p className={cn('text-muted-foreground', short ? 'py-2 text-[13px]' : 'py-6 text-center text-sm')}>{words ? 'Nothing has these words.' : none}</p>}
    </>
  )
}

/** One task: who is on it, how it is doing, and how many of its mini tasks are done. In a narrow list that goes on a second line. */
function TaskRow({ task, short }: { task: Task; short?: boolean }) {
  const { projectName, send } = useStore()
  const list = task.checklist ?? []
  const done = list.filter((item) => item.state === 'done').length
  const { label, tone, live } = wordOf(task)
  const who = whoOn(task)
  return (
    <LineRow className={cn(short && 'flex-col items-stretch justify-center gap-0 py-1')}>
      <a href={`#/tasks/${task.id}`} title={task.title} className={cn('min-w-0 truncate font-medium outline-none after:absolute after:inset-0 after:rounded-[10px] focus-visible:after:ring-3 focus-visible:after:ring-ring/50', !short && 'mr-auto')}>{task.title}</a>
      {!short && <span className="max-w-40 shrink truncate text-[13px] text-muted-foreground">{projectName(task.projectId)}</span>}
      <span className="flex shrink-0 items-center gap-3">
        {/* Above the link of the row, so that pointing at the faces says who they are. Pressing them opens the same. */}
        {who.length > 0 && <a href={`#/tasks/${task.id}`} tabIndex={-1} className="relative z-10 flex shrink-0"><Faces who={who} /></a>}
        <span className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums" title={list.length ? `Task. ${done} of ${list.length} mini tasks done` : 'Task'}>
          <ListChecksIcon aria-hidden className="size-3.5" />
          <span className="sr-only">Task{list.length > 0 && ','}</span>
          {list.length > 0 && <>{done}/{list.length}<span className="sr-only"> done</span></>}
        </span>
        <Word tone={tone} live={live}>{label}</Word>
        {/* Above the link of the row, which covers all of it. */}
        {task.status === 'upcoming' && <Quiet size="xs" className="relative -mr-2 ml-auto" aria-label={`Start ${task.title}`} onClick={() => send('POST', `/tasks/${task.id}/start`, {})}>Start</Quiet>}
        {task.status === 'dismissed' && <Quiet size="xs" className="relative -mr-2 ml-auto" aria-label={`Bring back ${task.title}`} onClick={() => send('POST', `/tasks/${task.id}/restore`, {})}>Bring back</Quiet>}
      </span>
    </LineRow>
  )
}
