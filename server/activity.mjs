// The numbers that take longer to count than those in stats.mjs: the lines of code of each project, what Git says changed in
// them, the prompts that were sent and what Claude used for them. Nothing is changed or saved, and nothing leaves this computer.
import fs from 'node:fs'
import path from 'node:path'
import { savedSince } from './chats.mjs'
import { holds } from './home.mjs'
import { git, isRepo, walk } from './project.mjs'
import { dayOf, lastDays } from './stats.mjs'
import { getConfig } from './store.mjs'
import { promptsIn } from './transcript.mjs'

// ---- what the AI used --------------------------------------------------------
// US dollars for a million tokens: in, out, and read again from the cache. Writing to the cache costs 1.25 × "in" for five
// minutes and 2 × for an hour. From platform.claude.com/docs/en/about-claude/pricing on 26 December 2026.
// shortcut: typed in here, so a new model has no price until it is added. The page says how many tokens were left out.
const PRICES = {
  'fable-5-2': [8, 40, 0.2], 'mythos-5-2': [8, 40, 0.2], 'fable-5-1': [10, 50, 0.25], 'mythos-5-1': [10, 50, 0.25], 'fable-5': [10, 50, 1], 'mythos-5': [10, 50, 1],
  'opus-5-6': [4, 20, 0.2], 'opus-5-5': [4, 20, 0.2], 'opus-5': [5, 25, 0.5], 'opus-4-8': [5, 25, 0.5], 'opus-4-7': [5, 25, 0.5], 'opus-4-6': [5, 25, 0.5], 'opus-4-5': [5, 25, 0.5],
  'opus-4-1': [15, 75, 1.5], 'opus-4': [15, 75, 1.5],
  'sonnet-5-6': [2, 10, 0.1], 'sonnet-5-5': [2, 10, 0.1], 'sonnet-5': [2, 10, 0.2], 'sonnet-4-6': [3, 15, 0.3], 'sonnet-4-5': [3, 15, 0.3], 'sonnet-4': [3, 15, 0.3],
  'haiku-5-5': [0.1, 0.5, 0.01], 'haiku-4-5': [1, 5, 0.1],
}

/** What these tokens cost through Anthropic's API, in dollars. Nothing for a model without a known price. */
export function costOf(model, usage) {
  const name = String(model).replace(/^claude-|(-\d{8})?(\[1m\])?$/g, '')
  const of = (key) => usage[key] ?? 0
  const [fresh, out, read, written] = [of('input_tokens'), of('output_tokens'), of('cache_read_input_tokens'), of('cache_creation_input_tokens')]
  // Haiku 5.5 costs more for a long prompt.
  const price = name === 'haiku-5-5' && fresh + read + written > 100_000 ? [0.5, 2.5, 0.05] : PRICES[name]
  if (!price) return
  const [input, output, cached] = price
  const hour = usage.cache_creation?.ephemeral_1h_input_tokens ?? 0
  const tokens = (fresh * input + (written - hour) * input * 1.25 + hour * input * 2 + read * cached + out * output) / 1e6
  // Fast mode costs twice as much, and running in the US a tenth more. A web search is a cent.
  return tokens * (usage.speed === 'fast' ? 2 : 1) * (usage.inference_geo === 'us' ? 1.1 : 1) + (usage.server_tool_use?.web_search_requests ?? 0) / 100
}

function note(chat, file, line) {
  // What a tool gave back is never a prompt, and can be very long.
  if (!/"type":"(user|assistant|attachment)"/.test(line) || (line.includes('"type":"user"') && line.includes('"type":"tool_result"'))) return
  let event
  try {
    event = JSON.parse(line)
  } catch {
    return
  }
  const when = new Date(event.timestamp)
  if (Number.isNaN(when.getTime())) return
  const day = dayOf(when)
  if (event.type !== 'assistant') {
    for (let left = promptsIn(event); left > 0; left--) chat.prompts.set(`${event.uuid ?? `${file}:${chat.end}`}:${left}`, day)
    return
  }
  const { id, model, usage } = event.message ?? {}
  if (!usage || model === '<synthetic>') return
  const add = (key, model, usage) => chat.answers.set(key, {
    day, cost: costOf(model, usage),
    input: (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0),
    output: usage.output_tokens ?? 0,
  })
  // One answer is saved as several lines, each with the same numbers, so it goes by its id.
  const key = id ?? event.uuid
  add(key, model, usage)
  // A second model that was asked for advice is not in the numbers of the answer.
  usage.iterations?.forEach((part, at) => part.type === 'advisor_message' && add(`${key}:${at}`, part.model, part))
}

