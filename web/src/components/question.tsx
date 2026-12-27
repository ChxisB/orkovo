import { useId, useState } from 'react'
import { AlarmClockIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Quiet } from '@/components/bits'
import { Markdown } from '@/components/markdown'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useStore, type Run, type Task } from '@/lib/api'
import { peek } from '@/lib/peek'
import { cn } from '@/lib/utils'

/** One question. A click on an answer sends it, and the work goes on. `about` says which task it is, where that is not clear.
    `compact` is for a list of several: the answers stand side by side, with `more` after them. */
export function QuestionCard({ task, run, about, className, compact, more }: { task: Task; run: Run; about?: string; className?: string; compact?: boolean; more?: React.ReactNode }) {
  const { send } = useStore()
  const id = useId()
  const question = run.question!
  const paused = question.kind === 'pause'
  // Yes or no to one command, or go on: there is no other answer to give here. What should be different is a message on the task.
  const fixed = paused || question.kind === 'permission'
  const [writing, setWriting] = useState(!question.options.length)
  const [own, setOwn] = useState('')
  const [busy, setBusy] = useState('')
  const answer = async (text: string) => {
    if (!text || busy) return
    setBusy(text)
    await send('POST', `/tasks/${task.id}/answer`, { runId: run.id, text })
    setBusy('')
  }
  const snooze = async () => {
    if (await send('POST', `/tasks/${task.id}/snooze`, { runId: run.id, on: true })) toast('You see it again tomorrow at 9:00.', { action: { label: 'Undo', onClick: () => send('POST', `/tasks/${task.id}/snooze`, { runId: run.id, on: false }) } })
  }

  return (
    <section aria-label={question.text} className={cn('rounded-2xl border bg-card px-2.5 pt-5 pb-2.5', className)}>
      <div className="px-2.5">
        <h3 className={cn('font-medium text-pretty wrap-anywhere', compact ? 'text-[15px] leading-6' : 'text-[17px] leading-6')}>{question.text}</h3>
        {about && <a href={`#/tasks/${task.id}`} onClick={peek(task.id)} className="mt-1 block truncate text-[13px] text-muted-foreground hover:text-foreground">{about}</a>}
        {question.detail && <pre className="mt-3 max-h-60 overflow-y-auto rounded-lg border bg-muted/55 p-3 font-mono text-[13px] leading-6 wrap-anywhere whitespace-pre-wrap">{question.detail}</pre>}
        {question.kind === 'problem' && run.found && <div className="mt-3 max-h-72 overflow-y-auto rounded-lg border bg-muted/55 p-3 text-sm"><Markdown text={run.found} /></div>}
      </div>
      {(question.options.length > 0 || more) && (
        <div role="group" aria-label="Answers" className={cn('mt-3 flex', compact ? 'flex-wrap items-center gap-2 px-2.5' : 'flex-col')}>
          {question.options.map((option) => (
            <button key={option} type="button" disabled={Boolean(busy)} onClick={() => answer(option)} className={cn('flex items-center gap-3 text-left text-sm font-medium outline-none wrap-anywhere hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60', compact ? 'min-h-9 rounded-lg border border-control px-3 py-1.5' : 'min-h-11 rounded-[10px] px-2.5 py-2')}>{option}{busy === option && <span className="ml-auto text-[13px] font-normal text-muted-foreground">Sending</span>}</button>
          ))}
          {more}
        </div>
      )}
      {paused && <p className="mt-1 px-2.5 text-[13px] leading-5 text-muted-foreground">Or write on the task what should be different.</p>}
      {writing && !fixed && (
        <form className="mt-2 flex gap-2 px-2.5" onSubmit={(event) => { event.preventDefault(); answer(own.trim()) }}>
          <label htmlFor={id} className="sr-only">Your answer in your own words</label>
          <Input id={id} autoFocus={question.options.length > 0} value={own} onChange={(event) => setOwn(event.target.value)} placeholder="Say it in your own words" autoComplete="off" />
          <Button type="submit" disabled={!own.trim() || Boolean(busy)}>Answer</Button>
        </form>
      )}
      <div className="mt-1 flex justify-between gap-2">
        {!fixed && question.options.length > 0 ? <Quiet aria-expanded={writing} onClick={() => setWriting(!writing)}>Something else</Quiet> : <span />}
        <Quiet onClick={snooze}><AlarmClockIcon />Ask me tomorrow</Quiet>
      </div>
    </section>
  )
}
