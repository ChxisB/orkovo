// How far a task is: its steps in a row, and the sub-tasks of its plan as a list to tick off.
import { CheckIcon, ChevronRightIcon, CircleAlertIcon, CircleDashedIcon, CircleDotIcon, MessageSquareIcon, SquareCheckIcon, SquareIcon, type LucideIcon } from 'lucide-react'
import { Faces } from '@/components/agent-face'
import { Word } from '@/components/bits'
import { Added, reading } from '@/components/comments'
import { Markdown } from '@/components/markdown'
import { WithLinks } from '@/components/viewer'
import type { Comment, Part, Task, Todo } from '@/lib/api'
import { aiName, PART, plural, statusNow, whoOnPart, type Tone } from '@/lib/format'
import { cn } from '@/lib/utils'
import { written } from '@/lib/written'

const DOT: Record<Tone, string> = { plain: 'bg-ring', amber: 'bg-tone-amber', blue: 'bg-tone-blue', green: 'bg-tone-green', red: 'bg-tone-red' }

/** The steps of a task, with the ones that are done ticked and the one it is in marked. With `list`, the step that builds
 *  also says how many sub-tasks are done, and pressing that shows them. */
export function Progress({ task, list }: { task: Task; list?: { open: boolean; toggle: () => void } }) {
  const at = ['done', 'upcoming'].includes(task.status) ? -1 : task.steps.findIndex((step) => step.id === task.step)
  const parts = (list && task.checklist) || []
  const counted = parts.length ? (task.steps.find((step) => step.kind === 'build') ?? task.steps.at(-1))?.id : undefined
  if (task.steps.length < 2 && !counted) return null
  return (
    <ol aria-label="Progress" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] @max-md:gap-x-2">
      {task.steps.map((step, index) => {
        // A finished task did not always need every step, such as one that only got an answer.
        const done = task.status === 'done' ? task.runs.some((run) => run.step === step.id) : index < at
        return (
          <li key={step.id} aria-current={index === at ? 'step' : undefined} className={cn('flex items-center gap-1.5', index && 'flex-auto before:mr-1.5 before:h-px before:min-w-3 before:flex-1 before:bg-border @max-md:before:hidden', index === at ? 'font-medium' : 'text-muted-foreground')}>
            {done ? <CheckIcon aria-label="Done" className="size-3.5 text-tone-green-fg" /> : <span aria-hidden className={cn('size-1.5 rounded-full', index === at ? DOT[statusNow(task).tone] : 'bg-ring')} />}
            {step.name}
            {list && step.id === counted && (
              <button type="button" aria-expanded={list.open} onClick={list.toggle} className="flex items-center gap-0.5 rounded px-1 text-xs font-normal text-muted-foreground tabular-nums outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
                {parts.filter((part) => part.state === 'done').length} of {parts.length}<span className="sr-only"> sub-tasks done</span>
                <ChevronRightIcon aria-hidden className={cn('size-3 transition-transform', list.open && 'rotate-90')} />
              </button>
            )}
          </li>
        )
      })}
    </ol>
  )
}

const MARKS: Record<Part['state'], [LucideIcon, string]> = {
  todo: [CircleDashedIcon, 'text-muted-foreground'], now: [CircleDotIcon, 'text-tone-blue-fg'], you: [CircleAlertIcon, 'text-tone-amber-fg'],
  stopped: [CircleDashedIcon, 'text-muted-foreground'], failed: [CircleAlertIcon, 'text-tone-red-fg'], done: [CheckIcon, 'text-tone-green-fg'],
}
/** How far one sub-task is, as its sign. */
export function Mark({ state }: { state: Part['state'] }) {
  const [Icon, tone] = MARKS[state]
  return <Icon aria-label={PART[state].label} className={cn('mt-0.5 size-4 shrink-0', tone)} />
}

type Checks = Todo['items'][number]['checks']

