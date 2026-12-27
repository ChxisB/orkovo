// Test phones for the live view: an Android emulator and an iPhone simulator that belong to Orkovo alone, without a window.
// The phones a person made for themselves are never touched. Both come with tools that have to be on this computer already.
import fs from 'node:fs'
import http2 from 'node:http2'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { setTimeout as sleep } from 'node:timers/promises'
import { spawn } from 'node:child_process'
import { file } from './home.mjs'
import { WINDOWS, endAll, run } from './run.mjs'

const MAC = process.platform === 'darwin'
const exe = (name) => (WINDOWS ? `${name}.exe` : name)
const list = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir) : [])
const newest = (names) => names.toSorted((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1)
const tidy = (text, most = 160) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, most)

/** What both phones do with a finger. `touch(at, 'down' | 'move' | 'up')` is the phone's own. */
function fingerOf(touch) {
  return {
    async tap(at) {
      await touch(at, 'down')
      await sleep(40)
      await touch(at, 'up')
    },
    async swipe(from, to) {
      await touch(from, 'down')
      for (let step = 1; step <= 12; step++) {
        await sleep(16)
        await touch({ x: from.x + ((to.x - from.x) * step) / 12, y: from.y + ((to.y - from.y) * step) / 12 }, 'move')
      }
      await touch(to, 'up')
    },
  }
}
const up = (text) => text === 'up'
/** The parts of a screen that can be used get a number, the rest is only text. `parts`: [{name, can, is, state, box}]. */
function numbered(parts) {
  const [refs, lines] = [[], []]
  for (const { name, can, is, state = [], box: [x, y, w, h] } of parts) {
    const more = state.length ? ` (${state.join(', ')})` : ''
    if (can) lines.push(`[${refs.push({ x, y, w, h })}] ${is} "${tidy(name)}"${more}`)
    else if (name) lines.push(`${tidy(name, 400)}${more}`)
  }
  return { refs, lines }
}
const partOf = (refs, ref) => {
  if (!refs[ref - 1]) throw new Error(`There is no [${ref}] on the screen. Look again and use the new numbers.`)
  return refs[ref - 1]
}
const middle = (refs, { ref, x = 0.5, y = 0.5 }) => {
  if (!ref) return { x, y } // a scroll starts in the middle
  const part = partOf(refs, ref)
  return { x: part.x + part.w / 2, y: part.y + part.h / 2 }
}

// ---- Android ------------------------------------------------------------------
function sdk() {
  const home = os.homedir()
  return [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, MAC ? `${home}/Library/Android/sdk` : WINDOWS ? path.join(process.env.LOCALAPPDATA ?? home, 'Android/Sdk') : `${home}/Android/Sdk`].find((dir) => dir && fs.existsSync(path.join(dir, 'emulator', exe('emulator'))))
}
// The image of a phone that is on this computer already, the newest one for this kind of processor.
function phoneImage(root) {
  const abi = process.arch === 'arm64' ? 'arm64-v8a' : 'x86_64'
  const all = list(path.join(root, 'system-images')).flatMap((version) => list(path.join(root, 'system-images', version)).filter((kind) => /^(default|google_apis|google_apis_playstore)$/.test(kind) && fs.existsSync(path.join(root, 'system-images', version, kind, abi))).map((kind) => ({ version, kind, abi })))
  return all.toSorted((a, b) => a.version.localeCompare(b.version, 'en', { numeric: true })).at(-1)
}
export function phonesHere() {
  const root = sdk()
  return { android: Boolean(root && phoneImage(root)), iphone: MAC && fs.existsSync('/Applications/Xcode.app') }
}

const freePort = (from) =>
  new Promise((resolve, reject) => {
    const server = net.createServer().once('error', () => (from > 5680 ? reject(new Error('There is no room for another test phone.')) : resolve(freePort(from + 2)))).listen(from, '127.0.0.1', () => server.close(() => resolve(from)))
  })

