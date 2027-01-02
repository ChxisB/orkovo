// OpenCode works with many AI services, on a key of the person, and with models on this computer (Ollama and LM Studio).
// Orkovo starts a private `opencode serve` of its own for each run and talks with it over HTTP. It needs version 2.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { writer } from './accounts.mjs'
import { describe } from './claude.mjs'
import { HOME, SPACES, file, holds } from './home.mjs'
import { patchOf } from './openai.mjs'
import { WINDOWS, behind, endAll, findProgram, remembered, run } from './run.mjs'
import { effortsOf, isWhole, nearest, plainError } from './store.mjs'

const program = () => behind(process.env.ORKOVO_OPENCODE || findProgram('opencode'))
const OLD = 'Update OpenCode to version 2, then try again.'
// A side keeps its keys, chats and settings in a folder of its own. The OpenCode of this computer is never used.
const opencodeDir = (account) => file(path.join('opencode', account))
// Models that run on this computer need no key.
const LOCAL = ['ollama', 'lmstudio']

// OpenCode uses every key it finds in its environment, so it gets next to nothing of it.
const KEPT = /^(PATH|HOME|USER|SHELL|TMPDIR|TMP|TEMP|LANG|LC_\w+|SystemRoot|USERPROFILE|APPDATA|LOCALAPPDATA|ComSpec|PATHEXT|ProgramFiles|(HTTPS?|ALL|NO)_PROXY|SSL_CERT_FILE|SSL_CERT_DIR|NODE_EXTRA_CA_CERTS)$/i
const envOf = (account, config) => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => KEPT.test(name))),
  ...Object.fromEntries(['DATA', 'CONFIG', 'STATE', 'CACHE'].map((kind) => [`XDG_${kind}_HOME`, path.join(opencodeDir(account), kind.toLowerCase())])),
  OPENCODE_CONFIG_CONTENT: JSON.stringify(config),
  OPENCODE_CONFIG_PROJECT_DISABLE: '1',
  OPENCODE_DISABLE_FREE_MODELS: '1',
  OPENCODE_DISABLE_AUTOUPDATE: '1',
})
// What the commands of the AI get: what any program on this computer would.
const shellEnv = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(ORKOVO_|OPENCODE_|XDG_(DATA|CONFIG|STATE|CACHE)_HOME$)/i.test(name)))

// Without `providers`, for a look at the account, every service stays in sight.
function configOf(providers, service) {
  const rule = (action, resource, effect) => ({ action, resource, effect })
  return {
    update: 'disable',
    share: 'disabled',
    automations: false,
    policies: [
      ...(providers ? [rule('provider.use', '*', 'deny'), ...providers.map((id) => rule('provider.use', id, 'allow'))] : []),
      rule('experimental.permission.save', '*', 'deny'),
    ],
    ...(service && { mcp: { servers: { [service.name]: { type: 'remote', url: service.url, codemode: false, timeout: { execution: 900_000 } } } } }),
  }
}

