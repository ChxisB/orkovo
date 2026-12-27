// What Claude Code is set to in an account. A side with an account of its own has its own folder, which starts empty:
// what the person set up for Claude Code on this computer does not count there until they copy it.
import fs from 'node:fs'
import path from 'node:path'
import { claudeDir } from './home.mjs'
import { isOurs, read, save } from './hooks.mjs'
import { WINDOWS } from './run.mjs'

// Claude Code sums up a long chat by itself, unless its setting or one of these variables says no.
const STOPS = ['DISABLE_AUTO_COMPACT', 'DISABLE_COMPACT']
const saysYes = (value) => /^(1|true|yes|on)$/i.test(String(value ?? '').trim())

/** Whether Claude sums up long chats in an account, and the variable that stops it, if one does. */
export function compactingOf(account) {
  const settings = read(account)
  // A variable in the settings wins over one of the computer, as in Claude Code.
  const env = { ...process.env, ...settings.env }
  const by = STOPS.find((name) => saysYes(env[name])) ?? ''
  return { on: settings.autoCompactEnabled !== false && !by, by }
}

// On is what Claude Code does anyway, so in the computer's own folder the setting then goes. A side with a folder of
// its own keeps the choice, or copying the setup would fill it in again.
export const setCompacting = (account, on) => save(account, { ...read(account), autoCompactEnabled: on && !account ? undefined : on })

// What a person adds to Claude Code as files, next to CLAUDE.md. Sign-ins and chats are not among them.
const FOLDERS = ['rules', 'skills', 'commands', 'agents', 'output-styles', 'workflows']
// Settings that stay behind: they can hold keys, belong to a sign-in, connect to something, or need an install first.
const STAYS = [
  'env', 'apiKeyHelper', 'customHeadersHelper', 'awsAuthRefresh', 'awsCredentialExport', 'gcpAuthRefresh', 'otelHeadersHelper',
  'forceLoginMethod', 'forceLoginOrgUUID', 'forceLoginGatewayUrl', 'modelOverrides', 'attributionProject', 'remote',
  'enabledPlugins', 'extraKnownMarketplaces', 'pluginConfigs', 'prependPlugins', 'appendPlugins',
  'enableAllProjectMcpServers', 'enabledMcpjsonServers', 'sshConfigs', 'sshHostCommands',
]
// Two things among the skills stay behind too: what Claude Code downloads for a claude.ai sign-in, and a plugin.
const staysBehind = (at) => /^skills\/synced$/i.test(at) || fs.existsSync(path.join(claudeDir(), at, '.claude-plugin', 'plugin.json'))

const namesIn = (dir) => {
  try {
    return fs.readdirSync(dir).filter((name) => !name.startsWith('.'))
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) return []
    throw error
  }
}
// Also a link that leads nowhere is something of the person's, which is not written over.
const taken = (at) => {
  try {
    return Boolean(fs.lstatSync(at))
  } catch (error) {
    return error.code !== 'ENOENT'
  }
}
function missingFiles(account) {
  const theirs = ['CLAUDE.md', ...FOLDERS.flatMap((folder) => namesIn(path.join(claudeDir(), folder)).map((name) => `${folder}/${name}`))]
  // With existsSync, a link of theirs that leads nowhere is left out: there is nothing to copy.
  return theirs.filter((at) => !staysBehind(at) && fs.existsSync(path.join(claudeDir(), at)) && !taken(path.join(claudeDir(account), at)))
}

// Orkovo's own hooks are in every account that it lets into chats. They don't count as the person's.
const hasHooks = (settings) => Object.values(settings.hooks ?? {}).flat().some((group) => group?.hooks?.some((hook) => !isOurs(hook)))

function missingSettings(account) {
  const mine = read(account)
  const theirs = read()
  return Object.fromEntries(Object.entries(theirs).filter(([key]) => !STAYS.includes(key) && (key === 'hooks' ? hasHooks(theirs) && !hasHooks(mine) : !Object.hasOwn(mine, key))))
}

/** What the computer's own Claude Code folder has and an account does not: files such as `skills/pdf`, settings such as `settings/model`. */
export function missingFrom(account) {
  if (!account) return []
  return [...missingFiles(account), ...Object.keys(missingSettings(account)).map((key) => `settings/${key}`)]
}

// A link stays a link to the real place, as that is how many skills are installed. On Windows a link needs extra rights.
function copy(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 })
  const real = fs.realpathSync(from)
  if (fs.lstatSync(from).isSymbolicLink() && !WINDOWS) fs.symlinkSync(real, to)
  else fs.cpSync(real, to, { recursive: true, dereference: WINDOWS })
}

/** Copies what is missing, and writes over nothing. */
export function copySetup(account) {
  if (!account) throw new Error('This side uses your own Claude Code folder, so there is nothing to copy.')
  // Read first: with a mistake in a settings file, nothing is copied.
  const settings = missingSettings(account)
  for (const at of missingFiles(account)) copy(path.join(claudeDir(), at), path.join(claudeDir(account), at))
  save(account, { ...read(account), ...settings })
}
