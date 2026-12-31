// OpenAI works through Codex, the program OpenAI gives out, and on the person's own ChatGPT plan.
// Orkovo talks with `codex app-server`: one JSON message on every line, both ways. It never sees the sign-in itself.
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { spawn } from 'node:child_process'
import { writer } from './accounts.mjs'
import { file } from './home.mjs'
import { WINDOWS, behind, endAll, findProgram, openBrowser, remembered } from './run.mjs'
import { effortsOf, isWhole, nearest, plainError } from './store.mjs'

const program = () => process.env.ORKOVO_CODEX || findProgram('codex')
// Codex keeps an account in one folder. '' is the one that it uses on this computer, and Orkovo never signs that one in or out.
export const openaiDir = (account) => (account ? file(path.join('openai', account)) : '')
function envOf(account) {
  // A key left in the environment would switch it to paid use without a word.
  const { OPENAI_API_KEY, CODEX_API_KEY, ...env } = process.env
  return { ...env, ...(account && { CODEX_HOME: openaiDir(account) }), ORKOVO_CHILD: '1' }
}

function connect(account, { cwd, onNote, onRequest } = {}) {
  if (account) fs.mkdirSync(openaiDir(account), { recursive: true, mode: 0o700 })
  const [bin, ...first] = behind(program())
  const child = spawn(bin, [...first, 'app-server'], { cwd, env: envOf(account), stdio: 'pipe', detached: !WINDOWS, windowsHide: true })
  const waiting = new Map()
  let last = 0
  let errors = ''
  const tell = (message) => child.stdin.writable && child.stdin.write(JSON.stringify(message) + '\n')
  const ask = (method, params = {}) => new Promise((resolve, reject) => {
    if (child.exitCode !== null || !child.stdin.writable) return reject(new Error('Codex has stopped.'))
    waiting.set(++last, { resolve, reject })
    tell({ id: last, method, params })
  })
  async function answer({ id, method, params }) {
    const result = await onRequest?.(method, params)
    tell(result ? { id, result } : { id, error: { code: -32601, message: 'Orkovo cannot do this.' } })
  }
  child.stdin.on('error', () => {})
  child.stderr.on('data', (chunk) => (errors = (errors + chunk).slice(-2000)))
  readline.createInterface({ input: child.stdout }).on('line', (line) => {
    let message
    try {
      message = JSON.parse(line)
    } catch {
      return
    }
    if (message.method && message.id !== undefined) return void answer(message)
    if (message.method) return onNote?.(message.method, message.params ?? {})
    const { resolve, reject } = waiting.get(message.id) ?? {}
    waiting.delete(message.id)
    if (message.error) reject?.(new Error(plainError('OpenAI', message.error.message ?? 'Codex reported an error.')))
    else resolve?.(message.result)
  })
  // Gives the reason why it ended.
  const closed = new Promise((resolve) => {
    child.on('error', (error) => resolve(Object.assign(new Error(error.code === 'ENOENT' ? 'Codex or the project folder could not be found on this computer.' : error.message), { code: error.code })))
    child.on('close', (code) => resolve(new Error(plainError('OpenAI', errors.trim().split('\n').at(-1) || `Codex stopped before finishing (code ${code}).`))))
  })
  closed.then((error) => {
    for (const { reject } of waiting.values()) reject(error)
    waiting.clear()
  })
  const ready = ask('initialize', { clientInfo: { name: 'orkovo', title: 'Orkovo', version: '1' } }).then(() => tell({ method: 'initialized' }))
  ready.catch(() => {})
  return { ready, ask, closed, close: () => endAll(child) }
}

/** Whether Codex is here and signed in with a plan, and the models that plan can use. */
export const openaiAccount = remembered(async (account) => {
  const codex = connect(account)
  const late = setTimeout(codex.close, 15_000)
  const value = { installed: true, signedIn: false, plan: '', email: '', models: [] }
  try {
    await codex.ready
    const { account: who } = await codex.ask('account/read')
    if (who?.type !== 'chatgpt') return { ...value, withKey: who?.type === 'apiKey' }
    const { data = [] } = await codex.ask('model/list').catch(() => ({}))
    const models = data.filter((item) => !item.hidden).map((item) => ({ id: item.model, name: item.displayName, main: item.isDefault === true, efforts: item.supportedReasoningEfforts.map((one) => one.reasoningEffort) }))
    return { ...value, signedIn: true, plan: String(who.planType ?? ''), email: String(who.email ?? ''), models }
  } catch {
    codex.close()
    return { ...value, installed: (await codex.closed).code !== 'ENOENT' }
  } finally {
    clearTimeout(late)
    codex.close()
  }
})