/** A server of its own. It ends when its stdin closes, so also when Orkovo ends. */
function serve(account, cwd, config = configOf()) {
  fs.mkdirSync(opencodeDir(account), { recursive: true, mode: 0o700 })
  const password = crypto.randomBytes(24).toString('base64url')
  const [bin, ...first] = program()
  const child = spawn(bin, [...first, 'serve', '--stdio', '--port', '0'], { cwd, env: { ...envOf(account, config), OPENCODE_PASSWORD: password }, stdio: 'pipe', detached: !WINDOWS, windowsHide: true })
  const headers = { authorization: `Basic ${Buffer.from(`opencode:${password}`).toString('base64')}` }
  const aborts = new AbortController()
  const secrets = [password] // taken out of anything that is said about an error
  const clean = (text) => secrets.reduce((value, secret) => value.replaceAll(secret, '…'), String(text))
  let errors = ''
  child.stdin.on('error', () => {})
  child.stderr.on('data', (chunk) => (errors = (errors + chunk).slice(-2000)))
  // Gives the reason why it ended.
  const ended = new Promise((resolve) => {
    child.on('error', (error) => resolve(new Error(error.code === 'ENOENT' ? 'OpenCode or the project folder could not be found on this computer.' : error.message)))
    child.on('close', (code) => resolve(new Error(plainError('OpenCode', clean(errors.trim().split('\n').at(-1) || `OpenCode stopped before finishing (code ${code}).`)))))
  })
  ended.then(() => aborts.abort())
  const url = new Promise((resolve, reject) => {
    readline.createInterface({ input: child.stdout }).on('line', (line) => {
      try {
        const value = JSON.parse(line).url
        if (value) resolve(value)
      } catch {} // a line that is not for Orkovo
    })
    ended.then(reject)
  })
  const late = setTimeout(() => endAll(child), 30_000)
  const started = () => clearTimeout(late)
  url.then(started, started)
  const lose = (why) => Promise.race([ended, delay(1000, new Error(why), { ref: false })])

  async function send(method, route, body) {
    if (body?.key) secrets.push(body.key)
    const at = await url
    const response = await fetch(at + route, { method, headers: { ...headers, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body), signal: AbortSignal.any([aborts.signal, AbortSignal.timeout(30_000)]) })
      .catch(async () => {
        throw await lose('OpenCode did not answer. Try again.')
      })
    // The answer itself never goes into an error: the list of keys is one of them.
    const value = await response.json().catch(() => null)
    if (!response.ok) throw new Error(plainError('OpenCode', clean(value?.message || `OpenCode answered ${response.status}.`)))
    return value
  }
  /** Tells `onEvent` all that happens. Once it listens, it gives `{ lost }`, which tells why it stopped. */
  async function listen(onEvent) {
    const response = await fetch(`${await url}/api/event`, { headers, signal: aborts.signal })
    let heard
    const first = new Promise((resolve) => (heard = resolve))
    const lost = (async () => {
      let rest = ''
      for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
        const lines = (rest + chunk).split('\n')
        rest = lines.pop()
        for (const line of lines.filter((one) => one.startsWith('data:'))) {
          heard()
          onEvent(JSON.parse(line.slice(5)))
        }
      }
    })().catch(() => {}).then(() => lose('The connection with OpenCode was lost. Try again.'))
    await Promise.race([first, lost])
    return { lost }
  }
  return { send, listen, close: () => endAll(child) }
}

/** One question to a server that is only there for that. */
async function withServer(account, ask) {
  const server = serve(account, opencodeDir(account))
  const late = setTimeout(server.close, 20_000)
  try {
    return await ask(server)
  } finally {
    clearTimeout(late)
    server.close()
  }
}
/** The main number of the version here. Nothing when OpenCode is not on this computer. */
async function version(account) {
  const [bin, ...first] = program()
  try {
    const { stdout } = await run(bin, [...first, '--version'], { env: envOf(account, {}), timeout: 15_000 })
    return Number(/(\d+)\.\d+/.exec(stdout)?.[1] ?? 2) // a build without a number is tried
  } catch (error) {
    return error.code === 'ENOENT' ? undefined : 2
  }
}
async function needsNew(account) {
  if ((await version(account)) < 2) throw new Error(OLD)
}
// Each has its secret in `value`. It is only compared, and never leaves this file.
const keysOf = async (server) => (await server.send('GET', '/api/credential'))?.data ?? []
/** The models that can work with tools here: of a service with a key on this side, or on this computer. */
const usable = (list, keyed) => (list ?? []).filter(({ providerID, id, capabilities }) => capabilities?.tools && (keyed.has(providerID) || LOCAL.includes(providerID))
  // Ollama's cloud models use one Ollama account for the whole computer, so the two sides would share it.
  && !(providerID === 'ollama' && /[:-]cloud$/.test(id)))

/** Whether OpenCode is here, the models it can use on this side, and the services that have a key there. */
export const opencodeAccount = remembered(async (account) => {
  const value = { installed: true, signedIn: false, plan: '', email: '', models: [], keys: [], old: false }
  if (!account) return value // that would be the OpenCode of this computer
  const found = await version(account)
  if (found === undefined) return { ...value, installed: false }
  if (found < 2) return { ...value, old: true }
  return withServer(account, async (server) => {
    const keyed = new Set((await keysOf(server)).map((one) => one.integrationID))
    let list = []
    // It looks for the models of this computer in the background. Wait a little for them.
    for (let tries = 0; tries <= 10; tries++) {
      list = usable((await server.send('GET', '/api/model')).data, keyed)
      if (list.some((item) => LOCAL.includes(item.providerID)) || (list.length && tries >= 4)) break
      await delay(500)
    }
    const usual = (await server.send('GET', '/api/model/default').catch(() => null))?.data
    const main = list.find((item) => item.providerID === usual?.providerID && item.id === usual.id) ?? list[0]
    const models = list.map((item) => ({ id: `${item.providerID}/${item.id}`, name: item.name || item.id, main: item === main, efforts: (item.variants ?? []).map((one) => one.id) }))
    const keys = keyed.size ? (await server.send('GET', '/api/integration')).data.filter((one) => keyed.has(one.id)).map((one) => one.name) : []
    return { ...value, signedIn: models.length > 0, models, keys }
  }).catch(() => value)
})

