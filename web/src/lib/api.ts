import { createContext, useContext, useEffect, useState } from 'react'
import { toast } from 'sonner'
import type { CodeLine } from '@/components/code'

export type Provider = 'claude' | 'openai' | 'google' | 'opencode'
/** One of them on one side. `own`: its own sign-in, not the one of the computer. `holder`: the side that has the one of the computer. `problem`: why a sign-in was refused. `withKey`: signed in with an API key, which Orkovo does not use. For OpenCode, `signedIn` means that it has a model to use, `keys` are the services with a key, and `old` that the program is too old. */
export type AiAccount = { installed: boolean; signedIn: boolean; plan: string; email: string; own: boolean; holder: '' | SpaceId; problem: string; signingIn: boolean; checking?: boolean; withKey?: boolean; keys?: string[]; old?: boolean; models?: { id: string; name: string; efforts: string[]; /** The one it takes when nobody chose. */ main?: boolean }[]; /** How much of the plan is used, in percent. Empty when nobody tells. */ limits?: Limit[] }
export type Limit = { name: string; used: number; resets: string | null }
/** An agent that the person set up, for one side. It can do a step of the factory or a sub-task. */
export type Agent = { id: string; space: SpaceId; name: string; /** What it is good at. */ role: string; how: string; /** What it should know. Files that were added are listed under the words. */ knows: string; skills: string[]; /** A built-in face: a shape and a colour, such as `circle-blue`. */ face: string; /** A small picture of its own, as a data address, or empty. */ picture: string }
/** Who did something, or would. The `id` is empty for an agent of Claude Code, which is only a name. */
export type AgentName = { id: string; name: string }
export type Step = { id: string; kind: string; name: string; about: string; agent: string; /** The id of an agent of the person that does it. A step has this or `agent`, not both. */ who?: string; model: string; effort: string; back: string; max: number; must: string; /** Who does it. Without one: the default AI of its side, or Claude in a task from before there were others. */ provider?: Provider; /** The AI of another company that it can ask while it works. Without one: nobody. */ ask?: Provider }
/** What a task is about. Each has steps of its own. */
export type Work = 'code' | 'document' | 'research' | 'other'
export type Permissions = 'manual' | 'acceptEdits' | 'auto'
/** How the folder of a chat stands with Git. `main` is the default branch of the remote, and `more` is how many files are not in `files`. */
export type GitState = { branch: string; main: string; remote: boolean; ahead: number; behind: number; files: { path: string; how: 'new' | 'changed' | 'deleted' | 'conflict' }[]; more: number; commits: { subject: string; at: string }[] }
export type Factory = { /** For code. */ steps: Step[]; works: Record<Exclude<Work, 'code'>, Step[]>; maxSubagents: number; worktrees: boolean; approvePlan: boolean; permissions: Permissions }
export type Level = 'none' | 'look' | 'change'
export type Link = { level: Level; ask: boolean; hand: boolean; tags: string[] }
/** Every project is on one side, or on both. Each side has its own settings and accounts, and shares none with the other. */
export type SpaceId = 'work' | 'personal'
export const SIDES: SpaceId[] = ['work', 'personal']
export const otherSide = (space: SpaceId): SpaceId => (space === 'work' ? 'personal' : 'work')
/** What the menu at the top shows. `both`, called Combined, has the folders that are on both sides. */
export type View = SpaceId | 'both'
export type Space = {
  factory: Factory; relatedStart: 'none' | 'look'; agents: string[]
  /** The first steps are done here. */ ready?: boolean; /** What Personal gets when it copies the factory of Work. Only until it is ready. */ fromWork?: { steps: Step[] }
  /** Its Claude account: '' is the one that Claude Code uses on this computer. */ account: string; folder: string
  /** Whether Claude Code sums up long chats in that account, and `by`: the variable that stops it. null when its settings can't be read. */ compacting: { on: boolean; by: string } | null
  /** What the computer's own Claude Code folder has and that account does not, such as `skills/pdf` or `settings/model`. */ missingSetup: string[]
  /** A mistake in a settings file of Claude Code, or empty. */ setupProblem: string
  claudeAi: boolean; obsidian: { on: boolean; vault: string; savePlans: boolean }
  ai: Record<Provider, AiAccount>; /** The default: for new chats, and for every step where nobody else was chosen. */ provider: Provider
  /** Who is signed in to Jira. `ended`: they have to sign in again. */ jira: { email: string; name: string; ended: boolean } | null
}
/** A Jira project whose issues come in as tasks. `mine`: only the ones assigned to the person. */
export type JiraLink = { site: string; url: string; key: string; name: string; mine: boolean }
export type Project = {
  id: string; name: string; path: string; space: SpaceId; tags: string[]; tagsOff: string[]
  /** It is on both sides. `space` is then whose settings count, and `pays` whose Claude plan does the work. */ both?: true; pays?: SpaceId
  overrides: { steps?: Record<string, unknown>; order?: string[]; works?: Partial<Record<Work, { steps?: Record<string, unknown>; order?: string[] }>>; maxSubagents?: number; worktrees?: boolean }
  /** Kinds of standards that do not count here. */ standardsOff?: string[]; design?: string
  /** Links to claude.ai. */ artifacts: string[]
  links: Record<string, Link>; notes: string; factory: Factory; busy: number; filesAt: number; missing: boolean
  /** Plans whose tasks start one after the other, without asking. */ autoPlans?: string[]
  /** How many agents a plan may have at work at once, by its name. */ planAgents?: Record<string, number>
  /** Servers that are not on this computer, where an AI may try things out. */ testServers?: string[]
  jira?: JiraLink; jiraSync: { busy?: boolean; at?: string; error?: string } | null
}

