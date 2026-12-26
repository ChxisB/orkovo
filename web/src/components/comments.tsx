import type { Shown } from '@/components/viewer'
import type { About, Comment, Task } from '@/lib/api'
import { aiOf, questionsOf, stepName, stepNow } from '@/lib/format'
import { cn } from '@/lib/utils'

/** When a comment that is written at this moment is read. `part` is the sub-task it is on. */
export function whenRead(task: Task, part?: string) {
  const who = aiOf(task, task.step)
  if (part && task.status === 'active' && stepNow(task)?.kind === 'build' && task.checklist?.some((item) => item.title === part && item.state === 'todo')) return `${who} reads it when it starts that sub-task.`
  if (task.status === 'upcoming') return `${who} reads it when the task starts.`
  if (task.status === 'done') return `${who} answers, or makes the change you ask for.`
  if (task.status !== 'active') return `${who} reads it when you let the task carry on.`
  if (task.heldBy) return `${who} reads it when its turn comes.`
  if (questionsOf(task).some((run) => run.question!.kind === 'ship')) return `${who} answers, or goes back to Build first if you ask for a change.`
  return who === 'Google' ? 'Google reads it when it is done with what it does now.' : `${who} picks it up after a few moments.`
}
/** Whether it was read, and else when it will be. */
export function reading(task: Task, item: Comment) {
  if (item.answered) return ''
  if (item.seen) return 'Read'
  const later = task.steps.findIndex((step) => step.id === item.step) > task.steps.findIndex((step) => step.id === task.step)
  return later && task.status !== 'upcoming' ? `For ${stepName(task, item.step)}` : whenRead(task, item.part)
}

/** What the person pointed at in the live view. */
export function Place({ task, about, onOpen }: { task: Task; about: About; onOpen: (shown: Shown) => void }) {
  const address = about.shot && `/live/${task.id}/${about.shot}`
  return (
    <div className="flex w-fit max-w-[340px] flex-col gap-2 self-end overflow-hidden rounded-xl border p-2 text-[13px] leading-5">
      {address && (
        <button type="button" aria-label={`Open the picture: ${about.name}`} className="relative overflow-hidden rounded-lg" onClick={(event) => onOpen({ things: [{ kind: 'picture', address, name: about.name }], at: 0, from: event.currentTarget })}>
          <img src={address} alt="" className={cn('block', about.shape && about.shape[1] > about.shape[0] ? 'max-h-72 w-auto' : 'w-full')} />
          {about.place && <span aria-hidden className="absolute size-5 -translate-1/2 rounded-full border-2 border-white bg-tone-red shadow-lg" style={{ left: `${about.place.x * 100}%`, top: `${about.place.y * 100}%` }} />}
        </button>
      )}
      {about.words && <q className="px-1 text-muted-foreground wrap-anywhere">{about.words}</q>}
      <p className="px-1 text-muted-foreground wrap-anywhere">{about.name}</p>
    </div>
  )
}
