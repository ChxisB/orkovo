import { createContext, useContext, useEffect, useState } from 'react'
import { toast } from 'sonner'

export type Step = { id: string; kind: string; name: string; about: string; agent: string; model: string; effort: string; back: string; max: number; must: string }
export type Permissions = 'manual' | 'acceptEdits' | 'auto'
export type Factory = { steps: Step[]; maxSubagents: number; worktrees: boolean; approvePlan: boolean; permissions: Permissions }
export type Level = 'none' | 'look' | 'change'
export type Link = { level: Level; ask: boolean; hand: boolean; tags: string[] }
export type Project = {
  id: string; name: string; path: string; tags: string[]; tagsOff: string[]
  overrides: { steps?: Record<string, unknown>; order?: string[]; maxSubagents?: number; worktrees?: boolean }
  /** Kinds of standards that do not count here. */ standardsOff?: string[]; design?: string
  /** Links to claude.ai. */ artifacts: string[]
  links: Record<string, Link>; notes: string; factory: Factory; busy: number; filesAt: number; missing: boolean
}

export type Question = { kind: 'claude' | 'plan' | 'ship' | 'problem' | 'permission' | 'other'; text: string; options: string[]; detail?: string }
export type Run = {
  id: string; step: string; kind: string; round: number; title: string
  status: 'queued' | 'running' | 'waiting' | 'done' | 'stopped' | 'failed'
  answers: { question: string; answer: string; at: string }[]
  worked: number; waited: number; since: string | null; askedAt: string | null; startedAt: string | null; endedAt: string | null
  summary: string; error: string; found?: string; denied?: string[]; question: Question | null; needs?: string[]
  projectId?: string; childId?: string; sessionId?: string; activity: string
}
export type MapNode = { id: string; lane: string; label: string; detail?: string; file?: string; line?: number; code?: string; plannedCode?: string; change: 'same' | 'added' | 'changed' | 'removed' }
export type FlowMap = { lanes: string[]; nodes: MapNode[]; edges: { from: string; to: string; label?: string; change?: string }[] }
export type Task = {
  id: string; projectId: string; kind: 'task' | 'map'; title: string; artifacts: { slug: string; title: string; url: string }[]; related?: string[]
  status: 'upcoming' | 'active' | 'stopped' | 'failed' | 'done'; step: string; steps: Step[]; round: number; loops: Record<string, number>
  heldBy: string; worktree?: { root: string; path: string; branch: string } | null; branch: string; note?: string
  createdAt: string; updatedAt: string; startedAt: string | null; doneAt: string | null; hasMap: boolean; hasPlan: boolean; runs: Run[]
}
export type FullTask = Task & { details: string; plan: string; map: FlowMap | null }

/** A chat with Claude, wherever it was started. `open`: open in another program, where Claude does nothing now. */
export type ChatState = 'ask' | 'work' | 'open' | 'done' | 'stop'
export type Chat = { id: string; title: string; projectId: string; project: string; where: string; state: ChatState; at: string; task?: { id: string; title: string } }
export type ChatItem =
  | { kind: 'me'; at: string; text: string; files?: string[]; read?: boolean }
  | { kind: 'claude'; at: string; text: string }
  | { kind: 'note'; text: string; bad?: boolean }
  | { kind: 'steps'; at: string; text: string; list: { text: string; failed?: boolean }[]; changes: { file: string; lines: { text: string; line?: number; kind?: 'same' | 'added' | 'removed' | 'gap' }[] }[] }
export type ChatQuestion = { id: string; kind: string; text: string; about?: string; detail?: string; change?: { file: string; before: string; after: string }; options: { label: string; about?: string }[]; many?: boolean }
/** `text` is what Claude is writing now. `waiting` are messages it has not read, and never will when they are `lost`. */
export type OpenChat = Chat & {
  version: string; from: number; items: ChatItem[]; doing: string; text: string; question: ChatQuestion | null
  waiting: { text: string; files?: string[]; lost?: boolean }[]; problem: string
}

