// Cleaning up storage. Orkovo measures, Claude says what can go, and the person picks.
// Nothing is deleted here: what is picked goes to the Trash. Works the same on macOS, Windows and Linux.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { HOME } from './home.mjs'
import { WINDOWS, powershell, run } from './run.mjs'
import { line } from './store.mjs'
import { git } from './project.mjs'
import { sortFiles } from './reading.mjs'

const BIG = 200 // MB: anything smaller is not worth a row
const MOST = 400 // folders shown to Claude

// Never measured, so never offered: what belongs to other apps, and what nobody can make again.
const KEEP = [
  '.Trash', '.claude', '.ssh', '.gnupg', '.mozilla', '.thunderbird', '.var', 'snap',
  ...['Containers', 'Group Containers', 'Mobile Documents', 'CloudStorage', 'Mail', 'Messages', 'Safari', 'Keychains', 'Calendars', 'Photos'].map((name) => `Library/${name}`),
  ...['Trash', 'containers', 'docker', 'evolution', 'keyrings'].map((name) => `.local/share/${name}`),
  ...['Local/Docker', 'Local/Microsoft', 'Local/Packages', 'Local/wsl', 'Roaming/Microsoft'].map((name) => `AppData/${name}`),
].map(path.normalize)
// What goes from these also goes from the person's other computers.
const SYNCED = /^(OneDrive|Dropbox|Google Drive|iCloud)/i
// What is in these can go, but never the whole folder.
const MAIN = ['Library/Application Support', '.local/bin', '.local/lib', '.local/share', '.local/state', 'AppData/Local', 'AppData/LocalLow', 'AppData/Roaming', 'AppData/Local/Temp'].map(path.normalize)
const guarded = (home, file) => {
  const inside = path.relative(home, file)
  return KEEP.includes(inside) || SYNCED.test(inside) || file.endsWith('.photoslibrary')
}
const homeFolder = () => fs.realpathSync(os.homedir())
const holds = (folder, file) => file === folder || file.startsWith(folder + path.sep)

const AT_ONCE = 4 // more is hardly faster, and slows down everything else
let free = AT_ONCE
const waiting = []
async function inTurn(job) {
  if (free) free--
  else await new Promise((go) => waiting.push(go))
  try {
    return await job()
  } finally {
    waiting.length ? waiting.shift()() : free++
  }
}

/**
 * Every folder and file above `big` MB in `home`, as a Map of path to bytes.
 * One program for a whole home folder takes minutes, so the top folders are split up and measured side by side.
 */
export async function measure(home, { big = BIG, split = 2, onSize = () => {} } = {}) {
  const found = new Map()
  const { dev } = fs.lstatSync(home)
  const du = (files) =>
    inTurn(async () => {
      const { stdout } = await run(process.execPath, [path.join(import.meta.dirname, 'du.mjs'), String(big), ...files], { maxBuffer: 50e6 })
      const lines = stdout.trimEnd().split('\n').map((line) => line.split(/\t(.*)/s))
      const total = Number(lines.pop()[0]) * 1024 || 0
      for (const [size, file] of lines) if (file) found.set(file, Number(size) * 1024)
      onSize(total)
      return total
    })
  const look = async (dir, deep) => {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => [])
    const [inside, whole] = [[], []]
    let loose = 0
    for (const entry of entries) {
      const file = path.join(dir, entry.name)
      if (entry.isSymbolicLink() || guarded(home, file)) continue
      const stat = await fs.promises.lstat(file).catch(() => null)
      // Another disk or a network folder that is mounted here takes no room on this one.
      if (!stat || (!WINDOWS && stat.dev !== dev)) continue
      if (entry.isDirectory()) (deep && entry.name !== 'node_modules' && entry.name !== '.git' ? inside : whole).push(file)
      else {
        // Not with a program: a folder can hold thousands of files, and starting it that often takes longer than measuring.
        loose += stat.blocks * 512
        if (stat.blocks * 512 > big * 1024 * 1024) found.set(file, stat.blocks * 512)
      }
    }
    onSize(loose)
    const parts = []
    for (let at = 0; at < whole.length; at += 20) parts.push(du(whole.slice(at, at + 20)))
    const size = (await Promise.all([...parts, ...inside.map((file) => look(file, deep - 1))])).reduce((sum, part) => sum + part, loose)
    if (size > big * 1024 * 1024) found.set(dir, size)
    return size
  }
  await look(home, split)
  return found
}

