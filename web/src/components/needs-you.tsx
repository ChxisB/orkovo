// Every task that waits for the person, in one list: which task it is, where it is, what it asks, and the answers.
import { useId } from 'react'
import { SmallHead } from '@/components/bits'
import { QuestionCard } from '@/components/question'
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
    <section aria-label="Needs you" className="flex flex-col gap-2">
      <SmallHead><span aria-hidden className="size-1.5 rounded-full bg-tone-amber" /><span className="text-tone-amber-fg">Needs you: {tasks.length}</span></SmallHead>
      <ul className="flex flex-col gap-3">{[...tasks].sort((a, b) => since(a).localeCompare(since(b))).map((task) => <Entry key={task.id} task={task} />)}</ul>
    </section>
  )
}

function Entry({ task }: { task: Task }) {
  const { projectName, send } = useStore()
  const id = useId()
  const questions = questionsOf(task).filter((run) => !isSnoozed(run))
  const failed = task.status === 'failed' ? task.runs.findLast((run) => run.error) : undefined
  const steps = [...new Set((questions.length ? questions : failed ? [failed] : []).map((run) => where(task, run)))]
  const made = task.work && task.work !== 'code' ? 'files' : 'changes'
  return (
    <li aria-labelledby={id} className="overflow-hidden rounded-2xl border border-control bg-card">
      <div className="flex items-start gap-3 bg-muted/55 px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <h3 id={id} className="text-sm leading-5 font-semibold wrap-anywhere"><a href={`#/tasks/${task.id}`} onClick={peek(task.id)} className="rounded outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">{task.title}</a></h3>
          <p className="text-xs leading-5 text-muted-foreground wrap-anywhere">{[projectName(task.projectId), steps.length > 1 ? `${questions.length} questions` : steps[0]].filter(Boolean).join(' · ')}</p>
        </div>
        <span className="shrink-0 text-xs leading-5 text-muted-foreground">{ago(since(task))}</span>
      </div>
      {questions.map((run) => {
        const { kind } = run.question!
        const look = kind === 'plan' ? { to: `#/tasks/${task.id}/plan`, words: 'Read the plan' } : kind === 'ship' ? { to: `#/tasks/${task.id}/${made}`, words: 'Look at the result first' } : undefined
        return (
          <div key={run.id + run.askedAt} className="border-t">
            {steps.length > 1 && <p className="px-5 pt-3 text-xs font-medium text-muted-foreground wrap-anywhere">{where(task, run)}</p>}
            <QuestionCard task={task} run={run} compact className="rounded-none border-0 pt-3 pb-1.5" more={look && <a href={look.to} className="px-1 text-[13px] font-medium underline underline-offset-4">{look.words}</a>} />
          </div>
        )
      })}
      {!questions.length && (
        <div className="flex flex-col gap-3 border-t px-5 py-4 text-sm">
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
