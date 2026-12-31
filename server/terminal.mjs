// The real terminals of chats, at most one for each chat. This only keeps the programs: whether one may start, and with
// what, is decided in chats.mjs.
import fs from 'node:fs'
import { WINDOWS } from './run.mjs'

export const NO_TERMINAL = "This computer can't show a terminal."
const KEPT = 200_000 // characters of recent output, for a page that starts to watch
const MOST_WAITING = 5_000_000 // bytes typed that the program has not read yet

/** `look(terminal)` is asked every `every` milliseconds and says whether it is busy. One that is not, and that nobody
 *  watches, ends after `stays`. */
export function createTerminals({ look, stays, every = 1000, load = () => import('@lydell/node-pty') }) {
  const running = new Map() // chat id -> its terminal
  let pty // loaded when a terminal is first asked for, so the rest of Orkovo works without it
  let broken = false
  let beat

  async function ready() {
    try {
      pty ??= (await load()).default
      broken = false
    } catch (error) {
      broken = true
      console.error(new Date().toISOString(), 'A terminal can not be shown:', error.message)
      throw new Error(NO_TERMINAL)
    }
  }

  function end(id) {
    const term = running.get(id)
    if (!term) return
    if (!term.ending) {
      term.ending = true
      term.proc.kill()
      // Claude Code closes by itself on that. One that does not is ended for good. Windows has only the one way.
      if (!WINDOWS) setTimeout(() => running.get(term.id) === term && term.proc.kill('SIGKILL'), 5000).unref()
    }
    return term.ended
  }

  const tick = () => {
    for (const term of [...running.values()]) {
      if (term.ending) continue
      if (look(term) || term.watchers.size) term.alone = Date.now()
      else if (Date.now() - term.alone >= stays) end(term.id)
    }
  }

  function start(id, { command: [program, ...args], cwd, env, cols, rows, onEnd, ...about }) {
    let proc
    try {
      proc = pty.spawn(program, args, { name: 'xterm-256color', cols, rows, cwd, env })
    } catch (error) {
      console.error(new Date().toISOString(), 'A terminal did not start:', error.message)
      throw new Error('Claude Code could not be started in a terminal.')
    }
    const term = { ...about, id, cwd, proc, type: typer(proc), pid: proc.pid, output: [], size: 0, watchers: new Set(), alone: Date.now() }
    running.set(id, term)
    proc.onData((data) => {
      // In the pieces that the program wrote, so a colour code is rarely cut in two.
      term.output.push(data)
      term.size += data.length
      while (term.size > KEPT && term.output.length > 1) term.size -= term.output.shift().length
      for (const watcher of term.watchers) watcher.data(data)
    })
    term.ended = new Promise((resolve) => proc.onExit(() => {
      running.delete(term.id)
      for (const watcher of term.watchers) watcher.end()
      term.watchers.clear()
      if (!running.size) beat = clearInterval(beat)
      onEnd?.(term)
      resolve()
    }))
    beat ??= setInterval(tick, every).unref()
    return term
  }

  const live = (id) => {
    const term = running.get(id)
    if (!term || term.ending) throw new Error('That terminal has ended.')
    return term
  }
  // The program can end at any moment, and then there is nothing left to tell it.
  const tell = (does) => {
    try {
      does()
    } catch {}
  }

  // node-pty's own write spins until the program reads, which freezes all of Orkovo. So on macOS and Linux the keys wait
  // here, and go into the terminal, which does not block, as far as they fit. Windows queues them by itself.
  function typer(proc) {
    if (WINDOWS) return (text) => tell(() => proc.write(text))
    let waiting = Buffer.alloc(0)
    let retry
    let pause = 1
    const push = () => {
      retry = undefined
      try {
        // Not once it is closed, as another file may have its number by then. node-pty has no open way to ask.
        while (waiting.length && !proc._socket.destroyed) {
          waiting = waiting.subarray(fs.writeSync(proc.fd, waiting))
          pause = 1
        }
      } catch (error) {
        // Full for now. Any other error means the program has just ended.
        if (error.code === 'EAGAIN') retry = setTimeout(push, (pause = Math.min(pause * 2, 100))).unref()
        else waiting = Buffer.alloc(0)
      }
    }
    return (text) => {
      if (waiting.length > MOST_WAITING) throw new Error('Claude Code is not taking what you type.')
      // Claude Code pauses itself on Ctrl+Z, and there is no shell here to wake it, so that key is left out.
      waiting = Buffer.concat([waiting, Buffer.from(text.replaceAll('\x1a', ''))])
      if (!retry) push()
    }
  }

  return {
    ready,
    start,
    end,
    broken: () => broken,
    get: (id) => running.get(id),
    list: () => [...running.values()],
    write(id, text) {
      live(id).type(text)
    },
    resize(id, cols, rows) {
      const term = live(id)
      tell(() => term.proc.resize(cols, rows))
    },
    /** Gives the recent output at once, then each new piece. Returns how to stop, or nothing when there is no terminal. */
    watch(id, watcher) {
      const term = running.get(id)
      if (!term) return
      if (term.output.length) watcher.data(term.output.join(''))
      term.watchers.add(watcher)
      return () => term.watchers.delete(watcher)
    },
    /** The terminal went on in another chat, as after /clear. */
    move(from, to) {
      const term = running.get(from)
      running.delete(from)
      term.id = to
      running.set(to, term)
      for (const watcher of term.watchers) watcher.moved(to)
    },
    stopAll() {
      for (const id of running.keys()) end(id)
    },
  }
}
