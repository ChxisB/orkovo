// Moves tasks through the steps of the factory. A step can send the work back, so it is fixed and checked again.
// tick() looks at what is saved and does whatever comes next, so a restart loses nothing.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { HOME, SPACES, accountEnv, claudeDir, holds } from './home.mjs'
import { LOOK } from './claude.mjs'
import { chatFile } from './accounts.mjs'
import { WINDOWS, endAll, forTask, working } from './run.mjs'
import { NAMES, RAW, SIDES, accountFor, accountOf, activeTasks, addLog, agentCount, cameFrom, factoryFor, getConfig, WORKS, getTask, know, line, listTasks, load, newId, payerOf, permissionsOf, plainError, planAgents, refOf, removeTask, save, savedChanges, saveChanges, saveTask, sidesOf, stepsFor } from './store.mjs'
import { agentsIn, bringChat, bringMemory, git, hasChat, isRepo, passChat, repoRoot, sessionsFolder, skillsIn, userAgents } from './project.mjs'
import { agentsOf } from './agents.mjs'
import { changedFiles, snapshot } from './changes.mjs'
import { TOOL, artifactPath, artifactsFrom, linkArtifact, listArtifacts, remember } from './artifacts.mjs'
import { notesFolder, savePlanNote } from './machine.mjs'
import { ASKED, ASKS, CHECKED, TALK, askedFor, askedTasks, checkedText, cleanProblems, cleanResult, schemaFor, commentsText, promptFor, spotText, sums, talkText, titleKey, toldText } from './prompts.mjs'
import { dueInPlans } from './next.mjs'
import { standardsFor, standardsText } from './standards.mjs'
import { CLAUDE_AI, designFor, designText } from './designs.mjs'
import { createLive, liveDir } from './live.mjs'
import { phonesHere, startFiles } from './phones.mjs'
import { FILES, firstLine } from './transcript.mjs'
import { ALWAYS, alwaysOf, permissionOf } from './asks.mjs'
import { cleanChecks, miniOf, readTodo, removeTodo, tickTodo, todoPath, writeTodo } from './todos.mjs'
import { cloneInto, tmpDir, tmpDirs } from './tmp.mjs'

export const CHOICE = {
  build: 'Build it', leave: 'Leave the changes as they are', carryOn: 'Carry on anyway', fix: 'Fix these',
  allow: 'Yes', refuse: 'No', yes: 'Yes, do it', skip: 'No, skip it',
  good: 'Looks good, go ahead', keep: 'Keep it in the project folder', continue: 'Continue', stop: 'Stop here, keep the plan',
}
const isCode = (task) => (task.work ?? 'code') === 'code'
// What the person agrees to before the work starts.
const PLANNED = { code: 'The plan is ready. Should it be built?', document: 'The outline is ready. Should it be written?', research: 'These are the questions to answer. Should they be looked up?', other: 'The plan is ready. Should it be done like this?' }
const PLANNED_TO_SHIP = 'The plan is ready. Should it be built? On Auto it is also merged and released when all checks pass.'
// Code on Auto is merged and released without asking at Ship, once the person agreed to the plan.
const shipsItself = (task, factory) => isCode(task) && (task.permissions ?? factory.permissions) === 'auto'
const READ_ONLY = ['plan', 'review', 'security', 'map']
// A test of the project as it is changes no file, so it neither waits for the folder nor keeps others out of it.
const leavesFolder = (kind) => kind === 'try' || READ_ONLY.includes(kind)
// The steps that try out what was made, where the person can watch.
const triesOut = (task, { kind }) => kind === 'own' || kind === 'try' || kind === (isCode(task) ? 'test' : 'review')
// Whether this step may find that there is nothing to do but answer: at the start of what a person typed, and after a
// comment on finished work. What comes from a schedule, Jira, a plan or another project is always work.
const mayAnswer = (task, { kind }) => (task.asked ? kind === 'plan' || kind === 'build' : kind === 'plan' && !task.round && !task.scheduled && !task.jira && !task.group && !task.from)
const built = (task) => task.runs.some((run) => run.kind === 'build' && run.status === 'done' && !run.answered)
/** A plan that was kept without building it. The task is done, but nothing on its list is made. */
export const planKept = ({ runs = [], listRound = 0 }) => runs.some((run) => run.kind === 'plan' && run.round >= listRound && run.answers?.at(-1)?.answer === CHOICE.stop)
// Whether the person said yes to the plan. A part in a related project goes by the plan it came from.
const agreed = (task) => task?.runs.findLast((run) => run.kind === 'plan')?.answers.at(-1)?.answer === CHOICE.build || Boolean(task?.from && agreed(getTask(task.from.taskId)))
// The folder that the removed worktree of a task had, or empty. The project may be a folder inside a bigger repository.
export const goneWorktree = (task, project) => (!task.worktree && task.branch?.startsWith('orkovo/') ? path.resolve(HOME, 'worktrees', project.id, task.id, path.relative(repoRoot(project.path) || project.path, project.path)) : '')
const CARRY_ON = 'You were interrupted. Carry on from where you stopped and return the result.'
// What an AI that was stopped for the person is told when it goes on.
const ANSWERED = 'That was your answer to the person. Now carry on from where you stopped, take what was said into account, and return the result of this step.'
const GO_AHEAD = 'The person says to carry on. Carry on from where you stopped, take what was said into account, and return the result of this step.'
const UNSETTLED = 'The person did not answer your question yet, but wrote a comment. Do what it asks if that belongs to this step, such as changing the plan. Then return the whole result again, with your question if you still need the answer.'
const VIEW_CLOSED = 'The live view was closed meanwhile, so call plan_checks and open things again.'
const PAUSED = 'Paused. Carry on with the current plan?'
// A whole message that only says to go on. With anything more in it, it is read and answered.
const CONTINUE = /^\s*(?:(?:ok|okay|yes|please)\b[\s,.!]*)*(?:continue|carry on|go on|go ahead|resume|proceed)(?:\s+with)?(?:\s+the)?(?:\s+current)?(?:\s+(?:plan|build|work))?(?:[\s,]+please)?[\s.!]*$/i
// What an AI that only answers, and changes nothing, can not use.
const NO_CHANGES = ['Agent', 'Task', 'Workflow', 'AskUserQuestion', 'Edit', 'Write', 'NotebookEdit']
const TOO_LONG = 10 * 60_000
const UNANSWERED = 'Stopped before it answered.'
const sentence = (text) => line(text, 300).replace(/[^.!?]$/, '$&.')
export const REPLY = /(?:^|\n)\**Reply:\**\s*/i
const now = () => new Date().toISOString()
const since = (time) => (time ? Date.now() - new Date(time) : 0)
export const stepOf = (task, id = task.step) => task.steps.find((step) => step.id === id)
export const providerOf = (task, id) => stepOf(task, id)?.provider ?? 'claude'

// The sub-tasks of a plan are told apart by their names, so no two have the same one.
const piecesOf = (list) => (Array.isArray(list) ? list : []).reduce((done, item, at) => {
  const name = line(item?.title, 200) || `Part ${at + 1}`
  let title = name
  for (let n = 2; done.some((other) => other.title === title); n++) title = `${name} (${n})`
  const { checks, ...piece } = item ?? {}
  const boxes = cleanChecks(checks)
  return [...done, { ...piece, title, ...(boxes.length && { checks: boxes }) }]
}, [])

// The boxes of a run that are still open. Its piece is not done while there is one.
const unticked = (run) => (run.checks ?? []).filter((item) => !item.done)
const numbered = (run) => unticked(run).map((item) => `${run.checks.indexOf(item) + 1}. ${item.text}`).join('\n')

/** The agents that Claude Code has in files for a project: its own, and those of the account that does its work. Only their names. */
export const fileAgents = (config, project) => [...new Set([...agentsIn(path.join(project.path, '.claude/agents')), ...userAgents(accountFor(config, project))])]

/**
 * Who does a run: the step's own agent, else its agent of Claude Code, else the one the plan picked for the subtask.
 * `mine` are the person's agents of the project's side, and `files` those of Claude Code: none when another AI does it.
 * One of Claude Code is only a name, without an id. Undefined when there is nobody, or the one named is not there.
 */
function doerOf(step, run, mine, files) {
  const own = mine.find((item) => item.id === step.who)
  if (own) return own
  if (step.agent) return { id: '', name: step.agent }
  const pick = String(run.agent ?? '').trim()
  return mine.find((item) => item.name.toLowerCase() === pick.toLowerCase()) ?? (files.includes(pick) ? { id: '', name: pick } : undefined)
}

// The skills of an agent that are there. Those of the project come first, then those of a Claude folder: for Claude that of
// the account it runs with, as it looks nowhere else, and for the others that of the side.
function skillsFor(agent, config, project, provider) {
  if (!agent?.skills?.length) return []
  const known = [path.join(project.path, '.claude'), claudeDir(provider === 'claude' ? accountFor(config, project) : accountOf(config, project.space))].flatMap((dir) => skillsIn(path.join(dir, 'skills')))
  return agent.skills.flatMap((name) => known.find((item) => item.name === name) ?? [])
}

/**
 * The checklist of a task: the sub-tasks of its plan, how far each one is, who does it and how many comments are about it.
 * `mine` and `files` are the agents that could do it, as for a run.
 */
export function checklistOf({ subtasks = [], runs = [], comments = [], steps = [], status, listRound = 0 }, mine = [], files = []) {
  // A task from before the runs said which sub-task they do has only their names to go by.
  const old = !runs.some((run) => run.part)
  // A finished task ticks all of them, but not one that stopped at its plan.
  const all = status === 'done' && !planKept({ runs, listRound })
  const build = steps.find((step) => step.kind === 'build')
  const claudes = (build?.provider ?? 'claude') === 'claude'
  return subtasks.map(({ title, agent: pick, project }) => {
    const run = runs.findLast((item) => item.round >= listRound && (old ? item.kind === 'build' && item.title : item.part) === title)
    const state = all || run?.status === 'done' ? 'done' : !run || run.status === 'queued' ? 'todo' : { running: 'now', waiting: 'you' }[run.status] ?? run.status
    // Who did it, or else who would. Nobody is named for one that ran without an agent, or is done in another project.
    const none = state === 'done' || run?.sessionId || (run ? run.projectId : project)
    const by = run?.by ?? (!none && build ? doerOf(build, { agent: pick }, mine, claudes ? files : []) : undefined)
    return { title, state, comments: comments.filter((item) => item.part === title).length, ...(by && { agent: { id: by.id, name: by.name } }), ...(run?.checks && { checks: run.checks }) }
  })
}

// Related projects this task may use. The person can leave some of them out.
export function relatedTo(config, project, task = {}) {
  return Object.entries(project.links ?? {}).flatMap(([id, link]) => {
    const other = config.projects.find((item) => item.id === id)
    return other && link.level !== 'none' && (!task.related || task.related.includes(id)) ? [{ id, name: other.name, path: other.path, level: link.level, ask: link.ask }] : []
  })
}

// Claude Code reads C:\Users\ana as /c/Users/ana before it looks at its rules, so a rule must be written that way too.
export const rulePath = (dir, windows = WINDOWS) =>
  (windows ? dir.replaceAll('\\', '/').replace(/^([a-z]):/i, (_, drive) => `/${drive.toLowerCase()}`) : dir).replace(/[\\*?[\]{}()!]/g, '\\$&')

// What no run may see of Orkovo's own. The server reads the TODO files itself and hands a chat its brief.
// runs/*.diff are saved changes of all projects, from before each project had its own folder for them.
const ORKOVO_KEEPS = ['orkovo.db*', 'server.json', 'server.log', 'openai/**', 'waiting/**', 'briefs/**', 'todos/**', 'settings/**', 'runs/*.diff', 'opencode/**']
// Sign-ins and keys in the home folder.
const HOME_KEEPS = ['.ssh/**', '.aws/**', '.gnupg/**', '.kube/**', '.azure/**', '.config/gcloud/**', '.config/gh/**', 'Library/Keychains/**',
  '.docker/config.json', '.netrc', '.npmrc', '.git-credentials', '.claude.json', '.codex/auth.json', '.gemini/oauth_creds.json', '.local/share/opencode/auth.json', '.local/share/opencode/opencode.db*']

