import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { CheckIcon, ChevronRightIcon, MinusIcon, XIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Faces, type Doer } from '@/components/agent-face'
import { AiTile } from '@/components/ai'
import { Fold, LineRow, Quiet, Word } from '@/components/bits'
import { Added, canAnswer, madeAt, Place, reading } from '@/components/comments'
import { Said, type AiItem } from '@/components/lines'
import { Markdown } from '@/components/markdown'
import { Did, FilesRow, keepPlace, Mine, NowLine, Trouble, Who } from '@/components/story'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { useViewer } from '@/components/viewer'
import { keepSame, MOST_ASKS, otherSide, payerOf, request, useStore, type Ask, type ChangedFile, type ChatPicture, type Comment, type FullTask, type Provider, type Result, type Run, type Task } from '@/lib/api'
import { AI, aiName, aiOf, busyRuns, clock, doerOf, duration, limitOf, plural, sentBack, SPACE, statusOf, stepName, workedMs } from '@/lib/format'
import { cn } from '@/lib/utils'
import { written } from '@/lib/written'

/** Everything that was said and done, oldest first. */
export function Told({ task, full, since, until }: { task: Task; full?: FullTask | null; /** Only what was said after this moment. */ since?: string; /** Nothing that was said after this moment. */ until?: string }) {
  // Pictures and files open here, and the viewer goes through every picture of the task. Links go where links go.
  const { onClick, viewer } = useViewer(() => request<{ pictures: ChatPicture[] }>('GET', `/tasks/${task.id}/pictures`).then(({ pictures }) => pictures), { links: false })
  const looped = new Set(task.runs.filter((run) => run.round).map((run) => run.step))
  // One that was held stays in view: it has done something already.
  const runs = since ? [] : task.runs.filter((run) => run.startedAt && (run.childId || run.sessionId || run.answers.length || run.status !== 'queued'))
  const comments = (full?.comments ?? []).filter((comment) => (since ? comment.at > since : !until || comment.at <= until))
  const items: { at: string; run?: Run; comment?: Comment }[] = [
    ...runs.map((run) => ({ at: run.startedAt!, run })),
    ...comments.map((comment) => ({ at: comment.at, comment })),
  ].sort((a, b) => a.at.localeCompare(b.at))
  // An AI is named where it starts to speak after the person, or after another AI. No name: the person wrote it.
  const speakers = items.map(({ run, comment }) => (run ? task.steps.find((step) => step.id === run.step)?.provider ?? 'claude' : comment!.from))
  const named = (at: number) => Boolean(speakers[at]) && (at === 0 || Boolean(items[at - 1].run?.answers.length) || speakers[at - 1] !== speakers[at])
  // With one AI, its name is only read out.
  const several = new Set(speakers.filter(Boolean)).size > 1
  // A one line request is only in the title: the details then hold nothing but the files added to it.
  const asked = written(full?.details || task.title)
  const added = [...(asked.pictures ?? []), ...(asked.documents ?? [])]
  return (
    <div className="contents" onClick={onClick}>
      {!since && <Mine {...asked} text={asked.text || (added.some(({ name }) => name === task.title) ? '' : task.title)} />}
      {items.map(({ run, comment }, at) => {
        const who = named(at) && <Who provider={speakers[at]} shown={several} />
        if (run) return <Fragment key={run.id}>{who}<Ran task={task} run={run} answers={full?.runs.find((item) => item.id === run.id)?.asks} name={run.answered ? 'Answer' : [stepName(task, run.step), looped.has(run.step) && `round ${run.round + 1}`, runs.some((other) => other !== run && other.step === run.step && other.round === run.round) && run.title].filter(Boolean).join(', ')} /></Fragment>
        const on = comment!.part && <p className="text-xs text-muted-foreground wrap-anywhere">On the sub-task “{comment!.part}”</p>
        if (!comment!.from) return <Mine key={comment!.id} {...written(comment!.text)} under={reading(task, comment!)}>{on}{comment!.about && <Place task={task} about={comment!.about} />}</Mine>
        return <Fragment key={comment!.id}>{who}<div>{!who && <span className="sr-only">{aiName(comment!.from)}: </span>}{on}<Markdown text={comment!.text} />{comment!.tasks && <Added tasks={comment!.tasks} />}</div></Fragment>
      })}
      {viewer}
    </div>
  )
}