export type Question = { kind: 'claude' | 'plan' | 'ship' | 'problem' | 'permission' | 'pause' | 'other'; text: string; options: string[]; detail?: string; /** One line that says what it is for. */ about?: string; /** The change to a file it wants to make. */ change?: { file: string; before: string; after: string }; /** A pause that all of the task waits for. */ all?: boolean }
export type Run = {
  id: string; step: string; kind: string; round: number; title: string; /** It only answered. */ answered?: boolean; /** The sub-task of the plan that it does. */ part?: string; /** The agent that does it, if one does. */ by?: AgentName
  status: 'queued' | 'running' | 'waiting' | 'done' | 'stopped' | 'failed'
  answers: { question: string; answer: string; at: string }[]
  worked: number; waited: number; since: string | null; askedAt: string | null; startedAt: string | null; endedAt: string | null
  summary: string; error: string; found?: string; denied?: string[]; question: Question | null; needs?: string[]
  /** The plan ran out: it goes on by itself then. */ limit?: string; /** The person wants to be asked again then. */ snooze?: string
  projectId?: string; childId?: string; sessionId?: string; /** Where the chat of another AI is kept. */ chat?: string; activity: string
  /** What a test found. */ problems?: { title: string; did: string; got: string; should: string }[]
  /** What it asked the AI of another company. The `answer` only comes with the task itself. */ asks?: Ask[]
}
export type Ask = { id: string; to: Provider; /** The how manieth of the step. */ n: number; question: string; at: string; endedAt?: string; answer?: string; error?: string; /** How many it read. */ files?: number; activity?: string }
/** The most questions in one step. The server counts them. */
export const MOST_ASKS = 3
export type MapNode = { id: string; lane: string; label: string; detail?: string; file?: string; line?: number; code?: string; plannedCode?: string; change: 'same' | 'added' | 'changed' | 'removed' }
export type FlowMap = { lanes: string[]; nodes: MapNode[]; edges: { from: string; to: string; label?: string; change?: string }[] }
export type Task = {
  /** Its own choice of Auto or Manual. Without one, the setting of its project counts. */ permissions?: Permissions
  id: string; /** Its short name, such as T-42. An older server sends none. */ ref?: string; projectId: string; kind: 'task' | 'map'; title: string; artifacts: { slug: string; title: string; url: string }[]; related?: string[]
  status: 'upcoming' | 'active' | 'stopped' | 'failed' | 'done' | 'dismissed'; step: string; steps: Step[]; round: number; loops: Record<string, number>
  heldBy: string; worktree?: { root: string; path: string; branch: string } | null; branch: string; note?: string
  createdAt: string; updatedAt: string; startedAt: string | null; doneAt: string | null; hasMap: boolean; hasPlan: boolean; runs: Run[]
  /** The plan this task is a part of, or empty. */ group: string
  /** The chat it was made from. */ chat?: string
  /** How many agents may work on it at once, when the task has a number of its own. */ maxAgents?: number
  jira?: { id: string; key: string; url: string; status: string }; /** Why it was dismissed without the person. */ gone?: string
  /** How many there are. */ comments: number
  /** The sub-tasks of its plan. */ checklist?: Part[]
  /** Code when it is missing. */ work?: Work
  /** It only tries the app or website as a person would, and changes nothing. */ tryOut?: boolean
  /** What it wrote: a path in the project folder, or the address of a page. */ files?: string[]; sources?: Source[]
  /** What is open to look at now. */ live?: Live; /** An AI tries it out at this moment. */ trying?: boolean
  /** Finished, and the person did not look at it yet. */ ready?: boolean; /** The last thing said was a question, and it got an answer. */ answered?: boolean; /** The person stopped at the plan, and nothing of it is built. */ kept?: boolean; /** What came out of it, in plain words. */ result?: Result
}
/** One sub-task of a task. `comments`: how many are about it. `agent`: who did it, or would. */
export type Part = { title: string; state: 'todo' | 'now' | 'you' | 'stopped' | 'failed' | 'done'; comments: number; agent?: AgentName }
export type Result = {
  title: string; text: string; before: { what: string; was: string; now: string }[]; same: string
  checks: { text: string; page: string; ok?: boolean }[]; asked: { text: string; state: 'done' | 'partly' | 'missing'; note: string }[]
}
/** A fact with the place it comes from. `from` is a file or an address, `place` a page or heading in it. */
export type Source = { fact: string; from: string; place: string; quote: string; step: string; round: number }
/** A file of a task. `at`: when it was last changed. */
export type TaskFile = { name: string; as: 'markdown' | 'text' | 'word' | 'pdf' | 'page' | 'picture' | 'other'; at: number; text?: string }
/** From the person, or the answer to it. `step` is the later step it is for, or empty for now. `seen`: whoever does the step has it. `missed`: it could not be answered. `part` is the sub-task it is on. */
export type Comment = { id: string; from?: Provider; step: string; text: string; at: string; seen?: boolean; answered?: boolean; missed?: boolean; about?: About; part?: string; /** The tasks that the AI added when it was asked to. */ tasks?: { id: string; title: string }[] }
/** What a comment points at. `shot` is the picture of it, `place` the spot in there. */
export type About = { name: string; at: string; words?: string; step?: string; place?: { x: number; y: number }; shot?: string; shape?: [number, number] }

