// The panel beside a chat or a task: its TODOs, what the work used, and the MCP servers it has.
import { useRef, useState, type ReactNode, type RefObject } from 'react'
import { CircleAlertIcon, CircleCheckIcon, CircleIcon, CircleXIcon, LoaderCircleIcon, WorkflowIcon, XIcon } from 'lucide-react'
import { Quiet, Word } from '@/components/bits'
import { Confirm } from '@/components/confirm'
import { FlowDialog } from '@/components/flow-dialog'
import { useDismiss } from '@/components/task-extras'
import { TodoDialog } from '@/components/todo'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { useRead, useStore, withSteps, type PlanPart, type Side, type Task } from '@/lib/api'
import { aiName, busyRuns, dollars, limitName, limitTitle, short, statusNow, statusOf, whole, type Tone } from '@/lib/format'
import { cn } from '@/lib/utils'

const SERVER: Record<string, [string, Tone]> = { connected: ['Connected', 'green'], 'needs-auth': ['Needs sign-in', 'amber'], failed: ['Failed', 'red'], used: ['Used', 'plain'], pending: ['Connecting', 'plain'], disabled: ['Turned off', 'plain'] }
const DOT: Record<Tone, string> = { plain: 'bg-ring', amber: 'bg-tone-amber', blue: 'bg-tone-blue', green: 'bg-tone-green', red: 'bg-tone-red' }
// A number that nothing keeps is not zero.
const known = (value: number | null, show: (value: number) => string) => (value === null ? 'Not known' : show(value))
// A part of a plan, which is only worked out roughly.
const about = (percent: number) => (percent === 0 ? 'none' : percent < 1 ? '<1%' : `about ${Math.round(percent)}%`)
const SECTION = 'px-4 pt-3 pb-3.5'

