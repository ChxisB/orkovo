// What an AI asks, as Claude Code asks it: it pops up right above the message box, and is answered with the keyboard or a click.
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { AlarmClockIcon, CheckIcon, FileTextIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Quiet } from '@/components/bits'
import { CodeBox, difference } from '@/components/code'
import { Markdown } from '@/components/markdown'
import { TodoDialog } from '@/components/todo'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useStore, type ChatQuestion, type Run, type Task } from '@/lib/api'
import { aiOf, isSnoozed, plural } from '@/lib/format'
import { cn } from '@/lib/utils'

/** A question the way this shows it, whoever asked it. */
export type Asked = {
  /** Another one for every question, so that nothing picked or typed stays for the next. */ key: string
  /** Who asks. */ name: string
  kind: string
  text: string
  /** Where it comes from, when the page alone does not say. */ from?: string
  about?: string
  /** For a permission, the command. Otherwise words to read. */ detail?: string
  change?: ChatQuestion['change']
  options: { label: string; about?: string }[]
  /** Several of the options can be true. */ many?: boolean
  /** Put off until tomorrow. */ snoozed?: boolean
  /** The TODO that holds the plan. */ plan?: Task
  onAnswer: (text: string) => Promise<unknown>
  onTomorrow?: () => void
}

/** Puts a question of a task off until tomorrow. */
export function useTomorrow() {
  const { send } = useStore()
  return async (taskId: string, runId: string) => {
    const snooze = (on: boolean) => send('POST', `/tasks/${taskId}/snooze`, { runId, on })
    if (await snooze(true)) toast('You see it again tomorrow at 9:00.', { action: { label: 'Undo', onClick: () => snooze(false) } })
  }
}
/** What a run of a task asks. `task` needs its steps. */
export function useTaskQuestion() {
  const { send } = useStore()
  const tomorrow = useTomorrow()
  return (task: Task, run: Run, from?: string): Asked => {
    const { kind, text, options, detail, about, change } = run.question!
    return {
      key: `${run.id} ${run.askedAt}`, name: aiOf(task, run.step), kind, text, from, about, change,
      detail: kind === 'problem' ? run.found : detail,
      options: options.map((label) => ({ label })),
      snoozed: isSnoozed(run),
      plan: kind === 'plan' ? task : undefined,
      onAnswer: (words) => send('POST', `/tasks/${task.id}/answer`, { runId: run.id, text: words, askedAt: run.askedAt }),
      onTomorrow: () => tomorrow(task.id, run.id),
    }
  }
}

const fieldHint = ({ kind, name }: Asked) =>
  kind === 'permission' ? `Tell ${name} what to do instead`
    : kind === 'plan' ? `Tell ${name} what to change`
      : kind === 'ship' ? 'Or say what to do instead'
        : kind === 'pause' ? 'Or say what should be different'
          : 'Or say it in your own words'

// Words that were typed as an answer and not sent, so that they stay while another question is in front for a moment.
const typed = new Map<string, string>()

/** One question. A click on an answer sends it, and the work goes on.
    It is a pop-up, unless it is `compact`: for a list of several, with the answers side by side and `more` below them. */
