import { useState } from 'react'
import { AlarmClockIcon, CircleCheckIcon, CircleDashedIcon, HardDriveIcon, ListTodoIcon, LoaderIcon, MemoryStickIcon, MessageCircleQuestionMarkIcon, PlusIcon, SparklesIcon, type LucideIcon } from 'lucide-react'
import { Chip, Nothing, RoundChip, Row, Rows, Section, Segments, StatusChip, useClock } from '@/components/bits'
import { Page } from '@/components/page'
import { QuestionForm } from '@/components/question'
import { Button } from '@/components/ui/button'
import { useStore } from '@/lib/api'
import { activityOf, busyRuns, duration, gigabytes, nearlyFull, plural, questionsOf, since, SPACE, statusOf, stepName, stepNow, when, workedMs } from '@/lib/format'

function monday() {
  const day = new Date()
  day.setHours(0, 0, 0, 0)
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7))
  return day.toISOString()
}

export default function OverviewPage() {
  const { state, tasks, projects, projectName, space, tag } = useStore()
  const [picked, setPicked] = useState('')
  useClock()

  const questions = tasks.flatMap((task) => questionsOf(task).map((run) => ({ task, run }))).sort((a, b) => (a.run.askedAt ?? '').localeCompare(b.run.askedAt ?? ''))
  const open = questions.find(({ run }) => run.id === picked) ?? questions[0]
  const look = tasks.filter((task) => task.status === 'failed')
  const working = tasks.filter((task) => task.status === 'active' && (statusOf(task) !== 'answer' || busyRuns(task).length))
  const ids = new Set(projects.map((project) => project.id))
  const next = [
    ...state.schedules.filter((item) => item.on && item.next && (!item.projectId || ids.has(item.projectId))).sort((a, b) => a.next!.localeCompare(b.next!)).map((item) => ({ id: item.id, icon: AlarmClockIcon, title: item.title, about: [projectName(item.projectId), when(item.next)].filter(Boolean).join(' · '), to: '/schedules' })),
    ...tasks.filter((task) => task.status === 'upcoming').map((task) => ({ id: task.id, icon: CircleDashedIcon, title: task.title, about: `${projectName(task.projectId)} · Starts when you say so`, to: `/tasks/${task.id}` })),
  ]
  const from = monday()
  const { memory, disk, room, worktrees } = state.machine
  const low = nearlyFull(disk)

  if (state.projects.length && !projects.length)
    return (
      <Page title={`No ${space} projects yet`} crumb="Overview" about={`Add a project folder here, or open a project of the other side and set it to ${SPACE[space].name}.`} top={<span />}>
        <div><Button asChild size="lg"><a href="#/add"><PlusIcon />Add a project</a></Button></div>
      </Page>
    )
  if (!state.projects.length)
    return (
      <Page title="Welcome to Orkovo" crumb="Overview" about="Choose a project folder first. Orkovo reads the rest from there, and Claude can start on your first task." top={<span />}>
        <div><Button asChild size="lg"><a href="#/add"><PlusIcon />Add a project</a></Button></div>
        {state.startAtLogin && <p className="text-[13px] leading-5 text-muted-foreground">Orkovo starts by itself when you log in, so tasks and schedules go on. You can switch that off in <a className="underline underline-offset-4" href="#/settings/computer">Settings</a>.</p>}
      </Page>
    )

  return (
    <Page
      crumb="Overview"
      title={questions.length ? `${plural(questions.length, 'question')} ${questions.length === 1 ? 'needs' : 'need'} you` : 'Nothing needs you right now'}
      about={working.length || next.length ? `${plural(working.length, 'task is', 'tasks are')} working and ${next.length} more lined up.` : 'Nothing is running. Press New task to start something.'}
    >
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat icon={MessageCircleQuestionMarkIcon} name="Needs your answer" value={questions.length} note={questions.length ? `Longest wait: ${since(questions[0].run.askedAt)}` : 'All answered'} />
        <Stat icon={LoaderIcon} name="Working now" value={working.length} note={`${plural(working.flatMap(busyRuns).length, 'subagent')} busy`} />
        <Stat icon={ListTodoIcon} name="Up next" value={next.length} note="Tasks and schedules" />
        <Stat icon={CircleCheckIcon} name="Finished this week" value={tasks.filter((task) => task.status === 'done' && (task.doneAt ?? '') >= from).length} note="Since Monday" />
      </div>

      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[1.9_1_480px] flex-col gap-4 max-sm:basis-full">
          <Section title="Needs your answer" about="Answer here and the work goes on.">
            {questions.length + look.length > 0 ? (
              <Rows>
                {questions.map(({ task, run }) => (
                  <div key={run.id} className="px-5 py-4">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <Chip tone="amber" dot>{stepName(task, run.step)}</Chip>
                      <a href={`#/tasks/${task.id}`} className="min-w-0 flex-1 basis-40 truncate text-[13px] text-muted-foreground hover:text-foreground">{task.title} · {projectName(task.projectId)}</a>
                      <span className="text-[13px] text-muted-foreground">{since(run.askedAt)}</span>
                    </div>
                    {run === open.run ? <div className="mt-3"><QuestionForm key={run.id + run.askedAt} task={task} run={run} /></div> : (
                      <div className="mt-1.5 flex items-start gap-3">
                        <p className="line-clamp-2 min-w-0 flex-1 font-medium">{run.question!.text}</p>
                        <Button variant="outline" size="sm" onClick={() => setPicked(run.id)}>Answer</Button>
                      </div>
                    )}
                  </div>
                ))}
                {look.map((task) => (
                  <Row key={task.id} className="flex-wrap">
                    <StatusChip task={task} />
                    <a href={`#/tasks/${task.id}`} className="min-w-0 flex-1 basis-40 font-medium hover:underline">{task.title}<span className="block text-[13px] font-normal text-muted-foreground">{projectName(task.projectId)} · It stopped because something went wrong</span></a>
                    <Button asChild variant="outline" size="sm"><a href={`#/tasks/${task.id}`}>Look</a></Button>
                  </Row>
                ))}
              </Rows>
            ) : <Nothing>All answered. New questions show up here.</Nothing>}
          </Section>

          <Section title="Working now" about="Each task moves through the steps of your factory.">
            {working.length ? (
              <Rows>
                {working.map((task) => (
                  <a key={task.id} href={`#/tasks/${task.id}`} className="block px-5 py-4 hover:bg-muted/40">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 flex-1 basis-48"><span className="block truncate font-medium">{task.title}</span><span className="block text-[13px] text-muted-foreground">{projectName(task.projectId)} · {plural(busyRuns(task).length, 'subagent')}</span></span>
                      <RoundChip task={task} />
                      {statusOf(task) === 'working' ? <Chip tone="blue" dot>{stepNow(task)?.name} · {duration(workedMs(task.runs.filter((run) => run.step === task.step && run.round === task.round)))}</Chip> : <StatusChip task={task} />}
                    </div>
                    <Segments task={task} className="mt-3" />
                    <p className="mt-2 truncate text-[13px] text-muted-foreground">{task.heldBy ? `Starts after “${task.heldBy}”, because both work in the same folder` : activityOf(task) || 'Starting'}</p>
                  </a>
                ))}
              </Rows>
            ) : <Nothing>{`Nothing is running for your ${tag || space} projects.`}</Nothing>}
          </Section>
        </div>

        <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-4">
          <Section title="Up next" action={<a href="#/schedules" className="text-[13px] leading-6 text-muted-foreground underline-offset-4 hover:underline">Schedules</a>}>
            {next.length ? (
              <Rows>
                {next.slice(0, 8).map((item) => (
                  <a key={item.id} href={`#${item.to}`} className="flex items-start gap-3 px-5 py-3 hover:bg-muted/40">
                    <item.icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0"><span className="block font-medium wrap-anywhere">{item.title}</span><span className="block text-[13px] text-muted-foreground">{item.about}</span></span>
                  </a>
                ))}
              </Rows>
            ) : <Nothing>Nothing lined up.</Nothing>}
          </Section>

          <Section title="This computer" action={low ? <Chip tone="amber" dot>Low on storage</Chip> : room ? <Chip tone="green" dot>Enough room</Chip> : <Chip tone="amber" dot>Low on memory</Chip>}>
            <div className="flex flex-col gap-4 border-t px-5 py-4">
              <Meter icon={MemoryStickIcon} name="Memory" {...memory} />
              <Meter icon={HardDriveIcon} name="Storage" {...disk} />
              <p className="text-[13px] leading-5 text-muted-foreground">{low && 'Tasks can fail when storage runs out. '}{room ? `${low ? 'There is memory' : 'Room'} for about ${plural(room, 'more subagent', 'more subagents')}.` : 'New subagents may be slow until there is more memory.'}{worktrees > 5e8 && ` Worktrees use ${gigabytes(worktrees)} GB.`}</p>
              {state.trashName && <Button asChild variant={low ? 'default' : 'outline'} size="sm" className="self-start"><a href="#/clean-up"><SparklesIcon />Ask Claude to clean up storage</a></Button>}
            </div>
          </Section>
        </div>
      </div>
    </Page>
  )
}

