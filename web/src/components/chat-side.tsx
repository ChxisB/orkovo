// The sidebar beside a chat or a task, as OpenCode has it: what the work used, its MCP servers and its TODOs.
import { useState, type ReactNode } from 'react'
import { WorkflowIcon } from 'lucide-react'
import { SmallHead, StateWord, Word } from '@/components/bits'
import { FlowDialog } from '@/components/flow-dialog'
import { LimitRow } from '@/components/meter'
import { Count, TodoDialog } from '@/components/todo'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { useRead, useStore, withSteps, type PlanPart, type Side } from '@/lib/api'
import { aiName, dollars, limitName, short, statusNow, whole, type Tone } from '@/lib/format'
import { cn } from '@/lib/utils'

const SERVER: Record<string, [string, Tone]> = { connected: ['Connected', 'green'], 'needs-auth': ['Needs sign-in', 'amber'], failed: ['Failed', 'red'], used: ['Used', 'plain'], pending: ['Connecting', 'plain'], disabled: ['Turned off', 'plain'] }
const DOT: Record<Tone, string> = { plain: 'bg-ring', amber: 'bg-tone-amber', blue: 'bg-tone-blue', green: 'bg-tone-green', red: 'bg-tone-red' }
// A number that nothing keeps is not zero.
const known = (value: number | null, show: (value: number) => string) => (value === null ? 'Not known' : show(value))
// A part of a plan, which is only worked out roughly.
const about = (percent: number) => (percent === 0 ? 'none' : percent < 1 ? 'less than 1%' : `about ${Math.round(percent)}%`)

