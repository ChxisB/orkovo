// Moves tasks through the steps of the factory. A step can send the work back, so it is fixed and checked again.
// tick() looks at what is saved and does whatever comes next, so a restart loses nothing.
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { HOME, accountEnv } from './home.mjs'
import { chatFile } from './accounts.mjs'
import { WINDOWS, endAll } from './run.mjs'
import { NAMES, accountOf, activeTasks, addLog, factoryFor, getConfig, WORKS, getTask, line, listTasks, load, newId, removeTask, save, saveChanges, saveTask, stepsFor } from './store.mjs'
import { agentsIn, bringChat, git, isRepo, userAgents } from './project.mjs'
import { changedFiles, snapshot } from './changes.mjs'
import { TOOL, artifactPath, artifactsFrom, linkArtifact, listArtifacts, remember } from './artifacts.mjs'
import { notesFolder, savePlanNote } from './machine.mjs'
import { describe } from './claude.mjs'
import { ASKED, ASKS, askedFor, cleanProblems, cleanResult, schemaFor, commentsText, promptFor, spotText, sums } from './prompts.mjs'
import { dueInPlans } from './next.mjs'
import { standardsFor, standardsText } from './standards.mjs'
import { CLAUDE_AI, designFor, designText } from './designs.mjs'
import { createLive, liveDir } from './live.mjs'
import { phonesHere, startFiles } from './phones.mjs'

export const CHOICE = {
  build: 'Build it', leave: 'Leave the changes as they are', carryOn: 'Carry on anyway', fix: 'Fix these',
  allow: 'Allow', refuse: 'No', yes: 'Yes, do it', skip: 'No, skip it',
  good: 'Looks good, go ahead', keep: 'Keep it in the project folder',
}
const isCode = (task) => (task.work ?? 'code') === 'code'
// What the person agrees to before the work starts.
const PLANNED = { code: 'The plan is ready. Should it be built?', document: 'The outline is ready. Should it be written?', research: 'These are the questions to answer. Should they be looked up?', other: 'The plan is ready. Should it be done like this?' }
const READ_ONLY = ['plan', 'review', 'security', 'map']
// A test of the project as it is changes no file, so it neither waits for the folder nor keeps others out of it.
const leavesFolder = (kind) => kind === 'try' || READ_ONLY.includes(kind)
// The steps that try out what was made, where the person can watch.
const triesOut = (task, { kind }) => kind === 'own' || kind === 'try' || kind === (isCode(task) ? 'test' : 'review')
// Whether this step may find that there is nothing to do but answer: at the start of what a person typed, and after a
// comment on finished work. What comes from a schedule, Jira, a plan or another project is always work.
const mayAnswer = (task, { kind }) => (task.asked ? kind === 'plan' || kind === 'build' : kind === 'plan' && !task.round && !task.scheduled && !task.jira && !task.group && !task.from)
const built = (task) => task.runs.some((run) => run.kind === 'build' && run.status === 'done' && !run.answered)
const CARRY_ON = 'You were interrupted. Carry on from where you stopped and return the result.'
const UNANSWERED = 'Stopped before it answered.'
const REPLY = /(?:^|\n)\**Reply:\**\s*/i
const now = () => new Date().toISOString()
const since = (time) => (time ? Date.now() - new Date(time) : 0)
export const stepOf = (task, id = task.step) => task.steps.find((step) => step.id === id)
export const providerOf = (task, id) => stepOf(task, id)?.provider ?? 'claude'

// The sub-tasks of a plan are told apart by their names, so no two have the same one.
const piecesOf = (list) => (Array.isArray(list) ? list : []).reduce((done, item, at) => {
  const name = line(item?.title, 200) || `Part ${at + 1}`
  let title = name
  for (let n = 2; done.some((other) => other.title === title); n++) title = `${name} (${n})`
  return [...done, { ...item, title }]
}, [])

