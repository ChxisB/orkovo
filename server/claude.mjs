// Starts one headless Claude and turns its output stream into a result.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { HOME, accountEnv, claudeDir } from './home.mjs'
import { WINDOWS, behind, endAll, findProgram, remembered, run } from './run.mjs'
import { isWhole, line, nearest, plainError } from './store.mjs'

export function findClaude(windows = WINDOWS) {
  const { LOCALAPPDATA = path.join(os.homedir(), 'AppData/Local') } = process.env
  const own = [path.join(os.homedir(), '.local/bin', windows ? 'claude.exe' : 'claude')]
  // Where WinGet puts it. Its link is only there when Windows allows one.
  if (windows) own.push(path.join(LOCALAPPDATA, 'Microsoft/WinGet/Packages/Anthropic.ClaudeCode_Microsoft.Winget.Source_8wekyb3d8bbwe/claude.exe'))
  return own.find((file) => fs.existsSync(file)) ?? findProgram('claude', windows)
}
// Looked up each time, as it can be installed while Orkovo runs.
const program = () => behind(process.env.ORKOVO_CLAUDE || findClaude())
// Node throws at once for some programs that can't start, such as a broken claude.exe. Those then fail as a missing one does.
function start(args, options) {
  const [bin, ...first] = program()
  try {
    return spawn(bin, [...first, ...args], options)
  } catch {
    return spawn(`${bin}-cannot-start`, args, options) // nothing is there
  }
}

// Looking changes nothing, so it needs no yes, and what is fenced stays closed.
export const LOOK = ['Read', 'Grep', 'Glob', 'WebSearch', 'WebFetch']

// Windows takes about 32,000 characters on a command line, and each other project adds rules. So long settings go in a file.
function settingsArg(json) {
  if (json.length < 16_000) return json
  const target = path.join(HOME, 'settings', `${createHash('sha256').update(json).digest('hex').slice(0, 16)}.json`)
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 })
  fs.writeFileSync(target, json, { mode: 0o600 })
  return target
}

// Claude must use the person's own plan. A key left in the environment would switch it to paid use without a word.
function ownPlan() {
  const { ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, ...env } = process.env
  // Without the last one, a finished answer counts as an error when auto mode could not check one action. What was refused is in `denied`.
  return { ...env, ...accountEnv(), ORKOVO_CHILD: '1', CLAUDE_CODE_DISABLE_UNCHECKED_ACTIONS_ERROR: '1' }
}

/** Claude Code as the person would use it in a terminal, to go on in one chat: the program with its words, and its
 *  environment. There is no -p, so all of this must be given again each time. */
export function inTerminal({ resume, permissionMode, notes, allow = [], deny, addDirs = [], env }) {
  const args = ['--resume', resume, '--permission-mode', permissionMode, '--append-system-prompt-file', notes, '--allowedTools', allow.join(','), '--settings', settingsArg(JSON.stringify({ permissions: { deny } }))]
  for (const dir of addDirs) args.push('--add-dir', dir)
  // A terminal takes "undefined" as a word, so what has no value is left out.
  const full = Object.entries({ ...ownPlan(), ...env }).filter(([, value]) => value !== undefined)
  return { command: [...program(), ...args], env: Object.fromEntries(full) }
}

/** Whether Claude is installed and signed in, on which plan, and as whom. The email tells two accounts apart. It is never saved. */
export const claudeAccount = remembered(async (account) => {
  const [bin, ...first] = program()
  const { stdout, code } = await run(bin, [...first, 'auth', 'status'], { env: { ...ownPlan(), ...accountEnv(account) }, timeout: 15_000 }).catch((error) => error)
  // A number is the program's own exit code. A word, such as ENOENT or UNKNOWN, means it could not start.
  let value = { installed: typeof code !== 'string', signedIn: false, plan: '', email: '' }
  try {
    const { loggedIn, authMethod, subscriptionType, email } = JSON.parse(stdout)
    value = { installed: true, signedIn: loggedIn === true, plan: authMethod === 'claude.ai' ? String(subscriptionType ?? '') : '', email: String(email ?? '') }
  } catch {}
  return value
})