const chats = new Map() // chat file -> what was found in it, and up to where: it only grows
async function readChat(file) {
  const { size } = await fs.promises.stat(file)
  let chat = chats.get(file)
  if (!chat || size < chat.end) chats.set(file, (chat = { end: 0, prompts: new Map(), answers: new Map() }))
  if (size === chat.end) return chat
  let parts = [] // of a line that is not whole yet. Claude may be writing the last one: it is read again next time.
  for await (const chunk of fs.createReadStream(file, { start: chat.end, end: size - 1 })) {
    let start = 0
    for (let at = chunk.indexOf(10); at >= 0; at = chunk.indexOf(10, start)) {
      const line = Buffer.concat([...parts, chunk.subarray(start, at)])
      note(chat, file, line.toString('utf8'))
      chat.end += line.length + 1
      parts = []
      start = at + 1
    }
    parts.push(chunk.subarray(start))
  }
  return chat
}

/** `seen` holds what was counted: a chat that was carried on in a new file has a copy of the old one. */
async function useOf(files, days, seen) {
  const none = () => days.map(() => 0)
  const use = { prompts: none(), cost: none(), read: none(), written: none(), unpriced: none() }
  const dayOnce = (key, day) => (seen.has(key) ? -1 : (seen.add(key), days.indexOf(day)))
  for (const file of files) {
    const chat = await readChat(file).catch(() => null) // Claude Code can remove an old chat at any moment
    if (!chat) continue
    for (const [key, day] of chat.prompts) {
      const at = dayOnce(key, day)
      if (at >= 0) use.prompts[at]++
    }
    for (const [key, { day, cost, input, output }] of chat.answers) {
      const at = dayOnce(key, day)
      if (at < 0) continue
      use.read[at] += input
      use.written[at] += output
      if (cost === undefined) use.unpriced[at] += input + output
      else use.cost[at] += cost
    }
  }
  return use
}

// ---- the code ----------------------------------------------------------------
// Documents, data and lock files are not counted.
const CODE = /\.(astro|bash|c|cc|cjs|clj|cpp|cs|css|cxx|dart|erl|ex|exs|fish|fs|go|gql|gradle|graphql|groovy|h|hcl|hpp|hs|htm|html|java|jl|js|jsx|kt|kts|less|lua|m|mjs|ml|mm|nim|php|pl|proto|ps1|py|r|rb|rs|s|sass|scala|scss|sh|sol|sql|svelte|swift|tf|ts|tsx|vb|vue|zig|zsh)$|(^|\/)(Dockerfile|Makefile)$/i
// What a build makes, and other people's code.
const NOT_OURS = /(^|\/)(node_modules|vendor|third_party|dist|build|target|\.next)\/|\.min\.\w+$/
export const isCode = (name) => CODE.test(name) && !NOT_OURS.test(name)

const MOST_BYTES = 2e6 // a code file that is bigger was made by a program
const counted = new Map() // file -> its size, time and lines, so only what changed is read again
/** Nothing for what is not a file of code to count: gone, a link, too big or not text. */
async function linesIn(file) {
  const stat = await fs.promises.lstat(file).catch(() => null)
  if (!stat?.isFile() || stat.size > MOST_BYTES) return null
  const before = counted.get(file)
  if (before?.size === stat.size && before.mtimeMs === stat.mtimeMs) return before.lines
  const bytes = await fs.promises.readFile(file).catch(() => null)
  if (!bytes) return null
  let lines = null
  if (!bytes.includes(0)) {
    lines = bytes.length && bytes.at(-1) !== 10 ? 1 : 0 // a last line without an end counts too
    for (let at = bytes.indexOf(10); at >= 0; at = bytes.indexOf(10, at + 1)) lines++
  }
  counted.set(file, { size: stat.size, mtimeMs: stat.mtimeMs, lines })
  return lines
}

