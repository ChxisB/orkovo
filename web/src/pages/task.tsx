import { useState, type ReactNode } from 'react'
import { ArrowLeftIcon, ArrowRightIcon, BotIcon, FolderIcon, GitBranchIcon, ListIcon, MessageSquareIcon, PlayIcon, RotateCcwIcon, SquareIcon, Trash2Icon, Undo2Icon, WorkflowIcon } from 'lucide-react'
import { ArtifactCard, Gallery } from '@/components/artifact-card'
import { Chip, Nothing, PageTabs, Row, Rows, Section, StatusChip, Tile, useClock, Worked } from '@/components/bits'
import { CodeBox } from '@/components/code'
import { CommentBox, Thread } from '@/components/comments'
import { Confirm } from '@/components/confirm'
import { FlowMap } from '@/components/flow-map'
import { Markdown } from '@/components/markdown'
import { Page } from '@/components/page'
import { QuestionForm } from '@/components/question'
import { LEVEL } from '@/components/related'
import { LiveView } from '@/components/live-view'
import { StepFlow } from '@/components/step-flow'
import { Files, Sources } from '@/components/document'
import { Dismiss, PlanOf, TaskTags } from '@/components/task-extras'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'
import { go, useRead, useStore, withSteps, type ChangedFile, type FullTask, type Run, type Step, type Task, type Try } from '@/lib/api'
import { ago, aiOf, busyRuns, chatOf, clock, duration, plural, questionsOf, roundOf, sentBack, stepIcon, stepSetup, stepState, workedMs } from '@/lib/format'
import { cn } from '@/lib/utils'