/** How many boxes of a sub-task are ticked. Nothing for one without boxes. */
export function BoxCount({ checks }: { checks?: Checks }) {
  if (!checks?.length) return null
  const done = checks.filter((box) => box.done).length
  return <span className="mt-0.5 shrink-0 text-xs text-muted-foreground tabular-nums"><span aria-hidden>{done}/{checks.length}</span><span className="sr-only">{done} of {plural(checks.length, 'box', 'boxes')} ticked</span></span>
}

/** The boxes of a sub-task, to read only: the AI ticks them, and the person edits them in its file. */
export function BoxList({ checks }: { checks?: Checks }) {
  if (!checks?.length) return null
  return (
    <ul aria-label="Checkboxes" className="flex flex-col gap-1">
      {checks.map((box, index) => {
        const Icon = box.done ? SquareCheckIcon : SquareIcon
        return (
          <li key={index} className="flex items-start gap-2">
            <Icon role="img" aria-label={box.done ? 'Ticked' : 'Open'} className={cn('mt-0.5 size-3.5 shrink-0', box.done ? 'text-tone-green-fg' : 'text-muted-foreground')} />
            <span className="min-w-0 wrap-anywhere">{box.text}</span>
          </li>
        )
      })}
    </ul>
  )
}

/** The sub-tasks. Press one to read what was said about it, and the box below then writes about that one. */
export function Checklist({ task, items, comments, open, onOpen }: { task: Task; /** The same sub-tasks as the TODO has them, for their boxes. Missing while they load. */ items?: Todo['items']; comments: Comment[]; /** The sub-task that is open, or empty. */ open: string; onOpen: (part: string) => void }) {
  const list = task.checklist ?? []
  return (
    <section aria-label="Checklist" className="@container overflow-hidden rounded-xl border bg-card text-sm">
      <ul className="lined max-h-[34vh] overflow-y-auto [scrollbar-width:thin]">
        {list.map((part) => {
          const { title, state, comments: count } = part
          const who = whoOnPart(task, part)
          const on = open === title
          const said = comments.filter((item) => item.part === title)
          const checks = items?.find((item) => item.title === title)?.checks
          return (
            <li key={title}>
              <button type="button" aria-expanded={on} onClick={() => onOpen(on ? '' : title)} className={cn('flex w-full items-start gap-2.5 px-3 py-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset', on && 'bg-muted/60')}>
                <Mark state={state} />
                <span className={cn('min-w-0 flex-1 wrap-anywhere', state === 'done' && 'text-muted-foreground')}>{title}</span>
                {!['todo', 'done'].includes(state) && <Word tone={PART[state].tone} className="mt-0.5">{PART[state].label}</Word>}
                <BoxCount checks={checks} />
                {/* The face says the name to a screen reader. A narrow list shows only the face, and one beside an open panel not even that. */}
                {who.length > 0 && <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground @max-3xs:hidden"><Faces who={who} />{who[0].name && <span aria-hidden className="max-w-28 truncate @max-md:hidden">{who[0].name}</span>}</span>}
                <span className="mt-0.5 flex shrink-0 items-center gap-1 text-xs text-muted-foreground tabular-nums"><MessageSquareIcon aria-hidden className="size-3.5" />{count || ''}<span className="sr-only">{plural(count, 'comment')}</span></span>
              </button>
              {on && (
                <div className="flex flex-col gap-2 py-2 pr-3 pl-9.5 text-[13px]">
                  <BoxList checks={checks} />
                  {said.map((item) => (
                    <div key={item.id} className={cn('wrap-anywhere', !item.from && 'rounded-lg border border-tone-blue-line bg-tone-blue-bg px-2.5 py-1.5')}>
                      <span className={cn('font-semibold', !item.from && 'text-tone-blue-fg')}>{item.from ? aiName(item.from) : 'You'}</span>
                      {item.from ? <><Markdown text={item.text} />{item.tasks && <Added tasks={item.tasks} />}</> : <p className="whitespace-pre-wrap"><WithLinks text={written(item.text).text} /></p>}
                      {!item.from && reading(task, item) && <span className="text-xs text-muted-foreground">{reading(task, item)}</span>}
                    </div>
                  ))}
                  {!said.length && <p className="text-muted-foreground">Nothing said about this one yet. Write in the box below.</p>}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