async function count(dir, names) {
  const total = { lines: 0, files: 0 }
  // Not all at once: a big project has more files than may be open.
  for (let at = 0; at < names.length; at += 64)
    for (const lines of await Promise.all(names.slice(at, at + 64).map((name) => linesIn(path.join(dir, name))))) {
      if (lines === null) continue
      total.lines += lines
      total.files++
    }
  return total
}

// A line of `git --numstat` is added, removed and the name. A file that moved is `old => new`, or `a/{old => new}/b`.
function changed(line) {
  const [, added, removed, name] = /^(\d+)\t(\d+)\t(.+)$/.exec(line) ?? []
  return name && isCode(name.replace(/\{[^{}]* => ([^{}]*)\}/, '$1').replace(/^.* => /, '')) ? [Number(added), Number(removed)] : [0, 0]
}

/** The code of one project. `without` are the folders in it that are projects of their own, so nothing counts twice. */
async function codeOf(dir, without, days, since) {
  if (!fs.existsSync(dir)) return null
  // Without Git there is no telling what changed.
  if (!isRepo(dir)) return count(dir, walk(dir).filter((name) => isCode(name) && !without.some((other) => name.startsWith(`${other}/`))))
  const paths = ['--', '.', ...without.map((name) => `:(exclude,literal)${name}`)]
  const list = async (...which) => [...new Set((await git(dir, 'ls-files', ...which, '--exclude-standard', '-z', ...paths)).split('\0').filter(isCode))]
  // Both fail before the first commit, when there is nothing to tell.
  // Without its optional locks, Git does not get in the way of a task that commits at the same moment.
  const numstat = (...args) => git(dir, '--no-optional-locks', '-c', 'core.quotePath=false', ...args, '--numstat', '--relative', '-M', ...paths).catch(() => '')
  const [all, fresh, log, diff] = await Promise.all([
    list('--cached', '--others'),
    list('--others'),
    numstat('log', `--since=${since.toISOString()}`, '--no-merges', '--date=format-local:%Y-%m-%d', '--format=%x01%cd'),
    numstat('diff', 'HEAD'),
  ])
  const added = days.map(() => 0)
  const removed = days.map(() => 0)
  let day = -1
  for (const line of log.split('\n')) {
    if (line.startsWith('\x01')) day = days.indexOf(line.slice(1))
    else if (day >= 0) {
      const [more, less] = changed(line)
      added[day] += more
      removed[day] += less
    }
  }
  // What is not committed has no day. A new file that Git does not follow yet is all added.
  const dirty = { added: (await count(dir, fresh)).lines, removed: 0 }
  for (const [more, less] of diff.split('\n').map(changed)) {
    dirty.added += more
    dirty.removed += less
  }
  return { ...(await count(dir, all)), added, removed, dirty }
}

// ---- together ----------------------------------------------------------------
export async function measure(now = new Date()) {
  const { days, midnight } = lastDays(now)
  const since = midnight(13)
  const { projects } = getConfig()
  const files = savedSince(projects, since.getTime())
  const seen = new Set()
  const found = {}
  // One project after the other, so a computer with many does not start them all at once.
  for (const project of projects) {
    const without = projects.filter((other) => other.path !== project.path && holds(project.path, other.path))
      .map((other) => path.relative(project.path, other.path).split(path.sep).join('/'))
    found[project.id] = { ...(await useOf(files.get(project.id), days, seen)), code: await codeOf(project.path, without, days, since).catch(() => null) }
  }
  return { days, projects: found }
}

const KEPT = 10 * 60_000 // counting reads the chats, runs Git in every project and looks at every code file, which takes power
let running
let last
/** `measure`, at most once in ten minutes. A project that was added is counted at once. */
export async function activity() {
  const projects = JSON.stringify(getConfig().projects.map((project) => [project.id, project.path]))
  if (last?.projects === projects && Date.now() - last.at < KEPT) return last.value
  // One count at a time, so two never read the same chat on top of each other. A count under way may have started before a
  // project was added, so this one looks again when it is done.
  if (running) return running.then(activity)
  running = measure().then((value) => ((last = { at: Date.now(), projects, value }), value)).finally(() => (running = undefined))
  return running
}
