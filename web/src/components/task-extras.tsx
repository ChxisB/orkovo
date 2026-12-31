import { useState, type ReactNode } from 'react'
import { ArrowUpRightIcon, CheckIcon, LayersIcon, PlayIcon, PlusIcon, SquareIcon, XIcon } from 'lucide-react'
import { toast } from 'sonner'
import { AgentsAtOnce, Chip, Quiet } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { otherSide, useStore, type Project, type Task } from '@/lib/api'
import { planAgentsOf, questionsOf, SPACE, WORK } from '@/lib/format'
import { peek } from '@/lib/peek'

/** The names of the plans that these tasks are part of. */
export const plansOf = (tasks: Task[]) => [...new Set(tasks.filter((task) => task.status !== 'dismissed').map((task) => task.group).filter(Boolean))].sort((a, b) => a.localeCompare(b))

/** What sort of work it is when it is not code, which plan it is part of, and its issue in Jira. */
export function TaskTags({ task, className }: { task: Task; className?: string }) {
  const work = task.work && task.work !== 'code' && WORK[task.work]
  if (!work && !task.group && !task.jira) return null
  return (
    <span className={`flex flex-wrap items-center gap-1.5 ${className ?? ''}`}>
      {work && <Chip className="bg-muted/60"><work.icon aria-hidden />{work.name}</Chip>}
      {task.group && <Chip title={`Part of the plan “${task.group}”`} className="max-w-full shrink bg-muted/60"><LayersIcon aria-hidden /><span className="sr-only">Plan:</span><span className="truncate">{task.group}</span></Chip>}
      {task.jira && <a href={task.jira.url} target="_blank" rel="noreferrer" title={`Open in Jira${task.jira.status && `. It is “${task.jira.status}” there`}`} className="relative rounded-full outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"><Chip tone="blue">{task.jira.key}<ArrowUpRightIcon aria-hidden /></Chip></a>}
    </span>
  )
}

/** Choose one of the plans of a project, or type a new one. The child is the button that opens it. */
function PlanPicker({ plans, value, onChange, children }: { plans: string[]; value: string; onChange: (plan: string) => void; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const choose = (plan: string) => { onChange(plan); setOpen(false) }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align="start" className="w-72 gap-1 p-1.5">
        <p className="px-2 pt-1.5 pb-1 text-[13px] text-muted-foreground">A plan is a group of tasks that belong together.</p>
        <div className="max-h-60 overflow-y-auto">
          {plans.map((plan) => <Button key={plan} type="button" variant="ghost" aria-pressed={plan === value} className="w-full justify-start" onClick={() => choose(plan)}><LayersIcon /><span className="min-w-0 flex-1 truncate text-left">{plan}</span>{plan === value && <CheckIcon />}</Button>)}
        </div>
        <form className="flex gap-1.5 p-1" onSubmit={(event) => { event.preventDefault(); event.stopPropagation(); const plan = String(new FormData(event.currentTarget).get('plan')).trim(); if (plan) choose(plan) }}>
          <Input name="plan" maxLength={80} aria-label="Name of a new plan" placeholder="New plan" className="h-8" />
          <Button type="submit" size="sm" variant="outline" className="h-8"><PlusIcon />Add</Button>
        </form>
        {value && <Button type="button" variant="ghost" className="w-full justify-start text-muted-foreground" onClick={() => choose('')}><XIcon />Take it out of this plan</Button>}
      </PopoverContent>
    </Popover>
  )
}

/** The same for a task that is there already. */
export function PlanOf({ task }: { task: Task }) {
  const { state, send } = useStore()
  const plans = plansOf(state.tasks.filter((other) => other.projectId === task.projectId))
  return <PlanPicker plans={plans} value={task.group} onChange={(group) => send('PATCH', `/tasks/${task.id}`, { group })}><Button size="sm" variant="outline"><LayersIcon />{task.group ? 'Change plan' : 'Add to a plan'}</Button></PlanPicker>
}

/** Puts a task aside, and offers to bring it back. */
export function useDismiss() {
  const { send } = useStore()
  return async (task: Task) => {
    if (await send('POST', `/tasks/${task.id}/dismiss`, {})) toast(`“${task.title}” is dismissed.`, { action: { label: 'Undo', onClick: () => send('POST', `/tasks/${task.id}/restore`, {}) } })
  }
}

/** What matters now for the task, as buttons. */
export function Main({ task }: { task: Task }) {
  const { send } = useStore()
  const [busy, setBusy] = useState(false)
  const act = (what: string, body = {}) => send('POST', `/tasks/${task.id}/${what}`, body)
  // A task that waits after your question is told to go on, as if you wrote it.
  const paused = questionsOf(task).some((run) => run.question!.kind === 'pause')
  const goOn = async () => {
    setBusy(true)
    await (paused ? act('comment', { text: 'Continue' }) : act('start'))
    setBusy(false)
  }
  const good = async () => {
    if (await act('checked', { on: true })) toast('Done. It moves out of your list.', { action: { label: 'Undo', onClick: () => act('checked', { on: false }) } })
  }
  return (
    <>
      {task.status === 'active' && <Quiet type="button" onClick={() => act('stop')}><SquareIcon />Stop</Quiet>}
      {(paused || ['stopped', 'failed'].includes(task.status)) && <Button type="button" size="sm" disabled={busy} onClick={goOn}>Continue</Button>}
      {task.status === 'upcoming' && <Button type="button" size="sm" onClick={() => act('start')}>Start now</Button>}
      {task.status === 'dismissed' && <Button type="button" size="sm" onClick={() => act('restore')}>Bring back</Button>}
      {task.status === 'done' && task.ready && <Button type="button" size="sm" onClick={good}>Looks good</Button>}
    </>
  )
}