/** `at` is where its numbers are, read again when `stamp` changes. */
export function ChatSide({ at, stamp }: { at: string; stamp: string }) {
  const { state } = useStore()
  const [ids, setIds] = useState<string[]>([])
  // The work of its TODOs counts too, so a change to one of them reads the numbers again.
  const { data, error } = useRead<Side>(at, [stamp, ...ids.map((id) => state.tasks.find((task) => task.id === id)?.updatedAt)].join())
  if (data && data.todos.join() !== ids.join()) setIds(data.todos)
  const [todo, setTodo] = useState({ id: '', open: false })
  const [flow, setFlow] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const account = data && Object.entries(state.spaces).find(([id, space]) => (space.ai[data.provider].own ? id : '') === data.account)?.[1].ai[data.provider]
  // The limits are those of whoever is signed in to the account that this chat used.
  const limits = (account && (account.signedIn || account.checking) && account.limits) || []
  // Its part of them is read again when it used more, or the plan did.
  const { data: part } = useRead<PlanPart>(data?.provider === 'claude' && limits.length ? `${at}/plan` : '', [data?.cost, ...limits.map((limit) => limit.used)].join())
  // A chat has its own button for the flow, in its top bar.
  const ofTask = at.startsWith('/tasks/')
  const mine = ofTask ? 'this task' : 'this chat'
  const share = (percent?: number) => percent !== undefined && `${mine[0].toUpperCase()}${mine.slice(1)} used ${about(percent)} of it.`
  if (!data) return error ? <p role="alert" className="px-4 py-3 text-[13px] text-muted-foreground">{error}</p> : <Spinner aria-label="Loading" className="mx-auto mt-6" />

  // The TODOs come from the store, so their ticks move by themselves.
  const todos = data.todos.flatMap((id) => { const task = state.tasks.find((item) => item.id === id); return task ? [withSteps(state, task)] : [] })
  // A chat does not count a dismissed one, as in its top bar.
  const counted = ofTask ? todos : todos.filter((task) => task.status !== 'dismissed')
  const aside = ofTask ? [] : todos.filter((task) => task.status === 'dismissed')
  // A task has its own menu, so only a chat removes from here. The heading takes the focus when a line goes.
  const back = ofTask ? undefined : heading
  const lines = (list: Task[]) => <ul>{list.map((task) => <TodoLine key={task.id} task={task} back={back} onOpen={() => setTodo({ id: task.id, open: true })} />)}</ul>
  // Today's use is told in parts of the week, so it goes with that limit.
  const week = limits.find((limit) => limit.name === 'This week') ?? limits[0]

  return (
    <div className="flex flex-col divide-y pb-6 text-[13px]">
      <section aria-label="TODOs" className={SECTION}>
        <Head focus={back} action={counted.length > 0 && <span className="text-xs text-muted-foreground tabular-nums">{counted.filter((task) => task.status === 'done').length} of {counted.length}<span className="sr-only"> done</span></span>}>TODOs</Head>
        {counted.length ? lines(counted) : <p className="text-muted-foreground">Ask for work in the chat to get a TODO.</p>}
        {aside.length > 0 && (
          <details className="mt-1.5">
            <summary className="cursor-pointer rounded-md py-1 text-xs text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50">No longer needed ({aside.length})</summary>
            {lines(aside)}
          </details>
        )}
      </section>

      <section aria-label="Context" className={SECTION}>
        <Head action={ofTask && <Button variant="outline" size="sm" aria-haspopup="dialog" className="h-7 border-control px-2.5 text-[13px]" onClick={() => setFlow(true)}><WorkflowIcon />Flow</Button>}>Context</Head>
        <dl>
          <Line name="Changed">{data.added === null ? 'Not known' : <><span className="text-tone-green-fg">+{whole(data.added)}</span><span className="ml-2 text-tone-red-fg">−{whole(data.removed ?? 0)}</span></>}</Line>
          <Line name="Cost" more={data.cost === null ? '' : 'An estimate: what the same tokens would cost at Anthropic’s API prices.'}>{known(data.cost, dollars)}</Line>
          <Line name="Tokens in the chat" more={`${known(data.read, short)} tokens read and ${known(data.written, short)} written in all.`}>{known(data.context, short)}</Line>
          {limits.length ? limits.map((limit) => (
            <Line key={limit.name} name={limitTitle(limit)} more={[`${limitName(data.provider, limit)}.`, share(part?.limits[limit.name]), limit === week && part?.today && `Today: ${about(part.today.all)} of the week, ${mine} ${about(part.today.own)}.`].filter(Boolean).join(' ')}>{limit.used}% used</Line>
          )) : <Line name={`${aiName(data.provider)} plan`}>Not known</Line>}
        </dl>
        {Boolean(data.unpriced) && <p className="mt-1.5 text-xs text-muted-foreground">{short(data.unpriced!)} tokens were for a model without a known price, and are not in the cost.</p>}
      </section>

      {!!data.servers?.length && (
        <section aria-label="MCP in use" className={SECTION}>
          <Head>MCP in use</Head>
          <ul className="flex flex-col gap-1.5">
            {data.servers.map(({ name, status }) => {
              const [word, tone] = SERVER[status] ?? [status, 'plain']
              return <li key={name} className="flex items-center gap-2"><span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', DOT[tone])} /><span className="min-w-0 flex-1 truncate" title={name}>{name}</span><Word tone={tone}>{word}</Word></li>
            })}
          </ul>
        </section>
      )}

      <TodoDialog task={todos.find((task) => task.id === todo.id)} back={back} open={todo.open} onOpenChange={(open) => setTodo((now) => ({ ...now, open }))} />
      {ofTask && <FlowDialog open={flow} onOpenChange={setFlow} tasks={todos} />}
    </div>
  )
}

/** With `focus`, its name can be given the focus. */
const Head = ({ children, action, focus }: { children: ReactNode; action?: ReactNode; focus?: RefObject<HTMLHeadingElement | null> }) => <div className="mb-1.5 flex min-h-7 items-center justify-between gap-3"><h2 ref={focus} tabIndex={focus ? -1 : undefined} className="rounded-sm text-xs font-medium text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50">{children}</h2>{action}</div>

