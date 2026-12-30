// Every project of this side at once: what goes on now, what was done, and how much code and AI use that was.
import { useState } from 'react'
import { ArrowRightIcon, CircleCheckIcon, FlagIcon, HandIcon, LoaderIcon, PlusIcon } from 'lucide-react'
import { ActivityByProject, ActivityNumbers, useActivity } from '@/components/activity'
import { PageTabs } from '@/components/bits'
import { Page } from '@/components/page'
import { Hero, Panel } from '@/components/panels'
import { ProjectCards, type ProjectLine } from '@/components/project-cards'
import { DayBars, Figures, useStats } from '@/components/stats'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useStore } from '@/lib/api'
import { ago, countsOf, duration, headlineOf, plural, totalOf, weekChange } from '@/lib/format'
import { chatsOf } from '@/lib/kept'
import { cn } from '@/lib/utils'
import { Start } from '@/pages/home'

const COLUMNS = ['Needs you', 'Working', 'Ready to check', 'Up next', 'Done in 7 days', 'AI worked in 7 days']
const VIEWS = [{ id: 'cards', name: 'Cards' }, { id: 'table', name: 'Table' }]

export default function DashboardPage() {
  const { projects, tasks } = useStore()
  const { data, error } = useStats()
  const activity = useActivity()
  // How you chose to see the projects last.
  const [view, setView] = useState(() => (localStorage.getItem('orkovo-projects-view') === 'table' ? 'table' : 'cards'))
  const show = (next: string) => { localStorage.setItem('orkovo-projects-view', next); setView(next) }
  if (!projects.length) return <Start title="Dashboard" />

  const now = countsOf(tasks)
  const total = totalOf(data, projects.map((project) => project.id))
  const lines: ProjectLine[] = projects
    .map((project) => {
      const done = totalOf(data, [project.id])
      // From the server: the page does not have every finished task, and no chats.
      return { project, last: done?.last ?? '', ...countsOf(tasks.filter((task) => task.projectId === project.id)), done }
    })
    // Those that need you first, then the one where something happened last.
    .sort((a, b) => Number(b.you > 0) - Number(a.you > 0) || b.last.localeCompare(a.last))
  const waits = now.you > 0 || now.check > 0
  /** A number that is still read keeps its place. One that could not be read shows a dash. */
  const reading = !total && !error

  return (
    <Page title="Dashboard" className="max-w-[1280px]">
      <Hero
        headline={headlineOf(now)}
        text={<>
          {plural(projects.length, 'project')}.{' '}
          {total && <>In the last 7 days, {plural(total.week, 'task was', 'tasks were')} done and the AI worked <span className="whitespace-nowrap">{duration(total.worked)}</span>.</>}
          {reading && <Skeleton className="inline-block h-3.5 w-64 max-w-full align-middle" />}
        </>}
        actions={<Button asChild size="lg"><a href={waits ? '#/' : '#/chats/new'}>{waits ? <>Go to them<ArrowRightIcon data-icon="inline-end" /></> : <><PlusIcon data-icon="inline-start" />New chat</>}</a></Button>}
      >
        {total && total.perDay.some(Boolean) ? <DayBars className="p-0" title="Tasks finished in the last 14 days" days={data!.days} values={total.perDay} label="Finished tasks on each day" />
          // As high as the chart, so the page does not jump.
          : <div className="relative grid min-h-46.5 place-items-center text-center text-sm text-muted-foreground">
              {reading && <Skeleton className="absolute inset-0 rounded-xl" />}
              <p className="relative">{total ? 'No task was finished in the last 14 days.' : error ? 'These numbers could not be read.' : 'Reading the numbers'}</p>
            </div>}
      </Hero>
      <Figures items={[
        { label: 'Needs you', value: now.you, tone: 'amber', icon: HandIcon, href: '#/' },
        { label: 'Working now', value: now.working, icon: LoaderIcon, href: '#/chats' },
        { label: 'Ready to check', value: now.check, tone: 'green', icon: CircleCheckIcon, href: '#/' },
        { label: 'Done in 7 days', value: reading ? <Skeleton className="h-9 w-12" /> : total?.week, icon: FlagIcon, href: '#/chats', note:reading ? <Skeleton className="h-4 w-36 max-w-full" /> : total ? weekChange(total.perDay) : 'Could not be read' },
      ]} />
      <section aria-labelledby="dashboard-projects" className="flex shrink-0 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <h2 id="dashboard-projects" className="text-[15px] font-semibold tracking-tight">Projects</h2>
          <PageTabs label="How to show the projects" value={view} onChange={show} tabs={VIEWS} />
        </div>
        {view === 'cards' ? <ProjectCards lines={lines} activity={activity.data} reading={reading} /> : (
          <div className="flex flex-col gap-5">
            <Table lines={lines} />
            <ActivityByProject data={activity.data} projects={lines.map((line) => line.project)} />
          </div>
        )}
      </section>
      <ActivityNumbers {...activity} ids={projects.map((project) => project.id)} />
    </Page>
  )
}

/** What goes on in each project, one line each. */
function Table({ lines }: { lines: ProjectLine[] }) {
  const { state } = useStore()
  return (
    <Panel>
      <div className="@container overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="text-xs text-muted-foreground *:px-1.5 *:py-2.5 *:align-bottom *:font-medium">
              <th scope="col" className="pl-4! text-left">Project</th>
              {COLUMNS.map((name) => <th key={name} scope="col" className="text-right">{name}</th>)}
              <th scope="col" className="text-left">Last activity</th>
              <th scope="col" className="pr-4!"><span className="sr-only">Chat</span></th>
            </tr>
          </thead>
          <tbody>
            {lines.map(({ project, last, you, working, check, next, done }) => (
              <tr key={project.id} className="border-t tabular-nums *:px-1.5 *:py-3 hover:bg-muted/40">
                <th scope="row" className="pl-4! text-left font-normal">
                  <a href={`#/projects/${project.id}`} title={project.name} className="block max-w-36 truncate rounded text-sm font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 @5xl:max-w-64">{project.name}</a>
                  {project.missing && <span className="block text-xs text-tone-red-fg">Folder is gone</span>}
                </th>
                <Count value={you} className="text-tone-amber-fg" />
                <Count value={working} />
                <Count value={check} className="text-tone-green-fg" />
                <Count value={next} />
                <Count value={done?.week} />
                <td className={cn('text-right whitespace-nowrap', !done?.worked && 'text-muted-foreground')}>{done ? duration(done.worked) : '–'}</td>
                <td className="whitespace-nowrap text-muted-foreground">{done ? ago(last) || 'Nothing yet' : '–'}</td>
                <td className="pr-4! text-right"><a href={`#${chatsOf(project.id, state.tasks)}`} className="rounded underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">Chat<span className="sr-only"> in {project.name}</span></a></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

/** A number in the table. Zeros stay quiet, so the others stand out. */
const Count = ({ value, className }: { value?: number; className?: string }) => <td className={cn('text-right', value ? cn('font-medium', className) : 'text-muted-foreground')}>{value ?? '–'}</td>