const windowName = (minutes) => (minutes === 300 ? '5 hours' : minutes === 10_080 ? 'This week' : minutes >= 1440 ? `${Math.round(minutes / 1440)} days` : `${Math.round(minutes / 60)} hours`)
/** How much of the plan is used, and when it starts again. */
export async function usage(account) {
  const codex = connect(account)
  const late = setTimeout(codex.close, 15_000)
  try {
    await codex.ready
    const { rateLimits } = await codex.ask('account/rateLimits/read')
    return [rateLimits?.primary, rateLimits?.secondary].filter((item) => item?.windowDurationMins)
      .map(({ usedPercent, windowDurationMins, resetsAt }) => ({ name: windowName(windowDurationMins), used: Math.round(usedPercent), resets: resetsAt ? new Date(resetsAt * 1000).toISOString() : null }))
  } finally {
    clearTimeout(late)
    codex.close()
  }
}

const signIns = new Map() // account -> the Codex that waits until the person has signed in
export const signingIn = (account) => signIns.has(account)
/** Opens OpenAI's own sign-in page in the browser. Gives whether it worked. */
export async function signIn(account) {
  if (signIns.has(account)) return false
  let codex
  const done = new Promise((resolve) => {
    codex = connect(account, { onNote: (method, params) => method === 'account/login/completed' && resolve(params) })
  })
  signIns.set(account, codex)
  const late = setTimeout(codex.close, 10 * 60_000)
  try {
    await codex.ready
    const { authUrl } = await codex.ask('account/login/start', { type: 'chatgpt' })
    if (!/^https:\/\//.test(authUrl)) throw new Error('Codex gave no sign-in page.')
    openBrowser(authUrl)
    await Promise.race([done, codex.closed])
  } finally {
    clearTimeout(late)
    signIns.delete(account)
    codex.close()
  }
  return (await openaiAccount(account, true)).signedIn
}
export const stopSignIn = (account) => signIns.get(account)?.close()
export async function signOut(account) {
  const codex = connect(account)
  try {
    await codex.ready
    await codex.ask('account/logout')
  } finally {
    codex.close()
  }
  openaiAccount.forget(account)
}

// ---- a run ---------------------------------------------------------------------
/** OpenAI wants every field in the answer. One that may be left out can be null there, and goes again afterwards. */
export function strict(schema) {
  if (schema.type === 'array') return { ...schema, items: strict(schema.items) }
  if (schema.type !== 'object') return schema
  const properties = Object.entries(schema.properties).map(([name, value]) => [name, schema.required?.includes(name) ? strict(value) : { anyOf: [strict(value), { type: 'null' }] }])
  return { ...schema, properties: Object.fromEntries(properties), required: Object.keys(schema.properties), additionalProperties: false }
}
const withoutNulls = (value) =>
  Array.isArray(value) ? value.map(withoutNulls)
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).filter(([, item]) => item !== null).map(([name, item]) => [name, withoutNulls(item)]))
      : value