/** `at` is where its numbers are, read again when `stamp` changes. `changes`: where what the chat itself changed is. */
export function ChatSide({ at, stamp, changes }: { at: string; stamp: string; changes?: string }) {
  const { state } = useStore()
  const [ids, setIds] = useState<string[]>([])
  // The work of its TODOs counts too, so a change to one of them reads the numbers again.
  const { data, error } = useRead<Side>(at, [stamp, ...ids.map((id) => state.tasks.find((task) => task.id === id)?.updatedAt)].join())
  if (data && data.todos.join() !== ids.join()) setIds(data.todos)
  const [todo, setTodo] = useState({ id: '', open: false })
  const [flow, setFlow] = useState(false)
  const account = data && Object.entries(state.spaces).find(([id, space]) => (space.ai[data.provider].own ? id : '') === data.account)?.[1].ai[data.provider]
  // The limits are those of whoever is signed in to the account that this chat used.
  const limits = (account && (account.signedIn || account.checking) && account.limits) || []
  // Its part of them is read again when it used more, or the plan did.
  const { data: part } = useRead<PlanPart>(data?.provider === 'claude' && limits.length ? `${at}/plan` : '', [data?.cost, ...limits.map((limit) => limit.used)].join())
  const mine = at.startsWith('/tasks/') ? 'This task' : 'This chat'
  if (!data) return error ? <p role="alert" className="px-4 py-3 text-[13px] text-muted-foreground">{error}</p> : <Spinner aria-label="Loading" className="mx-auto mt-6" />

  // The TODOs come from the store, so their ticks move by themselves.
  const todos = data.todos.flatMap((id) => { const task = state.tasks.find((item) => item.id === id); return task ? [withSteps(state, task)] : [] })

  return (
    <div className="flex flex-col gap-4 px-4 pb-6 text-[13px]">
      <section aria-label="Context">
        <SmallHead className="text-foreground" action={<Button variant="outline" size="sm" aria-haspopup="dialog" onClick={() => setFlow(true)}><WorkflowIcon />Flow</Button>}>Context</SmallHead>
        <dl className="flex flex-col gap-1">
          <Line name="Lines changed">{data.added === null ? 'Not known' : <><span className="text-tone-green-fg">+{whole(data.added)}</span><span className="ml-2 text-tone-red-fg">−{whole(data.removed ?? 0)}</span></>}</Line>
          <Line name="Cost">{known(data.cost, dollars)}</Line>
          <Line name="Tokens read">{known(data.read, short)}</Line>
          <Line name="Tokens written">{known(data.written, short)}</Line>
          <Line name="In the chat now">{known(data.context, (tokens) => `${short(tokens)} tokens`)}</Line>
        </dl>
        {data.cost !== null && <p className="mt-1.5 text-xs text-muted-foreground">The cost is an estimate: what the same tokens would cost at Anthropic’s API prices.</p>}
        {Boolean(data.unpriced) && <p className="mt-1.5 text-xs text-muted-foreground">{short(data.unpriced!)} tokens were for a model without a known price, and are not in the cost.</p>}
      </section>

      <section aria-label="Plan use">
        <SmallHead className="text-foreground">{aiName(data.provider)} plan used</SmallHead>
        {limits.length ? (
          <div className="flex flex-col gap-3">
            {limits.map((limit) => <LimitRow key={limit.name} name={limit.name} label={limitName(data.provider, limit)} limit={limit} note={part?.limits[limit.name] === undefined ? undefined : `${mine}: ${about(part.limits[limit.name])}`} />)}
            {part?.today && (
              <div className="flex flex-col gap-1">
                <div className="flex justify-between gap-3"><span className="font-medium">Today</span><span className="text-muted-foreground tabular-nums">{about(part.today.all)} of the week</span></div>
                <span className="tabular-nums">{mine}: {about(part.today.own)}</span>
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              {part && Object.keys(part.limits).length
                ? `The bars count your whole plan. The part of ${mine.toLowerCase()} is an estimate from the chats on this computer, so it is too high if you also used Claude somewhere else.`
                : `These count the whole plan, not only ${mine.toLowerCase()}.`}
            </p>
          </div>
        ) : <p className="text-muted-foreground">Not known</p>}
      </section>

      <section aria-label="MCP servers">
        <SmallHead className="text-foreground">MCP</SmallHead>
        {!data.servers?.length ? <p className="text-muted-foreground">{data.servers ? 'None used so far.' : 'Quick chats start without MCP servers.'}</p> : (
          <ul className="flex flex-col gap-1.5">
            {data.servers.map(({ name, status }) => {
              const [word, tone] = SERVER[status] ?? [status, 'plain']
              return <li key={name} className="flex items-center gap-2"><span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', DOT[tone])} /><span className="min-w-0 flex-1 truncate" title={name}>{name}</span><Word tone={tone}>{word}</Word></li>
            })}
          </ul>
        )}
      </section>

      <section aria-label="TODOs">
        <SmallHead className="text-foreground">TODOs</SmallHead>
        {!todos.length ? <p className="text-muted-foreground">Ask for work in the chat to get a TODO.</p> : (
          <ul className="-mx-2 flex flex-col gap-1">
            {todos.map((task) => {
              // What is worked on, or waits for the person, stands out.
              const tone = task.status === 'active' ? statusNow(task).tone : 'plain'
              return (
                <li key={task.id}>
                  <button type="button" aria-haspopup="dialog" onClick={() => setTodo({ id: task.id, open: true })} className={cn('flex w-full flex-col gap-1 rounded-[10px] border border-transparent px-2 py-1.5 text-left outline-none hover:border-border focus-visible:ring-3 focus-visible:ring-ring/50', tone === 'blue' && 'border-tone-blue-line bg-tone-blue-bg hover:border-tone-blue', tone === 'amber' && 'border-tone-amber-line bg-tone-amber-bg hover:border-tone-amber')}>
                    <span className="line-clamp-2 font-medium wrap-anywhere">{task.title}</span>
                    <StateWord task={task} />
                    <Count task={task} />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <TodoDialog task={todos.find((task) => task.id === todo.id)} open={todo.open} onOpenChange={(open) => setTodo((now) => ({ ...now, open }))} />
      <FlowDialog open={flow} onOpenChange={setFlow} tasks={todos} own={changes} stamp={stamp} />
    </div>
  )
}

const Line = ({ name, children }: { name: string; children: ReactNode }) => <div className="flex items-baseline justify-between gap-3"><dt className="text-muted-foreground">{name}</dt><dd className="min-w-0 text-right tabular-nums">{children}</dd></div>
