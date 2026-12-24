import { useState, type ReactNode } from 'react'
import { ArrowLeftIcon, ArrowRightIcon, MessageSquareIcon, PlayIcon, RotateCcwIcon, SquareIcon, Undo2Icon } from 'lucide-react'
import { Chip, RoundChip, Segments, StatusChip, useClock } from '@/components/bits'
import { CommentBox, Thread } from '@/components/comments'
import { Markdown } from '@/components/markdown'
import { QuestionForm } from '@/components/question'
import { Dismiss, PlanOf, TaskTags } from '@/components/task-extras'
import { TaskLink } from '@/components/task-list'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { useRead, useStore, withSteps, type FullTask, type Step, type Task } from '@/lib/api'
import { aiOf, busyRuns, chatOf, duration, progressText, questionsOf, stepSetup, workedMs } from '@/lib/format'

const Part = ({ title, children }: { title: string; children: ReactNode }) => <section className="flex flex-col gap-2.5 border-t px-5 py-4"><h3 className="text-[13px] font-medium text-muted-foreground">{title}</h3>{children}</section>

/** One task beside the page: what it needs, what Claude does, and the comments. With `step`, the panel starts with the tasks in that step. */
export function TaskPanel({ id, step, onClose }: { id: string; step?: { name: string; setup?: Step; tasks: Task[] }; onClose: () => void }) {
  const { state } = useStore()
  const [picked, setPicked] = useState('')
  const task = state.tasks.find((item) => item.id === (id || picked))
  const close = () => { setPicked(''); onClose() }
  return (
    <Sheet open={Boolean(task || step)} onOpenChange={(open) => !open && close()}>
      <SheetContent className="gap-0 data-[side=right]:w-[500px] data-[side=right]:sm:max-w-[calc(100vw-3rem)]" aria-describedby={undefined}>
        {task ? <Inside key={task.id} task={withSteps(state, task)} back={step && !id ? { name: step.name, go: () => setPicked('') } : undefined} />
          : step && (
            <>
              <div className="px-5 pt-5 pr-14 pb-4">
                <SheetTitle className="text-lg leading-7">{step.name}</SheetTitle>
                {step.setup && <SheetDescription className="mt-0.5">{stepSetup(step.setup)}</SheetDescription>}
                {step.setup?.about && <p className="mt-2 leading-6 wrap-anywhere">{step.setup.about}</p>}
              </div>
              <ul className="lined min-h-0 flex-1 overflow-y-auto border-t">
                {step.tasks.length ? step.tasks.map((item) => (
                  <li key={item.id} className="relative flex items-center gap-3 px-5 py-3.5 hover:bg-muted/40">
                    <span className="min-w-0 flex-1"><TaskLink task={item} onOpen={setPicked} className="font-medium" /><Doing task={item} /></span>
                    <StatusChip task={item} />
                  </li>
                )) : <li className="px-5 py-5 text-muted-foreground">No tasks here now.</li>}
              </ul>
            </>
          )}
      </SheetContent>
    </Sheet>
  )
}
const Doing = ({ task }: { task: Task }) => {
  const text = questionsOf(task)[0]?.question?.text ?? busyRuns(task).at(-1)?.activity
  return text ? <span className="mt-0.5 line-clamp-2 text-[13px] text-muted-foreground wrap-anywhere">{text}</span> : null
}

