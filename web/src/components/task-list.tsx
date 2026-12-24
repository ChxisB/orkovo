import { useState } from 'react'
import { MessageSquareIcon, SearchIcon } from 'lucide-react'
import { Nothing, PageTabs, Section, Segments, StatusChip, useClock } from '@/components/bits'
import { TaskTags } from '@/components/task-extras'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useStore, type Project, type Step, type Task } from '@/lib/api'
import { ago, duration, plural, progressText, statusOf, workedMs } from '@/lib/format'

const TABS: { id: string; name: string; has: (task: Task) => boolean }[] = [
  { id: 'all', name: 'All', has: (task) => task.status !== 'dismissed' },
  { id: 'you', name: 'Needs you', has: (task) => ['answer', 'failed'].includes(statusOf(task)) },
  { id: 'working', name: 'Working', has: (task) => ['working', 'held'].includes(statusOf(task)) },
  { id: 'next', name: 'Up next', has: (task) => ['upcoming', 'stopped'].includes(task.status) },
  { id: 'done', name: 'Done', has: (task) => task.status === 'done' },
  { id: 'dismissed', name: 'Dismissed', has: (task) => task.status === 'dismissed' },
]
const RANK = { answer: 0, failed: 1, working: 2, held: 3, upcoming: 4, stopped: 5, done: 6, dismissed: 7 }
const ANY = 'any'

/** Tasks in rows, with filters: by step inside one project, by project everywhere else. */
export function TaskList({ tasks, project, steps = [], first = 'all', onOpen }: { tasks: Task[]; project?: Project; /** Of that project. */ steps?: Step[]; first?: string; onOpen: (id: string) => void }) {
  const { projects, projectName } = useStore()
  const [tab, setTab] = useState(first)
  const [search, setSearch] = useState('')
  const [only, setOnly] = useState(ANY)
  useClock()
  const choices = project ? steps : projects
  const chosen = choices.some((item) => item.id === only) ? only : ANY
  const inside = (task: Task) => chosen === ANY || (project ? !['upcoming', 'done', 'dismissed'].includes(task.status) && task.step === chosen : task.projectId === chosen)
  const found = tasks.filter((task) => inside(task) && `${task.title} ${task.group} ${task.jira?.key ?? ''} ${project ? '' : projectName(task.projectId)}`.toLowerCase().includes(search.trim().toLowerCase()))
  const shown = found.filter(TABS.find((item) => item.id === tab)!.has).sort((a, b) => RANK[statusOf(a)] - RANK[statusOf(b)] || b.updatedAt.localeCompare(a.updatedAt))
  const names = ['Task', ...(project ? [] : ['Project']), 'Progress', 'Status', 'Time worked', 'Updated']

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <PageTabs label="Which tasks" value={tab} onChange={setTab} tabs={TABS.map(({ id, name, has }) => ({ id, name, count: found.filter(has).length }))} />
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Select value={chosen} onValueChange={setOnly}>
            <SelectTrigger aria-label={project ? 'Step' : 'Project'} className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>{project ? 'Every step' : 'Every project'}</SelectItem>
              {choices.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <div className="relative w-60"><SearchIcon aria-hidden className="absolute top-2 left-3 size-4 text-muted-foreground" /><Input type="search" aria-label="Search tasks" placeholder="Search tasks" value={search} onChange={(event) => setSearch(event.target.value)} className="pl-9" /></div>
        </div>
      </div>
      <Section>
        {shown.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-muted/55 text-[13px] text-muted-foreground">
                <tr>{names.map((name) => <th key={name} scope="col" className="px-3 py-2.5 font-medium whitespace-nowrap first:pl-5 last:pr-5">{name}</th>)}</tr>
              </thead>
              <tbody className="lined">
                {shown.map((task) => (
                  <tr key={task.id} className="relative border-t hover:bg-muted/40 [&>td]:px-3 [&>td]:py-3.5 [&>td:first-child]:pl-5 [&>td:last-child]:pr-5">
                    <td className="max-w-md min-w-52 font-medium">
                      <TaskLink task={task} onOpen={onOpen} />
                      {task.comments > 0 && <span className="ml-2 inline-flex items-center gap-1 align-middle text-xs font-normal text-muted-foreground" title={plural(task.comments, 'comment')}><MessageSquareIcon aria-hidden className="size-3.5" />{task.comments}<span className="sr-only">{task.comments === 1 ? 'comment' : 'comments'}</span></span>}
                      <TaskTags task={task} className="mt-1.5" />
                    </td>
                    {!project && <td className="text-muted-foreground">{projectName(task.projectId)}</td>}
                    <td><Segments task={task} className="max-w-[180px] min-w-24" /><span className="mt-1.5 block text-[13px] whitespace-nowrap text-muted-foreground">{progressText(task)}</span></td>
                    <td><StatusChip task={task} /></td>
                    <td className="whitespace-nowrap text-muted-foreground tabular-nums">{task.startedAt ? duration(workedMs(task.runs)) : ''}</td>
                    <td className="whitespace-nowrap text-muted-foreground">{ago(task.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Nothing>{tasks.length ? 'No tasks here. Try another tab, filter or search.' : 'No tasks yet. Press New task to start one.'}</Nothing>}
      </Section>
    </>
  )
}

/** The name of a task. A click opens the panel, a click with ⌘ or Ctrl the whole page in a new tab. */
export function TaskLink({ task, onOpen, className }: { task: Task; onOpen: (id: string) => void; className?: string }) {
  return <a href={`#/tasks/${task.id}`} className={`wrap-anywhere outline-none after:absolute after:inset-0 after:rounded-[inherit] focus-visible:after:ring-3 focus-visible:after:ring-ring/50 ${className ?? ''}`} onClick={(event) => { if (event.metaKey || event.ctrlKey || event.shiftKey) return; event.preventDefault(); onOpen(task.id) }}>{task.title}</a>
}
