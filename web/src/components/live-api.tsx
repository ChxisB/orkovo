import { useState } from 'react'
import { CheckIcon, XIcon } from 'lucide-react'
import { Chip, Label } from '@/components/bits'
import { target } from '@/components/live-stage'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { useStore, type CallAnswer, type CallStep, type CheckState, type Task, type Try } from '@/lib/api'
import { cn } from '@/lib/utils'

const MARKS: Record<CheckState, [string, string]> = {
  pass: ['Passed', 'border-tone-green bg-tone-green text-white'],
  problem: ['Problem', 'border-tone-red bg-tone-red text-white dark:text-black'],
  now: ['Checking now', 'border-tone-blue bg-tone-blue ring-4 ring-tone-blue-bg'],
  wait: ['Waiting its turn', 'border-control'],
}
export function Mark({ status, className }: { status: CheckState; className?: string }) {
  const [name, look] = MARKS[status]
  return <span role="img" aria-label={name} className={cn('grid size-[22px] shrink-0 place-items-center rounded-full border [&_svg]:size-3.5 [&_svg]:stroke-3', look, className)}>{status === 'pass' ? <CheckIcon /> : status === 'problem' ? <XIcon /> : null}</span>
}

function resultOf({ status, want, got, ms }: CallStep) {
  if (status === 'pass') return `${got} · ${ms} ms`
  if (status === 'now') return 'Sending'
  if (status === 'problem') return got === undefined ? 'No answer' : got === want ? 'Not the right answer' : `got ${got}${want ? `, not ${want}` : ''}`
  return !want ? 'should work' : want >= 400 ? 'should be refused' : `should be ${want}`
}

/** Everyone who takes part, with what they do one after the other. */
export function Lanes({ item, chosen, big, onChoose }: { item: Try; chosen?: string; big: boolean; onChoose: (id: string) => void }) {
  return (
    <div className="flex w-full flex-col gap-3 self-start">
      {item.people!.map((person) => {
        const steps = item.steps!.filter((step) => step.person === person.id)
        return steps.length > 0 && (
          <section key={person.id} aria-label={person.name} className="rounded-[14px] border bg-card px-4 pt-3.5 pb-4">
            <div className="mb-3 flex items-center gap-2.5">
              <span aria-hidden className="grid size-[26px] place-items-center rounded-full bg-foreground text-xs font-semibold text-background">{person.name[0]}</span>
              <h3 className="font-medium">{person.name}</h3>
              {person.role && <span className="text-[13px] text-muted-foreground">{person.role}</span>}
            </div>
            <ol className="flex flex-wrap gap-y-4">
              {steps.map((step, at) => (
                <li key={step.id} className="flex min-w-0 items-center">
                  {at > 0 && (
                    <span className={cn('flex shrink-0 flex-col items-center gap-1 px-1', big ? 'w-24' : 'w-[52px]')}>
                      <span className="max-w-full truncate text-xs text-muted-foreground">{steps[at - 1].link || 'then'}</span>
                      <span aria-hidden className={cn('h-0.5 w-full rounded-full', steps[at - 1].status === 'pass' ? 'bg-tone-green' : 'bg-input')} />
                      <span aria-hidden className="h-4" />
                    </span>
                  )}
                  <button
                    type="button" aria-pressed={step.id === chosen} onClick={() => onChoose(step.id)} {...target({ step: step.id })}
                    className={cn('flex min-h-[84px] flex-col rounded-[10px] border bg-card px-2.5 py-2.5 text-left', big ? 'w-[190px]' : 'w-[138px]', { wait: 'hover:bg-muted/40', now: 'border-tone-blue ring-4 ring-tone-blue-bg', pass: 'border-tone-green', problem: 'border-tone-red bg-tone-red-bg' }[step.status], step.id === chosen && 'ring-2 ring-foreground')}
                  >
                    <span className="flex w-full items-center justify-between gap-2"><span className="font-mono text-xs text-muted-foreground">{step.method}</span><Mark status={step.status} className="size-[18px] [&_svg]:size-3" /></span>
                    <span className="mt-1 text-[13px] leading-[1.35] font-medium wrap-anywhere">{step.name}</span>
                    <span className={cn('mt-0.5 text-xs text-muted-foreground', step.status === 'problem' && 'text-tone-red-fg')}>{resultOf(step)}</span>
                  </button>
                </li>
              ))}
            </ol>
          </section>
        )
      })}
    </div>
  )
}

