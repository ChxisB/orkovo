// This computer: free memory and disk, notifications, and Obsidian if it is installed.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { file } from './home.mjs'
import { powershell, run } from './run.mjs'

// Each answer is kept for a while, because the page asks far more often than these change.
const keep = (seconds, read) => {
  let at = 0
  let value
  return () => {
    if (Date.now() - at > seconds * 1000) [at, value] = [Date.now(), read()]
    return value
  }
}

const worktreeSize = keep(300, async () => {
  const { stdout } = await run('du', ['-sk', file('worktrees')]).catch(() => ({ stdout: '0' }))
  return parseInt(stdout) * 1024
})

export const machine = keep(5, async () => {
  const disk = fs.statfsSync(os.homedir())
  let free = os.freemem() / os.totalmem()
  if (process.platform === 'darwin') {
    // os.freemem ignores memory macOS can hand back at once, so it always looks almost full.
    const { stdout } = await run('memory_pressure', ['-Q']).catch(() => ({ stdout: '' }))
    const percent = stdout.match(/free percentage: (\d+)%/)?.[1]
    if (percent) free = Number(percent) / 100
  }
  return {
    memory: { total: os.totalmem(), free: Math.round(os.totalmem() * free) },
    disk: { total: disk.blocks * disk.bsize, free: disk.bavail * disk.bsize },
    // One Claude takes about 1 GB. Two are left for everything else on the computer.
    room: Math.max(0, Math.floor((os.totalmem() * free) / 1e9) - 2),
    worktrees: await worktreeSize(),
  }
})

// The title and text are always passed apart from the script, so they can't be run as one.
const NOTIFY = {
  darwin: (title, text) =>
    run('osascript', [...['on run argv', 'display notification (item 2 of argv) with title (item 1 of argv)', 'end run'].flatMap((line) => ['-e', line]), title, text]),
  linux: (title, text) => run('notify-send', ['--app-name=Orkovo', '--', title, text]),
  // Windows only shows notifications of apps it knows, so this one goes out under the name of PowerShell.
  win32: (title, text) =>
    powershell(`
      $from = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
      $toast = $from::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)
      $lines = $toast.GetElementsByTagName('text')
      $null = $lines.Item(0).AppendChild($toast.CreateTextNode($env:ORKOVO_TITLE))
      $null = $lines.Item(1).AppendChild($toast.CreateTextNode($env:ORKOVO_TEXT))
      $from::CreateToastNotifier('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe').Show([Windows.UI.Notifications.ToastNotification]::new($toast))
    `, { env: { ORKOVO_TITLE: title, ORKOVO_TEXT: text } }),
}
export function notify(title, text) {
  if (!process.env.ORKOVO_NO_BROWSER) NOTIFY[process.platform]?.(title, text).catch(() => {})
}

const OBSIDIAN = {
  darwin: 'Library/Application Support/obsidian/obsidian.json',
  win32: 'AppData/Roaming/obsidian/obsidian.json',
  linux: '.config/obsidian/obsidian.json',
}
export function obsidianVaults() {
  try {
    const { vaults } = JSON.parse(fs.readFileSync(path.join(os.homedir(), OBSIDIAN[process.platform]), 'utf8'))
    return Object.values(vaults).map((vault) => vault.path).filter((dir) => fs.existsSync(dir))
  } catch {
    return []
  }
}

// Folders in the vault, to choose from. Hidden ones hold Obsidian's own settings.
export function noteFolders(vault, inside = '', depth = 3) {
  if (!vault || !depth) return []
  try {
    return fs.readdirSync(path.join(vault, inside), { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .flatMap((entry) => [path.join(inside, entry.name), ...noteFolders(vault, path.join(inside, entry.name), depth - 1)])
      .slice(0, 300)
  } catch {
    return []
  }
}

// The project's folder in the vault, or '' when there is none. A link that leads out of the vault does not count.
export function notesFolder({ on, vault }, project) {
  if (!on || !vault || !project.notes) return ''
  try {
    const target = fs.realpathSync(path.join(vault, project.notes))
    return target.startsWith(fs.realpathSync(vault) + path.sep) ? target : ''
  } catch {
    return ''
  }
}

export function listNotes(folder) {
  if (!folder) return []
  return fs.readdirSync(folder)
    .filter((name) => name.endsWith('.md'))
    .map((name) => ({ name: name.slice(0, -3), updatedAt: fs.statSync(path.join(folder, name)).mtime.toISOString() }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 8)
}

export function savePlanNote(vault, project, task) {
  const safe = (text) => text.replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/^\.+/, '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Untitled'
  const folder = path.join(vault, 'Orkovo', safe(project.name))
  fs.mkdirSync(folder, { recursive: true })
  const target = path.join(folder, `${safe(task.title)} (${task.id}).md`)
  const tags = project.tags.map((tag) => `  - ${tag.replace(/[^\p{L}\p{N}]+/gu, '-')}`)
  const front = ['---', `project: ${JSON.stringify(project.name)}`, `created: ${new Date().toISOString().slice(0, 10)}`]
  if (tags.length) front.push('tags:', ...tags)
  const done = task.status === 'done' ? task.runs.filter((item) => item.summary).map((item) => `- **${item.title}**: ${item.summary}`) : []
  const report = done.length ? `\n## What was done\n\n${done.join('\n')}\n` : ''
  fs.writeFileSync(target, `${front.join('\n')}\n---\n\n${task.plan}\n${report}`)
  return target
}