const ALL = '*'
/** Shows the tasks of one plan, lets that plan run by itself, and says how many agents it may have at work. */
export function PlanBar({ project, tasks, value, onChange }: { project: Project; tasks: Task[]; value: string; onChange: (plan: string) => void }) {
  const { send } = useStore()
  const plans = plansOf(tasks)
  if (!plans.length) return null
  const mine = tasks.filter((task) => task.group === value && task.status !== 'dismissed')
  const auto = Boolean(project.autoPlans?.includes(value))
  const stuck = auto && mine.find((task) => ['stopped', 'failed'].includes(task.status))
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Select value={value || ALL} onValueChange={(plan) => onChange(plan === ALL ? '' : plan)}>
        <SelectTrigger aria-label="Plan" className="h-8 w-auto max-w-72 gap-1.5 text-[13px]"><LayersIcon aria-hidden className="text-muted-foreground" /><span className="min-w-0 flex-1 truncate text-left"><SelectValue /></span></SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>Choose a plan</SelectItem>
          {plans.map((plan) => <SelectItem key={plan} value={plan}>{plan}</SelectItem>)}
        </SelectContent>
      </Select>
      {value && (
        <>
          <span className="text-[13px] text-muted-foreground tabular-nums">{mine.filter((task) => task.status === 'done').length} of {mine.length} done</span>
          <label className="flex items-center gap-2 text-[13px] font-medium"><Switch checked={auto} onCheckedChange={(on) => send('PATCH', `/projects/${project.id}/plans`, { name: value, auto: on })} />Run this plan by itself</label>
          <span className="flex flex-wrap items-center gap-2 text-[13px] font-medium"><span aria-hidden>Agents at once</span><AgentsAtOnce value={planAgentsOf(project, value)} follows={project.factory.maxSubagents} from="project" unset="For each task, as in the project" onChange={(agents) => send('PATCH', `/projects/${project.id}/plans`, { name: value, agents })} /></span>
          <span className="text-[13px] text-muted-foreground">{stuck ? `The rest waits, because “${stuck.title}” ${stuck.status === 'failed' ? 'went wrong' : 'was stopped'}.` : auto ? 'The next task starts when one is done. You still get its questions.' : 'Off: you start each task.'}</span>
        </>
      )}
    </div>
  )
}

/** A task that waits: may it start? In the corner, so you can go on with what you do. */
export function AskToStart({ path }: { path: string }) {
  const { state, space, projects, send, projectName } = useStore()
  const dismiss = useDismiss()
  const [busy, setBusy] = useState('')
  // Each side asks about one task of its own. Either one counts when its project is in this view.
  const task = [space, otherSide(space)].map((side) => state.tasks.find((item) => item.id === state.spaces[side].asking && item.status === 'upcoming')).find((item) => item && projects.some((project) => project.id === item.projectId))
  if (!task || busy === task.id || path.startsWith(`/tasks/${task.id}`)) return null
  const asks = projects.find((project) => project.id === task.projectId)!.space
  const answer = async (act: () => Promise<unknown>) => { setBusy(task.id); await act(); setBusy('') }
  const notNow = () => answer(() => send('POST', `/tasks/${task.id}/later`, {}))
  return (
    <section aria-label="Can I start this task?" className="fixed right-4 bottom-4 z-40 flex w-[352px] flex-col gap-3 rounded-2xl border bg-popover p-4 text-popover-foreground shadow-lg">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[13px] font-medium text-muted-foreground">Can I start this task?</h2>
          <a href={`#/tasks/${task.id}`} onClick={peek(task.id)} className="mt-1 line-clamp-3 text-[15px] leading-[1.4] font-medium wrap-anywhere hover:underline">{task.title}</a>
          <p className="mt-0.5 text-[13px] text-muted-foreground">{projectName(task.projectId)}</p>
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Close" title="Close, and ask again in an hour or so" className="-mt-1 -mr-2 rounded-[9px] text-muted-foreground" onClick={notNow}><XIcon /></Button>
      </div>
      <TaskTags task={task} />
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" onClick={() => answer(() => send('POST', `/tasks/${task.id}/start`, {}))}><PlayIcon />Start</Button>
        <Button size="sm" variant="outline" title="Ask again in an hour or so" onClick={notNow}>Not now</Button>
        <Button size="sm" variant="ghost" onClick={() => answer(() => dismiss(task))}>No longer needed</Button>
      </div>
      <a href={`${SPACE[asks].settings}/factory`} className="text-xs text-muted-foreground underline-offset-4 hover:underline">Stop asking me this</a>
    </section>
  )
}
