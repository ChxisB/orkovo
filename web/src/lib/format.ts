import { BookOpenIcon, BriefcaseIcon, CircleQuestionMarkIcon, CodeXmlIcon, FileTextIcon, FlagIcon, FlaskConicalIcon, HammerIcon, HouseIcon, LayersIcon, ListIcon, NotebookPenIcon, PenLineIcon, RocketIcon, ScanEyeIcon, SearchIcon, ShieldCheckIcon, SparklesIcon, WandSparklesIcon, type LucideIcon } from 'lucide-react'
import type { Doer } from '@/components/agent-face'
import type { Activity, AiAccount, Chat, Limit, Part, Permissions, Project, Provider, Run, SpaceId, Stats, Step, Task, View, Work } from './api'

export const SPACE: Record<SpaceId, { name: string; icon: LucideIcon; settings: string }> = {
  work: { name: 'Work', icon: BriefcaseIcon, settings: '#/settings/work' },
  personal: { name: 'Personal', icon: HouseIcon, settings: '#/settings/personal' },
}
/** What the menu at the top can show: a side, or the folders that are on both. */
export const VIEW: Record<View, { name: string; icon: LucideIcon }> = { ...SPACE, both: { name: 'Combined', icon: LayersIcon } }

const capital = (word: string) => word && word[0].toUpperCase() + word.slice(1)
/** Who can do the work. `program` is what Orkovo starts for it, `get` is where it comes from. */
export const AI: Record<Provider, { name: string; program: string; get: string; planName: (plan: string) => string }> = {
  claude: { name: 'Claude', program: 'Claude Code', get: 'https://claude.com/product/claude-code', planName: (plan) => `Claude ${capital(plan) || 'plan'}` },
  openai: { name: 'OpenAI', program: 'Codex', get: 'https://github.com/openai/codex', planName: (plan) => `ChatGPT ${capital(plan) || 'plan'}` },
  google: { name: 'Google', program: 'Antigravity', get: 'https://antigravity.google/', planName: () => 'Signed in' },
  opencode: { name: 'OpenCode', program: 'OpenCode', get: 'https://opencode.ai/', planName: () => 'Ready' },
}
export const PROVIDERS = Object.keys(AI) as Provider[]
export const aiName = (provider: Provider = 'claude') => AI[provider].name
/** What to say of one that cannot be chosen. OpenCode has no sign-in: a model on this computer is enough. */
export const notReady = (provider: Provider) => (provider === 'opencode' ? 'not ready' : 'not signed in')
/** The models of one of them, as [id, name]. Those of OpenCode also say where they run, as two can have one name. */
export const modelsOfAi = (provider: Provider, { models = [] }: AiAccount) => models.map(({ id, name }): [string, string] => [id, provider === 'opencode' ? `${name} · ${id.split('/')[0]}` : name])

/** A limit with the AI that it is of, such as "Claude, this week". */
export const limitName = (provider: Provider, limit: Limit) => `${aiName(provider)}, ${limit.name[0].toLowerCase() + limit.name.slice(1)}`

/** A limit's name in the panel beside a chat, such as "5-hour limit" or "Weekly limit, Opus". */
export const limitTitle = ({ name }: Limit) => name.replace(/^(\d+) (hour|day)s?/, '$1-$2 limit').replace(/^This week/, 'Weekly limit')

/** For the menu: each signed-in AI that tells how much of its plan is used, with every limit and the one it is closest to. */
export const planLines = (ai: Record<Provider, AiAccount>) =>
  // One that was signed out still has its old figures, so those are left out.
  PROVIDERS.filter((id) => (ai[id].signedIn || ai[id].checking) && ai[id].limits?.length).map((id) => {
    const limits = ai[id].limits!
    return { id, limits, most: limits.reduce((top, limit) => (limit.used > top.used ? limit : top)) }
  })

/** A plan in the few words of the menu, such as "4% 5 hours · 2% week": its first two limits, and the closest one when that is another. */
export const planWords = ({ limits, most }: { limits: Limit[]; most: Limit }) =>
  [...new Set([...limits.slice(0, 2), most])].map((limit) => `${limit.used}% ${limit.name.replace(/^this /i, '')}`).join(' · ')