/** Whether something may go to the Trash at all, whatever Claude or the page says. `projects` have `path` and `busy`. */
export async function removable(file, projects) {
  const home = homeFolder()
  const parts = path.relative(home, file).split(path.sep)
  // Not outside the home folder, and not one of the main folders in it.
  if (!holds(home, file) || parts.length < 2 || parts.includes('.git')) return false
  if (MAIN.includes(path.join(...parts)) || SYNCED.test(parts[0])) return false
  if (parts.some((part) => part.endsWith('.photoslibrary'))) return false
  if ([HOME, ...KEEP.map((name) => path.join(home, name))].some((kept) => holds(kept, file) || holds(file, kept))) return false
  if (projects.some((project) => holds(file, project.path) || (project.busy && holds(project.path, file)))) return false
  try {
    if (fs.realpathSync(file) !== file || fs.existsSync(path.join(file, '.git'))) return false
  } catch {
    return false
  }
  // Inside a repository only what git ignores can go, because the rest is someone's work.
  const repo = await git(path.dirname(file), 'rev-parse', '--show-toplevel').catch(() => '')
  return !repo || path.resolve(repo) === home || git(path.dirname(file), 'check-ignore', '-q', '--', file).then(() => true, () => false)
}

const text = { type: 'string' }
const SCHEMA = {
  type: 'object',
  properties: {
    rows: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          number: { type: 'integer', description: 'Its number in the list.' },
          name: { ...text, description: 'What it is, in a few plain words that anyone understands, such as "Old Xcode build files".' },
          after: { ...text, description: 'What happens once it is gone, in one short, plain sentence.' },
          sure: { type: 'boolean', description: 'True only if a program makes or downloads it again by itself, without the person doing anything. False for everything else, such as a file they downloaded or the packages of a project.' },
        },
        required: ['number', 'name', 'after', 'sure'],
      },
    },
  },
  required: ['rows'],
}
const JOB = `The storage of this computer, which runs ${{ darwin: 'macOS', win32: 'Windows' }[process.platform] ?? 'Linux'}, is filling up. The list holds its biggest folders and files, each with a number, its size and the day it last changed. Say which of them can go.
- Choose by number, and only what is worth removing: at most 30, the biggest first.
- Good to remove: caches, downloaded packages, build results, logs, old installers, old versions of tools, and simulators or AI models that have not changed for a long time.
- Never choose someone's own work, code, documents, photos, databases, virtual machines with data in them, the settings or data of an app, or anything you do not recognise.
- Folders on the list can hold each other. Choose the smallest one that covers what can go, and never both.`

// Kept in memory only: sizes are out of date by the next start.
let now = { at: 0, status: 'idle', measured: 0, rows: [], inTrash: 0, removed: 0, error: '' }
export const storage = () => now

// Follows the Trash standard of FreeDesktop.org, so every Linux desktop shows what is in there and can put it back.
export function trashOnLinux(file) {
  const trash = path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local/share'), 'Trash')
  for (const name of ['files', 'info']) fs.mkdirSync(path.join(trash, name), { recursive: true, mode: 0o700 })
  const about = `[Trash Info]\nPath=${file.split('/').map(encodeURIComponent).join('/')}\nDeletionDate=${new Date().toLocaleString('sv').replace(' ', 'T')}\n`
  for (let at = 1; ; at++) {
    const name = path.basename(file) + (at > 1 ? `.${at}` : '')
    const [place, info] = [path.join(trash, 'files', name), path.join(trash, 'info', `${name}.trashinfo`)]
    if (fs.existsSync(place) || fs.existsSync(info)) continue
    fs.writeFileSync(info, about, { flag: 'wx', mode: 0o600 })
    try {
      return fs.renameSync(file, place)
    } catch (error) {
      fs.rmSync(info)
      throw error
    }
  }
}

const TRASH = {
  // shortcut: macOS 15 or newer has this program. For older ones the Finder can do it, but then macOS asks for permission.
  darwin: { name: fs.existsSync('/usr/bin/trash') ? 'Trash' : '', move: (file) => run('/usr/bin/trash', [file]), open: () => run('open', [path.join(homeFolder(), '.Trash')]) },
  // AllDialogs, because without its windows Windows deletes for good what is too big for the Recycle Bin. Now it asks first, and No keeps it.
  // Not with windowsHide, because that would hide the question too.
  win32: {
    name: 'Recycle Bin',
    move: (file) =>
      powershell(`
        $ErrorActionPreference = 'Stop'
        Add-Type -AssemblyName Microsoft.VisualBasic
        [Microsoft.VisualBasic.FileIO.FileSystem]::${fs.statSync(file).isDirectory() ? 'DeleteDirectory' : 'DeleteFile'}($env:ORKOVO_FILE, 'AllDialogs', 'SendToRecycleBin', 'ThrowException')
      `, { env: { ORKOVO_FILE: file }, args: ['-STA', '-WindowStyle', 'Hidden'], windowsHide: false }),
    open: () => run('explorer.exe', ['shell:RecycleBinFolder'], { windowsHide: false }).catch(() => {}), // ends with an error code when it worked too
  },
  // Not for Linux inside Windows (WSL): it has a disk of its own, so nothing would come free on the real one.
  linux: { name: process.env.WSL_DISTRO_NAME ? '' : 'Trash', move: trashOnLinux, open: () => run('xdg-open', ['trash:///']) },
}[process.platform] ?? { name: '' }
if (process.env.ORKOVO_TRASH) TRASH.move = (file) => run(process.env.ORKOVO_TRASH, [file])

