import { useEffect, useId, useRef, useState } from 'react'
import { SendIcon } from 'lucide-react'
import { Markdown } from '@/components/markdown'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useStore, type Comment, type Task } from '@/lib/api'
import { ago, questionsOf, stepName } from '@/lib/format'
import { cn } from '@/lib/utils'

const NOW = 'now'
/** When Claude reads a comment that is written at this moment. */
function whenRead(task: Task) {
  if (task.status === 'upcoming') return 'Claude reads it when the task starts.'
  if (task.status === 'done') return 'The task goes back to Build for it.'
  if (task.status !== 'active') return 'Claude reads it when you start the task again.'
  if (task.heldBy) return 'Claude reads it when its turn comes.'
  if (questionsOf(task).some((run) => run.question!.kind === 'ship')) return 'The task goes back to Build for it first.'
  return 'Claude picks it up after a few moments.'
}
function state(task: Task, item: Comment) {
  if (item.answered) return ''
  if (item.seen) return 'Claude read it'
  const later = task.steps.findIndex((step) => step.id === item.step) > task.steps.findIndex((step) => step.id === task.step)
  return later && task.status !== 'upcoming' ? `For ${stepName(task, item.step)}` : whenRead(task)
}

/** What you and Claude wrote about a task, oldest first. `follow` shows each new one; without it only your own. */
export function Thread({ task, items, follow }: { task: Task; items: Comment[]; follow?: boolean }) {
  const list = useRef<HTMLOListElement>(null)
  const shown = useRef(items.length)
  useEffect(() => {
    if (items.length > shown.current && (follow || !items.at(-1)!.from)) list.current?.lastElementChild?.scrollIntoView({ block: 'nearest' })
    shown.current = items.length
  }, [items, follow])
  return (
    <ol ref={list} className="flex flex-col gap-4" aria-label="Comments">
      {items.map((item) => {
        const mine = !item.from
        const note = mine && state(task, item)
        return (
          <li key={item.id} className={cn('flex scroll-my-4 max-w-[92%] flex-col gap-1', mine && 'self-end')}>
            <p className={cn('text-xs text-muted-foreground', mine && 'text-right')}>{mine ? 'You' : `Claude${item.step ? `, ${stepName(task, item.step)}` : ''}`} · {ago(item.at)}</p>
            {mine ? <p className="rounded-xl bg-muted px-3.5 py-2.5 text-sm leading-6 wrap-anywhere whitespace-pre-wrap">{item.text}</p> : <div className="rounded-xl border px-3.5 py-2.5 text-sm leading-6"><Markdown text={item.text} /></div>}
            {note && <p className="text-right text-xs text-muted-foreground">{note}</p>}
          </li>
        )
      })}
    </ol>
  )
}

/** A comment for Claude, for now or for a step that is still to come. */
export function CommentBox({ task }: { task: Task }) {
  const { send } = useStore()
  const id = useId()
  const [text, setText] = useState('')
  const [step, setStep] = useState(NOW)
  const [busy, setBusy] = useState(false)
  const later = ['upcoming', 'done'].includes(task.status) ? [] : task.steps.slice(task.steps.findIndex((item) => item.id === task.step) + 1)
  const target = later.some((item) => item.id === step) ? step : NOW

  async function post() {
    if (!text.trim() || busy) return
    setBusy(true)
    if (await send('POST', `/tasks/${task.id}/comment`, { text, step: target === NOW ? '' : target })) setText('')
    setBusy(false)
  }
  return (
    <form onSubmit={(event) => { event.preventDefault(); post() }}>
      <div className="rounded-xl border border-control bg-card focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
        <textarea
          aria-label="Comment for Claude"
          aria-describedby={id}
          placeholder="Write a comment for Claude"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); post() } }}
          className="block field-sizing-content max-h-48 min-h-[60px] w-full resize-none bg-transparent px-3.5 pt-3 pb-1 text-sm leading-6 outline-none placeholder:text-muted-foreground"
        />
        <div className="flex items-center justify-between gap-2 px-2 pt-1 pb-2">
          {later.length > 0 ? (
            <Select value={target} onValueChange={setStep}>
              <SelectTrigger size="sm" aria-label="When Claude should use it" className="border-transparent text-[13px] text-muted-foreground shadow-none hover:text-foreground"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NOW}>For now</SelectItem>
                {later.map((item) => <SelectItem key={item.id} value={item.id}>For {item.name}</SelectItem>)}
              </SelectContent>
            </Select>
          ) : <span />}
          <Button type="submit" size="sm" disabled={!text.trim() || busy}><SendIcon />Send</Button>
        </div>
      </div>
      <p id={id} className="mt-1.5 text-xs text-muted-foreground">{target === NOW ? whenRead(task) : `Claude reads it when it gets to ${stepName(task, target)}.`}</p>
    </form>
  )
}
