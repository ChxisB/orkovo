// Plays a scene in the app and keeps every picture with its time, and where the pointer was.
import fs from 'node:fs'
import path from 'node:path'
import { openChrome } from './chrome.mjs'

export const PAGE = { width: 1280, height: 800, scale: 2 }
const pause = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000))
const now = () => Date.now() / 1000
const ease = (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2)
const KEYS = { Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }, Tab: { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }, 2: { key: '2', code: 'Digit2', windowsVirtualKeyCode: 50, text: '2' } }
// An element by CSS selector, or `text:Words` for the smallest element that shows them.
const find = (query) => (query.startsWith('text:')
  ? `[...document.querySelectorAll('body *')].filter((el) => el.innerText?.includes(${JSON.stringify(query.slice(5))})).at(-1)`
  : `document.querySelector(${JSON.stringify(query)})`)

export async function record(scene, demo) {
  const folder = path.join(demo.room, 'take')
  fs.mkdirSync(folder)
  const chrome = await openChrome(path.join(demo.room, 'chrome'), PAGE)
  const take = { frames: [], pointer: [], clicks: [], focus: [], captions: [], swaps: [] }
  const skips = [] // waiting that is cut out
  let at = { x: PAGE.width * 0.72, y: PAGE.height * 0.78 }
  let typed = 0

  const until = async (expression, seconds = 20) => {
    for (const end = now() + seconds; !(await chrome.evaluate(`Boolean(${expression})`).catch(() => false)); await pause(0.05))
      if (now() > end) throw new Error(`The page never showed: ${expression}`)
  }
  const box = async (query) => {
    await until(find(query))
    return chrome.evaluate(`(() => { const r = ${find(query)}.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height } })()`)
  }
  const mouse = (type, more) => chrome.send('Input.dispatchMouseEvent', { type, ...at, ...more })

  const director = {
    pause,
    until,
    cue: demo.cue,
    say: (text) => take.captions.push({ t: now(), text }),
    /** `act` changes the whole page: the old one is held until the new one is there, and then the stage slides them. */
    async swap(act) {
      const from = now()
      await act()
      await pause(0.15) // the new page is painted
      take.swaps.push({ from, t: now() })
    },
    /**
     * Where to look from now on: an element or a point, how many page pixels wide the close view (9:16) is, how long it
     * takes to get there, and how wide the 16:9 view is when a little wider than the close one is not right.
     */
    async focus(where, width = 640, seconds = 0.9, wide) {
      const { x, y } = typeof where === 'string' ? await box(where) : where
      take.focus.push({ t: now(), x, y, w: width, seconds, wide })
    },
    async move(where, seconds = 0.7) {
      const to = typeof where === 'string' ? await box(where) : where
      const from = at
      const start = now()
      for (let k = 0; k < 1; ) {
        k = Math.min(1, (now() - start) / seconds)
        at = { x: from.x + (to.x - from.x) * ease(k), y: from.y + (to.y - from.y) * ease(k) }
        take.pointer.push({ t: now(), ...at })
        await mouse('mouseMoved')
        await pause(1 / 60)
      }
    },
    async click(where) {
      await director.move(where)
      take.clicks.push(now())
      await mouse('mousePressed', { button: 'left', clickCount: 1 })
      await pause(0.08)
      await mouse('mouseReleased', { button: 'left', clickCount: 1 })
    },
    async type(text, perSecond = 32) {
      for (const letter of text) {
        await chrome.send('Input.insertText', { text: letter })
        // A hand is not even. The same unevenness every time.
        await pause((0.6 + ((++typed * 7) % 10) / 12) / perSecond)
      }
    },
    async press(name) {
      await chrome.send('Input.dispatchKeyEvent', { type: 'keyDown', ...KEYS[name] })
      await chrome.send('Input.dispatchKeyEvent', { type: 'keyUp', ...KEYS[name] })
    },
    /** Waits for the page. What takes longer than `keep` seconds is cut from the video. */
    async wait(expression, keep = 0.4) {
      const from = now()
      await until(expression)
      if (now() - from > keep + 0.1) skips.push([from + keep, now() - 0.05])
    },
  }

  try {
    await chrome.send('Page.navigate', { url: demo.url })
    await until(`document.querySelector('textarea') && document.fonts.status === 'loaded'`)
    take.version = await chrome.evaluate(`fetch('/api/state').then((answer) => answer.json()).then((state) => state.version)`)
    await pause(2) // the plan's figures and the project list arrive
    await mouse('mouseMoved')
    await scene.before?.(director) // what should be done before the first picture

    const saved = []
    chrome.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      chrome.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
      const file = path.join(folder, `${String(take.frames.length).padStart(5, '0')}.jpg`)
      take.frames.push({ t: metadata.timestamp, file })
      saved.push(fs.promises.writeFile(file, data, 'base64'))
    })
    await chrome.send('Page.startScreencast', { format: 'jpeg', quality: 95, maxWidth: PAGE.width * PAGE.scale, maxHeight: PAGE.height * PAGE.scale })
    // A still page sends no pictures by itself.
    await chrome.evaluate(`new Promise((done) => { document.body.style.outline = '0 solid'; requestAnimationFrame(() => { document.body.style.outline = ''; done() }) })`)
    await pause(0.3)
    const start = now()
    take.pointer.push({ t: start, ...at })
    await scene.run(director)
    const end = now()
    await chrome.send('Page.stopScreencast')
    await Promise.all(saved)
    if (!take.frames.length) throw new Error('No pictures were recorded.')
    return cut(take, start, end, skips)
  } finally {
    await chrome.close()
  }
}

/** Times from the start of the video, with the waiting taken out. */
export function cut(take, start, end, skips) {
  const time = (t) => skips.reduce((left, [from, to]) => left - Math.max(0, Math.min(t, to) - from), t) - start
  const moved = (item) => ({ ...item, t: time(item.t) })
  return {
    ...take,
    duration: time(end),
    frames: take.frames.map(moved),
    pointer: take.pointer.map(moved),
    focus: take.focus.map(moved),
    captions: take.captions.map(moved),
    swaps: take.swaps.map(({ from, t }) => ({ from: time(from), t: time(t) })),
    clicks: take.clicks.map(time),
  }
}
