// What Claude, OpenAI, Google and OpenCode have in common: how an account is looked up, and how what they do is written down.
import fs from 'node:fs'
import path from 'node:path'
import { describe } from './claude.mjs'
import { file } from './home.mjs'

/** The chats that Orkovo writes down itself, one folder for each project. */
export const CHATS = file('chats')
export const chatFile = (project, id) => path.join(CHATS, project, `${id}.jsonl`)

/**
 * Claude Code saves its own chats. For the others Orkovo does it, line by line in the same form, so that every chat is read the same way.
 * `target` can come later: what a program calls its chat is only known when it has started.
 */
export function writer({ cwd, onActivity, onToolResult }) {
  let target = ''
  const line = (type, content, more) => {
    if (target) fs.appendFileSync(target, JSON.stringify({ type, timestamp: new Date().toISOString(), cwd, message: { role: type, content }, ...more }) + '\n', { mode: 0o600 })
  }
  return {
    open(place) {
      if (!place) return
      fs.mkdirSync(path.dirname(place), { recursive: true, mode: 0o700 })
      target = place
    },
    me: (text) => line('user', text),
    says(text) {
      if (!text.trim()) return
      line('assistant', [{ type: 'text', text }])
      onActivity?.(text.trim().split('\n')[0].slice(0, 300), text)
    },
    uses(id, name, input) {
      line('assistant', [{ type: 'tool_use', id, name, input }])
      onActivity?.(describe(name, input))
    },
    got(id, content, { name = '', input = {}, failed, result } = {}) {
      line('user', [{ type: 'tool_result', tool_use_id: id, content, ...(failed && { is_error: true }) }], result && { toolUseResult: result })
      onToolResult?.(typeof content === 'string' ? content : content.map((part) => part.text ?? '').join('\n'), input, name)
    },
    gives: (output) => line('assistant', [{ type: 'tool_use', id: 'result', name: 'StructuredOutput', input: output }]),
    stopped: () => line('user', '[Request interrupted by user]'),
    wrong: (text) => line('assistant', [{ type: 'text', text }], { isApiErrorMessage: true }),
    summedUp: () => line('system', '', { subtype: 'compact_boundary' }),
  }
}