export type Phone = 'android' | 'iphone'
/** Where an app runs while it is tried: a test phone, or a window on this computer. */
export type AppOn = Phone | 'desktop'
export type Size = 'computer' | 'tablet' | 'phone'
/** What is open: a real browser or a test phone. `hands`: it can be touched from here. */
export type LiveWindow = { key: 'website' | AppOn; url: string; size: Size; shape: [number, number]; hands: boolean }
/** `ai`: a step works in it now. `held`: it waits, because the person paused it or took over. */
export type Live = { ai: boolean; paused: boolean; taken: boolean; on: string; opening?: LiveWindow['key']; open: LiveWindow[] }
export type CheckState = 'wait' | 'now' | 'pass' | 'problem'
/** `place` is where the problem is, in shares of the picture. `words` is where it is in a document. */
export type Check = {
  id: string; title: string; about: string; status: CheckState; note?: string; at?: string
  shot?: true; shape?: [number, number]; view?: Size | AppOn; place?: { x: number; y: number; w: number; h: number }; words?: string
}
export type CallAnswer = {
  status: CheckState; got?: number; ms?: number; answer?: string; why?: string
  sent?: { url: string; headers: Record<string, string>; body?: string }; checks?: { text: string; ok: boolean; got?: string }[]
}
/** One request to an API. `want` is the status it should answer with, `link` what it needs from the step before. */
export type CallStep = CallAnswer & { id: string; person: string; name: string; link: string; method: string; path: string; want?: number; about: string; note?: string }
export type Fact = Omit<Source, 'step' | 'round'> & { status: 'wait' | 'match' | 'problem' | 'missing'; note?: string; words?: string }
/** One time that an AI tried out what was made. */
export type Try = {
  id: string; run: string; step: string; round: number; by?: Provider; at: string; endedAt?: string; name: string
  kind: 'website' | 'app' | 'document' | 'api'; address?: string; apps?: Partial<Record<AppOn, string>>; file?: string
  checks?: Check[]; people?: { id: string; name: string; role: string }[]; steps?: CallStep[]; facts?: Fact[]
}
export type FullTask = Omit<Task, 'comments'> & { details: string; plan: string; map: FlowMap | null; comments?: Comment[]; tries?: Try[] }

