// Starts other programs. On Windows each of them would open a black window of its own, unless it is told not to.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { AsyncLocalStorage } from 'node:async_hooks'
import { execFile, spawn } from 'node:child_process'
import { subscribe } from 'node:diagnostics_channel'
import { promisify } from 'node:util'

export const WINDOWS = process.platform === 'win32'
const start = promisify(execFile)
// `async`, because Node throws at once for some programs that can't start, such as a broken .exe on Windows.
export const run = async (program, args, options) => start(program, args, { windowsHide: true, ...options })

/** Who the programs that start now work for, so that use.mjs can count their CPU and GPU: working.run(forTask(task), …). */
export const working = new AsyncLocalStorage()
export const forTask = (task) => ({ kind: 'task', id: task.id, title: task.title, projectId: task.projectId })
export const workers = new Map() // pid -> who a running program works for
// Node tells here of every program that starts, wherever that is. Its pid is only there a moment later.
subscribe('child_process', ({ process: child }) => {
  const owner = working.getStore()
  if (!owner) return
  queueMicrotask(() => {
    if (!child.pid) return
    workers.set(child.pid, owner)
    child.once('exit', () => workers.delete(child.pid))
  })
})

// Windows PowerShell is part of Windows. Texts go in `env`, so they can't be run as script.
export const powershell = (script, { args = [], env, ...options } = {}) =>
  run('powershell.exe', ['-NoProfile', ...args, '-Command', script.trim().replace(/\s*\n\s*/g, '; ')], { env: { ...process.env, ...env }, ...options })

/** Where a program is. A program that was installed after Orkovo started may not be on its PATH yet, so the usual places count too. */
export function findProgram(name, windows = WINDOWS) {
  const home = os.homedir()
  const { PATH = '', APPDATA = path.join(home, 'AppData/Roaming'), LOCALAPPDATA = path.join(home, 'AppData/Local'), ProgramFiles = 'C:/Program Files' } = process.env
  const usual = windows
    ? [path.join(APPDATA, 'npm'), path.join(LOCALAPPDATA, 'Microsoft/WinGet/Links'), path.join(ProgramFiles, 'WinGet/Links')]
    : [path.join(home, '.npm-global/bin'), '/opt/homebrew/bin', '/usr/local/bin']
  // Windows allows quotes around a folder in PATH.
  const listed = PATH.split(path.delimiter).map((place) => (windows ? place.replaceAll('"', '') : place))
  const places = [...listed, path.dirname(process.execPath), path.join(home, '.local/bin'), path.join(home, '.opencode/bin'), ...usual]
    // An older Claude Desktop puts a Claude.exe in WindowsApps, which opens that app.
    .filter((place) => path.isAbsolute(place) && !(windows && name === 'claude' && /[\\/]WindowsApps[\\/]?$/i.test(place)))
  // With npm on Windows a program is a .cmd file. One that does not show what is behind it can't be started.
  for (const end of windows ? ['.exe', '.cmd'] : [''])
    for (const file of places.map((place) => path.join(place, name + end))) if (fs.existsSync(file) && (end !== '.cmd' || behind(file)[0] !== file)) return file
  // Windows would look a bare name up by itself, also in WindowsApps. A full path with nothing there counts as not found.
  return windows ? path.join(home, '.local/bin', `${name}.exe`) : name
}

/** npm on Windows makes a .cmd file of a program, which only runs in a shell. This gives what is behind it, so nothing has to go through one. */
export function behind(file) {
  if (!/\.cmd$/i.test(file)) return [file]
  let text
  try {
    text = fs.readFileSync(file, 'utf8')
  } catch {
    return [file] // Windows may not let Orkovo open it, so it counts as one that can't be understood
  }
  const [, target] = /"%dp0%\\([^"]+\.(?:[cm]?js|exe))"\s+%\*/i.exec(text) ?? []
  if (!target) return [file]
  const real = path.join(path.dirname(file), ...target.split('\\'))
  return /\.exe$/i.test(real) ? [real] : [process.execPath, real]
}

/** A check that takes a second or two: an old answer is given at once, while a new one is fetched for the next time. */
export function remembered(check) {
  const known = new Map() // account -> what the last check found
  const checking = new Map()
  async function look(account) {
    const value = await check(account)
    known.set(account, { at: Date.now(), value })
    return value
  }
  async function get(account = '', fresh = false) {
    const last = known.get(account)
    if (last && !fresh && Date.now() - last.at < 5 * 60_000) return last.value
    if (!checking.has(account)) checking.set(account, look(account).finally(() => checking.delete(account)))
    return last && !fresh ? last.value : checking.get(account)
  }
  get.forget = (account) => known.delete(account)
  return get
}

/** Opens a web address in the person's own browser. */
export function openBrowser(url) {
  if (process.env.ORKOVO_NO_BROWSER) return
  const windows = WINDOWS || process.env.WSL_DISTRO_NAME // Linux inside Windows, where the browser is Windows' own
  const [program, ...args] = process.platform === 'darwin' ? ['open', url] : windows ? ['rundll32.exe', 'url.dll,FileProtocolHandler', url] : ['xdg-open', url]
  spawn(program, args, { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref()
}

// Only files that a program shows. One that runs when it is opened, such as a script, stays closed.
const SAFE = /\.(md|markdown|txt|csv|rtf|pdf|docx?|xlsx?|pptx?|odt|ods|odp|png|jpe?g|webp)$/i
export const canOpen = (file) => SAFE.test(file)
/** Opens a file in the program that this computer uses for it. */
export function openFile(file) {
  if (!SAFE.test(file)) throw new Error('Orkovo does not open this kind of file. You find it in the project folder.')
  openBrowser(file)
}

/** Ends a program with everything it started. Except on Windows, it must have been started with `detached`. */
export function endAll({ pid }) {
  if (!pid) return
  if (WINDOWS) return void spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', detached: true, windowsHide: true }).on('error', () => {})
  try {
    process.kill(-pid, 'SIGTERM')
  } catch {}
}