const Box = ({ name, text }: { name: string; text: string }) => <pre tabIndex={0} aria-label={name} className="max-h-60 overflow-y-auto rounded-lg border bg-muted/55 px-3 py-2.5 font-mono text-xs leading-[1.6] wrap-anywhere whitespace-pre-wrap">{text}</pre>

/** One step: what was sent, what came back, and what was looked at in it. */
export function Call({ task, item, step }: { task: Task; item: Try; step: CallStep }) {
  const { send } = useStore()
  const [as, setAs] = useState(step.person)
  const [mine, setMine] = useState<{ name: string; answer: CallAnswer }>()
  const [busy, setBusy] = useState(false)
  const people = item.people!
  const { sent, got, answer, checks, why, status } = mine?.answer ?? step
  async function call() {
    setBusy(true)
    const next = await send<CallAnswer>('POST', `/tasks/${task.id}/live`, { do: 'call', try: item.id, step: step.id, as })
    if (next) setMine({ name: people.find((person) => person.id === as)!.name, answer: next })
    setBusy(false)
  }
  return (
    <div className="flex flex-col gap-3 px-[18px] py-4">
      <div>
        <h3 className="font-medium wrap-anywhere">{mine?.name ?? people.find((person) => person.id === step.person)!.name}: {step.name}</h3>
        <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground wrap-anywhere">{mine ? 'This is your own try. It does not count for the checks.' : step.about}</p>
      </div>
      {(why || (!mine && step.note)) && <p className={cn('text-[13px] leading-5 wrap-anywhere', status === 'problem' && 'text-tone-red-fg')}>{(!mine && step.note) || why}</p>}
      {sent ? (
        <>
          <p className="text-[13px] font-medium">Sent</p>
          <Box name="Sent" text={[`${step.method} ${sent.url}`, ...Object.entries(sent.headers).map(([key, value]) => `${key}: ${value}`), ...(sent.body ? ['', sent.body] : [])].join('\n')} />
          <p className="flex items-center gap-2 text-[13px] font-medium">Answer{got !== undefined && <Chip tone={status === 'pass' ? 'green' : 'red'}>{got}</Chip>}</p>
          {got !== undefined && <Box name="Answer" text={answer || 'It is empty.'} />}
        </>
      ) : <Box name="To send" text={`${step.method} ${step.path}`} />}
      {checks && checks.length > 0 && (
        <ul className="flex flex-col gap-2 text-[13px] leading-5">
          {checks.map((check, at) => <li key={at} className="flex gap-2.5"><Mark status={check.ok ? 'pass' : 'problem'} className="mt-px size-[18px] [&_svg]:size-3" /><span className="min-w-0 wrap-anywhere">{check.text}{!check.ok && check.got && <span className="block text-muted-foreground">It was {check.got}.</span>}</span></li>)}
        </ul>
      )}
      {item.endedAt && (
        <form className="flex flex-col gap-1.5 border-t pt-3.5" onSubmit={(event) => { event.preventDefault(); call() }}>
          <Label htmlFor="live-as">{people.length > 1 ? 'Try this step as someone else' : 'Try this step again'}</Label>
          <span className="flex gap-2">
            {people.length > 1 && (
              <Select value={as} onValueChange={setAs}>
                <SelectTrigger id="live-as" className="min-w-0 flex-1"><SelectValue /></SelectTrigger>
                <SelectContent>{people.map((person) => <SelectItem key={person.id} value={person.id}>{person.name}{person.role && `, ${person.role}`}</SelectItem>)}</SelectContent>
              </Select>
            )}
            <Button id={people.length > 1 ? undefined : 'live-as'} type="submit" variant="outline" disabled={busy}>{busy && <Spinner />}Send</Button>
          </span>
        </form>
      )}
    </div>
  )
}
