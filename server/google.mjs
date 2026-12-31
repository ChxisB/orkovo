// Google works through Antigravity's own command line program, `agy`, and on the person's own Google plan.
// Orkovo starts it for one message at a time and reads what it does, line by line. It never sees the sign-in itself.
import path from 'node:path'
import readline from 'node:readline'
import { spawn } from 'node:child_process'
import { writer } from './accounts.mjs'
import { describe } from './claude.mjs'
import { WINDOWS, behind, endAll, findProgram, remembered, run } from './run.mjs'
import { effortsOf, isWhole, nearest, plainError } from './store.mjs'

const program = () => behind(process.env.ORKOVO_AGY || findProgram('agy'))
// Its own words when the plan has run out. It does not say until when.
const LIMIT = /quota|resource.?exhausted|usage limit/i
function env() {
  // A key left in the environment would switch it to paid use without a word.
  const { GEMINI_API_KEY, GOOGLE_API_KEY, ...rest } = process.env
  return { ...rest, ORKOVO_CHILD: '1' }
}

const EFFORT = /-(xhigh|high|medium|low)$/
/** `agy models` has a line for every model and effort. Here a model is one, with the efforts it has. */
export function modelsFrom(text) {
  const models = new Map()
  for (const line of text.split('\n')) {
    const [slug, ...name] = line.trim().split(/\s+/)
    if (!/^gemini-[\w.-]+$/.test(slug)) continue
    const id = slug.replace(EFFORT, '')
    const model = models.get(id) ?? { id, name: name.join(' ').replace(/\s*\(?\b(extra high|xhigh|high|medium|low)\b\)?\s*$/i, '') || id, efforts: [] }
    const [, effort] = slug.match(EFFORT) ?? []
    if (effort) model.efforts.unshift(effort)
    models.set(id, model)
  }
  return [...models.values()]
}
// The program has one account for the whole computer, and does not say whose it is.
const computer = remembered(async () => {
  const value = { installed: true, signedIn: false, plan: '', email: '', models: [] }
  const [bin, ...first] = program()
  const ask = (...args) => run(bin, [...first, ...args], { env: env(), timeout: 15_000 })
  try {
    await ask('login', '--status')
  } catch (error) {
    return { ...value, installed: error.code !== 'ENOENT' }
  }
  const { stdout } = await ask('models').catch(() => ({ stdout: '' }))
  return { ...value, signedIn: true, models: modelsFrom(stdout) }
})
/** The one side that has the computer's account ('') can use it. The other side has no Google at all. */
export async function googleAccount(account = '', fresh) {
  const value = await computer('', fresh)
  return account ? { installed: value.installed, signedIn: false, plan: '', email: '', models: [] } : value
}

let login
export const signingIn = () => Boolean(login)
/** Lets the program open Google's own sign-in page in the browser. Gives whether it worked. */
export async function signIn() {
  if (login) return false
  const [bin, ...first] = program()
  login = spawn(bin, [...first, 'login'], { env: env(), stdio: 'ignore', detached: !WINDOWS, windowsHide: true })
  const late = setTimeout(stopSignIn, 10 * 60_000)
  await new Promise((resolve) => login.on('error', resolve).on('close', resolve))
  clearTimeout(late)
  login = undefined
  return (await googleAccount('', true)).signedIn
}
export const stopSignIn = () => login && endAll(login)
export async function signOut() {
  const [bin, ...first] = program()
  await run(bin, [...first, 'logout'], { env: env(), timeout: 15_000 })
  computer.forget('')
}

// ---- a run ---------------------------------------------------------------------
const first = (input, ...names) => names.map((name) => input[name]).find((value) => typeof value === 'string' && value)
// One thing it did, as the tool that Claude would have used for it.
export function toolOf(name = 'tool', input = {}, cwd = '') {
  const file = first(input, 'file_path', 'path', 'AbsolutePath', 'TargetFile', 'absolute_path', 'filename')
  const command = first(input, 'command', 'CommandLine', 'cmd')
  const query = first(input, 'query', 'Query', 'pattern', 'Pattern')
  const live = /live-cli\.mjs"?\s+(\w+)/.exec(command)?.[1]
  if (live) return [`mcp__live__${live}`, {}]
  if (command) return ['Bash', { command, description: first(input, 'description') ?? '' }]
  if (/web/i.test(name)) return first(input, 'url', 'Url') ? ['WebFetch', { url: first(input, 'url', 'Url') }] : ['WebSearch', { query: query ?? '' }]
  if (file && /write|create/i.test(name)) return ['Write', { file_path: path.resolve(cwd, file) }]
  if (file && /edit|replace|patch|update/i.test(name)) return ['Edit', { file_path: path.resolve(cwd, file) }]
  if (file && /read|view|open/i.test(name)) return ['Read', { file_path: path.resolve(cwd, file) }]
  if (query) return ['Grep', { pattern: query }]
  return [name, input]
}

// The most careful way that still gets the step done. What needs a yes is skipped, because it cannot ask while it works.
const MODES = { acceptEdits: 'accept-edits', auto: 'auto' }
export function rulesFor({ readOnly, closed = [], service }) {
  return { permissions: {
    allow: ['command(git diff)', 'command(git log)', 'command(git show)', 'command(git status)', ...(service ? [`command(${service.command})`] : [])],
    deny: [...(readOnly ? ['write_file(*)'] : []), ...closed.flatMap(({ path: dir, look }) => [...(look ? [] : [`read_file(${dir})`]), `write_file(${dir})`])],
  } }
}

