import { useId, useState } from 'react'
import { SendIcon } from 'lucide-react'
import { Pick } from '@/components/bits'
import { Markdown } from '@/components/markdown'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useStore, type Run, type Task } from '@/lib/api'

/** One question from Claude. Quick answers fill the choice; your own words win over them. */
export function QuestionForm({ task, run }: { task: Task; run: Run }) {
  const { send } = useStore()
  const id = useId()
  const [picked, setPicked] = useState('')
  const [own, setOwn] = useState('')
  const [busy, setBusy] = useState(false)
  const question = run.question!
  const answer = own.trim() || picked
  // Yes or no to one command: there is nothing else Claude could do with an answer.
  const fixed = question.kind === 'permission'

  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault()
        if (!answer || busy) return
        setBusy(true)
        await send('POST', `/tasks/${task.id}/answer`, { runId: run.id, text: answer })
        setBusy(false)
      }}
    >
      <div className="text-lg leading-7 font-medium wrap-anywhere">{question.text}</div>
      {question.detail && <pre className="mt-3 max-h-60 overflow-y-auto rounded-lg border bg-muted/55 p-3 font-mono text-[13px] leading-6 wrap-anywhere whitespace-pre-wrap">{question.detail}</pre>}
      {question.kind === 'problem' && run.found && <div className="mt-3 rounded-lg border bg-muted/55 p-3 text-sm"><Markdown text={run.found} /></div>}
      {question.options.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Quick answers">
          {question.options.map((option) => <Pick key={option} on={picked === option && !own.trim()} onClick={() => (setPicked(option), setOwn(''))}>{option}</Pick>)}
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {!fixed && (
          <div className="min-w-0 flex-1 basis-60">
            <label htmlFor={id} className="sr-only">Your answer in your own words</label>
            <Input id={id} value={own} onChange={(event) => setOwn(event.target.value)} placeholder={question.options.length ? 'Or answer in your own words' : 'Answer in your own words'} autoComplete="off" />
          </div>
        )}
        <Button type="submit" disabled={!answer || busy}><SendIcon />Send answer</Button>
      </div>
    </form>
  )
}