const signIns = new Set()
export const signingIn = (account) => signIns.has(account)
/** Keeps the key of a service on this side. `refusal` is what to say when the other side has the same one. */
export async function signIn(account, { integration, key, refusal }) {
  if (!account || signIns.has(account)) return false
  signIns.add(account)
  try {
    await needsNew(account)
    const theirs = SPACES.find((space) => space !== account)
    // shortcut: two keys of one account look different, and OpenCode does not tell whose a key is, so that goes unnoticed.
    if (fs.existsSync(opencodeDir(theirs)) && (await withServer(theirs, keysOf)).some((one) => one.value?.key === key)) throw new Error(refusal)
    await withServer(account, (server) => server.send('POST', `/api/integration/${encodeURIComponent(integration)}/connect/key`, { key, label: 'Orkovo' }))
  } finally {
    signIns.delete(account)
  }
  opencodeAccount.forget(account)
  return true
}
export const stopSignIn = () => {} // a key is kept at once, so there is nothing to wait for
export async function signOut(account) {
  if (!account) return
  await needsNew(account)
  await withServer(account, async (server) => {
    for (const { id } of await keysOf(server)) await server.send('DELETE', `/api/credential/${encodeURIComponent(id)}`)
  })
  opencodeAccount.forget(account)
}
// These need an address or an ID too, which OpenCode only reads from the environment, and Orkovo gives it none of that.
// shortcut: a list by name, as OpenCode does not tell this about them; add one when a new service needs the same.
const MORE_THAN_A_KEY = ['databricks', 'infomaniak', 'neon', 'watsonx']
// Orkovo sends the key alone, so a field that must be filled in, or ticked, can't be.
const keyAlone = ({ type, form = [] }) => type === 'key' && !form.some((field) => !field.when && (field.required || field.type === 'external'))
/** The services that can be connected with a key, and nothing else. */
export async function services(account) {
  await needsNew(account)
  return withServer(account, async (server) => ((await server.send('GET', '/api/integration')).data ?? [])
    .filter((one) => !MORE_THAN_A_KEY.includes(one.id) && one.methods?.some(keyAlone)).map(({ id, name }) => ({ id, name })))
}

// ---- a run ---------------------------------------------------------------------
/**
 * What it may do, as rules of OpenCode: the last one that fits wins.
 * shortcut: OpenCode has no sandbox, a script can reach other folders once it runs; use one when OpenCode offers it.
 */
export function rulesFor({ permissionMode, service, cwd, addDirs = [], writable, closed = [] }) {
  const rules = []
  const add = (effect, actions, resource = '*') => rules.push(...actions.map((action) => ({ action, resource, effect })))
  // A folder or a file. What is in a folder fits `/*`, and OpenCode reads `\` as `/`.
  const on = (effect, actions, target) => {
    const at = target.replaceAll('\\', '/')
    for (const resource of [at, `${at}/*`]) add(effect, actions, resource)
  }
  const [edit, shell] = { dontAsk: [], manual: ['ask', 'ask'], acceptEdits: ['allow', 'ask'], auto: ['allow', 'allow'] }[permissionMode]
  add('deny', ['*', 'external_directory'])
  add('allow', ['read', 'glob', 'grep', 'webfetch', 'websearch', 'skill', ...(service ? [`${service.name}_*`] : [])])
  // Never a rule against one single command: then OpenCode refuses every command that it can't read.
  if (edit) {
    add(edit, ['edit'])
    add(shell, ['shell'])
    add('ask', ['external_directory'])
  }
  for (const dir of addDirs) {
    on('allow', ['external_directory'], dir)
    if (edit && !holds(dir, cwd)) on('ask', ['edit'], dir) // it is there to be read
  }
  if (writable) on('allow', ['external_directory', ...(edit ? ['edit'] : [])], writable)
  for (const { path: target, look } of [...closed, ...['opencode', 'openai'].map((name) => ({ path: path.join(HOME, name) }))])
    on('deny', look ? ['edit'] : ['read', 'edit', 'external_directory'], target)
  add('deny', ['question', 'subagent', 'execute', 'opencode_api', 'opencode_session_*'])
  return rules
}

