import { useEffect, useId, useRef, useState } from 'react'
import { SendIcon } from 'lucide-react'
import { Markdown } from '@/components/markdown'
import { Button } from '@/components/ui/button'
import { Viewer, type Shown } from '@/components/viewer'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useStore, type About, type Comment, type Task } from '@/lib/api'
import { ago, aiName, aiOf, questionsOf, stepName } from '@/lib/format'
import { cn } from '@/lib/utils'

const NOW = 'now'
/** When a comment that is written at this moment is read. */
function whenRead(task: Task) {
  const who = aiOf(task, task.step)
  if (task.status === 'upcoming') return `${who} reads it when the task starts.`
  if (task.status === 'done') return 'The task goes back to Build for it.'
  if (task.status !== 'active') return `${who} reads it when you start the task again.`
  if (task.heldBy) return `${who} reads it when its turn comes.`
  if (questionsOf(task).some((run) => run.question!.kind === 'ship')) return 'The task goes back to Build for it first.'
  return who === 'Google' ? 'Google reads it when it is done with what it does now.' : `${who} picks it up after a few moments.`
}
/** Whether it was read, and else when it will be. */
export function reading(task: Task, item: Comment) {
  if (item.answered) return ''
  if (item.seen) return 'Read'
  const later = task.steps.findIndex((step) => step.id === item.step) > task.steps.findIndex((step) => step.id === task.step)
  return later && task.status !== 'upcoming' ? `For ${stepName(task, item.step)}` : whenRead(task)
}

/** What you and the AI wrote about a task, oldest first. `follow` shows each new one; without it only your own. */
export function Thread({ task, items, follow }: { task: Task; items: Comment[]; follow?: boolean }) {
  const list = useRef<HTMLOListElement>(null)
  const shown = useRef(items.length)
  const [open, setOpen] = useState<Shown | null>(null)
  useEffect(() => {
    if (items.length > shown.current && (follow || !items.at(-1)!.from)) list.current?.lastElementChild?.scrollIntoView({ block: 'nearest' })
    shown.current = items.length
  }, [items, follow])
  return (
    <>
    <ol ref={list} className="flex flex-col gap-4" aria-label="Comments">
      {items.map((item) => {
        const mine = !item.from
        const note = mine && reading(task, item)
        return (
          <li key={item.id} className={cn('flex scroll-my-4 max-w-[92%] flex-col gap-1', mine && 'self-end')}>
            <p className={cn('text-xs text-muted-foreground', mine && 'text-right')}>{mine ? 'You' : `${aiName(item.from)}${item.step ? `, ${stepName(task, item.step)}` : ''}`} · {ago(item.at)}</p>
            {item.about && <Place task={task} about={item.about} onOpen={setOpen} />}
            {mine ? <p className="rounded-xl bg-muted px-3.5 py-2.5 text-sm leading-6 wrap-anywhere whitespace-pre-wrap">{item.text}</p> : <div className="rounded-xl border px-3.5 py-2.5 text-sm leading-6"><Markdown text={item.text} /></div>}
            {note && <p className="text-right text-xs text-muted-foreground">{note}</p>}
          </li>
        )
      })}
    </ol>
    <Viewer shown={open} onChange={setOpen} />
    </>
  )
}

/** What the person pointed at in the live view. */
function Place({ task, about, onOpen }: { task: Task; about: About; onOpen: (shown: Shown) => void }) {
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

/** A comment for who does the work, for now or for a step that is still to come. */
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
          aria-label={`Comment for ${aiOf(task, target === NOW ? task.step : target)}`}
          aria-describedby={id}
          placeholder={`Write a comment for ${aiOf(task, target === NOW ? task.step : target)}`}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); post() } }}
          className="block field-sizing-content max-h-48 min-h-[60px] w-full resize-none bg-transparent px-3.5 pt-3 pb-1 text-sm leading-6 outline-none placeholder:text-muted-foreground"
        />
        <div className="flex items-center justify-between gap-2 px-2 pt-1 pb-2">
          {later.length > 0 ? (
            <Select value={target} onValueChange={setStep}>
              <SelectTrigger size="sm" aria-label="When it should be used" className="border-transparent text-[13px] text-muted-foreground shadow-none hover:text-foreground"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NOW}>For now</SelectItem>
                {later.map((item) => <SelectItem key={item.id} value={item.id}>For {item.name}</SelectItem>)}
              </SelectContent>
            </Select>
          ) : <span />}
          <Button type="submit" size="sm" disabled={!text.trim() || busy}><SendIcon />Send</Button>
        </div>
      </div>
      <p id={id} className="mt-1.5 text-xs text-muted-foreground">{target === NOW ? whenRead(task) : `${aiOf(task, target)} reads it when the task gets to ${stepName(task, target)}.`}</p>
    </form>
  )
}