/** How much of the plan is used, and when it starts again. Claude Code knows it by itself: no message is sent, so asking costs nothing. */
export async function usage(account) {
  const child = start(['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--strict-mcp-config', '--tools', '', '--no-session-persistence', '--settings', '{"disableAllHooks":true}'],
    { cwd: HOME, env: { ...ownPlan(), ...accountEnv(account) }, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true })
  const late = setTimeout(() => endAll(child), 20_000)
  child.stdin.on('error', () => {})
  child.stdin.write(JSON.stringify({ type: 'control_request', request_id: 'usage', request: { subtype: 'get_usage', skip_behaviors: true } }) + '\n')
  let limits = []
  readline.createInterface({ input: child.stdout }).on('line', (text) => {
    try {
      const event = JSON.parse(text)
      if (event.type !== 'control_response') return
      limits = event.response.response?.rate_limits?.limits ?? []
      child.stdin.end()
    } catch {}
  })
  await new Promise((resolve) => child.on('error', resolve).on('close', resolve))
  clearTimeout(late)
  return limits
    .map(({ kind, percent, resets_at, scope }) => ({ name: kind === 'session' ? '5 hours' : ['This week', scope?.model?.display_name].filter(Boolean).join(', '), used: Math.round(percent), resets: resets_at ?? null }))
    // A limit of one model only matters once some of it is used.
    .filter((item) => item.used || !item.name.includes(', '))
}
const LIMIT = /(hit|reached) your .*limit|usage limit|out of (extra usage|usage credits)/i

const signIns = new Map() // account -> the program that waits until the person has signed in
export const signingIn = (account) => signIns.has(account)
/** Lets Claude Code open its own sign-in page in the browser. Orkovo never sees the password or the key. Gives whether it worked. */
export async function signIn(account) {
  if (signIns.has(account)) return false
  fs.mkdirSync(claudeDir(account), { recursive: true, mode: 0o700 })
  const child = start(['auth', 'login', '--claudeai'], {env: { ...ownPlan(), ...accountEnv(account) }, stdio: 'ignore', detached: !WINDOWS, windowsHide: true })
  signIns.set(account, child)
  const late = setTimeout(() => endAll(child), 10 * 60_000)
  await new Promise((resolve) => child.on('error', resolve).on('close', resolve))
  clearTimeout(late)
  signIns.delete(account)
  return (await claudeAccount(account, true)).signedIn
}
export const stopSignIn = (account) => signIns.has(account) && endAll(signIns.get(account))
export async function signOut(account) {
  const [bin, ...first] = program()
  await run(bin, [...first, 'auth', 'logout'], { env: { ...ownPlan(), ...accountEnv(account) }, timeout: 15_000 })
  claudeAccount.forget(account)
}

// The live view's own tools.
function liveActivity(name, input = {}) {
  if (name === 'plan_checks') return 'Deciding what to check'
  if (name === 'open') return `Opening ${input.address ?? ({ iphone: 'the app on an iPhone', desktop: 'the app in a window' }[input.phone] ?? 'the app on an Android phone')}`
  if (name === 'look') return 'Looking at the live view'
  if (name === 'check') return input.result === 'problem' ? `Found a problem: ${line(input.note, 200)}` : 'Finished a check'
  if (name === 'api') return `Trying out ${line(input.name, 80) || 'the API'}`
  if (name === 'fact') return 'Looked up a fact'
  if (name === 'ask') return 'Asking another AI'
  if (name === 'tick') return 'Ticking a box'
  // Google runs it as a command, so the address is not known there.
  if (name === 'clone') return input.address ? `Cloning ${line(input.address, 200)}` : 'Cloning a repository'
  return { tap: 'Pressing something', type: 'Typing', key: `Pressing ${line(input.key, 20)}`, scroll: 'Scrolling', back: 'Going back', reload: 'Loading it again', size: `Trying it as a ${line(input.text, 20)}`, large_text: 'Trying large text', offline: 'Trying it without internet' }[input.action] ?? 'Trying it out'
}

const base = (value) => path.basename(String(value ?? ''))
export function describe(name, input = {}) {
  if (name === 'Read') return `Reading ${base(input.file_path)}`
  if (name === 'Edit' || name === 'Write' || name === 'NotebookEdit') return `Editing ${base(input.file_path ?? input.notebook_path)}`
  if (name === 'Bash') return input.description || `Running ${String(input.command).split('\n')[0]}`
  if (name === 'Grep' || name === 'Glob') return `Searching for ${input.pattern}`
  if (name === 'WebSearch') return input.query ? `Searching the web for ${input.query}` : 'Searching the web'
  if (name === 'WebFetch') return `Reading ${input.url}`
  if (name === 'Skill') return `Using the ${input.skill} skill`
  if (name === 'StructuredOutput') return 'Writing up the result'
  if (name.startsWith('mcp__live__')) return liveActivity(name.slice(11), input)
  return `Using ${name.replace(/^mcp__/, '').replaceAll('__', ': ')}`
}

