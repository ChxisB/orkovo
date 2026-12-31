// A browser without a window, for the live view: it shows a website in Orkovo, and an AI and the person both use it.
// It is the Chrome, Edge, Brave or Chromium that is on this computer, with an empty profile of its own, so nobody is signed in.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { spawn } from 'node:child_process'
import { WINDOWS, endAll, findProgram } from './run.mjs'

export const SIZES = {
  computer: { width: 1280, height: 800, scale: 1.5 },
  tablet: { width: 820, height: 1180, scale: 2 },
  phone: { width: 390, height: 844, scale: 2 },
}

export function browserProgram() {
  if (process.env.ORKOVO_BROWSER) return process.env.ORKOVO_BROWSER
  const at = {
    darwin: () => ['Google Chrome', 'Microsoft Edge', 'Brave Browser', 'Chromium'].flatMap((name) => ['/Applications', path.join(os.homedir(), 'Applications')].map((dir) => `${dir}/${name}.app/Contents/MacOS/${name}`)),
    win32: () =>
      ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe', 'BraveSoftware/Brave-Browser/Application/brave.exe', 'Chromium/Application/chrome.exe'].flatMap((name) =>
        ['ProgramFiles', 'ProgramFiles(x86)', 'LOCALAPPDATA'].filter((dir) => process.env[dir]).map((dir) => path.join(process.env[dir], name)),
      ),
  }[process.platform]
  const places = at ? at() : ['google-chrome', 'google-chrome-stable', 'microsoft-edge', 'microsoft-edge-stable', 'brave-browser', 'chromium', 'chromium-browser'].map((name) => findProgram(name)).filter(path.isAbsolute)
  return places.find((place) => fs.existsSync(place)) ?? ''
}

