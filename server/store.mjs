// Everything Orkovo remembers lives in one SQLite file: settings, projects, tasks and their history.
import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { SPACES, file, makeHome } from './home.mjs'

makeHome()
fs.closeSync(fs.openSync(file('orkovo.db'), 'a', 0o600))
const db = new DatabaseSync(file('orkovo.db'))
db.exec(`
  PRAGMA busy_timeout = 3000; -- first, so the next line waits too when two programs start at once
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS saved (name TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
  CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL, status TEXT NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, data TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS tasks_by_status ON tasks (status, updated_at);
  CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY, task_id TEXT NOT NULL, run_id TEXT NOT NULL, at TEXT NOT NULL, text TEXT NOT NULL) STRICT;
  CREATE INDEX IF NOT EXISTS history_by_run ON history (run_id, id);
  CREATE TABLE IF NOT EXISTS changes (task_id TEXT PRIMARY KEY, data TEXT NOT NULL) STRICT;
  PRAGMA user_version = 1;
`)

const sql = {
  load: db.prepare('SELECT value FROM saved WHERE name = ?'),
  save: db.prepare('INSERT INTO saved VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value'),
  task: db.prepare('SELECT data FROM tasks WHERE id = ?'),
  saveTask: db.prepare(`INSERT INTO tasks VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE
    SET project_id = excluded.project_id, status = excluded.status, updated_at = excluded.updated_at, data = excluded.data`),
  active: db.prepare("SELECT data FROM tasks WHERE status = 'active' ORDER BY created_at, rowid"),
  open: db.prepare("SELECT data FROM tasks WHERE status NOT IN ('done', 'dismissed') ORDER BY created_at, rowid"),
  // shortcut: the page shows the 200 newest finished tasks, add paging when someone needs older ones
  ofProject: db.prepare('SELECT data FROM tasks WHERE project_id = ?'),
  newest: db.prepare('SELECT data FROM tasks WHERE status = ? ORDER BY updated_at DESC LIMIT 200'),
  log: db.prepare('INSERT INTO history (task_id, run_id, at, text) VALUES (?, ?, ?, ?)'),
  readLog: db.prepare('SELECT at, text FROM (SELECT id, at, text FROM history WHERE run_id = ? ORDER BY id DESC LIMIT 300) ORDER BY id'),
  changes: db.prepare('SELECT data FROM changes WHERE task_id = ?'),
  saveChanges: db.prepare('INSERT INTO changes VALUES (?, ?) ON CONFLICT (task_id) DO UPDATE SET data = excluded.data'),
  remove: ['tasks WHERE id', 'history WHERE task_id', 'changes WHERE task_id'].map((from) => db.prepare(`DELETE FROM ${from} = ?`)),
  forgetChanges: db.prepare('DELETE FROM changes WHERE task_id = ?'),
}

export const newId = () => randomUUID().slice(0, 8)
export const load = (name, fallback) => JSON.parse(sql.load.get(name)?.value ?? 'null') ?? fallback
export const save = (name, value) => void sql.save.run(name, JSON.stringify(value))

const parse = (row) => JSON.parse(row.data)
export const getTask = (id) => (sql.task.get(id) ? parse(sql.task.get(id)) : undefined)
export const saveTask = (task) => void sql.saveTask.run(task.id, task.projectId, task.status, task.createdAt, task.updatedAt, JSON.stringify(task))
export const activeTasks = () => sql.active.all().map(parse)
/** Neither finished nor dismissed, the oldest first. */
export const openTasks = () => sql.open.all().map(parse)
export const listTasks = () => [...sql.open.all(), ...sql.newest.all('done'), ...sql.newest.all('dismissed')].map(parse)
export const tasksOf = (projectId) => sql.ofProject.all(projectId).map(parse)
export function removeTask(id) {
  for (const statement of sql.remove) statement.run(id)
}
export const addLog = (taskId, runId, text) => void sql.log.run(taskId, runId, new Date().toISOString(), text)
export const readLog = (runId) => sql.readLog.all(runId)
export const savedChanges = (taskId) => (sql.changes.get(taskId) ? parse(sql.changes.get(taskId)) : null)
export const saveChanges = (taskId, files) => void (files ? sql.saveChanges.run(taskId, JSON.stringify(files)) : sql.forgetChanges.run(taskId))

// ---- settings --------------------------------------------------------------
export const KINDS = ['plan', 'build', 'review', 'security', 'test', 'docs', 'ship', 'own']
export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max']
export const MODELS = ['', 'haiku', 'sonnet', 'opus', 'fable']
export const PERMISSIONS = ['manual', 'acceptEdits', 'auto']
export const LEVELS = ['none', 'look', 'change']