// `tools` limits the built-in tools. With an empty list, connected services are left out too: Claude can only answer.
// With `onResult`, what it gives back is the next message in the same session. That saves starting Claude again.
// With `onAsk`, Claude waits for the person when it needs permission. Without it, whatever needs permission is refused.
// With `quick`, it starts fast: no hooks and no connected services.
// With `keep`, it stays that many milliseconds after an answer, so a next message starts at once. `onTurn` gets each answer.
// With `onText`, what Claude writes comes in while it is still writing.
// With `onSummingUp`, it tells when Claude Code starts and stops making a long chat shorter.
// `onServers` gets the MCP servers it has, each with whether it could be reached and where Claude Code has it from.
export function runClaude({ cwd, prompt, resume, fork, session, notes, onText, agent, model, effort, schema, permissionMode, service, tools, allow = [], deny, addDirs, env, quick, keep, onTurn, onSession, onServers, onActivity, onToolResult, onResult, onSummingUp, onAsk }) {
  const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--permission-mode', permissionMode]
  args.push('--permission-prompts', ...(onAsk ? ['host', '--permission-prompt-tool', 'stdio'] : ['none']))
  if (resume) args.push('--resume', resume)
  if (fork) args.push('--fork-session')
  if (session) args.push('--session-id', session)
  if (notes) args.push('--append-system-prompt-file', notes)
  if (onText) args.push('--include-partial-messages')
  if (agent) args.push('--agent', agent)
  if (model) args.push('--model', model)
  if (effort) args.push('--effort', nearest(effort))
  if (schema) args.push('--json-schema', JSON.stringify(schema))
  if (tools !== undefined) args.push('--tools', tools)
  if (tools === '' || quick) args.push('--strict-mcp-config')
  // One of Orkovo's own, for this run only.
  if (service) args.push('--mcp-config', JSON.stringify({ mcpServers: { [service.name]: { type: 'http', url: service.url } } }))
  const free = [...allow, ...(service ? [`mcp__${service.name}`] : [])]
  if (free.length) args.push('--allowedTools', free.join(','))
  // As JSON, because a folder name can hold a comma or a space.
  if (deny || quick) args.push('--settings', settingsArg(JSON.stringify({ ...(deny && { permissions: { deny } }), ...(quick && { disableAllHooks: true }) })))
  for (const dir of addDirs ?? []) args.push('--add-dir', dir)

  const child = start(args, {
    cwd,
    // A person can take over for a while, and another AI takes minutes to answer. By itself Claude Code stops waiting after two.
    env: { ...ownPlan(), ...(service && { MCP_TOOL_TIMEOUT: '900000', CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT: '900000', CLAUDE_CODE_MCP_AUTO_BACKGROUND_MS: '900000' }), ...env },
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  })
  // Over stdin, so a prompt can never be read as a command option.
  child.stdin.on('error', () => {})
  const tell = (message) => child.stdin.write(JSON.stringify(message) + '\n')
  const stays = Boolean(keep)
  let idle // ends it when no next message comes
  let owed = false // a message that has no answer yet
  const say = (content) => {
    clearTimeout(idle)
    owed = true
    tell({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null, session_id: '' })
  }
  say(prompt)

  async function ask({ request_id, request }) {
    const answer = request.subtype === 'can_use_tool' && (await onAsk?.(request))
    // An answer to Claude's own question comes as a whole response.
    const response = answer?.behavior ? answer : answer ? { behavior: 'allow', updatedInput: request.input } : { behavior: 'deny', message: 'The person said no.' }
    if (child.stdin.writable) tell({ type: 'control_response', response: { subtype: 'success', request_id, response } })
  }

  let errors = ''
  let final
  let resets // when the plan starts again, once it has run out
  let written = ''
  let summing = false // Claude Code is making the chat shorter
  const calls = new Map() // what each tool was asked, to go with its answer
  child.stderr.on('data', (chunk) => (errors = (errors + chunk).slice(-2000)))

  const lines = readline.createInterface({ input: child.stdout })
  lines.on('line', (line) => {
    let event
    try {
      event = JSON.parse(line)
    } catch {
      return
    }
    if (event.type === 'system' && event.subtype === 'init') {
      onSession?.(event.session_id)
      if (Array.isArray(event.mcp_servers)) onServers?.(event.mcp_servers.map(({ name, status, source }) => ({ name: String(name), status: String(status), source })))
    }
    if (event.type === 'system' && event.subtype === 'status') {
      if (event.status === 'compacting') {
        summing = true
        onSummingUp?.(true)
        onActivity?.('Summing up the chat, to make room')
      } else if (summing && event.status === null) {
        // A status of null comes for other reasons too.
        summing = false
        onSummingUp?.(false)
        onActivity?.(event.compact_result === 'failed' ? ['Could not sum up the chat', String(event.compact_error ?? '').split('\n')[0].slice(0, 200)].filter(Boolean).join(': ') : 'Carrying on')
      }
      return
    }
    if (event.type === 'control_request') return void ask(event)
    if (event.type === 'rate_limit_event') {
      const { status, resetsAt } = event.rate_limit_info ?? {}
      resets = status === 'rejected' && resetsAt ? new Date(resetsAt * 1000).toISOString() : undefined
      return
    }
    if (event.type === 'stream_event') {
      if (event.parent_tool_use_id) return
      if (event.event.type === 'content_block_start') written = ''
      if (event.event.delta?.type === 'text_delta') onText?.((written += event.event.delta.text))
      return
    }
    if (event.type === 'result') {
      // Claude Code also flags runs that ended well. Only the answer of this result counts, not one carried over.
      const failed = event.is_error && !(schema && isWhole(event.structured_output, schema)) && !(event.subtype === 'success' && event.terminal_reason === 'completed' && !event.api_error_status)
      // A message that comes in at the very end gives a second result, which may leave out what the first one had.
      final = { ...event, is_error: failed, structured_output: event.structured_output ?? final?.structured_output }
      owed = false
      const more = !failed && onResult?.()
      if (more) say(more)
      else if (keep && !failed) {
        idle = setTimeout(() => child.stdin.end(), keep)
        onTurn?.(String(event.result ?? ''))
      } else child.stdin.end()
    }
    const blocks = Array.isArray(event.message?.content) ? event.message.content : []
    for (const block of blocks) {
      if (event.type === 'assistant' && block.type === 'tool_use') {
        calls.set(block.id, block)
        onActivity?.(describe(block.name, block.input))
      }
      // What a helper writes is not Claude's own message, so it does not come as a whole.
      if (event.type === 'assistant' && block.type === 'text' && block.text.trim()) onActivity?.(block.text.trim().split('\n')[0].slice(0, 300), event.parent_tool_use_id ? '' : block.text)
      if (event.type === 'user' && block.type === 'tool_result') {
        const { name = '', input = {} } = calls.get(block.tool_use_id) ?? {}
        onToolResult?.(toolText(block), input, name)
      }
    }
  })

  const done = new Promise((resolve, reject) => {
    child.on('error', (error) =>
      reject(new Error(error.code === 'ENOENT' ? 'Claude or the project folder could not be found on this computer.' : error.message)),
    )
    child.on('close', (code) => {
      clearTimeout(idle)
      if (!final || (stays && owed)) return reject(new Error(plainError('Claude', errors.trim() || `Claude stopped before finishing (code ${code}).`)))
      if (final.is_error) {
        const why = String(final.result || final.errors?.join('\n') || final.subtype || 'Claude reported an error.')
        return reject(Object.assign(new Error(plainError('Claude', why)), { limit: resets ?? LIMIT.test(why) }))
      }
      if (schema && !final.structured_output) return reject(new Error('Claude finished without a clear result. Try again.'))
      resolve({
        sessionId: final.session_id,
        output: final.structured_output,
        denied: (final.permission_denials ?? []).map((denial) => describe(denial.tool_name, denial.tool_input)),
      })
    })
  })
  return {
    done,
    pid: child.pid,
    stop: () => (WINDOWS ? endAll(child) : child.kill('SIGTERM')),
    // A message while Claude works: it reads it at its next step. False when Claude is already closing.
    say: (content) => child.stdin.writable && (say(content), true),
    // Stops what Claude is doing now, and keeps the chat.
    interrupt: () => {
      keep = 0 // stopped by the person: it does not stay
      return child.stdin.writable && tell({ type: 'control_request', request_id: 'stop', request: { subtype: 'interrupt' } })
    },
  }
}

export const toolText = (block) =>
  typeof block.content === 'string' ? block.content : (block.content ?? []).map((part) => part.text ?? '').join('\n')