// ---- what runs in the page ------------------------------------------------
// In a world of its own, so the page can't see it or change it.
function outline() {
  const refs = (globalThis.refs = [])
  const lines = []
  const tidy = (text, most = 160) => {
    const line = String(text ?? '').replace(/\s+/g, ' ').trim()
    return line.length > most ? `${line.slice(0, most)}…` : line
  }
  const CONTROL = 'a[href],button,input,select,textarea,summary,[contenteditable=""],[contenteditable=true],[role=button],[role=link],[role=tab],[role^=menuitem],[role=checkbox],[role=switch],[role=radio],[role=option],[role=combobox],[role=textbox],[role=slider],[onclick]'
  const styleOf = (el) => getComputedStyle(el)
  const shown = (el) => el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true
  const control = (el) => el.matches(CONTROL) || (styleOf(el).cursor === 'pointer' && (!el.parentElement || styleOf(el.parentElement).cursor !== 'pointer'))
  const nameOf = (el) => {
    const by = el.getAttribute('aria-labelledby')?.split(/\s+/).map((id) => el.getRootNode().getElementById?.(id)?.innerText).join(' ')
    return tidy(by || el.getAttribute('aria-label') || el.labels?.[0]?.innerText || (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) ? '' : el.innerText) || el.placeholder || el.alt || el.querySelector?.('img[alt]')?.alt || el.title || el.name)
  }
  const kindOf = (el) => {
    const role = el.getAttribute('role')
    if (role) return role
    if (el.tagName === 'A') return 'link'
    if (el.tagName === 'SELECT') return 'list'
    if (el.tagName === 'INPUT') return { checkbox: 'checkbox', radio: 'radio', submit: 'button', button: 'button', range: 'slider', file: 'file' }[el.type] ?? `${el.type === 'text' ? '' : `${el.type} `}field`
    return el.tagName === 'TEXTAREA' || el.isContentEditable ? 'field' : 'button'
  }
  const stateOf = (el) => {
    const out = []
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') out.push('disabled')
    if (el.checked || el.getAttribute('aria-checked') === 'true') out.push('on')
    if (el.getAttribute('aria-selected') === 'true' || (el.hasAttribute('aria-current') && el.getAttribute('aria-current') !== 'false')) out.push('chosen')
    if (el.getAttribute('aria-expanded') === 'true') out.push('open')
    if (el.getAttribute('aria-invalid') === 'true') out.push('marked wrong')
    if (el.tagName === 'SELECT') out.push(`= "${tidy(el.selectedOptions[0]?.text, 60)}" of ${[...el.options].slice(0, 20).map((option) => `"${tidy(option.text, 40)}"`).join(', ')}`)
    else if (el.type === 'password' && el.value) out.push('filled in')
    else if (/^(INPUT|TEXTAREA)$/.test(el.tagName) && !/^(checkbox|radio|submit|button|file)$/.test(el.type) && el.value) out.push(`= "${tidy(el.value, 80)}"`)
    const { top, bottom } = el.getBoundingClientRect()
    if (top >= innerHeight) out.push('further down')
    else if (bottom <= 0) out.push('further up')
    return out.length ? ` (${out.join(', ')})` : ''
  }
  const add = (line) => line && lines.length < 400 && lines.at(-1) !== line && lines.push(line)
  function walk(el) {
    if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|HEAD)$/.test(el.tagName) || !shown(el)) return
    if (el.tagName === 'IFRAME') return add(`a page inside the page: ${tidy(el.title || el.src)}`)
    if (control(el)) {
      refs.push(el)
      return add(`[${refs.length}] ${kindOf(el)} "${nameOf(el)}"${stateOf(el)}`)
    }
    if (el.tagName === 'IMG') return add(el.alt && `picture "${tidy(el.alt)}"`)
    if (/^H[1-6]$/.test(el.tagName) || el.getAttribute('role') === 'heading') return add(`# ${tidy(el.innerText)}`)
    const inside = [...(el.shadowRoot ?? el).children]
    if (el.tagName === 'SLOT') return el.assignedElements().forEach(walk)
    // A piece of text, with at most small marks such as bold in it.
    if (!el.shadowRoot && !el.querySelector(CONTROL) && inside.every((child) => styleOf(child).display.startsWith('inline'))) return add(tidy(el.innerText, 300))
    for (const node of (el.shadowRoot ?? el).childNodes) node.nodeType === 3 ? el.control || add(tidy(node.data)) : node.nodeType === 1 && walk(node)
  }
  if (document.body) walk(document.body)
  return { title: document.title, lines, more: document.documentElement.scrollHeight - innerHeight - scrollY > 8 }
}
// Where a numbered part is now, as shares of the view. It is scrolled into view first.
function placeOf(ref) {
  const el = globalThis.refs?.[ref - 1]
  if (!el?.isConnected) return null
  const near = () => {
    const box = el.getBoundingClientRect()
    // Part of it can be under a bar that stays in place, and a press would land on that.
    return box.top >= 0 && box.left >= 0 && box.bottom <= innerHeight && box.right <= innerWidth && el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
  }
  if (!near()) el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
  const { x, y, width, height } = el.getBoundingClientRect()
  return { x: x / innerWidth, y: y / innerHeight, w: width / innerWidth, h: height / innerHeight, list: el.tagName === 'SELECT' }
}
function empty(ref) {
  const el = ref ? globalThis.refs?.[ref - 1] : document.activeElement
  el?.focus()
  if (el?.select) el.select()
  else getSelection()?.selectAllChildren(el ?? document.body)
}
function choose(ref, text) {
  const el = globalThis.refs?.[ref - 1]
  const wanted = text.trim().toLowerCase()
  const option = [...el.options].find((item) => item.text.trim().toLowerCase() === wanted || item.value.toLowerCase() === wanted)
  if (!option) return false
  option.selected = true
  for (const name of ['input', 'change']) el.dispatchEvent(new Event(name, { bubbles: true }))
  return true
}
// A list opens in a window of its own, which is not in the picture. The live view shows its choices itself.
function listAt(x, y) {
  const el = document.elementFromPoint(x, y)?.closest?.('select')
  if (!el || el.disabled) return null
  ;(globalThis.refs ??= []).push(el)
  return { ref: globalThis.refs.length, options: [...el.options].slice(0, 200).map((option) => ({ text: option.text, on: option.selected })) }
}
// There is one view, so what would open in a new window opens here.
const ONE_VIEW = `window.open = (to) => { if (to) location.href = to; return window }
addEventListener('click', (event) => { const link = event.composedPath().find((el) => el.tagName === 'A' && el.target && el.target !== '_self'); if (link) link.target = '_self' }, true)`

const KEYS = { Enter: [13, '\r'], Tab: [9], Escape: [27], Backspace: [8], Delete: [46], ArrowUp: [38], ArrowDown: [40], ArrowLeft: [37], ArrowRight: [39], Home: [36], End: [35], PageUp: [33], PageDown: [34], Space: [32, ' '] }

// ---- the browser -----------------------------------------------------------
/** `fence(url)` says why an address may not be opened, or nothing. `onPicture` gets a JPEG each time the view changes, while it is watched.
 *  While `calm()` is true there are only about ten a second. */