// The emulator hands out its screen and takes touches over gRPC. That is HTTP/2 with small numbered fields, so no package is needed.
const varint = (value) => {
  const out = []
  for (let left = BigInt(value); ; left >>= 7n) {
    if (left < 128n) return Buffer.from([...out, Number(left)])
    out.push(Number(left & 127n) | 128)
  }
}
const field = (number, value) => (Buffer.isBuffer(value) ? Buffer.concat([varint(number * 8 + 2), varint(value.length), value]) : value ? Buffer.concat([varint(number * 8), varint(value)]) : Buffer.alloc(0))
const message = (fields) => Buffer.concat(Object.entries(fields).map(([number, value]) => field(Number(number), value)))
function fieldsOf(data) {
  const out = {}
  for (let at = 0; at < data.length; ) {
    const next = () => {
      let [value, shift] = [0n, 0n]
      for (;;) {
        const byte = data[at++]
        value |= BigInt(byte & 127) << shift
        if (byte < 128) return Number(value)
        shift += 7n
      }
    }
    const tag = next()
    if (tag % 8 === 0) out[tag >> 3] = next()
    else if (tag % 8 === 2) {
      const size = next()
      out[tag >> 3] = data.subarray(at, (at += size))
    } else at += tag % 8 === 1 ? 8 : 4
  }
  return out
}
// The emulator writes a secret for its own service in a file of its own, and only answers this computer.
function emulatorKey(port) {
  const home = os.homedir()
  const dirs = MAC ? [`${home}/Library/Caches/TemporaryItems`] : WINDOWS ? [path.join(process.env.LOCALAPPDATA ?? home, 'Temp')] : [process.env.XDG_RUNTIME_DIR, `/run/user/${process.getuid?.()}`, `${home}/.android`].filter(Boolean)
  for (const dir of dirs.map((item) => path.join(item, 'avd', 'running')))
    for (const name of list(dir).filter((item) => /^pid_\d+(_info)?\.ini$/.test(item))) {
      const words = fs.readFileSync(path.join(dir, name), 'utf8')
      if (new RegExp(`^port\\.serial=${port}\\s*$`, 'm').test(words)) return words.match(/^grpc\.token=(\S+)/m)?.[1]
    }
  throw new Error('The test phone started, but Orkovo can not reach it.')
}
function emulatorLine(port, key) {
  const client = http2.connect(`http://127.0.0.1:${port}`, { settings: { initialWindowSize: 16e6 } })
  client.on('error', () => {}).on('connect', () => client.setLocalWindowSize(16e6))
  /** Sends one message. With `onMessage` every answer goes there until the call is closed. */
  function call(method, body, onMessage) {
    const stream = client.request({ ':method': 'POST', ':path': `/android.emulation.control.EmulatorController/${method}`, 'content-type': 'application/grpc', te: 'trailers', authorization: `Bearer ${key}` })
    const head = Buffer.alloc(5)
    head.writeUInt32BE(body.length, 1)
    stream.end(Buffer.concat([head, body]))
    const { promise, resolve, reject } = Promise.withResolvers()
    let [parts, size, answer] = [[], 0, undefined]
    stream.on('data', (chunk) => {
      parts.push(chunk)
      size += chunk.length
      while (size >= 5) {
        if (parts[0].length < 5) parts = [Buffer.concat(parts)]
        const need = parts[0].readUInt32BE(1) + 5
        if (size < need) return
        const all = Buffer.concat(parts)
        answer = all.subarray(5, need)
        onMessage?.(answer)
        parts = need < size ? [all.subarray(need)] : []
        size -= need
      }
    })
    stream.on('trailers', (trailers) => trailers['grpc-status'] !== '0' && reject(new Error(trailers['grpc-message'] || 'The test phone did not answer.')))
    stream.on('error', reject).on('close', () => (answer || onMessage ? resolve(answer) : resolve(Buffer.alloc(0))))
    promise.catch(() => {})
    return { promise, stop: () => stream.close() }
  }
  return { call, close: () => client.destroy() }
}

const ANDROID_KEYS = { Enter: 66, Backspace: 67, Tab: 61, Escape: 4, ArrowUp: 19, ArrowDown: 20, ArrowLeft: 21, ArrowRight: 22, Space: 62, Home: 122, End: 123, Delete: 112 }
const [WIDE, HIGH] = [1080, 2400]
const DEVICE = {
  'PlayStore.enabled': 'no', 'avd.ini.encoding': 'UTF-8', 'disk.dataPartition.size': '6G', 'hw.accelerometer': 'yes', 'hw.audioInput': 'no', 'hw.battery': 'yes', 'hw.camera.back': 'emulated', 'hw.cpu.ncore': 4, 'hw.gps': 'yes', 'hw.gpu.enabled': 'yes', 'hw.gpu.mode': 'auto',
  'hw.initialOrientation': 'portrait', 'hw.keyboard': 'yes', 'hw.lcd.density': 420, 'hw.lcd.height': HIGH, 'hw.lcd.width': WIDE, 'hw.mainKeys': 'no', 'hw.ramSize': '2G', 'vm.heapSize': '228M', 'fastboot.forceColdBoot': 'yes',
}
/** Passes each picture on to `pass`, and while `calm()` is true at most ten a second. The newest one always gets there. */
export function paced(pass, calm) {
  let [due, later] = [0, undefined]
  const take = (picture) => {
    clearTimeout(later)
    const wait = calm?.() ? due - performance.now() : 0 // not Date.now, which a test holds still
    if (wait > 0) return void (later = setTimeout(take, wait, picture))
    due = performance.now() + 100
    pass(picture)
  }
  take.stop = () => clearTimeout(later)
  return take
}

