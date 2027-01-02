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
  -- Rows are never deleted, so a number stays with its task or chat and is never given again.
  CREATE TABLE IF NOT EXISTS refs (kind TEXT NOT NULL, number INTEGER NOT NULL, id TEXT NOT NULL UNIQUE, PRIMARY KEY (kind, number)) STRICT;
  PRAGMA user_version = 1;
`)

// A run that did something, not one that only answered.
const WORKED = "run.value ->> '$.status' = 'done' AND run.value ->> '$.answered' IS NULL"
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
  // For the numbers. SQLite reads the JSON, because a task can be big. One that only got an answer was never work.
  // A question about a finished task gives it a new doneAt. Then the day is the last one on which work ran, or the person
  // said what to do with it.
  finished: db.prepare(`SELECT project_id AS project, iif(data ->> '$.answered',
      (SELECT nullif(max(max(ifnull(run.value ->> '$.endedAt', ''), ifnull(run.value ->> '$.answers[#-1].at', ''))), '')
        FROM json_each(tasks.data, '$.runs') AS run WHERE ${WORKED}),
      data ->> '$.doneAt') AS at
    FROM tasks WHERE status = 'done' AND data ->> '$.kind' = 'task'
      AND EXISTS (SELECT 1 FROM json_each(tasks.data, '$.runs') AS run WHERE ${WORKED})`),
  // A run can't end after its task was last saved, so older tasks are not opened.
  worked: db.prepare(`SELECT project_id AS project, total(run.value ->> '$.worked') AS worked
    FROM tasks, json_each(tasks.data, '$.runs') AS run
    WHERE updated_at >= ?1 AND run.value ->> '$.endedAt' >= ?1 GROUP BY project_id`),
  touched: db.prepare("SELECT project_id AS project, max(updated_at) AS at FROM tasks WHERE data ->> '$.kind' = 'task' GROUP BY project_id"),
  log: db.prepare('INSERT INTO history (task_id, run_id, at, text) VALUES (?, ?, ?, ?)'),
  readLog: db.prepare('SELECT at, text FROM (SELECT id, at, text FROM history WHERE run_id = ? ORDER BY id DESC LIMIT 300) ORDER BY id'),
  changes: db.prepare('SELECT data FROM changes WHERE task_id = ?'),
  saveChanges: db.prepare('INSERT INTO changes VALUES (?, ?) ON CONFLICT (task_id) DO UPDATE SET data = excluded.data'),
  remove: ['tasks WHERE id', 'history WHERE task_id', 'changes WHERE task_id'].map((from) => db.prepare(`DELETE FROM ${from} = ?`)),
  forgetChanges: db.prepare('DELETE FROM changes WHERE task_id = ?'),
  refs: db.prepare('SELECT kind, number, id FROM refs'),
  giveRef: db.prepare('INSERT INTO refs SELECT ?1, coalesce(max(number), 0) + 1, ?2 FROM refs WHERE kind = ?1 RETURNING number'),
  unnumbered: db.prepare('SELECT id FROM tasks WHERE id NOT IN (SELECT id FROM refs) ORDER BY created_at, rowid'),
}

export const newId = () => randomUUID().slice(0, 8)
export const load = (name, fallback) => JSON.parse(sql.load.get(name)?.value ?? 'null') ?? fallback
export const save = (name, value) => void sql.save.run(name, JSON.stringify(value))

const parse = (row) => JSON.parse(row.data)
export const getTask = (id) => (sql.task.get(id) ? parse(sql.task.get(id)) : undefined)
// The page and the chats list ask for all tasks again and again, and reading them all takes power. So they are kept until one
// changes. Only this process writes tasks. Callers must not change what they get, unless they save it right after.
let listed = null
// Old tasks that were looked up by their reference. They stay in the list, so the page can open them.
const shown = new Set()
export function saveTask(task) {
  listed = null
  sql.saveTask.run(task.id, task.projectId, task.status, task.createdAt, task.updatedAt, JSON.stringify(task))
  giveRefs('T', [task.id])
}
export const activeTasks = () => sql.active.all().map(parse)
/** Neither finished nor dismissed, the oldest first. */
export const openTasks = () => sql.open.all().map(parse)
export function listTasks() {
  if (listed) return listed
  listed = [...sql.open.all(), ...sql.newest.all('done'), ...sql.newest.all('dismissed')].map(parse)
  const have = new Set(listed.map((task) => task.id))
  for (const id of shown) {
    const task = !have.has(id) && getTask(id)
    if (task) listed.push(task)
  }
  return listed
}
/** Has the list take this task along from now on, however old it is. False when there is no such task. */
export function showTask(id) {
  if (!sql.task.get(id)) return false
  if (!listTasks().some((task) => task.id === id)) {
    shown.add(id)
    listed = null
  }
  return true
}
export const tasksOf = (projectId) => sql.ofProject.all(projectId).map(parse)
/** Every finished piece of work there ever was: its project, and when it was done. */
export const finishedTasks = () => sql.finished.all()
/** How long the AI worked for each project, in the runs that ended since then. */
export const workedSince = (since) => sql.worked.all(since)
/** When a task of each project was last changed, also one the page no longer gets. */
export const lastTouched = () => sql.touched.all()
export function removeTask(id) {
  listed = null
  for (const statement of sql.remove) statement.run(id)
}
export const addLog = (taskId, runId, text) => void sql.log.run(taskId, runId, new Date().toISOString(), text)
export const readLog = (runId) => sql.readLog.all(runId)
export const savedChanges = (taskId) => (sql.changes.get(taskId) ? parse(sql.changes.get(taskId)) : null)
export const saveChanges = (taskId, files) => void (files ? sql.saveChanges.run(taskId, JSON.stringify(files)) : sql.forgetChanges.run(taskId))

// ---- references --------------------------------------------------------------
// The short names that the person types: T-42 for a task, C-17 for a chat.
const refs = new Map(sql.refs.all().map(({ kind, number, id }) => [id, `${kind}-${number}`])) // kept, as they are asked for all the time
const ids = new Map([...refs].map(([id, ref]) => [ref, id]))
export const refOf = (id) => refs.get(id)
export const idOf = (ref) => ids.get(ref)
/** The highest number of each kind, 0 while there is none. */
export function lastRefs() {
  const last = { T: 0, C: 0 }
  for (const ref of ids.keys()) {
    const [kind, number] = ref.split('-')
    last[kind] = Math.max(last[kind], Number(number))
  }
  return last
}
/** Gives each of these that has no number yet the next one, in the order of the list. */
export function giveRefs(kind, list) {
  const fresh = list.filter((id) => !refs.has(id))
  if (!fresh.length) return
  const given = []
  db.exec('BEGIN IMMEDIATE')
  try {
    for (const id of fresh) given.push([id, `${kind}-${sql.giveRef.get(kind, id).number}`])
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  // Only once they are saved, so memory never names a number that was rolled back.
  for (const [id, ref] of given) {
    refs.set(id, ref)
    ids.set(ref, id)
  }
}
giveRefs('T', sql.unnumbered.all().map((row) => row.id)) // the tasks from before there were numbers

// ---- settings --------------------------------------------------------------
export const KINDS = ['plan', 'build', 'review', 'security', 'test', 'docs', 'ship', 'own']
export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max']
const ALL_EFFORTS = [...EFFORTS, 'ultra']
/** The effort someone chose, or else the next one up that this AI has, or else the most it has. */
export function nearest(effort, has = EFFORTS) {
  const can = ALL_EFFORTS.filter((name) => has.includes(name))
  return !can.length || can.includes(effort) ? effort : (can.find((name) => ALL_EFFORTS.indexOf(name) > ALL_EFFORTS.indexOf(effort)) ?? can.at(-1))
}
/** What a model can do. Without a model: what the main one can, or else what any of them can. */
export const effortsOf = (models, model) => models.find((item) => (model ? item.id === model : item.main))?.efforts ?? (model ? [] : models.flatMap((item) => item.efforts))
export const MODELS = ['', 'haiku', 'sonnet', 'opus', 'fable']
export const PERMISSIONS = ['manual', 'acceptEdits', 'auto']
export const LEVELS = ['none', 'look', 'change']
// Who can do a step or a chat. A step that names nobody is done by the one that its side, Work or Personal, starts with.
export const NAMES = { claude: 'Claude', openai: 'OpenAI', google: 'Google', opencode: 'OpenCode' }
export const PROVIDERS = Object.keys(NAMES)
export const SIDES = { work: 'Work', personal: 'Personal' }
// What a task can be about. Each has steps of its own.
export const WORKS = ['code', 'document', 'research', 'other']

// `who` is an agent that the person set up, and `agent` one of Claude Code. A step has one of them at most.
const step = (id, kind, name, about, effort, back = '') => ({ id, kind, name, about, agent: '', who: '', model: '', effort, back, max: 2, must: '' })
const SHIP_ABOUT = 'On Auto it opens, merges and releases the pull request once you agreed to the plan. Else it asks you first'
const FIRST_STEPS = [
  step('plan', 'plan', 'Plan', 'Reads the code, writes the plan and draws the flow', 'xhigh'),
  step('build', 'build', 'Build', 'Makes the changes, split between subagents', 'high'),
  step('review', 'review', 'Code review', 'Looks for bugs, missing parts and broken standards', 'xhigh', 'build'),
  step('security', 'security', 'Security', 'Looks for ways in, leaked passwords and unsafe packages', 'xhigh', 'build'),
  step('test', 'test', 'Test', 'Runs your tests and checks it works', 'high', 'build'),
  step('ship', 'ship', 'Ship', SHIP_ABOUT, 'medium'),
]
// Steps the page offers under "Add a step".
export const MORE_STEPS = [
  ...FIRST_STEPS,
  step('second', 'review', 'Second review', 'A fresh pair of eyes reads the changes again', 'high', 'build'),
  step('docs', 'docs', 'Write the docs', 'Updates the README and the notes', 'medium'),
]
// The first steps for work that is not code.
export const WORK_STEPS = {
  document: [
    step('outline', 'plan', 'Outline', 'Reads what is there and says what goes in it. You agree first', 'xhigh'),
    step('write', 'build', 'Write', 'Writes it in your project folder', 'high'),
    step('review', 'review', 'Review', 'Checks the facts against their sources, and how it reads', 'xhigh', 'write'),
    step('finish', 'ship', 'Finish', 'Asks you where to save it', 'medium'),
  ],
  research: [
    step('questions', 'plan', 'Questions', 'Says what to find out. You agree first', 'xhigh'),
    step('research', 'build', 'Research', 'Finds the answers and keeps every source', 'high'),
    step('check', 'review', 'Check', 'Opens every source and sees if it says so', 'xhigh', 'research'),
    step('report', 'build', 'Report', 'Writes the answer with its sources, in one file in the project folder', 'high'),
  ],
  other: [
    step('plan', 'plan', 'Plan', 'Says what it will do. You agree first', 'high'),
    step('do', 'build', 'Do', 'Does the work', 'high'),
    step('check', 'review', 'Check', 'Checks the result against what you asked', 'high', 'do'),
  ],
}
const FACTORY = { steps: FIRST_STEPS, maxSubagents: 1, worktrees: false, approvePlan: true, permissions: 'auto' }
// Each side has all of its own, also the Obsidian vault and whether claude.ai is used. Nothing here is for both.
const sideStart = () => ({ claudeAi: true, obsidian: { on: false, vault: '', savePlans: true } })
export function getConfig() {
  // Until 0.1.8 there was one factory for all projects, so both sides start with that one.
  const { factory = FACTORY, relatedStart = 'look', claudeAi = true, obsidian, ...config } = { projects: [], ...load('config', {}) }
  config.spaces ??= Object.fromEntries(SPACES.map((space) => [space, structuredClone({ factory, relatedStart })]))
  // Until 0.5.0 both sides could work with the account that is signed in on this computer. Now one of them has it:
  // the one that the other had moved away from, and Work when neither had. Neither side gets the computer's OpenCode:
  // each side has a folder of its own.
  config.computer ??= Object.fromEntries(PROVIDERS.map((provider) => {
    if (provider === 'opencode') return [provider, '']
    const own = SPACES.filter((space) => config.spaces[space]?.[{ claude: 'ownAccount', openai: 'ownOpenai' }[provider]])
    const free = SPACES.filter((space) => !own.includes(space))
    return [provider, provider === 'google' || free.length === 2 ? 'work' : (free[0] ?? '')]
  }))
  for (const space of SPACES) {
    const side = config.spaces[space]
    delete side.ownAccount
    delete side.ownOpenai
    // Up to 0.16.0 a side started with 3 subagents at once, and that was saved with it. Now it starts with 1, so that becomes 1, once.
    if (!config.oneAtOnce && side.factory.maxSubagents === 3) side.factory.maxSubagents = 1
    // The vault of before was for both. It goes to Work only.
    side.claudeAi ??= claudeAi
    side.obsidian ??= space === 'work' && obsidian ? obsidian : sideStart().obsidian
    config.spaces[space].provider ??= 'claude'
    config.spaces[space].factory.works = { ...structuredClone(WORK_STEPS), ...config.spaces[space].factory.works }
  }
  config.oneAtOnce = true
  for (const project of config.projects) {
    project.space ??= project.tags.some((tag) => /^personal$/i.test(tag)) ? 'personal' : 'work'
    config.spaces[project.space].ready = true // a side with projects needs no setup
  }
  // Until 0.3.0 a step that named nobody was Claude's. One with a model or an agent still is.
  for (const { steps, works = {} } of [...SPACES.map((space) => config.spaces[space].factory), ...config.projects.map((project) => project.overrides ?? {})])
    for (const step of [steps, ...Object.values(works).map((own) => own.steps ?? own)].flatMap((some) => Object.values(some ?? {}))) {
      if (!step.provider && (step.model || step.agent)) step.provider = 'claude'
      // Up to 0.26.1 a step started with 3 rounds, and that was saved with it. Now it starts with 2 (one loop), so that becomes 2, once.
      if (!config.oneLoop && step.max === 3) step.max = 2
      // Up to 0.27.1 Ship always asked, and its saved text says so. The AI is told that text too, so the old one goes.
      if (step.about === 'Asks you, then commits or opens a pull request') step.about = SHIP_ABOUT
    }
  config.oneLoop = true
  return config
}
/**
 * The account that a side works with: '' is the one the program is signed in with on this computer, which only one side
 * can have (config.computer). Any other is a folder with the side's name. The two sides never give the same answer.
 */
export const accountOf = (config, space, provider = 'claude') => (config.computer[provider] === space ? '' : space)
export const accountsInUse = (config, provider) => SPACES.map((space) => accountOf(config, space, provider))

// A project is on one side, `space`, whose settings it follows. With `both` it is on the other side too, and then `pays`
// says whose Claude plan does its work. The other AI stay with the side of the settings.
export const sidesOf = (project) => (project.both ? SPACES : [project.space])
export const payerOf = (project) => (project?.both && project.pays) || project?.space
export const accountFor = (config, project, provider = 'claude') => accountOf(config, provider === 'claude' ? payerOf(project) : project?.space, provider)

/** The tasks that came out of a task: those it added, and those asked for in the chat of one of its steps. */
export const cameFrom = (task, chats = load('chats', {})) => [
  ...(task.comments ?? []).flatMap((item) => item.tasks ?? []).map((one) => one.id),
  ...task.runs.flatMap((run) => chats[run.chat ?? run.sessionId]?.handed ?? []).map((one) => one.task),
]

/** What Orkovo notes about a chat, by its id. */
export const know = (id, more) => {
  const chats = load('chats', {})
  save('chats', { ...chats, [id]: { ...chats[id], ...more } })
}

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

// Until 0.5.0 a standard or a design system could be for both sides. Now each side has a copy of its own.
export function splitShared() {
  const copies = new Map() // a design system -> the copy of it for Personal
  for (const name of ['standards', 'designs']) {
    const items = load(name, [])
    if (items.every((item) => item.space)) continue
    save(name, items.flatMap((item) => {
      if (item.space) return [item]
      const copy = { ...item, id: newId(), space: 'personal' }
      if (name === 'designs') copies.set(item.id, copy.id)
      return [{ ...item, space: 'work' }, copy]
    }))
  }
  if (!copies.size) return
  const config = getConfig()
  for (const project of config.projects) if (project.space === 'personal' && copies.has(project.design)) project.design = copies.get(project.design)
  saveConfig(config)
}

// Steps that were saved before there was a `who` have none. That is the same as an empty one.
const noWho = (key, value) => (key === 'who' && !value ? undefined : value)
const same = (a, b) => JSON.stringify(a, noWho) === JSON.stringify(b, noWho)
/** The steps of a factory for one kind of work. */
export const stepsFor = (factory, work = 'code') => factory.works[work] ?? factory.steps

/**
 * The steps of Work for Personal. An AI, a model or an agent that Personal does not have stays behind: its default does that step.
 * The person's own agents belong to one side, so none of them goes along.
 */
export function copyFactory({ factory, provider: first }, to, ai, agents) {
  const copy = (steps) => steps.map(({ provider, ask, ...item }) => {
    const who = provider ?? first
    const has = Boolean(ai[who].signedIn)
    return {
      ...item,
      model: has && (who === 'claude' || ai[who].models?.some(({ id }) => id === item.model)) ? item.model : '',
      agent: has && agents.includes(item.agent) ? item.agent : '',
      who: '',
      ...(has && (provider || who !== to.provider) && { provider: who }),
      ...(ask && ai[ask].signedIn && ask !== (has ? who : to.provider) && { ask }),
    }
  })
  return { steps: copy(factory.steps), works: Object.fromEntries(Object.entries(factory.works).map(([work, steps]) => [work, copy(steps)])) }
}

// The steps of a side with those of a project over them. A step is overridden whole.
function mixSteps(base, { steps: own = {}, order } = {}) {
  const all = new Map(base.map((item) => [item.id, item]))
  const ids = order ?? [...all.keys()]
  for (const item of Object.values(own)) all.set(item.id, item)
  const steps = ids.filter((id) => all.has(id)).map((id) => all.get(id))
  // The step it went back to may have been removed since.
  const back = steps.map((item, at) => (steps.slice(0, at).some((other) => other.id === item.back) ? item : { ...item, back: '' }))
  return back.length ? back : base
}
function ownSteps(base, steps) {
  const own = steps.filter((item) => !same(item, base.find((other) => other.id === item.id)))
  const ids = steps.map((item) => item.id)
  return {
    ...(own.length && { steps: Object.fromEntries(own.map((item) => [item.id, item])) }),
    ...(!same(ids, base.map((item) => item.id)) && { order: ids }),
  }
}

// A project follows the factory of its side, Work or Personal, until it sets its own value.
export function factoryFor(config, project) {
  const { factory } = config.spaces[project.space]
  const { steps, order, works = {}, ...limits } = project.overrides ?? {}
  return {
    ...factory, ...limits, steps: mixSteps(factory.steps, { steps, order }),
    works: Object.fromEntries(Object.entries(factory.works).map(([work, base]) => [work, mixSteps(base, works[work])])),
  }
}

// Saves only what differs from the factory of its side, so the rest keeps following it. null means "follow it again".
export function overrideFactory(factory, current = {}, patch) {
  const { steps, works, ...limits } = patch
  const next = { ...current, ...limits }
  for (const key of Object.keys(next)) if (next[key] === null) delete next[key]
  if (steps !== undefined) {
    delete next.steps
    delete next.order
    Object.assign(next, steps && ownSteps(factory.steps, steps))
  }
  if (works) {
    next.works = { ...next.works }
    for (const [work, list] of Object.entries(works)) {
      next.works[work] = list ? ownSteps(factory.works[work], list) : {}
      if (!Object.keys(next.works[work]).length) delete next.works[work]
    }
    if (!Object.keys(next.works).length) delete next.works
  }
  return next
}

const oneOf = (value, allowed, label) => {
  if (!allowed.includes(value)) throw new Error(`${label} must be one of: ${allowed.filter(Boolean).join(', ')}`)
  return value
}
const within = (value, low, high) => Math.min(high, Math.max(low, Math.round(Number(value)) || low))
/** How many agents a task or a plan asks for, from 1 to 20. Undefined when it asks for no number. */
export const agentCount = (value) => (value === null || value === undefined || value === '' ? undefined : within(value, 1, 20))
/** The choice of Auto or Manual that a chat or a task made for itself. Undefined when it follows the setting. */
export const permissionsOf = (value) => (value === null || value === undefined || value === '' ? undefined : oneOf(value, PERMISSIONS, 'Permissions'))
/** The number that a plan of this project asks for. The person types its name, so only what was saved under it counts. */
export const planAgents = (project, group) => (group && Object.hasOwn(project.planAgents ?? {}, group) ? project.planAgents[group] : undefined)
export const line = (value, length) => String(value ?? '').trim().slice(0, length)
/** Whether an answer has all that its schema asks for. Then it counts, also when the run is flagged as an error. */
export function isWhole(output, schema) {
  const statuses = schema.properties?.status?.enum
  return Boolean(output) && typeof output === 'object' && !Array.isArray(output)
    && (schema.required ?? []).every((name) => output[name] !== undefined && output[name] !== null)
    && (!statuses || statuses.includes(output.status))
}
// JSON, also when cut off, an HTML page, an object written as text, or a bare code.
export const RAW = /[{[]\s*["{[]|<(!doctype|html|head|body)\b|\[object Object\]|^([a-z]+(_[a-z]+)+|\{\}|\[\])$/i
function serviceMessage(text) {
  // Only out of the error of a service, never out of an answer.
  if (!text.includes('"error"') || /"summary"\s*:/.test(text)) return ''
  try {
    return String(JSON.parse(text.match(/"message"\s*:\s*("(?:[^"\\]|\\.)*")/)[1]))
  } catch {
    return '' // none, or it was cut off
  }
}
/** An error as the person reads it: one plain line. What it was before goes to the log, unless it is only read again. */
export function plainError(name, raw, log = true) {
  const text = String(raw ?? '').trim()
  let plain = (RAW.test(text) ? serviceMessage(text) : text).split('\n').map((part) => part.trim()).find(Boolean)
  if (!plain || RAW.test(plain)) plain = `${name} stopped with an error. Try again.`
  plain = plain.slice(0, 300)
  if (log && plain !== text) console.error(new Date().toISOString(), `${name} reported:`, text.slice(0, 1000))
  return plain
}
export const cleanTags = (tags) => [...new Set((Array.isArray(tags) ? tags : []).map((tag) => line(tag, 40)).filter(Boolean))].slice(0, 20)

/** The other providers name their own models. The name becomes a command argument, so it can't start with a dash. */
export function cleanModel(name) {
  // Never emptied: the step would run with the default model, which can be one that costs money.
  if (!/^(?!-)[\w.\-:/@~]{0,200}$/.test(name ?? '')) throw new Error(`The model name “${line(name, 80)}” can't be used. Choose another one.`)
  return name ?? ''
}