export async function openBrowserView({ size = 'computer', fence, calm, onPicture, onChange, onEnd }) {
  const program = browserProgram()
  if (!program) throw new Error('A website can only be shown with Chrome, Edge, Brave or Chromium, and none of them is on this computer.')
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'orkovo-view-'))
  // It takes its orders through a pipe, so no other program can reach it, and it ends when Orkovo does.
  const child = spawn(program, ['--headless=new', '--remote-debugging-pipe', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--mute-audio', '--hide-scrollbars', '--use-mock-keychain', 'about:blank'], {
    stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'],
    detached: !WINDOWS,
    windowsHide: true,
  })
  const waiting = new Map()
  const on = new Map()
  let [last, session, ended] = [0, undefined, false]
  function end() {
    if (ended) return
    ended = true
    for (const { reject } of waiting.values()) reject(new Error('The view was closed.'))
    waiting.clear()
    // On Windows the files are free a moment after the program is gone.
    fs.rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }, () => {})
    onEnd?.()
  }
  child.on('error', end).on('exit', end)
  const [, , , input, output] = child.stdio
  input.on('error', () => {})
  let rest = ''
  output.setEncoding('utf8').on('error', () => {}).on('data', (chunk) => {
    const parts = chunk.split('\0')
    parts[0] = rest + parts[0]
    rest = parts.pop()
    for (const part of parts) {
      const { id, method, params, result, error } = JSON.parse(part)
      if (method) on.get(method)?.(params)
      else {
        const asked = waiting.get(id)
        waiting.delete(id)
        error ? asked?.reject(new Error(error.message)) : asked?.resolve(result)
      }
    }
  })
  const send = (method, params = {}, whole = false) =>
    new Promise((resolve, reject) => {
      if (ended) return reject(new Error('The view was closed.'))
      waiting.set(++last, { resolve, reject })
      input.write(`${JSON.stringify({ id: last, method, params, ...(!whole && { sessionId: session }) })}\0`)
    })
  const quietly = (method, params) => void send(method, params).catch(() => {})

  let [url, loading, watched, current, touching] = ['', false, false, size, false]
  let notes = [] // what went wrong in the page since the last look
  const note = (text) => notes.length < 30 && notes.push(String(text).replace(/\s+/g, ' ').slice(0, 400))
  let frame
  let late = false
  const slow = setTimeout(() => ((late = true), endAll(child)), 30_000)
  try {
    const { targetInfos } = await send('Target.getTargets', {}, true)
    const page = targetInfos.find((target) => target.type === 'page')?.targetId ?? (await send('Target.createTarget', { url: 'about:blank' }, true)).targetId
    session = (await send('Target.attachToTarget', { targetId: page, flatten: true }, true)).sessionId
    // Chrome sends more pictures only as they are answered, so for a calm view the answers go out 100 ms apart. It sends a few
    // ahead and leaves out what changes while those wait, so when such a run stops, how the page is now may be missing.
    let [due, missed] = [0, undefined]
    on.set('Page.screencastFrame', ({ data, sessionId }) => {
      clearTimeout(missed)
      onPicture?.(Buffer.from(data, 'base64'))
      const answer = () => quietly('Page.screencastFrameAck', { sessionId })
      if (!calm?.()) return answer()
      const at = performance.now() // not Date.now, which a test holds still
      const behind = due > at
      due = Math.max(due, at) + 100
      setTimeout(answer, due - at)
      // Starting again sends the page as it is now.
      if (behind) missed = setTimeout(() => watched && (quietly('Page.stopScreencast'), screencast()), due - at + 100)
    })
    on.set('Page.frameStartedLoading', ({ frameId }) => frameId === frame && (loading = true))
    on.set('Page.frameStoppedLoading', ({ frameId }) => frameId === frame && (loading = false))
    const moved = (to) => to !== url && ((url = to), onChange?.(url))
    // For a page that does not answer the browser shows one of its own, so the address that was asked for is kept.
    on.set('Page.frameNavigated', ({ frame: { id, parentId, url: to, unreachableUrl } }) => !parentId && ((frame = id), moved(unreachableUrl || to)))
    on.set('Page.navigatedWithinDocument', ({ frameId, url: to }) => frameId === frame && moved(to))
    on.set('Page.javascriptDialogOpening', ({ type, message }) => {
      if (type !== 'beforeunload') note(`The page showed a message (${type}), and it was accepted: ${message}`)
      quietly('Page.handleJavaScriptDialog', { accept: true })
    })
    on.set('Runtime.exceptionThrown', ({ exceptionDetails: { text, exception } }) => note(`Error in the page: ${exception?.description?.split('\n').slice(0, 2).join(' ') ?? text}`))
    on.set('Runtime.consoleAPICalled', ({ type, args }) => type === 'error' && note(`The page logged an error: ${args.map((arg) => arg.value ?? arg.description ?? '').join(' ')}`))
    on.set('Log.entryAdded', ({ entry }) => entry.level === 'error' && !entry.url?.endsWith('/favicon.ico') && note(`${entry.text}${entry.url ? ` (${entry.url})` : ''}`))
    // Every page this view goes to, also one it is sent on to, has to be allowed.
    on.set('Fetch.requestPaused', ({ requestId, frameId, request }) => {
      const reason = frameId === frame && fence?.(request.url)
      if (!reason) return quietly('Fetch.continueRequest', { requestId })
      note(reason)
      quietly('Fetch.failRequest', { requestId, errorReason: 'Aborted' })
    })
    frame = (await send('Page.getFrameTree')).frameTree.frame.id
    await Promise.all([
      send('Page.enable'), send('Runtime.enable'), send('Log.enable'),
      send('Fetch.enable', { patterns: [{ resourceType: 'Document' }] }),
      send('Browser.setDownloadBehavior', { behavior: 'deny' }, true),
      send('Page.addScriptToEvaluateOnNewDocument', { source: ONE_VIEW }),
      resize(size),
    ])
  } catch (error) {
    endAll(child)
    throw late ? new Error('The browser did not start. Try again.') : error
  } finally {
    clearTimeout(slow)
  }

  async function resize(name) {
    const { width, height, scale } = SIZES[name] ?? SIZES.computer
    current = SIZES[name] ? name : 'computer'
    touching = current !== 'computer'
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: touching })
    await send('Emulation.setTouchEmulationEnabled', { enabled: touching, ...(touching && { maxTouchPoints: 5 }) })
  }
  const page = async (what, ...values) => {
    const { executionContextId } = await send('Page.createIsolatedWorld', { frameId: frame, worldName: 'orkovo' })
    const { result, exceptionDetails } = await send('Runtime.evaluate', { contextId: executionContextId, expression: `(${what})(...${JSON.stringify(values)})`, returnByValue: true })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }
  const shown = () => SIZES[current]
  const screencast = () => quietly('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: 1600, maxHeight: 1600, everyNthFrame: 1 })
  // Waits until the page has had time to react, and until a new page is there.
  async function settle(most = 10_000) {
    await sleep(300)
    for (const until = Date.now() + most; loading && !ended && Date.now() < until; ) await sleep(100)
  }
  const mouse = (type, x, y, more) => send('Input.dispatchMouseEvent', { type, x: x * shown().width, y: y * shown().height, ...more })
  async function tap(x, y, count = 1) {
    await mouse('mouseMoved', x, y)
    await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: count })
    await mouse('mouseReleased', x, y, { button: 'left', clickCount: count })
  }
  async function press(name, { shift, ctrl, alt, meta } = {}) {
    const [code, text] = KEYS[name] ?? [name.length === 1 ? name.toUpperCase().charCodeAt(0) : 0, name.length === 1 ? name : undefined]
    const held = (alt ? 1 : 0) + (ctrl ? 2 : 0) + (meta ? 4 : 0) + (shift ? 8 : 0)
    const plain = !ctrl && !alt && !meta
    const all = name.toLowerCase() === 'a' && (ctrl || meta)
    const key = { key: name === 'Space' ? ' ' : name, code: name.length === 1 ? (/[a-z]/i.test(name) ? `Key${name.toUpperCase()}` : '') : name, windowsVirtualKeyCode: code, modifiers: held }
    await send('Input.dispatchKeyEvent', { type: 'keyDown', ...key, ...(text && plain && { text }), ...(all && { commands: ['selectAll'] }) })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...key })
  }
  async function placed(ref) {
    const at = await page(placeOf, Number(ref))
    if (!at) throw new Error(`There is no [${ref}] in the page any more. Look again and use the new numbers.`)
    return at
  }
  async function go(to) {
    const reason = fence?.(to)
    if (reason) throw new Error(reason)
    loading = true
    const { errorText } = await send('Page.navigate', { url: to })
    if (errorText) {
      loading = false
      throw new Error(/CONNECTION_REFUSED|CONNECTION_RESET|ADDRESS_UNREACHABLE|EMPTY_RESPONSE|NAME_NOT_RESOLVED/.test(errorText) ? `Nothing answers at ${to}. Start it first, then open it again.` : `${to} could not be opened (${errorText.replace('net::', '')}).`)
    }
    await settle(20_000)
  }
  async function travel(by) {
    const { currentIndex, entries } = await send('Page.getNavigationHistory')
    const entry = entries[currentIndex + by]
    if (entry && entry.url !== 'about:blank') await send('Page.navigateToHistoryEntry', { entryId: entry.id })
  }
  const center = ({ x, y, w, h }) => [x + w / 2, y + h / 2]
  return {
    kind: 'website', platform: 'website', speaks: true,
    go, resize, settle,
    get url() { return url },
    get size() { return current },
    get shape() { return { width: shown().width, height: shown().height } },
    reload: () => send('Page.reload'),
    back: () => travel(-1),
    forward: () => travel(1),
    place: placed,
    /** What the page says and has, in lines, and what went wrong since the last time. */
    async look() {
      const { title, lines, more } = await page(outline)
      const wrong = notes
      notes = []
      return { where: `${title || 'No title'}, ${url} (${current})`, lines, more, wrong }
    },
    /** The view as it is now. A small one has one dot for each dot of the page, which is enough for an AI. */
    async picture({ small } = {}) {
      const { width, height, scale } = shown()
      const { cssVisualViewport: { pageX: x, pageY: y } } = await send('Page.getLayoutMetrics')
      const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80, optimizeForSpeed: true, ...(small && { clip: { x, y, width, height, scale: 1 / scale } }) })
      return { data: Buffer.from(data, 'base64'), width: width * (small ? 1 : scale), height: height * (small ? 1 : scale) }
    },
    /** One thing that an AI does. `x` and `y` are shares of the view, from 0 to 1. */
    async act({ action, ref, x, y, text = '', key = '' }) {
      if (action === 'back') await travel(-1)
      else if (action === 'reload') await send('Page.reload')
      else if (action === 'scroll') {
        if (ref) await placed(ref)
        else await mouse('mouseWheel', x ?? 0.5, y ?? 0.5, { deltaX: 0, deltaY: (text === 'up' ? -0.8 : 0.8) * shown().height })
      } else if (action === 'key') await press(key)
      else if (action === 'type') {
        const at = ref ? await placed(ref) : null
        if (at?.list) {
          if (!(await page(choose, Number(ref), text))) throw new Error(`[${ref}] has no choice "${text}".`)
        } else {
          if (ref) await tap(...center(at))
          else if (x !== undefined) await tap(x, y)
          await page(empty, ref ? Number(ref) : 0)
          if (text) await send('Input.insertText', { text })
          else await press('Backspace')
        }
      } else if (action === 'offline') await send('Network.emulateNetworkConditions', { offline: text !== 'off', latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
      else if (action === 'large_text') throw new Error('Only a phone has a switch for large text.')
      else {
        if (!ref && x === undefined) throw new Error('Say where: with "ref", or with "x" and "y".')
        const [atX, atY] = ref ? center(await placed(ref)) : [x, y]
        await tap(atX, atY)
      }
      await settle()
    },
    /** What the person does in the live view. */
    async input({ type, x, y, dy, text, key, held, ref, down }) {
      if (type === 'down') {
        const list = await page(listAt, x * shown().width, y * shown().height).catch(() => null)
        if (list) return { list }
        await mouse('mouseMoved', x, y)
        await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 })
      } else if (type === 'up') await mouse('mouseReleased', x, y, { button: 'left', clickCount: 1 })
      else if (type === 'move') await mouse('mouseMoved', x, y, down ? { button: 'left', buttons: 1 } : {})
      else if (type === 'scroll') await mouse('mouseWheel', x, y, { deltaX: 0, deltaY: dy })
      else if (type === 'text') await send('Input.insertText', { text: String(text).slice(0, 5000) })
      else if (type === 'key') await press(String(key).slice(0, 20), held)
      else if (type === 'choose') await page(choose, Number(ref), String(text))
    },
    watch(want) {
      if (want === watched || ended) return
      watched = want
      want ? screencast() : quietly('Page.stopScreencast')
    },
    close: () => endAll(child),
  }
}