async function openAndroid({ onPicture, onEnd, free, calm }) {
  const root = sdk()
  const image = root && phoneImage(root)
  if (!root) throw new Error('An Android app can only be shown with the Android emulator, and it is not on this computer. It comes with Android Studio.')
  if (!image) throw new Error('There is no Android phone on this computer yet. Make one in Android Studio, under Device Manager. Orkovo then makes its own from the same image.')
  const home = file('phones/android')
  fs.mkdirSync(path.join(home, 'orkovo.avd'), { recursive: true })
  const images = `system-images/${image.version}/${image.kind}/${image.abi}`
  fs.writeFileSync(path.join(home, 'orkovo.ini'), `avd.ini.encoding=UTF-8\npath=${path.join(home, 'orkovo.avd')}\ntarget=${image.version}\n`)
  fs.writeFileSync(path.join(home, 'orkovo.avd', 'config.ini'), Object.entries({ ...DEVICE, 'abi.type': image.abi, 'hw.cpu.arch': image.abi === 'x86_64' ? 'x86_64' : 'arm64', 'image.sysdir.1': `${images}/`, 'tag.id': image.kind }).map((pair) => pair.join('=')).join('\n'))
  const port = await freePort(5640)
  const serial = `emulator-${port}`
  const child = spawn(path.join(root, 'emulator', exe('emulator')), ['-avd', 'orkovo', '-port', String(port), '-grpc', String(port + 3000), '-grpc-use-token', '-idle-grpc-timeout', '300', '-no-window', '-no-audio', '-no-snapshot', '-no-boot-anim', '-no-metrics'], {
    env: { ...process.env, ANDROID_AVD_HOME: home, ANDROID_HOME: root, ANDROID_SDK_ROOT: root }, stdio: 'ignore', detached: !WINDOWS, windowsHide: true,
  })
  let ended = false
  const end = () => {
    if (ended) return
    ended = true
    wire?.close()
    onEnd?.()
  }
  child.on('error', end).on('exit', () => (free(), end()))
  const adb = (...args) => run(path.join(root, 'platform-tools', exe('adb')), ['-s', serial, ...args], { maxBuffer: 30e6, timeout: 180_000 }).then(({ stdout }) => stdout)
  const shell = (...args) => adb('shell', ...args)
  let wire
  const close = () => {
    end()
    endAll(child)
  }
  try {
    for (const until = Date.now() + 180_000; ; await sleep(700)) {
      if (ended) throw new Error('The test phone did not start. Try to start one in Android Studio, to see what is wrong.')
      if ((await shell('getprop', 'sys.boot_completed').catch(() => '')).trim() === '1') break
      if (Date.now() > until) throw new Error('The test phone took too long to start.')
    }
    wire = emulatorLine(port + 3000, emulatorKey(port))
    await shell('settings put global window_animation_scale 1; settings put system font_scale 1.0; cmd connectivity airplane-mode disable; svc power stayon true; input keyevent 82')
  } catch (error) {
    close()
    throw error
  }

  const touch = ({ x, y }, phase) => wire.call('sendTouch', message({ 1: message({ 1: Math.round(x * WIDE), 2: Math.round(y * HIGH), 4: phase === 'up' ? 0 : 1 }) })).promise
  const { tap, swipe } = fingerOf(touch)
  let [refs, app, stream, heard] = [[], '', null, false]
  const pictures = paced((data) => onPicture?.(data), calm)
  async function shoot(width) {
    const height = Math.round((width * HIGH) / WIDE)
    const { 4: data } = fieldsOf(await wire.call('getScreenshot', message({ 3: width, 4: height })).promise)
    return { data: Buffer.from(data), width, height }
  }
  async function write(words) {
    if (/^[\x20-\x7e]+$/.test(words)) return shell(`input text '${words.replaceAll("'", `'\\''`).replaceAll(' ', '%s')}'`)
    // The phone's own way of typing knows no other letters, so these are pasted.
    await wire.call('setClipboard', message({ 1: Buffer.from(words) })).promise
    await shell('input keyevent 279')
  }
  return {
    kind: 'app', platform: 'android', speaks: true, url: '', size: '', shape: { width: WIDE, height: HIGH },
    async install(apk) {
      if (!apk || !/\.apk$/i.test(apk) || !fs.existsSync(apk)) throw new Error(`"${tidy(apk)}" is not an .apk file. Build the app first and give the full path.`)
      const tools = path.join(root, 'build-tools')
      const aapt = path.join(tools, newest(list(tools)) ?? '', exe('aapt2'))
      app = (await run(aapt, ['dump', 'packagename', apk])).stdout.trim()
      await adb('install', '-r', '-t', '-g', apk).catch(async () => {
        // Signed by someone else than the copy that is there. This phone is only for trying things out.
        await adb('uninstall', app).catch(() => {})
        await adb('install', '-t', '-g', apk).catch((error) => {
          throw new Error(`The app could not be put on the test phone: ${tidy(error.stderr?.match(/INSTALL_\w+.*/)?.[0] ?? error.message, 300)}`)
        })
      })
      await shell('logcat -c').catch(() => {})
      const start = (await shell('cmd package resolve-activity --brief -c android.intent.category.LAUNCHER', app)).trim().split(/\s+/).at(-1)
      await shell('am', 'start', '-S', '-W', '-n', start)
      await sleep(1500)
    },
    async look() {
      const xml = await adb('exec-out', 'uiautomator', 'dump', '/dev/tty').catch(() => '')
      const parts = [...xml.matchAll(/<node ([^>]*?)\/?>/g)].flatMap(([, attributes]) => {
        const of = (name) => attributes.match(new RegExp(`(?:^| )${name}="([^"]*)"`))?.[1].replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(code)).replace(/&(quot|apos|lt|gt|amp);/g, (_, sign) => ({ quot: '"', apos: "'", lt: '<', gt: '>', amp: '&' })[sign]) ?? ''
        const name = of('text') || of('content-desc') || of('hint')
        const field = /EditText/.test(of('class'))
        const can = field || /SeekBar/.test(of('class')) || ['clickable', 'checkable', 'long-clickable'].some((key) => of(key) === 'true')
        const [x1, y1, x2, y2] = (of('bounds').match(/-?\d+/g) ?? []).map(Number)
        if (of('package') === 'com.android.systemui' || (!name && !can) || !(x2 > x1 && y2 > y1)) return []
        const state = [of('enabled') === 'false' && 'disabled', of('checked') === 'true' && 'on', of('selected') === 'true' && 'chosen', of('password') === 'true' && 'password'].filter(Boolean)
        return { name, can, is: field ? 'field' : of('checkable') === 'true' ? 'switch' : 'button', state, box: [x1 / WIDE, y1 / HIGH, (x2 - x1) / WIDE, (y2 - y1) / HIGH] }
      })
      const { lines, ...found } = numbered(parts)
      refs = found.refs
      const log = await shell('logcat -d -v raw -s flutter:V AndroidRuntime:E ReactNativeJS:E; logcat -c').catch(() => '')
      const wrong = [...new Set(log.split('\n').map((line) => tidy(line, 300)).filter((line) => /exception|error|fatal|overflow/i.test(line)))].slice(0, 10)
      return { where: 'The app on an Android phone.', lines, wrong }
    },
    picture: ({ small } = {}) => shoot(small ? 450 : 720),
    place: async (ref) => partOf(refs, ref),
    async act({ action, text = '', key = '', ...where }) {
      const at = middle(refs, where)
      if (action === 'back') await shell('input keyevent 4')
      else if (action === 'reload') await shell(`am force-stop ${app}; am start -W -n $(cmd package resolve-activity --brief -c android.intent.category.LAUNCHER ${app} | tail -n 1)`)
      else if (action === 'scroll') await swipe({ x: at.x, y: up(text) ? 0.35 : 0.7 }, { x: at.x, y: up(text) ? 0.75 : 0.3 })
      else if (action === 'key') await shell('input', 'keyevent', String(ANDROID_KEYS[key] ?? 0))
      else if (action === 'type') {
        if (where.ref || where.x !== undefined) await tap(at)
        await sleep(400)
        await shell('input keycombination 113 29; input keyevent 67')
        if (text) await write(text)
      } else if (action === 'large_text') await shell('settings put system font_scale', text === 'off' ? '1.0' : '1.7')
      else if (action === 'offline') await shell('cmd connectivity airplane-mode', text === 'off' ? 'disable' : 'enable')
      else await tap(at)
      await sleep(action === 'large_text' ? 2000 : 700)
    },
    async input({ type, x, y, dy, text, key }) {
      if (['down', 'move', 'up'].includes(type)) await touch({ x, y }, type)
      else if (type === 'scroll') await swipe({ x, y: dy > 0 ? 0.65 : 0.35 }, { x, y: dy > 0 ? 0.4 : 0.6 })
      else if (type === 'text') await write(String(text).slice(0, 1000))
      else if (type === 'key' && ANDROID_KEYS[key]) await shell('input', 'keyevent', String(ANDROID_KEYS[key]))
    },
    watch(want) {
      if (want === heard || ended) return
      heard = want
      stream?.stop()
      pictures.stop()
      stream = want ? wire.call('streamScreenshot', message({ 3: 540, 4: 1200 }), (data) => {
        const { 4: picture } = fieldsOf(data)
        if (picture?.length) pictures(Buffer.from(picture))
      }) : null
    },
    close,
  }
}