// What a test says about each problem, on the screen and in the task that fixes it.
const SAID = [['did', 'I did'], ['got', 'It did'], ['should', 'It should']] as const

/** The face and name of who does a step. The face says the name to a screen reader. */
function By({ who, className, nameClass }: { who: Doer; className?: string; nameClass?: string }) {
  return <span className={cn('inline-flex max-w-full items-center gap-1.5 align-middle', className)}><Faces who={[who]} /><span aria-hidden className={cn('truncate', nameClass)}>{who.name || aiName(who.provider)}</span></span>
}

/** One step: what was done, line by line, and what came out of it. */
export function Ran({ task, run, answers, name, start = true }: { task: Task; run: Run; /** Its questions to another AI, with the answers. */ answers?: Ask[]; name: string; /** Its lines show from the start. */ start?: boolean }) {
  const { projectName } = useStore()
  const step = task.steps.find((item) => item.id === run.step)
  const back = task.steps.find((item) => item.id === step?.back)
  const worked = `${duration(workedMs([run]))}${run.status === 'running' ? ' so far' : ''}`
  // Who did a step in a related project is shown with the task there.
  const info = run.childId ? worked : <span className="flex items-center gap-2"><By who={doerOf(task, run)} className="max-w-40" nameClass="@max-sm:hidden" /><span className="shrink-0">{worked}</span></span>
  return (
    <div className="@container flex flex-col gap-2">
      <Fold start={start} name={name} info={info}>
        {/* A step that goes on as another chat starts over. */}
        {run.childId ? null : <Lines key={run.sessionId ?? run.chat} task={task} run={run} />}
      </Fold>
      {run.asks?.map((ask) => <Asked key={ask.id} ask={ask} by={step?.provider} answer={answers?.find((item) => item.id === ask.id)?.answer} stopped={run.status === 'stopped'} />)}
      {run.found ? <Trouble><Markdown text={run.found} />{back && run.status === 'done' && <p className="mt-1 text-[13px] text-muted-foreground">This goes back to {back.name}.</p>}</Trouble> : run.summary && <Markdown text={run.summary} />}
      {run.problems?.map((problem, at) => (
        <div key={at} className="rounded-xl border px-3.5 py-3 wrap-anywhere">
          <h3 className="font-medium">{at + 1}. {problem.title}</h3>
          <dl className="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-[13px] leading-5">
            {SAID.map(([key, name]) => <Fragment key={key}><dt className="text-muted-foreground">{name}</dt><dd>{problem[key]}</dd></Fragment>)}
          </dl>
        </div>
      ))}
      {run.error && <Trouble><span className="text-tone-red-fg">{run.error}</span></Trouble>}
      {run.childId && <p className="text-sm"><a className="underline underline-offset-4" href={`#/tasks/${run.childId}`}>See this work in {projectName(run.projectId!)}</a></p>}
      {run.denied && run.denied.length > 0 && <p className="text-[13px] text-muted-foreground wrap-anywhere">Not allowed: {run.denied.join(', ')}</p>}
      {run.answers.map((answer) => (
        <div key={answer.at} className="flex flex-col gap-2">
          <p className="text-[13px] text-muted-foreground wrap-anywhere">Question: {answer.question}</p>
          <Mine text={answer.answer} under={`At ${clock(answer.at)}`} />
        </div>
      ))}
    </div>
  )
}
/** A question to the AI of another company, and what it said. */
function Asked({ ask, by, answer, stopped }: { ask: Ask; by?: Provider; answer?: string; stopped: boolean }) {
  const [asker, other] = [aiName(by), aiName(ask.to)]
  const doing = ask.activity || 'thinking'
  return (
    <section aria-label={`A question from ${asker} to ${other}`} className="rounded-xl border wrap-anywhere">
      <div className="flex flex-col gap-2 px-3.5 py-3">
        <p className="flex items-center gap-2 text-[13px]"><AiTile provider={by} /><span className="font-medium">{asker} asked {other}</span><span className="ml-auto text-muted-foreground">Question {ask.n} of {MOST_ASKS}</span></p>
        <Markdown text={ask.question} />
      </div>
      <div className="flex flex-col gap-2 border-t px-3.5 py-3">
        <p role="status" className="flex items-center gap-2 text-[13px]">
          <AiTile provider={ask.to} />
          {!ask.endedAt ? <Word tone="blue" live className="min-w-0 shrink text-[13px] font-normal whitespace-normal text-muted-foreground">{other} is {doing[0].toLowerCase() + doing.slice(1)}</Word>
            : <><span className="font-medium">{other} {ask.error ? 'gave no answer' : 'answered'}</span>{!ask.error && <span className="ml-auto text-muted-foreground">{duration(Date.parse(ask.endedAt) - Date.parse(ask.at))}{ask.files ? `, read ${plural(ask.files, 'file')}` : ''}</span>}</>}
        </p>
        {ask.error ? <p className="text-sm leading-6">{ask.error}{!stopped && ` ${asker} carries on without it.`}</p> : answer && <Markdown text={answer} />}
      </div>
    </section>
  )
}

