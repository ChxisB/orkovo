// Runs after every step of a Claude that Orkovo did not start, and gives it what the person wrote on the Chats page.
import fs from 'node:fs'
import path from 'node:path'
import { WAITING, fromPerson } from './home.mjs'

// Claude started by Orkovo gets its messages directly.
if (process.env.ORKOVO_CHILD || !fs.existsSync(WAITING)) process.exit(0)
const names = fs.readdirSync(WAITING)
if (!names.length) process.exit(0)

const { session_id: id, agent_id: helper, hook_event_name: event } = JSON.parse(fs.readFileSync(0, 'utf8'))
const messages = []
// A subagent's steps count for the same chat, but the message is for the Claude that the person talks to.
if (!helper)
  for (const name of names.filter((item) => item.startsWith(`${id}.`)).sort())
    try {
      const { text } = JSON.parse(fs.readFileSync(path.join(WAITING, name), 'utf8'))
      // Two steps can end at the same moment. Only the one that removes the file hands the message over.
      fs.unlinkSync(path.join(WAITING, name))
      messages.push(`${fromPerson(id)}\n${text}`)
    } catch {}

if (messages.length) {
  const text = messages.join('\n\n')
  console.log(JSON.stringify(event === 'Stop' ? { decision: 'block', reason: text } : { hookSpecificOutput: { hookEventName: event, additionalContext: text } }))
}
