// The local server behind the dashboard. It can start Claude, so it only answers this computer and this browser.
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { HOME, readServer, saveServer } from './home.mjs'
import { EFFORTS, LEVELS, MODELS, MORE_STEPS, cleanFactory, cleanTags, factoryFor, getConfig, getTask, listTasks, load, newId, overrideFactory, readLog, saveConfig, savedChanges } from './store.mjs'
import { knownFolders, pickFolder, projectContext, readContextFile, userAgents, watchProject } from './project.mjs'
import { addSchedule, changeSchedule, getCloud, getSchedules, removeSchedule, runDue, syncCloud } from './schedules.mjs'
import { artifactPage, listArtifacts, scanArtifacts } from './artifacts.mjs'
import { syncArtifacts, syncProgress } from './previews.mjs'
import { listNotes, machine, noteFolders, notesFolder, notify, obsidianVaults } from './machine.mjs'
import { createFactory } from './factory.mjs'
import { createChats } from './chats.mjs'
import { STANDARD_KINDS, addStandards, changeStandard, getStandards, readStandards, removeStandard } from './standards.mjs'
import { cleanDesign, getDesigns, readDesign, removeDesign, saveDesign, syncDesigns } from './designs.mjs'
import { clearRows, lookForSpace, openTrash, storage, trashName } from './storage.mjs'
import { claudeAccount, runClaude } from './claude.mjs'
import { isInstalled, keepLogin, setStartAtLogin, startsAtLogin } from './login.mjs'

const DIST = path.join(import.meta.dirname, '../dist')
const { version } = JSON.parse(fs.readFileSync(new URL('../.claude-plugin/plugin.json', import.meta.url)))

const saved = readServer()
const key = saved?.key ?? randomBytes(24).toString('hex')
let port = Number(process.env.ORKOVO_PORT) || saved?.port || 4747

// ---- live updates -------------------------------------------------------
const pages = new Set()
let pending = null
function changed() {
  // Claude can report many things a second. Tell the page at most three times a second.
  pending ??= setTimeout(() => {
    pending = null
    for (const page of pages) page.write('data: changed\n\n')
  }, 300)
}

const factory = createFactory({
  runClaude, changed, notify,
  drawArtifacts: () => syncArtifacts(changed).catch((error) => console.error(new Date().toISOString(), error.message)).finally(changed),
})
const chats = createChats({ runClaude, factory, notify })

const watchers = new Map()
const filesAt = new Map() // when a file that the Context page shows last changed, per folder
function watchAll() {
  const wanted = new Set(getConfig().projects.map((project) => project.path))
  for (const [dir, watcher] of watchers) if (!wanted.has(dir)) (watcher?.close(), watchers.delete(dir))
  for (const dir of wanted) if (!watchers.has(dir)) watchers.set(dir, watchProject(dir, () => (filesAt.set(dir, Date.now()), changed())))
}

