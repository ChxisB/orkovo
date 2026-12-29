// How far a task is: its steps in a row, and the sub-tasks of its plan as a list to tick off.
import { useEffect, useRef, useState } from 'react'
import { CheckIcon, ChevronRightIcon, CircleAlertIcon, CircleDashedIcon, CircleDotIcon, MessageSquareIcon, type LucideIcon } from 'lucide-react'
import { Faces } from '@/components/agent-face'
import { Word } from '@/components/bits'
import { Added, reading } from '@/components/comments'
import { Markdown } from '@/components/markdown'
import type { Comment, Part, Task } from '@/lib/api'
import { aiName, PART, plural, statusNow, whoOnPart, type Tone } from '@/lib/format'
import { cn } from '@/lib/utils'
import { written } from '@/lib/written'

const DOT: Record<Tone, string> = { plain: 'bg-ring', amber: 'bg-tone-amber', blue: 'bg-tone-blue', green: 'bg-tone-green', red: 'bg-tone-red' }

/** The steps of a task, with the ones that are done ticked and the one it is in marked. */
export function Progress({ task }: { task: Task }) {
  const at = ['done', 'upcoming'].includes(task.status) ? -1 : task.steps.findIndex((step) => step.id === task.step)
  if (task.steps.length < 2) return null
  return (
    <ol aria-label="Progress" className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs">
      {task.steps.map((step, index) => {
        // A finished task did not always need every step, such as one that only got an answer.
        const done = task.status === 'done' ? task.runs.some((run) => run.step === step.id) : index < at
        return (
          <li key={step.id} aria-current={index === at ? 'step' : undefined} className={cn('flex items-center gap-1.5', index === at ? 'font-medium' : 'text-muted-foreground')}>
            {done ? <CheckIcon aria-label="Done" className="size-3.5 text-tone-green-fg" /> : <span aria-hidden className={cn('size-1.5 rounded-full', index === at ? DOT[statusNow(task).tone] : 'bg-ring')} />}
            {step.name}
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

/** The sub-tasks. Press one to read what was said about it, and the box below then writes about that one. */
export function Checklist({ task, comments, open, onOpen }: { task: Task; comments: Comment[]; /** The sub-task that is open, or empty. */ open: string; onOpen: (part: string) => void }) {
  const list = task.checklist ?? []
  const done = list.filter((item) => item.state === 'done').length
  const [shown, setShown] = useState(done < list.length || Boolean(open))
  const row = useRef<HTMLLIElement>(null)
  // One that was opened from the board is in view.
  // Braces: Chrome answers a scroll with a promise, which is not something to clean up with.
  useEffect(() => {
    row.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  if (!list.length) return null
  return (
    <section aria-label="Checklist" className="@container overflow-hidden rounded-xl border bg-card text-sm">
      <button type="button" aria-expanded={shown} onClick={() => setShown(!shown)} className="flex min-h-9 w-full items-center gap-2 px-3 text-left text-[13px] outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset">
        <ChevronRightIcon aria-hidden className={cn('size-3.5 shrink-0 text-muted-foreground transition-transform', shown && 'rotate-90')} />
        <span className="font-medium">Checklist</span><span className="text-muted-foreground tabular-nums">{done} of {list.length} done</span>
      </button>
      {shown && (
        <ul className="lined max-h-[34vh] overflow-y-auto border-t [scrollbar-width:thin]">
          {list.map((part) => {
            const { title, state, comments: count } = part
            const who = whoOnPart(task, part)
            const [Icon, tone] = MARKS[state]
            const on = open === title
            const said = comments.filter((item) => item.part === title)
            return (
              <li key={title} ref={on ? row : undefined}>
                <button type="button" aria-expanded={on} onClick={() => onOpen(on ? '' : title)} className={cn('flex w-full items-start gap-2.5 px-3 py-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset', on && 'bg-muted/60')}>
                  <Icon aria-label={PART[state].label} className={cn('mt-0.5 size-4 shrink-0', tone)} />
                  <span className={cn('min-w-0 flex-1 wrap-anywhere', state === 'done' && 'text-muted-foreground')}>{title}</span>
                  {!['todo', 'done'].includes(state) && <Word tone={PART[state].tone} className="mt-0.5">{PART[state].label}</Word>}
                  {/* The face says the name to a screen reader. A narrow list shows only the face, and one beside an open panel not even that. */}
                  {who.length > 0 && <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground @max-3xs:hidden"><Faces who={who} />{who[0].name && <span aria-hidden className="max-w-28 truncate @max-md:hidden">{who[0].name}</span>}</span>}
                  <span className="mt-0.5 flex shrink-0 items-center gap-1 text-xs text-muted-foreground tabular-nums"><MessageSquareIcon aria-hidden className="size-3.5" />{count || ''}<span className="sr-only">{plural(count, 'comment')}</span></span>
                </button>
                {on && (
                  <div className="flex flex-col gap-2 py-2 pr-3 pl-9.5 text-[13px]">
                    {said.map((item) => (
                      <div key={item.id} className={cn('wrap-anywhere', !item.from && 'rounded-lg border border-tone-blue-line bg-tone-blue-bg px-2.5 py-1.5')}>
                        <span className={cn('font-semibold', !item.from && 'text-tone-blue-fg')}>{item.from ? aiName(item.from) : 'You'}</span>
                        {item.from ? <><Markdown text={item.text} />{item.tasks && <Added tasks={item.tasks} />}</> : <p className="whitespace-pre-wrap">{written(item.text).text}</p>}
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
      )}
    </section>
  )
}
