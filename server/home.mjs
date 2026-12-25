// Orkovo's own folder on this computer. Kept apart from the database, so start.mjs works on any Node version.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHmac } from 'node:crypto'

export const HOME = process.env.ORKOVO_HOME || path.join(os.homedir(), '.orkovo')
export const file = (name) => path.join(HOME, name)
/** Whether a folder is another one, or is in it. Windows writes the same folder as C:\ and as c:\, and `relative` knows that. */
export const holds = (outer, inner) => !path.relative(outer, inner).startsWith('..') && !path.isAbsolute(path.relative(outer, inner))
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

// Every project is on one of these two sides. Each side has its own settings, and can have its own Claude account.
export const SPACES = ['work', 'personal']
// Claude Code keeps all it has of an account in one folder: the sign-in, settings, skills and chats.
// An account goes by the name of its side here, and '' is the one that Claude Code uses on this computer.
const ACCOUNTS = file('accounts')
const given = process.env.CLAUDE_CONFIG_DIR ?? ''
// Started from a terminal that uses one of our accounts, the server must still know the computer's own.
const chosen = given.startsWith(ACCOUNTS + path.sep) ? '' : given
export const claudeDir = (account = '') => (account ? path.join(ACCOUNTS, account) : chosen || path.join(os.homedir(), '.claude'))
/** All accounts that have a folder. The chats in one stay readable after the person signs out of it. */
export const claudeAccounts = () => ['', ...SPACES.filter((space) => fs.existsSync(claudeDir(space)))]
/** What makes Claude Code use an account. A value of undefined takes the variable away. */
export const accountEnv = (account = '') => ({ CLAUDE_CONFIG_DIR: account ? claudeDir(account) : chosen || undefined, ...(account && { CLAUDE_CODE_OAUTH_TOKEN: undefined }) })
// Messages for chats that Orkovo did not start wait here, one file each, until message.mjs hands them over.
// It keeps a .pid file here for as long as it waits.
export const WAITING = file('waiting')
// Claude rightly distrusts a message that turns up out of nowhere. So message.mjs tells it about these at the start of a chat,
// with a code that a web page or a file cannot know. Every chat has its own.
const codeFor = (id) => createHmac('sha256', readServer().key).update(id).digest('hex').slice(0, 8)
export const fromPerson = (id) => `Message from the person, sent from the Orkovo dashboard (code ${codeFor(id)}):`
export const FROM_PERSON = /Message from the person, sent from the Orkovo dashboard \(code [0-9a-f]{8}\):\n/