// ---- what the page can ask for -------------------------------------------
const configChange = (edit) => {
  const config = getConfig()
  const result = edit(config)
  saveConfig(config)
  watchAll()
  factory.tick()
  changed()
  return result ?? {}
}
const projectOf = (config, id) => {
  const project = config.projects.find((item) => item.id === id)
  if (!project) throw new Error('That project is no longer in Orkovo.')
  return project
}
const withBusy = () => getConfig().projects.map((project) => ({ path: project.path, busy: factory.busyIn(project.id) + chats.busyIn(project.id) > 0 }))
const folderAt = (input) => {
  const dir = path.resolve(String(input ?? '').trim().replace(/^~(?=[\\/]|$)/, os.homedir()))
  if (!input || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new Error('That folder could not be found.')
  return fs.realpathSync(dir)
}

const routes = {
  'GET /api/state': async () => {
    const config = getConfig()
    return {
      version, home: HOME, startAtLogin: startsAtLogin(), options: { steps: MORE_STEPS, models: MODELS, efforts: EFFORTS },
      factory: config.factory, relatedStart: config.relatedStart, agents: userAgents(),
      claude: await claudeAccount(), claudeAi: config.claudeAi, obsidian: { ...config.obsidian, vaults: obsidianVaults() },
      projects: config.projects.map((project) => ({ artifacts: [], ...project, factory: factoryFor(config, project), busy: factory.busyIn(project.id), filesAt: filesAt.get(project.path) ?? 0, missing: !fs.existsSync(project.path) })),
      // The plan, the flow and the full instructions are only sent with the task itself.
      tasks: listTasks().filter((task) => config.projects.some((project) => project.id === task.projectId)).map(({ map, plan, subtasks, base, details, found, ...task }) => ({
        ...task, hasMap: Boolean(map), hasPlan: Boolean(plan),
        runs: task.runs.map(({ details, next, ...run }) => ({ ...run, activity: factory.activity(run.id) })),
      })),
      schedules: getSchedules(), cloud: getCloud(), artifacts: { ...listArtifacts(), syncing: syncProgress() }, machine: await machine(), storage: storage(), trashName: trashName(),
      standards: getStandards(), standardKinds: STANDARD_KINDS, designs: getDesigns(), designsSynced: load('designsSynced', null),
    }
  },
  'POST /api/claude/check': async () => (await claudeAccount(true), changed()),

  'GET /api/folders': () => knownFolders(getConfig().projects.map((project) => project.path)),
  'POST /api/folders/pick': async () => ({ path: await pickFolder() }),
  // What Orkovo finds in a folder, before it is added.
  'POST /api/folders/look': ({ body }) => projectContext(folderAt(body.path)),
  'POST /api/projects': ({ body }) =>
    configChange((config) => {
      const real = folderAt(body.path)
      if (config.projects.some((project) => project.path === real)) throw new Error('That folder is already a project.')
      const project = { id: newId(), name: path.basename(real), path: real, tags: cleanTags(body.tags), tagsOff: [], overrides: {}, links: {}, notes: '' }
      config.projects.push(project)
      return project
    }),
  'PATCH /api/projects/:id': ({ id, body }) =>
    configChange((config) => {
      const project = projectOf(config, id)
      if (body.name !== undefined) project.name = String(body.name).trim().slice(0, 80) || project.name
      if (body.tags) project.tags = cleanTags(body.tags)
      if (body.tagsOff) project.tagsOff = cleanTags(body.tagsOff)
      if (body.notes !== undefined) project.notes = noteFolders(config.obsidian.vault).includes(body.notes) ? body.notes : ''
      if (body.standardsOff) project.standardsOff = cleanTags(body.standardsOff)
      if (body.design !== undefined) project.design = getDesigns().some((item) => item.id === body.design) ? body.design : ''
      if (body.overrides) project.overrides = overrideFactory(config, project.overrides, cleanFactory(body.overrides, true))
    }),
  'POST /api/projects/:id/artifacts': ({ id, body }) =>
    configChange((config) => {
      const project = projectOf(config, id)
      const item = listArtifacts().items.find((artifact) => artifact.slug === body.slug)
      if (!item) throw new Error('That artifact is no longer in the list. Press Sync and try again.')
      project.artifacts = (project.artifacts ?? []).filter((url) => url !== item.url)
      if (body.on) project.artifacts.push(item.url)
    }),
  // What Claude may do in :other while it works on :id. Adding or removing by hand counts for both ways.
  'PATCH /api/projects/:id/links/:other': ({ id, other, body }) =>
    configChange((config) => {
      const [from, to] = [projectOf(config, id), projectOf(config, other)]
      if (from === to) throw new Error('Choose another project.')
      if (body.hand !== undefined)
        for (const [a, b] of [[from, to], [to, from]]) a.links[b.id] = { level: config.relatedStart, ask: true, tags: [], ...a.links[b.id], hand: Boolean(body.hand) }
      const link = from.links[to.id]
      if (!link) throw new Error('These projects are not related.')
      if (LEVELS.includes(body.level)) link.level = body.level
      if (body.ask !== undefined) link.ask = Boolean(body.ask)
    }),
  'DELETE /api/projects/:id': ({ id }) => {
    for (const task of listTasks()) if (task.projectId === id) factory.stop(task.id)
    chats.stopIn(id)
    return configChange((config) => void (config.projects = config.projects.filter((project) => project.id !== id)))
  },
  'GET /api/projects/:id/context': async ({ id }) => {
    const { obsidian, projects } = getConfig()
    const project = projectOf({ projects }, id)
    return { ...(await projectContext(project.path)), notes: listNotes(notesFolder(obsidian, project)), noteFolders: obsidian.on ? noteFolders(obsidian.vault) : [] }
  },
  'GET /api/projects/:id/file': ({ id, query }) => ({ text: readContextFile(projectOf(getConfig(), id).path, query.get('path')) }),

  'PATCH /api/factory': ({ body }) =>
    configChange((config) => {
      Object.assign(config.factory, cleanFactory(body))
    }),
  'PATCH /api/settings': ({ body }) =>
    configChange((config) => {
      if (['none', 'look'].includes(body.relatedStart)) config.relatedStart = body.relatedStart
      if (body.claudeAi !== undefined) config.claudeAi = Boolean(body.claudeAi)
      if (body.startAtLogin !== undefined) setStartAtLogin((config.startAtLogin = Boolean(body.startAtLogin)))
    }),
  'PATCH /api/obsidian': ({ body }) =>
    configChange(({ obsidian }) => {
      if (body.vault !== undefined) obsidian.vault = folderAt(body.vault)
      if (body.savePlans !== undefined) obsidian.savePlans = Boolean(body.savePlans)
      if (body.on !== undefined) obsidian.on = Boolean(body.on)
      if (obsidian.on && !fs.existsSync(obsidian.vault)) throw new Error('Choose the folder of your vault first.')
    }),

  'POST /api/standards/read': ({ body }) => readStandards(body.files),
  'POST /api/standards': ({ body }) => (changed(), addStandards(body.rows)),
  'PATCH /api/standards/:id': ({ id, body }) => (changed(), changeStandard(id, body)),
  'DELETE /api/standards/:id': ({ id }) => (changed(), removeStandard(id)),

  'POST /api/designs/read': ({ body }) => readDesign(body.files),
  // The same design system with the person's answers filled in, so the page can show it before it is saved.
  'POST /api/designs/look': ({ body }) => cleanDesign(body.found, body.answers),
  'POST /api/designs': ({ body }) => {
    const { id } = saveDesign(body)
    return configChange((config) => {
      const project = config.projects.find((item) => item.id === body.project)
      if (project) project.design = id
      return { id }
    })
  },
  'POST /api/designs/sync': async () => { try { return await syncDesigns() } finally { changed() } },
  'POST /api/designs/:id/sync': async ({ id }) => { try { return await syncDesigns(id) } finally { changed() } },
  'DELETE /api/designs/:id': ({ id }) =>
    configChange((config) => {
      removeDesign(id)
      for (const project of config.projects) if (project.design === id) project.design = ''
    }),

  'POST /api/tasks': ({ body }) => factory.add(body),
  'GET /api/tasks/:id': ({ id }) => {
    const { base, ...task } = getTask(id) ?? {}
    if (!task.id) throw new Error('That task no longer exists.')
    return task
  },
  'GET /api/tasks/:id/changes': async ({ id }) => ({ files: (await factory.changes(id)) ?? savedChanges(id) ?? [] }),
  'DELETE /api/tasks/:id': ({ id }) => factory.remove(id),
  'POST /api/tasks/:id/artifacts': ({ id, body }) => factory.addArtifact(id, body),
  'POST /api/tasks/:id/start': ({ id }) => factory.start(id),
  'POST /api/tasks/:id/stop': ({ id }) => factory.stop(id),
  'POST /api/tasks/:id/answer': ({ id, body }) => factory.answer(id, body.runId, body.text),
  'POST /api/tasks/:id/change': ({ id, body }) => factory.change(id, body.text),
  'POST /api/tasks/:id/remove-worktree': ({ id }) => factory.removeWorktree(id),
  'GET /api/runs/:id/log': ({ id }) => readLog(id),

  // The page asks for this every second or so while it is open: chats in other programs change without telling Orkovo.
  'GET /api/chats': ({ query }) => chats.page({ open: query.get('open'), from: query.has('from') ? Number(query.get('from')) : null, have: query.get('have') }),
  'POST /api/chats': ({ body }) => chats.start(body),
  'GET /api/chats/:id/earlier': ({ id, query }) => chats.earlier(id, Number(query.get('before'))),
  'POST /api/chats/:id/send': ({ id, body }) => chats.send(id, body),
  'POST /api/chats/:id/stop': ({ id }) => chats.stop(id),
  'POST /api/chats/:id/forget': ({ id }) => chats.forget(id),

  'POST /api/schedules': ({ body }) => (changed(), addSchedule(body)),
  'PATCH /api/schedules/:id': ({ id, body }) => (changed(), changeSchedule(id, body)),
  'DELETE /api/schedules/:id': ({ id }) => (changed(), removeSchedule(id)),
  'POST /api/storage/look': () => {
    const trees = listTasks().filter((task) => task.status === 'done' && task.worktree).map(({ id, title, worktree }) => ({ id, title, path: worktree.root }))
    lookForSpace({ projects: withBusy(), trees, changed })
    changed()
  },
  'POST /api/storage/clear': async ({ body }) => { try { return await clearRows(body.ids, { projects: withBusy, removeWorktree: factory.removeWorktree }) } finally { changed() } },
  'POST /api/storage/open-trash': async () => void (await openTrash()),
  'POST /api/cloud/sync': async () => (await syncCloud(), changed()),
  'POST /api/artifacts/sync': async () => { try { await syncArtifacts(changed) } finally { changed() } },
}

const table = Object.entries(routes).map(([route, handler]) => {
  const [method, pattern] = route.split(' ')
  return { method, handler, pattern: new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[\\w-]+)')}$`) }
})

// ---- http ----------------------------------------------------------------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }
const send = (response, status, body, headers = {}) => {
  response.writeHead(status, { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...headers })
  response.end(body)
}
const json = (response, status, value) => send(response, status, JSON.stringify(value ?? {}), { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
const same = (given) => given?.length === key.length && timingSafeEqual(Buffer.from(given), Buffer.from(key))

// Files come in as base64, so reading them needs more room than anything else.
const READS_FILES = /^\/api\/(standards\/read|designs\/read|chats(\/[\w-]+\/send)?)$/
async function readBody(request, most) {
  let text = ''
  request.setEncoding('utf8') // so a letter split over two chunks stays whole
  for await (const chunk of request) {
    text += chunk
    if (text.length > most) throw new Error('That is too long.')
  }
  const value = text ? JSON.parse(text) : {}
  return value && typeof value === 'object' ? value : {}
}

const server = http.createServer(async (request, response) => {
  // Another website could point its own name at this address, so only our own names are accepted.
  if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(request.headers.host)) return send(response, 403, 'Forbidden')
  const url = new URL(request.url, `http://${request.headers.host}`)
  if (url.pathname === '/ping') return json(response, 200, { app: 'orkovo', home: HOME, version, pid: process.pid, busy: factory.busy() + chats.busy() })

  if (url.pathname === '/' && url.searchParams.has('key')) {
    if (!same(url.searchParams.get('key'))) return send(response, 403, 'This link is out of date. Run /orkovo:dashboard in Claude again.')
    return send(response, 302, '', { Location: '/', 'Set-Cookie': `orkovo_${port}=${key}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000` })
  }
  const cookie = request.headers.cookie?.match(new RegExp(`(?:^|; )orkovo_${port}=([0-9a-f]+)`))?.[1]
  if (!same(cookie)) return send(response, 401, 'Run /orkovo:dashboard in Claude to open Orkovo in this browser.')
  // Other sites, and artifact previews, must not be able to use the page's sign-in.
  const site = request.headers['sec-fetch-site']
  const origin = request.headers.origin
  if (url.pathname.startsWith('/api/') && ((site && site !== 'same-origin') || (origin && origin !== url.origin))) return send(response, 403, 'Forbidden')

  try {
    if (url.pathname === '/api/events') {
      response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' })
      response.write('data: hello\n\n')
      pages.add(response)
      return request.on('close', () => pages.delete(response))
    }
    if (url.pathname.startsWith('/api/')) {
      for (const { method, pattern, handler } of table) {
        const match = method === request.method && url.pathname.match(pattern)
        if (match) return json(response, 200, await handler({ ...match.groups, query: url.searchParams, body: method === 'GET' ? {} : await readBody(request, READS_FILES.test(url.pathname) ? 15e6 : 1e6) }))
      }
      return json(response, 404, { error: 'Not found' })
    }
    const artifact = url.pathname.match(/^\/artifact\/([\w-]+)$/)?.[1]
    if (artifact) {
      const page = artifactPage(artifact)
      if (!page) return send(response, 404, 'No saved copy.')
      // Someone else may have written it: no access to Orkovo, and nowhere to send anything.
      return send(response, 200, page, {
        'Content-Type': TYPES['.html'],
        'Content-Security-Policy': "sandbox allow-scripts; default-src 'unsafe-inline' 'unsafe-eval' data: blob: https://cdnjs.cloudflare.com https://fonts.googleapis.com https://fonts.gstatic.com; connect-src 'none'; form-action 'none'",
      })
    }
    const target = path.join(DIST, path.normalize(url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)))
    if (!target.startsWith(DIST + path.sep) || !fs.existsSync(target) || !fs.statSync(target).isFile()) return send(response, 404, 'Not found')
    send(response, 200, fs.readFileSync(target), {
      'Content-Type': TYPES[path.extname(target)] ?? 'application/octet-stream',
      'Cache-Control': url.pathname.startsWith('/assets/') ? 'max-age=31536000, immutable' : 'no-cache',
      'X-Frame-Options': 'DENY',
    })
  } catch (error) {
    json(response, 400, { error: error.message })
  }
})

// Installed as a plugin, Orkovo switches this on by itself, once. From then on only the person changes it.
// Not for a copy that someone tries for one session, or works on.
const INSTALLED = !process.env.ORKOVO_HOME && isInstalled()
function startNextTime() {
  try {
    const config = getConfig()
    const on = keepLogin(config.startAtLogin ?? INSTALLED)
    if (on !== Boolean(config.startAtLogin)) saveConfig({ ...config, startAtLogin: on })
  } catch (error) {
    console.error(new Date().toISOString(), 'Orkovo could not make itself start at login.', error.message)
  }
}

server.on('error', (error) => {
  if (error.code !== 'EADDRINUSE') throw error
  // Two Claude sessions can start at the same moment. If the other server won, let it have the port.
  fetch(`http://127.0.0.1:${port}/ping`).then((answer) => answer.json()).catch(() => ({})).then((other) => {
    if (other.home === HOME) process.exit(0)
    server.listen(++port, '127.0.0.1')
  })
})
server.on('listening', () => {
  saveServer({ port, key, pid: process.pid })
  startNextTime()
  watchAll()
  factory.recover()
  claudeAccount()

  const due = () => {
    try {
      const count = runDue({
        remind: (item) => notify('Reminder', item.title),
        startTask: (item) => {
          try {
            factory.add({ projectId: item.projectId, title: item.title, start: true })
          } catch (error) {
            notify('A schedule could not run', `${item.title}: ${error.message}`)
          }
        },
      })
      if (count) changed()
    } catch (error) {
      console.error(new Date().toISOString(), error.message)
    }
  }
  due()
  setInterval(due, 20_000)

  const scan = () => getConfig().claudeAi && scanArtifacts().then((count) => count && changed()).catch((error) => console.error(new Date().toISOString(), error.message))
  if (!process.env.ORKOVO_NO_SCAN) {
    setTimeout(scan, 3000)
    setInterval(scan, 5 * 60_000)
  }
  console.log(new Date().toISOString(), `Orkovo ${version} on http://127.0.0.1:${port}`)
})
server.listen(port, '127.0.0.1')

for (const signal of ['SIGTERM', 'SIGINT'])
  process.on(signal, () => {
    factory.stopAll()
    chats.stopAll()
    process.exit(0)
  })
