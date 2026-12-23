// Starts other programs. On Windows each of them would open a black window of its own, unless it is told not to.
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'

export const WINDOWS = process.platform === 'win32'
const start = promisify(execFile)
export const run = (program, args, options) => start(program, args, { windowsHide: true, ...options })

// Windows PowerShell is part of Windows. Texts go in `env`, so they can't be run as script.
export const powershell = (script, { args = [], env, ...options } = {}) =>
  run('powershell.exe', ['-NoProfile', ...args, '-Command', script.trim().replace(/\s*\n\s*/g, '; ')], { env: { ...process.env, ...env }, ...options })

/** Ends a program with everything it started. Except on Windows, it must have been started with `detached`. */
export function endAll({ pid }) {
  if (!pid) return
  if (WINDOWS) return void spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', detached: true, windowsHide: true }).on('error', () => {})
  try {
    process.kill(-pid, 'SIGTERM')
  } catch {}
}