export default function TaskPage({ id, tab = '' }: { id: string; tab?: string }) {
  const { state, send, projectName } = useStore()
  const slim = state.tasks.find((task) => task.id === id)
  const { data: full, error } = useRead<FullTask>(`/tasks/${id}`, slim?.updatedAt)
  const changes = useRead<{ files: ChangedFile[] }>(slim?.startedAt && slim.kind === 'task' ? `/tasks/${id}/changes` : '', slim?.updatedAt)
  useClock(slim?.status === 'active')
  if (!slim) return <Page title="This task is gone" crumb="Task" trail={[['Tasks', '/tasks']]} about="It was removed, or its project was."><div><Button asChild variant="outline"><a href="#/tasks">See all tasks</a></Button></div></Page>

  const task = withSteps(state, slim)
  const files = changes.data?.files
  const code = (task.work ?? 'code') === 'code'
  const planName = task.steps.find((step) => step.kind === 'plan')?.name ?? 'Plan'
  const tabs = [
    { id: 'work', name: 'Work' },
    ...(task.hasMap ? [{ id: 'map', name: 'Flow map' }] : []),
    ...(task.hasPlan ? [{ id: 'plan', name: planName }] : []),
    ...(!code && task.files?.length ? [{ id: 'files', name: task.files.length > 1 ? 'Files' : 'Document', count: task.files.length > 1 ? task.files.length : undefined }] : []),
    ...(!code && task.sources?.length ? [{ id: 'sources', name: 'Sources', count: task.sources.length }] : []),
    ...(code && task.kind === 'task' && task.startedAt ? [{ id: 'changes', name: 'Changes', count: files?.length || undefined }] : []),
    ...(task.artifacts.length ? [{ id: 'artifacts', name: 'Artifacts', count: task.artifacts.length }] : []),
  ]
  const at = tabs.some((item) => item.id === tab) ? tab : task.kind === 'map' && task.hasMap ? 'map' : 'work'
  const chat = chatOf(task)
  const act = (what: string) => send('POST', `/tasks/${id}/${what}`, {})

  return (
    <Page
      title={task.title}
      trail={task.kind === 'map' ? [[projectName(task.projectId), `/projects/${task.projectId}/context`]] : [['Tasks', '/tasks']]}
      badge={<StatusChip task={task} />}
      about={
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <a href={`#/projects/${task.projectId}`} className="inline-flex items-center gap-1.5 hover:text-foreground"><FolderIcon aria-hidden className="size-4" />{projectName(task.projectId)}</a>
          {task.branch && <span className="inline-flex min-w-0 items-center gap-1.5"><GitBranchIcon aria-hidden className="size-4 shrink-0" /><span className="font-mono text-[13px] wrap-anywhere">{task.branch}</span></span>}
          <span>{task.status === 'done' ? `Finished ${ago(task.doneAt)}` : task.startedAt ? `Started ${ago(task.startedAt)}` : `Added ${ago(task.createdAt)}`}</span>
          <TaskTags task={task} />
        </span>
      }
      actions={
        <>
          {chat && <Button asChild variant="outline"><a href={`#/chats/${chat}`}><MessageSquareIcon />Open chat</a></Button>}
          {task.kind === 'task' && task.status !== 'dismissed' && <PlanOf task={task} />}
          <Dismiss task={task} />
          {task.status === 'dismissed' && <Button onClick={() => act('restore')}><Undo2Icon />Bring back</Button>}
          {task.status === 'active' && <Button variant="outline" onClick={() => act('stop')}><SquareIcon />Stop</Button>}
          {task.status === 'upcoming' && <Button onClick={() => act('start')}><PlayIcon />Start now</Button>}
          {['stopped', 'failed'].includes(task.status) && <Button onClick={() => act('start')}><RotateCcwIcon />Start again</Button>}
          {task.status !== 'active' && (
            <Confirm title="Remove this task?" text="Its plan, history and answers go away for good. Changes in your code stay." yes="Remove" onYes={async () => { if (await send('DELETE', `/tasks/${id}`)) go('/tasks') }}>
              <Button variant="outline" size="icon" aria-label="Remove this task"><Trash2Icon /></Button>
            </Confirm>
          )}
        </>
      }
    >
      {tabs.length > 1 && <PageTabs label="Parts of this task" value={at} tabs={tabs} onChange={(next) => go(`/tasks/${id}/${next}`)} />}
      {error && <Alert><AlertTitle>Part of this task could not be read</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
      {at === 'work' && <Work task={task} full={full} files={files} code={code} planName={planName} />}
      {at === 'map' && (full?.map ? <Section title={task.kind === 'map' ? task.title : 'How it works, now and after this task'}><FlowMap key={full.updatedAt} map={full.map} /></Section> : <Loading />)}
      {at === 'plan' && (full ? <Plan task={full} name={planName} /> : <Loading />)}
      {at === 'files' && <Files task={task} changes={files} />}
      {at === 'sources' && <Sources items={task.sources!} />}
      {at === 'changes' && (files ? <Changes files={files} /> : changes.error ? <p role="alert">{changes.error}</p> : <Loading />)}
      {at === 'artifacts' && <><Gallery>{task.artifacts.map((item) => <ArtifactCard key={item.slug} item={state.artifacts.items.find((other) => other.url === item.url) ?? { ...item, preview: null }} />)}</Gallery><p className="text-[13px] text-muted-foreground"><a className="underline underline-offset-4" href={`#/projects/${task.projectId}/artifacts`}>Add another one</a> from the project.</p></>}
    </Page>
  )
}
const Loading = () => <Section><div className="flex items-center gap-2 p-5 text-muted-foreground"><Spinner />Loading</div></Section>

function Work({ task, full, files, code, planName }: { task: Task; full?: FullTask; files?: ChangedFile[]; code: boolean; planName: string }) {
  const { state, send } = useStore()
  const project = state.projects.find((item) => item.id === task.projectId)
  const questions = questionsOf(task)
  const busy = busyRuns(task)
  const round = roundOf(task)
  const active = task.status === 'active'
  // One row for each time the task was in a step. What still goes on is in the cards above it.
  const visits = Map.groupBy(task.runs.filter((run) => run.childId || run.answers.length || ['done', 'stopped', 'failed'].includes(run.status)), (run) => `${run.step} ${run.round}`)
  const problems = task.runs.filter((run) => run.found)
  const looped = new Set(task.runs.filter((run) => run.round).map((run) => run.step))

  return (
    <>
      {task.kind === 'task' && (
        <Section title="Steps" action={task.startedAt && <span className="text-[13px] leading-6 text-muted-foreground"><Worked task={task} /></span>}>
          <div className="border-t px-5 pt-3.5 pb-[18px]">
            <StepFlow steps={task.steps} state={(step) => stepState(task, step)} loop={(step) => (round?.step === step ? { text: `Round ${round.round} of ${round.max}`, on: true } : { text: `up to ${step.max} rounds` })}>
              {(step) => {
                const runs = task.runs.filter((run) => run.step === step.id)
                return (
                  <>
                    <p className="leading-5 font-medium wrap-anywhere">{step.name}{runs.length > 0 && <span className="font-normal text-muted-foreground"> · {duration(workedMs(runs))}</span>}</p>
                    <p className="text-[13px] leading-5 text-muted-foreground wrap-anywhere">{stepSetup(step)}</p>
                    <Tried task={task} step={step} tries={full?.tries ?? []} />
                  </>
                )
              }}
            </StepFlow>
          </div>
        </Section>
      )}
      {full?.tries?.length ? <LiveView task={task} tries={full.tries} comments={full.comments} /> : null}
      {task.heldBy && <Alert><AlertTitle>Waiting its turn</AlertTitle><AlertDescription>This task works in the same folder as “{task.heldBy}”, so it starts when that one is done. Turn on worktrees to let them run side by side.</AlertDescription></Alert>}
      {task.note && <Alert><AlertTitle>Good to know</AlertTitle><AlertDescription>{task.note}</AlertDescription></Alert>}

      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[1.9_1_480px] flex-col gap-4 max-sm:basis-full">
          {questions.map((run) => (
            <Section key={run.id + run.askedAt} id={run.question!.kind === 'ship' ? 'question' : undefined} aria-label={`Question from ${aiOf(task, run.step)}`}>
              <div className="p-5">
                <div className="mb-3 flex flex-wrap items-center gap-2"><Chip tone="amber" dot>{aiOf(task, run.step)} has a question</Chip>{busy.length > 0 && <span className="text-[13px] text-muted-foreground">The rest goes on while you decide</span>}</div>
                {run.question!.kind === 'plan' && <p className="mb-2"><a className="underline underline-offset-4" href={`#/tasks/${task.id}/plan`}>Read the {planName.toLowerCase()}</a>{task.hasMap && <> or <a className="underline underline-offset-4" href={`#/tasks/${task.id}/map`}>see it as a flow map</a></>}</p>}
                {!code && run.question!.kind === 'ship' && task.files && <p className="mb-2"><a className="underline underline-offset-4" href={`#/tasks/${task.id}/files`}>Read {task.files.length > 1 ? 'the files' : 'the document'} first</a></p>}
                <QuestionForm task={task} run={run} />
              </div>
            </Section>
          ))}

          {busy.length > 0 && (
            <Section title="Subagents at work" action={project && <span className="text-[13px] leading-6 text-muted-foreground">{project.busy} of {project.factory.maxSubagents} in use</span>}>
              <Rows>
                {busy.map((run) => (
                  <Row key={run.id}>
                    <Tile icon={BotIcon} />
                    <span className="min-w-0 flex-1"><span className="block font-medium wrap-anywhere">{run.title}</span><span className="block truncate font-mono text-[13px] text-muted-foreground">{run.activity || 'Starting'}</span></span>
                    <span className="text-[13px] whitespace-nowrap text-muted-foreground">{duration(workedMs([run]))}</span>
                    <Log run={run} />
                  </Row>
                ))}
              </Rows>
            </Section>
          )}

          {(visits.size > 0 || !task.runs.length) && <Section title="What happened so far" foot={active && round && <span>After round {round.max}, the task stops and asks you what to do.</span>}>
            {visits.size ? (
              <ol className="lined border-t">{[...visits].reverse().map(([key, runs]) => <Visit key={key} task={task} runs={runs} round={looped.has(runs[0].step) || runs[0].round > 0} />)}</ol>
            ) : <Nothing>{task.status === 'upcoming' ? 'Not started yet. Press Start now when you are ready.' : task.status === 'dismissed' ? 'It was dismissed before it started.' : `${aiOf(task, task.step)} is getting ready.`}</Nothing>}
          </Section>}

          {task.kind === 'task' && full && (
            <Section title="Comments" about={task.status === 'done' ? 'Something not right yet? Say what should be different.' : 'Say what to change or watch out for. You get an answer here.'}>
              <div className="flex flex-col gap-5 border-t p-5">
                {full.comments && <Thread task={task} items={full.comments} />}
                {task.status !== 'dismissed' && <CommentBox task={task} />}
              </div>
            </Section>
          )}
        </div>

        <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-4">
          {problems.length > 0 && (
            <Section title="Problems found">
              <Rows>
                {problems.toReversed().map((run) => {
                  // The step looked again after this and moved on.
                  const fixed = task.status === 'done' || task.runs.some((other) => other.step === run.step && other.round > run.round && other.status === 'done' && !other.found)
                  return (
                    <div key={run.id} className="px-5 py-3.5">
                      <p className="mb-1.5 flex items-center gap-2"><Chip tone={fixed ? 'green' : run.status === 'waiting' ? 'amber' : 'blue'} dot>{fixed ? 'Fixed' : run.status === 'waiting' ? 'Needs you' : 'Working on it'}</Chip><span className="text-[13px] text-muted-foreground">{task.steps.find((step) => step.id === run.step)?.name}, round {run.round + 1}</span></p>
                      <Markdown text={run.found!} />
                    </div>
                  )
                })}
              </Rows>
            </Section>
          )}
          <Section title="Details">
            <dl className="flex flex-col gap-3 px-5 pb-5 text-[13px]">
              {full?.details && <div><dt className="text-muted-foreground">What you asked</dt><dd className="mt-1 text-sm wrap-anywhere whitespace-pre-wrap">{full.details}</dd></div>}
              <Info name="Agents and effort"><a className="underline underline-offset-4" href={`#/projects/${task.projectId}/factory`}>Project factory</a></Info>
              {project && Object.keys(project.links).length > 0 && <Info name="Related projects"><a className="underline underline-offset-4" href={`#/projects/${task.projectId}/related`}>{state.projects.filter((other) => project.links[other.id] && (!task.related || task.related.includes(other.id))).map((other) => `${other.name}, ${LEVEL[project.links[other.id].level].toLowerCase()}`).join('; ') || 'None for this task'}</a></Info>}
              {!code && task.files && <Info name="Made so far"><a className="underline underline-offset-4" href={`#/tasks/${task.id}/files`}>{plural(task.files.length, 'file')}</a></Info>}
              {code && <Info name="Worktree">{task.worktree ? 'On, own copy of the code' : 'Off, works in the folder itself'}</Info>}
              {code && files && <Info name="Changed so far">{files.length ? <a className="underline underline-offset-4" href={`#/tasks/${task.id}/changes`}>{plural(files.length, 'file')}</a> : 'Nothing'}</Info>}
            </dl>
            {task.worktree && !active && (
              <div className="border-t bg-muted/55 px-5 py-3">
                <Confirm title="Remove the worktree?" text={`This removes the folder ${task.worktree.path}. The branch ${task.branch} stays. If the folder holds work that was not committed, nothing is removed.`} yes="Remove worktree" onYes={() => send('POST', `/tasks/${task.id}/remove-worktree`, {})}><Button variant="outline" size="sm"><Trash2Icon />Remove worktree</Button></Confirm>
              </div>
            )}
          </Section>
        </div>
      </div>
    </>
  )
}

/** How trying it out goes, under the step that does it and the step that fixes what it found. */
function Tried({ task, step, tries }: { task: Task; step: Step; tries: Try[] }) {
  const last = tries.at(-1)
  if (!last) return null
  const found = (last.steps ?? last.checks ?? []).filter((part) => part.status === 'problem').length
  const by = sentBack(task)
  const [text, tone] = by?.id === last.step && task.step === step.id && found ? [`Fixing ${plural(found, 'problem')}`, 'text-tone-amber-fg']
    : last.step !== step.id ? []
      : !last.endedAt ? ['Trying it out', 'text-tone-blue-fg']
        : found ? [`Found ${plural(found, 'problem')}`, 'text-tone-red-fg']
          : (last.steps ?? last.checks ?? []).every((part) => part.status === 'pass') ? ['All checks passed', 'text-tone-green-fg'] : []
  return text ? <p className={cn('text-[13px] leading-5 font-medium', tone)}>{text}</p> : null
}

function Info({ name, children }: { name: string; children: ReactNode }) {
  return <div className="flex flex-wrap justify-between gap-x-4 gap-y-1"><dt className="text-muted-foreground">{name}</dt><dd className="wrap-anywhere">{children}</dd></div>
}

function Visit({ task, runs, round }: { task: Task; runs: Run[]; round: boolean }) {
  const { projectName } = useStore()
  const step = task.steps.find((item) => item.id === runs[0].step)
  const Icon = stepIcon({ id: runs[0].step, kind: runs[0].kind })
  const log = (run: Run) => run.startedAt && !run.childId && <Log run={run} />
  return (
    <li className="flex items-start gap-3 px-5 py-3">
      <Icon aria-hidden className="mt-2 size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <div className="flex min-h-8 items-center gap-6"><h3 className="min-w-0 flex-1 font-medium">{step?.name ?? runs[0].title}{round && `, round ${runs[0].round + 1}`}</h3><span className="text-[13px] text-muted-foreground">{duration(workedMs(runs))}{runs.some((run) => run.status === 'running') && ' so far'}</span>{runs.length === 1 && log(runs[0])}</div>
        {runs.map((run) => (
          <div key={run.id}>
            {runs.length > 1 && <div className="flex min-h-8 items-center justify-between gap-3 text-[13px]"><span className="min-w-0 font-medium wrap-anywhere">{run.title}</span>{log(run)}</div>}
              {run.summary ? <div className="text-muted-foreground"><Markdown text={run.summary} /></div> : <p className="text-muted-foreground">{{ queued: 'Waiting for its turn', running: 'Working on it', waiting: 'Waiting for you', done: '', stopped: 'Stopped', failed: '' }[run.status]}</p>}
            {run.error && <p role="alert" className="mt-1 text-tone-red-fg wrap-anywhere">{run.error}</p>}
            {run.childId && <p className="mt-1"><a className="underline underline-offset-4" href={`#/tasks/${run.childId}`}>See this work in {projectName(run.projectId!)}</a></p>}
            {run.denied && run.denied.length > 0 && <p className="mt-1 text-[13px] text-muted-foreground wrap-anywhere">Not allowed: {run.denied.join(', ')}</p>}
            {run.answers.map((answer) => <p key={answer.at} className="mt-1 text-[13px] wrap-anywhere"><span className="text-muted-foreground">You at {clock(answer.at)}:</span> {answer.answer}</p>)}
          </div>
        ))}
      </div>
    </li>
  )
}

function Log({ run }: { run: Run }) {
  const [open, setOpen] = useState(false)
  const { data } = useRead<{ at: string; text: string }[]>(open ? `/runs/${run.id}/log` : '', run.activity)
  return (
    <>
      <Button variant="ghost" size="sm" className="-mr-3 text-muted-foreground" onClick={() => setOpen(true)}><ListIcon /><span className="max-sm:sr-only">What happened</span></Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[85svh] flex-col sm:max-w-3xl">
          <DialogTitle>{run.title}</DialogTitle>
          <DialogDescription>Every file it opened and every command it ran, in order.</DialogDescription>
          <ol className="lined min-h-0 overflow-y-auto border-t" tabIndex={0}>
            {data?.map((entry, at) => <li key={at} className="flex gap-3 py-2 text-[13px]"><time className="shrink-0 text-muted-foreground tabular-nums">{clock(entry.at)}</time><span className="min-w-0 font-mono wrap-anywhere">{entry.text}</span></li>)}
            {data && !data.length && <li className="py-3 text-muted-foreground">Nothing yet.</li>}
          </ol>
        </DialogContent>
      </Dialog>
    </>
  )
}

function Plan({ task, name }: { task: FullTask; name: string }) {
  const agreed = task.runs.flatMap((run) => (run.kind === 'plan' ? run.answers : [])).at(-1)
  const waiting = task.runs.some((run) => run.question?.kind === 'plan')
  return (
    <Section>
      <div className="flex flex-col gap-5 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">{name}</h2>{waiting ? <Chip tone="amber" dot>Waiting for your OK</Chip> : agreed && <Chip tone="green" dot>You agreed at {clock(agreed.at)}</Chip>}</div>
        <div className="max-w-[68ch]"><Markdown text={task.plan} /></div>
        <div className="flex flex-wrap gap-2">
          {waiting && <Button asChild><a href={`#/tasks/${task.id}/work`}>Answer</a></Button>}
          {task.map && <Button asChild variant="outline"><a href={`#/tasks/${task.id}/map`}><WorkflowIcon />See it as a flow map</a></Button>}
        </div>
      </div>
    </Section>
  )
}

function Changes({ files }: { files: ChangedFile[] }) {
  const [picked, setPicked] = useState('')
  if (!files.length) return <Section><p className="p-5 text-muted-foreground">Nothing has changed yet.</p></Section>
  const at = Math.max(0, files.findIndex((file) => file.path === picked))
  const file = files[at]
  const mark = { added: ['New', 'green'], changed: ['Changed', 'amber'], removed: ['Removed', 'red'] } as const
  const nav = (
    <span className="flex items-center gap-2">
      <span className="mr-1 text-[13px] whitespace-nowrap text-muted-foreground">File {at + 1} of {files.length}</span>
      <Button variant="outline" size="sm" disabled={!at} onClick={() => setPicked(files[at - 1].path)}><ArrowLeftIcon />Back</Button>
      <Button variant="outline" size="sm" disabled={at === files.length - 1} onClick={() => setPicked(files[at + 1].path)}>Next file<ArrowRightIcon /></Button>
    </span>
  )
  return (
    <div className="flex flex-wrap items-start gap-4">
      <Section title={`${files.length} changed ${files.length === 1 ? 'file' : 'files'}`} className="flex-[1_1_240px]">
        <Rows className="max-h-[640px] overflow-y-auto">
          {files.map((item) => (
            <button key={item.path} type="button" aria-pressed={item === file} onClick={() => setPicked(item.path)} className={cn('flex w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-muted/40', item === file && 'bg-muted')}>
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{item.path.split('/').at(-1)}</span><span className="block truncate text-xs text-muted-foreground">{item.path.split('/').slice(0, -1).join('/') || 'Top folder'}</span></span>
              <span className="text-[13px] whitespace-nowrap tabular-nums"><span className="text-tone-green-fg">+{item.added}</span> <span className="text-tone-red-fg">−{item.removed}</span></span>
            </button>
          ))}
        </Rows>
      </Section>
      <Section className="min-w-0 flex-[3_1_520px] max-sm:basis-full">
        <div className="p-5">
          <div className="mb-4 flex flex-wrap items-center gap-3"><h2 className="min-w-0 text-base font-medium wrap-anywhere">{file.path.split('/').at(-1)}</h2><Chip tone={mark[file.status][1]} dot>{mark[file.status][0]}</Chip><span className="ml-auto">{nav}</span></div>
          {file.binary || !file.lines.length ? <p className="text-muted-foreground">{file.binary ? 'This is not a text file, so there is no code to show.' : 'The content did not change, only the file itself.'}</p> : <CodeBox file={file.path} lines={file.lines} nav={nav} />}
        </div>
      </Section>
    </div>
  )
}