// ---- iPhone ---------------------------------------------------------------------
// A Flutter app that was started with orkovo_main.dart shows its screen and takes touches through its own test door.
// Any other app can be looked at, but Apple's simulator takes no touches from another program.
/** What is the same for a Flutter app with a test door, on the test iPhone or in a window on this computer. `door()` is
 *  that door, if there is one. `own` has what only one of the two can do, by the name of the action.
 *  While `calm()` is true there are only about ten pictures a second. */
export function flutterApp({ door, screen, width, onPicture, ended, own, calm }) {
  let [refs, looking] = [[], null]
  // While the picture stays the same, the next one is taken later and later. A touch ends such a pause.
  let [pause, nap] = [120, new AbortController()]
  const hurry = () => {
    pause = 120
    nap.abort()
  }
  async function watching(mine) {
    let last
    while (looking === mine && !ended()) {
      const from = Date.now()
      const data = await screen(width).then((picture) => picture.data, () => null)
      const news = data && !(last && data.equals(last))
      if (news) {
        ;[last, pause] = [data, 120]
        onPicture?.(data)
      }
      // Without the door each picture starts three programs, and one that failed would fail again at once.
      const least = data && door() ? 1 : 500
      const rest = Math.max((news ? (calm?.() ? 100 : 33) : pause) - (Date.now() - from), least) - least
      if (!news) pause = Math.min(pause * 1.5, 1000)
      nap = new AbortController()
      const { signal } = nap
      await sleep(least)
      await sleep(rest, null, { signal }).catch(() => {})
    }
  }
  const { tap, swipe } = fingerOf(({ x, y }, phase) => {
    if (!door()) throw new Error('This iPhone app can only be looked at, not touched. That works for a Flutter app that was built with the start file of Orkovo.')
    return door().ask('touch', { x, y, phase })
  })
  const write = async (values) => {
    if (!door()) throw new Error('This iPhone app can only be looked at, not touched.')
    if (!(await door().ask('write', values)).field) throw new Error('No field is chosen. Press one first.')
  }
  return {
    kind: 'app', url: '', size: '',
    get speaks() { return Boolean(door()) },
    get hands() { return Boolean(door()) },
    async lines() {
      const { lines, ...found } = numbered(door() ? (await door().ask('read')).parts.filter((part) => part.name || part.can) : [])
      refs = found.refs
      return lines
    },
    place: async (ref) => partOf(refs, ref),
    async act({ action, text = '', key = '', ...where }) {
      hurry()
      const at = middle(refs, where)
      if (own[action]) await own[action](text)
      else if (action === 'back') await (door() ? door().ask('back') : swipe(at, at))
      else if (action === 'scroll') await swipe({ x: at.x, y: up(text) ? 0.35 : 0.7 }, { x: at.x, y: up(text) ? 0.75 : 0.3 })
      else if (action === 'key') await write({ key })
      else if (action === 'type') {
        if (where.ref || where.x !== undefined) await tap(at)
        await sleep(300)
        await write({ text, all: 1 })
      } else await tap(at)
      await sleep(700)
    },
    async input({ type, x, y, dy, text, key }) {
      hurry()
      if (['down', 'move', 'up'].includes(type)) await door()?.ask('touch', { x, y, phase: type })
      else if (type === 'scroll') await swipe({ x, y: dy > 0 ? 0.65 : 0.35 }, { x, y: dy > 0 ? 0.4 : 0.6 })
      else if (type === 'text') await write({ text: String(text).slice(0, 1000) })
      else if (type === 'key' && ['Enter', 'Backspace'].includes(key)) await write({ key })
    },
    watch(want) {
      if (want === Boolean(looking)) return
      // A loop that is still in its pause when the next one starts has to end.
      looking = want ? {} : null
      nap.abort()
      if (want) watching(looking)
    },
  }
}