/** What this computer calls it, or '' when Orkovo can't move anything there. */
export const trashName = () => TRASH.name

/** Starts looking, and returns at once. `trees` are the worktrees of finished tasks: { id, title, path }. */
export function lookForSpace({ projects, trees, changed, big }) {
  if (['measuring', 'sorting'].includes(now.status)) return
  if (!trashName()) throw new Error('Cleaning up does not work on this computer. A Mac needs macOS 15 or newer.')
  const mine = (now = { at: Date.now(), status: 'measuring', measured: 0, rows: [], inTrash: 0, removed: 0, error: '' })
  find(mine, { projects, trees, changed, big })
    .catch((error) => (console.error(new Date().toISOString(), error.message), Object.assign(mine, { status: 'idle', error: error.message })))
    .finally(changed)
}

async function find(mine, { projects, trees, changed, big }) {
  const home = homeFolder()
  const found = await measure(home, {
    big,
    onSize: (size) => {
      const before = Math.floor(mine.measured / 5e9)
      mine.measured += size
      if (Math.floor(mine.measured / 5e9) > before) changed()
    },
  })
  const allowed = await Promise.all([...found].map(async ([file, size]) => ((await inTurn(() => removable(file, projects))) ? { path: file, size } : null)))
  const list = allowed.filter(Boolean).sort((a, b) => b.size - a.size).slice(0, MOST)
  mine.status = 'sorting'
  changed()

  let rows = []
  if (list.length) {
    const shown = list.map((item, at) => {
      const day = fs.lstatSync(item.path, { throwIfNoEntry: false })?.mtime.toISOString().slice(0, 10)
      return `${at + 1}. ${(item.size / 1e9).toFixed(1)} GB, changed ${day ?? 'unknown'}: ${path.join('~', path.relative(home, item.path))}`
    })
    const answer = await sortFiles([{ name: 'Biggest folders and files', text: shown.join('\n') }], JOB, SCHEMA)
    // Claude answers with numbers, so it cannot name anything that was not measured and allowed here.
    const chosen = new Map(answer.rows.filter((row) => list[row.number - 1]).map((row) => [row.number, row]))
    rows = [...chosen.values()].map((row) => ({ ...list[row.number - 1], name: line(row.name, 120), after: line(row.after, 300), sure: row.sure === true }))
    // Of two that hold each other, the smaller one is the safer one.
    rows = rows.filter((row) => !rows.some((other) => other !== row && holds(row.path, other.path)))
  }
  for (const { id, title, path: file } of trees)
    if (found.has(file)) rows.push({ path: file, size: found.get(file), name: `Worktree of “${title}”`, after: 'The task is finished. Its branch stays.', sure: true, task: id })
  mine.rows = rows.sort((a, b) => b.sure - a.sure || b.size - a.size).map((row, id) => ({ id, ...row, place: path.join('~', path.relative(home, row.path)) }))
  mine.status = 'ready'
}

/** Moves the rows someone picked to the Trash. A worktree is removed by git, which keeps one that holds unsaved work. */
export async function clearRows(ids, { projects, removeWorktree }) {
  const mine = now
  if (mine.status !== 'ready' || !Array.isArray(ids)) throw new Error('Have Claude look again first.')
  let kept = 0
  for (const row of mine.rows.filter(({ id }) => ids.includes(id))) {
    try {
      if (row.task) await removeWorktree(row.task)
      // Looked at again, because a task may have started or a folder may have changed since.
      else if (await removable(row.path, projects())) await TRASH.move(row.path)
      else throw new Error('It has moved or is in use now, so it was kept.')
      mine[row.task ? 'removed' : 'inTrash'] += row.size
      mine.rows = mine.rows.filter((item) => item !== row)
    } catch (error) {
      kept++
      row.problem = error.code === undefined ? error.message : 'This one could not be moved, so it is still there.'
    }
  }
  return { kept }
}

export const openTrash = () =>
  TRASH.open().catch(() => {
    throw new Error(`The ${trashName()} could not be opened from here. Open it yourself.`)
  })
