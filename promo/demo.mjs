// The released Orkovo, run with made-up data in a folder of its own. Nothing here touches the real ~/.orkovo or the installed app.
import { execFileSync, spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'

export const VERSION = '0.47.0'
const SHA256 = '63bcd848e609a2c7b21ff9c42a59bdfb9aea150df90e99a7cd2013974d6157f6'
// A neutral place, as folder paths can show on screen.
export const DEMO = '/Users/Shared/orkovo-demo'
const PORT = 47920
const PATHS = `${path.dirname(process.execPath)}:/usr/bin:/bin:/usr/sbin:/sbin`

/** Downloads the release into `dir` and gives the folder of its server. */
export async function release(dir) {
  const answer = await fetch(`https://github.com/ChxisB/orkovo/releases/download/v${VERSION}/Orkovo-macOS.dmg`)
  if (!answer.ok) throw new Error(`Could not download Orkovo ${VERSION}: ${answer.status}`)
  const bytes = Buffer.from(await answer.arrayBuffer())
  if (createHash('sha256').update(bytes).digest('hex') !== SHA256) throw new Error('The download is not the release that is expected (sha256 differs).')
  const image = path.join(dir, 'Orkovo-macOS.dmg')
  const mount = path.join(dir, 'mnt')
  const server = path.join(dir, 'server')
  fs.mkdirSync(mount, { recursive: true })
  fs.writeFileSync(image, bytes)
  // The image shows the project's own MIT license and waits for a yes.
  execFileSync('hdiutil', ['attach', '-readonly', '-nobrowse', '-noautoopen', '-mountpoint', mount, image], { input: 'Y\n', env: { PATH: PATHS, PAGER: 'cat' }, stdio: ['pipe', 'ignore', 'ignore'] })
  try {
    fs.cpSync(path.join(mount, 'Orkovo.app/Contents/Resources/server'), server, { recursive: true, verbatimSymlinks: true })
  } finally {
    execFileSync('hdiutil', ['detach', mount], { stdio: 'ignore' })
  }
  return server
}

function makeProject(dir, files) {
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
    fs.writeFileSync(path.join(dir, name), text)
  }
  const env = { PATH: PATHS, HOME: dir, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Demo', GIT_AUTHOR_EMAIL: 'demo@example.com', GIT_COMMITTER_NAME: 'Demo', GIT_COMMITTER_EMAIL: 'demo@example.com' }
  for (const args of [['init', '-q', '-b', 'main'], ['add', '-A'], ['commit', '-qm', 'First version']]) execFileSync('git', args, { cwd: dir, env })
}

const inUse = () => new Promise((resolve) => {
  const socket = net.connect(PORT, '127.0.0.1')
  socket.on('connect', () => (socket.destroy(), resolve(true))).on('error', () => resolve(false))
})

/** A fresh Orkovo for one scene, with its projects added. */
export async function startOrkovo(server, scene) {
  if (await inUse()) throw new Error(`Something already listens on port ${PORT}.`)
  const room = path.join(DEMO, 'run')
  fs.rmSync(room, { recursive: true, force: true })
  const at = (...names) => path.join(room, ...names)
  for (const name of ['bin', 'cues', 'home', 'orkovo', 'claude', 'tmp', 'projects']) fs.mkdirSync(at(name), { recursive: true })
  fs.writeFileSync(at('script.json'), JSON.stringify(scene.ai))
  for (const name of ['fake-claude.mjs', 'fake-others.mjs', 'script.mjs']) fs.copyFileSync(new URL(name, import.meta.url), at('bin', name))
  const standIn = (name, ...program) => {
    fs.writeFileSync(at('bin', name), `#!/bin/sh\nexec ${[process.execPath, ...program].map((part) => `"${part}"`).join(' ')} "$@"\n`, { mode: 0o755 })
    return at('bin', name)
  }
  const claude = standIn('claude', at('bin', 'fake-claude.mjs'))
  // OpenAI, Google and OpenCode are there only for a scene that asks for them. The real programs are never started.
  const [codex, agy, opencode] = ['codex', 'agy', 'opencode'].map((name) => (scene.others ? standIn(name, at('bin', 'fake-others.mjs'), name) : '/usr/bin/false'))
  const key = randomBytes(32).toString('hex')
  fs.writeFileSync(at('orkovo', 'server.json'), JSON.stringify({ key }), { mode: 0o600 })

  // Only these, so nothing of the person's own setup reaches the demo.
  const env = {
    PATH: PATHS, LANG: 'en_US.UTF-8', HOME: at('home'), TMPDIR: at('tmp'), PROMO_DEMO: room,
    ORKOVO_HOME: at('orkovo'), CLAUDE_CONFIG_DIR: at('claude'), ORKOVO_PORT: String(PORT),
    ORKOVO_NO_SCAN: '1', ORKOVO_NO_BROWSER: '1', // no desktop pop-ups either
    ORKOVO_CLAUDE: claude, ORKOVO_CODEX: codex, ORKOVO_AGY: agy, ORKOVO_OPENCODE: opencode,
    PROMO_EMAILS: JSON.stringify(scene.emails ?? {}),
  }
  const log = fs.openSync(at('server.log'), 'a')
  const child = spawn(process.execPath, [path.join(server, 'index.mjs')], { cwd: room, env, detached: true, stdio: ['ignore', log, log] })
  fs.closeSync(log)
  const closed = new Promise((resolve) => child.on('close', resolve))
  // Ctrl-C does not reach its own group, so it ends with this process, also while it is still being set up.
  const end = () => { try { process.kill(-child.pid, 'SIGTERM') } catch {} }
  process.once('exit', end)
  closed.then(() => process.off('exit', end))
  const stop = async () => {
    child.kill('SIGTERM')
    // Its own group: the server and whatever it started.
    const late = setTimeout(() => process.kill(-child.pid, 'SIGKILL'), 10_000)
    await closed
    clearTimeout(late)
  }

  const base = `http://127.0.0.1:${PORT}`
  const api = async (method, route, body) => {
    const answer = await fetch(`${base}/api${route}`, { method, headers: { cookie: `orkovo_${PORT}=${key}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) })
    const text = await answer.text()
    if (!answer.ok) throw new Error(`${method} ${route}: ${text}`)
    return text && JSON.parse(text)
  }

  try {
    let ping
    for (let tries = 0; !ping; tries++) {
      if (child.exitCode !== null || tries > 200) throw new Error(`The demo server did not start:\n${fs.readFileSync(at('server.log'), 'utf8').slice(-2000)}`)
      await new Promise((resolve) => setTimeout(resolve, 100))
      ping = await fetch(`${base}/ping`).then((answer) => answer.json(), () => null)
    }
    if (ping.pid !== child.pid || ping.version !== VERSION) throw new Error(`Port ${PORT} is not this demo server (version ${ping.version}).`)
    for (const project of scene.projects) {
      makeProject(at('projects', project.name), project.files)
      await api('POST', '/projects', { path: at('projects', project.name), space: project.space })
    }
    const demo = { url: `${base}/?key=${key}`, room, api, stop, cue: (name) => fs.writeFileSync(at('cues', name), '') }
    await scene.setup?.(demo) // anything the scene wants there before the page opens
    return demo
  } catch (error) {
    await stop()
    throw error
  }
}
