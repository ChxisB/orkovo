import type { About, Comment, Task } from '@/lib/api'
import { aiOf, plural, questionsOf, statusOf, stepName, stepNow } from '@/lib/format'
import { peek } from '@/lib/peek'
import { cn } from '@/lib/utils'

// The runs of this step that a message can reach: for a sub-task the one that does it, and else any. The server goes by the same.
function runsFor(task: Task, part?: string) {
  const now = task.runs.filter((run) => run.step === task.step && run.round === task.round)
  const own = now.filter((run) => part && run.part === part && run.status !== 'done' && !run.projectId)
  return own.length ? own : now
}
/** Whether an AI has a chat to answer in, also while the task is stopped. */
export const canAnswer = (task: Task, part?: string) => runsFor(task, part).some((run) => run.sessionId)

/** Since when the work is made and the person looks at it: it is done, or asks what should happen with the changes. */
export const madeAt = (task: Task) => (task.status === 'done' ? task.doneAt : questionsOf(task).find((run) => run.question!.kind === 'ship')?.askedAt) ?? undefined

/** When a comment that is written at this moment is read. `part` is the sub-task it is on. */
export function whenRead(task: Task, part?: string) {
  const who = aiOf(task, task.step)
  // Finished work is answered by the AI that worked last, which need not be the one of this step.
  const last = aiOf(task, task.runs.findLast((run) => run.sessionId && !run.childId)?.step ?? task.step)
  // The server goes by the same: with nothing built after a question or a kept plan, it is decided again from the first step.
  const built = task.runs.some((run) => run.kind === 'build' && run.status === 'done' && !run.answered)
  const back = task.answered && !built ? task.steps[0] : task.steps.find((step) => step.kind === 'build') ?? task.steps.find((step) => step.kind !== 'ship')
  const goesBack = back ? `it goes back to ${back.name}` : 'it makes the change'
  const started = task.runs.some((run) => run.part === part && run.sessionId)
  if (part && !started && task.status === 'active' && stepNow(task)?.kind === 'build' && task.checklist?.some((item) => item.title === part && item.state === 'todo')) return `${who} reads it when it starts that sub-task.`
  if (task.status === 'upcoming') return `${who} reads it when the task starts.`
  if (task.status === 'done') return `${last} answers you. If you ask for a change, ${goesBack}.${task.ready ? ' If you say it is good, it is done.' : ''}`
  if ((task.status === 'stopped' || task.status === 'failed') && canAnswer(task, part)) return `${who} answers. The work stays stopped until you say “continue”.`
  if (task.status !== 'active') return `${who} reads it when you let the task carry on.`
  if (task.heldBy) return `${who} reads it when its turn comes.`
  // Then only a run that waits to go on in its chat answers, and not the chat of a sub-task that is done. The server goes by the same.
  if (statusOf(task) === 'held') return runsFor(task, part).some((run) => run.status === 'queued' && run.sessionId && !run.limit) ? `${who} answers you.` : `${who} reads it when its turn comes.`
  const questions = questionsOf(task)
  if (questions.some((run) => run.question!.kind === 'ship')) return `${last} answers you. If you ask for a change, ${goesBack} first.`
  if (statusOf(task) === 'limit') return `${who} reads it when your plan starts again.`
  // It waits for the person, and whoever gets this does nothing now, so there is nothing to stop.
  if (questions.length && !runsFor(task, part).some((run) => run.status === 'running')) {
    if (questions.some((run) => run.question!.kind === 'pause')) return `${who} answers. Say “continue” to let it go on.`
    // A yes or no about another project comes before there is anyone to answer.
    return questions.every((run) => run.question!.kind === 'other') ? `${who} reads it when the work goes on.` : `${who} answers you.`
  }
  return `${who} stops what it does and answers you. Say “continue” to let it go on.`
}
/** Whether it was read, and else when it will be. */
export function reading(task: Task, item: Comment) {
  if (item.answered) return ''
  // Finished work answers at once. Older comments keep their words: old tasks have seen ones that never got an answer.
  const made = madeAt(task)
  if (made && item.at > made) {
    if (item.seen) return 'Read. The answer comes here.'
    if (item.missed) return 'Not answered. Write again to try once more.'
  }
  if (item.seen) return ['active', 'stopped', 'failed'].includes(task.status) ? 'Read. The answer comes here.' : 'Read'
  if (item.missed && (task.status === 'stopped' || task.status === 'failed')) return `Not answered. ${aiOf(task, task.step)} reads it when you say “continue”.`
  const later = task.steps.findIndex((step) => step.id === item.step) > task.steps.findIndex((step) => step.id === task.step)
  return later && task.status !== 'upcoming' ? `For ${stepName(task, item.step)}` : whenRead(task, item.part)
}

/** The tasks that an AI added because the person asked, each one a link to it. */
export const Added = ({ tasks }: { tasks: NonNullable<Comment['tasks']> }) => (
  <div className="mt-2 rounded-xl border px-3.5 py-2.5 text-[13px] leading-5">
    <p className="text-muted-foreground">Added {plural(tasks.length, 'task')}</p>
    <ul>{tasks.map((item) => <li key={item.id} className="mt-1 wrap-anywhere"><a href={`#/tasks/${item.id}`} onClick={peek(item.id)} className="font-medium underline underline-offset-4">{item.title}</a></li>)}</ul>
  </div>
)

/** What the person pointed at in the live view. */
export function Place({ task, about }: { task: Task; about: About }) {
  const address = about.shot && `/live/${task.id}/${about.shot}`
  return (
    <div className="flex w-fit max-w-[340px] flex-col gap-2 self-end overflow-hidden rounded-xl border p-2 text-[13px] leading-5">
      {address && (
        // The story around it opens it, by these.
        <button type="button" data-picture={address} data-name={about.name} aria-label={`Open the picture: ${about.name}`} className="relative overflow-hidden rounded-lg">
          <img src={address} alt="" className={cn('block', about.shape && about.shape[1] > about.shape[0] ? 'max-h-72 w-auto' : 'w-full')} />
          {about.place && <span aria-hidden className="absolute size-5 -translate-1/2 rounded-full border-2 border-white bg-tone-red shadow-lg" style={{ left: `${about.place.x * 100}%`, top: `${about.place.y * 100}%` }} />}
        </button>
      )}
      {about.words && <q className="px-1 text-muted-foreground wrap-anywhere">{about.words}</q>}
      <p className="px-1 text-muted-foreground wrap-anywhere">{about.name}</p>
    </div>
  )
}
