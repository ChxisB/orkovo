// The Chats page: every chat with Claude in the person's projects, wherever it was started.
// Orkovo runs its own chats. Chats in an editor or a terminal are read from what Claude Code saves, and message.mjs hands them messages.
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { HOME, WAITING, accountEnv, claudeAccounts, claudeDir, file, holds } from './home.mjs'
import { joinsChats } from './hooks.mjs'
import { CHOICE, fences, forOthers, providerOf, relatedTo } from './factory.mjs'
import { CLAUDE_AI, designFor, designText } from './designs.mjs'
import { CHATS, chatFile } from './accounts.mjs'
import { describe } from './claude.mjs'
import { notesFolder } from './machine.mjs'
import { bringChat, sessionsFolder } from './project.mjs'
import { COMMENTS, TASK_STEP, chatNotes } from './prompts.mjs'
import { standardsFor, standardsText } from './standards.mjs'
import { NAMES, PROVIDERS, accountOf, accountsInUse, factoryFor, getConfig, listTasks, load, newId, save } from './store.mjs'
import { FILES, STOPPED, aboutChat, addedFrom, addedPicture, firstLine, firstWords, inside, itemsOf, pageRows, pageStart, pictureAt, readBytes, rowsSince } from './transcript.mjs'

const TREES = path.join(HOME, 'worktrees')
const CHAT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f-]{22}$/
const PROGRAMS = { 'claude-vscode': 'VS Code', 'claude-desktop': 'the Claude app' }
const STATES = { busy: 'work', shell: 'work', idle: 'open', waiting: 'ask' }

const names = (dir) => {
  try {
    return fs.readdirSync(dir)
  } catch {
    return []
  }
}
const folderName = (dir) => path.basename(sessionsFolder(dir)).toLowerCase()

const alive = (pid) => {
  try {
    return process.kill(pid, 0) // only asks whether it is still there
  } catch (error) {
    return error.code === 'EPERM'
  }
}
// Whether message.mjs is with a chat, so that a message from here goes on in the chat that is open there.
const synced = (id) => {
  try {
    return alive(Number(fs.readFileSync(path.join(WAITING, `${id}.pid`), 'utf8')))
  } catch {
    return false
  }
}

function openElsewhere() {
  const found = new Map()
  // Claude Code keeps one small file for every chat that is open now. The other files in that folder are its own, and stay unread.
  const files = claudeAccounts().map((account) => path.join(claudeDir(account), 'sessions')).flatMap((dir) => names(dir).filter((item) => /^\d+\.json$/.test(item)).map((item) => path.join(dir, item)))
  for (const target of files)
    try {
      const { pid, sessionId, cwd, entrypoint, status, statusUpdatedAt } = JSON.parse(fs.readFileSync(target, 'utf8'))
      if (!alive(pid)) continue
      const since = Number(statusUpdatedAt) || 0
      // It comes back within a moment after Claude is done.
      found.set(sessionId, { cwd, where: PROGRAMS[entrypoint] ?? 'Terminal', state: STATES[status] ?? 'open', since, synced: synced(sessionId) || Date.now() - since < 3000 })
    } catch {}
  return found
}

const cwds = new Map() // folder with saved chats -> the folder they worked in. Its own name does not say: "a-b" can be a/b too.
function cwdOf(folder) {
  if (cwds.has(folder)) return cwds.get(folder)
  for (const name of names(folder).filter((item) => item.endsWith('.jsonl')).slice(0, 5)) {
    const text = readBytes(path.join(folder, name), 0, 256 * 1024).toString('utf8')
    for (const [, value] of text.matchAll(/"cwd":("(?:[^"\\]|\\.)*")/g)) {
      const cwd = JSON.parse(value)
      if (folderName(cwd) !== path.basename(folder).toLowerCase()) continue
      cwds.set(folder, cwd)
      return cwd
    }
  }
  return ''
}
function projectAt(projects, cwd) {
  if (holds(TREES, cwd)) return projects.find((project) => project.id === path.relative(TREES, cwd).split(path.sep)[0])
  return projects.filter((project) => holds(project.path, cwd)).sort((a, b) => b.path.length - a.path.length)[0]
}