function Stat({ icon: Icon, name, value, note }: { icon: LucideIcon; name: string; value: number; note: string }) {
  return (
    <a href="#/tasks" className="rounded-[14px] border bg-card px-5 py-4 text-sm hover:border-ring">
      <span className="flex items-center justify-between gap-2 font-medium">{name}<Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" /></span>
      <span className="mt-2 block text-[32px] leading-10 font-semibold tracking-tight tabular-nums">{value}</span>
      <span className="block text-[13px] text-muted-foreground">{note}</span>
    </a>
  )
}
function Meter({ icon: Icon, name, free, total }: { icon: LucideIcon; name: string; free: number; total: number }) {
  const used = total ? 1 - free / total : 0
  return (
    <div>
      <div className="flex items-center gap-2"><Icon aria-hidden className="size-4 text-muted-foreground" /><span className="font-medium">{name}</span><span className="ml-auto text-[13px] text-muted-foreground tabular-nums">{gigabytes(free)} of {gigabytes(total)} GB free</span></div>
      <div role="meter" aria-label={`${name} in use`} aria-valuenow={Math.round(used * 100)} aria-valuemin={0} aria-valuemax={100} className="mt-2 h-1.5 overflow-hidden rounded-full bg-track"><div className={`h-full rounded-full ${nearlyFull({ free, total }) ? 'bg-tone-amber' : 'bg-foreground'}`} style={{ width: `${used * 100}%` }} /></div>
    </div>
  )
}
