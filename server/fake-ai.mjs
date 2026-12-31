// Stands in for Codex and Antigravity in the tests. What it does depends on words in the message.
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { randomUUID } from 'node:crypto'

const say = (value) => console.log(JSON.stringify(value))
const lines = readline.createInterface({ input: process.stdin })
const [command, ...rest] = process.argv.slice(2)
const flag = (name) => (rest.includes(name) || command === name ? process.argv[process.argv.indexOf(name) + 1] : undefined)
const place = process.env.CODEX_HOME ?? process.env.FAKE_AI ?? '/nowhere'
const signedIn = path.join(place, 'signed-in')
// Every field, as OpenAI must fill them: null for what there is nothing to say about.
const filled = (schema, summary) => Object.fromEntries(Object.keys(schema.properties).map((name) => [name, { status: 'done', summary }[name] ?? null]))

function codex() {
  const waiting = new Map()
  let thread
  let turn
  let steered = ''
  const note = (method, params) => say({ method, params: { threadId: thread, turnId: turn?.id, ...params } })
  const ask = (method, params) => new Promise((resolve) => {
    const id = `ask-${waiting.size}`
    waiting.set(id, resolve)
    say({ id, method, params: { threadId: thread, turnId: turn.id, ...params } })
  })
  const message = (text, phase) => note('item/completed', { item: { type: 'agentMessage', id: randomUUID(), text, ...(phase && { phase }) } })
  function end(status, text, phase) {
    if (text) message(text, phase)
    note('turn/completed', { turn: { id: turn.id, status, error: status === 'failed' ? { message: 'Your plan has no more use left.' } : null } })
    turn = undefined
  }
  async function work({ input, outputSchema, ...given }) {
    const [{ text }] = input
    note('turn/started', { turn: { id: turn.id } })
    const run = { type: 'commandExecution', id: 'c', command: "/bin/zsh -lc 'npm test'", cwd: process.cwd(), status: 'inProgress' }
    const change = { type: 'fileChange', id: 'f', status: 'inProgress', changes: [{ path: 'shop.txt', kind: { type: 'update', move_path: null }, diff: '@@ -1,2 +1,2 @@\n one\n-two\n+three\n' }] }
    if (/no plan left/.test(text)) return end('failed')
    const answer = outputSchema && JSON.stringify(filled(outputSchema, 'ok'))
    if (/answer, then fail/.test(text)) return end('failed', answer)
    if (/answer, work more, then fail/.test(text)) {
      message(answer)
      note('item/started', { item: run })
      return end('failed')
    }
    if (/stop by yourself/.test(text)) return end('interrupted')
    if (/last words, then fail/.test(text)) return end('failed', 'All done', 'final_answer')
    if (/a remark, then fail/.test(text)) return end('failed', 'Looking', 'commentary')
    if (/run the tests/.test(text)) {
      note('item/started', { item: run })
      const { decision } = await ask('item/commandExecution/requestApproval', { itemId: 'c', command: run.command, reason: 'To see if it works' })
      note('item/completed', { item: { ...run, status: decision === 'accept' ? 'completed' : 'declined', aggregatedOutput: 'all good', exitCode: 0 } })
    }
    if (/change the file/.test(text)) {
      note('item/started', { item: change })
      const { decision } = await ask('item/fileChange/requestApproval', { itemId: 'f' })
      note('item/completed', { item: { ...change, status: decision !== 'accept' ? 'declined' : /which fails/.test(text) ? 'failed' : 'completed' } })
    }
    const seen = text.match(/look at (\S+)/)?.[1]
    if (seen) note('item/completed', { item: { type: 'imageView', id: 'v', path: seen } })
    if (/wait for me/.test(text)) return
    note('item/agentMessage/delta', { itemId: 'm', delta: 'All ' })
    end('completed', outputSchema ? JSON.stringify(filled(outputSchema, JSON.stringify(given))) : `All done: ${text}`)
  }
  const METHODS = {
    initialize: () => ({ userAgent: 'fake' }),
    'account/read': () => ({ requiresOpenaiAuth: true, account: process.env.FAKE_KEY ? { type: 'apiKey' } : fs.existsSync(signedIn) ? { type: 'chatgpt', email: `${path.basename(place)}@example.com`, planType: 'plus' } : null }),
    'account/login/start': () => {
      setTimeout(() => (fs.writeFileSync(signedIn, ''), say({ method: 'account/login/completed', params: { loginId: 'l', success: true, error: null } })), 30)
      return { type: 'chatgpt', loginId: 'l', authUrl: 'https://auth.example.com' }
    },
    'account/logout': () => (fs.rmSync(signedIn), {}),
    'account/rateLimits/read': () => ({ rateLimits: { primary: { usedPercent: 40, windowDurationMins: 300, resetsAt: Date.parse('2030-01-01T14:10:00Z') / 1000 }, secondary: null } }),
    'model/list': () => ({ nextCursor: null, data: [
      { id: 'gpt-6.3-astra', model: 'gpt-6.3-astra', displayName: 'GPT-6.3 Astra', hidden: false, supportedReasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'ultra'].map((reasoningEffort) => ({ reasoningEffort })) },
      { id: 'gpt-6-luna', model: 'gpt-6-luna', displayName: 'GPT-6 Luna', hidden: false, supportedReasoningEfforts: ['low', 'medium', 'high'].map((reasoningEffort) => ({ reasoningEffort })) },
      { id: 'old', model: 'old', displayName: 'Old', hidden: true, supportedReasoningEfforts: [] },
    ] }),
    'thread/start': () => ({ thread: { id: (thread = randomUUID()) } }),
    'thread/resume': ({ threadId }) => ({ thread: { id: (thread = threadId) } }),
    'turn/start': (params) => {
      turn = { id: randomUUID() }
      setTimeout(work, 10, params)
      return { turn: { id: turn.id } }
    },
    'turn/steer': ({ input }) => {
      steered = input[0].text
      setTimeout(() => end('completed', `You said: ${steered}`), 10)
      return {}
    },
    'turn/interrupt': () => (setTimeout(end, 5, 'interrupted'), {}),
  }
  lines.on('line', (line) => {
    const { id, method, params, result } = JSON.parse(line)
    if (!method) return waiting.get(id)(result)
    if (id !== undefined) say({ id, result: METHODS[method](params) })
  })
  lines.on('close', () => process.exit(0))
}