/** The chat of a step, or only the lines of its log when no chat is saved. */
type RunChat = { version: string; from: number; items: AiItem[] } | { lines: { at: string; text: string }[] }
/** What a step did, line by line. While the step goes on it is read again when there is news, and now and then to be sure. */
function Lines({ task, run }: { task: Task; run: Run }) {
  const [chat, setChat] = useState<RunChat>()
  const [older, setOlder] = useState<{ from: number; items: AiItem[] }>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // What was read last, so the server can say that nothing is new.
  const last = useRef<Extract<RunChat, { items: AiItem[] }>>(undefined)
  const path = `/tasks/${task.id}/runs/${run.id}/chat`
  const live = run.status === 'running' || run.status === 'waiting'
  useEffect(() => {
    let on = true, timer = 0, turn = 0, readAt = 0, reading = false, heard = false
    // News can come many times a second, so a read waits until a second has passed since the last one.
    const soon = () => {
      clearTimeout(timer)
      timer = window.setTimeout(read, Math.max(0, readAt + 1000 - Date.now()))
    }
    const read = async () => {
      clearTimeout(timer)
      const mine = ++turn
      readAt = Date.now()
      reading = true
      heard = false
      const had = last.current
      const query = had ? `?${new URLSearchParams({ from: String(had.from), have: had.version })}` : ''
      const next = await request<{ version: string; from: number; items?: AiItem[] } | Extract<RunChat, { lines: unknown }>>('GET', `${path}${query}`).catch((problem: Error) => problem)
      if (!on || mine !== turn) return
      reading = false
      setError(next instanceof Error ? next.message : '')
      if (!(next instanceof Error)) {
        if ('lines' in next) {
          last.current = undefined
          setChat((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next))
        } else if (next.items) {
          last.current = { version: next.version, from: next.from, items: keepSame(had?.items ?? [], next.items) }
          setChat(last.current)
        }
      }
      if (!live || document.hidden) return
      // News that came during the read may be newer than its answer.
      if (heard) return soon()
      timer = window.setTimeout(read, 3000)
    }
    // While a read is under way, the next one is planned when it is done.
    const news = () => {
      if (document.hidden) return
      heard = true
      if (!reading) soon()
    }
    const seen = () => void (document.hidden ? clearTimeout(timer) : read())
    void read()
    if (live) {
      addEventListener('orkovo-chats', news)
      document.addEventListener('visibilitychange', seen)
    }
    return () => ((on = false), clearTimeout(timer), removeEventListener('orkovo-chats', news), document.removeEventListener('visibilitychange', seen))
  }, [path, live])

  const showEarlier = async (button: HTMLElement, before: number) => {
    const box = button.closest('[role="log"]')!
    setBusy(true)
    try {
      const more = await request<{ from: number; items: AiItem[] }>('GET', `${path}?before=${before}`)
      keepPlace(box, () => setOlder({ from: more.from, items: [...more.items, ...(older?.items ?? [])] }))
    } catch (problem) {
      toast.error((problem as Error).message)
    }
    setBusy(false)
  }

  if (!chat) return error ? <p role="alert" className="mt-2 text-[13px]">{error}</p> : null
  if ('lines' in chat) {
    // A step that goes on may have no saved chat yet.
    const gone = !live && Boolean(run.sessionId || run.chat || chat.lines.length)
    return (
      <>
        {gone && <p className="mt-2 text-[13px] text-muted-foreground">The full chat of this step is gone.</p>}
        {chat.lines.length > 0 ? <Did items={chat.lines} /> : live && <Did items={[{ text: 'Nothing yet.' }]} />}
      </>
    )
  }
  const from = older?.from ?? chat.from
  const name = aiOf(task, run.step)
  return (
    <div className="mt-2 flex flex-col gap-3.5">
      {from > 0 && <Button variant="ghost" size="sm" disabled={busy} className="self-center text-muted-foreground" onClick={(event) => showEarlier(event.currentTarget, from)}>Show earlier</Button>}
      {older?.items.map((item, at) => <Said key={item.kind === 'step' ? item.id : at - older.items.length} item={item} name={name} />)}
      {chat.items.map((item, at) => <Said key={item.kind === 'step' ? item.id : at} item={item} name={name} />)}
    </div>
  )
}

