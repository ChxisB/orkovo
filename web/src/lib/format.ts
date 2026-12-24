import { BookOpenIcon, BriefcaseIcon, FlaskConicalIcon, HammerIcon, HouseIcon, NotebookPenIcon, RocketIcon, ScanEyeIcon, ShieldCheckIcon, SparklesIcon, type LucideIcon } from 'lucide-react'
import type { Run, SpaceId, Step, Task } from './api'

export const SPACE: Record<SpaceId, { name: string; icon: LucideIcon; settings: string }> = {
  work: { name: 'Work', icon: BriefcaseIcon, settings: '#/settings/work' },
  personal: { name: 'Personal', icon: HouseIcon, settings: '#/settings/personal' },
}

const ICONS: Record<string, LucideIcon> = { plan: NotebookPenIcon, build: HammerIcon, review: ScanEyeIcon, test: FlaskConicalIcon, ship: RocketIcon, security: ShieldCheckIcon, docs: BookOpenIcon }
export const stepIcon = (kind: string) => ICONS[kind] ?? SparklesIcon

export const EFFORT: Record<string, string> = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' }
export const modelName = (model: string) => (model ? model[0].toUpperCase() + model.slice(1) : 'Default model')
export const agentName = (agent: string) => agent || 'Claude chooses'
export const stepSetup = (step: Step) => [agentName(step.agent), step.model && modelName(step.model), EFFORT[step.effort]].filter(Boolean).join(' · ')
export const folderName = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path
export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`

export type Tone = 'plain' | 'amber' | 'blue' | 'green' | 'red'
export type Status = 'answer' | 'working' | 'held' | 'upcoming' | 'stopped' | 'failed' | 'done' | 'dismissed'
export const STATUS: Record<Status, { label: string; tone: Tone }> = {
  answer: { label: 'Needs your answer', tone: 'amber' },
  working: { label: 'Working', tone: 'blue' },
  held: { label: 'Waiting its turn', tone: 'plain' },
  upcoming: { label: 'Up next', tone: 'plain' },
  stopped: { label: 'Stopped', tone: 'plain' },
  failed: { label: 'Needs a look', tone: 'red' },
  done: { label: 'Done', tone: 'green' },
  dismissed: { label: 'Dismissed', tone: 'plain' },
}
/** A related task asks through its own page, so the run that only waits for it has no question here. */
export const questionsOf = (task: Task) => (task.status === 'active' ? task.runs.filter((run) => run.status === 'waiting' && run.question) : [])
export function statusOf(task: Task): Status {
  if (task.status !== 'active') return task.status
  if (questionsOf(task).length) return 'answer'
  return task.heldBy ? 'held' : 'working'
}
export const busyRuns = (task: Task) => task.runs.filter((run) => run.status === 'running')
/** The newest thing Claude said it was doing. */
export const activityOf = (task: Task) => busyRuns(task).at(-1)?.activity ?? ''
/** The chat that Claude works in now, or else the last one. */
export const chatOf = (task: Task) => (busyRuns(task).findLast((run) => run.sessionId) ?? task.runs.findLast((run) => run.sessionId))?.sessionId
export const stepNow = (task: Task) => task.steps.find((step) => step.id === task.step)
export const stepName = (task: Task, id: string) => task.steps.find((step) => step.id === id)?.name ?? id

export type StepState = 'done' | 'now' | 'answer' | 'failed' | 'later'
export function stepState(task: Task, step: Step): StepState {
  if (task.status === 'done') return 'done'
  const at = task.steps.indexOf(step) - task.steps.findIndex((item) => item.id === task.step)
  if (at < 0) return 'done'
  if (at > 0 || ['upcoming', 'dismissed'].includes(task.status)) return 'later'
  if (task.status === 'failed') return 'failed'
  return statusOf(task) === 'answer' ? 'answer' : 'now'
}
/** The step that sent the work back to where it is now, and which round this is. */
export function roundOf(task: Task) {
  const step = task.steps.find((item, at) => item.back && task.loops[item.id] && at >= task.steps.findIndex((other) => other.id === task.step))
  return step && !['done', 'dismissed'].includes(task.status) ? { step, round: task.loops[step.id] + 1, max: step.max } : undefined
}
export function progressText(task: Task) {
  if (task.status === 'upcoming') return 'Not started'
  if (task.status === 'done') return 'All steps done'
  if (task.status === 'dismissed') return task.gone ? 'Closed or given to someone else in Jira' : 'No longer needed'
  const round = roundOf(task)
  return `${stepNow(task)?.name ?? ''}${round ? `, round ${round.round} of ${round.max}` : ''}`
}

/** `worked` and `waited` hold what is finished; `since` and `askedAt` are when the part that still goes on began. */
const going = (from: string | null | undefined, on: boolean) => (on && from ? Math.max(0, Date.now() - new Date(from).getTime()) : 0)
export const workedMs = (runs: Run[]) => runs.reduce((sum, run) => sum + (run.worked ?? 0) + going(run.since, run.status === 'running'), 0)
export const waitedMs = (runs: Run[]) => runs.reduce((sum, run) => sum + (run.waited ?? 0) + going(run.askedAt, run.status === 'waiting'), 0)
export function duration(ms: number) {
  if (ms < 60_000) return ms < 1000 ? '0 min' : `${Math.round(ms / 1000)} sec`
  const minutes = Math.round(ms / 60_000)
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}
export const since = (iso?: string | null) => (iso ? duration(Date.now() - new Date(iso).getTime()) : '')

const relative = new Intl.RelativeTimeFormat('en-GB', { numeric: 'auto' })
export function ago(iso?: string | null) {
  if (!iso) return ''
  const minutes = (new Date(iso).getTime() - Date.now()) / 60_000
  if (Math.abs(minutes) < 1) return 'just now'
  if (Math.abs(minutes) < 60) return relative.format(Math.round(minutes), 'minute')
  if (Math.abs(minutes) < 60 * 24) return relative.format(Math.round(minutes / 60), 'hour')
  return relative.format(Math.round(minutes / 60 / 24), 'day')
}
export const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
export function when(iso?: string | null) {
  if (!iso) return ''
  const date = new Date(iso)
  const midnight = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime()
  const days = Math.round((midnight(date) - midnight(new Date())) / 864e5)
  if (days === 0) return `Today ${clock(iso)}`
  if (days === 1) return `Tomorrow ${clock(iso)}`
  if (days > 1 && days < 7) return `${date.toLocaleDateString('en-GB', { weekday: 'long' })} ${clock(iso)}`
  return `${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${clock(iso)}`
}
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export function repeats(days: number[]) {
  const sorted = [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
  if (sorted.length === 7) return 'Every day'
  if (sorted.join() === '1,2,3,4,5') return 'Every weekday'
  return `Every ${new Intl.ListFormat('en-GB').format(sorted.map((day) => (sorted.length > 2 ? DAYS[day].slice(0, 3) : DAYS[day])))}`
}
export const gigabytes = (bytes: number) => Math.round(bytes / 1e9)
export const size = (bytes: number) => (bytes < 1e9 ? `${Math.round(bytes / 1e6)} MB` : `${(bytes / 1e9).toFixed(bytes < 1e10 ? 1 : 0)} GB`)
export const nearlyFull = ({ free, total }: { free: number; total: number }) => free < total * 0.05