export const WORK: Record<Work, { name: string; about: string; icon: LucideIcon }> = {
  code: { name: 'Code', about: 'App, website or API', icon: CodeXmlIcon },
  document: { name: 'Document', about: 'Letter, policy, slides', icon: PenLineIcon },
  research: { name: 'Research', about: 'Find out and compare', icon: SearchIcon },
  other: { name: 'Something else', about: 'Any other job', icon: WandSparklesIcon },
}
export const WORKS = Object.keys(WORK) as Work[]
/** What happens without asking you, in Settings and for one chat or task. */
export const PERMISSIONS: Record<Permissions, { name: string; about: string }> = {
  auto: { name: 'Auto', about: 'Goes ahead. After your plan OK it merges and releases' },
  acceptEdits: { name: 'Accept edits', about: 'Asks before risky commands' },
  manual: { name: 'Manual', about: 'Asks before it changes a file or runs a command' },
}
const CODE = /\b(app|website|web ?page|screen|button|api|endpoint|bugs?|crash\w*|errors?|tests?|code|coding|database|login|component|refactor|deploy|server|function|class|css|html|warn me|dark mode)\b/i
const PAPER = /\b(letters?|polic(y|ies)|documents?|docs?|reports?|proposals?|slides?|slide ?deck|presentations?|contracts?|e-?mails?|newsletters?|handbook|guides?|articles?|blog ?posts?|press release|speech|agenda|minutes|leaflet|brochure|job ad|statement|essay|manual)\b/i
const WRITING = /\b(write|draft|rewrite|proofread|summari[sz]e|word|shorten)\b/i
const FINDING = /\b(research|compare|find out|look into|which .+ (is|are) (the )?(best|better|cheapest)|what are (the|our) options|alternatives to|competitors?|pros and cons|market)\b/i
const CHORES = /\b(rename|sort|organi[sz]e|tidy|translate|convert|fill in|spreadsheets?|expenses|invoices?|photos?|receipts?)\b/i
/** Reads the kind of work from what someone typed. Gives nothing when the words do not say. */
export function guessWork(text: string): Work | undefined {
  if (WRITING.test(text) && PAPER.test(text)) return 'document'
  if (CODE.test(text)) return 'code'
  if (FINDING.test(text)) return 'research'
  if (PAPER.test(text)) return 'document'
  if (CHORES.test(text)) return 'other'
}