/** Takes and gives the same as runClaude. It cannot take a message while it works. */
export function runAgy({ cwd, prompt, resume, brief, model, effort, schema, permissionMode, closed, addDirs, service, record, account = '', onText, onSession, onActivity, onToolResult }) {
  const readOnly = permissionMode === 'dontAsk'
  const chat = writer({ cwd, onActivity, onToolResult })
  const denied = []
  let child
  let stopped = false
  async function work() {
    if (account) throw new Error('Google is not signed in for this side. Sign in under Settings, then try again.')
    const { installed, signedIn, models } = await googleAccount()
    if (!installed) throw new Error('Antigravity could not be found on this computer.')
    if (!signedIn && !(await googleAccount('', true)).signedIn) throw new Error('Google is not signed in. Sign in under Settings, then try again.')
    const mode = readOnly ? MODES.acceptEdits : MODES[permissionMode]
    const args = ['--input-format', 'stream-json', '--output-format', 'stream-json', '--settings', JSON.stringify(rulesFor({ readOnly, closed, service }))]
    if (mode) args.push('--mode', mode)
    if (resume) args.push('--conversation', resume)
    const efforts = effortsOf(models, model)
    if (model) args.push('--model', efforts.length ? `${model}-${nearest(effort || 'high', efforts)}` : model)
    else if (effort) args.push('--effort', nearest(effort, efforts))
    if (schema) args.push('--json-schema', JSON.stringify(schema))
    for (const dir of addDirs ?? []) args.push('--add-dir', dir)
    if (stopped) throw new Error('Stopped')
    const [bin, ...first] = program()
    child = spawn(bin, [...first, ...args], { cwd, env: { ...env(), ...service?.env }, stdio: 'pipe', detached: !WINDOWS, windowsHide: true })
    child.stdin.on('error', () => {})
    // It has no place of its own for what it should know from the start.
    child.stdin.write(JSON.stringify({ event: 'user', message: { content: brief && !resume ? `${brief}\n\n# Message\n${prompt}` : prompt } }) + '\n')

    let errors = ''
    let final
    let session = resume ?? ''
    let words = ''
    const open = new Map()
    child.stderr.on('data', (chunk) => (errors = (errors + chunk).slice(-4000)))
    readline.createInterface({ input: child.stdout }).on('line', (line) => {
      let event
      try {
        event = JSON.parse(line)
      } catch {
        return
      }
      if (event.event === 'init') {
        session = event.conversation_id
        onSession?.(session)
        chat.open(record?.(session))
        chat.me(prompt)
      } else if (event.event === 'step_update' && event.step_type === 'agent_response') {
        words += event.text_delta ?? ''
        if (!schema) onText?.(words)
        if (event.state !== 'DONE') return
        if (!schema) chat.says(words)
        words = ''
      } else if (event.event === 'step_update' && event.step_type === 'tool') {
        const { name = event.tool_name, parameters, output, error } = event.tool_info ?? {}
        const id = `step-${event.step_index}`
        const [tool, input] = open.get(id) ?? toolOf(name, parameters, cwd)
        if (!open.has(id)) chat.uses(id, tool, input)
        open.set(id, [tool, input])
        if (event.state !== 'DONE') return
        if (error && /permission|not allowed|denied/i.test(String(error))) denied.push(describe(tool, input))
        chat.got(id, String(error || (typeof output === 'string' ? output : JSON.stringify(output ?? ''))), { name: tool, input, failed: Boolean(error) })
      } else if (event.event === 'result') {
        final = event
        child.stdin.end()
      }
    })
    const code = await new Promise((resolve, reject) => {
      child.on('error', (error) => reject(new Error(error.code === 'ENOENT' ? 'Antigravity or the project folder could not be found on this computer.' : error.message)))
      child.on('close', resolve)
    })
    if (stopped) return chat.stopped(), { sessionId: session, denied }
    // What it left out because nobody said yes, it names here.
    if (!denied.length) denied.push(...errors.split('\n').filter((line) => /permission|denied|skipped/i.test(line)).map((line) => line.trim().slice(0, 200)))
    const { status } = final?.result ?? {}
    // An answer that is whole counts, also when the run ends as an error.
    if (status !== 'SUCCESS' && !(schema && isWhole(final?.structured_output, schema))) {
      const error = final?.error?.message ?? final?.error
      const why = String((typeof error === 'object' && error ? JSON.stringify(error) : error) ?? (errors.trim().split('\n').at(-1) || `Google stopped before finishing (code ${code}).`))
      throw Object.assign(new Error(plainError('Google', why)), { limit: LIMIT.test(why) })
    }
    if (!schema) return { sessionId: session, denied }
    if (!final.structured_output) throw new Error('Google finished without a clear result. Try again.')
    chat.gives(final.structured_output)
    return { sessionId: session, output: final.structured_output, denied }
  }
  const stop = () => {
    stopped = true
    if (child) endAll(child)
  }
  const done = work().catch((error) => {
    if (stopped) chat.stopped()
    else chat.wrong(error.message)
    throw error
  })
  return { done, stop, interrupt: stop, say: () => false }
}
