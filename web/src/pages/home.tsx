import { useEffect, useState } from 'react'
import { CheckIcon, PlusIcon, SlidersHorizontalIcon } from 'lucide-react'
import { toast } from 'sonner'
import { LineRow, Quiet, SmallHead, StateWord, useClock } from '@/components/bits'
import { begin, MessageBox, QuietTrigger } from '@/components/message-box'
import { NeedsYou } from '@/components/needs-you'
import { Page, Scroll } from '@/components/page'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectValue } from '@/components/ui/select'
import { go, useStore, type Task, type Work } from '@/lib/api'
import { goingOf, nearlyFull, SPACE, statusOf, when, WORK, WORKS } from '@/lib/format'
import { drafts } from '@/lib/kept'
import { peek } from '@/lib/peek'

export default function HomePage() {
  const { state, tasks, projects, projectName, send, view } = useStore()
  useClock()

  if (!projects.length) return <Start />

  const needs = tasks.filter((task) => goingOf(task) === 'you')
  const look = tasks.filter((task) => goingOf(task) === 'check')
  const working = tasks.some((task) => statusOf(task) === 'working')
  const ids = new Set(projects.map((project) => project.id))
  const waiting = tasks.filter((task) => task.status === 'upcoming')
  const planned = state.schedules.filter((item) => item.on && item.next && (!item.projectId || ids.has(item.projectId))).sort((a, b) => a.next!.localeCompare(b.next!))
  const { memory, disk, room } = state.machine
  const low = nearlyFull(disk)
  const start = async (task: Task) => {
    if (await send('POST', `/tasks/${task.id}/start`, {})) toast(`“${task.title}” started.`, { action: { label: 'Open', onClick: () => go(`/tasks/${task.id}`) } })
  }

  return (
    <Scroll className="max-w-[720px] gap-10 pt-[76px] pb-7">
      <div className="flex flex-col gap-5">
        <h1 className="text-center text-2xl font-semibold tracking-tight">What should we work on?</h1>
        <NewTask key={view} />
      </div>

      {needs.length > 0 ? <NeedsYou tasks={needs} /> : !look.length && (
        <div className="flex flex-col items-center py-4 text-center text-sm">
          <CheckIcon aria-hidden className="size-5 text-tone-green-fg" />
          <p className="mt-2 font-medium">Nothing needs you</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">{working ? 'Your tasks are running. You hear it when something is ready.' : 'Nothing is running either.'}</p>
        </div>
      )}

      {look.length > 0 && (
        <section aria-label="Ready for you">
          <SmallHead>Ready for you</SmallHead>
          {look.map((task) => <TaskRow key={task.id} task={task} about={projectName(task.projectId)}><StateWord task={task} /></TaskRow>)}
        </section>
      )}

      {waiting.length + planned.length > 0 && (
        <section aria-label="Up next">
          <SmallHead action={waiting.length > 6 && <a href="#/chats" className="hover:text-foreground">See all {waiting.length}</a>}>Up next</SmallHead>
          {waiting.slice(0, 6).map((task) => <TaskRow key={task.id} task={task} about={projectName(task.projectId)}><Quiet className="relative -mr-2.5" onClick={() => start(task)}>Start<span className="sr-only"> {task.title}</span></Quiet></TaskRow>)}
          {planned.slice(0, 4).map((item) => <LineRow key={item.id}><a href="#/schedules" className="min-w-0 truncate outline-none after:absolute after:inset-0 after:rounded-[10px] focus-visible:after:ring-3 focus-visible:after:ring-ring/50">{item.title}</a><span className="truncate text-[13px] text-muted-foreground">{projectName(item.projectId)}</span><span className="ml-auto text-[13px] whitespace-nowrap text-muted-foreground first-letter:uppercase">{when(item.next)}</span></LineRow>)}
        </section>
      )}

      <p className="mt-auto text-center text-[13px] text-muted-foreground">
        {low ? <span className="text-tone-amber-fg">This computer is low on storage.</span> : room ? 'This computer has enough memory and storage.' : <span className="text-tone-amber-fg">This computer is low on memory, so new tasks may be slow.</span>}
        {low && state.trashName && <> <a href="#/clean-up" className="text-foreground underline underline-offset-4">Clean up</a></>}
        <span className="sr-only"> {Math.round(memory.free / 1e9)} GB of memory and {Math.round(disk.free / 1e9)} GB of storage are free.</span>
      </p>
    </Scroll>
  )
}

