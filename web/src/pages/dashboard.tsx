// Every project of this side at once: what goes on now, what was done, and how much code and AI use that was.
import { ActivityByProject, ActivityNumbers, useActivity } from '@/components/activity'
import { Section } from '@/components/bits'
import { Page } from '@/components/page'
import { DoneChart, Figures, useStats } from '@/components/stats'
import { useStore } from '@/lib/api'
import { ago, countsOf, duration, totalOf } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Start } from '@/pages/home'

const COLUMNS = ['Needs you', 'Working', 'Ready to check', 'Up next', 'Done in 7 days', 'AI worked in 7 days']

export default function DashboardPage() {
  const { projects, tasks } = useStore()
  const { data, error } = useStats()
  const activity = useActivity()
  if (!projects.length) return <Start title="Dashboard" />

  const now = countsOf(tasks)
  const total = totalOf(data, projects.map((project) => project.id))
  const lines = projects
    .map((project) => {
      const done = totalOf(data, [project.id])
      // From the server: the page does not have every finished task, and no chats.
      return { project, last: done?.last ?? '', ...countsOf(tasks.filter((task) => task.projectId === project.id)), done }
    })
    // Those that need you first, then the one where something happened last.
    .sort((a, b) => Number(b.you > 0) - Number(a.you > 0) || b.last.localeCompare(a.last))

  return (
    <Page title="Dashboard">
      <Figures items={[['Needs you', now.you, 'amber'], ['Working now', now.working], ['Ready to check', now.check, 'green'], ['Done in the last 7 days', total?.week]]} />
      <DoneChart days={data?.days} perDay={total?.perDay} error={error} />
      <ActivityNumbers {...activity} ids={projects.map((project) => project.id)} />
      <Section title="Projects">
        <div className="overflow-x-auto">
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
                    <a href={`#/projects/${project.id}`} title={project.name} className="block max-w-36 truncate rounded text-sm font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 xl:max-w-64">{project.name}</a>
                    {project.missing && <span className="block text-xs text-tone-red-fg">Folder is gone</span>}
                  </th>
                  <Count value={you} className="text-tone-amber-fg" />
                  <Count value={working} />
                  <Count value={check} className="text-tone-green-fg" />
                  <Count value={next} />
                  <Count value={done?.week} />
                  <td className={cn('text-right whitespace-nowrap', !done?.worked && 'text-muted-foreground')}>{done ? duration(done.worked) : '–'}</td>
                  <td className="whitespace-nowrap text-muted-foreground">{done ? ago(last) || 'Nothing yet' : '–'}</td>
                  <td className="pr-4! text-right"><a href={`#/projects/${project.id}/chat`} className="rounded underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">Chat<span className="sr-only"> in {project.name}</span></a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
      <ActivityByProject data={activity.data} projects={lines.map((line) => line.project)} />
    </Page>
  )
}

/** A number in the table. Zeros stay quiet, so the others stand out. */
const Count = ({ value, className }: { value?: number; className?: string }) => <td className={cn('text-right', value ? cn('font-medium', className) : 'text-muted-foreground')}>{value ?? '–'}</td>
