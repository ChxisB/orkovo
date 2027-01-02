// Stands in for OpenAI's `codex`, Google's `agy` and `opencode` while a video is recorded, as fake-claude.mjs does for `claude`. It
// answers only what Orkovo asks, and runs task steps from the same script. Of a script's `do` it knows `pause`, `tool`
// (a command) and `result`. It lists no models of OpenAI or Google, so no made-up model name can show. OpenCode runs
// no step.
import http from 'node:http'
import path from 'node:path'
import readline from 'node:readline'
import { randomUUID } from 'node:crypto'
import { entryFor } from './script.mjs'

const [who, ...args] = process.argv.slice(2)
const say = (value) => process.stdout.write(`${JSON.stringify(value)}\n`)
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const lines = readline.createInterface({ input: process.stdin })

async function play(prompt, command, result) {
  for (const act of entryFor(prompt).do) {
    if (act.pause) await pause(act.pause)
    else if (act.tool) command(act.input.command)
    else if (act.result) result(act.result)
  }
}

function codex() {
  // The computer's account is Work's. Personal is signed in only for a scene that gives it an address, so no two sides share one.
  const side = process.env.CODEX_HOME ? path.basename(process.env.CODEX_HOME) : 'work'
  const email = JSON.parse(process.env.PROMO_EMAILS ?? '{}')[side] ?? (side === 'work' && 'demo-openai@example.com')
  const account = email ? { type: 'chatgpt', email, planType: 'plus' } : null
  let threadId
  const METHODS = {
    initialize: () => ({}),
    'account/read': () => ({ account }),
    'account/logout': () => ({}),
    'account/rateLimits/read': () => ({ rateLimits: { primary: { usedPercent: 9, windowDurationMins: 300, resetsAt: Math.floor(Date.now() / 1000) + 3 * 3600 } } }),
    'model/list': () => ({ data: [] }),
    'thread/start': () => ({ thread: { id: (threadId = randomUUID()) } }),
    'thread/resume': (params) => ({ thread: { id: (threadId = params.threadId) } }),
    'turn/start': ({ input }) => {
      const turn = { id: randomUUID() }
      const note = (method, params) => say({ method, params: { threadId, turnId: turn.id, ...params } })
      setTimeout(() => {
        note('turn/started', { turn })
        play(input[0].text, (command) => {
          note('item/completed', { item: { type: 'commandExecution', id: randomUUID(), command, status: 'completed', exitCode: 0, aggregatedOutput: '' } })
        }, (result) => {
          note('item/completed', { item: { type: 'agentMessage', id: randomUUID(), text: JSON.stringify(result), phase: 'final_answer' } })
          note('turn/completed', { turn: { ...turn, status: 'completed' } })
        })
      }, 10)
      return { turn }
    },
  }
  lines.on('line', (line) => {
    const { id, method, params } = JSON.parse(line)
    if (id !== undefined) say({ id, result: METHODS[method]?.(params) ?? {} })
  })
  lines.on('close', () => process.exit(0))
}

function agy() {
  // Signed in, with no models of its own to list.
  if (args[0] === 'login' || args[0] === 'logout' || args[0] === 'models') process.exit(0)
  const conversation_id = randomUUID()
  let index = 0
  const step = (more) => say({ event: 'step_update', step_index: ++index, state: 'DONE', ...more })
  lines.on('line', (line) => {
    say({ event: 'init', conversation_id })
    play(JSON.parse(line).message.content,
      (command) => step({ step_type: 'tool', tool_name: 'run_command', tool_info: { name: 'run_command', parameters: { command }, output: 'ok' } }),
      (result) => say({ event: 'result', conversation_id, result: { status: 'SUCCESS' }, structured_output: result }))
  })
  lines.on('close', () => process.exit(0))
}

// Ready with a model on this computer, so no key and no account is made up. It needs one to be ready; its name never shows.
function opencode() {
  if (args[0] === '--version') return console.log('2.0.0'), process.exit(0)
  const model = { providerID: 'ollama', id: 'local', capabilities: { tools: true } }
  const answers = { '/api/model': [model], '/api/model/default': model }
  const server = http.createServer((req, res) => res.end(JSON.stringify({ data: answers[req.url] ?? [] })))
  server.listen(0, '127.0.0.1', () => say({ url: `http://127.0.0.1:${server.address().port}` }))
  lines.on('close', () => process.exit(0))
}

const STAND_INS = { codex, agy, opencode }
STAND_INS[who]()