async function openIphone({ onPicture, onEnd, free, calm }) {
  if (!MAC) throw new Error('An iPhone app can only be shown on a Mac. That is a rule of Apple.')
  const set = file('phones/iphone')
  fs.mkdirSync(set, { recursive: true })
  const sim = (...args) => run('xcrun', ['simctl', '--set', set, ...args], { maxBuffer: 30e6, timeout: 300_000 }).then(({ stdout }) => stdout)
  const { runtimes = [] } = JSON.parse(await sim('list', '-j', 'runtimes').catch(() => '{}'))
  const runtime = runtimes.filter((item) => item.isAvailable && item.platform === 'iOS').toSorted((a, b) => a.version.localeCompare(b.version, 'en', { numeric: true })).at(-1)
  if (!runtime) throw new Error('The iPhone simulator is not on this Mac yet. It comes with Xcode, in its settings under Components.')
  const known = JSON.parse(await sim('list', '-j', 'devices')).devices[runtime.identifier]?.find((item) => item.name === 'Orkovo' && item.isAvailable)
  const kinds = runtime.supportedDeviceTypes.filter((item) => item.productFamily === 'iPhone')
  const kind = kinds.find((item) => item.name === newest(kinds.map(({ name }) => name).filter((name) => /^iPhone \d+$/.test(name)))) ?? kinds.at(-1)
  const id = known?.udid ?? (await sim('create', 'Orkovo', kind.identifier, runtime.identifier)).trim()
  await sim('boot', id).catch(() => {}) // it may be on already
  await sim('bootstatus', id, '-b')
  await sim('ui', id, 'content_size', 'large').catch(() => {})

  let [child, door, ended, app, wrong] = [null, null, false, '', []]
  const shape = { width: 1206, height: 2622 }
  const native = async (width) => {
    const at = path.join(set, `view-${id}.jpg`)
    await sim('io', id, 'screenshot', '--type=jpeg', at)
    if (width) await run('sips', ['--resampleWidth', String(width), at])
    const data = fs.readFileSync(at)
    const [, w, h] = (await run('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', at])).stdout.match(/pixelWidth: (\d+)\s+pixelHeight: (\d+)/).map(Number)
    return { data, width: w, height: h }
  }
  async function screen(width) {
    if (!door) return native(width)
    const { png, size } = await door.ask('look', { width })
    return { data: Buffer.from(png, 'base64'), width: size[0], height: size[1] }
  }
  function stop() {
    door?.close()
    door = null
    if (child) endAll(child)
    child = null
  }
  async function launch() {
    stop()
    const flutter = fs.existsSync(path.join(app, 'Frameworks', 'Flutter.framework'))
    const read = async (key) => (await run('plutil', ['-extract', key, 'raw', path.join(app, 'Info.plist')])).stdout.trim()
    const [bundle, program] = [await read('CFBundleIdentifier'), await read('CFBundleExecutable')]
    // The app says in the log of the phone where its test door is, and what went wrong.
    child = spawn('xcrun', ['simctl', '--set', set, 'spawn', id, 'log', 'stream', '--style', 'compact', '--predicate', `process == ${JSON.stringify(program)} AND eventMessage BEGINSWITH "flutter:"`], { stdio: ['ignore', 'pipe', 'ignore'], detached: true })
    const [ready, found] = [Promise.withResolvers(), Promise.withResolvers()]
    child.on('error', () => {}).on('exit', () => (ready.resolve(), found.resolve('')))
    readline.createInterface({ input: child.stdout }).on('line', (words) => {
      if (words.startsWith('Timestamp')) ready.resolve()
      const address = words.match(/listening on (http:\/\/127\.0\.0\.1:\S+)/)?.[1]
      if (address) found.resolve(address)
      else if (/exception|error|overflow/i.test(words)) wrong = [...wrong, tidy(words.replace(/^.*?flutter: /, ''), 300)].slice(-30)
    })
    await Promise.race([ready.promise, sleep(10_000, '', { ref: false })])
    await sim('launch', '--terminate-running-process', id, bundle, ...(flutter ? ['--vm-service-port=0'] : []))
    const address = flutter && (await Promise.race([found.promise, sleep(45_000, '', { ref: false })]))
    if (address) door = await doorOf(address).catch(() => null)
    await sleep(1500)
  }
  const view = flutterApp({
    door: () => door,
    screen,
    width: 540,
    onPicture,
    calm,
    ended: () => ended,
    own: {
      reload: () => launch(),
      large_text: (text) => sim('ui', id, 'content_size', text === 'off' ? 'large' : 'accessibility-large'),
      offline: () => {
        throw new Error('The iPhone simulator has no switch for the internet. Try this on Android.')
      },
    },
  })
  // Added to it, and not spread out of it, so "speaks" and "hands" keep looking at the door.
  return Object.assign(view, {
    platform: 'iphone', shape,
    async install(folder) {
      if (!folder || !/\.app\/?$/i.test(folder) || !fs.existsSync(path.join(folder, 'Info.plist'))) throw new Error(`"${tidy(folder)}" is not an .app folder. Build the app for the iPhone simulator first and give the full path.`)
      app = folder
      await sim('install', id, app).catch((error) => {
        throw new Error(`The app could not be put on the test iPhone: ${tidy(error.stderr || error.message, 300)}`)
      })
      await launch()
      const { width, height } = await native()
      Object.assign(shape, { width, height })
    },
    async look() {
      const lines = await view.lines()
      return { where: `The app on an iPhone.${door ? '' : ' It can only be looked at, not touched, and there is no text to go by. For a Flutter app: build it with the start file you were given.'}`, lines, wrong: [...new Set(wrong.splice(0))] }
    },
    picture: ({ small } = {}) => (small ? screen(440) : native(720)),
    close() {
      if (ended) return
      ended = true
      stop()
      spawn('xcrun', ['simctl', '--set', set, 'shutdown', id], { stdio: 'ignore', detached: true }).on('error', free).on('exit', free).unref()
      onEnd?.()
    },
  })
}

