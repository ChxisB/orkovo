// Video 8, "Work and Personal": the switch at the top left changes the projects, tasks and chats, and each side has its
// own AI account. The chats, tasks and addresses are invented.
import { PROJECTS } from '../projects.mjs'

// The project, what was asked, and the answer.
const CHATS = [
  ['Lakeside Cabins', 'Why do some booking emails arrive twice?', 'The payment step sends one, and the booking step sends another.'],
  ['Corner Shop API', 'Explain how the stock is counted', 'Each order takes its items off the count in server.js.'],
  ['Summer Fair', 'How many helpers do we need for the stalls?', 'Two for each stall, and one more to look after the gate.'],
  ['Family Recipes', 'Make the soup recipe enough for twelve', 'Use three times the tomatoes, onion and stock.'],
]
const TASKS = [
  ['Lakeside Cabins', 'Let guests move a booking to other dates', 'code'],
  ['Team Handbook', 'Write a page about working from home', 'document'],
  ['Summer Fair', 'Draw up the plan for the day', 'document'],
  ['Family Recipes', 'Collect the cake recipes in one file', 'document'],
]

// The switch at the top left: Work, Personal, Combined.
const WORK = '[role="group"][aria-label^="Work"] button:nth-of-type(1)'
const PERSONAL = '[role="group"][aria-label^="Work"] button:nth-of-type(2)'
const shows = (words) => `document.body.innerText.includes('${words}')`
// The accounts, wide enough to keep the "Work settings" or "Personal settings" above them whole.
const ACCOUNTS = { x: 720, y: 300 }

export default {
  title: 'Two lives. One app.',
  projects: PROJECTS,
  others: true,
  emails: { work: 'sam@work.example.com', personal: 'sam@home.example.com' },
  ai: CHATS.map(([, chat, say]) => ({ chat, do: [{ say }, { result: {} }] })),

  async setup(demo) {
    const { projects } = await demo.api('GET', '/state')
    const idOf = (name) => projects.find((one) => one.name === name).id
    for (const [name, title, work] of TASKS) await demo.api('POST', '/tasks', { projectId: idOf(name), title, work })
    for (const [name, text] of CHATS) await demo.api('POST', '/chats', { project: idOf(name), text })
  },

  // The app opens on Home, as the recorder waits for its message box.
  async before(d) {
    await d.until(`(location.hash = '#/chats', true)`)
    await d.until(shows(CHATS[1][1]))
    // The tasks that wait are folded away on this page. It stays open when the side changes.
    await d.until(`([...document.querySelectorAll('button')].find((one) => one.textContent.startsWith('Up next')).click(), true)`)
    await d.until(shows(TASKS[0][1]))
    await d.pause(1.5)
    // The sidebar's meters show a dash until their first figure is there.
    await d.until(`/CPU\\s*(under|\\d)/.test(document.body.innerText)`)
    await d.move({ x: 900, y: 700 }, 0.1)
  },

  // Places are in page pixels (1280 × 800).
  async run(d) {
    const ALL = 1280 // 16:9 keeps the whole page: the switch and the lists it changes are in the sidebar
    d.say('Work on one side. Personal on the other.')
    await d.focus({ x: 420, y: 400 }, 840, 0.1, ALL)
    await d.pause(3)
    await d.move(PERSONAL)
    await d.swap(async () => {
      await d.click(PERSONAL)
      await d.wait(shows(CHATS[2][1]))
    })
    d.say('Each side has its own projects, tasks and chats.')
    await d.pause(3.5)
    await d.move('a[href="#/settings"]')
    await d.swap(async () => {
      await d.click('a[href="#/settings"]')
      await d.wait(shows('sam@home.example.com'))
    })
    d.say('And each side has its own AI account.')
    await d.focus(ACCOUNTS, 880, 0.9, ALL)
    await d.pause(2.5)
    await d.focus({ x: 450, y: 300 }, 900, 0.9, ALL)
    await d.click(WORK)
    await d.wait(shows('sam@work.example.com'))
    await d.focus(ACCOUNTS, 880, 0.9, ALL)
    await d.pause(3)
  },
}
