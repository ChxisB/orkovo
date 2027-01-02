import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AlarmClockIcon, ArchiveIcon, EllipsisIcon, InfoIcon, Maximize2Icon, MessageSquareIcon, Trash2Icon, XIcon } from 'lucide-react'
import { toast } from 'sonner'
import { ArtifactCard, Gallery } from '@/components/artifact-card'
import { AgentsAtOnce, StateWord, useClock, Word, Worked } from '@/components/bits'
import { ChatSide } from '@/components/chat-side'
import { Checklist, Progress } from '@/components/checklist'
import { Diff } from '@/components/code'
import { madeAt, whenRead } from '@/components/comments'
import { Confirm } from '@/components/confirm'
import { Files, Sources } from '@/components/document'
import { FactoryFloor } from '@/components/factory-floor'
import { FlowMap } from '@/components/flow-map'
import { LiveView } from '@/components/live-view'
import { Markdown } from '@/components/markdown'
import { MessageBox, PermissionSelect, QuietTrigger } from '@/components/message-box'
import { Bar, Page } from '@/components/page'
import { Questions, useTaskQuestion } from '@/components/question'
import { Ref } from '@/components/ref'
import { LEVEL } from '@/components/related'
import { Foot, Log, SideButton, Split, Top, useEnd, useSide, type Panel } from '@/components/story'
import { Main, PlanOf, TaskTags, useDismiss } from '@/components/task-extras'
import { AfterTest, Now, Outcome, Told } from '@/components/task-story'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Select, SelectContent, SelectItem, SelectValue } from '@/components/ui/select'
import { SheetTitle } from '@/components/ui/sheet'
import { go, useRead, useStore, withSteps, type ChangedFile, type FullTask, type Task, type Todo } from '@/lib/api'
import { aiOf, chatOf, clock, isSnoozed, planAgentsOf, questionsOf, statusOf, stepName } from '@/lib/format'
import { drafts, keepOpen } from '@/lib/kept'
import { written } from '@/lib/written'

export default function TaskPage({ id, tab = '' }: { id: string; tab?: string }) {
  const { state } = useStore()
  const slim = state.tasks.find((item) => item.id === id)
  if (!slim) return <Page title="This task is gone" trail={[['Chats', '/chats']]} about="It was removed, or its project was."><Button asChild variant="outline" className="self-start"><a href="#/chats">See all chats</a></Button></Page>
  return <Open key={id} task={withSteps(state, slim)} tab={tab} />
}

type Drawer = { close: () => void }

/** The same task, in a drawer over the page you are on. */
export function TaskPeek({ id, ...drawer }: { id: string } & Drawer) {
  const { state } = useStore()
  const slim = state.tasks.find((item) => item.id === id)
  if (slim) return <Open task={withSteps(state, slim)} tab="" drawer={drawer} />
  return <div className="flex flex-col items-start gap-3 p-6"><SheetTitle>This task is gone</SheetTitle><Button variant="outline" onClick={drawer.close}>Close</Button></div>
}