function agy() {
  if (command === 'login' && rest[0] === '--status') process.exit(fs.existsSync(signedIn) ? 0 : 1)
  if (command === 'login') return fs.writeFileSync(signedIn, ''), process.exit(0)
  if (command === 'logout') return fs.rmSync(signedIn), process.exit(0)
  if (command === 'models') return console.log(['gemini-4-neon-xhigh  Gemini 4 Neon (Extra high)', 'gemini-4-neon-high  Gemini 4 Neon (High)', 'gemini-4-neon-low  Gemini 4 Neon (Low)', 'gemini-3.8-flash-high  Gemini 3.8 Flash (High)'].join('\n')), process.exit(0)
  const conversation_id = flag('--conversation') ?? randomUUID()
  lines.on('close', () => process.exit(0))
  lines.on('line', (line) => {
    const text = JSON.parse(line).message.content
    const step = (step_index, more) => say({ event: 'step_update', step_index, state: 'DONE', ...more })
    say({ event: 'init', conversation_id, init: { cwd: process.cwd() } })
    if (/wait for me/.test(text)) return
    step(1, { step_type: 'tool', tool_name: 'write_file', tool_info: { name: 'write_file', parameters: { path: 'shop.txt' }, output: 'ok' } })
    if (/run the tests/.test(text)) step(2, { step_type: 'tool', tool_name: 'run_command', tool_info: { name: 'run_command', parameters: { command: 'npm test' }, error: 'Permission denied: nobody could be asked' } })
    step(3, { step_type: 'agent_response', text_delta: `All done: ${text}` })
    const schema = flag('--json-schema')
    const summary = /half an answer/.test(text) ? undefined : JSON.stringify(rest.concat(command))
    const broken = /end with an error object/.test(text)
    say({ event: 'result', conversation_id, result: { status: broken || /end in error/.test(text) ? 'ERROR' : 'SUCCESS' }, ...(broken && { error: { code: 429, status: 'RESOURCE_EXHAUSTED' } }), ...(schema && !broken && { structured_output: { status: 'done', summary } }) })
  })
}

if (command === 'app-server') codex()
else agy()