// Codex starts every command through a shell. What the person reads is the command itself.
const plain = (command) => String(command ?? '').replace(/^\S*\/?(?:ba|z)?sh -l?c (['"])([\s\S]*)\1$/, '$2').replaceAll(`'\\''`, "'")
/** The lines of a change, as Claude Code writes them down: what the split view is made of. */
export function patchOf(diff) {
  const parts = []
  for (const line of String(diff).replace(/\n$/, '').split('\n')) {
    const [, oldStart, newStart] = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/) ?? []
    if (oldStart) parts.push({ oldStart: Number(oldStart), newStart: Number(newStart), lines: [] })
    else if (parts.length && /^[ +\\-]|^$/.test(line)) parts.at(-1).lines.push(line || ' ')
  }
  return parts
}
const sideOf = (diff, sign) => patchOf(diff).flatMap(({ lines }) => lines.filter((line) => line[0] === ' ' || line[0] === sign).map((line) => line.slice(1))).join('\n')

const PICTURE = ({ data, mimeType }) => ({ type: 'image', source: { type: 'base64', media_type: mimeType, data } })
const IMAGES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' }
// A picture it looked at goes into the chat itself, so it is still there when its file is gone.
function viewed(target) {
  const mimeType = IMAGES[path.extname(target).toLowerCase()]
  try {
    if (mimeType && fs.statSync(target).size <= 10 * 1024 * 1024) return [PICTURE({ data: fs.readFileSync(target).toString('base64'), mimeType })]
  } catch {} // gone already
  return 'Done'
}
// One thing Codex did, as the tools that Claude would have used for it.
function toolsOf(item, cwd) {
  const { id, type } = item
  if (type === 'commandExecution') {
    // It reads files with commands, and says which ones.
    const reads = (item.commandActions ?? []).filter((one) => one.type === 'read' && one.path).map((one) => path.resolve(cwd, one.path))
    return [{ id, name: 'Bash', input: { command: plain(item.command), ...(reads.length && { reads }) }, answer: item.aggregatedOutput ?? '', failed: item.status === 'declined' || Boolean(item.exitCode), ...(item.status === 'declined' && { answer: 'The person said no.' }) }]
  }
  if (type === 'fileChange')
    return item.changes.map(({ path: name, kind, diff }, at) => {
      const target = path.resolve(cwd, name)
      const added = kind.type === 'add'
      const failed = ['failed', 'declined'].includes(item.status)
      // Codex gives no reason for a change that failed, so nothing is said under its line.
      const answer = item.status === 'declined' ? 'The person said no.' : failed ? '' : 'Done'
      return { id: `${id}-${at}`, name: added ? 'Write' : 'Edit', input: { file_path: target }, answer, failed, result: { filePath: target, structuredPatch: added ? [] : patchOf(diff), ...(added && { content: diff }) } }
    })
  if (type === 'mcpToolCall') {
    const content = (item.result?.content ?? []).map((part) => (part.type === 'image' ? PICTURE(part) : { type: 'text', text: part.text ?? '' }))
    return [{ id, name: `mcp__${item.server}__${item.tool}`, input: item.arguments ?? {}, answer: item.error ? item.error.message : content, failed: Boolean(item.error) }]
  }
  if (type === 'webSearch') return [{ id, name: 'WebSearch', input: { query: item.query }, answer: 'Done' }]
  if (type === 'imageView') return [{ id, name: 'Read', input: { file_path: item.path }, answer: viewed(path.resolve(cwd, String(item.path))) }]
  return []
}

// What it may do by itself, for each of Orkovo's own settings: how far its commands can reach, and when it has to ask.
// shortcut: these fences stop it from writing outside the project folder, but not from reading there. Codex has no rule for that.
const LIMITS = { dontAsk: ['read-only', 'never'], manual: ['read-only', 'untrusted'], acceptEdits: ['workspace-write', 'on-request'], auto: ['workspace-write', 'on-request'] }

/**
 * Takes and gives the same as runClaude. `record` tells where to write the chat down, `brief` is what it knows from the start,
 * and `writable` is one more folder that it may write in when it may write at all.
 */
export function runCodex({ account, cwd, prompt, resume, brief, model, effort, schema, permissionMode, service, record, writable, onText, onSession, onActivity, onToolResult, onAsk }) {
  const [sandbox, approvalPolicy] = LIMITS[permissionMode]
  const sandboxPolicy = sandbox === 'read-only' ? { type: 'readOnly', networkAccess: false } : { type: 'workspaceWrite', writableRoots: writable ? [writable] : [], networkAccess: permissionMode === 'auto', excludeTmpdirEnvVar: false, excludeSlashTmp: false }
  const chat = writer({ cwd, onActivity, onToolResult })
  const open = new Map() // what it is doing now
  const denied = []
  const missed = [] // messages that came in when it was just done
  const steers = []
  let thread = ''
  let turn = ''
  let words = ''
  let final = ''
  let answer // the last message, while nothing was done after it
  let stopped = false
  let near = effort
  let ended = () => {}

  const begin = (item) => {
    answer = undefined
    if (open.has(item.id)) return
    open.set(item.id, item)
    for (const { id, name, input } of toolsOf(item, cwd)) chat.uses(id, name, input)
  }
  const onNote = (method, params) => {
    // It can have helpers. What they do is their own chat.
    if (params.threadId && thread && params.threadId !== thread) return
    if (method === 'turn/started') turn = params.turn.id
    else if (method === 'item/agentMessage/delta' && !schema) onText?.((words += params.delta))
    else if (method === 'item/started') begin(params.item)
    else if (method === 'item/completed') {
      const { item } = params
      if (item.type === 'agentMessage') {
        words = ''
        final = item.text
        answer = item
        if (!schema) chat.says(item.text)
      } else if (item.type === 'contextCompaction') chat.summedUp()
      else {
        begin(item)
        for (const { id, answer, ...more } of toolsOf(item, cwd)) chat.got(id, answer, more)
      }
    } else if (method === 'turn/completed') ended(params.turn)
  }
  async function onRequest(method, params) {
    if (!['item/commandExecution/requestApproval', 'item/fileChange/requestApproval'].includes(method)) return
    const changes = open.get(params.itemId)?.changes ?? []
    const [first] = changes
    const added = first?.kind.type === 'add'
    const request = method.includes('command') ? { tool_name: 'Bash', input: { command: plain(params.command), description: params.reason ?? '' } }
      : changes.length === 1 ? { tool_name: added ? 'Write' : 'Edit', input: { file_path: path.resolve(cwd, first.path), ...(added ? { content: first.diff } : { old_string: sideOf(first.diff, '-'), new_string: sideOf(first.diff, '+') }) } }
        : { tool_name: 'Edit', input: { file_path: changes.map((item) => item.path).join(', ') || cwd, old_string: '', new_string: changes.map((item) => item.diff).join('\n') } }
    const answer = await onAsk?.(request)
    const yes = answer?.behavior ? answer.behavior === 'allow' : Boolean(answer)
    if (!yes) denied.push(request.tool_name === 'Bash' ? `Running ${request.input.command.split('\n')[0]}` : `Editing ${path.basename(request.input.file_path)}`)
    return { decision: yes ? 'accept' : 'decline' }
  }

  const codex = connect(account, { cwd, onNote, onRequest })
  const input = (text) => [{ type: 'text', text, text_elements: [] }]
  // Starts a turn, and waits until it has ended.
  async function take(text) {
    const over = new Promise((resolve) => (ended = resolve))
    answer = undefined
    const started = await codex.ask('turn/start', { threadId: thread, input: input(text), sandboxPolicy, approvalPolicy, ...(model && { model }), ...(effort && { effort: near }), ...(schema && { outputSchema: strict(schema) }) })
    turn = started.turn.id
    const result = await Promise.race([over, codex.closed])
    turn = ''
    if (result instanceof Error) throw result
    return result
  }
  async function work() {
    await codex.ready
    const { account: who } = await codex.ask('account/read')
    if (who?.type !== 'chatgpt') throw new Error('OpenAI is not signed in with a ChatGPT plan. Sign in under Settings, then try again.')
    if (effort) near = nearest(effort, effortsOf((await openaiAccount(account)).models, model))
    const rules = { cwd, sandbox, approvalPolicy, ...(model && { model }), ...(brief && { developerInstructions: brief }), ...(service && { config: { mcp_servers: { [service.name]: { url: service.url, tool_timeout_sec: 900 } } } }) }
    const begun = await codex.ask(resume ? 'thread/resume' : 'thread/start', { ...rules, ...(resume && { threadId: resume }) })
    thread = begun.thread.id
    onSession?.(thread)
    chat.open(record?.(thread))
    chat.me(prompt)
    let result
    for (let next = prompt; next; next = missed.splice(0).join('\n\n')) {
      result = await take(next)
      await Promise.all(steers.splice(0))
      if (result.status !== 'completed') break
    }
    if (result.status === 'interrupted' && !schema) return chat.stopped(), { sessionId: thread, denied }
    let output
    try {
      output = schema && withoutNulls(JSON.parse(final))
    } catch {}
    // A turn that ends badly can still have given its whole answer, with nothing after it.
    const whole = answer && !missed.length && (schema ? isWhole(output, schema) : answer.phase === 'final_answer')
    if (result.status !== 'completed' && !whole) {
      if (result.status === 'interrupted') throw new Error('OpenAI was stopped before it gave its result. Try again.')
      throw Object.assign(new Error(plainError('OpenAI', result.error?.message ?? 'OpenAI reported an error.')), { limit: result.error?.codexErrorInfo === 'usageLimitExceeded' })
    }
    if (!schema) return { sessionId: thread, denied }
    if (!output) throw new Error('OpenAI finished without a clear result. Try again.')
    chat.gives(output)
    return { sessionId: thread, output, denied }
  }
  const done = work().catch((error) => {
    if (stopped) chat.stopped()
    else chat.wrong(error.message)
    throw error
  }).finally(codex.close)
  return {
    done,
    stop() {
      stopped = true
      codex.close()
    },
    say(text) {
      if (!turn) return false
      chat.me(text)
      steers.push(codex.ask('turn/steer', { threadId: thread, input: input(text), expectedTurnId: turn }).catch(() => missed.push(text)))
      return true
    },
    interrupt: () => turn && codex.ask('turn/interrupt', { threadId: thread, turnId: turn }).catch(() => {}),
  }
}