function cleanSteps(input) {
  if (!Array.isArray(input) || !input.length || input.length > 15) throw new Error('A factory needs between 1 and 15 steps.')
  const seen = []
  return input.map((item) => {
    if (!/^[\w-]{1,40}$/.test(item?.id ?? '') || seen.includes(item.id)) throw new Error('Two steps have the same id.')
    const kind = oneOf(item.kind, KINDS, 'Step')
    // An agent of the person works with any AI, and takes the place of one of Claude Code.
    const who = /^[\w-]{1,40}$/.test(item.who ?? '') ? String(item.who) : ''
    const agent = who ? '' : item.agent
    // Without one it follows the default of its side. A model or an agent belongs to one of them.
    const provider = oneOf(item.provider ?? (item.model || agent ? 'claude' : ''), ['', ...PROVIDERS], 'Provider')
    const claude = provider === 'claude'
    // The AI of another company that this one may ask while it works.
    const ask = oneOf(item.ask ?? '', ['', ...PROVIDERS], 'Ask another AI')
    const clean = {
      id: item.id, kind, name: line(item.name, 60) || 'Step', about: line(item.about, 2000),
      // An agent name becomes a command argument, so it can't start with a dash.
      agent: claude && /^(?!-)[\w:.\- ]{0,120}$/.test(agent ?? '') ? (agent ?? '') : '',
      who,
      model: claude ? oneOf(item.model ?? '', MODELS, 'Model') : cleanModel(item.model),
      effort: oneOf(item.effort, ALL_EFFORTS, 'Effort'),
      // Work can only go back to a step that comes before this one.
      back: seen.includes(item.back) ? item.back : '',
      max: within(item.max, 1, 9), must: line(item.must, 300),
      ...(provider && { provider }),
      ...(ask && ask !== provider && { ask }),
    }
    seen.push(item.id)
    return clean
  })
}

// Checks settings that arrive from the browser. Only known keys get through.
export function cleanFactory(input, forProject = false) {
  const checks = {
    steps: cleanSteps,
    works: (value) => Object.fromEntries(Object.entries(value).filter(([work]) => work in WORK_STEPS).map(([work, steps]) => [work, steps === null && forProject ? null : cleanSteps(steps)])),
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
