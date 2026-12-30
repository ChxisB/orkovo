// Every task that waits for the person, in one list: which task it is, where it is, what it asks, and the answers.
import { useId } from 'react'
import { SmallHead } from '@/components/bits'
import { Question, useTaskQuestion } from '@/components/question'
import { Button } from '@/components/ui/button'
import { useStore, type Run, type Task } from '@/lib/api'
import { ago, isSnoozed, questionsOf, stepName } from '@/lib/format'
import { peek } from '@/lib/peek'

/** The step that a run is for, with its sub-task. */
const where = (task: Task, run: Run) => [stepName(task, run.step), run.part].filter(Boolean).join(': ')
/** When it started to wait. */
const since = (task: Task) => questionsOf(task).map((run) => run.askedAt ?? '').sort()[0] ?? task.updatedAt

/** One entry for each task, the one that waits longest first. */
export function NeedsYou({ tasks }: { tasks: Task[] }) {
  return (
    <section aria-label="Needs you">
      <SmallHead className="text-xs"><span aria-hidden className="size-1.5 rounded-full bg-tone-amber" />Needs you</SmallHead>
      <ul>{[...tasks].sort((a, b) => since(a).localeCompare(since(b))).map((task) => <Entry key={task.id} task={task} />)}</ul>
    </section>
  )
}

const LINK = 'rounded outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50'

function Entry({ task }: { task: Task }) {
  const { projectName, send } = useStore()
  const id = useId()
  const taskQuestion = useTaskQuestion()
  const questions = questionsOf(task).filter((run) => !isSnoozed(run))
  const failed = task.status === 'failed' ? task.runs.findLast((run) => run.error) : undefined
  const made = task.work && task.work !== 'code' ? 'files' : 'changes'
  const open = { href: `#/tasks/${task.id}`, onClick: peek(task.id) }
  const name = <a {...open} className={LINK}>{task.title}</a>
  // A plan is read in the task before anyone agrees to it, so it takes one line here.
  if (questions.length === 1 && questions[0].question!.kind === 'plan') {
    return (
      <li className="flex min-h-10 flex-wrap items-center gap-x-3 border-t py-1.5 text-sm">
        <span className="min-w-0 truncate">{name}</span>
        <span className="text-[13px] text-muted-foreground">{projectName(task.projectId)} · {made === 'changes' ? 'asks to start building' : 'asks you about its plan'}</span>
        <Button asChild size="sm" variant="outline" className="ml-auto h-7 border-control"><a {...open}>Answer<span className="sr-only">: {task.title}</span></a></Button>
      </li>
    )
  }
  return (
    <li aria-labelledby={id} className="border-t pt-3.5 pb-3">
      {questions.map((run, at) => {
        const asked = taskQuestion(task, run)
        const step = questions.length > 1 && where(task, run)
        return (
          <div key={asked.key} className={at ? 'mt-3' : undefined}>
            <Question
              asked={asked} compact more={run.question!.kind === 'ship' && <a href={`#/tasks/${task.id}/${made}`} className="px-2.5 text-[13px] font-medium underline underline-offset-4">Look at the result first</a>}
              under={<p id={at ? undefined : id} className="text-[13px] leading-5 text-muted-foreground wrap-anywhere">{projectName(task.projectId)} · {name}{step && ` · ${step}`} · {ago(since(task))}</p>}
            />
          </div>
        )
      })}
      {!questions.length && (
        <div className="flex flex-col gap-2 text-sm">
          <div>
            <h3 id={id} className="font-medium wrap-anywhere">{name}</h3>
            <p className="text-[13px] leading-5 text-muted-foreground wrap-anywhere">{[projectName(task.projectId), failed && where(task, failed), ago(since(task))].filter(Boolean).join(' · ')}</p>
          </div>
          <p className="max-h-40 overflow-y-auto text-tone-red-fg wrap-anywhere">{failed?.error || 'It went wrong.'}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => send('POST', `/tasks/${task.id}/start`, {})}>Carry on</Button>
            <Button asChild size="sm" variant="outline"><a href={`#/tasks/${task.id}`}>Open the task</a></Button>
          </div>
        </div>
      )}
    </li>
  )
}
