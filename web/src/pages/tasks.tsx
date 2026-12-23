import { useState } from 'react'
import { SearchIcon } from 'lucide-react'
import { Nothing, PageTabs, Section, Segments, StatusChip, useClock } from '@/components/bits'
import { Page } from '@/components/page'
import { Input } from '@/components/ui/input'
import { useStore, type Task } from '@/lib/api'
import { ago, duration, progressText, statusOf, workedMs } from '@/lib/format'

const TABS: { id: string; name: string; has: (task: Task) => boolean }[] = [
  { id: 'all', name: 'All', has: () => true },
  { id: 'you', name: 'Needs you', has: (task) => ['answer', 'failed'].includes(statusOf(task)) },
  { id: 'working', name: 'Working', has: (task) => ['working', 'held'].includes(statusOf(task)) },
  { id: 'next', name: 'Up next', has: (task) => ['upcoming', 'stopped'].includes(task.status) },
  { id: 'done', name: 'Done', has: (task) => task.status === 'done' },
]
const RANK = { answer: 0, failed: 1, working: 2, held: 3, upcoming: 4, stopped: 5, done: 6 }

export default function TasksPage() {
  const { tasks, projectName } = useStore()
  const [tab, setTab] = useState('all')
  const [search, setSearch] = useState('')
  useClock()
  const found = tasks.filter((task) => `${task.title} ${projectName(task.projectId)}`.toLowerCase().includes(search.trim().toLowerCase()))
  const shown = found.filter(TABS.find((item) => item.id === tab)!.has).sort((a, b) => RANK[statusOf(a)] - RANK[statusOf(b)] || b.updatedAt.localeCompare(a.updatedAt))

  return (
    <Page title="Tasks" about="Everything Claude is doing, has done or will do, in all your projects.">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTabs label="Which tasks" value={tab} onChange={setTab} tabs={TABS.map(({ id, name, has }) => ({ id, name, count: found.filter(has).length }))} />
        <div className="relative w-full sm:w-64"><SearchIcon aria-hidden className="absolute top-2.5 left-3 size-4 text-muted-foreground" /><Input type="search" aria-label="Search tasks" placeholder="Search tasks" value={search} onChange={(event) => setSearch(event.target.value)} className="pl-9" /></div>
      </div>
      <Section>
        {shown.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-muted/55 text-[13px] text-muted-foreground max-md:sr-only">
                <tr>{['Task', 'Project', 'Progress', 'Status', 'Time worked', 'Updated'].map((name) => <th key={name} scope="col" className="px-3 py-2.5 font-medium first:pl-5 last:pr-5">{name}</th>)}</tr>
              </thead>
              <tbody className="lined">
                {shown.map((task) => (
                  <tr key={task.id} className="relative hover:bg-muted/40 max-md:flex max-md:flex-wrap max-md:items-center max-md:gap-x-4 max-md:gap-y-2 max-md:border-t max-md:px-5 max-md:py-3.5 md:border-t md:[&>td]:px-3 md:[&>td]:py-3.5 md:[&>td:first-child]:pl-5 md:[&>td:last-child]:pr-5">
                    <td className="max-w-md font-medium max-md:w-full"><a href={`#/tasks/${task.id}`} className="wrap-anywhere after:absolute after:inset-0">{task.title}</a></td>
                    <td className="text-muted-foreground">{projectName(task.projectId)}</td>
                    <td className="max-md:order-last max-md:w-full"><Segments task={task} className="max-w-[180px]" /><span className="mt-1.5 block text-[13px] whitespace-nowrap text-muted-foreground">{progressText(task)}</span></td>
                    <td><StatusChip task={task} /></td>
                    <td className="whitespace-nowrap text-muted-foreground tabular-nums max-md:hidden">{task.startedAt ? duration(workedMs(task.runs)) : ''}</td>
                    <td className="whitespace-nowrap text-muted-foreground max-md:hidden">{ago(task.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Nothing>{tasks.length ? 'No tasks here. Try another tab or search.' : 'No tasks yet. Press New task to give Claude something to do.'}</Nothing>}
      </Section>
    </Page>
  )
}