const NOW = 'now'
function Open({ task, tab, drawer }: { task: Task; tab: string; drawer?: Drawer }) {
  const { state, send, projectName } = useStore()
  const { id } = task
  const { data: full } = useRead<FullTask>(`/tasks/${id}`, task.updatedAt)
  const { data: changed } = useRead<{ files: ChangedFile[] }>(task.startedAt && task.kind === 'task' ? `/tasks/${id}/changes` : '', task.updatedAt)
  const taskQuestion = useTaskQuestion()
  const [box, setBox] = useState(0)
  const [step, setStep] = useState(NOW)
  const [picked, setPicked] = useState('')
  // The sub-tasks open from the step line. They open by themselves when one of them needs you or went wrong.
  const [listPicked, setListPicked] = useState<boolean>()
  const listOpen = listPicked ?? Boolean(task.checklist?.some((item) => item.state === 'you' || item.state === 'failed'))
  const { data: todo } = useRead<Todo>(listOpen && task.checklist?.length ? `/tasks/${id}/todo` : '', task.updatedAt)
  const foot = useRef<HTMLDivElement>(null)
  // A new plan can leave out the sub-task that was open.
  const part = task.checklist?.some((item) => item.title === picked) ? picked : ''
  const active = task.status === 'active'
  // A test keeps the look of a chat when it is over: what it found is in the story.
  const finished = task.kind === 'task' && !task.tryOut && !task.answered && (statusOf(task) === 'check' || task.status === 'done')
  const tested = Boolean(task.tryOut) && task.status === 'done'
  // A test is watched in the live view, so its panel starts there.
  const side = useSide(tab || (task.tryOut ? 'live' : ''), Boolean(tab))
  // Finished work opens at its result. Once the person writes there, the page follows to the answer.
  const since = madeAt(task)
  const [wrote, setWrote] = useState<string>()
  const end = useEnd(!finished || (Boolean(since) && wrote === since))
  useClock(active)
  // The Chats of its project lead back here. A look in the drawer does not count.
  useEffect(() => {
    if (task.kind === 'task' && !drawer) keepOpen(task.projectId, { task: id })
  }, [task.kind, task.projectId, id, drawer])
  // The drawer has no side panel. What would open there opens in full view.
  const look = (panel: string) => (drawer ? void go(`/tasks/${id}/${panel}`) : side.show(panel))

  if (!drawer && task.kind === 'map' && full?.map && !active) {
    return <><Bar title={task.title} trail={[[projectName(task.projectId), `/projects/${task.projectId}/context`]]} badge={<><Ref value={task.ref} /><StateWord task={task} /></>} actions={<><Main task={task} /><More task={task} full={full} /></>} /><div className="min-h-0 flex-1 overflow-y-auto"><FlowMap key={full.updatedAt} map={full.map} /></div></>
  }

  const files = changed?.files ?? []
  const code = !task.work || task.work === 'code'
  const tries = full?.tries ?? []
  const planStep = task.steps.find((item) => item.kind === 'plan')?.name ?? 'Plan'
  // The last word on the plan that is shown. One that is asked about now has none yet.
  const agreed = task.runs.findLast((run) => run.kind === 'plan' && !run.answered)?.answers.at(-1)
  const waits = questionsOf(task).sort((a, b) => (a.askedAt ?? '').localeCompare(b.askedAt ?? ''))
  // With several, each one says which step it is from.
  const asked = waits.map((run) => taskQuestion(task, run, waits.length > 1 ? [stepName(task, run.step), run.part].filter(Boolean).join(': ') : undefined))
  const toQuestion = () => {
    if (side.big) side.grow()
    setTimeout(() => {
      const at = document.getElementById('question')
      const closed = at?.querySelector<HTMLElement>('[data-show]')
      if (closed) closed.click()
      else at?.querySelector<HTMLElement>('[data-row]')?.focus()
    }, 50)
  }

  const live: Panel | false = tries.length > 0 && { id: 'live', name: 'Live view', roomy: task.tryOut, view: <LiveView task={task} tries={tries} comments={full?.comments} big={side.big} onNext={toQuestion} /> }
  const made: (Panel | false)[] = [
    !code && Boolean(task.files?.length) && { id: 'files', name: 'Document', roomy: true, view: <div className="p-4"><Files task={task} changes={files} /></div> },
    code && files.length > 0 && { id: 'changes', name: 'Changes', roomy: true, view: <Diff files={files.map((file) => ({ ...file, note: file.binary ? 'This is not a text file, so there is no code to show.' : 'The content did not change, only the file itself.' }))} /> },
  ]
  const panels = ([
    { id: 'overview', name: 'Overview', slim: true, view: <ChatSide at={`/tasks/${id}/side`} stamp={task.updatedAt} /> },
    ...(finished ? [...made, live] : [live, ...made]),
    task.hasPlan && { id: 'plan', name: planStep, view: <div className="px-5 pt-4 pb-8">{agreed && <p className="mb-3 text-[13px] text-muted-foreground">{task.kept ? `You kept this plan at ${clock(agreed.at)} and stopped there` : `You agreed at ${clock(agreed.at)}`}</p>}{full?.plan && <Markdown text={full.plan} />}</div> },
    task.kind === 'task' && task.steps.length > 1 && { id: 'floor', name: 'Factory floor', roomy: true, whole: true, view: <FactoryFloor task={task} full={full} /> },
    full?.map && { id: 'map', name: 'Flow map', roomy: true, view: <FlowMap key={full.updatedAt} map={full.map} files={files} busy={active ? task.runs.filter((run) => run.status === 'running').map((run) => run.activity) : []} /> },
    Boolean(task.sources?.length) && { id: 'sources', name: 'Sources', view: <div className="p-4"><Sources items={task.sources!} /></div> },
    task.artifacts.length > 0 && { id: 'artifacts', name: 'Artifacts', view: <div className="flex flex-col gap-5 px-5 pt-4 pb-8"><Gallery>{task.artifacts.map((item) => <ArtifactCard key={item.slug} item={state.artifacts.items.find((other) => other.url === item.url) ?? { ...item, preview: null }} />)}</Gallery><p className="text-[13px] text-muted-foreground"><a className="underline underline-offset-4" href={`#/projects/${task.projectId}/artifacts`}>Add another one</a> from the project.</p></div> },
  ] as (Panel | false)[]).filter((panel): panel is Panel => Boolean(panel))

  const talks = task.kind === 'task' && task.status !== 'dismissed'
  const project = state.projects.find((item) => item.id === task.projectId)
  // How the task is doing, and what can be done now, sit inside the message box, so nothing lies over the messages. They go
  // to the top line when that box is not on screen: there is none, or an enlarged side panel covers it.
  const atTop = !talks || (!drawer && side.open && side.big)

  const later = active ? task.steps.slice(task.steps.findIndex((item) => item.id === task.step) + 1) : []
  const target = later.some((item) => item.id === step) ? step : NOW
  const boxId = `task ${id}`
  const show = async (page: string) => {
    if (!tries.length) return void Object.assign(document.createElement('a'), { href: page, target: '_blank', rel: 'noreferrer' }).click()
    look('live')
    await send('POST', `/tasks/${id}/live`, { do: 'open', address: page })
  }
  const read = !code && task.files?.length ? () => look('files') : undefined
  const ask = part ? 'Say something about this sub-task' : task.tryOut ? (tested ? 'Say what else to try' : 'Say something about this test') : finished ? 'Ask something, ask for a change, or say it is good' : active || task.status === 'stopped' ? 'Ask something, or say what to change' : 'Say something about this task'
  const pick = (next: string) => {
    setPicked(next)
    if (next) setTimeout(() => foot.current?.querySelector('textarea')?.focus(), 0)
  }

  const badge = <>{task.tryOut && <Word tone="green">Test</Word>}<StateWord task={task} /></>

  const story = (
    <>
      {task.kind === 'task' && (task.steps.length > 1 || Boolean(task.checklist?.length)) && (
        <Top>
          <Progress task={task} list={{ open: listOpen, toggle: () => setListPicked(!listOpen) }} />
          {listOpen && Boolean(task.checklist?.length) && <Checklist task={task} items={todo?.items} comments={full?.comments ?? []} open={part} onOpen={pick} />}
        </Top>
      )}
      <Log end={end} gap={finished ? 'gap-[34px] py-7' : undefined}>
        {finished
          ? <Outcome task={task} full={full} files={code ? files : []} onFiles={() => look('changes')} onDocument={read} onShow={show} onFinish={(text) => { drafts.set(boxId, text); setBox(box + 1) }} />
          : <><Told task={task} full={full} /><Now task={task} files={code ? files : []} onFiles={() => look('changes')} onDocument={read} />{tested && <AfterTest task={task} />}</>}
      </Log>
      {(talks || asked.length > 0) && (
        <Foot>
          <div id="question"><Questions items={asked} /></div>
          {talks && <div ref={foot}>
            <MessageBox
              key={box} id={boxId} project={{ id: task.projectId, name: projectName(task.projectId) }} focus={box > 0} label={ask} placeholder={ask}
              // A test changes nothing, so there is nothing to choose.
              left={!task.tryOut && project && <PermissionSelect value={task.permissions} follows={project.factory.permissions} onChange={(permissions) => send('PATCH', `/tasks/${id}`, { permissions })} />}
              hint={part ? whenRead(task, part) : target === NOW ? tested ? `${aiOf(task, task.step)} tries it again. It changes no code.` : whenRead(task) : `${aiOf(task, target)} reads it when the task gets to ${stepName(task, target)}.`}
              right={part ? (
                <button type="button" title={part} aria-label={`Do not write about the sub-task ${part}`} onClick={() => setPicked('')} className="flex max-w-52 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"><span className="truncate">On: {part}</span><XIcon aria-hidden className="size-3 shrink-0" /></button>
              ) : later.length > 0 && (
                <Select value={target} onValueChange={setStep}>
                  <QuietTrigger aria-label="When it should be used"><SelectValue /></QuietTrigger>
                  <SelectContent><SelectItem value={NOW}>For now</SelectItem>{later.map((item) => <SelectItem key={item.id} value={item.id}>For {item.name}</SelectItem>)}</SelectContent>
                </Select>
              )}
              foot={(
                <div role="group" aria-label="Task status" className="flex min-h-10 flex-wrap items-center gap-2 border-t py-1 pr-2 pl-4">
                  {badge}
                  <div className="ml-auto flex items-center gap-1.5"><Main task={task} /></div>
                </div>
              )}
              onSend={async (message) => {
                if (!(await send('POST', `/tasks/${id}/comment`, { ...message, step: part || target === NOW ? '' : target, ...(part && { part }) }))) return false
                setWrote(since)
                end.atEnd.current = true
                return true
              }}
            />
          </div>}
        </Foot>
      )}
    </>
  )

  if (drawer) return (
    <>
      <header className="flex shrink-0 items-center gap-2 py-2 pr-3 pl-6 max-sm:gap-1 max-sm:pl-4">
        <div className="mr-auto min-w-0">
          <p className="flex items-center gap-2 text-xs text-muted-foreground"><Ref value={task.ref} className="-mx-1" /><span className="truncate">{projectName(task.projectId)}</span></p>
          <SheetTitle title={task.title} className="truncate text-sm">{task.title}</SheetTitle>
        </div>
        {/* A phone has no room for it beside the title. The steps under it say where the task is. */}
        {atTop && <><div className="flex shrink-0 items-center gap-2 max-sm:hidden">{badge}</div><Main task={task} /></>}
        <More task={task} full={full} onRemoved={drawer.close} />
        <Button variant="ghost" size="icon-sm" title="Full view" aria-label="Full view" className="rounded-[9px] text-muted-foreground" onClick={() => go(`/tasks/${id}`)}><Maximize2Icon /></Button>
        <Button variant="ghost" size="icon-sm" title="Close" aria-label="Close" className="rounded-[9px] text-muted-foreground" onClick={drawer.close}><XIcon /></Button>
      </header>
      {story}
    </>
  )
  return (
    <>
      <Split side={side} panels={panels} label="Task" top={<Bar title={task.title} back={task.chat} trail={[[projectName(task.projectId), `/projects/${task.projectId}`]]} badge={<><Ref value={task.ref} />{badge}</>} actions={<>{atTop && <Main task={task} />}<More task={task} full={full} />{!side.open && <SideButton side={side} />}</>} />}>{story}</Split>
    </>
  )
}