function Inside({ task, back }: { task: Task; back?: { name: string; go: () => void } }) {
  const { send, projectName } = useStore()
  const { data: full, error } = useRead<FullTask>(`/tasks/${task.id}`, task.updatedAt)
  useClock(task.status === 'active')
  const act = (what: string) => send('POST', `/tasks/${task.id}/${what}`, {})
  const questions = questionsOf(task)
  const busy = busyRuns(task)
  const last = task.runs.findLast((run) => run.error || run.summary)
  const chat = chatOf(task)
  const comments = full?.comments ?? []
  return (
    <>
      <div className="px-5 pt-5 pb-4">
        {back && <button type="button" onClick={back.go} className="mb-2 inline-flex items-center gap-1.5 rounded text-[13px] text-muted-foreground hover:text-foreground"><ArrowLeftIcon aria-hidden className="size-3.5" />{back.name}</button>}
        <SheetTitle className="pr-9 text-lg leading-7 text-balance wrap-anywhere">{task.title}</SheetTitle>
        <SheetDescription className="mt-0.5">{projectName(task.projectId)}</SheetDescription>
        <div className="mt-3 flex flex-wrap items-center gap-1.5"><StatusChip task={task} /><RoundChip task={task} /><TaskTags task={task} /></div>
        <Segments task={task} className="mt-4" />
        <p className="mt-1.5 text-[13px] text-muted-foreground">{progressText(task)}{task.startedAt && `, worked ${duration(workedMs(task.runs))}`}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {task.status === 'upcoming' && <Button size="sm" onClick={() => act('start')}><PlayIcon />Start now</Button>}
          {['stopped', 'failed'].includes(task.status) && <Button size="sm" onClick={() => act('start')}><RotateCcwIcon />Start again</Button>}
          <Button asChild size="sm" variant="outline"><a href={`#/tasks/${task.id}`}>Open task<ArrowRightIcon /></a></Button>
          {chat && <Button asChild size="sm" variant="outline"><a href={`#/chats/${chat}`}><MessageSquareIcon />Open chat</a></Button>}
          {task.status === 'active' && <Button size="sm" variant="ghost" onClick={() => act('stop')}><SquareIcon />Stop</Button>}
          {task.status === 'dismissed' && <Button size="sm" onClick={() => act('restore')}><Undo2Icon />Bring back</Button>}
          {task.status !== 'dismissed' && <PlanOf task={task} />}
          <Dismiss task={task} />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {questions.map((run) => (
          <section key={run.id + run.askedAt} aria-label={`Question from ${aiOf(task, run.step)}`} className="border-t border-tone-amber-line bg-tone-amber-bg/40 px-5 py-4">
            <Chip tone="amber" dot className="mb-3">{aiOf(task, run.step)} has a question</Chip>
            {run.question!.kind === 'plan' && <p className="mb-2"><a className="underline underline-offset-4" href={`#/tasks/${task.id}/plan`}>Read the plan</a></p>}
            <QuestionForm task={task} run={run} />
          </section>
        ))}
        {busy.length > 0 && (
          <Part title={busy.length > 1 ? 'Subagents at work' : `${aiOf(task, busy[0].step)} is working`}>
            {busy.map((run) => <div key={run.id} className="flex gap-3"><span className="min-w-0 flex-1"><span className="block font-medium wrap-anywhere">{run.title}</span><span className="line-clamp-2 text-[13px] text-muted-foreground wrap-anywhere">{run.activity || 'Starting'}</span></span><span className="text-[13px] whitespace-nowrap text-muted-foreground">{duration(workedMs([run]))}</span></div>)}
          </Part>
        )}
        {task.heldBy && <Part title="Waiting its turn"><p className="leading-6">It works in the same folder as “{task.heldBy}”, so it starts when that one is done.</p></Part>}
        {!questions.length && !busy.length && last && <Part title={last.error ? 'What went wrong' : `What ${aiOf(task, last.step)} did last`}>{last.error ? <p className="leading-6 text-tone-red-fg wrap-anywhere">{last.error}</p> : <Markdown text={last.summary} />}</Part>}
        {full?.details && <Part title="What you asked"><p className="leading-6 wrap-anywhere whitespace-pre-wrap">{full.details}</p></Part>}
        <Part title="Comments">
          {error ? <p role="alert">{error}</p> : comments.length ? <Thread task={task} items={comments} follow /> : <p className="leading-6 text-muted-foreground">Say what to change or watch out for. You get an answer here.</p>}
        </Part>
      </div>
      {task.status !== 'dismissed' && <div className="border-t p-4"><CommentBox task={task} /></div>}
    </>
  )
}