/** A chat with Claude, wherever it was started. `open`: open in another program, where Claude does nothing now. `synced`: messages from here reach it there. */
export type ChatState = 'ask' | 'work' | 'open' | 'done' | 'stop'
export type Chat = { id: string; /** Its short name, such as C-17. The chat of a task's step has that of the task. */ ref?: string; title: string; projectId: string; project: string; where: string; state: ChatState; at: string; synced?: boolean; /** Open elsewhere with an account that this project does not use. */ foreign?: boolean; /** For a folder on both sides: whose plan it last worked with. */ side?: SpaceId; /** When that is not Claude. */ provider?: Provider; task?: { id: string; title: string }; /** A chat that answers straight away and changes nothing. */ mode?: 'normal'; /** Its own choice of Auto or Manual. */ permissions?: Permissions }
export type ChatPicture = { src: string; name: string }
export type ChatFile = ChatPicture
export type ChatLink = { url: string; title?: string }
/** One thing the AI did. `command` is what it ran, and `output` what that or a failed step answered. `more` lines of the output are not here. */
export type ChatStep = {
  kind: 'step'; id: string; at: string; did: 'read' | 'change' | 'run' | 'find' | 'web' | 'help' | 'look' | 'other'; text: string; failed?: boolean
  /** It has no answer: it was stopped, or it is not there yet. */ unfinished?: boolean
  command?: string; output?: string; more?: number; change?: Change; pictures?: ChatPicture[]; links?: ChatLink[]
}
/** `added` and `removed` count the whole change, also when only the start of its lines is here (`cut`). */
export type Change = { file: string; lines: CodeLine[]; added: number; removed: number; cut?: boolean }
export type ChatItem =
  | { kind: 'me'; at: string; text: string; files?: string[]; documents?: ChatFile[]; pictures?: ChatPicture[]; read?: boolean }
  | { kind: 'claude'; at: string; text: string }
  | { kind: 'note'; text: string; bad?: boolean }
  /** Where a Normal chat met work. With a task, the Factory has it. */
  | { kind: 'factory'; at: string; text: string; taskId?: string; starts?: boolean; plans?: boolean; /** Only to be added, not started. */ later?: boolean; /** It was a TODO of this chat already. */ again?: boolean }
  | ChatStep

/** What stayed the same keeps its object, so only what is new is drawn again. */
export function keepSame<T>(before: T[], next: T[]) {
  const known = new Map(before.map((item) => [JSON.stringify(item), item]))
  return next.map((item) => known.get(JSON.stringify(item)) ?? item)
}
export type ChatQuestion = { id: string; kind: string; text: string; about?: string; detail?: string; change?: { file: string; before: string; after: string }; options: { label: string; about?: string }[]; many?: boolean; /** The run of a task that asks, when this is the chat of one. */ run?: string }
/** `text` is what Claude is writing now. `waiting` are messages it has not read, and never will when they are `lost`. */
export type OpenChat = Chat & {
  version: string; from: number; items: ChatItem[]; doing: string; text: string; question: ChatQuestion | null
  waiting: { text: string; files?: string[]; documents?: ChatFile[]; pictures?: ChatPicture[]; lost?: boolean }[]; problem: string
  /** The TODOs made from this chat. What they ask is asked here too. */ todos: string[]
  /** A website that the person opened here. */ live?: Live
  /** Missing when this chat can never be a terminal. `reason` says why it can't be opened now. */ terminal?: { running: boolean; reason?: string }
}