const CLAUDES = { shell: 'Bash', read: 'Read', edit: 'Edit', write: 'Write', glob: 'Glob', grep: 'Grep', webfetch: 'WebFetch', websearch: 'WebSearch', skill: 'Skill' }
// One call of a tool, as the tools that Claude would have used for it. A patch can change more files at once.
function toolsOf(name, input = {}, cwd, service) {
  const at = (target) => path.resolve(cwd, String(target ?? ''))
  if (service && name.startsWith(`${service.name}_`)) return [{ name: `mcp__${service.name}__${name.slice(service.name.length + 1)}`, input }]
  if (name === 'patch') return [...String(input.patchText).matchAll(/^\*\*\* (Add|Update|Delete) File: (.+)$/gm)].map(([, kind, target]) => ({ name: kind === 'Add' ? 'Write' : 'Edit', input: { file_path: at(target.trim()) } }))
  if (name === 'skill') return [{ name: 'Skill', input: { skill: input.id } }]
  const onFile = ['read', 'edit', 'write'].includes(name)
  return [{ name: CLAUDES[name] ?? name, input: !onFile ? input : { file_path: at(input.path), ...(name === 'edit' && { old_string: input.oldString, new_string: input.newString }), ...(name === 'write' && { content: input.content }) } }]
}
// The lines of a change, for the split view.
function resultOf({ name, input }, diffs, cwd, place) {
  const diff = ['Edit', 'Write'].includes(name) && (diffs?.find((item) => path.resolve(cwd, item.file) === input.file_path) ?? diffs?.[place])
  if (!diff) return undefined
  const parts = patchOf(diff.patch)
  if (diff.status !== 'added') return { filePath: input.file_path, structuredPatch: parts }
  const content = parts.flatMap(({ lines }) => lines.filter((line) => line[0] === '+').map((line) => line.slice(1))).join('\n')
  return { filePath: input.file_path, structuredPatch: [], content }
}
function partOf({ type, text, uri, name }) {
  if (type === 'text') return { type: 'text', text: text ?? '' }
  const [, mimeType, data] = /^data:(image\/[\w+.-]+);base64,(.*)$/s.exec(uri ?? '') ?? []
  return data ? { type: 'image', source: { type: 'base64', media_type: mimeType, data } } : { type: 'text', text: name ?? 'A file' }
}
// The question for the person, in the words of Claude's tools.
function requestOf({ action, resources = [] }, call) {
  const [first] = call?.tools ?? []
  const listed = resources.join(', ')
  if (first?.name === 'Bash' || action === 'shell') return { tool_name: 'Bash', input: { command: first?.input.command ?? resources.join('\n'), description: action === 'external_directory' ? `Uses ${listed}, outside the project folder` : '' } }
  if (call?.name === 'patch' || (!first && action === 'edit')) return { tool_name: 'Edit', input: { file_path: call?.tools?.map((one) => one.input.file_path).join(', ') || listed, old_string: '', new_string: call?.input?.patchText ?? '' } }
  return first ? { tool_name: first.name, input: first.input } : { tool_name: 'Read', input: { file_path: listed } }
}

// OpenCode can't promise a format, so the result is asked for in words and then checked.
const wanted = (schema) => `\n\nEnd with your result as your last message: only one JSON object that follows this JSON schema, with nothing before or after it.\n${JSON.stringify(schema)}`
// The result, from the last answer: the text itself, or a ```json block in it.
function jsonIn(text) {
  const block = (/```json\s*\n([\s\S]*)\n\s*```/.exec(text) ?? /```\s*\n([\s\S]*)\n\s*```/.exec(text))?.[1]
  for (const part of [text, block]) {
    try {
      // A field that was left out comes as null now and then.
      return JSON.parse(part, (name, value) => value ?? undefined)
    } catch {}
  }
}
function lacking(output, schema) {
  if (!output || typeof output !== 'object' || Array.isArray(output)) return 'It was not one JSON object.'
  const missing = (schema.required ?? []).filter((name) => output[name] === undefined)
  if (missing.length) return `It has no ${missing.map((name) => `"${name}"`).join(' and no ')}.`
  return `"status" must be one of: ${schema.properties.status.enum.join(', ')}.`
}

