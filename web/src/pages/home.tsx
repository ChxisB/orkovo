import { useEffect, useState } from 'react'
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, PlusIcon, SlidersHorizontalIcon } from 'lucide-react'
import { toast } from 'sonner'
import { AiAccounts } from '@/components/ai'
import { LineRow, Quiet, SmallHead, StateWord, useClock } from '@/components/bits'
import { drafts, MessageBox, QuietTrigger } from '@/components/message-box'
import { Page, Scroll } from '@/components/page'
import { QuestionCard } from '@/components/question'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectValue } from '@/components/ui/select'
import { go, useStore, type Task, type Work } from '@/lib/api'
import { guessWork, isSnoozed, nearlyFull, questionsOf, SPACE, statusOf, titleOf, when, WORK, WORKS } from '@/lib/format'

export default function HomePage() {
  const { state, tasks, projects, projectName, send, space } = useStore()
  const [at, setAt] = useState(0)
  useClock()

  if (!projects.length) return <Start />

  const questions = tasks.flatMap((task) => questionsOf(task).filter((run) => run.question?.kind !== 'ship' && !isSnoozed(run)).map((run) => ({ task, run }))).sort((a, b) => (a.run.askedAt ?? '').localeCompare(b.run.askedAt ?? ''))
  const now = Math.min(at, questions.length - 1)
  const open = questions[now]
  const look = tasks.filter((task) => task.status === 'failed' || (statusOf(task) === 'check' && !questionsOf(task).some(isSnoozed)))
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
        <NewTask key={space} />
      </div>

      {open ? (
        <section aria-label="Needs your answer" className="flex flex-col gap-1.5">
          <SmallHead action={questions.length > 1 && (
            <span className="flex items-center gap-1 tabular-nums">{now + 1} of {questions.length}
              <Button variant="ghost" size="icon-sm" aria-label="The question before" onClick={() => setAt((now - 1 + questions.length) % questions.length)}><ChevronLeftIcon /></Button>
              <Button variant="ghost" size="icon-sm" aria-label="The next question" onClick={() => setAt((now + 1) % questions.length)}><ChevronRightIcon /></Button>
            </span>
          )}><span aria-hidden className="size-1.5 rounded-full bg-tone-amber" /><span className="text-tone-amber-fg">Needs your answer</span></SmallHead>
          <QuestionCard key={open.run.id + open.run.askedAt} task={open.task} run={open.run} about={`${open.task.title}, ${projectName(open.task.projectId)}`} />
        </section>
      ) : !look.length && (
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
          <SmallHead action={waiting.length > 6 && <a href="#/tasks" className="hover:text-foreground">See all {waiting.length}</a>}>Up next</SmallHead>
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
      <a href={`#/tasks/${task.id}`} className="min-w-0 truncate outline-none after:absolute after:inset-0 after:rounded-[10px] focus-visible:after:ring-3 focus-visible:after:ring-ring/50">{task.title}</a>
      <span className="shrink-0 text-[13px] text-muted-foreground">{about}</span><span className="ml-auto flex shrink-0">{children}</span>
    </LineRow>
  )
}

/** Type it, press Enter, and it starts. The full form is one click away. */
function NewTask() {
  const { projects, send } = useStore()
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
      key={round} id="home" label="What should we work on?" placeholder="Say it in your own words" project={project}
      left={
        <Select value={project.id} onValueChange={(id) => { setChosen(id); localStorage.setItem('orkovo-project', id) }}>
          <QuietTrigger aria-label="Project"><SelectValue /></QuietTrigger>
          <SelectContent>{projects.map(({ id, name }) => <SelectItem key={id} value={id}>{name}</SelectItem>)}</SelectContent>
        </Select>
      }
      right={
        <>
          <Select value={work} onValueChange={(next) => setWork(next as Work)}>
            <QuietTrigger aria-label="Kind of work"><SelectValue /></QuietTrigger>
            <SelectContent align="end"><SelectItem value="auto">Any kind of work</SelectItem>{WORKS.map((id) => <SelectItem key={id} value={id}>{WORK[id].name}</SelectItem>)}</SelectContent>
          </Select>
          <Button asChild variant="ghost" size="icon-sm" title="More choices" className="rounded-[9px] text-muted-foreground"><a href={`#/tasks/new/${project.id}`}><SlidersHorizontalIcon /><span className="sr-only">More choices for this task</span></a></Button>
        </>
      }
      onSend={async ({ text, files }) => {
        const task = await send<Task>('POST', '/tasks', { projectId: project.id, ...titleOf(text || files[0].name), files, work: work === 'auto' ? guessWork(text) ?? 'code' : work, start: true })
        if (!task) return false
        drafts.delete('home')
        go(`/tasks/${task.id}`)
      }}
    />
  )
}

/** Nothing here yet. */
function Start() {
  const { state, space } = useStore()
  const first = state.spaces[space].ai[state.spaces[space].provider]
  if (state.projects.length)
    return (
      <Page title="Home" className="max-w-[720px] pt-[76px]">
        <h2 className="text-2xl font-semibold tracking-tight">No {space} projects yet</h2>
        <p className="-mt-3 text-sm text-muted-foreground">Add a project folder here, or open a project of the other side and set it to {SPACE[space].name}.</p>
        <div><Button asChild size="lg"><a href="#/add"><PlusIcon />Add a project</a></Button></div>
      </Page>
    )
  return (
    <Page title="Home" className="max-w-[720px] pt-[76px]">
      <h2 className="text-2xl font-semibold tracking-tight">Welcome to Orkovo</h2>
      <p className="-mt-3 text-sm text-muted-foreground">Choose a project folder first. Orkovo reads the rest from there, and your first task can start.</p>
      <div><Button asChild size="lg"><a href="#/add"><PlusIcon />Add a project</a></Button></div>
      {!first.signedIn && !first.checking && <AiAccounts space={space} />}
      {state.startAtLogin && <p className="text-[13px] leading-5 text-muted-foreground">Orkovo starts by itself when you log in, so tasks and schedules go on. You can switch that off in <a className="underline underline-offset-4" href="#/settings/computer">Settings</a>.</p>}
    </Page>
  )
}