const step = (id, kind, name, about, effort, back = '') => ({ id, kind, name, about, agent: '', model: '', effort, back, max: 3, must: '' })
const FIRST_STEPS = [
  step('plan', 'plan', 'Plan', 'Reads the code, writes the plan and draws the flow', 'xhigh'),
  step('build', 'build', 'Build', 'Makes the changes, split between subagents', 'high'),
  step('review', 'review', 'Review', 'Looks for bugs and missing parts', 'xhigh', 'build'),
  step('test', 'test', 'Test', 'Runs your tests and checks it works', 'high', 'build'),
  step('ship', 'ship', 'Ship', 'Asks you, then commits or opens a pull request', 'medium'),
]
// Steps the page offers under "Add a step".
export const MORE_STEPS = [
  ...FIRST_STEPS,
  step('second', 'review', 'Second review', 'A fresh pair of eyes reads the changes again', 'high', 'build'),
  step('security', 'security', 'Security check', 'Looks for ways in and leaked passwords', 'max', 'build'),
  step('docs', 'docs', 'Write the docs', 'Updates the README and the notes', 'medium'),
]
const FACTORY = { steps: FIRST_STEPS, maxSubagents: 3, worktrees: false, approvePlan: true, permissions: 'auto' }
const START = {
  obsidian: { on: false, vault: '', savePlans: true },
  claudeAi: true,
  projects: [],
}
export function getConfig() {
  // Until 0.1.8 there was one factory for all projects, so both sides start with that one.
  const { factory = FACTORY, relatedStart = 'look', ...config } = { ...structuredClone(START), ...load('config', {}) }
  config.spaces ??= Object.fromEntries(SPACES.map((space) => [space, structuredClone({ factory, relatedStart, ownAccount: false })]))
  for (const space of SPACES) config.spaces[space].askToStart ??= true
  for (const project of config.projects) project.space ??= project.tags.some((tag) => /^personal$/i.test(tag)) ? 'personal' : 'work'
  return config
}
/** The Claude account that a side works with. */
// What belongs to the whole computer has no side, and uses the account Claude Code is signed in with.
export const accountOf = (config, space) => (config.spaces[space]?.ownAccount ? space : '')
export const accountsInUse = (config) => [...new Set(SPACES.map((space) => accountOf(config, space)))]

const shared = (a, b) => a.tags.filter((tag) => b.tags.includes(tag) && !a.tagsOff?.includes(tag) && !b.tagsOff?.includes(tag))
// Between Work and Personal nothing is open until the person says so.
export const firstLevel = (config, from, to) => (from.space === to.space ? config.spaces[from.space].relatedStart : 'none')
// Works out who is related to whom. A permission ends with the relation, so a tag added later can't bring it back.
export function saveConfig(config) {
  for (const from of config.projects) {
    const before = from.links ?? {}
    from.links = {}
    for (const to of config.projects) {
      const tags = to === from ? [] : shared(from, to)
      const old = before[to.id]
      if (tags.length || old?.hand) from.links[to.id] = { level: firstLevel(config, from, to), ask: true, hand: false, ...old, tags }
    }
  }
  save('config', config)
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
// A project follows the factory of its side, Work or Personal, until it sets its own value. A step is overridden whole.
export function factoryFor(config, project) {
  const { factory } = config.spaces[project.space]
  const { steps: own = {}, order, ...limits } = project.overrides ?? {}
  const all = new Map(factory.steps.map((item) => [item.id, item]))
  const ids = order ?? [...all.keys()]
  for (const item of Object.values(own)) all.set(item.id, item)
  const steps = ids.filter((id) => all.has(id)).map((id) => all.get(id))
  // The step it went back to may have been removed since.
  const back = steps.map((item, at) => (steps.slice(0, at).some((other) => other.id === item.back) ? item : { ...item, back: '' }))
  return { ...factory, ...limits, steps: back.length ? back : factory.steps }
}

// Saves only what differs from the factory of its side, so the rest keeps following it. null means "follow it again".
export function overrideFactory(factory, current = {}, patch) {
  const { steps, ...limits } = patch
  const next = { ...current, ...limits }
  for (const key of Object.keys(next)) if (next[key] === null) delete next[key]
  if (steps !== undefined) {
    const base = factory.steps
    const own = (steps ?? []).filter((item) => !same(item, base.find((other) => other.id === item.id)))
    delete next.steps
    delete next.order
    if (own.length) next.steps = Object.fromEntries(own.map((item) => [item.id, item]))
    if (steps && !same(steps.map((item) => item.id), base.map((item) => item.id))) next.order = steps.map((item) => item.id)
  }
  return next
}

const oneOf = (value, allowed, label) => {
  if (!allowed.includes(value)) throw new Error(`${label} must be one of: ${allowed.filter(Boolean).join(', ')}`)
  return value
}
const within = (value, low, high) => Math.min(high, Math.max(low, Math.round(Number(value)) || low))
export const line = (value, length) => String(value ?? '').trim().slice(0, length)
export const cleanTags = (tags) => [...new Set((Array.isArray(tags) ? tags : []).map((tag) => line(tag, 40)).filter(Boolean))].slice(0, 20)

function cleanSteps(input) {
  if (!Array.isArray(input) || !input.length || input.length > 15) throw new Error('A factory needs between 1 and 15 steps.')
  const seen = []
  return input.map((item) => {
    if (!/^[\w-]{1,40}$/.test(item?.id ?? '') || seen.includes(item.id)) throw new Error('Two steps have the same id.')
    const kind = oneOf(item.kind, KINDS, 'Step')
    const clean = {
      id: item.id, kind, name: line(item.name, 60) || 'Step', about: line(item.about, 2000),
      // An agent name becomes a command argument, so it can't start with a dash.
      agent: /^(?!-)[\w:.\- ]{0,120}$/.test(item.agent ?? '') ? (item.agent ?? '') : '',
      model: oneOf(item.model ?? '', MODELS, 'Model'), effort: oneOf(item.effort, EFFORTS, 'Effort'),
      // Work can only go back to a step that comes before this one.
      back: seen.includes(item.back) ? item.back : '',
      max: within(item.max, 2, 9), must: line(item.must, 300),
    }
    seen.push(item.id)
    return clean
  })
}

// Checks settings that arrive from the browser. Only known keys get through.
export function cleanFactory(input, forProject = false) {
  const checks = {
    steps: cleanSteps,
    maxSubagents: (value) => within(value, 1, 20),
    worktrees: Boolean,
    approvePlan: Boolean,
    permissions: (value) => oneOf(value, PERMISSIONS, 'Permissions'),
  }
  const out = {}
  for (const [key, check] of Object.entries(checks))
    if (input[key] !== undefined) out[key] = input[key] === null && forProject ? null : check(input[key])
  return out
}