export function Question({ asked, compact, more, under, waiting = 0, onClose }: { asked: Asked; compact?: boolean; more?: ReactNode; /** Right under the words that are asked. */ under?: ReactNode; /** How many wait behind this one. */ waiting?: number; onClose?: () => void }) {
  const { key, name, kind, text, from, about, detail, change, options, many, plan } = asked
  const id = useId()
  const box = useRef<HTMLElement>(null)
  const since = useRef(0)
  const [at, setAt] = useState(0) // the highlighted row
  const [picked, setPicked] = useState<string[]>([])
  const [own, setOwn] = useState(() => typed.get(key) ?? '')
  const [writing, setWriting] = useState(!compact || !options.length)
  const [busy, setBusy] = useState('')
  const [reading, setReading] = useState(false)

  useEffect(() => {
    since.current = performance.now()
    if (compact) return
    // Not while the person types, or is in a window over this one. And only after a drawer that just opened took the focus.
    const timer = setTimeout(() => {
      const active = document.activeElement as HTMLInputElement | null
      const over = active?.closest('[role=dialog], [role=alertdialog]')
      if ((active?.matches('input, textarea') && active.value) || (over && !over.contains(box.current))) return
      box.current?.querySelector<HTMLElement>('[data-row]')?.focus({ preventScroll: true })
    })
    return () => clearTimeout(timer)
  }, [compact])

  const answer = async (words: string) => {
    if (!words || busy) return
    setBusy(words)
    await asked.onAnswer(words)
    setBusy('')
  }
  // With several answers: the picked ones, in the order they stand, and what was typed after them.
  const several = (one?: string) => [...options.map(({ label }) => label).filter((label) => picked.includes(label) || label === one), own.trim()].filter(Boolean).join(', ')
  const pick = (n: number) => {
    const { label } = options[n]
    if (!many) return void answer(label)
    setPicked(picked.includes(label) ? picked.filter((item) => item !== label) : [...picked, label])
  }
  const rows = () => [...box.current!.querySelectorAll<HTMLElement>('[data-row]')]

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement
    // A window that opened from here is not part of it, though its keys pass through.
    if (!event.currentTarget.contains(target) || event.nativeEvent.isComposing) return
    if (event.key === 'Escape') {
      // Never a no: the question stays open.
      if (compact ? !(writing && options.length) : !onClose) return
      event.preventDefault()
      event.stopPropagation()
      if (!compact) return onClose!()
      rows()[0].focus()
      return setWriting(false)
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return
    const typing = target.matches('input, textarea')
    const onOption = !typing && target.matches('[data-row]')
    const digit = !typing && /^[1-9]$/.test(event.key) && Number(event.key) <= options.length
    const sends = digit || (onOption && (event.key === 'Enter' || event.key === ' ')) || (typing && event.key === 'Enter')
    // A key that was on its way when this popped up, or one that is held down, answers nothing.
    if (sends && (event.repeat || (!compact && performance.now() - since.current < 350))) return event.preventDefault()
    if (digit) {
      event.preventDefault()
      rows()[Number(event.key) - 1].focus()
      pick(Number(event.key) - 1)
    } else if (onOption && event.key === 'Enter') {
      event.preventDefault()
      const n = rows().indexOf(target)
      if (many) answer(several(picked.length || own.trim() ? undefined : options[n].label))
      else pick(n)
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && target.matches('[data-row]')) {
      event.preventDefault()
      const all = rows()
      all[Math.max(0, Math.min(all.length - 1, all.indexOf(target) + (event.key === 'ArrowDown' ? 1 : -1)))].focus()
    }
  }

  const ready = many ? several() : own.trim()
  const command = kind === 'permission' && detail
  // Read out with the title, so that nobody says yes to a command they did not hear.
  const described = [command && `${id}-command`, about && `${id}-about`].filter(Boolean).join(' ') || undefined
  return (
    <>
      <section
        ref={box} role={compact ? undefined : 'dialog'} aria-labelledby={id} aria-describedby={described} data-question={compact ? undefined : ''} onKeyDown={onKeyDown}
        className={cn('flex flex-col', !compact && 'max-h-[max(13rem,min(72svh,calc(100svh_-_17rem)))] rounded-2xl border border-control bg-card')}
      >
        <div className={cn('flex flex-col gap-2', !compact && 'min-h-9 overflow-y-auto px-4 pt-3 pb-0.5')}>
          <div className="shrink-0">
            {(from || waiting > 0) && (
              <p className="flex gap-3 text-xs leading-5 font-medium text-muted-foreground">
                <span className="min-w-0 flex-1 wrap-anywhere">{from}</span>
                {waiting > 0 && <span className="shrink-0">{plural(waiting, 'more question')} {waiting === 1 ? 'waits' : 'wait'}</span>}
              </p>
            )}
            <h2 id={id} className={cn('text-pretty wrap-anywhere', compact ? 'text-sm font-medium' : 'text-[15px] leading-6 font-semibold')}>{text}</h2>
            {under}
          </div>
          {change && <CodeBox file={change.file} lines={difference(change.before, change.after).map(({ text, kind }) => ({ text, kind }))} className="shrink-0 [&_[role=region]]:max-h-[24svh]" />}
          {detail && (command
            ? <pre id={`${id}-command`} tabIndex={0} role="region" aria-label={`What ${name} wants to do`} className="max-h-[22svh] shrink-0 overflow-y-auto rounded-xl border bg-muted/55 px-3 py-2 font-mono text-[13px] leading-6 wrap-anywhere whitespace-pre-wrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50">{detail}</pre>
            : <div tabIndex={0} role="region" aria-label="More about this" className="max-h-[28svh] shrink-0 overflow-y-auto rounded-xl border px-3.5 py-2.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"><Markdown text={detail} /></div>)}
          {about && <p id={`${id}-about`} className="shrink-0 text-[13px] leading-5 text-muted-foreground wrap-anywhere">{about}</p>}
        </div>
        {options.length > 0 && (
          <div role="group" aria-label="Answers" className={cn('mt-2 flex', compact ? 'flex-wrap items-center gap-2' : 'max-h-[30svh] shrink-0 flex-col overflow-y-auto px-1.5 py-0.5')}>
            {options.map((option, n) => (
              <button
                key={option.label} type="button" data-row aria-keyshortcuts={n < 9 ? String(n + 1) : undefined} aria-pressed={many ? picked.includes(option.label) : undefined} aria-disabled={Boolean(busy)}
                onFocus={() => setAt(n)} onClick={() => pick(n)}
                className={cn('flex shrink-0 items-baseline gap-2.5 text-left text-sm font-medium outline-none wrap-anywhere hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-disabled:opacity-60', compact ? 'min-h-7 items-center rounded-md border border-control px-2.5 py-1 text-[13px]' : 'rounded-[10px] px-2.5 py-1.5', !compact && n === at && 'bg-muted')}
              >
                {!compact && <span aria-hidden className="w-2.5 shrink-0 text-muted-foreground tabular-nums">{n + 1}</span>}
                <span className="min-w-0">{option.label}{option.about && <span className="block text-[13px] leading-5 font-normal text-muted-foreground">{option.about}</span>}</span>
                {many && picked.includes(option.label) && <CheckIcon aria-hidden className="ml-auto size-4 shrink-0 self-center" />}
                {busy === option.label && <span className="ml-auto text-[13px] font-normal text-muted-foreground">Sending</span>}
              </button>
            ))}
            {compact && <Quiet aria-expanded={writing} onClick={() => setWriting(!writing)}>Say something else</Quiet>}
          </div>
        )}
        {writing && (
          <form className={cn('mt-1.5 flex shrink-0 gap-2', !compact && 'px-2.5')} onSubmit={(event) => { event.preventDefault(); answer(ready) }}>
            <Input
              data-row autoFocus={compact && options.length > 0} aria-label={fieldHint(asked)} placeholder={fieldHint(asked)} value={own} autoComplete="off"
              onFocus={() => setAt(options.length)}
              onChange={(event) => {
                setOwn(event.target.value)
                typed.set(key, event.target.value)
              }}
            />
            {(many || own.trim()) && <Button type="submit" disabled={!ready || Boolean(busy)}>{many ? 'Send answer' : 'Answer'}</Button>}
          </form>
        )}
        <div className={cn('flex shrink-0 flex-wrap items-center gap-x-1', compact ? '-mx-2.5 [&:has(>span:only-child)]:hidden' : 'px-1.5 py-1')}>
          {!compact && onClose && <Quiet onClick={onClose}>Esc to close</Quiet>}
          <span className="mr-auto" />
          {plan && <Quiet aria-haspopup="dialog" onClick={() => setReading(true)}><FileTextIcon />Read the plan</Quiet>}
          {more}
          {asked.onTomorrow && !asked.snoozed && <Quiet onClick={asked.onTomorrow}><AlarmClockIcon />Ask me tomorrow</Quiet>}
        </div>
      </section>
      {plan && <TodoDialog task={plan} open={reading} onOpenChange={setReading} />}
    </>
  )
}

