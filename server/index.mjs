// The local server behind the dashboard. It can start Claude, so it only answers this computer and this browser.
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { HOME, SPACES, claudeDir, holds, readServer, saveServer } from './home.mjs'
import { EFFORTS, LEVELS, MODELS, MORE_STEPS, NAMES, PROVIDERS, SIDES, WORK_STEPS, accountOf, accountsInUse, agentCount, cleanFactory, cleanTags, copyFactory, factoryFor, firstLevel, getConfig, getTask, idOf, lastRefs, line, listTasks, load, newId, overrideFactory, payerOf, refOf, saveConfig, savedChanges, showTask, sidesOf, splitShared } from './store.mjs'
import { cloneProject, foldersIn, knownFolders, pickFolder, projectContext, projectFiles, readContextFile, skillsIn, userAgents, watchProject } from './project.mjs'
import { FACES, SKILL_NAME, addAgent, changeAgent, getAgents, removeAgent } from './agents.mjs'
import { addedFile } from './transcript.mjs'
import { addSchedule, changeSchedule, getCloud, getSchedules, removeSchedule, runDue, syncCloud } from './schedules.mjs'
import { artifactPage, listArtifacts, scanArtifacts } from './artifacts.mjs'
import { syncArtifacts, syncProgress } from './previews.mjs'
import { health, listNotes, machine, noteFolders, notesFolder, notify, obsidianVaults } from './machine.mjs'
import { checklistOf, createFactory, fileAgents, planKept } from './factory.mjs'
import { createChats, watchChats } from './chats.mjs'
import { linkCopy, openLink } from './links.mjs'
import { showAdded, showFile } from './reading.mjs'
import { canOpen, openFile } from './run.mjs'
import { STANDARD_KINDS, addStandards, changeStandard, getStandards, readStandards, removeStandard } from './standards.mjs'
import { cleanDesign, getDesigns, readDesign, removeDesign, saveDesign, syncDesigns } from './designs.mjs'
import { clearRows, lookForSpace, openTrash, storage, tidy, trashName } from './storage.mjs'
import { chooseJira, finishJira, jiraAccount, jiraProjects, jiraSites, jiraSync, signInToJira, signOutOfJira, syncJira } from './jira.mjs'
import { taskStats } from './stats.mjs'
import { activity } from './activity.mjs'
import { use } from './use.mjs'
import { AI, runAI, usage } from './providers.mjs'
import { keepLogin, setStartAtLogin, startsAtLogin } from './login.mjs'
import { joinsChats, setJoinChats } from './hooks.mjs'
import { compactingOf, copySetup, missingFrom, setCompacting } from './setup.mjs'
import { answerMcp } from './mcp.mjs'

const DIST = path.join(import.meta.dirname, 'dist')
const { version } = JSON.parse(fs.readFileSync(new URL('package.json', import.meta.url)))

const saved = readServer()
const key = saved?.key ?? randomBytes(24).toString('hex')
let port = Number(process.env.ORKOVO_PORT) || saved?.port || 4747

// ---- live updates -------------------------------------------------------
const pages = new Set()
let watching = null // for chats that change outside Orkovo, only while a page is open
// Claude can report many things a second. The first one starts a short wait, and then the pages are told once.
function telling(message, wait) {
  let pending = null
  return () => {
    if (!pages.size) return
    pending ??= setTimeout(() => {
      pending = null
      for (const page of pages) page.write(message)
    }, wait)
  }
}
const changed = telling('data: changed\n\n', 1000)
// News of the chats only. It has a name, so that an older page does not read the whole state for it.
const chatsChanged = telling('event: chats\ndata: changed\n\n', 600)

const factory = createFactory({
  runAI, changed, notify, usage, check: () => keepApart(),
  aboutRefs: (...args) => chats.aboutRefs(...args), // chats is made below, and nothing asks before that
  drawArtifacts: () => syncArtifacts(changed).catch((error) => console.error(new Date().toISOString(), error.message)).finally(changed),
})
const chats = createChats({ runAI, factory, notify, changed: chatsChanged, limits: (provider, account) => plans.get(`${provider}:${account}`) ?? [] })

const watchers = new Map()
const filesAt = new Map() // when a file that the Context page shows last changed, per folder
// Git and editors change many files in one go. So the page hears of a folder once, at the end of three seconds, and
// the last change is never missed.
const settling = new Map() // folder -> the timer that will tell of its changes
function filesChanged(dir) {
  if (settling.has(dir)) return
  settling.set(dir, setTimeout(() => {
    settling.delete(dir)
    filesAt.set(dir, Date.now())
    changed()
  }, 3000))
}
function watchAll() {
  const wanted = new Set(getConfig().projects.map((project) => project.path))
  for (const [dir, watcher] of watchers) {
    if (wanted.has(dir)) continue
    watcher?.close()
    watchers.delete(dir)
    clearTimeout(settling.get(dir))
    settling.delete(dir)
  }
  for (const dir of wanted) if (!watchers.has(dir)) watchers.set(dir, watchProject(dir, () => filesChanged(dir)))
}

