// The numbers that take longer to count than those in stats.mjs: the lines of code of each project, what Git says changed in
// them, the prompts that were sent and what Claude used for them. Nothing is changed or saved, and nothing leaves this computer.
import fs from 'node:fs'
import path from 'node:path'
import { savedSince } from './chats.mjs'
import { holds } from './home.mjs'
import { helperResult, helperState, isHelper } from './patches.mjs'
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

const parsed = (line) => {
  try {
    return JSON.parse(line)
  } catch {
    return null
  }
}

// The tools that all three AIs save an edit of a file as.
const EDITS = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit']

// The lines that one step added and removed, read as changeOf in transcript.mjs does. A change that failed was not made.
function noteChange(chat, file, event, result = event?.toolUseResult) {
  const answer = [event?.message?.content].flat().find((part) => part?.type === 'tool_result')
  if (!answer || answer.is_error || !result?.filePath || !Array.isArray(result.structuredPatch)) return
  const of = (sign) => result.structuredPatch.reduce((sum, hunk) => sum + (hunk?.lines ?? []).filter((part) => part[0] === sign).length, 0)
  // A new file has no patch, only what is in it.
  const made = !result.structuredPatch.length && result.type !== 'update' && typeof result.content === 'string' && result.content
  chat.changes.set(event.uuid ?? `${file}:${chat.end}`, [made ? made.replace(/\n$/, '').split('\n').length : of('+'), of('-')])
}

function note(chat, file, line) {
  // What a tool gave back is never a prompt, and can be very long. Only a change to a file in it is counted.
  if (line.includes('"type":"user"') && line.includes('"type":"tool_result"')) {
    if (!line.includes('"structuredPatch":') && !chat.helper?.calls.size && !chat.asked.size) return
    const event = parsed(line)
    for (const block of [event?.message?.content].flat()) {
      const target = block?.type === 'tool_result' && chat.asked.get(block.tool_use_id)
      if (!target) continue
      chat.asked.delete(block.tool_use_id)
      if (!block.is_error) chat.edited.add(target)
    }
    // A helper's changes mostly have no patch: it is made from what the helper sent.
    const made = event && chat.helper && helperResult(chat.helper, event)
    return noteChange(chat, file, event, event?.toolUseResult?.structuredPatch ? event.toolUseResult : made)
  }
  if (!/"type":"(user|assistant|attachment)"/.test(line)) return
  const event = parsed(line)
  if (!event) return
  chat.dir ||= event.cwd ?? ''
  const when = new Date(event.timestamp)
  if (Number.isNaN(when.getTime())) return
  const day = dayOf(when)
  if (event.type !== 'assistant') {
    for (let left = promptsIn(event); left > 0; left--) chat.prompts.set(`${event.uuid ?? `${file}:${chat.end}`}:${left}`, day)
    return
  }
  if (chat.helper) helperResult(chat.helper, event) // what it is about to read or change
  // A tool of an MCP server is called mcp__server__tool. In a chat from another program that is all there is to know of it.
  for (const block of Array.isArray(event.message?.content) ? event.message.content : []) {
    if (block.type !== 'tool_use') continue
    const server = /^mcp__(.+?)__/.exec(block.name)?.[1]
    if (server) chat.servers.add(server)
    // The file that it is about to edit. It counts when the answer says that this went well.
    const target = EDITS.includes(block.name) && (block.input?.file_path ?? block.input?.notebook_path)
    if (typeof target === 'string') chat.asked.set(block.id, path.resolve(event.cwd ?? '', target))
  }
  const { id, model, usage } = event.message ?? {}
  if (!usage || model === '<synthetic>') return
  // How much the chat holds now: what went into its last answer, and what came out. A helper has a chat of its own.
  if (!event.isSidechain) chat.context = (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.output_tokens ?? 0)
  const add = (key, model, usage) => chat.answers.set(key, {
    day, at: when.getTime(), cost: costOf(model, usage),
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
const reading = new Map() // chat file -> the read of it under way, as two on top of each other would lose their place
function readChat(file) {
  if (!reading.has(file)) reading.set(file, readOn(file).finally(() => reading.delete(file)))
  return reading.get(file)
}
async function readOn(file) {
  const { size, mtimeMs } = await fs.promises.stat(file)
  let chat = chats.get(file)
  if (!chat || size < chat.end) chats.set(file, (chat = { end: 0, prompts: new Map(), answers: new Map(), changes: new Map(), servers: new Set(), dir: '', asked: new Map(), edited: new Set(), context: null, helper: isHelper(file) ? helperState() : null }))
  // The files that a helper read are only kept while it may still change one.
  const still = chat.helper && Date.now() - mtimeMs > 3_600_000
  if (size === chat.end) {
    if (still) chat.helper.texts.clear()
    return chat
  }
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
  if (still) chat.helper.texts.clear()
  return chat
}

/** For each of these chats, the folder that it started in and the files that were edited in it. */
export async function editsOf(files) {
  const found = []
  for (const file of files) {
    const chat = await readChat(file).catch(() => null) // Claude Code can remove an old chat at any moment
    if (chat) found.push({ dir: chat.dir, edited: chat.edited })
  }
  return found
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

/**
 * The numbers of one chat: `files` are its own file, and then those of its helpers. `seen` holds what was counted already,
 * so that a chat that is a copy of another one does not count twice. `answers` and `changes` say how many were counted,
 * `context` is how many tokens the chat's last answer held, and `servers` are the MCP servers it used a tool of.
 */
export async function numbersOf(files, seen = new Set()) {
  const total = { cost: 0, read: 0, written: 0, unpriced: 0, answers: 0, added: 0, removed: 0, changes: 0, context: null, servers: new Set() }
  const once = (key) => !seen.has(key) && Boolean(seen.add(key))
  for (const [at, file] of files.entries()) {
    const chat = await readChat(file).catch(() => null)
    if (!chat) continue
    if (!at) total.context = chat.context
    for (const name of chat.servers) total.servers.add(name)
    for (const [key, { cost, input, output }] of chat.answers) {
      if (!once(key)) continue
      total.answers++
      total.read += input
      total.written += output
      if (cost === undefined) total.unpriced += input + output
      else total.cost += cost
    }
    for (const [key, [added, removed]] of chat.changes) {
      if (!once(key)) continue
      total.changes++
      total.added += added
      total.removed += removed
    }
  }
  return total
}

/**
 * What `mine` used of what all of `files` used since each of `starts`, by cost, as that is how the work counts for a plan.
 * `files` are the chats of one account, and `mine` those of one chat or task with its helpers.
 */
export async function partsOf(files, mine, starts) {
  const own = new Set()
  for (const file of mine) for (const key of (await readChat(file).catch(() => null))?.answers.keys() ?? []) own.add(key)
  const seen = new Set() // a chat that is a copy of another one does not count twice
  const parts = starts.map(() => ({ all: 0, own: 0 }))
  for (const file of files) {
    const chat = await readChat(file).catch(() => null)
    for (const [key, { at, cost }] of chat?.answers ?? []) {
      if (cost === undefined || seen.has(key)) continue
      seen.add(key)
      starts.forEach((start, index) => {
        if (at < start) return
        parts[index].all += cost
        if (own.has(key)) parts[index].own += cost
      })
    }
  }
  return parts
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