/** What happens at this moment, and what it waits for. */
export function Now({ task, files, onFiles, onDocument }: { task: Task; files: ChangedFile[]; onFiles: () => void; onDocument?: () => void }) {
  const { state, send } = useStore()
  const busy = busyRuns(task)
  const limit = limitOf(task)
  const again = sentBack(task)
  // A folder on both sides has two Claude plans. Which one it waits for is named, and the person can take the other.
  const project = state.projects.find((item) => item.id === task.projectId)
  const pays = project?.both && aiOf(task, task.step) === AI.claude.name ? payerOf(project) : undefined
  const other = pays && state.spaces[otherSide(pays)].ai.claude.signedIn ? otherSide(pays) : undefined
  return (
    <>
      <Work files={files} onFiles={onFiles} onDocument={onDocument} />
      {busy.map((run) => <NowLine key={run.id}>{!run.childId && <By who={doerOf(task, run)} className="mr-2 font-medium text-foreground" />}{again && run === busy[0] && `Fixing what ${again.name} found. `}{busy.length > 1 && run.title && `${run.title}: `}{run.asks?.some((ask) => !ask.endedAt) ? `${aiOf(task, run.step)} waits for the answer, then carries on` : run.activity || 'Starting'}</NowLine>)}
      {limit && <NowLine live={false}><span className="flex flex-wrap items-center gap-1">Waiting for your {pays ? `${SPACE[pays].name} ` : ''}{aiOf(task, task.step)} plan. Carries on by itself at {clock(limit)}.<Quiet onClick={() => send('POST', `/tasks/${task.id}/start`, {})}>Try now</Quiet>{other && <Quiet onClick={() => send('PATCH', `/projects/${task.projectId}`, { pays: other })}>Carry on with {SPACE[other].name}</Quiet>}</span></NowLine>}
      {task.heldBy && <NowLine live={false}>Waiting its turn. This task works in the same folder as “{task.heldBy}”, so it starts when that one is done.</NowLine>}
      {!task.heldBy && statusOf(task) === 'held' && <NowLine live={false}>Waiting its turn. It starts when there is room in its plan. “Agents at once” on the plan says how many may work together.</NowLine>}
      {task.status === 'stopped' && <NowLine live={false}>Stopped. {canAnswer(task) && 'You can ask something first. '}“Continue” goes on from here, nothing is lost.</NowLine>}
      {task.status === 'upcoming' && <NowLine live={false}>Not started yet.</NowLine>}
      {task.status === 'dismissed' && <NowLine live={false}>{task.gone ? 'Closed, or given to someone else in Jira.' : 'You put this aside.'}</NowLine>}
      {task.note && <p className="text-[13px] text-muted-foreground wrap-anywhere">{task.note}</p>}
    </>
  )
}
/** Opens what was made on the right. */
function Work({ files, onFiles, onDocument }: { files: ChangedFile[]; onFiles: () => void; onDocument?: () => void }) {
  if (onDocument) return <button type="button" onClick={onDocument} className="flex min-h-11 w-full items-center rounded-xl border px-3.5 py-2 text-left text-sm font-medium outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50">Read the document<ChevronRightIcon aria-hidden className="ml-auto size-3.5 text-muted-foreground" /></button>
  return files.length > 0 && <FilesRow count={files.length} added={files.reduce((sum, file) => sum + file.added, 0)} removed={files.reduce((sum, file) => sum + file.removed, 0)} onClick={onFiles} />
}

