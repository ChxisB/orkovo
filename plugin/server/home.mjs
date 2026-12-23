// Orkovo's own folder on this computer. Kept apart from the database, so start.mjs works on any Node version.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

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