export type Schedule = { id: string; title: string; kind: 'remind' | 'task'; projectId: string; on: boolean; repeat: boolean; days?: number[]; time?: string; at?: string; next: string | null; last?: string | null }
export type CloudSchedule = { id: string; title: string; days?: number[]; time?: string; next: string | null; on: boolean }
export type Artifact = { slug: string; title: string; url: string; type?: string; mine?: boolean; updatedAt?: string; folder?: string; preview: { w: number; h: number } | null }

/** A rule. `readBy` is a tag, or empty when every project reads it. `from` is a file name, or empty when it was added by hand. */
export type Standard = { id: string; rule: string; why: string; kind: string; tags: string[]; readBy: string; from: string }
/** Text and background colours that go together, with how much they stand out (WCAG contrast). */
export type Pair = { text: string; background: string; use: string; ink: string; back: string; ratio: number }
export type DesignPart = { name: string; about: string; look: 'button' | 'field' | 'badge' | 'card' | 'message' | 'other'; sample: string; background: string; text: string; border: string; corner: number }
export type DesignParts = {
  colours: { name: string; value: string; use: string }[]; fonts: { name: string; use: string; weight: number }[]; sizes: { name: string; px: number }[]
  spacing: number[]; corners: { name: string; px: number }[]; components: DesignPart[]; rules: string[]; pairs: Pair[]
}
export type Design = DesignParts & { id: string; name: string; source: 'files' | 'claude.ai'; files?: string[]; url?: string; at: string }

export type State = {
  version: string; home: string; startAtLogin: boolean | null
  options: { steps: Step[]; models: string[]; efforts: string[] }
  factory: Factory; relatedStart: 'none' | 'look'; agents: string[]
  claude: { installed: boolean; signedIn: boolean; plan: string }; claudeAi: boolean
  obsidian: { on: boolean; vault: string; savePlans: boolean; vaults: { name: string; path: string }[] }
  projects: Project[]; tasks: Task[]; schedules: Schedule[]
  standards: Standard[]; standardKinds: string[]; designs: Design[]; designsSynced: string | null
  cloud: { syncedAt: string | null; items: CloudSchedule[] }
  artifacts: { scannedAt: string | null; items: Artifact[]; syncing: { done: number; total: number } | null }
  machine: { memory: { total: number; free: number }; disk: { total: number; free: number }; room: number; worktrees: number }
  storage: Storage; trashName: string // empty where cleaning up does not work
}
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
export type ChangedFile = { path: string; status: 'added' | 'changed' | 'removed'; added: number; removed: number; binary?: boolean; lines: { kind: 'same' | 'added' | 'removed' | 'gap'; line: number; text: string }[] }

export async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => {
    throw new Error('Orkovo is not running. Run /orkovo:dashboard in Claude.')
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

/** A task gets its steps when it starts. Until then it will follow what its project's factory says now. */
export const withSteps = <T extends Task>(state: State, task: T): T => (task.steps.length ? task : { ...task, steps: state.projects.find((project) => project.id === task.projectId)?.factory.steps ?? [] })

export const artifactsOf = (state: State, project: Project) => state.artifacts.items.filter((item) => project.artifacts.includes(item.url))

type Store = { state: State; tag: string; setTag: (tag: string) => void; refresh: () => Promise<void> }
export const StoreContext = createContext<Store | null>(null)

export function useStore() {
  const store = useContext(StoreContext)!
  const { state, tag, refresh } = store
  const projects = tag ? state.projects.filter((project) => project.tags.includes(tag)) : state.projects
  const ids = new Set(projects.map((project) => project.id))
  return {
    ...store,
    projects,
    tags: [...new Set(state.projects.flatMap((project) => project.tags))].sort((a, b) => a.localeCompare(b)),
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