/** An MCP server that the work used, or that the person set up. `status` is what Claude Code said, such as `connected` or `failed`, or `used` when only calls of its tools are known. */
export type McpServer = { name: string; status: string }
/**
 * What the sidebar shows beside a chat or a task: its own work, and that of its TODOs. Tokens and `cost` (US dollars) are null
 * when nothing keeps them (OpenAI and Google), and the lines when nothing keeps those (Google). `context` is how many tokens
 * the last answer held. `provider` and `account` say which plan limits in the state apply. `servers` are those that the work
 * used and those the person set up, and null for a Normal chat, which starts without MCP servers. `todos` are ids of tasks,
 * whose checklists are in the state.
 */
export type Side = {
  added: number | null; removed: number | null; cost: number | null; read: number | null; written: number | null; unpriced: number | null; context: number | null
  provider: Provider; account: string; servers: McpServer[] | null; todos: string[]
}
/**
 * What the work beside the sidebar used of the plan, in percent of each limit, by the limit's name. It is an estimate: this
 * work's share of what the chats on this computer cost in the same time. `today` is in percent of the week, as no limit is
 * for a day: `all` of the account and `own` of this work.
 */
export type PlanPart = { limits: Record<string, number>; today: { all: number; own: number } | null }
/** The plan of a task and its mini tasks. `file` is the name of the file to open it with, and empty while there is no plan. */
export type Todo = { title: string; plan: string; file: string; items: { title: string; details: string; state: Part['state']; file: string; checks: { text: string; done: boolean }[] }[] }

export type Schedule = { id: string; title: string; kind: 'remind' | 'task'; projectId: string; on: boolean; repeat: boolean; days?: number[]; time?: string; at?: string; next: string | null; last?: string | null }
export type CloudSchedule = { id: string; title: string; days?: number[]; time?: string; next: string | null; on: boolean; account?: string }
export type Artifact = { slug: string; account?: string; title: string; url: string; type?: string; mine?: boolean; updatedAt?: string; folder?: string; preview: { w: number; h: number } | null }

/** A rule. `readBy` is a tag, or empty when every project reads it. `from` is a file name, or empty when it was added by hand. */
export type Standard = { id: string; rule: string; why: string; kind: string; tags: string[]; readBy: string; from: string; space: SpaceId }
/** Text and background colours that go together, with how much they stand out (WCAG contrast). */
export type Pair = { text: string; background: string; use: string; ink: string; back: string; ratio: number }
export type DesignPart = { name: string; about: string; look: 'button' | 'field' | 'badge' | 'card' | 'message' | 'other'; sample: string; background: string; text: string; border: string; corner: number }
export type DesignParts = {
  colours: { name: string; value: string; use: string }[]; fonts: { name: string; use: string; weight: number }[]; sizes: { name: string; px: number }[]
  spacing: number[]; corners: { name: string; px: number }[]; components: DesignPart[]; rules: string[]; pairs: Pair[]
}
export type Design = DesignParts & { id: string; name: string; source: 'files' | 'claude.ai'; files?: string[]; url?: string; at: string; account?: string; space: SpaceId }