/** The rest that can be done with the task, behind the dots. */
function More({ task, full, onRemoved = () => go('/chats') }: { task: Task; full?: FullTask | null; onRemoved?: () => void }) {
  const { send } = useStore()
  const dismiss = useDismiss()
  const [details, setDetails] = useState(false)
  const act = (what: string, body = {}) => send('POST', `/tasks/${task.id}/${what}`, body)
  const chat = chatOf(task)
  const questions = questionsOf(task).filter((run) => !isSnoozed(run))
  const later = async () => {
    const snooze = (on: boolean) => Promise.all(questions.map((run) => act('snooze', { runId: run.id, on })))
    if ((await snooze(true)).every(Boolean)) toast('You see it again tomorrow at 9:00.', { action: { label: 'Undo', onClick: () => snooze(false) } })
  }
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label="More" title="More" className="rounded-[9px] text-muted-foreground"><EllipsisIcon /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onSelect={() => setDetails(true)}><InfoIcon />Details</DropdownMenuItem>
          {chat && <DropdownMenuItem onSelect={() => go(`/chats/${chat}`)}><MessageSquareIcon />Open chat</DropdownMenuItem>}
          {questions.length > 0 && <DropdownMenuItem onSelect={later}><AlarmClockIcon />Ask me tomorrow</DropdownMenuItem>}
          {task.kind === 'task' && !['done', 'dismissed'].includes(task.status) && <DropdownMenuItem onSelect={() => dismiss(task)}><ArchiveIcon />No longer needed</DropdownMenuItem>}
          {task.status !== 'active' && (
            <>
              <DropdownMenuSeparator />
              <Confirm title="Remove this task?" text="Its plan, history and answers go away for good. Changes in your code stay." yes="Remove" onYes={async () => { if (await send('DELETE', `/tasks/${task.id}`)) onRemoved() }}>
                <DropdownMenuItem variant="destructive" onSelect={(event) => event.preventDefault()}><Trash2Icon />Remove this task</DropdownMenuItem>
              </Confirm>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <Details task={task} full={full} open={details} onChange={setDetails} />
    </>
  )
}

const Info = ({ name, children }: { name: string; children: ReactNode }) => <div className="grid grid-cols-[130px_1fr] items-baseline gap-4 border-t py-2.5"><dt className="text-muted-foreground">{name}</dt><dd className="min-w-0 wrap-anywhere">{children}</dd></div>
function Details({ task, full, open, onChange }: { task: Task; full?: FullTask | null; open: boolean; onChange: (open: boolean) => void }) {
  const { state, send, projectName } = useStore()
  const project = state.projects.find((item) => item.id === task.projectId)
  const related = project ? state.projects.filter((other) => project.links[other.id] && (!task.related || task.related.includes(other.id))) : []
  const planAgents = project && planAgentsOf(project, task.group)
  return (
    <Dialog open={open} onOpenChange={onChange}>
      <DialogContent className="max-h-[85svh] overflow-y-auto sm:max-w-xl">
        <DialogTitle>Details</DialogTitle>
        <DialogDescription className="sr-only">Where and how this task is done.</DialogDescription>
        <dl className="text-sm leading-6">
          {full?.details && <Info name="What you asked"><span className="whitespace-pre-wrap">{written(full.details).text}</span></Info>}
          <Info name="Project"><a className="underline underline-offset-4" href={`#/projects/${task.projectId}`}>{projectName(task.projectId)}</a></Info>
          {task.startedAt && <Info name="Time"><Worked task={task} /></Info>}
          {task.kind === 'task' && <Info name="Plan"><span className="flex flex-wrap items-center gap-2"><TaskTags task={task} />{task.status !== 'dismissed' && <PlanOf task={task} />}</span></Info>}
          {project && task.kind === 'task' && task.status !== 'dismissed' && <Info name="Agents at once"><AgentsAtOnce value={task.maxAgents} follows={planAgents ?? project.factory.maxSubagents} from={planAgents === undefined ? 'project' : 'plan'} onChange={(agents) => send('PATCH', `/tasks/${task.id}`, { agents })} /></Info>}
          {related.length > 0 && <Info name="Related projects"><a className="underline underline-offset-4" href={`#/projects/${task.projectId}/related`}>{related.map((other) => `${other.name}, ${LEVEL[project!.links[other.id].level].toLowerCase()}`).join('; ')}</a></Info>}
          {task.branch && <Info name="Branch"><code className="font-mono text-[13px]">{task.branch}</code></Info>}
          {task.worktree && (
            <Info name="Worktree">
              <code className="font-mono text-[13px]">{task.worktree.path}</code>
              {task.status !== 'active' && <Confirm title="Remove the worktree?" text={`This removes the folder ${task.worktree.path}. The branch ${task.branch} stays. If the folder holds work that was not committed, nothing is removed.`} yes="Remove worktree" onYes={() => send('POST', `/tasks/${task.id}/remove-worktree`, {})}><Button variant="outline" size="sm" className="mt-2 flex">Remove worktree</Button></Confirm>}
            </Info>
          )}
        </dl>
      </DialogContent>
    </Dialog>
  )
}
