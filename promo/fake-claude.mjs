// Stands in for the `claude` command while a video is recorded. It does what the scene's script says, when the recorder says so.
// Talks as Claude Code does with stream-json, and saves the chat where Claude Code would, so the app reads it like a real one.
//
// script.mjs says how an entry of the scene's script is picked. What it can `do`:
//   { cue: 'name' }   wait until the recorder gives this cue ('never' keeps it at work)
//   { pause: ms }
//   { tool: 'Read', input: { file_path } }   one step of work, as the app shows it. A Write with `content` writes the file.
//   { stream: 'text' }   words that appear one by one
//   { say: 'text' }      a whole answer. Lines "FACTORY: ..." in it become tasks
//   { title: 'text' }    the chat's name
//   { result: {...} }    the end of the run, with the step's result for a task
//   { live: 'open', input: {...} }   calls one of Orkovo's live view tools, for real
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { randomUUID } from 'node:crypto'
import { entryFor } from './script.mjs'

const demo = process.env.PROMO_DEMO
const args = process.argv.slice(2)
const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
const write = (value) => process.stdout.write(`${JSON.stringify(value)}\n`)
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

if (args[0] === 'auth') {
  // Each side has its own made-up account, so the app does not warn that both use one.
  const side = /accounts[\\/](\w+)/.exec(process.env.CLAUDE_CONFIG_DIR ?? '')?.[1] ?? 'work'
  const email = JSON.parse(process.env.PROMO_EMAILS ?? '{}')[side] ?? `demo-${side}@example.com`
  write({ loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'max', email })
} else if (flag('--input-format')) {
  const session = flag('--session-id') ?? flag('--resume') ?? randomUUID()
  let queue = Promise.resolve()
  readline.createInterface({ input: process.stdin })
    .on('line', (line) => {
      const message = JSON.parse(line)
      if (message.type === 'control_request') usage(message)
      else if (message.type === 'user') queue = queue.then(() => run(message.message.content, session))
    })
    // The app closes this when it is done with the run, and it closes by itself when the app stops.
    .on('close', () => process.exit(0))
}

function usage({ request_id, request }) {
  const resets_at = new Date(Date.now() + 3 * 3600_000).toISOString()
  const limits = [{ kind: 'session', percent: 12, resets_at }, { kind: 'weekly_all', percent: 7, resets_at }]
  write({ type: 'control_response', response: { subtype: 'success', request_id, response: request.subtype === 'get_usage' ? { rate_limits: { limits } } : {} } })
}

// Asked the way Claude Code asks: MCP over HTTP, at the address that Orkovo gave this run.
async function live(name, input) {
  const { url } = JSON.parse(flag('--mcp-config')).mcpServers.live
  const answer = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } }) })
  const { result, error } = await answer.json()
  if (error || result.isError) {
    fs.appendFileSync(path.join(demo, 'stand-in.log'), `The live view refused ${name}: ${error?.message ?? result.content[0].text}\n`)
    process.exit(1)
  }
}

async function run(content, session) {
  const prompt = typeof content === 'string' ? content : content.map((part) => part.text ?? '').join('\n')
  const entry = entryFor(prompt)

  const file = path.join(process.env.CLAUDE_CONFIG_DIR, 'projects', process.cwd().replace(/[^a-zA-Z0-9]/g, '-'), `${session}.jsonl`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const save = (line) => fs.appendFileSync(file, `${JSON.stringify({ ...line, cwd: process.cwd(), sessionId: session, uuid: randomUUID(), timestamp: new Date().toISOString() })}\n`)
  // Saved before it is printed, as the app counts on finding it there.
  const add = (type, blocks) => {
    const message = { role: type, content: blocks, ...(type === 'assistant' && { model: 'claude-sonnet-5-6' }) }
    save({ type, message })
    write({ type, message, session_id: session })
  }

  save({ type: 'user', message: { role: 'user', content } })
  write({ type: 'system', subtype: 'init', session_id: session, cwd: process.cwd(), tools: [], mcp_servers: [] })
  let last = ''
  for (const act of entry.do) {
    if (act.cue) while (!fs.existsSync(path.join(demo, 'cues', act.cue))) await pause(30)
    else if (act.pause) await pause(act.pause)
    else if (act.title) save({ type: 'ai-title', aiTitle: act.title })
    else if (act.say) add('assistant', [{ type: 'text', text: (last = act.say) }])
    else if (act.stream) {
      write({ type: 'stream_event', event: { type: 'content_block_start' } })
      for (const word of act.stream.split(/(?<= )/)) {
        write({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: word } } })
        await pause(45)
      }
    } else if (act.live) {
      const id = `toolu_${randomUUID().slice(0, 8)}`
      add('assistant', [{ type: 'tool_use', id, name: `mcp__live__${act.live}`, input: act.input }])
      await live(act.live, act.input)
      add('user', [{ type: 'tool_result', tool_use_id: id, content: 'Done' }])
    } else if (act.tool) {
      const id = `toolu_${randomUUID().slice(0, 8)}`
      const input = { ...act.input, ...(act.input.file_path && { file_path: path.join(process.cwd(), act.input.file_path) }) }
      if (act.tool === 'Write' && input.content !== undefined) fs.writeFileSync(input.file_path, input.content)
      add('assistant', [{ type: 'tool_use', id, name: act.tool, input }])
      add('user', [{ type: 'tool_result', tool_use_id: id, content: 'Done' }])
    } else if (act.result) {
      write({ type: 'result', subtype: 'success', is_error: false, session_id: session, result: last, structured_output: act.result, permission_denials: [] })
    }
  }
}