export type State = {
  version: string; home: string; startAtLogin: boolean | null; joinChats: boolean
  options: { steps: Step[]; works: Factory['works']; models: string[]; efforts: string[]; /** The built-in faces an agent can have. */ faces: string[] }
  spaces: Record<SpaceId, Space>; /** The Obsidian vaults on this computer. */ vaults: { name: string; path: string }[]
  projects: Project[]; tasks: Task[]; /** The highest numbers of the references given out, for tasks and chats. */ refs?: { T: number; C: number }; schedules: Schedule[]; /** Of both sides. */ agents: Agent[]
  standards: Standard[]; standardKinds: string[]; designs: Design[]; designsSynced: string | null
  cloud: { syncedAt: string | null; items: CloudSchedule[] }
  artifacts: { scannedAt: string | null; items: Artifact[]; syncing: { done: number; total: number } | null }
  machine: { memory: { total: number; free: number; used?: number | null }; disk: { total: number; free: number }; room: number }
  storage: Storage; trashName: string // empty where cleaning up does not work
  /** Whether old files that programs make again are deleted when storage is 90% full. Null where Orkovo can't do that. */
  autoClean: boolean | null
  /** The last time it did that, if ever. */
  tidied: { at: string; freed: number; rows: { name: string; size: number }[] } | null
}
/** What GET /api/health says about this computer. Null is what Orkovo can't tell here. */
export type Health = { firewall: boolean | null; model: string | null; system: string | null; chip: string | null; cores: number | null; graphics: string[] | null; since: string | null }
/** Something that can go: `sure` when it comes back by itself, `task` when it is that task's worktree. */
export type Leftover = { id: number; name: string; after: string; place: string; size: number; sure: boolean; task?: string; problem?: string }
/** What Claude found to clean up. `inTrash` and `removed` are the bytes that went since it looked. */
export type Storage = { at: number; status: 'idle' | 'measuring' | 'sorting' | 'ready'; measured: number; rows: Leftover[]; inTrash: number; removed: number; error: string }

export type Context = {
  missing?: boolean; description: string; stack: string[]
  git: { branch: string; changed: number; lastCommit: { subject: string; when: string } | null; worktrees: { path: string; branch: string }[] } | null
  files: { kind: string; name: string; path: string; updatedAt: string }[]
  agents: string[]; sessions: { id: string; title: string; updatedAt: string }[]; readAt: string; notes: string; noteFolders: string[]
}
/** How much of this computer Orkovo uses, in percent of all of it, and for which task or chat. `kind` '' is Orkovo itself. Null is no figure. */
export type Use = { cpu: number | null; gpu: number | null; rows: { kind: 'task' | 'chat' | ''; id: string; title: string; projectId: string; cpu: number; gpu: number | null }[]; /** The whole computer. A server from before this does not say. */ all?: { cpu: number | null; gpu: number | null } }
/** What was done, counted by the server over every task there ever was. `days` ends today, and `worked` is in milliseconds for the last 7 days. */
export type Stats = { days: string[]; projects: Record<string, { done: number; perDay: number[]; worked: number; /** When a task or a chat there was last active, or empty. */ last: string }> }
/**
 * The code of each project and what the AI used for it. Every list has one number for each of `days`, which ends today.
 * `cost` is in US dollars, `read` and `written` are tokens, and `unpriced` are the tokens that are not in the cost.
 * `code` is nothing when the folder could not be read, and has no changes when the folder does not use Git.
 */
export type Activity = { days: string[]; projects: Record<string, {
  prompts: number[]; cost: number[]; read: number[]; written: number[]; unpriced: number[]
  code: null | { lines: number; files: number; added?: number[]; removed?: number[]; dirty?: { added: number; removed: number } }
}> }
export type ChangedFile = { path: string; status: 'added' | 'changed' | 'removed'; added: number; removed: number; binary?: boolean; lines: { kind: 'same' | 'added' | 'removed' | 'gap'; line: number; old?: number; text: string }[]; /** The AIs that edited it. Nothing when that is not known. */ by?: Provider[] }

export async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => {
    throw new Error('Orkovo is not running. Close and open the Orkovo app.')
  })
  const answer = await response.json().catch(() => ({ error: 'Orkovo gave an answer this page could not read.' }))
  if (!response.ok) throw new Error(answer.error)
  return answer
}

/** Reads something the page needs besides the state. `stamp` reads it again when it changes. */
export function useRead<T>(path: string, stamp: unknown = '') {
  const [data, setData] = useState<T>()
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true
    if (path)
      request<T>('GET', path)
        .then((next) => current && (setData(next), setError('')))
        .catch((problem: Error) => current && setError(problem.message))
    return () => void (current = false)
  }, [path, stamp])
  return { data, error }
}