// Claude Code itself holds to these rules, for its own tools and for the shell commands it can read. Deny beats allow, and
// looking is allowed everywhere (LOOK), so whatever is private has to be named here.
// A changed project is only ever changed by a task of its own, so from here every other project is read-only at most.
export function fences(config, project, related) {
  // `end` goes on after the path is escaped, so a * in it stands for any text.
  const shut = (target, end = '') => ['Read', 'Edit'].map((tool) => `${tool}(/${rulePath(target)}${end})`)
  // The one Claude runs with here. For a folder on both sides that is the plan that pays.
  const account = accountFor(config, project)
  // Another project is more than its folder: Orkovo and Claude Code keep copies, chats and saved changes of it elsewhere.
  const others = closedTo(config, project, related).flatMap(({ id, path: dir, look, nested }) => {
    if (look) return nested ? [] : [`Edit(/${rulePath(dir)}/**)`]
    const folders = [...(nested ? [] : [dir]), ...['worktrees', 'chats', 'runs', 'tmp'].map((name) => path.join(HOME, name, id)), sessionsFolder(dir, account)]
    // Each copy that a task made has its chats in a folder of its own.
    return [...folders.flatMap((folder) => shut(folder, '/**')), ...shut(sessionsFolder(path.join(HOME, 'worktrees', id), account), '*/**')]
  })
  // Work and Personal share nothing. Claude Code also keeps what was typed, pasted and changed in all projects of an account.
  // So every folder an account can have is closed, used now or not, and only the chats in this side's own stay open.
  const own = path.resolve(claudeDir(account))
  const folders = new Set([...['', ...SPACES].map((name) => claudeDir(name)), path.join(os.homedir(), '.claude')].map((dir) => path.resolve(dir)))
  const accounts = [...folders].flatMap((dir) => ['.credentials.json', '.claude.json', 'history.jsonl', 'file-history/**', 'paste-cache/**', 'backups/**',
    ...(dir === own ? [] : ['projects/**'])].flatMap((end) => shut(dir, `/${end}`)))
  return [...ORKOVO_KEEPS.flatMap((end) => shut(HOME, `/${end}`)), ...HOME_KEEPS.flatMap((end) => shut(os.homedir(), `/${end}`)), ...accounts, ...others]
}
// The projects that this one must leave alone. Those with `look` can be read. A `nested` one, in this one or around it,
// shares its folder, so only what is kept of it elsewhere can be closed.
function closedTo(config, project, related) {
  // By id, as the project can come from another read of the config.
  return config.projects.filter((other) => other.id !== project.id).map((other) => ({
    id: other.id, path: other.path, look: related.some((item) => item.id === other.id),
    nested: holds(other.path, project.path) || holds(project.path, other.path),
  }))
}
/** The same fences for the other AI, as plain folders and files. */
export const forOthers = (config, project, related) => ({
  closed: [...closedTo(config, project, related).filter((other) => !other.nested), ...['orkovo.db', 'orkovo.db-wal', 'orkovo.db-shm', 'server.json'].map((name) => ({ path: path.join(HOME, name) }))],
})

// ---- a folder on both sides ------------------------------------------------
// Claude saves chats, and what it remembers of a folder, with the account. So for such a folder they are kept in both.
// A copy that fails stops nothing.
const notCopied = (error) => console.error(now(), 'The other side could not be brought up to date:', error.message)

/** Before Claude starts: its account gets what Claude remembers of the folder from the other one. */
export function shareBefore(project, cwd, account) {
  if (!project.both) return
  try {
    bringMemory(cwd, account)
  } catch (error) {
    notCopied(error)
  }
}

/**
 * After it: the other side gets the chat too, and both get the whole memory, so an editor or a terminal that uses either
 * account has them.
 */
export function shareAfter(projectId, chat, cwd, account) {
  try {
    const config = getConfig()
    const project = config.projects.find((item) => item.id === projectId)
    if (!project?.both) return
    if (chat) know(chat, { side: sidesOf(project).find((side) => accountOf(config, side) === account) })
    for (const other of sidesOf(project).map((side) => accountOf(config, side))) {
      if (chat && other !== account) passChat(chat, cwd, account, other)
      bringMemory(cwd, other)
    }
  } catch (error) {
    notCopied(error)
  }
}

// Which plan ran out. Of a folder on both sides it can be either side's, so that side is named.
function planName(config, project, plan) {
  const [provider, account] = plan.split(':')
  const side = project?.both && sidesOf(project).find((one) => accountOf(config, one, provider) === account)
  return [SIDES[side], NAMES[provider], 'plan'].filter(Boolean).join(' ')
}

// What a step may read outside its own folder: related projects, the person's notes, and what Orkovo keeps for the task.
const foldersFor = (task, related, notes, diff) => [
  ...related.map((item) => item.path), ...(diff ? [path.dirname(diff)] : []), ...(notes ? [notes] : []),
  ...[task.artifacts?.some((item) => artifactPath(item.slug)) && 'artifacts', 'files', `live/${task.id}`].filter(Boolean).map((name) => path.join(HOME, name)).filter((dir) => fs.existsSync(dir)),
]
// So that another AI can read a clone that it is asked about. Claude reads there without it.
const tmpFor = (task, provider) => (provider !== 'claude' && fs.existsSync(tmpDir(task)) ? [tmpDir(task)] : [])

function inside(folder, name) {
  const root = fs.realpathSync(folder)
  let real
  try {
    real = fs.realpathSync(path.resolve(root, name))
  } catch {
    throw new Error(`${path.basename(name)} is not in the project folder any more.`)
  }
  if (!real.startsWith(root + path.sep) || !fs.statSync(real).isFile()) throw new Error('That file is outside the project folder, so it is not shown here.')
  return real
}