// ---- a Flutter app in a window on this computer -----------------------------
/** The folder that a Flutter app needs to run on this kind of computer. */
const DESKTOP = MAC ? 'macos' : WINDOWS ? 'windows' : 'linux'

/**
 * The program inside a built Flutter app. Unlike a test phone it runs as the person, on their own computer, so only a
 * Flutter app that was built inside the folder the work is in is started.
 */
export async function desktopProgram(app, within) {
  const real = (at) => {
    try {
      return fs.realpathSync.native(at)
    } catch {
      return ''
    }
  }
  const [root, found] = [within ? real(within) : '', app ? real(app) : '']
  const inside = (at) => {
    const way = at && root ? path.relative(root, at) : ''
    return Boolean(way) && way !== '..' && !way.startsWith(`..${path.sep}`) && !path.isAbsolute(way)
  }
  if (!inside(found)) throw new Error(`"${tidy(app)}" is not in the project folder. Build the app there and give the full path of what was built.`)
  let program = found
  if (MAC) {
    if (!found.endsWith('.app') || !fs.existsSync(path.join(found, 'Contents', 'Frameworks', 'FlutterMacOS.framework'))) throw new Error('This is not a Flutter app for the Mac. Give the full path of the .app folder under build/macos/Build/Products/Debug.')
    const name = (await run('plutil', ['-extract', 'CFBundleExecutable', 'raw', path.join(found, 'Contents', 'Info.plist')])).stdout.trim()
    program = real(path.join(found, 'Contents', 'MacOS', path.basename(name)))
  } else if (!fs.existsSync(path.join(path.dirname(found), WINDOWS ? 'flutter_windows.dll' : path.join('lib', 'libflutter_linux_gtk.so'))))
    throw new Error(`This is not a Flutter app for this computer. Give the full path of ${WINDOWS ? 'the .exe under build/windows, in runner/Debug' : 'the program under build/linux, in debug/bundle'}.`)
  if (!inside(program) || !fs.statSync(program).isFile()) throw new Error(`"${tidy(app)}" has no program to start.`)
  return program
}