export const sidesOf = (project: Project) => (project.both ? SIDES : [project.space])
/** Whose Claude plan does its work. */
export const payerOf = (project: Project): SpaceId => (project.both && project.pays) || project.space
export const viewsOf = (project: Project): View[] => (project.both ? [...SIDES, 'both'] : [project.space])
/** The AI accounts a project works with: those of the side whose settings count, but Claude of whoever pays. */
export const aiFor = (state: State, project: Project) => ({ ...state.spaces[project.space].ai, claude: state.spaces[payerOf(project)].ai.claude })

export const stepsOf = (factory: Factory, work: Work = 'code') => (work === 'code' ? factory.steps : factory.works[work])

const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max', 'ultra']
/** What a model can do, from low to high. Without a model: what the main one can, or else what any of them can. */
export function effortsOf({ options, spaces }: State, space: SpaceId, provider: Provider, model: string) {
  const models = spaces[space].ai[provider].models ?? []
  const own = models.find((item) => (model ? item.id === model : item.main))?.efforts ?? (model ? [] : models.flatMap((item) => item.efforts))
  return EFFORTS.filter((name) => (provider === 'claude' || !own.length ? options.efforts : own).includes(name))
}
/** A step the way it runs: by the default AI when nobody was chosen, and with an effort that one has. The server does the same. */
export function asRun(state: State, space: SpaceId, step: Step, first = state.spaces[space].provider): Step {
  const provider = step.provider ?? first
  const can = effortsOf(state, space, provider, step.model)
  const effort = can.includes(step.effort) ? step.effort : (can.find((name) => EFFORTS.indexOf(name) > EFFORTS.indexOf(step.effort)) ?? can.at(-1)!)
  return { ...step, provider, effort, ask: step.ask === provider ? undefined : step.ask }
}

/** A task gets its steps when it starts. Until then it will follow what its project's factory says now. */
export const withSteps = <T extends Task>(state: State, task: T): T => {
  const project = state.projects.find((item) => item.id === task.projectId)
  if (!project) return task
  const [steps, first] = task.steps.length ? [task.steps, 'claude' as const] : [stepsOf(project.factory, task.work)]
  return { ...task, steps: steps.map((step) => asRun(state, project.space, step, first)) }
}

export const artifactsOf = (state: State, project: Project) => state.artifacts.items.filter((item) => project.artifacts.includes(item.url))

/** The Claude account of a side: '' is the one that Claude Code uses on this computer. */
export const accountOf = (state: State, space: SpaceId) => state.spaces[space].account

type Store = {
  state: State; view: View; setView: (view: View) => void
  /** The side whose settings a page shows. In Combined it is that of the folder that is open, or else of the first one. */ space: SpaceId
  refresh: () => Promise<void>
  /** The Chats page says which project its open chat is in. */ setChatProject: (id: string) => void
}
export const StoreContext = createContext<Store | null>(null)

export function useStore() {
  const store = useContext(StoreContext)!
  const { state, view, space, refresh } = store
  const projects = state.projects.filter((project) => viewsOf(project).includes(view))
  const ids = new Set(projects.map((project) => project.id))
  const ours = <T extends { space: SpaceId }>(list: T[]) => list.filter((item) => item.space === space)
  return {
    ...store,
    /** Every project of this view. */
    projects,
    tags: [...new Set(projects.flatMap((project) => project.tags))].sort((a, b) => a.localeCompare(b)),
    /** Of the side in `space`. */
    standards: ours(state.standards),
    designs: ours(state.designs),
    // A server from before there were agents sends none. The page can be newer than the server.
    agents: ours(state.agents ?? []),
    tasks: state.tasks.filter((task) => task.kind === 'task' && ids.has(task.projectId)).map((task) => withSteps(state, task)),
    projectName: (id: string) => state.projects.find((project) => project.id === id)?.name ?? '',
    /** Sends a change, shows any error, and updates the page. Gives undefined if it failed. */
    send: async <T,>(method: string, path: string, body?: unknown): Promise<T | undefined> => {
      try {
        const answer = await request<T>(method, path, body)
        await refresh()
        return answer
      } catch (error) {
        toast.error((error as Error).message)
      }
    },
  }
}

export const go = (path: string) => (location.hash = path)