const SUCCEEDED = 'session.execution.succeeded'

/** Takes and gives the same as runCodex. */
export function runOpencode({ account, cwd, prompt, resume, brief, model, effort, schema, permissionMode, closed, addDirs, service, record, writable, onText, onSession, onActivity, onToolResult, onAsk }) {
  const chat = writer({ cwd, onActivity, onToolResult })
  const calls = new Map() // id -> what one call of a tool does
  const refused = new Set()
  const denied = []
  const missed = [] // messages that could not be added to what it is doing
  let server
  let stream
  let session = ''
  let running = false
  let stopped = false
  let queued = 0 // messages that it has not taken up yet
  let late
  let words = ''
  let final = ''
  let ended = () => {}
  const here = () => `/api/session/${encodeURIComponent(session)}`

  function refuse(id, name, input) {
    if (refused.has(id)) return
    refused.add(id)
    denied.push(describe(name, { ...input, description: '' }))
  }
  async function decide(asked) {
    const request = requestOf(asked, calls.get(asked.source?.id))
    const answer = await onAsk?.(request)
    const yes = answer?.behavior ? answer.behavior === 'allow' : Boolean(answer)
    if (!yes) refuse(asked.source?.id ?? asked.id, request.tool_name, request.input)
    // A "no" without a message would stop the whole run.
    await server.send('POST', `${here()}/permission/${encodeURIComponent(asked.id)}/reply`, yes ? { decision: 'once' } : { decision: 'reject', message: 'The person said no.' })
  }
  function finished(type, data) {
    const tools = calls.get(data.id)?.tools ?? []
    const failed = type === 'session.tool.failed'
    const parts = (data.content ?? []).map(partOf)
    const answer = !failed ? (parts.length ? parts : 'Done') : refused.has(data.id) ? 'The person said no.' : (data.error?.message ?? '')
    // A rule can say no too, without a question.
    if (failed && tools[0] && String(data.error?.type).startsWith('permission.')) refuse(data.id, tools[0].name, tools[0].input)
    tools.forEach((one, place) => chat.got(`${data.id}-${place}`, answer, { ...one, failed, result: failed ? undefined : resultOf(one, data.metadata?.files, cwd, place) }))
  }
  function onEvent({ type, data }) {
    if (data?.sessionID !== session) return
    if (type === 'permission.asked') decide(data).catch(() => {}) // one that is gone was answered along with another
    else if (type === 'session.text.delta') {
      if (!schema) onText?.((words += data.delta))
    } else if (type === 'session.text.ended') {
      words = ''
      final = data.text
      if (!schema) chat.says(data.text)
    } else if (type === 'session.tool.input.started') calls.set(data.id, { name: data.name })
    else if (type === 'session.tool.called') {
      const name = calls.get(data.id)?.name ?? ''
      const tools = toolsOf(name, data.input, cwd, service)
      calls.set(data.id, { name, input: data.input, tools })
      tools.forEach((one, place) => chat.uses(`${data.id}-${place}`, one.name, one.input))
    } else if (type === 'session.tool.success' || type === 'session.tool.failed') finished(type, data)
    else if (type === 'session.compaction.ended') chat.summedUp()
    else if (type === 'session.inbox.delivered') {
      queued--
      clearTimeout(late)
    } else if (type === 'session.execution.started') clearTimeout(late)
    // A message that came in at the very end still waits, and starts one more go.
    else if (type === SUCCEEDED && queued > 0) late = setTimeout(ended, 10_000, { type, data })
    else if (type.startsWith('session.execution.')) ended({ type, data })
  }

  // Sends one message, and waits until it has done all that it does with it.
  async function take(text) {
    const over = new Promise((resolve) => (ended = resolve))
    final = ''
    queued++
    await server.send('POST', `${here()}/prompt`, { text })
    running = true
    const end = await Promise.race([over, stream.lost])
    running = false
    if (end instanceof Error) throw end
    return end
  }
  async function work() {
    const has = (value) => (model ? value.models.some((item) => item.id === model) : value.signedIn)
    let found = await opencodeAccount(account)
    if (!has(found)) found = await opencodeAccount(account, true) // a model of this computer may have come up just now
    if (found.old) throw new Error(OLD)
    if (!found.installed) throw new Error('OpenCode is not installed on this computer.')
    if (!has(found)) throw new Error(model ? `OpenCode can't use the model ${model} here. Choose another one.` : 'OpenCode has no model to use. Connect a service under Settings, or start Ollama or LM Studio.')
    if (stopped) throw new Error('OpenCode was stopped.')
    const id = model || found.models.find((item) => item.main).id
    const slash = id.indexOf('/') // a model name can have one too
    const efforts = effortsOf(found.models, id)
    const variant = effort && nearest(effort, efforts)
    const chosen = { providerID: id.slice(0, slash), id: id.slice(slash + 1), ...(efforts.includes(variant) && { variant }) }
    const providers = [...new Set([...found.models.map((item) => item.id.split('/')[0]), ...LOCAL])]
    server = serve(account, cwd, configOf(providers, service))
    // This server looks for the models of this computer by itself too.
    for (let tries = 0; tries < 20; tries++) {
      const { data } = await server.send('GET', '/api/model')
      if (data.some((item) => item.providerID === chosen.providerID && item.id === chosen.id)) break
      await delay(500)
    }
    const permissions = rulesFor({ permissionMode, service, cwd, addDirs, writable, closed })
    if (resume) {
      session = resume
      await server.send('PATCH', here(), { permissions })
      await server.send('POST', `${here()}/model`, { model: chosen })
    } else session = (await server.send('POST', '/api/session', { title: prompt.trim().split('\n')[0].slice(0, 80) || 'Orkovo', model: chosen, permissions })).data.id
    await server.send('PUT', `${here()}/environment`, { variables: shellEnv() })
    onSession?.(session)
    chat.open(record?.(session))
    chat.me(prompt)
    stream = await server.listen(onEvent)

    const opening = brief && !resume ? `${brief}\n\n# Message\n${prompt}` : prompt
    let end = await take(schema ? `${opening}${wanted(schema)}` : opening)
    let output
    for (let asked = 0; ; ) {
      while (end.type === SUCCEEDED && missed.length) end = await take(missed.splice(0).join('\n\n'))
      if (!schema) break
      output = jsonIn(final)
      if (isWhole(output, schema) || end.type !== SUCCEEDED || asked++ === 2) break
      end = await take(`That result can't be used. ${lacking(output, schema)} Send only the whole JSON object again, as the schema says, with nothing before or after it.`)
    }
    // A run that ends badly can still have given its whole result.
    const whole = schema && isWhole(output, schema)
    if (end.type === 'session.execution.interrupted') {
      if (!schema) return chat.stopped(), { sessionId: session, denied }
      if (!whole) throw new Error('OpenCode was stopped before it gave its result. Try again.')
    } else if (end.type !== SUCCEEDED && !whole) {
      const { message, status, type } = end.data.error ?? {}
      throw Object.assign(new Error(plainError('OpenCode', message ?? 'OpenCode reported an error.')), { limit: status === 429 || /rate-limit|quota/.test(type) })
    }
    if (!schema) return { sessionId: session, denied }
    if (!whole) throw new Error('OpenCode finished without a clear result. Try again.')
    chat.gives(output)
    return { sessionId: session, output, denied }
  }

  const done = work().catch((error) => {
    if (stopped) chat.stopped()
    else chat.wrong(error.message)
    throw error
  }).finally(() => {
    clearTimeout(late)
    server?.close()
  })
  return {
    done,
    stop() {
      stopped = true
      server?.close()
    },
    say(text) {
      if (!running) return false
      chat.me(text)
      queued++
      server.send('POST', `${here()}/prompt`, { text, delivery: 'steer' }).catch(() => {
        queued--
        missed.push(text)
      })
      return true
    },
    interrupt: () => running && server.send('POST', `${here()}/interrupt`).catch(() => {}),
  }
}