async function openDesktop({ onPicture, onChange, onEnd, free, calm }) {
  let [child, door, ended, program, last, wrong] = [null, null, false, '', null, []]
  const shape = { width: 1600, height: 1200 }
  async function screen(width) {
    try {
      const { png, size } = await door.ask('look', { width })
      // The window may have been made bigger or smaller.
      if (Math.abs(size[0] / size[1] - shape.width / shape.height) > 0.01) {
        Object.assign(shape, { width: size[0], height: size[1] })
        onChange?.()
      }
      return (last = { data: Buffer.from(png, 'base64'), width: size[0], height: size[1] })
    } catch (error) {
      // After a crash, how it looked last is worth seeing.
      if (child || !last) throw error
      return last
    }
  }
  function stop() {
    door?.close()
    door = null
    if (child) endAll(child)
    child = null
  }
  async function launch() {
    stop()
    const found = Promise.withResolvers()
    const mine = (child = spawn(program, [], { cwd: path.dirname(program), stdio: ['ignore', 'pipe', 'pipe'], detached: !WINDOWS }))
    const gone = () => {
      found.resolve('')
      if (child === mine) child = null
    }
    mine.on('error', gone).on('exit', gone)
    for (const stream of [mine.stdout, mine.stderr])
      readline.createInterface({ input: stream }).on('line', (words) => {
        const address = words.match(/listening on (http:\/\/127\.0\.0\.1:\S+)/)?.[1]
        if (address) found.resolve(address)
        else if (/exception|overflowed|^flutter: .*error/i.test(words)) wrong = [...wrong, tidy(words.replace(/^flutter: /, ''), 300)].slice(-30)
      })
    const address = await Promise.race([found.promise, sleep(45_000, '', { ref: false })])
    if (address) door = await doorOf(address).catch(() => null)
    if (!door) {
      stop()
      throw new Error('The app did not open a test door. Build it with --debug and the start file you were given.')
    }
    await sleep(1500)
  }
  const none = (what) => () => {
    throw new Error(`An app on this computer has no switch for ${what}. Try this on a test phone.`)
  }
  const view = flutterApp({
    door: () => door,
    screen,
    width: 960,
    onPicture,
    calm,
    ended: () => ended,
    own: { reload: () => launch(), large_text: none('larger text'), offline: none('the internet') },
  })
  return Object.assign(view, {
    platform: 'desktop', shape,
    async install(app, within) {
      program = await desktopProgram(app, within)
      last = null
      await launch()
      await screen(960)
    },
    async look() {
      const gone = !child
      const lines = gone ? [] : await view.lines()
      return { where: gone ? 'The app has stopped. Use "do" with "reload" to start it again.' : 'The app in a window on this computer.', lines, wrong: [...new Set(wrong.splice(0))] }
    },
    picture: ({ small } = {}) => screen(small ? 960 : 1440),
    close() {
      if (ended) return
      ended = true
      stop()
      free()
      onEnd?.()
    },
  })
}

