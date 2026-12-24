// Makes sure the Orkovo server is running. The desktop app runs this with --app, and reads the line with the link: see app/src/main.rs.
// With --open it opens Orkovo in the browser, for people who work on Orkovo.
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { HOME, file, makeHome, readServer } from './home.mjs'

const app = process.argv.includes('--app')
// On a line of its own, because the person's shell can print things too.
const say = (text) => console.log(app ? `\norkovo-app ${text}` : text)

const [major, minor] = process.versions.node.split('.').map(Number)
if (major < 22 || (major === 22 && minor < 13)) {
  say(`Orkovo needs Node 22.13 or newer. This computer has ${process.versions.node}.`)
  process.exit(0)
}

const { version } = JSON.parse(fs.readFileSync(new URL('package.json', import.meta.url)))

const ping = (server) =>
  new Promise((resolve) => {
    if (!server) return resolve(null)
    const request = http.get({ host: '127.0.0.1', port: server.port, path: '/ping', timeout: 1000 }, (response) => {
      let body = ''
      response.on('data', (chunk) => (body += chunk))
      response.on('end', () => {
        try {
          resolve(JSON.parse(body))
        } catch {
          resolve(null)
        }
      })
    })
    request.on('error', () => resolve(null))
    request.on('timeout', () => request.destroy())
  })

const running = async () => {
  const server = readServer()
  const answer = await ping(server)
  return answer?.app === 'orkovo' && answer.home === HOME ? { ...server, ...answer } : null
}

let server = await running()

// After an update the old server is still up. Replace it, unless it is in the middle of work.
// Only by a newer one: two copies of Orkovo on one computer would replace each other's for ever.
if (server && version.localeCompare(server.version, undefined, { numeric: true }) > 0 && !server.busy) {
  process.kill(server.pid)
  await new Promise((resolve) => setTimeout(resolve, 500))
  server = null
}

if (!server) {
  makeHome()
  const log = fs.openSync(file('server.log'), 'a', 0o600)
  // Session variables would make every Claude we start believe it is nested in this session.
  const env = { ...process.env }
  for (const key of Object.keys(env))
    if (/^CLAUDE(CODE|_PID|_EFFORT|_AGENT_SDK_VERSION|_CODE_(CHILD|SESSION|ENTRYPOINT|MESSAGING|HOST|START|SSE|EMIT|ENABLE_SDK).*)$/.test(key))
      delete env[key]
  let folder = import.meta.dirname
  if (app) {
    // The app can be closed, moved or removed while the server goes on, so the server gets files of its own.
    fs.rmSync(file('app'), { recursive: true, force: true })
    fs.cpSync(folder, file('app'), { recursive: true })
    folder = file('app')
    // On Linux the app is an AppImage: a disk that is only there while the app is open. Claude must not look for programs on it.
    const { APPDIR } = env
    for (const key of APPDIR ? Object.keys(env) : []) {
      env[key] = env[key].split(':').filter((part) => !part.startsWith(APPDIR)).join(':')
      if (!env[key]) delete env[key]
    }
  }
  spawn(process.execPath, [path.join(folder, 'index.mjs')], {
    detached: true,
    stdio: ['ignore', log, log],
    cwd: HOME,
    env,
    windowsHide: true,
  }).unref()
  for (let i = 0; i < 40 && !server; i++) {
    await new Promise((resolve) => setTimeout(resolve, 100))
    server = await running()
  }
}

const url = server && `http://127.0.0.1:${server.port}`
const link = server && `${url}/?key=${server.key}${app ? '&app' : ''}`
const failed = `Orkovo did not start. The reason is in ${file('server.log')}`

if (app) say(link ?? failed)
else if (process.argv.includes('--open')) {
  if (!server) {
    say(failed)
    process.exit(1)
  }
  const windows = process.platform === 'win32' || process.env.WSL_DISTRO_NAME // Linux inside Windows, where the browser is Windows' own
  const [command, ...args] = process.platform === 'darwin' ? ['open', link] : windows ? ['cmd.exe', '/c', 'start', '', link] : ['xdg-open', link]
  const opened = process.env.ORKOVO_NO_BROWSER || (await new Promise((resolve) => {
    const timer = setTimeout(resolve, 3000, true) // some of them stay for as long as the browser is open
    const tell = (well) => (clearTimeout(timer), resolve(well))
    spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => tell(false)).on('exit', (code) => tell(code === 0)).unref()
  }))
  say(opened ? `Orkovo is open at ${url}` : `Orkovo is running, but no browser could be opened from here. Open this link once in a browser on this computer: ${link}`)
}