// ---- what the page can ask for -------------------------------------------
const configChange = (edit) => {
  const config = getConfig()
  const result = edit(config)
  saveConfig(config)
  chats.endWaiting() // what a chat may read and which account it uses are set when its Claude starts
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
const isBusy = (project) => factory.busyIn(project.id) + chats.busyIn(project.id) > 0
const withBusy = () => getConfig().projects.map((project) => ({ path: project.path, busy: isBusy(project) }))
const spaceNamed = (id) => {
  if (!SPACES.includes(id)) throw new Error('Choose Work or Personal.')
  return id
}
// Columns and rows, kept within what a screen can be.
function terminalSize({ cols, rows }) {
  if (!Number.isInteger(cols) || !Number.isInteger(rows)) throw new Error('That is not a size of a terminal.')
  return [Math.min(Math.max(cols, 20), 500), Math.min(Math.max(rows, 5), 200)]
}
// What was typed or pasted. A long paste still fits.
function terminalKeys({ keys }) {
  if (typeof keys !== 'string' || !keys || keys.length > 100_000) throw new Error('That can not be typed into a terminal.')
  return keys
}
const providerNamed = (id = 'claude') => {
  if (!PROVIDERS.includes(id)) throw new Error('Choose Claude, OpenAI, Google or OpenCode.')
  return id
}
// The first look at an account can take a while. The page does not wait long for it, it gets the answer as soon as that is there.
function soon(check) {
  const { promise, resolve } = Promise.withResolvers()
  const late = setTimeout(() => (resolve({ installed: true, signedIn: false, plan: '', email: '', checking: true }), check.then(changed)), 2500)
  check.then((value) => (clearTimeout(late), resolve(value)))
  return promise
}
// ---- one sign-in for one side ----------------------------------------------
// Work and Personal never use the same Claude, OpenAI or Google account, or the same key in OpenCode. An account is told
// apart by its email.
const otherSide = (space) => SPACES.find((other) => other !== space)
// shortcut: a sign-in that gives no email can't be compared, and one email with two plans counts as one account.
const sameAs = (a, b) => Boolean(a?.signedIn && b?.signedIn && a.email && a.email.toLowerCase() === b.email?.toLowerCase())
const problems = new Map() // "side:provider" -> why a sign-in was not kept
const taken = (provider, space) => `That is the same ${NAMES[provider]} account that ${SIDES[otherSide(space)]} uses. Work and Personal each need their own. If the sign-in page picked it by itself, sign out on that website in your browser first.`
// It can also happen outside Orkovo, by signing in from a terminal. Then one side loses it: the one that has the
// computer's sign-in, as that is what changed, or else Personal.
// shortcut: the accounts are remembered for a few minutes, so this can notice it that much later.
async function keepApart() {
  for (const provider of ['claude', 'openai']) { // Google has one account, which only one side can have
    const config = getConfig()
    const [work, personal] = await Promise.all(SPACES.map((space) => AI[provider].account(accountOf(config, space, provider))))
    if (!sameAs(work, personal)) continue
    const loser = config.computer[provider] || 'personal'
    if (config.computer[provider]) configChange((latest) => void (latest.computer[provider] = ''))
    else await AI[provider].signOut(loser)
    chats.endWaiting()
    problems.set(`${loser}:${provider}`, taken(provider, loser))
    changed()
  }
}
// OpenCode has no page to sign in on: a side adds keys of services, and each one is kept when its request is done.
async function addKey(space, { integration, key, computer }) {
  if (computer) throw new Error('OpenCode does not use the sign-ins of this computer. Add a key instead.')
  if (typeof integration !== 'string' || !/^\w[\w.-]{0,99}$/.test(integration)) throw new Error('Choose a service.')
  if (typeof key !== 'string' || !key.trim() || key.length > 10_000) throw new Error('Paste the key of the service.')
  // Not `taken`: OpenCode has no website to sign out on.
  const refusal = `${SIDES[otherSide(space)]} already uses that key. Work and Personal each need their own.`
  const added = await AI.opencode.signIn(space, { integration, key: key.trim(), refusal })
  if (!added) throw new Error('Another key is being added. Wait a moment and try again.')
  changed()
}
// What Claude Code is set to in the account of a side. A mistake in a settings file is shown with it, and stops nothing else.
function claudeCode(account) {
  const found = { compacting: null, missingSetup: [], setupProblem: '' }
  try {
    found.compacting = compactingOf(account)
    found.missingSetup = missingFrom(account)
  } catch (error) {
    found.setupProblem = error.message
  }
  return found
}
// The settings of one side, with the accounts it works with.
async function spaceOf(config, id) {
  const ai = PROVIDERS.map(async (name) => {
    const account = accountOf(config, id, name)
    return [name, { ...(await soon(AI[name].account(account))), own: Boolean(account), holder: config.computer[name] ?? '', problem: problems.get(`${id}:${name}`) ?? '', limits: plans.get(`${name}:${account}`) ?? [], signingIn: AI[name].signingIn(id) }]
  })
  const agents = userAgents(accountOf(config, id))
  const accounts = Object.fromEntries(await Promise.all(ai))
  const { work, [id]: side } = config.spaces
  const fromWork = id === 'personal' && !side.ready && work.ready && copyFactory(work, side, accounts, agents)
  return { ...side, ...(fromWork && { fromWork }), account: accountOf(config, id), folder: claudeDir(id), ...claudeCode(accountOf(config, id)), agents, ai: accounts, jira: jiraAccount(id) }
}
// How much of each plan is used. Only looked up while someone has Orkovo open.
const plans = new Map() // provider and account -> its limits
let plansAt = 0
async function readPlans() {
  if (!pages.size || Date.now() - plansAt < 4 * 60_000) return
  plansAt = Date.now()
  await keepApart()
  await Promise.all(PROVIDERS.flatMap((name) => accountsInUse(getConfig(), name).map(async (account) => {
    if ((await AI[name].account(account)).signedIn) plans.set(`${name}:${account}`, await usage(name, account).catch(() => []))
  })))
  changed()
}
async function checkAccounts(fresh) {
  await Promise.all(PROVIDERS.flatMap((name) => accountsInUse(getConfig(), name).map((account) => AI[name].account(account, fresh))))
  await keepApart()
}
const syncProject = (id) => syncJira(id, { factory, changed })
// What the person added to what an agent knows is kept as files, and named under it.
const keepKnown = (body, knows = '') => (body.files?.length ? { ...body, knows: chats.keep({ text: body.knows ?? knows, files: body.files }) } : body)
// Who can do the sub-tasks of each project, for the checklists. Looked up once for each project.
function agentsFor(config) {
  const agents = getAgents()
  const found = new Map()
  return (id) => {
    if (!found.has(id)) {
      const project = config.projects.find((item) => item.id === id)
      found.set(id, [agents.filter((item) => item.space === project.space), fileAgents(config, project)])
    }
    return found.get(id)
  }
}
const folderAt = (input) => {
  const dir = path.resolve(String(input ?? '').trim().replace(/^~(?=[\\/]|$)/, os.homedir()))
  if (!input || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new Error('That folder could not be found.')
  return fs.realpathSync(dir)
}

// On both sides, the Claude plan that does the work starts as the one of the side whose settings it follows.
const share = (project) => Object.assign(project, { both: true, pays: project.pays ?? project.space })
const newProject = (dir, space, tags = [], both = false) => {
  const project = { id: newId(), name: path.basename(dir), path: dir, space, tags, tagsOff: [], overrides: {}, links: {}, notes: '' }
  return both ? share(project) : project
}

const routes = {
  'GET /api/state': async () => {
    const config = getConfig()
    const whoCan = agentsFor(config)
    const spaces = { work: await spaceOf(config, 'work'), personal: await spaceOf(config, 'personal') }
    // Read with the tasks, with no wait between, so that a task made just now is not without its chat.
    const madeIn = chats.madeIn()
    return {
      version, home: HOME, startAtLogin: startsAtLogin(), joinChats: joinsChats(), options: { steps: MORE_STEPS, works: WORK_STEPS, models: MODELS, efforts: EFFORTS, faces: FACES },
      agents: getAgents(),
      spaces,
      vaults: obsidianVaults(),
      projects: config.projects.map((project) => ({ artifacts: [], ...project, jiraSync: jiraSync(project.id), factory: factoryFor(config, project), busy: factory.busyIn(project.id), filesAt: filesAt.get(project.path) ?? 0, missing: !fs.existsSync(project.path) })),
      // The plan, the flow and the full instructions are only sent with the task itself. Of the sub-tasks, only the list.
      // MCP servers are for the sidebar, which asks for them itself.
      refs: lastRefs(),
      tasks: listTasks().filter((task) => config.projects.some((project) => project.id === task.projectId)).map(({ map, plan, subtasks, base, details, found, tries = [], comments = [], ...task }) => ({
        ...task, ref: refOf(task.id), chat: madeIn.get(task.id), live: factory.views.state(task.id), trying: tries.some((item) => !item.endedAt), comments: comments.length, hasMap: Boolean(map), hasPlan: Boolean(plan), kept: planKept(task), checklist: checklistOf({ ...task, subtasks, comments }, ...(subtasks?.length ? whoCan(task.projectId) : [])),
        runs: task.runs.map(({ details, checks, next, asks, musts, popped, servers, ...run }) => ({ ...run, activity: factory.activity(run.id), ...(asks && { asks: asks.map(({ answer, ...ask }) => ({ ...ask, activity: factory.asking(ask.id) })) }) })),
      })),
      schedules: getSchedules(), cloud: getCloud(), artifacts: { ...listArtifacts(), syncing: syncProgress() }, machine: await machine(), storage: storage(), trashName: trashName(),
      standards: getStandards(), standardKinds: STANDARD_KINDS, designs: getDesigns(), designsSynced: load('designsSynced', null),
      autoClean: autoClean(config), tidied: load('tidied', null),
    }
  },
  'GET /api/stats': () => taskStats(new Date(), chats.lastTimes()),
  'GET /api/activity': () => activity(),
  'GET /api/use': () => use(),
  'GET /api/health': () => health(),
  'PATCH /api/spaces/:id': ({ id, body }) =>
    configChange((config) => {
      const space = config.spaces[spaceNamed(id)]
      const { works, ...factory } = cleanFactory(body.factory ?? {})
      Object.assign(space.factory, factory)
      Object.assign(space.factory.works, works)
      if (['none', 'look'].includes(body.relatedStart)) space.relatedStart = body.relatedStart
      if (PROVIDERS.includes(body.provider)) space.provider = body.provider
      if (body.claudeAi !== undefined) space.claudeAi = Boolean(body.claudeAi)
      // Kept in the settings of Claude Code, not by Orkovo.
      if (body.compacting !== undefined) setCompacting(accountOf(config, id), Boolean(body.compacting))
    }),
  // What the person set up for Claude Code on this computer, into the side's account where it is missing.
  'POST /api/spaces/:id/copy-setup': ({ id }) => configChange((config) => copySetup(accountOf(config, spaceNamed(id)))),
  // What the person chose in the first steps, all at once, so that a side is never half set up.
  'POST /api/spaces/:id/set-up': async ({ id, body }) => {
    const space = spaceNamed(id)
    const dirs = [...new Set((body.projects ?? []).map(folderAt))]
    const { steps, works } = (body.same && (await spaceOf(getConfig(), space)).fromWork) || cleanFactory({ steps: body.steps })
    return configChange((config) => {
      const side = config.spaces[space]
      for (const dir of dirs) if (!config.projects.some((project) => project.path === dir)) config.projects.push(newProject(dir, space))
      if (steps) side.factory.steps = steps
      Object.assign(side.factory.works, works)
      side.ready = true
    })
  },
  'PATCH /api/spaces/:id/obsidian': ({ id, body }) =>
    configChange((config) => {
      const { obsidian } = config.spaces[spaceNamed(id)]
      const theirs = config.spaces[otherSide(id)].obsidian.vault
      if (body.vault !== undefined) {
        const vault = folderAt(body.vault)
        if (theirs && (holds(theirs, vault) || holds(vault, theirs))) throw new Error(`${SIDES[otherSide(id)]} uses that vault. Work and Personal each need their own.`)
        obsidian.vault = vault
      }
      if (body.savePlans !== undefined) obsidian.savePlans = Boolean(body.savePlans)
      if (body.on !== undefined) obsidian.on = Boolean(body.on)
      if (obsidian.on && !fs.existsSync(obsidian.vault)) throw new Error('Choose the folder of your vault first.')
    }),
  // The person signs in on the page of Claude, OpenAI or Google in the browser. Until that is done, nothing changes here.
  // With "computer" the side takes the sign-in that the program already has on this computer. Google only has that one.
  // OpenCode takes {integration, key} instead, and never has the one of the computer.
  'POST /api/spaces/:id/sign-in': async ({ id, body }) => {
    const space = spaceNamed(id)
    const provider = providerNamed(body.provider)
    if (provider === 'opencode') return addKey(space, body)
    const computer = provider === 'google' || Boolean(body.computer)
    const account = computer ? '' : space
    const { [provider]: holder } = getConfig().computer
    if (computer && holder && holder !== space) throw new Error(`${SIDES[otherSide(space)]} uses the ${NAMES[provider]} sign-in of this computer, so ${SIDES[space]} can’t.`)
    problems.delete(`${space}:${provider}`)
    const take = async (found) => {
      const theirs = await AI[provider].account(accountOf(getConfig(), otherSide(space), provider), true)
      if (sameAs(found, theirs)) {
        if (!computer) await AI[provider].signOut(account)
        throw new Error(taken(provider, space))
      }
      configChange((config) => {
        if (computer) config.computer[provider] = space
        else if (config.computer[provider] === space) config.computer[provider] = ''
      })
    }
    const found = await AI[provider].account(account, true)
    // Already done in a terminal: then only take it.
    if (found.signedIn) return take(found)
    if (computer && provider !== 'google') throw new Error(`${NAMES[provider]} is not signed in on this computer.`)
    AI[provider].signIn(account).then(async (done) => done && take(await AI[provider].account(account)))
      .catch((error) => {
        console.error(new Date().toISOString(), error.message)
        problems.set(`${space}:${provider}`, error.message)
      }).finally(changed)
    changed()
  },
  'POST /api/spaces/:id/stop-sign-in': ({ id, body }) => void AI[providerNamed(body.provider)].stopSignIn(spaceNamed(id)),
  'POST /api/spaces/:id/sign-out': async ({ id, body }) => {
    const space = spaceNamed(id)
    const provider = providerNamed(body.provider)
    if (getConfig().projects.some((project) => sidesOf(project).includes(space) && isBusy(project))) throw new Error('Work is going on with this account. Wait until it is done, or stop it first.')
    const holder = getConfig().computer[provider] === space
    // The sign-in of this computer stays, other programs use it: the side only stops using it. Google's is signed out,
    // as there is no other way to change it.
    if (provider === 'google' ? holder : !holder) await AI[provider].signOut(holder ? '' : space)
    problems.delete(`${space}:${provider}`)
    chats.endWaiting()
    if (holder) configChange((config) => void (config.computer[provider] = ''))
    else changed()
  },
  // The services that a side can add a key for in OpenCode.
  'GET /api/spaces/:id/opencode': async ({ id }) => ({ services: await AI.opencode.services(spaceNamed(id)) }),
  // Jira: one account for each side. The person signs in on Atlassian's own page, and that comes back to /jira/callback.
  'POST /api/spaces/:id/jira/sign-in': ({ id }) => signInToJira(spaceNamed(id), port),
  'POST /api/spaces/:id/jira/sign-out': async ({ id }) => (await signOutOfJira(spaceNamed(id)), changed()),
  'GET /api/spaces/:id/jira/sites': async ({ id }) => ({ sites: await jiraSites(spaceNamed(id)) }),
  'GET /api/spaces/:id/jira/projects': async ({ id, query }) => ({ projects: await jiraProjects(spaceNamed(id), query.get('site'), query.get('find') ?? '') }),
  // Without a site the project is not linked to Jira any more. Its tasks stay.
  'PATCH /api/projects/:id/jira': async ({ id, body }) => {
    const jira = body.site ? await chooseJira(projectOf(getConfig(), id).space, body) : undefined
    configChange((config) => void (projectOf(config, id).jira = jira))
    if (jira) syncProject(id).catch(() => {}) // what went wrong is shown with the project
  },
  'POST /api/projects/:id/jira/sync': ({ id }) => syncProject(id),
  // A plan that runs by itself starts its tasks one after the other. It can also have its own number of agents.
  'PATCH /api/projects/:id/plans': ({ id, body }) =>
    configChange((config) => {
      const project = projectOf(config, id)
      const name = line(body.name, 80)
      if (body.auto !== undefined) {
        project.autoPlans = (project.autoPlans ?? []).filter((other) => other !== name)
        if (name && body.auto) project.autoPlans.push(name)
      }
      if (name && body.agents !== undefined) {
        const { [name]: _, ...others } = project.planAgents ?? {}
        const most = agentCount(body.agents)
        project.planAgents = most ? { ...others, [name]: most } : others
      }
    }),
  'POST /api/ai/check': async () => (await checkAccounts(true), changed()),

  'GET /api/folders': () => knownFolders(getConfig().projects.map((project) => project.path)),
  'POST /api/folders/pick': async () => ({ path: await pickFolder() }),
  // `path` is the new folder, the whole of it, as the page shows it.
  'POST /api/folders/clone': async ({ body }) => {
    const target = String(body.path ?? '')
    // A short path would be taken from wherever the server was started.
    if (!/^~[\\/]/.test(target) && !path.isAbsolute(target)) throw new Error('Choose a folder to clone into, such as ~/code.')
    return { path: await cloneProject(String(body.address ?? '').trim(), path.join(folderAt(path.dirname(target)), path.basename(target))) }
  },
  // What Orkovo finds in a folder, before it is added.
  'POST /api/folders/look': ({ body }) => projectContext(folderAt(body.path)),
  // The folders in one, and the side of those that are a project already.
  'POST /api/folders/inside': ({ body }) => {
    const dir = folderAt(body.path)
    const { projects } = getConfig()
    const folders = foldersIn(dir).map((folder) => {
      const { space, both } = projects.find((project) => project.path === folder.path) ?? {}
      return { ...folder, side: space, both }
    })
    return { path: dir, folders }
  },
  // With `both`, a folder that is a project on one side becomes one on both. Its settings stay on the side it was on.
  'POST /api/projects': ({ body }) =>
    configChange((config) => {
      const real = folderAt(body.path)
      const space = spaceNamed(body.space ?? 'work')
      const there = config.projects.find((project) => project.path === real)
      if (there) {
        if (there.both || (!body.both && there.space === space)) throw new Error('That folder is already a project.')
        if (!body.both) throw new Error(`That folder is already a project on ${SIDES[there.space]}. Choose Both to use it on both sides.`)
        there.tags = cleanTags([...there.tags, ...cleanTags(body.tags)])
        return share(there)
      }
      const project = newProject(real, space, cleanTags(body.tags), body.both)
      config.projects.push(project)
      return project
    }),
  'PATCH /api/projects/:id': async ({ id, body }) => {
    // Looking up who is signed in takes a moment, so that is done before anything changes.
    if (body.pays !== undefined) {
      const config = getConfig()
      const project = projectOf(config, id)
      const pays = spaceNamed(body.pays)
      if (!(body.both ?? project.both)) throw new Error('Only a project on both sides can use the other plan. Choose Both first.')
      if (pays !== payerOf(project) && !(await AI.claude.account(accountOf(config, pays, 'claude'))).signedIn) throw new Error(`Claude is not signed in on ${SIDES[pays]}. Sign in there under Settings first.`)
    }
    return configChange((config) => {
      const project = projectOf(config, id)
      if (body.name !== undefined) project.name = String(body.name).trim().slice(0, 80) || project.name
      if (body.space !== undefined && body.space !== project.space) {
        project.space = spaceNamed(body.space)
        // Nothing of the side that it leaves goes with it.
        Object.assign(project, { notes: '', design: '' })
        delete project.jira
        // Between Work and Personal nothing stays open by itself.
        for (const other of config.projects.filter(({ space }) => space !== project.space))
          for (const link of [project.links[other.id], other.links?.[project.id]]) if (link) link.level = 'none'
      }
      if (body.tags) project.tags = cleanTags(body.tags)
      if (body.tagsOff) project.tagsOff = cleanTags(body.tagsOff)
      if (body.notes !== undefined) project.notes = noteFolders(config.spaces[project.space].obsidian.vault).includes(body.notes) ? body.notes : ''
      if (body.testServers) project.testServers = (project.testServers ?? []).filter((server) => body.testServers.includes(server)) // new ones only come from a question
      if (body.standardsOff) project.standardsOff = cleanTags(body.standardsOff)
      if (body.design !== undefined) project.design = getDesigns().some((item) => item.id === body.design && item.space === project.space) ? body.design : ''
      if (body.overrides) project.overrides = overrideFactory(config.spaces[project.space].factory, project.overrides, cleanFactory(body.overrides, true))
      // After a move, so that a project which now goes on both sides starts with the plan of where it is.
      if (body.both) share(project)
      else if (body.both !== undefined) {
        delete project.both
        delete project.pays
      }
      if (project.both && body.pays !== undefined) project.pays = body.pays
    })
  },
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
        for (const [a, b] of [[from, to], [to, from]]) a.links[b.id] = { level: firstLevel(config, a, b), ask: true, tags: [], ...a.links[b.id], hand: Boolean(body.hand) }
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
    const config = getConfig()
    const project = projectOf(config, id)
    const { obsidian } = config.spaces[project.space]
    return { ...(await projectContext(project.path)), notes: listNotes(notesFolder(obsidian, project)), noteFolders: obsidian.on ? noteFolders(obsidian.vault) : [] }
  },
  'GET /api/projects/:id/files': ({ id, query }) => projectFiles(projectOf(getConfig(), id).path, query.get('q')),
  'GET /api/projects/:id/file': ({ id, query }) => ({ text: readContextFile(projectOf(getConfig(), id).path, query.get('path')) }),

  'PATCH /api/settings': ({ body }) =>
    configChange((config) => {
      if (body.joinChats !== undefined) setJoinChats(Boolean(body.joinChats))
      if (body.startAtLogin !== undefined) setStartAtLogin((config.startAtLogin = Boolean(body.startAtLogin)))
      // It deletes for good, so only a plain true switches it on.
      if (body.autoClean !== undefined) config.autoClean = body.autoClean === true
    }),

  'POST /api/standards/read': ({ body }) => readStandards(body.files, spaceNamed(body.space)),
  'POST /api/standards': ({ body }) => (changed(), addStandards(body.rows)),
  'PATCH /api/standards/:id': ({ id, body }) => (changed(), changeStandard(id, body)),
  'DELETE /api/standards/:id': ({ id }) => (changed(), removeStandard(id)),

  'POST /api/agents': ({ body }) => (changed(), addAgent(keepKnown(body))),
  'PATCH /api/agents/:id': ({ id, body }) => (changed(), changeAgent(id, keepKnown(body, getAgents().find((item) => item.id === id)?.knows))),
  'DELETE /api/agents/:id': ({ id }) => (changed(), removeAgent(id)),
  // The skills that an agent of this side can have: of its Claude folder and of its projects, once for each name.
  'GET /api/spaces/:id/skills': ({ id }) => {
    const config = getConfig()
    const space = spaceNamed(id)
    const dirs = [claudeDir(accountOf(config, space)), ...config.projects.filter((project) => project.space === space).map((project) => path.join(project.path, '.claude'))]
    const found = dirs.flatMap((dir) => skillsIn(path.join(dir, 'skills'))).filter((skill) => SKILL_NAME.test(skill.name))
    // Of two with one name, the first one found is shown.
    const once = new Map(found.reverse().map(({ name, about }) => [name, { name, about }]))
    return { skills: [...once.values()].sort((a, b) => a.name.localeCompare(b.name)) }
  },

  'POST /api/designs/read': ({ body }) => readDesign(body.files, spaceNamed(body.space)),
  // The same design system with the person's answers filled in, so the page can show it before it is saved.
  'POST /api/designs/look': ({ body }) => cleanDesign(body.found, body.answers),
  'POST /api/designs': ({ body }) => {
    const { id } = saveDesign(body)
    return configChange((config) => {
      const project = config.projects.find((item) => item.id === body.project)
      if (project && getDesigns().some((item) => item.id === id && item.space === project.space)) project.design = id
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

  // With `auto`, nobody chose the Factory in so many words, so the plan waits for their OK.
  'POST /api/tasks': ({ body }) => factory.add({ ...body, details: chats.keep({ text: body.details, files: body.files }) }, { approve: body.auto === true }),
  'GET /api/tasks/:id': ({ id }) => {
    const { base, ...task } = getTask(id) ?? {}
    if (!task.id) throw new Error('That task no longer exists.')
    return { ...task, ref: refOf(id) }
  },
  // Where the task or chat with a reference is.
  'GET /api/refs/:ref': ({ ref }) => {
    const id = idOf(ref)
    // One that is old is taken along from now on, so the page can open it.
    const task = id && ref.startsWith('T') && showTask(id) && getTask(id)
    if (task && getConfig().projects.some((project) => project.id === task.projectId)) return { path: `/tasks/${id}` }
    if (id && ref.startsWith('C') && chats.has(id)) return { path: `/chats/${id}` }
    throw new Error(`Nothing has the reference ${ref}, or it was removed.`)
  },
  'GET /api/tasks/:id/changes': async ({ id }) => ({ files: await chats.whoChanged(id, (await factory.changes(id)) ?? savedChanges(id) ?? []) }),
  // The sidebar, and the plan of one of its TODOs.
  'GET /api/tasks/:id/side': ({ id }) => chats.taskSide(id),
  'GET /api/tasks/:id/side/plan': ({ id }) => chats.taskPart(id),
  'GET /api/tasks/:id/todo': ({ id }) => factory.todo(id),
  'POST /api/tasks/:id/todo/open': ({ id, body }) => openFile(factory.todoFile(id, body.file)),
  // The document that a task made, and the other files.
  'GET /api/tasks/:id/files/:at': ({ id, at }) => showFile(factory.file(id, at)),
  'POST /api/tasks/:id/files/:at/open': ({ id, at }) => openFile(factory.file(id, at)),
  // What the person added to a message, to read in the viewer. A file that is not sent yet comes along.
  'GET /api/added': ({ query }) => {
    const file = addedFile(query.get('at'))
    return { ...showAdded(path.basename(file), fs.readFileSync(file)), opens: canOpen(file) }
  },
  'POST /api/added/open': ({ body }) => openFile(addedFile(body.at)),
  'POST /api/preview': ({ body }) => showAdded(path.basename(String(body.name)), Buffer.from(String(body.data ?? ''), 'base64')),
  'DELETE /api/tasks/:id': ({ id }) => {
    const { jira, projectId } = getTask(id) ?? {}
    factory.remove(id)
    // Otherwise the next sync would bring it back.
    if (jira) configChange(({ projects }) => projects.filter((project) => project.id === projectId).forEach((project) => (project.jiraRemoved = [...(project.jiraRemoved ?? []), jira.id].slice(-2000))))
  },
  'PATCH /api/tasks/:id': ({ id, body }) => factory.setPlan(id, body.group, body.agents, body.permissions),
  'POST /api/tasks/:id/dismiss': ({ id }) => factory.dismiss(id),
  'POST /api/tasks/:id/restore': ({ id }) => factory.restore(id),
  'POST /api/tasks/:id/checked': ({ id, body }) => factory.checked(id, body.on),
  'POST /api/tasks/:id/ticked': ({ id, body }) => factory.ticked(id, Number(body.at), body.on),
  'POST /api/tasks/:id/snooze': ({ id, body }) => factory.snooze(id, body.runId, body.on),
  'POST /api/tasks/:id/artifacts': ({ id, body }) => factory.addArtifact(id, body),
  'POST /api/tasks/:id/start': ({ id }) => factory.start(id),
  'POST /api/tasks/:id/stop': ({ id }) => factory.stop(id),
  'POST /api/tasks/:id/answer': ({ id, body }) => factory.answer(id, body.runId, body.text, body.askedAt),
  'POST /api/tasks/:id/comment': ({ id, body }) => factory.comment(id, { ...body, text: chats.keep(body) }),
  // The live view: pause, take over, press, type, open it again.
  'POST /api/tasks/:id/live': ({ id, body }) => factory.views.act(id, body),
  'GET /api/tasks/:id/tries/:at/file': ({ id, at }) => factory.views.copy(id, at),
  'POST /api/tasks/:id/remove-worktree': ({ id }) => factory.removeWorktree(id),
  // What one run did, as a chat.
  'GET /api/tasks/:id/runs/:run/chat': ({ id, run, query }) => chats.runChat(id, run, { from: query.has('from') ? Number(query.get('from')) : null, have: query.get('have'), before: query.has('before') ? Number(query.get('before')) : null }),
  'GET /api/tasks/:id/pictures': ({ id }) => chats.taskPictures(id),

  // The page asks for this when it hears that a chat changed, and now and then to be sure. `watched` says whether changes
  // in other programs are noticed too. Without that, the page asks more often.
  'GET /api/chats': ({ query }) => ({ ...chats.page({ open: query.get('open'), from: query.has('from') ? Number(query.get('from')) : null, have: query.get('have'), project: query.get('project') }), watched: Boolean(watching?.all()) }),
  'POST /api/chats': async ({ body }) => (await keepApart(), chats.start(body)),
  'GET /api/chats/:id/side': ({ id }) => chats.side(id),
  'GET /api/chats/:id/side/plan': ({ id }) => chats.part(id),
  'GET /api/chats/:id/changes': ({ id }) => chats.changes(id),
  'GET /api/chats/:id/git': ({ id }) => chats.git(id),
  'POST /api/chats/:id/git/:what': ({ id, what, body }) => chats.gitDo(id, what, body),
  'GET /api/chats/:id/earlier': ({ id, query }) => chats.earlier(id, Number(query.get('before'))),
  'GET /api/chats/:id/pictures': ({ id }) => chats.pictures(id),
  'PATCH /api/chats/:id': ({ id, body }) => chats.setPermissions(id, body.permissions),
  'POST /api/chats/:id/send': async ({ id, body }) => (await keepApart(), await chats.leaveTerminal(id), chats.send(id, body)),
  'POST /api/chats/:id/stop': ({ id }) => chats.stop(id),
  'POST /api/chats/:id/live': ({ id, body }) => chats.live(id, body),
  // The chat as a real terminal. GET of the first address is its output, as it comes (streamTerminal).
  'POST /api/chats/:id/terminal': async ({ id, body }) => {
    const size = terminalSize(body)
    await keepApart()
    return chats.openTerminal(id, ...size)
  },
  'POST /api/chats/:id/terminal/keys': ({ id, body }) => chats.typeInTerminal(id, terminalKeys(body)),
  'POST /api/chats/:id/terminal/size': ({ id, body }) => chats.sizeTerminal(id, ...terminalSize(body)),
  'POST /api/chats/:id/factory': async ({ id, body }) => (await keepApart(), chats.toFactory(id, body)),
  'POST /api/chats/:id/forget': ({ id }) => chats.forget(id),
  'POST /api/link': ({ body }) => openLink(body.url, port),

  'POST /api/schedules': ({ body }) => (changed(), addSchedule(body)),
  'PATCH /api/schedules/:id': ({ id, body }) => (changed(), changeSchedule(id, body)),
  'DELETE /api/schedules/:id': ({ id }) => (changed(), removeSchedule(id)),
  'POST /api/storage/look': () => {
    const trees = listTasks().filter((task) => ['done', 'dismissed'].includes(task.status) && task.worktree).map(({ id, title, worktree }) => ({ id, title, path: worktree.root }))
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

// ---- what is looked for elsewhere ----------------------------------------
// New artifacts in the chats, and new issues in Jira. On each beat and when a page connects, it is checked whether it is
// time. The first looks are right after the start, so the times count from there.
let scannedAt = Date.now()
let syncedAt = Date.now()
let syncing // one sync of all projects at a time
const overdue = (at, minutes) => Date.now() - at > minutes * 60_000 - 1000 // a second less, as a beat can be a moment early
async function scan() {
  scannedAt = Date.now()
  if (SPACES.some((space) => getConfig().spaces[space].claudeAi) && (await scanArtifacts())) changed()
}
function syncAllJira() {
  syncedAt = Date.now()
  return (syncing ??= (async () => {
    for (const { id, jira, space } of getConfig().projects)
      if (jira && jiraAccount(space) && !jiraAccount(space).ended) await syncProject(id).catch((error) => console.error(new Date().toISOString(), error.message))
  })().finally(() => (syncing = undefined)))
}
function lookElsewhere() {
  if (process.env.ORKOVO_NO_SCAN) return
  // The artifacts only show on the page. Jira's issues also become tasks and schedules without one, only less soon.
  if (pages.size && overdue(scannedAt, 5)) scan().catch((error) => console.error(new Date().toISOString(), error.message))
  if (overdue(syncedAt, pages.size ? 5 : 15)) syncAllJira().catch((error) => console.error(new Date().toISOString(), error.message))
}

// ---- http ----------------------------------------------------------------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }
const FILE_TYPES = { '.html': TYPES['.html'], '.htm': TYPES['.html'], '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }
const send = (response, status, body, headers = {}) => {
  response.writeHead(status, { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...headers })
  response.end(body)
}
const json = (response, status, value) => send(response, status, JSON.stringify(value ?? {}), { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
const same = (given) => given?.length === key.length && timingSafeEqual(Buffer.from(given), Buffer.from(key))

// A terminal as it goes on: its recent output, then each new piece. As JSON, so line breaks and control signs stay whole.
function streamTerminal(response, id) {
  response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' })
  const say = (value, event) => response.write(`${event ? `event: ${event}\n` : ''}data: ${JSON.stringify(value)}\n\n`)
  const end = () => (say(true, 'end'), response.end())
  const leave = chats.watchTerminal(id, { data: say, moved: (next) => say(next, 'chat'), end })
  if (!leave) return end()
  response.on('close', leave)
}

// Files come in as base64, so reading them needs more room than anything else.
const READS_FILES = /^\/api\/(preview|standards\/read|designs\/read|agents(\/[\w-]+)?|chats(\/[\w-]+\/(send|factory))?|tasks(\/[\w-]+\/comment)?)$/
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
    if (!same(url.searchParams.get('key'))) return send(response, 403, 'This link is out of date. Open the Orkovo app.')
    const signIn = { 'Set-Cookie': `orkovo_${port}=${key}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000` }
    // The desktop app's web view on macOS does not send the cookie along with a redirect. So there the page itself moves on.
    if (url.searchParams.has('app')) return send(response, 200, "<script>location.replace('/' + location.hash)</script>", { 'Content-Type': TYPES['.html'], ...signIn })
    return send(response, 302, '', { Location: '/', ...signIn })
  }
  // Atlassian's page sends the browser here, and then it leaves the cookie out. finishJira checks who is asking.
  if (url.pathname === '/jira/callback') {
    const text = await finishJira(url.searchParams).then(() => 'Signed in to Jira. You can close this window and go back to Orkovo.', (error) => error.message)
    changed()
    return send(response, 200, `<!doctype html><meta charset="utf-8"><title>Orkovo</title><style>body{font:16px/1.5 system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0;padding:0 24px;text-align:center;color-scheme:light dark}</style><p>${text.replace(/[&<>"]/g, (sign) => `&#${sign.charCodeAt(0)};`)}</p>`, {
      'Content-Type': TYPES['.html'], 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'", 'Cache-Control': 'no-store',
    })
  }
  // An AI that works for Orkovo right now. The end of the address is its key.
  const token = url.pathname.match(/^\/mcp\/([0-9a-f]{48})$/)?.[1]
  if (token) return answerMcp(request, response, { views: factory.views, token, body: () => readBody(request, 1e6) })
  const cookie = request.headers.cookie?.match(new RegExp(`(?:^|; )orkovo_${port}=([0-9a-f]+)`))?.[1]
  if (!same(cookie)) return send(response, 401, 'Open the Orkovo app. This browser is not signed in to it.')
  // Other sites, and artifact previews, must not be able to use the page's sign-in.
  const site = request.headers['sec-fetch-site']
  const origin = request.headers.origin
  if (/^\/(api|live)\//.test(url.pathname) && ((site && site !== 'same-origin') || (origin && origin !== url.origin))) return send(response, 403, 'Forbidden')

  try {
    const shown = request.method === 'GET' && url.pathname.match(/^\/api\/chats\/([\w-]+)\/terminal$/)?.[1]
    if (shown) return streamTerminal(response, shown)
    if (url.pathname === '/api/events') {
      response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' })
      response.write('data: hello\n\n')
      pages.add(response)
      watching ??= watchChats(chatsChanged)
      readPlans().catch((error) => console.error(new Date().toISOString(), error.message))
      lookElsewhere()
      return request.on('close', () => {
        pages.delete(response)
        if (pages.size) return
        watching?.close()
        watching = null
      })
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
    // The live view as pictures: the newest one of what is open, or one that was kept.
    const [, seen, kind, name] = url.pathname.match(/^\/live\/([\w-]+)\/(picture|\w+)\/([\w-]+)$/) ?? []
    if (seen) {
      const type = (data) => ({ 'Content-Type': data[0] === 0x89 ? 'image/png' : 'image/jpeg' })
      if (kind === 'picture') {
        const next = await factory.views.picture(seen, name, Number(url.searchParams.get('after')) || 0)
        return next ? send(response, 200, next.data, { ...type(next.data), 'X-Picture': String(next.n), 'Cache-Control': 'no-store' }) : send(response, 204, '')
      }
      const kept = factory.views.shot(seen, kind, name)
      return kept ? send(response, 200, kept, { ...type(kept), 'Cache-Control': 'private, max-age=31536000, immutable' }) : send(response, 404, 'That picture is gone.')
    }
    const [, chat, at] = url.pathname.match(/^\/picture\/([\w-]+)\/(.+)$/) ?? []
    if (chat) {
      const picture = chats.picture(chat, decodeURIComponent(at))
      // A line of a chat never changes.
      return picture ? send(response, 200, picture.data, { 'Content-Type': picture.type, 'Cache-Control': 'private, max-age=31536000, immutable' }) : send(response, 404, 'That picture is gone.')
    }
    // Only a PDF is fetched by itself. Anything else the person added could be a page with scripts.
    const pdf = url.pathname.match(/^\/added\/(.+\.pdf)$/i)?.[1]
    if (pdf) return send(response, 200, fs.readFileSync(addedFile(decodeURIComponent(pdf))), { 'Content-Type': 'application/pdf', 'Cache-Control': 'private, max-age=31536000, immutable' })
    const [, made, which] = url.pathname.match(/^\/file\/([\w-]+)\/(\d+)$/) ?? []
    if (made) {
      const file = factory.file(made, which)
      const type = FILE_TYPES[path.extname(file).toLowerCase()]
      if (!type) return send(response, 404, 'This kind of file is not shown here.')
      // An AI wrote it: no scripts, no access to Orkovo, and nothing from the internet.
      return send(response, 200, fs.readFileSync(file), { 'Content-Type': type, 'Cache-Control': 'no-cache', ...(type.startsWith('text/html') && { 'Content-Security-Policy': "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:" }) })
    }
    const copy = url.pathname.match(/^\/copy\/([\w-]+)$/)?.[1]
    if (copy) {
      const page = linkCopy(copy)
      if (!page) return send(response, 404, 'Open this link again.')
      // Someone else wrote it: no scripts, and no access to Orkovo.
      return send(response, 200, page, {
        'Content-Type': TYPES['.html'],
        'Content-Security-Policy': "sandbox allow-popups allow-popups-to-escape-sandbox; default-src 'none'; img-src http: https: data:; media-src http: https:; font-src http: https: data:; style-src http: https: 'unsafe-inline'",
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

// The desktop app switches this on by itself, the first time. From then on only the person changes it.
// Not for a copy that someone tries, or works on.
const INSTALLED = Boolean(process.env.ORKOVO_APP && !process.env.ORKOVO_HOME)
// Cleaning by itself deletes for good, so it is off until the person switches it on. Null in Linux inside Windows (WSL), where
// it can't work: it has a disk of its own, so nothing would come free on the real one.
const autoClean = (config) => (process.env.WSL_DISTRO_NAME ? null : Boolean(config.autoClean))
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
  // Orkovo can be started twice at the same moment. If the other server won, let it have the port.
  fetch(`http://127.0.0.1:${port}/ping`).then((answer) => answer.json()).catch(() => ({})).then((other) => {
    if (other.home === HOME) process.exit(0)
    server.listen(++port, '127.0.0.1')
  })
})
server.on('listening', () => {
  saveServer({ port, key, pid: process.pid })
  factory.views.base = `http://127.0.0.1:${port}`
  splitShared()
  startNextTime()
  watchAll()
  factory.recover()
  chats.dropDoubles()
  checkAccounts().catch((error) => console.error(new Date().toISOString(), error.message))

  const due = () => {
    try {
      factory.wake()
      const count = runDue({
        remind: (item) => notify('Reminder', item.title),
        startTask: (item) => {
          try {
            factory.add({ projectId: item.projectId, title: item.title, work: item.work, start: true }, { scheduled: true })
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
  // All that is looked at now and then, at the start of each minute, so the computer wakes once for all of it. A schedule
  // is set to a minute, so it starts on time. After sleep a beat comes late, and then they go on at full minutes.
  const nextBeat = () => setTimeout(beat, 60_000 - (Date.now() % 60_000))
  function beat() {
    due()
    readPlans().catch((error) => console.error(new Date().toISOString(), error.message))
    lookElsewhere()
    // Not waited for, as it can take minutes.
    tidy({ on: autoClean(getConfig()), projects: withBusy, notify })
      .then((cleaned) => cleaned && changed())
      .catch((error) => console.error(new Date().toISOString(), error.message))
    nextBeat()
  }
  due()
  nextBeat()

  if (!process.env.ORKOVO_NO_SCAN) {
    setTimeout(() => scan().catch((error) => console.error(new Date().toISOString(), error.message)), 3000)
    setTimeout(syncAllJira, 5000)
  }
  console.log(new Date().toISOString(), `Orkovo ${version} on http://127.0.0.1:${port}`)
})
server.listen(port, '127.0.0.1')

for (const signal of ['SIGTERM', 'SIGINT'])
  process.on(signal, () => {
    factory.stopAll()
    chats.stopAll()
    for (const space of SPACES) for (const provider of PROVIDERS) AI[provider].stopSignIn(space)
    process.exit(0)
  })