/** The test door of a running Flutter app: JSON messages over a WebSocket. */
async function doorOf(address) {
  const socket = new WebSocket(`${address.replace(/^http/, 'ws').replace(/\/?$/, '/')}ws`)
  await new Promise((resolve, reject) => {
    socket.onopen = resolve
    socket.onerror = () => reject(new Error('The app did not answer.'))
  })
  const waiting = new Map()
  let count = 0
  socket.onmessage = ({ data }) => {
    const { id, result, error } = JSON.parse(data)
    const wait = waiting.get(id)
    waiting.delete(id)
    if (error) wait?.reject(new Error(tidy(error.data?.details ?? error.message, 300)))
    else wait?.resolve(result)
  }
  socket.onclose = () => {
    for (const { reject } of waiting.values()) reject(new Error('The app has stopped.'))
    waiting.clear()
  }
  const send = (method, params) =>
    new Promise((resolve, reject) => {
      if (socket.readyState !== WebSocket.OPEN) return reject(new Error('The app has stopped.'))
      waiting.set(++count, { resolve, reject })
      socket.send(JSON.stringify({ jsonrpc: '2.0', id: count, method, params }))
    })
  for (const until = Date.now() + 15_000; Date.now() < until; await sleep(300)) {
    const isolateId = (await send('getVM', {})).isolates[0]?.id
    const { extensionRPCs = [] } = isolateId ? await send('getIsolate', { isolateId }) : {}
    if (extensionRPCs.includes('ext.orkovo.look')) return { ask: (name, values = {}) => send(`ext.orkovo.${name}`, { isolateId, ...values }), close: () => socket.close() }
  }
  socket.close()
  throw new Error('This app was not built with the start file.')
}

/** Writes the start file for every Flutter app in a project into `dir`. Gives back where they are. */
export function startFiles(project, dir) {
  const { iphone } = phonesHere()
  const found = []
  const walk = (at, deep) => {
    const pubspec = path.join(at, 'pubspec.yaml')
    if (fs.existsSync(path.join(at, 'lib', 'main.dart')) && fs.existsSync(pubspec)) {
      const words = fs.readFileSync(pubspec, 'utf8')
      const name = words.match(/^name:\s*["']?(\w+)/m)?.[1]
      const desktop = fs.existsSync(path.join(at, DESKTOP))
      if (name && /^\s+sdk:\s*flutter/m.test(words) && (iphone || desktop)) found.push({ app: path.relative(project, at) || '.', name, desktop })
    }
    if (deep) for (const item of fs.readdirSync(at, { withFileTypes: true })) if (item.isDirectory() && !/^\.|^(node_modules|build|ios|android|macos|windows|linux|web|lib|test)$/.test(item.name)) walk(path.join(at, item.name), deep - 1)
  }
  walk(project, 2)
  if (!found.length) return []
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const start = fs.readFileSync(path.join(import.meta.dirname, 'orkovo_main.dart'), 'utf8')
  return found.slice(0, 10).map(({ app, name, desktop }) => {
    const at = path.join(dir, `${name}_main.dart`)
    fs.writeFileSync(at, start.replace('ORKOVO_APP', name))
    return { app, file: at, ...(desktop && { desktop: DESKTOP }) }
  })
}

const inUse = new Set()
/** Opens the test phone, or the place for an app on this computer. There is one of each, so a second task waits until the first is done with it. */
export async function openPhone({ platform, ...options }) {
  for (const until = Date.now() + 10 * 60_000; inUse.has(platform); await sleep(1000)) if (Date.now() > until) throw new Error('Another task is still using the test phone. Try again later.')
  inUse.add(platform)
  const free = () => inUse.delete(platform)
  try {
    return await ({ iphone: openIphone, desktop: openDesktop }[platform] ?? openAndroid)({ ...options, free })
  } catch (error) {
    free()
    throw error
  }
}