const known = new Map() // saved chat -> its name, for as long as the file stays the same
function about(target, { size, mtimeMs }) {
  const before = known.get(target)
  if (before?.size === size && before.mtimeMs === mtimeMs) return before
  const { title, program } = aboutChat(target, size)
  const now = { size, mtimeMs, program, title, first: title ? '' : before?.first || firstWords(target, size) }
  known.set(target, now)
  return now
}

const same = (a, b) => a.replace(/\s+/g, ' ').trim() === b.replace(/\s+/g, ' ').trim()

export function createChats({ runAI, factory, notify }) {
  const here = new Map() // chat id -> a chat that Orkovo ran since it started: { running, project, cwd, title, text, question, … }
  const sent = new Map() // chat id -> messages that are not in the saved chat yet
  // Messages that were still waiting when Orkovo closed.
  for (const name of names(WAITING).filter((item) => item.endsWith('.json')))
    try {
      const id = name.split('.')[0]
      const { at, message } = JSON.parse(fs.readFileSync(path.join(WAITING, name), 'utf8'))
      sent.set(id, [...(sent.get(id) ?? []), { ...message, at, file: path.join(WAITING, name) }])
    } catch {}

  const saved = new Map() // chat id -> its file, for the pictures in it

  // ---- which chats there are --------------------------------------------------
  function all() {
    const config = getConfig()
    const { projects } = config
    const open = openElsewhere()
    const mine = load('chats', {})
    const runs = new Map(listTasks().flatMap((task) => task.runs.filter((run) => run.sessionId).map((run) => [run.chat ?? run.sessionId, { task, run }])))
    const chats = new Map()

    const add = (id, project, cwd, account, target, stat, seen) => {
      // It came along to another account. The one that Claude wrote to last is the real one.
      if (stat && chats.get(id)?.at > new Date(stat.mtimeMs).toISOString()) return
      const { task, run } = runs.get(id) ?? {}
      const own = here.get(id)
      const away = own?.running ? null : open.get(id)
      const busy = run && ['running', 'waiting'].includes(run.status)
      const provider = own?.provider ?? (task ? providerOf(task, run.step) : mine[id]?.provider ?? 'claude')
      const title = task ? [task.title, run.title].filter((part, at, both) => part && both.indexOf(part) === at).join(': ') : seen?.title || mine[id]?.title || seen?.first
      if (!title || (!task && title.startsWith(TASK_STEP.slice(0, 40)))) return // empty, or a step of a task that was removed
      if (target) saved.set(id, target)
      chats.set(id, {
        id, title, projectId: project.id, project: project.name,
        where: own?.running || task || (mine[id] && !away) ? 'Orkovo' : away?.where ?? PROGRAMS[seen?.program] ?? 'Terminal',
        state: own?.running ? (own.question ? 'ask' : 'work') : busy ? (run.question ? 'ask' : 'work') : away?.state ?? 'done',
        at: new Date(stat?.mtimeMs ?? own.at).toISOString(),
        ...(away?.synced && { synced: true }),
        ...(provider !== 'claude' && { provider }),
        ...(task && { task: { id: task.id, title: task.title } }),
        // Only for this file, the page never gets it.
        inner: { provider, thread: mine[id]?.thread ?? run?.sessionId, target, size: stat?.size ?? 0, cwd, project, account, away, run: busy ? run : null, taskId: task?.id, brief: run?.title, copyOf: mine[id]?.copyOf, copiedAt: mine[id]?.at },
      })
    }

    const starts = [...projects.map((project) => project.path), TREES].map(folderName)
    for (const account of claudeAccounts()) {
      const all = sessionsFolder('', account) // Claude Code keeps one folder in here for every folder it worked in
      for (const folder of names(all)) {
        if (!starts.some((start) => folder.toLowerCase().startsWith(start))) continue
        const cwd = cwdOf(path.join(all, folder))
        const project = cwd && projectAt(projects, cwd)
        if (!project) continue
        for (const name of names(path.join(all, folder))) {
          const id = name.slice(0, -6)
          if (!name.endsWith('.jsonl') || !CHAT_ID.test(id)) continue
          const target = path.join(all, folder, name)
          try {
            const stat = fs.statSync(target)
            add(id, project, cwd, account, target, stat, about(target, stat))
          } catch {} // Claude Code can remove an old chat at any moment
        }
      }
    }
    // Chats with OpenAI and Google, which Orkovo writes down itself.
    for (const project of projects)
      for (const name of names(path.join(CHATS, project.id))) {
        const target = path.join(CHATS, project.id, name)
        const stat = fs.statSync(target)
        add(name.slice(0, -6), project, project.path, undefined, target, stat, about(target, stat))
      }
    // Just started, or it never came to a start: nothing is saved yet.
    for (const [id, own] of here) if (!chats.has(id) && projects.some((project) => project.id === own.project.id)) add(id, own.project, own.cwd, own.account)
    return chats
  }

  const must = (id) => {
    const chat = all().get(id)
    if (!chat) throw new Error('That chat could not be found. Claude Code may have removed it.')
    return chat
  }
  const ORDER = ['ask', 'work', 'open', 'done']
  // shortcut: the 500 newest chats, add paging when someone needs older ones
  const list = (chats) => [...chats.values()].sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || b.at.localeCompare(a.at)).slice(0, 500).map(({ inner, ...chat }) => chat)

  // ---- one chat -----------------------------------------------------------------
  // Messages leave this list when they are in the saved chat, which is when Claude has read them.
  function unread(id, rows, away, runs) {
    const taken = new Set()
    const left = (sent.get(id) ?? []).filter((message) => {
      const row = rows.find((item) => item.kind === 'me' && !taken.has(item) && Date.parse(item.at) > message.at - 2000 && same(item.text, message.text))
      if (row) taken.add(row)
      return !row
    })
    for (const message of left) {
      if (message.lost) continue
      if (!message.file) {
        // Claude stopped, or never came to a start, before it read this.
        if (!runs && Date.now() - message.at > 3000) message.lost = true
        continue
      }
      // Claude went on, or stopped, without it: that chat was open before the person let Orkovo in.
      const passed = rows.some((row) => row.done && !row.failed && Date.parse(row.done) > message.at + 3000)
      const quiet = !away || (away.state === 'open' && !away.synced && Date.now() - Math.max(message.at, away.since) > 3000)
      if (!passed && !quiet) continue
      try {
        fs.unlinkSync(message.file)
        message.lost = true
      } catch {
        // It was handed over just now, unless the chat closed at that moment.
        if (!away && Date.now() - message.at > 10_000) message.lost = true
      }
    }
    if (left.length) sent.set(id, left)
    else sent.delete(id)
    return left.map(({ text, paths, lost }) => ({ text, ...addedFrom(paths ?? []), ...(lost && { lost }) }))
  }

  const settle = (chat, items) => {
    const { brief, copyOf, copiedAt } = chat.inner
    // The instructions for a step of a task are long, and not what the person wrote. Around a comment there are some too.
    const shown = items.map((item) => {
      if (item.kind !== 'me') return item
      if (item.text.startsWith(TASK_STEP)) return { ...item, text: [chat.task?.title, brief].filter((part, at, both) => part && both.indexOf(part) === at).join('\n') }
      const [, comments] = item.text.split(`${COMMENTS}\n`)
      return chat.task && comments ? { ...item, text: comments.replace(/^The person: /gm, '') } : item
    })
    const at = copyOf ? shown.findIndex((item) => Date.parse(item.at) >= copiedAt) : -1
    if (at > 0) shown.splice(at, 0, { kind: 'note', text: `You carried on here, in a copy. The chat in ${copyOf} stays as it is.` })
    return shown
  }

  function read(chat, from, have) {
    const { target, size, away, run } = chat.inner
    const own = here.get(chat.id)
    const start = !target ? 0 : from ?? pageStart(target, size)
    const page = target ? rowsSince(target, start) : { rows: [], end: 0 }
    const last = page.rows.at(-1)
    const waiting = unread(chat.id, page.rows, away, own?.running || run)
    const stopped = last?.kind === 'note' && last.text === STOPPED
    const question = own?.running ? own.question && shownQuestion(own) : run?.question && { id: run.id, kind: run.question.kind, text: run.question.text, detail: run.question.detail, options: run.question.options.map((label) => ({ label })) }
    // What Claude is doing or asking now has its own place below the chat.
    const live = ['work', 'ask'].includes(chat.state)
    const rows = page.rows.filter((row) => !(live && row.kind === 'step' && !row.done) && !(question && row.asks))
    const version = `${start}-${page.end}-${rows.length}`
    // What Claude is writing now, until it is in the saved chat.
    const text = own?.running && !page.rows.slice(-8).some((row) => row.kind === 'claude' && same(row.text, own.text)) ? own.text : ''
    // Until the chat goes on somewhere else.
    const problem = !own?.running && own?.problem && !(Date.parse(last?.at) > own.failedAt) ? own.problem : ''
    const { inner, ...rest } = chat
    return {
      ...rest, version, from: start, items: version === have ? undefined : settle(chat, itemsOf(rows)),
      state: chat.state === 'done' && (stopped || own?.stopped || problem || last?.bad) ? 'stop' : chat.state,
      doing: chat.state === 'work' ? (last?.kind === 'step' && !last.done ? last.doing : 'Working') : '',
      text, question: question || null, waiting,
      problem: last?.bad ? '' : problem,
    }
  }

  // ---- Claude's questions -------------------------------------------------------
  function questionFor({ tool_name: name, input }, cwd, who) {
    const id = newId()
    if (name === 'AskUserQuestion') return { id, kind: 'claude', input, at: 0, answers: {} }
    const options = [{ label: CHOICE.allow }, { label: CHOICE.refuse }]
    if (name === 'Bash' || name === 'PowerShell') return { id, kind: 'permission', text: `Can ${who} run this command?`, about: input.description, detail: String(input.command), options }
    if (name === 'Edit' || name === 'Write')
      return { id, kind: 'permission', text: `Can ${who} change this file?`, change: { file: inside(input.file_path, cwd), before: input.old_string ?? '', after: input.new_string ?? input.content ?? '' }, options }
    if (name === 'ExitPlanMode') return { id, kind: 'plan', text: `The plan is ready. Can ${who} start on it?`, detail: input.plan, options }
    return { id, kind: 'permission', text: `Can ${who} do this?`, about: describe(name, input), detail: JSON.stringify(input, null, 2), options }
  }
  function shownQuestion({ question }) {
    if (question.kind !== 'claude') return question
    const { question: text, options = [], multiSelect } = question.input.questions[question.at]
    const { length } = question.input.questions
    return {
      id: `${question.id}-${question.at}`, kind: 'claude', text, many: Boolean(multiSelect),
      ...(length > 1 && { about: `Question ${question.at + 1} of ${length}` }),
      options: options.map(({ label, description }) => ({ label, about: description })),
    }
  }
  function answer(id, own, text) {
    const { question, reply } = own
    const close = (response) => {
      own.question = null
      reply(response)
    }
    if (question.kind === 'claude') {
      question.answers[question.input.questions[question.at].question] = text
      if (++question.at === question.input.questions.length) close({ behavior: 'allow', updatedInput: { ...question.input, answers: question.answers } })
    } else if (text === CHOICE.allow) close(true)
    else {
      close(false)
      if (text !== CHOICE.refuse) steer(id, own, { text })
    }
  }

  // ---- running a chat -------------------------------------------------------------
  const FILES_DIR = file('files')
  // shortcut: added files stay in Orkovo's folder, clear old ones when they take up too much space
  function keepFiles(files) {
    if (!Array.isArray(files) || !files.length) return []
    const dir = path.join(FILES_DIR, newId())
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    return files.slice(0, 10).map(({ name, data }) => {
      const target = path.join(dir, path.basename(String(name)).replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').slice(-120) || 'file')
      fs.writeFileSync(target, Buffer.from(String(data), 'base64'), { mode: 0o600 })
      return target
    })
  }
  function messageFrom(body) {
    const paths = keepFiles(body.files)
    const text = String(body.text ?? '').trim().slice(0, 50_000) || (paths.length ? `Look at ${paths.length === 1 ? 'this file' : 'these files'}` : '')
    if (!text) throw new Error('Write a message first.')
    return withFiles(text, paths)
  }
  const withFiles = (text, paths) => ({ text, paths, whole: paths.length ? `${text}\n\n${FILES}\n${paths.map((target) => `- ${target}`).join('\n')}` : text })
  // The messages that never reached Claude, as one.
  function lostOf(id) {
    const lost = (sent.get(id) ?? []).filter((message) => message.lost)
    if (!lost.length) throw new Error('That message was already sent.')
    return withFiles(lost.map(({ text }) => text).join('\n\n'), lost.flatMap(({ paths = [] }) => paths))
  }
  const remember = (id, { text, paths }, more) => sent.set(id, [...(sent.get(id) ?? []), { text, paths, at: Date.now(), ...more }])

  function steer(id, own, message) {
    remember(id, message)
    if (!own.say(message.whole ?? message.text)) own.late.push(message.whole ?? message.text) // Claude is closing: this starts it again
  }

  const know = (id, more) => save('chats', { ...load('chats', {}), [id]: { ...load('chats', {})[id], ...more } })
  function notesFor(config, project, related) {
    const design = designFor(project)
    fs.mkdirSync(file('briefs'), { recursive: true, mode: 0o700 })
    const target = file(`briefs/${project.id}.md`)
    fs.writeFileSync(target, chatNotes({ standards: standardsText(standardsFor(project)), design: design && designText(design), related, notes: notesFolder(config.obsidian, project) }), { mode: 0o600 })
    return target
  }

  function launch(id, { provider = 'claude', thread, project, cwd, account: from, title, prompt, resume }) {
    if (!cwd || !fs.existsSync(cwd)) throw new Error('The folder this chat worked in is gone, so it cannot go on.')
    const config = getConfig()
    // A chat stays with the account it was started with, so it is still one chat in an editor too. Unless the person signed out of that one.
    const account = from !== undefined && ['', ...accountsInUse(config, provider)].includes(from) ? from : accountOf(config, project.space, provider)
    const claudes = provider === 'claude'
    if (resume && claudes) bringChat(resume, cwd, account)
    const related = relatedTo(config, project)
    const notes = notesFolder(config.obsidian, project)
    fs.mkdirSync(FILES_DIR, { recursive: true, mode: 0o700 })
    const brief = notesFor(config, project, related)
    const own = { running: true, provider, project, cwd, account, title, at: Date.now(), text: '', question: null, late: [] }
    here.set(id, own)
    let asking = Promise.resolve() // one question at a time, even when Claude asks for several things at once
    const { done, say, stop, interrupt } = runAI({
      provider, cwd, prompt,
      ...(claudes ? { resume, fork: Boolean(resume && resume !== id), session: resume === id ? undefined : id, notes: brief }
        // These give a chat a name of their own, so Orkovo keeps that with it.
        : { ...forOthers(config, project, related), account, resume: load('chats', {})[id]?.thread ?? thread, brief: fs.readFileSync(brief, 'utf8'), record: () => chatFile(project.id, id), onSession: (thread) => know(id, { thread }) }),
      permissionMode: factoryFor(config, project).permissions,
      deny: fences(config, project, related),
      addDirs: [FILES_DIR, ...related.map((item) => item.path), ...(notes ? [notes] : [])],
      env: { ...(config.claudeAi && CLAUDE_AI), ...accountEnv(account) },
      onText: (text) => (own.text = text),
      onAsk: (request) => (asking = asking.then(() => new Promise((resolve) => {
        if (own.stopped || !own.running) return resolve(false)
        Object.assign(own, { question: questionFor(request, cwd, NAMES[provider]), reply: resolve })
        notify('Your answer is needed', title)
      }))),
    })
    Object.assign(own, { say, stop, interrupt })
    done.catch((error) => {
      if (own.stopped) return
      Object.assign(own, { problem: error.message, failedAt: Date.now() })
      console.error(new Date().toISOString(), 'A chat stopped:', error.message)
    }).finally(() => {
      Object.assign(own, { running: false, question: null })
      if (!own.late.length || own.stopped) return
      launch(id, { provider, thread, project, cwd, account, title, prompt: own.late.join('\n\n'), resume: id })
    })
  }

  const engine = {
    // Everything the page shows, in one go, so the list and the open chat always agree.
    page({ open, from, have }) {
      const chats = all()
      const chat = chats.get(open)
      return { chats: list(chats), chat: chat ? read(chat, from, have) : null }
    },
    // The part of a chat before the one that is on the page.
    earlier(id, before) {
      const chat = must(id)
      const from = pageStart(chat.inner.target, before)
      return { from, items: settle(chat, itemsOf(pageRows(chat.inner.target, from, before))) }
    },
    /** A picture in a chat, by the address that transcript.mjs gave it. */
    picture(id, at) {
      if (id === 'added') return addedPicture(at)
      const [, offset, number] = at.match(/^(\d+)-(\d+)$/) ?? []
      return offset && pictureAt(saved.get(id) ?? must(id).inner.target, Number(offset), Number(number))
    },

    start(body) {
      const project = getConfig().projects.find((item) => item.id === body.project)
      if (!project) throw new Error('Choose a project first.')
      const message = messageFrom(body)
      const id = randomUUID()
      const title = firstLine(message.text, 60)
      const provider = PROVIDERS.includes(body.provider) ? body.provider : getConfig().spaces[project.space].provider
      launch(id, { provider, project, cwd: project.path, title, prompt: message.whole })
      know(id, { title, ...(provider !== 'claude' && { provider }) })
      remember(id, message)
      return { id }
    },

    // Gets a message to Claude in the way that fits the chat, and tells in which chat it goes on.
    send(id, body) {
      const chat = must(id)
      const own = here.get(id)
      const { provider, thread, away, run, taskId, project, cwd, account } = chat.inner
      const question = own?.running ? own.question && shownQuestion(own) : run?.question && { id: run.id }
      if (body.question && body.question !== question?.id) throw new Error('That question has already been answered.')
      const message = body.lost ? lostOf(id) : messageFrom(body)
      let next = id
      if (own?.running) {
        if (question) answer(id, own, message.whole)
        else steer(id, own, message)
      } else if (run?.question) {
        const told = run.question.kind === 'permission' && ![CHOICE.allow, CHOICE.refuse].includes(message.whole)
        factory.answer(taskId, run.id, message.whole)
        if (told) remember(id, message)
      } else if (run) {
        factory.say(run.id, message.whole)
        remember(id, message)
      } else if (away && (away.state !== 'open' || away.synced)) {
        if (!away.synced && !joinsChats()) throw new Error(`Claude is working on this in ${away.where}, where Orkovo can not write yet. Wait until it is done, or write there.`)
        fs.mkdirSync(WAITING, { recursive: true, mode: 0o700 })
        const target = path.join(WAITING, `${id}.${Date.now()}.json`)
        remember(id, message, { file: target })
        // The name comes last, so nobody reads half a message.
        fs.writeFileSync(`${target}.new`, JSON.stringify({ text: message.whole, at: Date.now(), message }), { mode: 0o600 })
        fs.renameSync(`${target}.new`, target)
      } else {
        // Two programs in one chat would mix up its history. So a chat that is open somewhere else, without message.mjs, goes on in a copy.
        if (away) next = randomUUID()
        launch(next, { provider, thread, project, cwd, account, title: chat.title, prompt: message.whole, resume: id })
        know(next, { title: chat.title, ...(away && { copyOf: away.where, at: Date.now() }) })
        remember(next, message)
      }
      if (body.lost) engine.forget(id)
      return { id: next }
    },

    stop(id) {
      const own = here.get(id)
      if (!own?.running) {
        const { run, taskId } = must(id).inner
        if (run) factory.stop(taskId)
        return
      }
      own.stopped = true
      own.interrupt()
      own.question = null
      own.reply?.(false)
      setTimeout(() => own.running && own.stop(), 5000).unref()
    },
    // A message that never reached Claude, and that the person lets go.
    forget: (id) => void sent.set(id, (sent.get(id) ?? []).filter((message) => !message.lost)),

    /** A text for a task, with the added files kept and named under it. */
    keep: ({ text = '', files }) => withFiles(String(text), keepFiles(files)).whole,

    busy: () => [...here.values()].filter((own) => own.running).length,
    busyIn: (projectId) => [...here.values()].filter((own) => own.running && own.project.id === projectId).length,
    stopIn(projectId) {
      for (const [id, own] of here) if (own.running && own.project.id === projectId) engine.stop(id)
    },
    stopAll() {
      for (const own of here.values()) if (own.running) own.stop()
    },
  }
  return engine
}