// "Fix the login" and "Can we plan this?" ask for work, "How do I build it?" asks a question. Only English is understood.
const ASKS = /^\s*(ok(ay)?[,.]?\s+)?(please\s+)?((can|could|shall|will|would)\s+(we|you|i)\s+(please\s+)?|let'?s\s+)?(plan|build|make(?!\s+sense)|add|fix|change|create|write|draft|design|move|remove|update|rename|research|compare)\b/i
/** Whether what someone typed asks for something to be done, so it belongs in the Factory. */
export const asksForWork = (text: string) => ASKS.test(text.replaceAll('’', "'"))
// "Add these two as tasks" is for Normal, which can add several. The Factory would make one task of that sentence.
const TASKS = /\b(as|into) (a |two |three |\d+ )?(new |separate )?(sub-?)?tasks?\b|\b(add|create) ((these|those|the|them|some|both|all|new|separate|another|\d+|two|three|four|five) )+(sub-?)?tasks\b|\bmake ((these|those|them|new|separate|another|\d+|two|three|four|five) )+(sub-?)?tasks\b|\btasks (for|from|out of) (these|those|this|them|both|each)\b/i
export const asksForTasks = (text: string) => TASKS.test(text)

/** By the step itself first, then by what sort of step it is. */
const ICONS: Record<string, LucideIcon> = { outline: ListIcon, write: PenLineIcon, finish: FlagIcon, questions: CircleQuestionMarkIcon, research: SearchIcon, report: FileTextIcon, do: WandSparklesIcon,
  plan: NotebookPenIcon, build: HammerIcon, review: ScanEyeIcon, test: FlaskConicalIcon, ship: RocketIcon, security: ShieldCheckIcon, docs: BookOpenIcon }
export const stepIcon = ({ id, kind }: { id: string; kind: string }) => ICONS[id] ?? ICONS[kind] ?? SparklesIcon

export const EFFORT: Record<string, string> = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max', ultra: 'Ultra' }
/** gpt-6.3-astra becomes GPT-6.3 Astra. One of OpenCode, such as openrouter/qwen/qwen3-coder, stays as it is. */
export const modelName = (model: string) => (model.includes('/') ? model : model ? model.split('-').map(capital).join(' ').replace(/^Gpt /, 'GPT-') : 'Default model')
/** `agent` is the name of the one that does the step. */
export const stepSetup = (step: Step, agent = step.agent) => [aiName(step.provider), agent, step.model && modelName(step.model), EFFORT[step.effort]].filter(Boolean).join(' · ')
export const folderName = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path
/** The first line names a task; everything goes to the AI. */
export function titleOf(text: string) {
  const whole = text.trim()
  const [first] = whole.split('\n')
  const title = first.length > 90 ? `${first.slice(0, 88).replace(/\s+\S*$/, '')}…` : first
  return { title, details: title === whole ? '' : whole }
}
export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`

export type Tone = 'plain' | 'amber' | 'blue' | 'green' | 'red'
export type Status = 'answer' | 'check' | 'limit' | 'working' | 'held' | 'upcoming' | 'stopped' | 'failed' | 'done' | 'dismissed'
export const STATUS: Record<Status, { label: string; tone: Tone }> = {
  answer: { label: 'Needs your answer', tone: 'amber' },
  check: { label: 'Ready to check', tone: 'green' },
  working: { label: 'Working', tone: 'blue' },
  limit: { label: 'Waiting for your plan', tone: 'plain' },
  held: { label: 'Waiting its turn', tone: 'plain' },
  upcoming: { label: 'Up next', tone: 'plain' },
  stopped: { label: 'Stopped', tone: 'plain' },
  failed: { label: 'Needs a look', tone: 'red' },
  done: { label: 'Done', tone: 'plain' },
  dismissed: { label: 'Dismissed', tone: 'plain' },
}
/** A related task asks through its own page, so the run that only waits for it has no question here. */
export const questionsOf = (task: Task) => (task.status === 'active' ? task.runs.filter((run) => run.status === 'waiting' && run.question) : [])
/** When the plan it waits for starts again. */
export const limitOf = (task: Task) => (task.status === 'active' ? task.runs.find((run) => run.status === 'queued' && run.limit && Date.parse(run.limit) > Date.now())?.limit : undefined)
export const isSnoozed = (run: Run) => Boolean(run.snooze && Date.parse(run.snooze) > Date.now())
export function statusOf(task: Task): Status {
  if (task.status === 'done' && task.ready) return 'check'
  if (task.status !== 'active') return task.status
  const questions = questionsOf(task)
  // The last question of a task is about its result, so answering it is the check.
  if (questions.length) return questions.every((run) => run.question?.kind === 'ship') ? 'check' : 'answer'
  if (task.heldBy) return 'held'
  if (busyRuns(task).length) return 'working'
  if (limitOf(task)) return 'limit'
  // It could go on, but as many as may work on this plan do so already.
  return task.runs.some((run) => run.status === 'queued' && run.step === task.step && run.round === task.round) ? 'held' : 'working'
}
/** Not started, waiting for the person, or busy: everything that belongs in the list on the left. */
export const isOpen = (task: Task) => ['active', 'stopped', 'failed'].includes(task.status) || statusOf(task) === 'check'
export const busyRuns = (task: Task) => task.runs.filter((run) => run.status === 'running')
/** Whose face a run shows: its agent, or else the AI of its step. */
export const doerOf = (task: Task, run: Run): Doer => run.by ?? { provider: task.steps.find((step) => step.id === run.step)?.provider }
/** Whose faces a task shows: who works on it now, or else who did. Nobody before it starts. `Faces` shows each one once. */
export function whoOn(task: Task) {
  // A step that went on in a related project has its faces on the task there.
  const started = task.runs.filter((run) => run.startedAt && !run.childId)
  const busy = started.filter((run) => run.status === 'running')
  return (busy.length ? busy : started).map((run) => doerOf(task, run))
}
/** The same for one sub-task: its agent, also before it starts. Without one, the AI that built it, once it has started. */
export function whoOnPart(task: Task, part: Part): Doer[] {
  if (part.agent) return [part.agent]
  // A task from before the runs said which sub-task they do has only their names to go by.
  const run = task.runs.findLast((item) => item.kind === 'build' && item.startedAt && (item.part ?? item.title) === part.title)
  return run && !run.childId ? [doerOf(task, run)] : []
}
/** The number of agents that a plan has of its own. A plan can have any name, so only what was saved under it counts. */
export const planAgentsOf = (project: Project, plan: string) => (plan && Object.hasOwn(project.planAgents ?? {}, plan) ? project.planAgents![plan] : undefined)
/** Who does the step that this run is for. */
export const aiOf = (task: Task, step: string) => aiName(task.steps.find((item) => item.id === step)?.provider)
const chatIn = (runs: Run[]) => runs.map((run) => run.chat ?? run.sessionId).findLast(Boolean)
/** The chat that the work goes on in now, or else the last one. */
export const chatOf = (task: Task) => chatIn(busyRuns(task)) ?? chatIn(task.runs)
export const stepNow = (task: Task) => task.steps.find((step) => step.id === task.step)
/** How far one sub-task of a checklist is. */
export const PART: Record<Part['state'], { label: string; tone: Tone }> = {
  todo: { label: 'Not started', tone: 'plain' },
  now: { label: 'Working', tone: 'blue' },
  you: { label: 'Needs your answer', tone: 'amber' },
  stopped: { label: 'Stopped', tone: 'plain' },
  failed: { label: 'Needs a look', tone: 'red' },
  done: { label: 'Done', tone: 'green' },
}
export const stepName = (task: Task, id: string) => task.steps.find((step) => step.id === id)?.name ?? id

export type StepState = 'done' | 'now' | 'answer' | 'failed' | 'later'
export function stepState(task: Task, index: number): StepState {
  // A finished task did not always need every step, such as one that only got an answer.
  if (task.status === 'done') return task.runs.some((run) => run.step === task.steps[index].id) ? 'done' : 'later'
  if (task.status === 'upcoming') return 'later'
  const at = task.steps.findIndex((step) => step.id === task.step)
  if (index !== at) return index < at ? 'done' : 'later'
  const status = statusOf(task)
  return status === 'failed' ? 'failed' : status === 'answer' || status === 'check' ? 'answer' : 'now'
}
/** The step that sent the work back to where it is now, and which loop this is. */
export function loopOf(task: Task) {
  const step = task.steps.find((item, at) => item.back && task.loops[item.id] && at >= task.steps.findIndex((other) => other.id === task.step))
  return step && !['done', 'dismissed'].includes(task.status) ? { step, loop: task.loops[step.id], max: step.max - 1 } : undefined
}
/** The step that found a problem, while an earlier step works on it. */
export function sentBack(task: Task) {
  const now = loopOf(task)
  return task.status === 'active' && now && now.step.id !== task.step ? now.step : undefined
}
/** What is being done in a step: by the step itself first, then by what sort of step it is, as for its icon. */
const STAGE: Record<string, string> = {
  outline: 'Outlining', write: 'Writing', finish: 'Finishing', research: 'Researching', report: 'Writing the report', do: 'Doing the work',
  plan: 'Planning', build: 'Building', review: 'Checking', security: 'Checking security', test: 'Testing', docs: 'Writing the docs', ship: 'Shipping', map: 'Drawing the flow', try: 'Testing',
}
/** A step that the person made has only its own name. */
function stageOf(task: Task) {
  const step = stepNow(task)
  return step ? (STAGE[step.id] ?? STAGE[step.kind] ?? step.name) : STATUS.working.label
}
/** What the task does now, in the words of its page. */
export function statusNow(task: Task): { label: string; tone: Tone } {
  const status = statusOf(task)
  if (status === 'working' && task.trying) return { label: 'Being tried out', tone: 'blue' }
  if (status === 'working' && sentBack(task)) return { label: 'Fixing a problem', tone: 'amber' }
  if (status === 'working') return { label: stageOf(task), tone: 'blue' }
  if (status === 'limit') return { label: `Carries on at ${clock(limitOf(task)!)}`, tone: 'plain' }
  return STATUS[status]
}
/** Which open TODO speaks for its chat, the most urgent first. */
const SPEAKS: Status[] = ['answer', 'failed', 'check', 'working', 'limit', 'held', 'stopped', 'upcoming']
/** How the open TODOs of a chat are doing, in the words of their list. Nothing when all are done or dismissed. */
export function todosNow(todos: Task[]) {
  const first = SPEAKS.flatMap((status) => todos.filter((task) => statusOf(task) === status))[0]
  return first && statusNow(first)
}
/** The same in one word, for the list on the left. `live`: someone works on it now. */
export function wordOf(task: Task): { label: string; tone: Tone; live?: boolean } {
  const status = statusOf(task)
  if (['answer', 'check'].includes(status)) {
    if (task.status === 'active' && questionsOf(task).every(isSnoozed)) return { label: 'Tomorrow', tone: 'plain' }
    return status === 'answer' ? { label: 'Answer', tone: 'amber' } : { label: 'Check', tone: 'green' }
  }
  if (status === 'working') return { label: stepNow(task)?.name ?? 'Working', tone: 'blue', live: true }
  if (status === 'limit') return { label: `Until ${clock(limitOf(task)!)}`, tone: 'plain' }
  return status === 'failed' ? { label: 'Problem', tone: 'red' } : { label: { held: 'Waiting', stopped: 'Stopped', upcoming: 'Up next', done: 'Done', dismissed: 'Dismissed' }[status as 'held'], tone: 'plain' }
}
/** What a task counts as at this moment, in the numbers of the menu, the Dashboard and a project. Nothing when it counts as none. */
export function goingOf(task: Task): 'you' | 'check' | 'working' | 'next' | undefined {
  const status = statusOf(task)
  if (status === 'working') return 'working'
  if (status === 'upcoming') return 'next'
  // A question that was put off until tomorrow has the plain word for it.
  if (wordOf(task).tone === 'plain') return
  if (status === 'answer' || status === 'failed') return 'you'
  // The question about what happens with the result waits for an answer too.
  if (status === 'check') return task.status === 'active' ? 'you' : 'check'
}
export function countsOf(tasks: Task[]) {
  const counts = { you: 0, working: 0, check: 0, next: 0 }
  for (const task of tasks) {
    const going = goingOf(task)
    if (going) counts[going]++
  }
  return counts
}
/** How many wait for the person: they ask something, or something went wrong. */
export const waits = (tasks: Task[]) => countsOf(tasks).you

const sum = (numbers: number[]) => numbers.reduce((total, number) => total + number, 0)
/** What these projects did, together. Nothing while it is not read. */
export function totalOf(stats: Stats | undefined, ids: string[]) {
  if (!stats) return
  // A project that was added just now is not in there yet, and has nothing done.
  const mine = ids.flatMap((id) => stats.projects[id] ?? [])
  const perDay = stats.days.map((_, day) => sum(mine.map((item) => item.perDay[day])))
  return { perDay, week: sum(perDay.slice(-7)), done: sum(mine.map((item) => item.done)), worked: sum(mine.map((item) => item.worked)), last: mine.map((item) => item.last).sort().at(-1) ?? '' }
}

/** The most pressing thing, for the top of a page. */
export function headlineOf({ you, check, working }: ReturnType<typeof countsOf>) {
  if (you) return `${plural(you, 'task needs', 'tasks need')} you`
  if (check) return `${plural(check, 'task is', 'tasks are')} ready to check`
  if (working) return `${plural(working, 'task is', 'tasks are')} being worked on`
  return 'Nothing needs you'
}

/** The last 7 days of a list that has a number for each day. */
export const lastWeek = (values?: number[]) => values && sum(values.slice(-7))
/** The last 7 days against the 7 before them. The server always sends 14 days. */
export function weekChange(perDay: number[]) {
  const change = lastWeek(perDay)! - sum(perDay.slice(-14, -7))
  return change ? `${Math.abs(change)} ${change > 0 ? 'more' : 'fewer'} than the 7 days before` : 'Same as the 7 days before'
}
/** The code of these projects and what the AI used for them, together. Nothing while it is not read. */
export function activityOf(activity: Activity | undefined, ids: string[]) {
  if (!activity) return
  const mine = ids.flatMap((id) => activity.projects[id] ?? [])
  // A project that was just added is not in there yet. Zeros would read as if it had none.
  if (!mine.length) return
  const byDay = (of: (item: (typeof mine)[number]) => number[] | undefined) => activity.days.map((_, day) => sum(mine.map((item) => of(item)?.[day] ?? 0)))
  const code = mine.flatMap((item) => item.code ?? [])
  // Without Git a folder has lines, but no changes.
  const followed = code.filter((item) => item.added)
  return {
    lines: code.length ? sum(code.map((item) => item.lines)) : undefined,
    added: followed.length ? byDay((item) => item.code?.added) : undefined,
    removed: followed.length ? byDay((item) => item.code?.removed) : undefined,
    dirty: followed.length ? { added: sum(followed.map((item) => item.dirty?.added ?? 0)), removed: sum(followed.map((item) => item.dirty?.removed ?? 0)) } : undefined,
    withoutGit: code.length - followed.length,
    notRead: mine.length - code.length,
    prompts: byDay((item) => item.prompts), cost: byDay((item) => item.cost), read: byDay((item) => item.read), written: byDay((item) => item.written), unpriced: byDay((item) => item.unpriced),
  }
}

export const whole = (number: number) => number.toLocaleString('en-GB')
/** A big number in a few characters, such as 1.2M. */
export const short = (number: number) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(number)
export function dollars(amount: number) {
  if (amount > 0 && amount < 0.01) return '<$0.01'
  const digits = amount < 100 ? 2 : 0
  return `$${amount.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
}

export function progressText(task: Task) {
  if (task.status === 'upcoming') return 'Not started'
  if (task.status === 'done') return 'All steps done'
  if (task.status === 'dismissed') return task.gone ? 'Closed or given to someone else in Jira' : 'No longer needed'
  const now = loopOf(task)
  // The person can ask for more loops than the step makes by itself.
  return `${stepNow(task)?.name ?? ''}${now ? `, loop ${now.loop}${now.loop > now.max ? '' : ` of ${now.max}`}` : ''}`
}

const midnight = new Intl.DateTimeFormat('en-CA')
export const daysAgo = (iso: string) => Math.round((Date.parse(midnight.format(new Date())) - Date.parse(midnight.format(new Date(iso)))) / 864e5)

/** The groups of the chat lists, in this order. */
const GROUPS = ['Needs you', 'Going on', 'Up next', 'Today', 'Yesterday', 'Last 7 days', 'Older', 'No longer needed']
const dayOf = (iso: string) => {
  const days = daysAgo(iso)
  return days < 1 ? 'Today' : days < 2 ? 'Yesterday' : days < 7 ? 'Last 7 days' : 'Older'
}
/** `todo` is the TODO of the chat that has the most to say. */
function chatGroup({ state, at }: Chat, todo?: Task) {
  const going = todo && goingOf(todo)
  if (state === 'ask' || going === 'you' || going === 'check') return 'Needs you'
  return state !== 'done' || going === 'working' ? 'Going on' : dayOf(at)
}
function taskGroup(task: Task) {
  if (task.status === 'dismissed') return 'No longer needed'
  if (task.status === 'upcoming') return 'Up next'
  const going = goingOf(task)
  if (going === 'you' || going === 'check') return 'Needs you'
  return task.status === 'done' ? dayOf(task.doneAt ?? task.updatedAt) : 'Going on'
}
export type Listed = { group: string; at: string } & ({ chat: Chat; todo?: Task; task?: undefined } | { task: Task; chat?: undefined })
/** What a TODO can say on the line of its chat, the most urgent first. */
const URGENT = ['you', 'check', 'working']
/**
 * One line for each task, in place of the chats of its steps, among the other chats. A task made from a chat that is in
 * the list has no line of its own, unless the person is `searching`: it is a TODO of that chat. A chat of a task that is
 * carried on by itself, while the task is not being worked on, keeps a line of its own too. The newest come first in each
 * group. `chats` is undefined while they are read.
 */
export function inGroups(chats: Chat[] | undefined, tasks: Task[], searching = false): [string, Listed[]][] {
  const listed = new Map(tasks.map((task) => [task.id, task]))
  const alone = (chat: Chat) => {
    const task = chat.task && listed.get(chat.task.id)
    return !task || (task.status !== 'active' && (chat.state === 'ask' || chat.state === 'work'))
  }
  const shown = (chats ?? []).filter(alone)
  const ids = new Set(shown.map((chat) => chat.id))
  // Until the chats are read, a task made from one waits, so that it does not show and then go.
  const inChat = ({ chat }: Task) => chat && (!chats || ids.has(chat))
  const urgency = (task: Task) => URGENT.indexOf(goingOf(task) ?? '')
  const urgent = tasks.filter((task) => urgency(task) >= 0).sort((a, b) => urgency(a) - urgency(b))
  const all: Listed[] = [
    ...shown.map((chat) => {
      const todo = urgent.find((task) => task.chat === chat.id)
      return { group: chatGroup(chat, todo), at: chat.at, chat, todo }
    }),
    ...tasks.filter((task) => searching || !inChat(task)).map((task) => ({ group: taskGroup(task), at: (task.status === 'done' && task.doneAt) || task.updatedAt, task })),
  ].sort((a, b) => b.at.localeCompare(a.at))
  return GROUPS.flatMap((name) => {
    const items = all.filter((item) => item.group === name)
    return items.length ? [[name, items] as [string, Listed[]]] : []
  })
}

/** The lines under an open project in the menu: its chats. Its `tasks` only say how those are doing; the ones that no chat made are on the Chats page. */
export const menuLines = (chats: Chat[], tasks: Task[], project: string) =>
  inGroups(chats.filter((chat) => chat.projectId === project && !chat.task), tasks)
    .flatMap(([, items]) => items.flatMap((item) => (item.chat ? [item] : [])))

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
  if (days === 0) return `today ${clock(iso)}`
  if (days === 1) return `tomorrow ${clock(iso)}`
  if (days > 1 && days < 7) return `${date.toLocaleDateString('en-GB', { weekday: 'long' })} ${clock(iso)}`
  return `${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${clock(iso)}`
}
/** "today at 09:12" or "15 December", with the year when it is another one. */
export function cleanedOn(iso: string) {
  const date = new Date(iso)
  const now = new Date()
  return date.toDateString() === now.toDateString() ? `today at ${clock(iso)}` : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric' })
}
/** In the last 24 hours. */
export const lately = (iso: string) => Date.now() - Date.parse(iso) < 864e5
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export function repeats(days: number[]) {
  const sorted = [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
  if (sorted.length === 7) return 'Every day'
  if (sorted.join() === '1,2,3,4,5') return 'Every weekday'
  return `Every ${new Intl.ListFormat('en-GB').format(sorted.map((day) => (sorted.length > 2 ? DAYS[day].slice(0, 3) : DAYS[day])))}`
}
export const gigabytes = (bytes: number) => Math.round(bytes / 1e9)
export const size = (bytes: number) => (bytes < 1e9 ? `${Math.round(bytes / 1e6)} MB` : `${(bytes / 1e9).toFixed(bytes < 1e10 ? 1 : 0)} GB`)
/** 90% used or more, which is also when the server cleans by itself. */
export const nearlyFull = ({ free, total }: { free: number; total: number }) => free * 10 <= total
/** An old link still leads somewhere: the task board, list, flow and form are gone into the chats, and Clean up storage is part of Health. */
export const newAddress = (path: string) => path.replace(/^\/tasks\/?$/, '/chats').replace(/^\/projects\/([^/]+)\/tasks\/?$/, '/projects/$1/chat').replace(/^\/tasks\/new(\/[^/]+)?.*$/, '/chats/new$1').replace(/^\/clean-up\/?$/, '/health')
/** Whether a story goes on following its end. What grows late, like a picture, also leaves the end behind, so only a move up is the person's. `top` is where it was before. */
export const followsEnd = (follows: boolean, top: number, box: { scrollTop: number; scrollHeight: number; clientHeight: number }) => box.scrollHeight - box.scrollTop - box.clientHeight < 60 || (follows && box.scrollTop >= top)
