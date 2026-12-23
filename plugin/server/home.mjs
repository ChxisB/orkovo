// Orkovo's own folder on this computer. Kept apart from the database, so start.mjs works on any Node version.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHmac } from 'node:crypto'

export const HOME = process.env.ORKOVO_HOME || path.join(os.homedir(), '.orkovo')
export const file = (name) => path.join(HOME, name)
export const makeHome = () => fs.mkdirSync(HOME, { recursive: true, mode: 0o700 })

// Where the running server can be found: its port, key and process.
export function readServer() {
  try {
    return JSON.parse(fs.readFileSync(file('server.json'), 'utf8'))
  } catch {
    return null
  }
}
export const saveServer = (value) => fs.writeFileSync(file('server.json'), JSON.stringify(value), { mode: 0o600 })

// Messages for chats that Orkovo did not start wait here until Claude's next step, one file each. message.mjs hands them over.
export const WAITING = file('waiting')
// Claude rightly distrusts a message that turns up between its steps. So start.mjs tells it about these at the start of a chat,
// with a code that a web page or a file cannot know. Every chat has its own.
const codeFor = (id) => createHmac('sha256', readServer().key).update(id).digest('hex').slice(0, 8)
export const fromPerson = (id) => `Message from the person, sent from the Orkovo dashboard (code ${codeFor(id)}):`
export const FROM_PERSON = /Message from the person, sent from the Orkovo dashboard \(code [0-9a-f]{8}\):\n/