/** After a test: have what it found fixed, or run it again. */
export function AfterTest({ task }: { task: Task }) {
  const { state, send } = useStore()
  const [busy, setBusy] = useState(false)
  const last = task.runs.findLast((run) => run.problems)
  const problems = last?.problems ?? []
  const title = `Fix what the test found: ${task.title}`
  // The task made from this round of the test, so the same problems are not sent twice.
  const made = state.tasks.find((item) => item.projectId === task.projectId && item.title === title && item.createdAt > (last?.endedAt ?? '') && item.status !== 'dismissed')
  const once = async (action: () => Promise<unknown>) => {
    setBusy(true)
    await action()
    setBusy(false)
  }
  const fix = () => send('POST', '/tasks', {
    projectId: task.projectId, title, work: 'code', auto: true, start: true,
    details: `A test of this app found these problems. Fix them.\n\n${problems.map((problem, at) => [`${at + 1}. ${problem.title}`, ...SAID.map(([key, name]) => `${name}: ${problem[key]}`)].join('\n')).join('\n\n')}`,
  })
  const which = problems.length === 1 ? 'the problem' : problems.length === 2 ? 'both problems' : `all ${problems.length} problems`
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {problems.length > 0 && !made && <Button size="sm" disabled={busy} onClick={() => once(fix)}>{problems.length === 1 ? 'Fix this' : 'Fix these'}</Button>}
        <Button size="sm" variant="outline" disabled={busy} onClick={() => once(() => send('POST', `/tasks/${task.id}/comment`, { text: 'Test it again.', step: '' }))}>Test again</Button>
      </div>
      {problems.length > 0 && (
        <p className="text-[13px] leading-5 text-muted-foreground">
          {!made ? `${problems.length === 1 ? 'Fix this' : 'Fix these'} writes a plan and waits for your OK. Nothing changes before that.`
            : <>A Factory task is made for {which}. {made.status === 'upcoming' ? 'Nothing changes until you start it.' : 'Nothing changes before you say OK to its plan.'} <a className="underline underline-offset-4" href={`#/tasks/${made.id}`}>Open the task</a></>}
        </p>
      )}
    </div>
  )
}

const Head = ({ children, side }: { children: ReactNode; side?: ReactNode }) => <div className="mb-2 flex items-baseline justify-between gap-4"><h2 className="text-[15px] font-semibold">{children}</h2>{side && <span className="text-[13px] text-muted-foreground tabular-nums">{side}</span>}</div>
const DONE = { done: 'Done', partly: 'Partly done', missing: 'Not done' }

