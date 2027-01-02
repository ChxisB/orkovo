// Video 4, "Live view": the AI opens the made-up booking page in promo/site, tries it and finds that the total is wrong.
// The live view and its tools are Orkovo's own; only the answers of the AI are scripted.
import fs from 'node:fs'
import http from 'node:http'
import { PROJECTS } from '../projects.mjs'

const TASK = 'Try the new booking page'
const PORT = 5180
// What the tools point at, as the numbers that `look` gives to the parts of the page, in their order.
const PART = { boathouse: 1, friday: 5, sunday: 7, total: 11 }

// The pauses give the watcher time to follow.
const tap = (ref) => [{ live: 'do', input: { action: 'tap', ref } }, { pause: 1500 }]
const check = (id, result, note, ref) => [{ live: 'check', input: { id, result, note, ...(ref && { ref }) } }, { pause: 2200 }]

export default {
  title: 'It tests your website.',
  projects: PROJECTS,
  ai: [{
    task: TASK,
    step: 'Try this out',
    do: [
      { live: 'plan_checks', input: { kind: 'website', name: 'Booking page', checks: [
        { title: 'Pick the Boathouse', about: 'Press the cabin. It should be marked.' },
        { title: 'Two nights, Friday to Sunday', about: 'Press both days. It should say 2 nights.' },
        { title: 'Total matches the price', about: '2 nights at £80 should cost £160.' },
      ] } },
      { cue: 'open' },
      { live: 'open', input: { address: `http://localhost:${PORT}/` } },
      { pause: 3500 }, // about half of it passes before the first picture
      ...tap(PART.boathouse),
      ...check('1', 'pass', 'The Boathouse is marked.'),
      ...tap(PART.friday),
      ...tap(PART.sunday),
      ...check('2', 'pass', 'It says 2 nights.'),
      { pause: 800 },
      ...check('3', 'problem', 'Shows £200. 2 nights at £80 is £160.', PART.total),
      { cue: 'never' },
    ],
  }],

  async setup(demo) {
    // Only this computer can reach the page, and it is gone when the recording ends.
    const site = http.createServer((_, answer) => answer.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(fs.readFileSync(new URL('../site/index.html', import.meta.url))))
    await new Promise((resolve, reject) => site.once('error', reject).listen(PORT, '127.0.0.1', resolve))
    site.unref()

    const { projects } = await demo.api('GET', '/state')
    const { id: projectId } = projects.find((one) => one.name === 'Lakeside Cabins')
    const { id } = await demo.api('POST', '/tasks', { projectId, title: TASK, tryOut: true, start: true })
    demo.url += `#/tasks/${id}/live`
  },

  async before(d) {
    // The live view takes the whole window, with the checks next to the website.
    await d.until(`document.querySelector('[aria-label="Live view"] aside')`)
    await d.until(`(document.querySelector('button[aria-label="Enlarge"]').click(), true)`)
    // Without the sidebar the website is bigger.
    await d.until(`(document.querySelector('[data-sidebar="trigger"]').click(), true)`)
    await d.pause(0.8)
    // The page is open before the first picture, so the video does not start on an empty view.
    d.cue('open')
    await d.until(`[...document.querySelectorAll('button')].some((one) => one.innerText.includes('Take over'))`)
    await d.pause(0.5)
    // The person's pointer waits in a corner, so the only one on the website is the one that works there.
    await d.move({ x: 1268, y: 792 }, 0.1)
    await d.pause(0.3)
  },

  // Places are in page pixels (1280 × 800).
  async run(d) {
    // Nothing is cut after the page is there: here the waiting is what there is to watch.
    const ticked = (count) => d.wait(`document.querySelector('[aria-label="What is checked"]').innerText.includes('${count} of 3 passed')`, 30)
    const website = { x: 470, y: 455 }
    const checks = { x: 1000, y: 300 }
    d.say('It opens the website and tries it for you.')
    await d.focus(website, 640)
    await ticked(1)
    d.say('Each check is ticked off as it goes.')
    await d.focus(checks, 560)
    await d.pause(1.8)
    await d.focus(website, 640)
    await ticked(2)
    await d.focus(checks, 560)
    await d.wait(`document.body.innerText.includes('Problem found')`, 30)
    d.say('The price is wrong, and it says where.')
    await d.pause(0.8)
    await d.focus({ x: 475, y: 520 }, 610)
    // The app takes the mark away again 6 seconds after the check, so the video ends before that.
    await d.pause(3.8)
  },
}