/** The questions that wait on this page, one at a time. It stays on the page with none, so that screen readers hear of the next one. */
export function Questions({ items }: { items: Asked[] }) {
  const dock = useRef<HTMLDivElement>(null)
  const held = useRef(false) // the focus was in here
  // By hand: closed with Esc, or opened though it was put off.
  const [shown, setShown] = useState<Record<string, boolean>>({})
  const [first, ...rest] = [...items].sort((a, b) => Number(Boolean(a.snoozed)) - Number(Boolean(b.snoozed)))
  // One that is put off closes, also when it was opened by hand before that.
  const mark = first ? `${first.key}${first.snoozed ? ' later' : ''}` : ''
  const open = Boolean(first) && (shown[mark] ?? !first.snoozed)
  const show = (on: boolean) => setShown({ ...shown, [mark]: on })
  const front = first?.key // the question in front, if any

  // Where the pop-up goes away from under the focus, the line that stays takes it, and after the last answer the message box.
  useEffect(() => {
    const active = document.activeElement
    if (open || !held.current || (active !== document.body && !active?.matches('[role=dialog]'))) return
    if (front) return dock.current?.querySelector<HTMLElement>('[data-show]')?.focus()
    held.current = false
    dock.current?.closest('section, [role=dialog]')?.querySelector('textarea')?.focus()
  }, [open, front])

  return (
    <div
      ref={dock} onFocus={() => (held.current = true)}
      onBlur={(event) => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) held.current = false }}
    >
      <p role="status" className="sr-only">{first ? `${first.name} asks: ${first.text} ${first.about ?? (first.kind === 'permission' ? first.change?.file ?? first.detail : '') ?? ''}${rest.length ? ` ${plural(rest.length, 'more question')} after this one.` : ''}` : ''}</p>
      {first && (open
        ? <div className="mb-2"><Question key={first.key} asked={first} waiting={rest.length} onClose={() => show(false)} /></div>
        : (
          <div className="mb-2 flex items-center gap-2.5 rounded-xl border bg-card py-1.5 pr-1.5 pl-3.5 text-[13px]">
            <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-tone-amber" />
            <p className="min-w-0 flex-1 truncate" title={first.text}>{shown[mark] === undefined ? 'Put off until tomorrow' : `${first.name} waits for your answer`}: {first.text}</p>
            {rest.length > 0 && <span className="shrink-0 text-muted-foreground">{rest.length} more</span>}
            <Button variant="outline" size="sm" data-show onClick={() => show(true)}>Show the question</Button>
          </div>
        ))}
    </div>
  )
}