/** What came out of a finished task: in plain words first, the code last. */
export function Outcome({ task, full, files, onFiles, onDocument, onShow, onFinish }: { task: Task; full?: FullTask | null; files: ChangedFile[]; onFiles: () => void; onDocument?: () => void; /** Opens the page where a check can be seen. */ onShow: (page: string) => void; /** Asks for a part that is missing. */ onFinish: (text: string) => void }) {
  const { send } = useStore()
  const last = task.runs.findLast((run) => run.summary && !run.found)
  const out: Result = task.result ?? { title: task.title, text: '', before: [], same: '', checks: [], asked: [] }
  const steps = new Set(task.runs.filter((run) => run.startedAt).map((run) => `${run.step} ${run.round}`)).size
  // What was said about the finished work stays in view, under it. The rest is part of how it was made.
  const made = madeAt(task)
  const said = made && full?.comments?.some((comment) => comment.at > made)
  return (
    <>
      <section>
        <h2 className="text-2xl leading-8 font-semibold tracking-tight text-pretty">{out.title}</h2>
        <div className="mt-2 max-w-[62ch] text-[15px] leading-7">{task.result ? <p className="wrap-anywhere">{out.text}</p> : last ? <Markdown text={last.summary} /> : <p className="text-muted-foreground">All steps are done.</p>}</div>
      </section>
      {out.before.length > 0 && (
        <table className="w-full table-fixed text-left text-sm leading-6">
          <thead><tr className="text-[13px] text-muted-foreground"><th className="w-[27%] pb-2 font-medium"><span className="sr-only">What</span></th><th className="w-[36%] pr-4 pb-2 font-medium">Before</th><th className="pb-2 font-medium">Now</th></tr></thead>
          <tbody>
            {out.before.map((row) => <tr key={row.what} className="border-t align-top wrap-anywhere"><th scope="row" className="py-2.5 pr-4 font-normal text-muted-foreground">{row.what}</th><td className="py-2.5 pr-4 text-muted-foreground">{row.was}</td><td className="py-2.5 font-medium">{row.now}</td></tr>)}
            {out.same && <tr className="border-t align-top wrap-anywhere"><th scope="row" className="py-2.5 pr-4 font-normal text-muted-foreground">Stays the same</th><td colSpan={2} className="py-2.5 text-muted-foreground">{out.same}</td></tr>}
          </tbody>
        </table>
      )}
      {out.checks.length > 0 && (
        <section>
          <Head side={`${out.checks.filter((check) => check.ok).length} of ${out.checks.length}`}>Check it yourself</Head>
          <ul>
            {out.checks.map((check, at) => (
              <li key={at} className="flex min-h-11 items-center gap-3 text-sm">
                <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 py-2 leading-6"><Checkbox className="mt-[3px] size-[17px]" checked={Boolean(check.ok)} onCheckedChange={(on) => send('POST', `/tasks/${task.id}/ticked`, { at, on: on === true })} /><span className={check.ok ? 'text-muted-foreground' : undefined}>{check.text}</span></label>
                {check.page && <Quiet onClick={() => onShow(check.page)}>Show me</Quiet>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {out.asked.length > 0 && (
        <section>
          <Head side={`${out.asked.filter((item) => item.state === 'done').length} of ${out.asked.length} done`}>What {task.jira?.key ?? 'you'} asked for</Head>
          <ul>
            {out.asked.map((item) => (
              <li key={item.text} className="flex min-h-11 items-center gap-3 text-sm">
                <span className="flex min-w-0 flex-1 items-start gap-3 py-2 leading-6">
                  {item.state === 'done' ? <CheckIcon aria-hidden className="mt-1 size-4 shrink-0 text-tone-green-fg" /> : item.state === 'partly' ? <MinusIcon aria-hidden className="mt-1 size-4 shrink-0 text-tone-amber-fg" /> : <XIcon aria-hidden className="mt-1 size-4 shrink-0 text-tone-red-fg" />}
                  <span className="min-w-0 wrap-anywhere"><span className="sr-only">{DONE[item.state]}: </span>{item.text}{item.note && <span className="block text-[13px] text-muted-foreground">{item.note}</span>}</span>
                </span>
                {item.state !== 'done' && <Quiet onClick={() => onFinish(`Finish this: ${item.text}${item.note ? `\n${item.note}` : ''}`)}>Finish this</Quiet>}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        {(files.length > 0 || onDocument) && (
          <LineRow><button type="button" onClick={onDocument ?? onFiles} className="flex-1 text-left font-medium outline-none after:absolute after:inset-0 after:rounded-[10px] focus-visible:after:ring-3 focus-visible:after:ring-ring/50">{onDocument ? 'Read the document' : plural(files.length, 'changed file')}</button><ChevronRightIcon aria-hidden className="size-4 text-muted-foreground" /></LineRow>
        )}
        <Fold className="mt-2" name="How it was made" info={`${duration(workedMs(task.runs))} in ${plural(steps, 'step')}`}><div className="mt-4 flex flex-col gap-3.5"><Told task={task} full={full} until={made} /></div></Fold>
      </section>
      {said && <section aria-label="What was said since" className="flex flex-col gap-3.5"><Told task={task} full={full} since={made} /></section>}
    </>
  )
}