/** The checklist of a task: the sub-tasks of its plan, how far each one is, and how many comments are about it. */
export function checklistOf({ subtasks = [], runs = [], comments = [], status, listRound = 0 }) {
  // A task from before the runs said which sub-task they do has only their names to go by.
  const old = !runs.some((run) => run.part)
  return subtasks.map(({ title }) => {
    const run = runs.findLast((item) => item.round >= listRound && (old ? item.kind === 'build' && item.title : item.part) === title)
    const state = status === 'done' || run?.status === 'done' ? 'done' : !run || run.status === 'queued' ? 'todo' : { running: 'now', waiting: 'you' }[run.status] ?? run.status
    return { title, state, comments: comments.filter((item) => item.part === title).length }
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

// Claude Code itself holds to these rules, for its own tools and for the shell commands it can read.
// A changed project is only ever changed by a task of its own, so from here every other project is read-only at most.
export function fences(config, project, related) {
  const rule = (tool, dir) => `${tool}(/${rulePath(dir)}/**)`
  // What Orkovo itself remembers, such as its sign-in to Jira, is no business of a task.
  const own = ['orkovo.db*', 'server.json'].flatMap((name) => ['Read', 'Edit'].map((tool) => `${tool}(/${rulePath(HOME)}/${name})`))
  return own.concat(closedTo(config, project, related).flatMap(({ path: dir, look }) => (look ? [rule('Edit', dir)] : [rule('Read', dir), rule('Edit', dir)])))
}
// The projects that this one must leave alone. Those with `look` can be read.
function closedTo(config, project, related) {
  const holds = (outer, inner) => (inner + path.sep).startsWith(outer + path.sep)
  return config.projects.filter((other) => other !== project && !holds(other.path, project.path) && !holds(project.path, other.path))
    .map((other) => ({ path: other.path, look: related.some((item) => item.id === other.id) }))
}
/** The same fences for OpenAI and Google, as plain folders and files. */
export const forOthers = (config, project, related) => ({
  closed: [...closedTo(config, project, related), ...['orkovo.db', 'orkovo.db-wal', 'orkovo.db-shm', 'server.json'].map((name) => ({ path: path.join(HOME, name) }))],
})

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

// `pause` is how long a comment waits, so that a few in a row reach Claude together.
// `check` runs before a step, so that no step uses an account that the other side signed in to meanwhile.
export function createFactory({ runAI, changed, notify, drawArtifacts, usage = async () => [], pause = 4000, check = async () => {} }) {
  const live = new Map() // run id -> { taskId, projectId, activity, stop, say, answer, asked }
  const asked = new Map() // id of a question -> { runId, activity, stop } of the AI of another company that answers it
  // The plans that have run out, and when they start again. Kept, so work carries on after a restart too.
  const resting = load('resting', {})
  const planOf = (config, task, run) => {
    const provider = providerOf(task, run.step)
    return `${provider}:${accountOf(config, projectOf(config, task)?.space, provider)}`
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
  const views = createLive({ update, changed })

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
  function ask(task, run, kind, text, options = []) {
    rest(run, 'waiting')
    run.question = { kind, text, options }
    run.askedAt = now()
    notify('Your answer is needed', task.title)
  }
  function unask(run) {
    run.waited += since(run.askedAt)
    delete run.question
    delete run.askedAt
    delete run.snooze
  }

  function makeRuns(task, step, project, related) {
    const again = task.round > 0
    if (step.kind === 'build') {
      const planned = task.runs.some((run) => run.kind === 'plan' && run.round === task.round)
      if (again && !planned && task.runs.some((run) => run.step === step.id)) return [newRun(task, step, 'Make fixes', { details: task.found })]
      const first = task.steps.find((item) => item.kind === 'build') === step
      if (!first) return [newRun(task, step, step.name, { details: step.about })]
      const list = task.subtasks?.length ? task.subtasks : [{ title: task.title, details: task.details }]
      const runs = list.map((item) => {
        const name = String(item.project ?? '').trim().toLowerCase()
        const other = name && name !== project.name.toLowerCase() && related.find((one) => one.name.toLowerCase() === name)
        return newRun(task, step, item.title, { details: item.details, agent: item.agent ?? '', ...(task.subtasks?.length && { part: item.title }), ...(other && { projectId: other.id }) })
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

  // The first time round counts too: with 3 rounds, the work goes back twice.
  function problem(task, run, found) {
    const step = stepOf(task, run.step)
    run.found = found
    if (!step.back || (task.loops[step.id] ?? 0) >= step.max - 1) {
      const times = step.back ? `After ${step.max} rounds, ${step.name} still finds a problem.` : `${step.name} found a problem.`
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
  // Whether this run is one to get a comment. One on a sub-task is for who does that sub-task, while that is still to
  // come. A part that is done in a related project takes no comments, so then the others get it.
  const isFor = (task, run, { part }) => !part || run.part === part || !currentRuns(task).some((other) => other.part === part && other.status !== 'done' && !other.projectId)
  const onPart = ({ part }) => (part ? `(On the sub-task "${part}") ` : '')

  // Goes back for what the person wrote: to Build, or to the first step when nothing was built yet, so it is decided again
  // whether there is work to do. False when there is nothing to go back for.
  function reopen(task) {
    const wishes = unread(task).map((item) => onPart(item) + item.text + (item.about ? spotText(task.id, item.about) : '')).join('\n\n')
    const to = task.answered && !built(task) ? task.steps[0] : task.steps.find((step) => step.kind === 'build') ?? task.steps.find((step) => step.kind !== 'ship')
    if (!wishes || !to) return false
    const asked = { done: task.status === 'done', ready: Boolean(task.ready) }
    task.loops = {}
    goBack(task, to.id, wishes)
    task.asked = asked
    return true
  }

  // Brings new comments to Claude while it works, or while its question waits. The rest goes along with the next run that starts.
  // shortcut: a part that is built in a related project does not get them. Its own task there takes comments.
  function pickUp(task) {
    const fresh = unread(task)
    if (!fresh.length) return
    const runs = currentRuns(task)
    const told = new Set()
    for (const run of runs) {
      const mine = fresh.filter((item) => isFor(task, run, item))
      if (!mine.length || !live.get(run.id)?.say?.(commentsText(mine, run.kind, providerOf(task, run.step), task.id))) continue
      live.get(run.id).asked = true
      for (const item of mine) told.add(item)
    }
    if (told.size) return told.forEach((item) => (item.seen = true))
    const run = runs.find((item) => item.question && fresh.some((comment) => isFor(task, item, comment)))
    if (run?.question.kind === 'ship') {
      if (!reopen(task)) return
      unask(run)
      Object.assign(run, { status: 'done', summary: 'You wrote something first.' })
    } else if (run && run.question.kind !== 'other' && run.sessionId) {
      unask(run)
      delete run.found
      Object.assign(run, { status: 'queued', next: 'The person did not answer your question yet, but wrote a comment. Do what it asks if that belongs to this step, such as changing the plan. Then return the whole result again, with your question if you still need the answer.' })
    }
  }
  // Marks what a run was told as answered. An answer to comments on one sub-task belongs to it too.
  function answerTo(task, run) {
    const open = unanswered(task).filter((item) => item.seen && isFor(task, run, item))
    for (const item of open) item.answered = true
    const part = open[0]?.part
    return { count: open.length, ...(part && open.every((item) => item.part === part) && { part }) }
  }
  function reply(taskId, runId, text, from = 'claude') {
    update(taskId, (task) => {
      const run = task.runs.find((item) => item.id === runId)
      // Of several runs that got the same comment, the first one answers it.
      const { count, ...on } = answerTo(task, run)
      if (count) task.comments.push({ id: newId(), from, step: run.step, ...on, text: text.trim().slice(0, 5000), at: now() })
    })
  }
  let picking
  function addComment(taskId, text, step, about, part) {
    update(taskId, (task) => {
      const later = !part && task.status !== 'done' && stepOf(task, step ?? '')
      ;(task.comments ??= []).push({ id: newId(), step: later ? step : '', text, at: now(), ...(about && { about }), ...(part && { part }) })
      if (task.status === 'done') reopen(task)
    })
    clearTimeout(picking)
    picking = setTimeout(tick, pause)
  }

  const apart = (task, project, factory) => isCode(task) && isRepo(project.path) && (factory.worktrees || Boolean(task.from))

  // Takes one step forward if it can. Returns true if it changed the task.
  function advance(task, config, project, factory, others) {
    const step = stepOf(task)
    const runs = currentRuns(task)
    if (runs.length && !runs.every((run) => run.status === 'done')) return false
    if (!runs.length) {
      if (step.kind === 'ship' && reopen(task)) return true
      if (!leavesFolder(step.kind) && !task.worktree && !apart(task, project, factory)) {
        // Two tasks editing one folder would mix up their changes, so the second one waits.
        // One that waits itself holds nothing up. Else two tasks could wait for each other for ever.
        const other = others.find((item) => item.id !== task.id && item.projectId === task.projectId && !item.worktree && !item.heldBy && item.runs.some((run) => !leavesFolder(run.kind)))
        const moved = (task.heldBy ?? '') !== (other?.title ?? '')
        task.heldBy = other?.title ?? ''
        if (other) return moved
      }
      const made = makeRuns(task, step, project, relatedTo(config, project, task))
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
    if (task.base) changedFiles(task.worktree?.path ?? project.path, task.base).then((files) => (saveChanges(task.id, files), changed()), (error) => console.error(now(), error.message))
    notify(task.kind === 'map' ? 'Map ready' : task.ready ? 'Ready to check' : task.answered ? 'Answered' : 'Task done', task.title)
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
    run.childId = add({ projectId: run.projectId, title: run.title, details: `${run.details ?? ''}\n\nThis is part of a bigger task in another project: ${task.title}`, group: task.group }, { from: { taskId: task.id, runId: run.id } }).id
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
    } else {
      rest(run, 'failed')
      delete run.childId
      run.error = 'The task in the related project was removed.'
      task.status = 'failed'
    }
    return true
  }

  function tick() {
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
      pickUp(task)
      while (task.status === 'active' && advance(task, config, project, factory, others));
      const starting = []
      for (const run of currentRuns(task)) {
        if (task.status !== 'active' || run.status !== 'queued') continue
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
        if ([...live.values()].filter((item) => item.projectId === project.id).length >= factory.maxSubagents) break
        begin(run)
        live.set(run.id, { taskId: task.id, projectId: project.id, activity: 'Starting', stop() {} })
        starting.push(run.id)
      }
      if (JSON.stringify(task) === before) continue
      store(task)
      // Another one may have waited for it: the next in its plan, the task it is part of, or one in the same folder.
      if (task.status === 'done') again = true
      for (const id of starting) queueMicrotask(() => start(task.id, id, project, factory, config))
    }
    if (again) queueMicrotask(tick)
  }

  // ---- the folder a task works in -------------------------------------------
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

  async function saveDiff(cwd, base, runId) {
    if (!base) return ''
    const [diff, extra] = await Promise.all([git(cwd, 'diff', base.commit), git(cwd, 'ls-files', '--others', '--exclude-standard')])
    const target = path.join(HOME, 'runs', `${runId}.diff`)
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
    try {
      await check()
      const config = getConfig()
      const project = projectOf(config, task)
      const related = relatedTo(config, project, task)
      const account = accountOf(config, project.space, to)
      const plan = `${to}:${account}`
      if (restsUntil(plan)) throw Object.assign(new Error(), { limit: true, known: true })
      if (one.stopped) throw new Error(UNANSWERED)
      const { done, stop } = runAI({
        provider: to, cwd, schema: ASKED,
        prompt: askedFor({ from: NAMES[from], project, related, question }),
        permissionMode: 'dontAsk',
        ...(to === 'claude' ? { tools: 'Read,Grep,Glob', quick: true } : { ...forOthers(config, project, related), account }),
        deny: ['Agent', 'Task', 'Workflow', 'AskUserQuestion', 'Edit', 'Write', 'NotebookEdit', ...fences(config, project, related)],
        addDirs: related.map((item) => item.path),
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
      late = setTimeout(() => ((one.late = true), stop()), 10 * 60_000)
      out.answer = String((await done).output?.summary ?? '').trim().slice(0, 10_000)
      if (!out.answer) throw new Error('It came back without an answer.')
    } catch (error) {
      delete out.answer
      out.error = one.stopped ? UNANSWERED : one.late ? 'It took longer than 10 minutes.' : error.limit ? `Your ${NAMES[to]} plan has run out for now.` : line(error.message, 1000).replace(/[^.!?]$/, '$&.')
      if (error.limit && !error.known && !one.stopped) {
        const plan = `${to}:${accountOf(getConfig(), projectOf(getConfig(), task)?.space, to)}`
        const until = await untilReset(...plan.split(':'), error.limit).catch(() => undefined)
        if (until) save('resting', Object.assign(resting, { [plan]: until }))
      }
    } finally {
      clearTimeout(late)
      asked.delete(id)
      // Until it does something new, the task would still say that it is asking.
      if (live.has(runId)) live.get(runId).activity = out.answer ? 'Reading the answer' : 'Carrying on'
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
    let diff = ''
    let service
    try {
      await check()
      config = getConfig()
      let task = mustFind(taskId)
      let run = task.runs.find((item) => item.id === runId)
      const step = stepOf(task, run.step)
      const readOnly = READ_ONLY.includes(step.kind)
      const early = ['plan', 'map', 'try'].includes(step.kind) && task.base === undefined
      const cwd = early ? project.path : await folderFor(task, project, factory)
      if (['review', 'security'].includes(step.kind)) diff = await saveDiff(cwd, mustFind(taskId).base, runId)
      if (entry.stopped) return settle(taskId, runId, new Error('Stopped'))
      task = mustFind(taskId)
      run = task.runs.find((item) => item.id === runId)
      const related = relatedTo(config, project, task)
      const provider = providerOf(task, step.id)
      const claudes = provider === 'claude'
      const account = accountOf(config, project.space, provider)
      // Agents are Claude's. The plan can give a part to one if Claude is who builds it.
      const agents = providerOf(task, step.kind === 'plan' ? task.steps.find((item) => item.kind === 'build')?.id : step.id) !== 'claude' ? [] : [...new Set([...agentsIn(path.join(project.path, '.claude/agents')), ...userAgents(accountOf(config, project.space))])]
      const artifacts = (task.artifacts ?? []).map((item) => ({ ...item, path: artifactPath(item.slug) }))
      const notes = notesFolder(config.spaces[project.space].obsidian, project)
      const design = designFor(project)
      const open = unanswered(task).filter((item) => isFor(task, run, item))
      const tries = triesOut(task, step)
      const second = step.ask && { who: NAMES[step.ask], ask: (question) => askSecond(taskId, runId, provider, step.ask, cwd, question) }
      if (tries || second) service = views.begin({ tries, second, taskId, runId, step: step.id, round: run.round, work: task.work, provider, who: NAMES[provider], projectId: project.id, servers: project.testServers, cwd, ask: (...question) => askPerson(...question) })
      const prompt = run.next ? [run.next, open.length && commentsText(open, step.kind, provider, taskId)].filter(Boolean).join('\n\n') : promptFor(step.kind, {
        task, step, run, project, agents, diff, notes, artifacts, related, comments: comments(task).filter((item) => isFor(task, run, item)), provider,
        standards: standardsText(standardsFor(project)), design: design && designText(design),
        sums: sums(task, step), answers: mayAnswer(task, step), live: tries && { command: provider === 'google' && service.command, phones: phonesHere(), starts: isCode(task) ? startFiles(cwd, liveDir(taskId)) : [] },
        second: second && { who: second.who, command: provider === 'google' && service.command },
      })
      if (open.length) {
        entry.asked = true
        update(taskId, (item) => unread(item).filter((one) => isFor(item, run, one)).forEach((one) => (one.seen = true)))
      }

      const note = (activity, whole = '') => {
        entry.activity = activity.replace(REPLY, '')
        addLog(taskId, runId, entry.activity)
        const at = entry.asked && REPLY.exec(whole)
        if (!at) return changed()
        entry.asked = false
        reply(taskId, runId, whole.slice(at.index + at[0].length))
      }
      // One question at a time, even when Claude asks for several things at once.
      let asking = Promise.resolve()
      const askPerson = (text, detail) => (asking = asking.then(() => new Promise((resolve) => {
        if (entry.stopped) return resolve(false)
        update(taskId, (item) => {
          const waiting = item.runs.find((one) => one.id === runId)
          ask(item, waiting, 'permission', text, [CHOICE.allow, CHOICE.refuse])
          waiting.question.detail = detail
        })
        entry.answer = resolve
      })))
      // Shown whole, so the person says yes to what really runs and not to Claude's own description of it.
      const onAsk = (request) => askPerson(`${NAMES[provider]} wants to do this: ${describe(request.tool_name, request.input)}`, request.tool_name === 'Bash' ? String(request.input.command) : JSON.stringify(request.input, null, 2))
      if (!claudes) update(taskId, (item) => (item.runs.find((one) => one.id === runId).chat = run.chat ??= randomUUID()))
      else if (run.next) bringChat(run.sessionId, cwd, account)
      const { done, stop, say } = runAI({
        provider,
        cwd,
        prompt,
        resume: run.next ? run.sessionId : undefined,
        // "Let Claude choose" on Build means the plan's pick, if that agent exists.
        agent: step.agent || (agents.includes(run.agent) ? run.agent : ''),
        model: step.model,
        effort: step.effort,
        schema: schemaFor(step.kind, task.work, provider, sums(task, step), mayAnswer(task, step)),
        service,
        permissionMode: readOnly ? 'dontAsk' : factory.permissions,
        // A step that only reads can't ask. Facts are checked where they came from, and packages in the public lists.
        ...(readOnly && (!isCode(task) || step.kind === 'security') && { allow: ['WebSearch', 'WebFetch'] }),
        // Without its own subagents, one run is one subagent, and the project's limit is exact.
        deny: ['Agent', 'Task', 'Workflow', 'AskUserQuestion', ...(readOnly || step.kind === 'try' ? ['Edit', 'Write', 'NotebookEdit'] : []), ...fences(config, project, related)],
        addDirs: [...related.map((item) => item.path), ...(diff ? [path.dirname(diff)] : []), ...(notes ? [notes] : []), ...[artifacts.some((item) => item.path) && 'artifacts', 'files', `live/${taskId}`].filter(Boolean).map((name) => path.join(HOME, name)).filter((dir) => fs.existsSync(dir))],
        onSession: (sessionId) => update(taskId, (item) => (item.runs.find((one) => one.id === runId).sessionId = sessionId)),
        onActivity: note,
        env: { ...(config.spaces[project.space].claudeAi && CLAUDE_AI), ...accountEnv(account) },
        // What Claude makes on claude.ai goes to this task and its project at once.
        onToolResult: (answer, input, name) => {
          const made = TOOL.test(name) ? artifactsFrom(name, input, answer).filter((item) => item.made) : []
          if (!made.length) return
          remember(made.map((item) => ({ ...item, project: project.id, account })))
          for (const { url } of made) giveArtifact(taskId, listArtifacts().items.find((item) => item.url === url))
          entry.made = true
        },
        // Codex keeps a fence around the folder in every mode, and asks before it goes over it, as it must for a commit.
        ...(!readOnly && (factory.permissions !== 'auto' || !claudes) && { onAsk }),
        ...(!claudes && { ...forOthers(config, project, related), account, record: () => chatFile(project.id, run.chat) }),
      })
      Object.assign(entry, { stop, say })
      const result = await done
      const last = mustFind(taskId).runs.every((item) => item.id === runId || item.step !== step.id || item.round !== run.round || item.status === 'done')
      if (step.must && last && result.output.status === 'done' && !entry.stopped) {
        note(`Running ${step.must}`)
        const failed = await mustPass(step.must, cwd, entry)
        if (failed) result.failed = `The command "${step.must}" has to work before this step is done, but it did not:\n${failed}`
      }
      settle(taskId, runId, entry.stopped ? new Error('Stopped') : null, result)
    } catch (error) {
      const task = getTask(taskId)
      if (error.limit && task && !entry.stopped) {
        const [provider, account] = planOf(config, task, task.runs.find((item) => item.id === runId)).split(':')
        error.until = await untilReset(provider, account, error.limit).catch(() => undefined)
      }
      settle(taskId, runId, error)
    } finally {
      stopAsked(runId)
      service?.end()
      if (diff) fs.rmSync(diff, { force: true })
      if (entry.made) drawArtifacts()
    }
  }

  function stopRun(runId, entry) {
    entry.stopped = true
    entry.stop()
    stopAsked(runId)
  }

  function settle(taskId, runId, error, result) {
    const stopped = live.get(runId)?.stopped
    live.delete(runId)
    const config = getConfig()
    let answered
    update(taskId, (task) => {
      const run = task.runs.find((one) => one.id === runId)
      const step = stepOf(task, run.step)
      run.endedAt = now()
      delete run.next
      delete run.question
      delete run.error
      if (error?.until && !stopped) {
        rest(run, 'queued')
        run.limit = error.until
        if (run.sessionId) run.next = CARRY_ON
        save('resting', Object.assign(resting, { [planOf(config, task, run)]: error.until }))
        return notify(`Your ${NAMES[providerOf(task, run.step)]} plan has run out for now`, `${task.title} carries on by itself after the reset.`)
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
      if (result.output.reply) answered = [runId, result.output.reply, providerOf(task, step.id)]
      Object.assign(run, { sessionId: result.sessionId, summary, denied: result.denied })
      if (status === 'question') return ask(task, run, 'claude', question || summary, options)
      if (status === 'answered' && mayAnswer(task, step)) {
        // The answer is a message of the task like any other, so later steps read it too. Claude may have sent it already.
        const said = (task.comments ?? []).some((item) => item.from && item.at >= run.startedAt)
        const { count: _, ...on } = answerTo(task, run)
        if (!said) (task.comments ??= []).push({ id: newId(), from: providerOf(task, step.id), step: step.id, ...on, text: String(result.output.reply || summary).trim().slice(0, 20_000), at: now() })
        delete run.summary
        run.answered = task.answered = true
        return rest(run, 'done')
      }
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
        const project = projectOf(config, task)
        if (task.approve || factoryFor(config, project).approvePlan) return ask(task, run, 'plan', PLANNED[task.work ?? 'code'], [isCode(task) ? CHOICE.build : CHOICE.good])
        writeNote(config, project, task)
      }
      if (result.failed && !step.back && (run.tries ?? 0) < step.max - 1) {
        run.tries = (run.tries ?? 0) + 1
        rest(run, 'queued')
        run.next = `${result.failed}\n\nFix it, then return the result again.`
        return
      }
      if (result.failed || status === 'problem') return problem(task, run, result.failed ?? summary)
      rest(run, 'done')
    })
    if (answered) reply(taskId, ...answered)
    tick()
  }

  // Every step reads the task again, so the next one works from it too.
  function giveArtifact(taskId, { slug, title, url }) {
    if (mustFind(taskId).artifacts.some((item) => item.url === url)) return
    update(taskId, (task) => void task.artifacts.push({ slug, title, url }))
  }

  // `from` is the task in another project that this one is a part of, `jira` the issue it was made from, and `scheduled`
  // says that nobody typed it just now. With `approve`, the person did not ask for the Factory in so many words, so nothing
  // is built before they say OK to the plan.
  function add({ projectId, title, details, artifacts, related, kind, work, group, tryOut, start: startNow }, { from, jira, scheduled, approve } = {}) {
    if (!getConfig().projects.some((project) => project.id === projectId)) throw new Error('Choose a project first.')
    const name = String(title ?? '').trim().slice(0, 300)
    if (!name) throw new Error('Say what you want done.')
    const task = {
      id: newId(), projectId, kind: kind === 'map' ? 'map' : 'task', work: kind !== 'map' && !tryOut && WORKS.includes(work) ? work : 'code', title: name, details: String(details ?? '').slice(0, 50_000),
      artifacts: (Array.isArray(artifacts) ? artifacts : []).slice(0, 20).map(({ slug, title: label, url }) => ({ slug: String(slug), title: String(label), url: String(url) })),
      ...(Array.isArray(related) && { related: related.map(String) }), ...(tryOut === true && { tryOut }), ...(from && { from }), ...(jira && { jira }), ...(scheduled && { scheduled }), ...(approve && { approve: true }), group: line(group, 80),
      status: 'upcoming', step: '', steps: [], round: 0, loops: {}, runs: [], createdAt: now(), updatedAt: now(),
    }
    saveTask(task)
    for (const { url } of task.artifacts) linkArtifact(projectId, url)
    changed()
    // A part in another project is started from inside a tick, before the task it belongs to is saved: the tick goes on with it.
    if (from) prepare(task.id)
    // Without a plan step there is nothing to say OK to, so such a task waits to be started.
    else if (startNow && (!approve || stepsFor(factoryFor(getConfig(), projectOf(getConfig(), task)), task.work).some((step) => step.kind === 'plan'))) begins(task.id)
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
            if (run.sessionId) run.next = CARRY_ON
          }
      })
      tick()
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

    answer(taskId, runId, input) {
      const text = String(input ?? '').trim().slice(0, 10_000)
      if (!text) throw new Error('Choose an answer or write your own.')
      const config = getConfig()
      const reply = live.get(runId)?.answer
      update(taskId, (task) => {
        const run = task.runs.find((item) => item.id === runId)
        if (run?.status !== 'waiting') throw new Error('That question has already been answered.')
        const { kind, text: asked } = run.question
        run.answers.push({ question: asked, answer: text, at: now() })
        unask(run)
        const again = (next) => Object.assign(run, { status: 'queued', next })
        if (kind === 'permission') begin(run)
        else if (kind === 'claude') again(`My answer to "${asked}": ${text}`)
        else if (kind === 'plan') {
          if (![CHOICE.build, CHOICE.good].includes(text)) return again(`Change the plan like this, then return the whole updated plan${isCode(task) ? ', subtasks and flow' : ' and its subtasks'}: ${text}`)
          run.status = 'done'
          writeNote(config, projectOf(config, task), task)
        } else if (kind === 'ship') {
          if (text === CHOICE.leave) Object.assign(run, { status: 'done', summary: 'The changes were left as they are.' })
          else if (text === CHOICE.keep) Object.assign(run, { status: 'done', summary: 'It stays in the project folder.' })
          else Object.assign(run, { status: 'queued', choice: text })
        } else if (kind === 'other') {
          if (text === CHOICE.yes) beginThere(task, run)
          else Object.assign(run, { status: 'done', summary: text === CHOICE.skip ? 'Skipped. You said no.' : `Skipped. You said: ${text}` })
        } else {
          run.status = 'done'
          if (text !== CHOICE.carryOn) sendBack(task, stepOf(task, run.step), `${text === CHOICE.fix ? 'Fix this' : text}:\n${run.found}`)
        }
      })
      if (reply) {
        delete live.get(runId).answer
        reply(text === CHOICE.allow)
        // From the Chats page the person can also say what to do instead.
        if (![CHOICE.allow, CHOICE.refuse].includes(text)) engine.say(runId, text)
      }
      tick()
    },

    // A message for a step while Claude works on it.
    say(runId, text) {
      if (!live.get(runId)?.say?.(text)) throw new Error('This step takes no message right now. Write a comment on the task, or try again in a moment.')
    },

    // A comment on a task, or on one of its later steps. On a finished task it is answered, or goes back to Build.
    // `about` is the place in the live view that it points at, and `part` the name of the sub-task it is on.
    comment(taskId, { text: input, step, about, part }) {
      const text = String(input ?? '').trim().slice(0, 50_000)
      if (!text) throw new Error('Write a comment first.')
      const task = mustFind(taskId)
      if (part && !task.subtasks?.some((item) => item.title === part)) throw new Error('That sub-task is not in the plan any more.')
      if (about) return views.pin(taskId, about).then((place) => addComment(taskId, text, step, place, part))
      addComment(taskId, text, step, undefined, part)
    },

    // The plan a task belongs to. Tasks with the same name here are one group.
    setPlan(taskId, group) {
      mustFind(taskId)
      update(taskId, (task) => (task.group = line(group, 80)))
      tick()
    },
    // "Not now": the others get their turn first, and this project is not asked about for a while.
    later(taskId) {
      mustFind(taskId)
      update(taskId, (task) => (task.later = now()))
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
      for (const { id, title, runs } of activeTasks()) {
        if (!runs.some((run) => run.snooze && past(run.snooze))) continue
        update(id, (task) => task.runs.forEach((run) => run.snooze && past(run.snooze) && delete run.snooze))
        notify('Your answer is needed', title)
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
      removeTask(taskId)
      views.forget(taskId)
      changed()
      tick()
    },

    async changes(taskId) {
      const task = mustFind(taskId)
      const project = projectOf(getConfig(), task)
      if (task.status === 'done' || !project || !task.base) return null
      return changedFiles(task.worktree?.path ?? project.path, task.base)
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
        if (!cut.length) continue
        for (const run of cut) {
          delete run.question
          // How long it worked before Orkovo closed is not known.
          delete run.since
          run.status = 'stopped'
          for (const one of run.asks ?? []) if (!one.endedAt) Object.assign(one, { endedAt: now(), error: UNANSWERED })
        }
        for (const item of task.tries ?? []) item.endedAt ??= now()
        if (task.status !== 'dismissed') task.status = 'stopped'
        saveTask(task)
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