/** One TODO: how it is doing, its name and how many of its mini tasks are done. Press to see its plan. With `back`, it can be removed, and `back` takes the focus as the line goes. */
function TodoLine({ task, back, onOpen }: { task: Task; back?: RefObject<HTMLElement | null>; onOpen: () => void }) {
  const { send } = useStore()
  const dismiss = useDismiss()
  const dismissed = task.status === 'dismissed'
  const { label, tone } = statusNow(task)
  const doing = statusOf(task) === 'working' && busyRuns(task)[0]?.activity
  const list = task.checklist ?? []
  const done = task.status === 'done'
  // A finished or dismissed one has nothing left to put aside, so it is deleted, after asking.
  const forGood = done || dismissed
  const remove = <Button variant="ghost" size="icon-sm" className="mt-1 text-muted-foreground" title="Remove" aria-label={`Remove: ${task.title}`} onClick={forGood ? undefined : () => { back?.current?.focus(); dismiss(task) }}><XIcon /></Button>
  const erase = async () => { if (await send('DELETE', `/tasks/${task.id}`)) back?.current?.focus() }
  const Icon = done ? CircleCheckIcon : tone === 'blue' ? LoaderCircleIcon : tone === 'amber' ? CircleAlertIcon : tone === 'red' ? CircleXIcon : CircleIcon
  return (
    <li className="flex items-start gap-2">
      <button type="button" aria-haspopup="dialog" onClick={onOpen} className="flex min-w-0 flex-1 gap-2.5 rounded-md py-1.5 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50">
        <Icon aria-hidden className={cn('mt-0.5 size-4 shrink-0', done ? 'text-tone-green' : tone === 'blue' ? 'text-tone-blue motion-safe:animate-spin' : tone === 'amber' ? 'text-tone-amber' : tone === 'red' ? 'text-tone-red' : 'text-muted-foreground')} />
        <span className="min-w-0 flex-1">
          <span className={cn('line-clamp-2 wrap-anywhere', done && 'text-muted-foreground line-through', tone === 'blue' && 'font-medium')}>{task.title}</span>
          <span className="block text-xs text-muted-foreground tabular-nums">
            {/* Only words: the whole line is one button. */}
            {task.ref && `${task.ref} · `}
            {tone === 'plain' || done ? label : <span className={cn('font-medium', tone === 'blue' ? 'text-tone-blue-fg' : tone === 'amber' ? 'text-tone-amber-fg' : tone === 'red' ? 'text-tone-red-fg' : 'text-tone-green-fg')}>{label}</span>}
            {!done && list.length > 0 && <> · {list.filter((item) => item.state === 'done').length} of {list.length}<span className="sr-only"> done</span></>}
          </span>
          {doing && <span className="block truncate text-xs text-muted-foreground" title={doing}>{doing}</span>}
        </span>
      </button>
      {task.status === 'upcoming' && <Button variant="outline" size="sm" className="mt-1.5 h-7 border-control px-2.5 text-[13px]" aria-label={`Start: ${task.title}`} onClick={() => send('POST', `/tasks/${task.id}/start`, {})}>Start</Button>}
      {back && dismissed && <Quiet size="xs" className="mt-2" aria-label={`Bring back: ${task.title}`} onClick={() => { back.current?.focus(); send('POST', `/tasks/${task.id}/restore`, {}) }}>Bring back</Quiet>}
      {back && (forGood ? <Confirm title="Remove this task?" text="Its plan, history and answers go away for good. Changes in your code stay." yes="Remove" onYes={erase}>{remove}</Confirm> : remove)}
    </li>
  )
}

/** `more` shows when the line is pointed at, and is read out with it. */
const Line = ({ name, more, children }: { name: string; more?: string; children: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-4 py-[3px]" title={more || undefined}>
    <dt className="text-muted-foreground">{name}</dt>
    <dd className="min-w-0 text-right tabular-nums">{children}{more && <span className="sr-only">. {more}</span>}</dd>
  </div>
)
