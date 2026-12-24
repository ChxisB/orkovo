// Lets what the person writes in Orkovo into a chat that is open in an editor or a terminal. Claude Code has hooks for that:
// programs it runs at certain moments, listed in its settings. Orkovo's own go in and out with a switch in Orkovo.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { claudeAccounts, claudeDir } from './home.mjs'

const MARK = 'orkovo-chat'
// In quotes for every shell. And through import, so the person's chats show no errors when Orkovo's files are gone.
const SCRIPT = pathToFileURL(path.join(import.meta.dirname, 'message.mjs')).href.replaceAll("'", '%27').replaceAll('$', '%24')
const run = (what, more) => ({ type: 'command', command: `node -e "import('${SCRIPT}').catch(() => {})" ${MARK} ${what}`, ...more })
const look = run('look', { timeout: 5 })
const stay = run('stay', { async: true, asyncRewake: true, timeout: 604800, rewakeSummary: 'Message from Orkovo', rewakeMessage: 'The person wrote this in the Orkovo dashboard.' })
const HOOKS = { SessionStart: [run('hello', { timeout: 5 }), stay], UserPromptSubmit: [stay], PostToolUse: [look], Stop: [look, stay] }

const settingsFile = (account) => path.join(claudeDir(account), 'settings.json')
function read(account) {
  let text
  try {
    text = fs.readFileSync(settingsFile(account), 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return {}
    throw error
  }
  try {
    return JSON.parse(text)
  } catch {
    throw new Error(`There is a mistake in Claude Code’s settings, so Orkovo left them alone: ${settingsFile(account)}`)
  }
}
const isOurs = (hook) => Boolean(hook?.command?.includes?.(MARK))

export function joinsChats() {
  try {
    return Object.values(read().hooks ?? {}).flat().some((group) => group?.hooks?.some(isOurs))
  } catch {
    return false
  }
}

export function setJoinChats(on) {
  // All of them are read before one is written: with a mistake in one, nothing changes.
  // shortcut: a side that gets its own Claude account later has to be switched off and on again to join in. Add this to signIn when someone uses that account in an editor.
  for (const [account, settings] of claudeAccounts().map((account) => [account, read(account)])) {
    const hooks = {}
    for (const event of new Set([...Object.keys(settings.hooks ?? {}), ...(on ? Object.keys(HOOKS) : [])])) {
      const groups = (settings.hooks?.[event] ?? []).flatMap((group) => {
        if (!group?.hooks?.some(isOurs)) return [group]
        const others = group.hooks.filter((hook) => !isOurs(hook))
        return others.length ? [{ ...group, hooks: others }] : []
      })
      if (on && HOOKS[event]) groups.push({ hooks: HOOKS[event] })
      if (groups.length) hooks[event] = groups
    }
    const next = { ...settings, hooks: Object.keys(hooks).length ? hooks : undefined }
    if (JSON.stringify(next) === JSON.stringify(settings)) continue
    fs.mkdirSync(claudeDir(account), { recursive: true, mode: 0o700 })
    fs.writeFileSync(settingsFile(account), `${JSON.stringify(next, null, 2)}\n`)
  }
}