/** The name opens the task, wherever you click in the row. */
function TaskRow({ task, about, children }: { task: Task; about: string; children: React.ReactNode }) {
  return (
    <LineRow>
      <a href={`#/tasks/${task.id}`} onClick={peek(task.id)} className="min-w-0 truncate outline-none after:absolute after:inset-0 after:rounded-[10px] focus-visible:after:ring-3 focus-visible:after:ring-ring/50">{task.title}</a>
      <span className="shrink-0 text-[13px] text-muted-foreground">{about}</span><span className="ml-auto flex shrink-0">{children}</span>
    </LineRow>
  )
}

/** Type it, press Enter, and it starts. The full form is one click away. */
function NewTask() {
  const { projects, send, view } = useStore()
  const [chosen, setChosen] = useState(() => localStorage.getItem('orkovo-project') ?? '')
  const [work, setWork] = useState<Work | 'auto'>('auto')
  const [round, setRound] = useState(0)
  useEffect(() => {
    // The search window wrote something into the box.
    const fill = () => setRound((count) => count + 1)
    addEventListener('orkovo-draft', fill)
    return () => removeEventListener('orkovo-draft', fill)
  }, [])
  const project = projects.find(({ id }) => id === chosen) ?? projects[0]
  return (
    <MessageBox
      key={round} id={`home ${view}`} label="What should we work on?" placeholder="Ask anything, or say what to make" project={project}
      left={
        <Select value={project.id} onValueChange={(id) => { setChosen(id); localStorage.setItem('orkovo-project', id) }}>
          <QuietTrigger aria-label="Project"><SelectValue /></QuietTrigger>
          <SelectContent>{projects.map(({ id, name }) => <SelectItem key={id} value={id}>{name}</SelectItem>)}</SelectContent>
        </Select>
      }
      modes={{ factory: (
        <>
          <Select value={work} onValueChange={(next) => setWork(next as Work)}>
            <QuietTrigger aria-label="Kind of work"><SelectValue /></QuietTrigger>
            <SelectContent align="end"><SelectItem value="auto">Any kind of work</SelectItem>{WORKS.map((id) => <SelectItem key={id} value={id}>{WORK[id].name}</SelectItem>)}</SelectContent>
          </Select>
          <Button asChild variant="ghost" size="icon-sm" title="More choices" className="rounded-[9px] text-muted-foreground"><a href={`#/tasks/new/${project.id}`}><SlidersHorizontalIcon /><span className="sr-only">More choices for this task</span></a></Button>
        </>
      ) }}
      onSend={async (message) => {
        const sent = await begin(message, { project: project.id, work: message.mode === 'factory' && work !== 'auto' ? work : undefined, send })
        if (sent !== false) drafts.delete(`home ${view}`)
        return sent
      }}
    />
  )
}

/** Nothing here yet. */
export function Start({ title = 'Home' }: { title?: string }) {
  const { state, view } = useStore()
  const both = view === 'both'
  const other = both ? ', or open a project and set it to Both' : `, or open a project of the other side and set it to ${SPACE[view].name} or Both`
  return (
    <Page title={title} className="max-w-[720px] pt-[76px]">
      <h2 className="text-2xl font-semibold tracking-tight">{both ? 'No folders on both sides yet' : `No ${view} projects yet`}</h2>
      <p className="-mt-3 text-sm text-muted-foreground">{both ? 'Add a project folder as Both' : 'Add a project folder here'}{state.projects.length ? other : ', and your first task can start'}.</p>
      <div><Button asChild size="lg"><a href="#/add"><PlusIcon />Add a project</a></Button></div>
    </Page>
  )
}