// `pause` is how long a comment waits, so that a few in a row are answered together.
// `check` runs before a step, so that no step uses an account that the other side signed in to meanwhile.
export function createFactory({ runAI, changed, notify, drawArtifacts, usage = async () => [], pause = 1500, check = async () => {}, aboutRefs = () => '' }) {
  // run id -> { taskId, projectId, activity, stop, say, answer, asked, heard, adds }. One that is stopped for a comment also has:
  // `paused` (to answer the person), `takes` (the comments it answers), `goOn` (the person said "continue" meanwhile),
  // `hold` (another one answers, and this one waits with it) or `aside` (its task is not running).
  const live = new Map()
  const asked = new Map() // id of a question -> { runId, activity, stop } of the AI of another company that answers it
  // The plans that have run out, and when they start again. Kept, so work carries on after a restart too.
  const resting = load('resting', {})
  const planOf = (config, task, run) => {
    const provider = providerOf(task, run.step)
    return `${provider}:${accountFor(config, projectOf(config, task), provider)}`
  }
  const restsUntil = (plan) => (new Date(resting[plan] ?? 0) > new Date() ? resting[plan] : undefined)
  // When a plan that has run out can be used again. Undefined when the AI gives no reason to think that it can.
  async function untilReset(provider, account, limit) {
    let until = typeof limit === 'string' ? limit : undefined
    if (!until) {
      const plans = await usage(provider, account)
      if (plans.length) until = plans.filter((item) => item.used >= 99 && item.resets).map((item) => item.resets).sort().at(-1)
      else if (provider !== 'claude') until = new Date(Date.now() + 30 * 60_000).toISOString() // it does not say, so try again in a while
    }
    // A minute later, as two clocks are never quite the same.
    return until && new Date(Math.max(new Date(until), Date.now()) + 60_000).toISOString()
  }

  const mustFind = (taskId) => {
    const task = getTask(taskId)
    if (!task) throw new Error('That task no longer exists.')
    return task
  }
  const store = (task) => {
    task.updatedAt = now()
    saveTask(task)
    // The ticks in its plan.md follow the checklist.
    if (task.subtasks?.length) tickTodo(task, checklistOf(task))
    changed()
  }
  const update = (taskId, edit) => {
    const task = getTask(taskId)
    if (!task) return null
    edit(task)
    store(task)
    return task
  }
  const projectOf = (config, task) => config.projects.find((item) => item.id === task.projectId)
  // A prompt, with what the references in these texts mean. Only the AI gets that: it is never kept on the task.
  const withRefs = (prompt, texts, task, project) => [prompt, aboutRefs(texts, project, refOf(task.id))].filter(Boolean).join('\n\n')
  const views = createLive({ update, changed })

  const clearing = new Map() // task id -> the delete of its temporary folder that is going on
  // Deletes the temporary folder of each task that is over. One that can't be deleted now is tried again next time.
  function clearTmp() {
    const dirs = tmpDirs()
    if (!dirs.length) return
    const config = getConfig()
    for (const dir of dirs) {
      const id = path.basename(dir)
      const task = getTask(id)
      if (clearing.has(id) || (task && projectOf(config, task) && !['done', 'dismissed'].includes(task.status))) continue
      clearing.set(id, fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }).catch(() => {}).finally(() => clearing.delete(id)))
    }
  }

  // An AI ticks a box of its piece. Saved at once, so the page moves while it works.
  function tickBox(taskId, runId, box) {
    const task = update(taskId, (task) => {
      const { checks } = task.runs.find((item) => item.id === runId)
      const one = checks[Number(box) - 1]
      if (!one) throw new Error(`There is no box ${line(box, 10)}. Yours go from 1 to ${checks.length}.`)
      one.done = true
    })
    const open = numbered(task.runs.find((item) => item.id === runId))
    return open ? `Ticked. Still open:\n${open}` : 'Ticked. All your boxes are ticked.'
  }

  // ---- one run of one step -----------------------------------------------
  const newRun = (task, step, title, extra) => ({ id: newId(), step: step.id, kind: step.kind, round: task.round, title, status: 'queued', answers: [], worked: 0, waited: 0, ...extra })
  const currentRuns = (task) => task.runs.filter((run) => run.step === task.step && run.round === task.round)

  function begin(run) {
    run.status = 'running'
    run.startedAt ??= now()
    run.since = now()
  }
  function rest(run, status) {
    run.worked += since(run.since)
    delete run.since
    run.status = status
  }
  function ask(task, run, kind, text, options = [], more) {
    rest(run, 'waiting')
    run.question = { kind, text, options, ...more }
    run.askedAt = now()
    popUp(task, run)
  }
  // A permission is asked in the same words for every command, so where only one line is shown it says what it is about.
  const inShort = ({ kind, text, about, change, detail }) => (kind === 'permission' ? [text, about || change?.file || firstLine(detail)].filter(Boolean).join(' ') : text)
  // One pop-up for each question, which names the task. One that comes back unchanged, as after a comment, has had its own.
  function popUp(task, run) {
    const { text, detail, change } = run.question
    // Two permission questions can be worded the same, and be about another command or file.
    const key = [run.answers.length, text, detail, change?.file].filter((part) => part !== undefined).join(' ')
    if (run.popped === key) return
    run.popped = key
    const project = getConfig().projects.find((item) => item.id === task.projectId)
    const at = [project?.name, [stepOf(task, run.step)?.name, run.part].filter(Boolean).join(': ')].filter(Boolean).join(', ')
    notify(task.title, `Your answer is needed. ${at}: ${inShort(run.question)}`)
  }
  function unask(run) {
    run.waited += since(run.askedAt)
    delete run.question
    delete run.askedAt
    delete run.snooze
  }

  // The name of the one agent that built all of this task, to make its fixes too. Empty when there were more, or none.
  function onlyBuilder(task, project) {
    const [first, ...rest] = task.runs.filter((run) => run.kind === 'build' && !run.projectId && !run.answered).map((run) => run.by)
    const key = (by) => by?.id || by?.name
    if (!first || rest.some((by) => key(by) !== key(first))) return ''
    // One of the person's own is found by its id, as it may have another name by now.
    return first.id ? (agentsOf(project.space).find((item) => item.id === first.id)?.name ?? '') : first.name
  }

  function makeRuns(task, step, project, related, factory) {
    const again = task.round > 0
    if (step.kind === 'build') {
      const planned = task.runs.some((run) => run.kind === 'plan' && run.round === task.round)
      if (again && !planned && task.runs.some((run) => run.step === step.id)) return [newRun(task, step, 'Make fixes', { details: task.found, agent: onlyBuilder(task, project) })]
      const first = task.steps.find((item) => item.kind === 'build') === step
      if (!first) return [newRun(task, step, step.name, { details: step.about })]
      // A part that came from another project brings its boxes with it.
      const list = task.subtasks?.length ? task.subtasks : [{ title: task.title, details: task.details, checks: task.checks }]
      const runs = list.map((item, at) => {
        const name = String(item.project ?? '').trim().toLowerCase()
        const other = name && name !== project.name.toLowerCase() && related.find((one) => one.name.toLowerCase() === name)
        // What the person changed in the file of a mini task counts.
        const { details, checks } = task.subtasks?.length ? miniOf(task.id, item, at) : item
        return newRun(task, step, item.title, { details, agent: item.agent ?? '', ...(checks?.length && { checks }), ...(task.subtasks?.length && { part: item.title }), ...(other && { projectId: other.id }) })
      })
      // A subtask can only wait for one listed before it, so two can never wait for each other.
      runs.forEach((run, index) => {
        run.needs = (list[index].dependsOn ?? []).filter((at) => at >= 0 && at < index).map((at) => runs[at].id)
      })
      return runs
    }
    if (step.kind === 'ship') {
      const code = isCode(task)
      if (code && !isRepo(project.path)) return []
      const run = newRun(task, step, step.name)
      if (shipsItself(task, factory) && agreed(task)) return [Object.assign(run, { auto: true })]
      if (code) ask(task, run, 'ship', 'The work is finished. What should happen with the changes?', ['Commit', 'Commit and open a pull request', CHOICE.leave])
      else ask(task, run, 'ship', 'It is ready to read. Where should it go?', [CHOICE.keep, 'Also make a Word file', 'Also make a PDF'])
      return [run]
    }
    return [newRun(task, step, step.name)]
  }

  // ---- moving on, and going back -------------------------------------------
  function goBack(task, to, found) {
    task.round++
    task.step = to
    task.found = found
    task.status = 'active'
    delete task.doneAt
    delete task.ready
    delete task.result
    delete task.answered
    delete task.asked
  }
  // Without a step of its own to go back to, a fix goes to the nearest build step before it.
  function sendBack(task, step, found) {
    task.loops[step.id] = (task.loops[step.id] ?? 0) + 1
    goBack(task, step.back || task.steps.slice(0, task.steps.indexOf(step)).findLast((item) => item.kind === 'build')?.id || step.id, found)
  }

  // `max` counts the first check too: with a max of 3, the work goes back twice. Open boxes are always asked about, as
  // only the same run has them.
  function problem(task, run, found) {
    const step = stepOf(task, run.step)
    const loops = task.loops[step.id] ?? 0
    const open = unticked(run).length
    run.found = found
    if (open || !step.back || loops >= step.max - 1) {
      const times = open ? `${step.name} left ${open} ${open === 1 ? 'box' : 'boxes'} unticked.` : loops ? `After ${loops} ${loops === 1 ? 'loop' : 'loops'}, ${step.name} still finds a problem.` : `${step.name} found a problem.`
      return ask(task, run, 'problem', `${times} What should happen?`, [CHOICE.fix, CHOICE.carryOn])
    }
    rest(run, 'done')
    sendBack(task, step, `${step.name} found this. Fix it:\n${found}`)
  }

  // ---- comments from the person ---------------------------------------------
  // The comments that count by now. One for a later step waits until the task gets there.
  function comments(task) {
    const at = task.steps.indexOf(stepOf(task))
    return (task.comments ?? []).filter((item) => task.steps.findIndex((step) => step.id === item.step) <= at)
  }
  const unread = (task) => comments(task).filter((item) => !item.from && !item.seen)
  const unanswered = (task) => comments(task).filter((item) => !item.from && !item.answered)
  // Nobody answers these now. They are as if not read, so that whoever does the work takes them along when it goes on.
  // Gives how many that were not so already. `which` leaves the others as they are.
  function leaveUnread(task, which = () => true) {
    const left = unanswered(task).filter((item) => (item.seen || !item.missed) && which(item))
    for (const item of left) {
      delete item.seen
      item.missed = true
    }
    return left.length
  }
  // Whether this run is one to get a comment. One on a sub-task is for who does that sub-task, while that is still to
  // come. A part that is done in a related project takes no comments, so then the others get it.
  const isFor = (task, run, { part }) => !part || run.part === part || !currentRuns(task).some((other) => other.part === part && other.status !== 'done' && !other.projectId)
  const onPart = ({ part }) => (part ? `(On the sub-task "${part}") ` : '')

  // Work that is made and that the person looks at: a finished task, or one that asks what should happen with the changes.
  // A test or a map changes nothing, so a comment there asks for it to be done again. A task that was stopped at that
  // question stays stopped, so it is not finished work until it carries on.
  const finished = (task) => Boolean(task) && !task.tryOut && task.kind !== 'map' && (task.status === 'done' || (task.status === 'active' && currentRuns(task).some((run) => run.question?.kind === 'ship')))
  // Who answers on finished work: the run that worked last, in its chat. Nobody when Claude Code deleted that chat, as it
  // does with old ones. The others keep theirs.
  function lastChat(task) {
    const run = task.runs.findLast((item) => item.sessionId && !item.childId)
    if (!run || providerOf(task, run.step) !== 'claude') return run
    const project = getConfig().projects.find((item) => item.id === task.projectId)
    const dirs = project ? [task.worktree?.path ?? project.path, goneWorktree(task, project)] : []
    return dirs.some((dir) => dir && hasChat(run.sessionId, dir)) ? run : undefined
  }

  // Goes back for what the person wrote: to Build, or to the first step when nothing was built yet. `wanted` are comments
  // that an AI has read and found to ask for a change. Without them, the step decides again whether there is work to do.
  // False when there is nothing to go back for.
  function reopen(task, wanted) {
    const wishes = (wanted ?? unread(task)).map((item) => onPart(item) + item.text + (item.about ? spotText(task.id, item.about) : '')).join('\n\n')
    const to = task.answered && !built(task) ? task.steps[0] : task.steps.find((step) => step.kind === 'build') ?? task.steps.find((step) => step.kind !== 'ship')
    if (!wishes || !to) return false
    const asked = { done: task.status === 'done', ready: Boolean(task.ready) }
    // Nothing is shipped before this is done.
    const shipping = currentRuns(task).find((run) => run.question?.kind === 'ship')
    if (shipping) {
      unask(shipping)
      Object.assign(shipping, { status: 'done', summary: 'You wrote something first.' })
    }
    task.loops = {}
    goBack(task, to.id, wishes)
    if (!wanted) task.asked = asked
    return true
  }

  // Queues a run that was stopped to answer the person, or waited after that, so that it goes on in its chat. What it was
  // still to be told comes first.
  function goAhead(task, run, words) {
    if (run.question) unask(run)
    // A pause that is over. The next one asks in the same words, and pops up again. A question of the step itself that is
    // still open has had its pop-up.
    if (words !== UNSETTLED) delete run.popped
    const view = triesOut(task, stepOf(task, run.step)) ? ` ${VIEW_CLOSED}` : ''
    run.next = [run.next !== CARRY_ON && run.next, words + view].filter(Boolean).join('\n\n')
    rest(run, 'queued')
  }

  // Stops a step to answer what the person wrote while it works, or while its question waits. The rest goes along with the
  // next run that starts.
  // shortcut: a part that is built in a related project does not get them. Its own task there takes comments.
  function pickUp(config, task) {
    const talking = [...live.values()].some((entry) => entry.taskId === task.id && entry.paused)
    // One answer at a time for the whole task. What is about one sub-task can have its own.
    const fresh = unread(task).filter((item) => item.part || !talking)
    if (!fresh.length) return
    const runs = currentRuns(task)
    const asking = runs.find((item) => item.question && fresh.some((comment) => isFor(task, item, comment)))
    if (asking?.question.kind === 'ship') {
      // The work is made, so answerAside answers first. Without a chat to answer in, it goes back at once.
      // Not called from here: a tick comes often, and an answer that failed would be tried again every time.
      if (!lastChat(task)) reopen(task)
      return
    }
    // Who can answer: one that works now, else one that waits for the person, else one that is about to go on.
    const rank = (run) => {
      const entry = live.get(run.id)
      if (!run.sessionId) return -1
      if (entry) return entry.paused || entry.hold || entry.stopped ? -1 : 0
      if (restsUntil(planOf(config, task, run))) return -1
      if (run.question) return ['ship', 'other'].includes(run.question.kind) ? -1 : run.question.kind === 'pause' ? 1 : 2
      return run.status === 'queued' && run.next && !run.limit ? 3 : -1
    }
    const able = runs.filter((run) => rank(run) >= 0).sort((a, b) => rank(a) - rank(b))
    const takes = new Map() // run -> the comments it answers
    for (const comment of fresh) {
      const run = able.find((item) => isFor(task, item, comment))
      if (run) takes.set(run, (takes.get(run) ?? new Set()).add(comment.id))
    }
    for (const [run, ids] of takes) {
      const entry = live.get(run.id)
      // From here it takes no more messages.
      const paused = { paused: true, takes: ids, activity: 'Answering you', say: undefined }
      if (entry) {
        Object.assign(entry, paused)
        entry.stop() // start() sees to the rest
        continue
      }
      const held = run.question
      if (held) unask(run)
      begin(run)
      live.set(run.id, { taskId: task.id, projectId: task.projectId, stop() {}, ...paused })
      queueMicrotask(() => talk(task.id, run.id, held))
    }
  }
  // The comments that an AI is answering at this moment. Nobody else marks those.
  const claimed = (taskId, but) => new Set([...live.values()].flatMap((entry) => (entry !== but && entry.taskId === taskId ? [...(entry.takes ?? [])] : [])))
  // Marks what a run was told as answered, or just `own`. An answer to comments on one sub-task belongs to it too.
  function answerTo(task, run, own) {
    const taken = !own && claimed(task.id)
    const open = unanswered(task).filter((item) => item.seen && (own ? own.has(item.id) : !taken.has(item.id) && isFor(task, run, item)))
    for (const item of open) item.answered = true
    const part = open[0]?.part
    return { count: open.length, ...(part && open.every((item) => item.part === part) && { part }) }
  }
  // Says whether this answer was kept, and adds the tasks that it names if so.
  function reply(taskId, runId, text, from = 'claude') {
    let step
    update(taskId, (task) => {
      const run = task.runs.find((item) => item.id === runId)
      // Of several runs that got the same comment, the first one answers it.
      const { count, ...on } = answerTo(task, run)
      if (!count) return
      step = run.step
      task.comments.push({ id: newId(), from, step, ...on, text: answerText(task, text).slice(0, 5000), at: now() })
    })
    if (step === undefined) return false
    addAsked(taskId, askedTasks(text).tasks, from, step)
    return true
  }

  // ---- tasks that the person asked an AI to add ------------------------------
  // What this task has added already, at any time.
  const addedBy = (task) => new Set((task.comments ?? []).flatMap((item) => item.tasks ?? []).map((one) => titleKey(one.title)))
  // What an answer says around the lines that name tasks. Without that, and with nothing new to add, it would be empty.
  function answerText(task, said) {
    const { tasks, rest } = askedTasks(said)
    const known = addedBy(task)
    return rest || (tasks.length && tasks.every(({ title }) => known.has(titleKey(title))) ? 'Already added.' : '')
  }
  // What each one gets, so the person does not explain it again: this task and what was said on it.
  function aboutAsked(task) {
    const paths = []
    const words = (text = '') => {
      const [said, list] = text.split(`\n\n${FILES}\n`)
      paths.push(...(list?.split('\n').map((item) => item.replace(/^- /, '')) ?? []))
      return said
    }
    const asked = words(task.details).slice(0, 15_000) || task.title
    const said = (task.comments ?? []).flatMap((item) => {
      const text = words(item.text)
      return text ? `${item.from ? NAMES[item.from] : 'The person'}: ${text}` : []
    }).join('\n\n')
    const text = [`Added from the task “${task.title}”. Do only what the title of this task names.`, `That task asked for:\n${asked}`, said && `What was said on it:\n\n${said.slice(-30_000)}`].filter(Boolean).join('\n\n')
    return paths.length ? `${text}\n\n${FILES}\n${[...new Set(paths)].map((item) => `- ${item}`).join('\n')}` : text
  }
  // Not from inside an update of the task, as making one can move others along. They join its plan, and wait to be started.
  function addAsked(taskId, wanted, from, step) {
    if (!wanted.length) return
    const task = mustFind(taskId)
    // The same one can be named again, in the result or after a later message.
    const known = addedBy(task)
    const fresh = wanted.filter(({ title }) => !known.has(titleKey(title)) && known.add(titleKey(title)))
    if (!fresh.length) return
    const details = aboutAsked(task)
    const made = fresh.map(({ title }) => ({ title, id: add({ projectId: task.projectId, title, work: task.work, group: task.group, details, permissions: task.permissions }, { approve: true }).id }))
    const since = task.comments?.findLast((item) => !item.from)?.at ?? ''
    update(taskId, (item) => {
      const said = item.comments?.findLast((one) => one.from === from && one.at >= since)
      if (said && !said.tasks) said.tasks = made
      else (item.comments ??= []).push({ id: newId(), from, step, text: '', at: now(), tasks: made })
    })
  }
  // "continue" is part of the story, where it was said. It asks for no answer.
  const keepSaid = (task, text, part) => (task.comments ??= []).push({ id: newId(), step: '', text, at: now(), seen: true, answered: true, ...(part && { part }) })

  const picking = new Map() // task id -> the timer of its new comments
  function soon(taskId) {
    clearTimeout(picking.get(taskId))
    picking.set(taskId, setTimeout(() => {
      picking.delete(taskId)
      tick()
      answerAside(taskId)
    }, pause))
  }
  function addComment(taskId, text, step, about, part) {
    update(taskId, (task) => {
      const later = !part && task.status !== 'done' && stepOf(task, step ?? '')
      ;(task.comments ??= []).push({ id: newId(), step: later ? step : '', text, at: now(), ...(about && { about }), ...(part && { part }) })
      // Finished work is answered by answerAside before anything moves. A test or a map is done again at once, and so is
      // work without a chat to answer in.
      if (task.status === 'done' && !(finished(task) && lastChat(task))) reopen(task)
    })
    soon(taskId)
  }
  // "continue" is no question, so it acts at once. False when it is a comment like any other.
  function goOn(taskId, text, part) {
    const { status } = mustFind(taskId)
    if (status === 'stopped' || status === 'failed') {
      update(taskId, (task) => keepSaid(task, text, part))
      engine.start(taskId)
      return true
    }
    // Nothing of finished work waits to go on, so there it is a comment like any other.
    if (status !== 'active' || finished(mustFind(taskId))) return false
    // What was written just before is picked up first, so that the work goes on by itself after that answer.
    if (unread(mustFind(taskId)).length) tick()
    const talking = [...live.values()].filter((entry) => entry.taskId === taskId && entry.paused)
    const asking = currentRuns(mustFind(taskId)).filter((run) => run.question)
    const paused = asking.filter((run) => run.question.kind === 'pause')
    const plans = asking.filter((run) => run.question.kind === 'plan')
    const waits = talking.length || paused.length
    // Another question needs a real answer, so this is read like anything else that the person writes.
    if (!waits && !plans.length && asking.length) return false
    for (const entry of talking) entry.goOn = true
    if (waits || !plans.length)
      update(taskId, (task) => {
        keepSaid(task, text, part)
        for (const { id } of paused) goAhead(task, task.runs.find((run) => run.id === id), GO_AHEAD)
      })
    for (const run of plans) engine.answer(taskId, run.id, run.question.options[0])
    tick()
    return true
  }

  // ---- answering the person ------------------------------------------------
  // A task that stopped or failed still answers, and so does finished work. Its AI is asked in the chat it was in, and
  // nothing of the task moves while it answers.
  function answerAside(taskId) {
    const task = getTask(taskId)
    if (!task || [...live.values()].some((entry) => entry.taskId === taskId && entry.paused)) return
    const over = finished(task)
    if (!over && !['stopped', 'failed'].includes(task.status)) return
    const fresh = unread(task)
    const run = over
      ? fresh.length && lastChat(task)
      : currentRuns(task).findLast((item) => item.sessionId && !live.has(item.id) && fresh.some((comment) => isFor(task, item, comment)))
    if (!run) return
    live.set(run.id, { taskId, projectId: task.projectId, activity: 'Answering you', paused: true, aside: true, over, stop() {} })
    changed()
    talk(taskId, run.id)
  }

  // The AI of a step answers what the person wrote, in its own chat and without changing anything. Then the work waits for
  // "continue", or goes on. Finished work stays, goes back, or counts as looked at. `held` is the question that waited for
  // the person until now.
  async function talk(taskId, runId, held) {
    const entry = live.get(runId)
    const out = {}
    let failure
    let late
    let plan // whose plan answers, as it was when it started
    let chat // where Claude writes the answer
    try {
      await check()
      if (entry.stopped) throw new Error('Stopped')
      const config = getConfig()
      const task = mustFind(taskId)
      const run = task.runs.find((item) => item.id === runId)
      const step = stepOf(task, run.step)
      const others = claimed(taskId, entry)
      // On finished work, what a step saw and never answered went into that work, so only what is new counts.
      const mine = (entry.over ? unread(task) : unanswered(task)).filter((item) => isFor(task, run, item) && !others.has(item.id))
      entry.takes = new Set(mine.map((item) => item.id))
      // What was not seen before is why it stopped. Without a sub-task, that is about all of the work.
      const fresh = mine.filter((item) => !item.seen)
      const why = fresh.length ? fresh : mine
      entry.all = why.some((item) => !item.part)
      entry.from = why[0]?.at
      if (!mine.length) out.next = held ? 'wait' : 'carry on'
      else {
        const project = projectOf(config, task)
        const related = relatedTo(config, project, task)
        const provider = providerOf(task, run.step)
        const claudes = provider === 'claude'
        const account = accountFor(config, project, provider)
        plan = `${provider}:${account}`
        const cwd = task.worktree?.path ?? project.path
        update(taskId, (item) => unread(item).forEach((one) => entry.takes.has(one.id) && (one.seen = true)))
        entry.activity = 'Answering you'
        if (claudes) {
          leaveWorktree(task, project, run.sessionId, account)
          bringChat(run.sessionId, cwd, account)
          shareBefore(project, cwd, account)
          chat = { id: run.sessionId, projectId: project.id, cwd, account }
        }
        const keep = (sessionId) => {
          if (chat) chat.id = sessionId
          update(taskId, (item) => (item.runs.find((one) => one.id === runId).sessionId = sessionId))
        }
        const shipping = currentRuns(task).some((one) => one.question?.kind === 'ship')
        const { done, stop } = working.run(forTask(task), runAI, {
          provider, cwd, schema: entry.over ? CHECKED : TALK,
          prompt: withRefs(entry.over ? checkedText(mine, taskId, shipping) : talkText(mine, step.kind, taskId), mine.map((item) => item.text), task, project),
          resume: run.sessionId,
          model: step.model,
          effort: 'low',
          permissionMode: 'dontAsk',
          ...(claudes ? { tools: LOOK.join(), allow: LOOK, quick: true } : { ...forOthers(config, project, related), account, record: () => chatFile(project.id, run.chat) }),
          deny: [...NO_CHANGES, ...fences(config, project, related)],
          addDirs: [...foldersFor(task, related, notesFolder(config.spaces[project.space].obsidian, project)), ...tmpFor(task, provider)],
          env: accountEnv(account),
          onSession: keep,
          onActivity() {},
          onToolResult() {},
        })
        entry.stop = stop
        late = setTimeout(() => ((entry.late = true), stop()), TOO_LONG)
        const { output, sessionId } = await done
        if (sessionId) keep(sessionId)
        out.text = String(output?.summary ?? '').trim()
        out.next = output?.next
        if (!out.text) throw new Error('It came back without an answer.')
      }
    } catch (error) {
      failure = entry.late ? new Error('It took longer than 10 minutes.') : error
    } finally {
      clearTimeout(late)
      if (chat) shareAfter(chat.projectId, chat.id, chat.cwd, chat.account)
    }

    const task = getTask(taskId)
    if (!task) {
      live.delete(runId) // removed meanwhile
      return tick()
    }
    const run = task.runs.find((item) => item.id === runId)
    if (!entry.aside) {
      if (entry.stopped) {
        update(taskId, leaveUnread)
        return settle(taskId, runId, new Error('Stopped'))
      }
      // A pause stays a pause. It would else go on by itself after the reset.
      if (failure?.limit && held?.kind !== 'pause') {
        const [provider, account] = plan.split(':')
        failure.plan = plan
        failure.until = await untilReset(provider, account, failure.limit).catch(() => undefined)
        if (held) update(taskId, (item) => (item.runs.find((one) => one.id === runId).next ??= UNSETTLED))
        return settle(taskId, runId, failure)
      }
    }
    if (failure && !entry.stopped) console.error(now(), 'A comment could not be answered:', failure.message)
    let answer
    if (out.text && !failure) {
      update(taskId, (item) => {
        const { count: _, ...on } = answerTo(item, run, entry.takes)
        // On finished work it counts for every step, as the work may go back to an earlier one.
        answer = { id: newId(), from: providerOf(item, run.step), step: entry.over ? '' : run.step, ...on, text: answerText(item, out.text).slice(0, 5000), at: now(), talk: true }
        item.comments.push(answer)
      })
      addAsked(taskId, askedTasks(out.text).tasks, answer.from, run.step)
    }

    // The person is told, or they would wait for an answer that does not come.
    const tell = (item, again) => {
      const from = providerOf(item, run.step)
      const config = getConfig()
      const why = failure.limit ? `Your ${planName(config, projectOf(config, item), plan)} has run out for now.` : sentence(failure.message)
      item.comments.push({ id: newId(), from, step: run.step, text: `That could not be answered: ${why} Your message is kept. ${again}`, at: now(), talk: true })
    }

    if (entry.over) {
      live.delete(runId)
      update(taskId, (item) => {
        if (failure) {
          // Older comments that were never answered stay as they are.
          leaveUnread(item, (one) => !one.seen || entry.takes?.has(one.id))
          if (!entry.stopped) tell(item, 'Write again to try once more.')
        } else if (out.next === 'change') {
          const wanted = new Set([...entry.takes, ...unread(item).map((one) => one.id)])
          const those = item.comments.filter((one) => wanted.has(one.id))
          if (finished(item) && !entry.stopped) return reopen(item, those)
          // It moved on meanwhile, such as with Commit. The step that runs now, or the end of the task, takes them.
          for (const one of those) {
            delete one.seen
            delete one.answered
          }
        } else if (out.next === 'done' && item.status === 'done') delete item.ready
      })
      tick()
      // What was written while it answered.
      if (!failure) answerAside(taskId)
      return
    }

    // What it answered, with the answer, for passing on to the others on this step. Read anew, with the tasks it added.
    const said = () => comments(getTask(taskId)).filter((item) => entry.takes.has(item.id) || item.id === answer?.id)

    if (entry.aside) {
      live.delete(runId)
      let carriedOn = false
      update(taskId, (item) => {
        const still = ['stopped', 'failed'].includes(item.status)
        if (failure) {
          leaveUnread(item)
          if (still && !entry.stopped) tell(item, 'Say “continue” to carry on, or write again to try once more.')
          return
        }
        carriedOn = item.status === 'active'
        if (!still) return
        for (const one of currentRuns(item)) {
          if (!one.sessionId || one.status === 'done') continue
          if (one.id !== runId) one.toldFrom ??= entry.from
          else if (one.status !== 'waiting') one.next ??= ANSWERED
        }
      })
      // Carried on while it answered: the others went on without this.
      if (carriedOn && entry.all) passOn(taskId, runId, entry.from, said())
      tick()
      // What was written while it answered.
      if (!failure) answerAside(taskId)
      return
    }

    // "continue" while it answered a question about a plan is the OK for that plan.
    const ok = entry.goOn && held?.kind === 'plan' && out.next !== 'carry on'
    // When in doubt it waits. Work that could not be answered goes on, unless the person had it waiting.
    const wait = ok || (!entry.goOn && (failure ? held?.kind === 'pause' : out.next !== 'carry on'))
    update(taskId, (item) => {
      const one = item.runs.find((other) => other.id === runId)
      if (wait) {
        let question = held ?? { kind: 'pause', text: PAUSED, options: [CHOICE.continue] }
        if (failure) question = { ...question, text: `That could not be answered: ${sentence(failure.message)} ${PAUSED}` }
        ask(item, one, question.kind, question.text)
        one.question = entry.all ? { ...question, all: true } : question
        return
      }
      const asked = held && held.kind !== 'pause'
      if (asked) delete one.found
      goAhead(item, one, asked ? UNSETTLED : answer ? ANSWERED : CARRY_ON)
    })
    live.delete(runId)
    if (entry.all && !ok) passOn(taskId, runId, entry.from, wait ? null : said())
    if (ok) engine.answer(taskId, runId, held.options[0])
    else tick()
  }
  // What was said about all of the work is for the others on this step too. While all of it waits (`said` is empty), they
  // stop. Else each hears it: at once when its AI takes a message, and else it stops and goes on with it in its chat. One
  // that does not work at this moment, or answers something else, hears it when it goes on.
  function passOn(taskId, runId, from, said) {
    const task = update(taskId, (item) => {
      for (const run of currentRuns(item))
        if (run.id !== runId && run.sessionId && run.status !== 'done' && (!live.has(run.id) || live.get(run.id).paused)) run.toldFrom ??= from
    })
    const whole = said?.filter((item) => !item.part)
    const words = whole && withRefs(toldText(whole, taskId), whole.map((item) => item.text), task, projectOf(getConfig(), task))
    for (const run of currentRuns(task)) {
      const entry = live.get(run.id)
      if (run.id === runId || !entry || entry.paused || entry.hold || entry.stopped) continue
      if (words && entry.say?.(words)) {
        // It heard the person, so its result does not show lines that name tasks. Only the one that answers adds them.
        entry.heard = true
        // Taken is not read. Stopped before it gets to it, it hears it again when it goes on.
        entry.told ??= from
        update(taskId, (item) => (item.runs.find((one) => one.id === run.id).toldFrom ??= from))
        continue
      }
      entry.hold = from
      entry.say = undefined
      entry.stop()
    }
  }

  const apart = (task, project, factory) => isCode(task) && isRepo(project.path) && (factory.worktrees || Boolean(task.from || task.apart))
  // Whether a task can still move to a copy of its own. Its changes can't be in the folder yet, and a copy only has what is committed.
  const canMove = (task, project) => isCode(task) && isRepo(project.path) && task.base === undefined && spawnSync('git', ['-C', project.path, 'rev-parse', '-q', '--verify', 'HEAD:./'], { windowsHide: true }).status === 0

  // Takes one step forward if it can. Returns true if it changed the task.
  function advance(task, config, project, factory, others) {
    const step = stepOf(task)
    const runs = currentRuns(task)
    if (runs.length && !runs.every((run) => run.status === 'done')) return false
    if (!runs.length) {
      if (step.kind === 'ship' && reopen(task)) return true
      if (!leavesFolder(step.kind) && !task.worktree && !apart(task, project, factory)) {
        // Two tasks editing one folder would mix up their changes, so the second one gets a copy of its own, or else waits.
        // One that waits itself holds nothing up. Else two tasks could wait for each other for ever.
        const other = others.find((item) => item.id !== task.id && item.projectId === task.projectId && !item.worktree && !item.apart && !item.heldBy && item.runs.some((run) => !leavesFolder(run.kind)))
        if (other && canMove(task, project)) task.apart = true
        const holder = task.apart ? '' : (other?.title ?? '')
        const moved = (task.heldBy ?? '') !== holder
        task.heldBy = holder
        if (holder) return moved
      }
      const made = makeRuns(task, step, project, relatedTo(config, project, task), factory)
      task.runs.push(...made)
      if (made.length) return true
    }
    // An answer changes nothing, so no step checks it. Work that was built and not yet shipped is still asked about.
    const next = !task.answered ? task.steps[task.steps.indexOf(step) + 1]
      : built(task) && !task.asked?.done ? task.steps.find((item) => item.kind === 'ship' && item !== step) : undefined
    if (next) task.step = next.id
    else if (!reopen(task)) finish(task, config, project)
    return true
  }

  function finish(task, config, project) {
    task.status = 'done'
    task.doneAt = now()
    // The person still has a look at it. Who just said what should happen with the changes has done that already.
    const looked = task.runs.some((run) => run.kind === 'ship' && run.round === task.round && run.answers.length)
    // An answer alone leaves nothing to check, but what was waiting to be checked still is.
    const unchecked = !task.answered || task.asked?.ready || (built(task) && !task.asked?.done)
    if (unchecked && task.kind !== 'map' && !task.from && !looked) task.ready = true
    writeNote(config, project, task)
    // Kept, so the changes can still be seen after the worktree is gone or the folder has moved on.
    if (task.base) keepChanges(task, task.worktree?.path ?? project.path).then(() => changed(), (error) => console.error(now(), error.message))
    // A plan that was kept without building it is finished work, and not an answer.
    const kept = task.runs.some((run) => run.round === task.round && run.answers.at(-1)?.answer === CHOICE.stop)
    notify(task.kind === 'map' ? 'Map ready' : task.ready ? 'Ready to check' : task.answered && !kept ? 'Answered' : 'Task done', task.title)
  }

  // The files of a new plan, for the person to read and change. The work goes on without them.
  function writeFiles(task) {
    try {
      writeTodo(task, checklistOf(task), true)
    } catch (error) {
      console.error(now(), 'Could not write the files of the plan:', error.message)
    }
  }

  function writeNote({ spaces }, project, task) {
    const obsidian = project && spaces[project.space].obsidian
    if (!project || !obsidian.on || !obsidian.vault || !obsidian.savePlans || !task.plan) return
    try {
      task.note = savePlanNote(obsidian.vault, project, task)
    } catch (error) {
      console.error(now(), 'Could not save the plan to Obsidian:', error.message)
    }
  }

  // ---- work in a related project -------------------------------------------
  const child = (run) => getTask(run.childId)
  function beginThere(task, run) {
    begin(run)
    // Auto never loosens another project: only Manual goes along, and else the setting over there counts.
    const permissions = task.permissions === 'manual' ? 'manual' : undefined
    run.childId = add({ projectId: run.projectId, title: run.title, details: `${run.details ?? ''}\n\nThis is part of a bigger task in another project: ${task.title}`, group: task.group, permissions }, { from: { taskId: task.id, runId: run.id }, checks: run.checks }).id
  }
  // Looks at how the task over there is doing. Returns true if this run is finished.
  function lookThere(task, run) {
    const there = child(run)
    if (there && there.status !== 'done' && there.status !== 'dismissed') return false
    if (there?.status === 'dismissed') {
      rest(run, 'done')
      run.summary = 'Left out. You said this part is no longer needed.'
    } else if (there) {
      rest(run, 'done')
      run.summary = there.runs.filter((item) => item.kind === 'build' && item.summary).map((item) => item.summary).join(' ') || 'Done.'
      const ticked = there.runs.findLast((item) => item.checks)
      if (ticked) run.checks = ticked.checks
    } else {
      rest(run, 'failed')
      delete run.childId
      run.error = 'The task in the related project was removed.'
      task.status = 'failed'
    }
    return true
  }

  // Whether there is no room for another run of this task. The closest number counts: the task's own, else that of its
  // plan, for all of that plan together, else the factory's, for each task. So tasks do not wait for each other.
  function full(task, project, factory) {
    const running = [...live.values()].filter((item) => item.projectId === project.id && !item.aside)
    const most = !task.maxAgents && planAgents(project, task.group)
    if (most) return running.filter((item) => getTask(item.taskId)?.group === task.group).length >= most
    return running.filter((item) => item.taskId === task.id).length >= (task.maxAgents ?? factory.maxSubagents)
  }

  function tick() {
    clearTmp()
    const config = getConfig()
    let again = false
    for (const task of dueInPlans(config)) prepare(task.id)
    const tasks = activeTasks()
    for (const task of tasks) {
      const project = projectOf(config, task)
      if (!project) continue
      const factory = factoryFor(config, project)
      const before = JSON.stringify(task)
      const others = tasks.filter((item) => item.status === 'active')
      for (const run of currentRuns(task)) if (run.childId && run.status === 'running') lookThere(task, run)
      pickUp(config, task)
      while (task.status === 'active' && advance(task, config, project, factory, others));
      const starting = []
      const paused = currentRuns(task).some((run) => run.question?.kind === 'pause' && run.question.all)
      for (const run of currentRuns(task)) {
        // One that still answers for a task that was stopped starts when it is done with that.
        if (task.status !== 'active' || paused || run.status !== 'queued' || live.has(run.id)) continue
        if (!(run.needs ?? []).every((id) => task.runs.find((item) => item.id === id)?.status === 'done')) continue
        if (run.projectId) {
          const other = relatedTo(config, project, task).find((item) => item.id === run.projectId)
          if (other?.level === 'change' && !other.ask) beginThere(task, run), (again = true)
          else ask(task, run, 'other', `This part changes ${config.projects.find((item) => item.id === run.projectId)?.name ?? 'another project'}: ${run.title}. Is that all right?`, [CHOICE.yes, CHOICE.skip])
          continue
        }
        const until = restsUntil(planOf(config, task, run))
        if (until) run.limit = until
        else delete run.limit
        if (until) continue
        if (full(task, project, factory)) break
        begin(run)
        live.set(run.id, { taskId: task.id, projectId: project.id, activity: 'Starting', stop() {} })
        starting.push(run.id)
      }
      if (JSON.stringify(task) === before) continue
      store(task)
      // Another one may have waited for it: the next in its plan, the task it is part of, or one in the same folder.
      if (task.status === 'done') again = true
      for (const id of starting) queueMicrotask(() => working.run(forTask(task), start, task.id, id, project, factory, config))
    }
    if (again) queueMicrotask(tick)
  }

  // ---- the folder a task works in -------------------------------------------
  // What the folder shows that the task changed, or null when the list kept before Ship says it better. A Ship that started
  // by itself moves the person's folder on, back to the main branch or up to a newer one, so this holds while it was the last to work there.
  async function folderChanges(task, cwd) {
    const shipped = task.runs.findLast((run) => run.sessionId && !run.answered && !leavesFolder(run.kind))?.auto && savedChanges(task.id)
    // A worktree stays on the branch of the task, so what Ship fixed there counts too.
    if (shipped && !task.worktree) return null
    const files = await changedFiles(cwd, task.base)
    return shipped && !files.length ? null : files
  }
  async function keepChanges(task, cwd) {
    const files = await folderChanges(task, cwd)
    if (files) saveChanges(task.id, files)
  }
  const opening = new Map()
  function folderFor(task, project, factory) {
    if (task.base !== undefined) return task.worktree?.path ?? project.path
    // Several subtasks can start together, and they must share one worktree and one starting point.
    if (!opening.has(task.id))
      opening.set(task.id, openFolder(task, project, factory).finally(() => opening.delete(task.id)))
    return opening.get(task.id)
  }
  async function openFolder(task, project, factory) {
    let where = project.path
    let worktree
    if (apart(task, project, factory)) {
      const words = task.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)
      const branch = `orkovo/${words || 'task'}-${task.id}`
      const root = path.join(HOME, 'worktrees', project.id, task.id)
      const known = await git(project.path, 'rev-parse', '--verify', '-q', `refs/heads/${branch}`).catch(() => '')
      await git(project.path, 'worktree', 'add', ...(known ? [root, branch] : ['-b', branch, root]))
      // The project may be a folder inside a bigger repository.
      where = path.join(root, await git(project.path, 'rev-parse', '--show-prefix'))
      worktree = { root, path: where, branch }
    }
    const base = await snapshot(where)
    const branch = worktree?.branch ?? (base ? await git(where, 'branch', '--show-current').catch(() => '') : '')
    update(task.id, (item) => Object.assign(item, { worktree, base, branch }))
    return where
  }

  // Claude keeps a chat by the folder it ran in. Once the worktree of a task is removed, the chat comes along to the
  // project folder, so it can go on there.
  function leaveWorktree(task, project, sessionId, account) {
    const where = goneWorktree(task, project)
    if (!where) return
    bringChat(sessionId, where, account)
    const [from, to] = [where, project.path].map((dir) => path.join(sessionsFolder(dir, account), `${sessionId}.jsonl`))
    if (!fs.existsSync(from) || fs.existsSync(to)) return
    fs.mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 })
    fs.copyFileSync(from, to)
  }

  async function saveDiff(cwd, base, projectId, runId) {
    if (!base) return ''
    const [diff, extra] = await Promise.all([git(cwd, 'diff', base.commit), git(cwd, 'ls-files', '--others', '--exclude-standard')])
    // By project, so that a run of another one can be kept out.
    const target = path.join(HOME, 'runs', projectId, `${runId}.diff`)
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 })
    fs.writeFileSync(target, `${diff}\n\nNew files:\n${extra}\n`, { mode: 0o600 })
    return target
  }

  // The person's own command, for example the tests. Its result counts, whatever Claude says.
  function mustPass(command, cwd, entry) {
    return new Promise((resolve) => {
      const child = spawn(command, { shell: true, cwd, detached: !WINDOWS, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
      let text = ''
      const take = (chunk) => (text = (text + chunk).slice(-6000))
      child.stdout.on('data', take)
      child.stderr.on('data', take)
      const end = () => endAll(child)
      const timer = setTimeout(() => (take('\nStopped after 10 minutes.'), end()), 10 * 60_000)
      entry.stop = end
      child.on('error', (error) => (clearTimeout(timer), resolve(error.message)))
      child.on('close', (code) => (clearTimeout(timer), resolve(code === 0 ? null : text.trim() || `It ended with code ${code}.`)))
    })
  }

  // ---- a second opinion ------------------------------------------------------
  /**
   * An AI that works on a step asks the AI of another company, which can only read. What comes back is text for the one that
   * asked, also when there is no answer: the step goes on either way.
   * shortcut: it thinks with the model and effort that its company starts with, add a choice when someone wants another one.
   */
  async function askSecond(taskId, runId, from, to, cwd, input) {
    const question = String(input ?? '').trim().slice(0, 4000)
    if (!question) throw new Error('Write your question in "question".')
    mustFind(taskId)
    const id = newId()
    let n
    const task = update(taskId, (item) => {
      const run = item.runs.find((one) => one.id === runId)
      // Several runs can do one step together. They share its questions.
      n = item.runs.filter((one) => one.step === run.step && one.round === run.round).flatMap((one) => one.asks ?? []).length + 1
      if (n <= ASKS) (run.asks ??= []).push({ id, to, n, question, at: now() })
    })
    if (n > ASKS) return `This step has asked its ${ASKS} questions, and that is the most. Carry on with what you know.`
    const one = { runId, activity: '', stop() {} }
    asked.set(id, one)
    const files = new Set()
    const read = (file) => {
      files.add(file)
      const short = path.relative(cwd, file)
      one.activity = `Reading ${short.startsWith('..') ? path.basename(file) : short}`
    }
    const out = {}
    let late
    let plan
    try {
      await check()
      const config = getConfig()
      const project = projectOf(config, task)
      const related = relatedTo(config, project, task)
      const account = accountFor(config, project, to)
      plan = `${to}:${account}`
      if (restsUntil(plan)) throw Object.assign(new Error(), { limit: true, known: true })
      if (one.stopped) throw new Error(UNANSWERED)
      const { done, stop } = working.run(forTask(task), runAI, {
        provider: to, cwd, schema: ASKED,
        prompt: askedFor({ from: NAMES[from], project, related, question }),
        permissionMode: 'dontAsk',
        ...(to === 'claude' ? { tools: LOOK.join(), allow: LOOK, quick: true } : { ...forOthers(config, project, related), account }),
        deny: [...NO_CHANGES, ...fences(config, project, related)],
        addDirs: [...related.map((item) => item.path), ...tmpFor(task, to)],
        env: accountEnv(account),
        onSession() {},
        // Only what it does, such as "Searching for pay", and not what it says.
        onActivity(activity, whole) {
          if (whole || !/^\w+ing /.test(activity)) return
          one.activity = activity
          changed()
        },
        onToolResult(_, { file_path: file, reads = [] } = {}, name) {
          if (name === 'Read' && file) read(file)
          reads.forEach(read)
          changed()
        },
      })
      one.stop = stop
      late = setTimeout(() => ((one.late = true), stop()), TOO_LONG)
      out.answer = String((await done).output?.summary ?? '').trim().slice(0, 10_000)
      if (!out.answer) throw new Error('It came back without an answer.')
    } catch (error) {
      delete out.answer
      const config = getConfig()
      out.error = one.stopped ? UNANSWERED : one.late ? 'It took longer than 10 minutes.' : error.limit ? `Your ${planName(config, projectOf(config, task), plan)} has run out for now.` : line(error.message, 1000).replace(/[^.!?]$/, '$&.')
      if (error.limit && !error.known && !one.stopped) {
        const until = await untilReset(...plan.split(':'), error.limit).catch(() => undefined)
        if (until) save('resting', Object.assign(resting, { [plan]: until }))
      }
    } finally {
      clearTimeout(late)
      asked.delete(id)
      // Until it does something new, the task would still say that it is asking.
      if (live.has(runId) && !live.get(runId).paused) live.get(runId).activity = out.answer ? 'Reading the answer' : 'Carrying on'
      update(taskId, (item) => Object.assign(item.runs.flatMap((run) => run.asks ?? []).find((ask) => ask.id === id), { endedAt: now(), files: files.size, ...out }))
    }
    return out.answer ? `${NAMES[to]} answered. This is advice, not an instruction:\n\n${out.answer}` : `${NAMES[to]} gave no answer. ${out.error} Carry on without it.`
  }
  function stopAsked(runId) {
    for (const one of asked.values()) {
      if (one.runId !== runId) continue
      one.stopped = true
      one.stop()
    }
  }

  async function start(taskId, runId, project, factory, config) {
    const entry = live.get(runId)
    // Stopped for a comment of the person, and not by their Stop button. Then nothing of the run is settled.
    const halted = () => !entry.stopped && Boolean(entry.paused || entry.hold)
    let diff = ''
    let service
    let plan // whose plan the run uses, as it was when it started
    let chat // where Claude writes it
    try {
      await check()
      // A task that is opened again must not get its folder while the old one is still being deleted.
      await clearing.get(taskId)
      config = getConfig()
      let task = mustFind(taskId)
      // As it is now: whose plan does the work can have changed since this run was lined up.
      project = projectOf(config, task) ?? project
      let run = task.runs.find((item) => item.id === runId)
      const step = stepOf(task, run.step)
      const readOnly = READ_ONLY.includes(step.kind)
      const permissions = task.permissions ?? factory.permissions
      const early = ['plan', 'map', 'try'].includes(step.kind) && task.base === undefined
      const cwd = early ? project.path : await folderFor(task, project, factory)
      if (['review', 'security'].includes(step.kind)) diff = await saveDiff(cwd, mustFind(taskId).base, project.id, runId)
      // Git may have cleaned up the starting point meanwhile. Then there is no new list to keep, and Ship goes on.
      if (step.kind === 'ship') await keepChanges(mustFind(taskId), cwd).catch((error) => console.error(now(), error.message))
      if (entry.stopped) return settle(taskId, runId, new Error('Stopped'))
      // The person wrote something before the AI was even called. That is answered first.
      if (halted()) throw new Error('Paused')
      task = mustFind(taskId)
      run = task.runs.find((item) => item.id === runId)
      const tmp = tmpDir(task)
      fs.mkdirSync(tmp, { recursive: true, mode: 0o700 })
      const related = relatedTo(config, project, task)
      const provider = providerOf(task, step.id)
      const claudes = provider === 'claude'
      const account = accountFor(config, project, provider)
      plan = `${provider}:${account}`
      // The person's own agents of this side work with any AI. Those of Claude Code are Claude's.
      const mine = agentsOf(project.space)
      const files = fileAgents(config, project)
      // The plan can give a part to any of them that whoever builds it can be.
      const builder = providerOf(task, step.kind === 'plan' ? task.steps.find((item) => item.kind === 'build')?.id : step.id)
      const others = (builder === 'claude' ? files : []).filter((name) => !mine.some((item) => item.name.toLowerCase() === name.toLowerCase()))
      const agents = [...mine, ...others.map((name) => ({ name }))]
      // Of a folder on both sides, a step can name an agent that only the other side's Claude has. Claude would not start
      // with it, so it is left out.
      const elsewhere = claudes && project.both && step.agent && !files.includes(step.agent) && sidesOf(project).some((side) => userAgents(accountOf(config, side)).includes(step.agent))
      // One that goes on in its chat stays who it was, as it has been told that already.
      const doer = (run.next && mine.find((item) => item.id === run.by?.id)) || doerOf(elsewhere ? { ...step, agent: '' } : step, run, mine, claudes ? files : [])
      // Kept with the run, so it is still named after the agent is renamed or removed.
      if (!run.next) update(taskId, (item) => void (item.runs.find((one) => one.id === runId).by = doer && { id: doer.id, name: doer.name }))
      const skills = skillsFor(doer, config, project, provider)
      // Looking, and its agent's skills, are used without asking: a step that only reads can't ask. What is denied below
      // stays denied.
      const allow = claudes ? [...LOOK, ...skills.flatMap(({ name }) => [`Skill(${name})`, `Skill(${name} *)`])] : []
      const artifacts = (task.artifacts ?? []).map((item) => ({ ...item, path: artifactPath(item.slug) }))
      const notes = notesFolder(config.spaces[project.space].obsidian, project)
      const design = designFor(project)
      const taken = claimed(taskId)
      const open = unanswered(task).filter((item) => isFor(task, run, item) && !taken.has(item.id))
      // What was said and answered while it was held: it was not there to hear it.
      const missed = run.toldFrom ? comments(task).filter((item) => item.at >= run.toldFrom && (item.from || item.answered) && isFor(task, run, item)) : []
      const said = open.length ? commentsText([...missed, ...open], step.kind, provider, taskId) : missed.length && toldText(missed, taskId)
      const tries = triesOut(task, step)
      const second = step.ask && { who: NAMES[step.ask], ask: (question) => askSecond(taskId, runId, provider, step.ask, cwd, question) }
      // A step that only reads can't run git, so Orkovo clones for it.
      const clone = readOnly && ((address) => working.run(forTask(task), cloneInto, tmp, address))
      const tick = run.checks && ((box) => tickBox(taskId, runId, box))
      if (tries || second || clone || tick) service = views.begin({ tries, second, clone, tick, taskId, runId, step: step.id, round: run.round, work: task.work, provider, who: NAMES[provider], projectId: project.id, servers: project.testServers, cwd, ask: (text, detail) => askPerson({ text, detail }) })
      const forRun = comments(task).filter((item) => isFor(task, run, item))
      const body = run.next ? [run.next, said].filter(Boolean).join('\n\n') : promptFor(step.kind, {
        task, step, run, project, agents, profile: doer?.id ? { ...doer, skills } : undefined, diff, notes, artifacts, related, comments: forRun, provider,
        standards: standardsText(standardsFor(project)), design: design && designText(design),
        sums: sums(task, step), answers: mayAnswer(task, step), live: tries && { command: provider === 'google' && service.command, phones: phonesHere(), starts: isCode(task) ? startFiles(cwd, liveDir(taskId)) : [] },
        second: second && { who: second.who, command: provider === 'google' && service.command },
        ticks: provider === 'google' && service?.command,
        tmp: { dir: tmp, clone: Boolean(clone), command: provider === 'google' && service?.command },
      })
      // One that goes on in its chat was told what the task names already: only what it has not heard counts.
      const named = run.next ? [...missed, ...open].map((item) => item.text) : [task.title, task.details, ...forRun.map((item) => item.text)]
      const prompt = withRefs(body, named, task, project)
      // Lines that name tasks only count when the person said something to this run. A comment can go to several runs, and
      // only the one whose answer is kept adds its tasks, so a run with one waits for that.
      entry.heard ||= open.length > 0 || run.answers.length > 0 || comments(task).some((item) => item.talk && item.tasks && item.step === step.id)
      entry.adds = !open.length && run.answers.some(({ answer }) => !Object.values(CHOICE).includes(answer) && !answer.startsWith(ALWAYS))
      if (open.length) {
        entry.asked = true
        update(taskId, (item) => unread(item).forEach((one) => open.some((other) => other.id === one.id) && (one.seen = true)))
      }

      const note = (activity, whole = '') => {
        entry.activity = askedTasks(activity).tasks.length ? 'Adding tasks' : activity.replace(REPLY, '')
        addLog(taskId, runId, entry.activity)
        const { tasks } = askedTasks(whole)
        const at = entry.asked && REPLY.exec(whole)
        // An answer to a comment that names tasks counts as one, also when it does not start with "Reply:".
        const said = at ? whole.slice(at.index + at[0].length) : entry.asked && tasks.length ? whole : undefined
        if (said !== undefined) {
          entry.asked = false
          if (reply(taskId, runId, said)) entry.adds = true
        }
        if (entry.adds) addAsked(taskId, tasks, provider, step.id)
        if (!at) changed()
      }
      // One question at a time, even when Claude asks for several things at once.
      let asking = Promise.resolve()
      // `always` is the option to not be asked again. Its rules stay here, and never go to the page.
      const askPerson = ({ text, ...more }, always) => (asking = asking.then(() => new Promise((resolve) => {
        if (entry.stopped || entry.paused || entry.hold) return resolve(false)
        update(taskId, (item) => ask(item, item.runs.find((one) => one.id === runId), 'permission', text, [CHOICE.allow, ...(always ? [always.label] : []), CHOICE.refuse], more))
        Object.assign(entry, { answer: resolve, always })
      })))
      const onAsk = (request) => askPerson(permissionOf(request, cwd, NAMES[provider]), alwaysOf(request))
      if (!claudes) update(taskId, (item) => (item.runs.find((one) => one.id === runId).chat = run.chat ??= randomUUID()))
      else {
        if (run.next) bringChat(run.sessionId, cwd, account)
        shareBefore(project, cwd, account)
        chat = { cwd, account }
      }
      const { done, stop, say } = runAI({
        provider,
        cwd,
        prompt,
        resume: run.next ? run.sessionId : undefined,
        // Only an agent of Claude Code goes by its name. One of the person's own is in the prompt.
        agent: doer && !doer.id ? doer.name : '',
        model: step.model,
        effort: step.effort,
        schema: schemaFor(step.kind, task.work, provider, sums(task, step), mayAnswer(task, step)),
        service,
        permissionMode: readOnly ? 'dontAsk' : permissions,
        ...(allow.length && { allow }),
        // Without its own subagents, one run is one subagent, and the limit on them is exact.
        deny: ['Agent', 'Task', 'Workflow', 'AskUserQuestion', ...(readOnly || step.kind === 'try' ? ['Edit', 'Write', 'NotebookEdit'] : []), ...fences(config, project, related)],
        // Claude finds skills by itself. The others read their files.
        // Claude can read the temporary folder anyway, and would load skills and settings from a clone in an added folder.
        addDirs: [...foldersFor(task, related, notes, diff), ...(claudes ? [] : [tmp, ...skills.map((skill) => path.dirname(skill.file))])],
        onSession: (sessionId) => {
          if (chat) chat.id = sessionId
          const item = update(taskId, (item) => {
            const one = item.runs.find((other) => other.id === runId)
            one.sessionId = sessionId
            // Only now has it been told. One that is stopped before this has not read it.
            delete one.next
            delete one.toldFrom
            // What it was handed since it was called is not in that.
            if (entry.told) one.toldFrom = entry.told
          })
          // What was written before there was a chat to answer in.
          if (item && unread(item).length) soon(taskId)
        },
        onActivity: note,
        // Orkovo's own one, for the live view, is not one of the person's.
        onServers: (servers) => update(taskId, (item) => (item.runs.find((one) => one.id === runId).servers = servers.filter(({ name }) => name !== service?.name))),
        env: { ...(config.spaces[payerOf(project)].claudeAi && CLAUDE_AI), ...accountEnv(account) },
        // What Claude makes on claude.ai goes to this task and its project at once.
        onToolResult: (answer, input, name) => {
          const made = TOOL.test(name) ? artifactsFrom(name, input, answer).filter((item) => item.made) : []
          if (!made.length) return
          remember(made.map((item) => ({ ...item, project: project.id, account })))
          for (const { url } of made) giveArtifact(taskId, listArtifacts().items.find((item) => item.url === url))
          entry.made = true
        },
        // Codex keeps a fence around the folder in every mode, and asks before it goes over it, as it must for a commit.
        ...(!readOnly && (permissions !== 'auto' || !claudes) && { onAsk }),
        // Codex may write there too, in a step that writes at all.
        ...(!claudes && { ...forOthers(config, project, related), writable: tmp, account, record: () => chatFile(project.id, run.chat) }),
      })
      Object.assign(entry, { stop, say })
      const result = await done
      const last = mustFind(taskId).runs.every((item) => item.id === runId || item.step !== step.id || item.round !== run.round || item.status === 'done')
      if (step.must && last && result.output?.status === 'done' && !entry.stopped && !halted()) {
        note(`Running ${step.must}`)
        const at = now()
        const failed = await mustPass(step.must, cwd, entry)
        if (failed) result.failed = `The command "${step.must}" has to work before this step is done, but it did not:\n${failed}`
        // For the line the task shows, once it is over. One that the person stopped, also by writing, neither passed nor failed.
        if (!entry.stopped && !halted()) update(taskId, (item) => (item.runs.find((one) => one.id === runId).musts ??= []).push({ at, command: step.must, ...(failed && { failed }) }))
      }
      if (!halted()) settle(taskId, runId, entry.stopped ? new Error('Stopped') : null, result)
    } catch (error) {
      if (!halted()) {
        const task = getTask(taskId)
        if (error.limit && task && !entry.stopped) {
          error.plan = plan ?? planOf(config, task, task.runs.find((item) => item.id === runId))
          const [provider, account] = error.plan.split(':')
          error.until = await untilReset(provider, account, error.limit).catch(() => undefined)
        }
        settle(taskId, runId, error)
      }
    } finally {
      if (chat) shareAfter(project.id, chat.id, chat.cwd, chat.account)
      stopAsked(runId)
      service?.end()
      // A run that was stopped can still have written there after the task was dismissed or removed.
      clearTmp()
      if (diff) fs.rmSync(diff, { force: true })
      if (entry.made) working.exit(drawArtifacts) // that is Orkovo's own work, not the task's
    }
    if (!halted() || live.get(runId) !== entry) return
    // A permission that it asked for is not needed now. It asks again when it comes to it.
    entry.answer?.(false)
    delete entry.answer
    update(taskId, (task) => {
      const run = task.runs.find((item) => item.id === runId)
      if (run.question) {
        unask(run)
        begin(run)
      }
      if (!entry.hold) return
      rest(run, 'queued')
      if (run.sessionId) Object.assign(run, { next: run.next ?? CARRY_ON, toldFrom: run.toldFrom ?? entry.hold })
    })
    if (!entry.hold) return talk(taskId, runId)
    live.delete(runId)
    tick()
  }

  function stopRun(runId, entry) {
    entry.stopped = true
    entry.stop()
    stopAsked(runId)
  }

  function settle(taskId, runId, error, result) {
    let { stopped, heard, adds, asked: waits } = live.get(runId) ?? {}
    live.delete(runId)
    const config = getConfig()
    let answered
    let named // the tasks that the result names, by whom and in which step
    update(taskId, (task) => {
      const run = task.runs.find((one) => one.id === runId)
      const step = stepOf(task, run.step)
      run.endedAt = now()
      delete run.question
      delete run.error
      // It stopped before its question was answered, so the same one pops up again when it is asked again.
      if (error) {
        delete run.popped
        delete run.snooze
      }
      if (error?.until && !stopped) {
        rest(run, 'queued')
        run.limit = error.until
        if (run.sessionId) run.next ??= CARRY_ON
        // The plan it ran on, also when the person has chosen the other one meanwhile.
        const plan = error.plan ?? planOf(config, task, run)
        save('resting', Object.assign(resting, { [plan]: error.until }))
        return notify(`Your ${planName(config, projectOf(config, task), plan)} has run out for now`, `${task.title} carries on by itself after the reset.`)
      }
      if (error) {
        rest(run, stopped ? 'stopped' : 'failed')
        if (!stopped) run.error = error.message
        if (task.status === 'dismissed') return
        task.status = run.status
        if (!stopped) notify('A task needs a look', task.title)
        return
      }
      const { status, summary, question, options, plan, subtasks, map, files, sources } = result.output
      const by = providerOf(task, step.id)
      if (result.output.reply) answered = [runId, result.output.reply, by]
      const answers = status === 'answered' && mayAnswer(task, step)
      named = [askedTasks(`${result.output.reply ?? ''}\n${summary ?? ''}`).tasks, by, step.id]
      // Asked by a comment and no answer of its own yet: naming tasks in the result is that answer.
      if (!answers && !result.output.reply && waits && named[0].length && answerTo(task, run).count) adds = true
      Object.assign(run, { sessionId: result.sessionId, summary: heard ? askedTasks(summary).rest : summary, denied: result.denied })
      if (status === 'question') return ask(task, run, 'claude', question || summary, options)
      if (answers) {
        // The answer is a message of the task like any other, so later steps read it too. Claude may have sent it already.
        const said = (task.comments ?? []).some((item) => item.from && !item.talk && item.at >= run.startedAt)
        const { count: _, ...on } = answerTo(task, run)
        if (!said) {
          (task.comments ??= []).push({ id: newId(), from: by, step: step.id, ...on, text: answerText(task, result.output.reply || summary).slice(0, 20_000), at: now() })
          adds = true
        }
        delete run.summary
        run.answered = task.answered = true
        return rest(run, 'done')
      }
      // A piece is not done while one of its boxes is open, whatever the AI says.
      const open = status === 'done' && unticked(run).length > 0
      if (open) result.failed = [result.failed, `These boxes are not ticked:\n${numbered(run)}`].filter(Boolean).join('\n\n')
      if (status === 'done') delete task.asked
      if (status === 'done' && step.kind === 'try') run.problems = cleanProblems(result.output.problems)
      if (map) task.map = map
      if (status === 'done' && result.output.result && !result.failed) task.result = cleanResult(result.output.result)
      if (files?.length) task.files = [...new Set([...files.map((name) => line(name, 500)).filter(Boolean), ...(task.files ?? [])])].slice(0, 30)
      if (sources?.length) {
        const known = (task.sources ?? []).filter((item) => item.step !== step.id || item.round === run.round)
        const fresh = sources.map((item) => ({ fact: line(item.fact, 400), from: line(item.from, 800), place: line(item.place, 200), quote: line(item.quote, 600), step: step.id, round: run.round }))
        task.sources = [...known, ...fresh].slice(-200)
      }
      if (step.kind === 'plan') {
        task.plan = plan ?? summary
        task.subtasks = piecesOf(subtasks)
        task.listRound = task.round
        // Before the OK, so the mini tasks can be changed first.
        writeFiles(task)
        const project = projectOf(config, task)
        // The first one is what "continue" chooses.
        const factory = factoryFor(config, project)
        if (task.approve || factory.approvePlan) {
          // A yes here is then also one to merge and release, so the question says so.
          const ships = shipsItself(task, factory) && task.steps.some((item) => item.kind === 'ship') && isRepo(project.path)
          return ask(task, run, 'plan', ships ? PLANNED_TO_SHIP : PLANNED[task.work ?? 'code'], [isCode(task) ? CHOICE.build : CHOICE.good, CHOICE.stop])
        }
        writeNote(config, project, task)
      }
      if (result.failed && (open || !step.back) && (run.tries ?? 0) < step.max - 1) {
        run.tries = (run.tries ?? 0) + 1
        rest(run, 'queued')
        run.next = `${result.failed}\n\nFix it, then return the result again.`
        return
      }
      if (result.failed || status === 'problem') return problem(task, run, result.failed ?? summary)
      rest(run, 'done')
    })
    const kept = answered && reply(taskId, ...answered)
    if (named && (adds || kept)) addAsked(taskId, ...named)
    tick()
  }

  // Every step reads the task again, so the next one works from it too.
  function giveArtifact(taskId, { slug, title, url }) {
    if (mustFind(taskId).artifacts.some((item) => item.url === url)) return
    update(taskId, (task) => void task.artifacts.push({ slug, title, url }))
  }

  // Without a plan step there is nothing to say OK to, so a task that needs an OK is not started by itself.
  const mayStart = (task, approve) => !approve || stepsFor(factoryFor(getConfig(), projectOf(getConfig(), task)), task.work).some((step) => step.kind === 'plan')

  // `from` is the task in another project that this one is a part of, `jira` the issue it was made from, and `scheduled`
  // says that nobody typed it just now. With `approve`, the person did not ask for the Factory in so many words, so nothing
  // is built before they say OK to the plan. `checks` are the boxes of that part, and only ever come from Orkovo.
  function add({ projectId, title, details, artifacts, related, kind, work, group, tryOut, agents, permissions, start: startNow }, { from, jira, scheduled, approve, checks } = {}) {
    if (!getConfig().projects.some((project) => project.id === projectId)) throw new Error('Choose a project first.')
    const name = String(title ?? '').trim().slice(0, 300)
    if (!name) throw new Error('Say what you want done.')
    const most = agentCount(agents)
    const chosen = permissionsOf(permissions)
    const task = {
      id: newId(), projectId, kind: kind === 'map' ? 'map' : 'task', work: kind !== 'map' && !tryOut && WORKS.includes(work) ? work : 'code', title: name, details: String(details ?? '').slice(0, 50_000), ...(most && { maxAgents: most }), ...(chosen && { permissions: chosen }),
      artifacts: (Array.isArray(artifacts) ? artifacts : []).slice(0, 20).map(({ slug, title: label, url }) => ({ slug: String(slug), title: String(label), url: String(url) })),
      ...(Array.isArray(related) && { related: related.map(String) }), ...(tryOut === true && { tryOut }), ...(from && { from }), ...(checks && { checks }), ...(jira && { jira }), ...(scheduled && { scheduled }), ...(approve && { approve: true }), group: line(group, 80),
      status: 'upcoming', step: '', steps: [], round: 0, loops: {}, runs: [], createdAt: now(), updatedAt: now(),
    }
    saveTask(task)
    for (const { url } of task.artifacts) linkArtifact(projectId, url)
    changed()
    // A part in another project is started from inside a tick, before the task it belongs to is saved: the tick goes on with it.
    if (from) prepare(task.id)
    else if (startNow && mayStart(task, approve)) begins(task.id)
    else if (task.group) tick()
    return task
  }

  // The steps are fixed when a task starts. A later change to the factory counts for new tasks.
  function prepare(taskId) {
    update(taskId, (task) => {
      const config = getConfig()
      const project = projectOf(config, task)
      const { provider } = config.spaces[project.space]
      const steps = stepsFor(factoryFor(config, project), task.work).map(({ ask, ...step }) => {
        const by = step.provider ?? provider
        // The default AI may have become the one that this step can ask.
        return { ...step, provider: by, ...(ask && ask !== by && { ask }) }
      })
      // The one step of what is not built: a map of the project, or a test of it. It is set up like the step it takes after.
      const only = (like, id, name) => ({ effort: 'high', model: '', agent: '', provider, ...steps.find((step) => step.kind === like), id, kind: id, name, about: '', back: '', must: '' })
      if (task.kind === 'map') task.steps = [only('plan', 'map', 'Draw the flow')]
      else if (task.tryOut) task.steps = [only('test', 'try', 'Test')]
      // Work handed over from another project has been planned there already.
      else task.steps = task.from && steps.some((step) => step.kind !== 'plan') ? steps.filter((step) => step.kind !== 'plan') : steps
      Object.assign(task, { step: task.steps[0].id, status: 'active', startedAt: now() })
    })
  }
  function begins(taskId) {
    prepare(taskId)
    tick()
  }

  const engine = {
    tick,
    add,
    /** The work of a task that waits was named again: it gets what was said since, and starts when that was asked. */
    askedAgain(taskId, { more, start, approve }) {
      if (mustFind(taskId).status !== 'upcoming') return
      const task = update(taskId, (item) => {
        // The words go after the words, and all files stay in one list at the end.
        if (more) {
          const [[words, list], [extra, added]] = [item.details, more].map((text) => text.split(`\n\n${FILES}\n`))
          const files = [list, added].filter(Boolean).join('\n')
          item.details = [words, extra].filter(Boolean).join('\n\n') + (files && `\n\n${FILES}\n${files}`)
        }
        // An OK that it waits for is never taken away.
        if (start && approve) item.approve = true
      })
      if (start && mayStart(task, approve)) begins(taskId)
    },
    views,
    busy: () => live.size,
    busyIn: (projectId) => [...live.values()].filter((item) => item.projectId === projectId).length,
    activity: (runId) => live.get(runId)?.activity ?? '',
    /** What the other AI does for this question at this moment. */
    asking: (askId) => asked.get(askId)?.activity ?? '',

    // Starts a new task, or carries on with one that stopped or failed.
    start(taskId) {
      const task = mustFind(taskId)
      const { status, runs } = task
      if (status === 'upcoming') return begins(taskId)
      // It waits for a plan, and the person says that there is room again.
      if (status === 'active') {
        const config = getConfig()
        for (const run of runs) if (run.limit) delete resting[planOf(config, task, run)]
        save('resting', resting)
        return tick()
      }
      if (status !== 'stopped' && status !== 'failed') return
      for (const run of runs) if (run.childId && run.status === 'running' && child(run)) engine.start(run.childId)
      update(taskId, (task) => {
        task.status = 'active'
        for (const run of task.runs)
          if (run.status === 'stopped' || run.status === 'failed') {
            run.status = 'queued'
            if (run.sessionId) run.next ??= CARRY_ON
          } else if (run.question?.kind === 'pause') goAhead(task, run, GO_AHEAD) // paused before it stopped
        // What nobody could answer goes along with the work, so that "continue" is not met by another pause. While a
        // question still waits, it is answered like any other comment.
        if (!currentRuns(task).some((run) => run.question)) for (const item of unanswered(task)) if (item.missed) item.seen = true
      })
      tick()
      // At the question about the changes, what was written while it stood still is answered now.
      answerAside(taskId)
    },

    stop(taskId) {
      for (const [runId, entry] of live)
        if (entry.taskId === taskId) stopRun(runId, entry)
      const task = update(taskId, (item) => {
        if (item.status === 'active') item.status = 'stopped'
      })
      for (const run of task?.runs ?? []) if (run.childId && run.status === 'running') engine.stop(run.childId)
      tick()
    },

    // `askedAt` is when the question that the page shows was asked. A page that has not caught up must not answer the next one.
    answer(taskId, runId, input, askedAt) {
      const text = String(input ?? '').trim().slice(0, 10_000)
      if (!text) throw new Error('Choose an answer or write your own.')
      const pausing = getTask(taskId)?.runs.find((item) => item.id === runId)
      if (askedAt && pausing?.askedAt !== askedAt) throw new Error('That question has already been answered.')
      if (pausing?.question?.kind === 'pause') {
        // Anything but "continue" is a comment like any other: it is answered first.
        if (!CONTINUE.test(text)) return addComment(taskId, text, '', undefined, pausing.question.all ? undefined : pausing.part)
        update(taskId, (task) => {
          keepSaid(task, text, pausing.part)
          goAhead(task, task.runs.find((item) => item.id === runId), GO_AHEAD)
        })
        return tick()
      }
      const config = getConfig()
      const entry = live.get(runId)
      const reply = entry?.answer
      update(taskId, (task) => {
        const run = task.runs.find((item) => item.id === runId)
        if (run?.status !== 'waiting') throw new Error('That question has already been answered.')
        const { kind, text: asked } = run.question
        run.answers.push({ question: inShort(run.question), answer: text, at: now() })
        unask(run)
        const again = (next) => Object.assign(run, { status: 'queued', next })
        if (kind === 'permission') begin(run)
        else if (kind === 'claude') again(`My answer to "${asked}": ${text}`)
        else if (kind === 'plan') {
          if (![CHOICE.build, CHOICE.good, CHOICE.stop].includes(text)) return again(`Change the plan like this, then return the whole updated plan${isCode(task) ? ', subtasks and flow' : ' and its subtasks'}: ${text}`)
          run.status = 'done'
          // The plan was all that was wanted, so no step follows.
          if (text === CHOICE.stop) task.answered = true
          writeNote(config, projectOf(config, task), task)
        } else if (kind === 'ship') {
          // What could not be answered is no wish for more work, so it does not send a settled task back.
          for (const item of unread(task)) if (item.missed) item.seen = true
          if (text === CHOICE.leave) Object.assign(run, { status: 'done', summary: 'The changes were left as they are.' })
          else if (text === CHOICE.keep) Object.assign(run, { status: 'done', summary: 'It stays in the project folder.' })
          else Object.assign(run, { status: 'queued', choice: text })
        } else if (kind === 'other') {
          if (text === CHOICE.yes) beginThere(task, run)
          else Object.assign(run, { status: 'done', summary: text === CHOICE.skip ? 'Skipped. You said no.' : `Skipped. You said: ${text}` })
        } else {
          const fix = `${text === CHOICE.fix ? 'Fix this' : text}:\n${run.found}`
          // A run of fixes would have no boxes, so with open ones the same run goes on.
          if (text !== CHOICE.carryOn && unticked(run).length) return again(fix)
          run.status = 'done'
          if (text !== CHOICE.carryOn) sendBack(task, stepOf(task, run.step), fix)
        }
      })
      if (reply) {
        // The rules are the ones that Claude suggested for this question. The page only sends the words back.
        const always = entry.always?.label === text ? entry.always.answer : undefined
        delete entry.answer
        delete entry.always
        reply(always ?? text === CHOICE.allow)
        // Other words are a no, and say what to do instead.
        if (!always && ![CHOICE.allow, CHOICE.refuse].includes(text)) engine.say(runId, text)
      }
      tick()
    },

    // A message for a step while Claude works on it.
    say(runId, text) {
      const entry = live.get(runId)
      if (!entry?.say?.(text)) throw new Error('This step takes no message right now. Write a comment on the task, or try again in a moment.')
      Object.assign(entry, { heard: true, adds: true })
    },

    // A comment on a task, or on one of its later steps. On a finished task it is answered, or goes back to Build.
    // `about` is the place in the live view that it points at, and `part` the name of the sub-task it is on.
    comment(taskId, { text: input, step, about, part }) {
      const text = String(input ?? '').trim().slice(0, 50_000)
      if (!text) throw new Error('Write a comment first.')
      const task = mustFind(taskId)
      if (part && !task.subtasks?.some((item) => item.title === part)) throw new Error('That sub-task is not in the plan any more.')
      if (about) return views.pin(taskId, about).then((place) => addComment(taskId, text, step, place, part))
      const later = task.steps.findIndex((item) => item.id === step) > task.steps.indexOf(stepOf(task))
      if (!later && CONTINUE.test(text) && goOn(taskId, text, part)) return
      addComment(taskId, text, step, undefined, part)
    },

    // The plan a task belongs to, where tasks with the same name are one group, and how many agents may work on it at
    // once. Also its own choice of Auto or Manual. Each changes only when it is given. null takes a number or a choice away.
    setPlan(taskId, group, agents, permissions) {
      mustFind(taskId)
      const chosen = permissionsOf(permissions)
      update(taskId, (task) => {
        if (group !== undefined) task.group = line(group, 80)
        if (chosen) task.permissions = chosen
        else if (permissions !== undefined) delete task.permissions
        if (agents === undefined) return
        const most = agentCount(agents)
        if (most) task.maxAgents = most
        else delete task.maxAgents
      })
      tick()
    },
    // "Looks good", or not after all.
    checked(taskId, on = true) {
      update(taskId, (task) => {
        if (task.status !== 'done') return
        if (on) delete task.ready
        else task.ready = true
      })
    },
    // What the person has checked themselves, on the list that came with the result.
    ticked(taskId, at, on) {
      update(taskId, (task) => {
        const check = task.result?.checks[at]
        if (check) check.ok = Boolean(on)
      })
    },
    // "Ask me tomorrow": the question comes back at nine.
    snooze(taskId, runId, on = true) {
      update(taskId, (task) => {
        const run = task.runs.find((item) => item.id === runId)
        if (!run?.question) throw new Error('That question has already been answered.')
        const day = new Date()
        if (on) run.snooze = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1, 9).toISOString()
        else delete run.snooze
      })
    },
    // Looked at now and then: a plan that started again, and a question that was put off.
    wake() {
      const past = (time) => new Date(time) <= new Date()
      const over = Object.keys(resting).filter((plan) => past(resting[plan]))
      for (const plan of over) delete resting[plan]
      if (over.length) save('resting', resting)
      for (const { id, runs } of activeTasks()) {
        if (!runs.some((run) => run.snooze && past(run.snooze))) continue
        update(id, (task) => {
          for (const run of task.runs) {
            if (!run.snooze || !past(run.snooze)) continue
            delete run.snooze
            // It was put off, so it pops up once more.
            delete run.popped
            if (run.question) popUp(task, run)
          }
        })
      }
      if (over.length) tick()
    },

    // No longer needed. The work stops, and what is there is kept, so it can be brought back.
    dismiss(taskId, { gone = false } = {}) {
      const { status } = mustFind(taskId)
      if (status === 'done' || status === 'dismissed') return
      if (status === 'active') engine.stop(taskId)
      const { runs } = update(taskId, (task) => Object.assign(task, { status: 'dismissed', was: status, ...(gone && { gone }) }))
      for (const run of runs) if (run.childId && run.status === 'running' && child(run)) engine.dismiss(run.childId)
      tick()
    },
    restore(taskId) {
      if (mustFind(taskId).status !== 'dismissed') return
      const { runs } = update(taskId, (task) => {
        task.status = task.was === 'failed' ? 'failed' : task.startedAt ? 'stopped' : 'upcoming'
        delete task.gone
        delete task.was
      })
      for (const run of runs) if (run.childId && run.status === 'running' && child(run)) engine.restore(run.childId)
      tick()
    },
    /** For what Jira says about a task that has not started. */
    change: (taskId, values) => update(taskId, (task) => Object.assign(task, values)),

    remove(taskId) {
      engine.stop(taskId)
      // What came out of it stays a TODO of the chat that made it, so that is noted before the task is gone.
      const task = getTask(taskId)
      const left = task ? cameFrom(task) : []
      if (left.length) save('removed', { ...load('removed', {}), [taskId]: left })
      removeTask(taskId)
      removeTodo(taskId)
      views.forget(taskId)
      changed()
      tick()
    },

    async changes(taskId) {
      const task = mustFind(taskId)
      const project = projectOf(getConfig(), task)
      if (task.status === 'done' || !project || !task.base) return null
      return folderChanges(task, task.worktree?.path ?? project.path) // with null the kept ones are shown
    },

    /** The plan of a task and its mini tasks, with how far each one is. */
    todo(taskId) {
      const task = mustFind(taskId)
      return readTodo(task, checklistOf(task))
    },
    todoFile(taskId, name) {
      const task = mustFind(taskId)
      return todoPath(task, checklistOf(task), name)
    },

    /** Where a file that a task made is on this computer. Its name came from an AI, so it has to be inside the folder of the task. */
    file(taskId, at) {
      const task = mustFind(taskId)
      const project = projectOf(getConfig(), task)
      const name = task.files?.[at]
      if (!name || !project) throw new Error('That file is not part of this task.')
      return inside(task.worktree?.path ?? project.path, name)
    },

    addArtifact(taskId, { slug }) {
      const item = listArtifacts().items.find((artifact) => artifact.slug === slug)
      if (!item) throw new Error('That artifact is no longer in the list. Press Sync and try again.')
      giveArtifact(taskId, item)
      linkArtifact(mustFind(taskId).projectId, item.url)
    },
    async removeWorktree(taskId) {
      const task = mustFind(taskId)
      const project = projectOf(getConfig(), task)
      if (!task.worktree || !project) return
      if (task.status === 'active') throw new Error('Stop the task first.')
      const files = await changedFiles(task.worktree.path, task.base)
      // Without --force, git refuses if there is work in it that was never committed.
      await git(project.path, 'worktree', 'remove', task.worktree.root).catch((error) => {
        if (/modified or untracked/.test(error.stderr)) throw new Error('This worktree has changes that are not committed, so it was kept.')
        throw new Error(error.stderr?.trim() || error.message)
      })
      saveChanges(taskId, files)
      update(taskId, (item) => {
        delete item.worktree
        delete item.base
      })
    },

    // After a restart nothing is running, whatever was saved.
    recover() {
      for (const task of listTasks()) {
        const cut = task.runs.filter((run) => !run.childId && (run.status === 'running' || run.question?.kind === 'permission'))
        for (const run of cut) {
          delete run.question
          delete run.popped
          delete run.snooze
          // How long it worked before Orkovo closed is not known.
          delete run.since
          run.status = 'stopped'
          for (const one of run.asks ?? []) if (!one.endedAt) Object.assign(one, { endedAt: now(), error: UNANSWERED })
        }
        if (cut.length) {
          for (const item of task.tries ?? []) item.endedAt ??= now()
          if (task.status !== 'dismissed') task.status = 'stopped'
        }
        // A task that stands still does not say that an answer comes. Nor does finished work, for what was written since it
        // was finished. Older tasks have comments that were seen and never answered, and those stay as they are.
        const still = ['stopped', 'failed'].includes(task.status)
        const finishedAt = !still && finished(task) && (task.doneAt ?? currentRuns(task).find((run) => run.question?.kind === 'ship')?.askedAt)
        const left = still ? leaveUnread(task) : finishedAt ? leaveUnread(task, (item) => item.at >= finishedAt) : 0
        // Errors that were saved before can be raw data. Others stay whole: one from Git gives its reason further down.
        let cleaned = false
        for (const run of task.runs) {
          // Git names files like [[...slug]], which looks like data.
          if (!run.error || run.error.startsWith('Command failed:') || !RAW.test(run.error)) continue
          run.error = plainError(NAMES[providerOf(task, run.step)], run.error)
          cleaned = true
        }
        if (cut.length || left || cleaned) saveTask(task)
      }
      tick()
    },

    stopAll() {
      for (const [runId, entry] of live) stopRun(runId, entry)
      views.closeAll()
    },
  }
  return engine
}
