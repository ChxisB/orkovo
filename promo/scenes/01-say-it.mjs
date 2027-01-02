// Video 1, "Say it, get tasks": one message on Home becomes three tasks, and they start.
import { PROJECTS } from '../projects.mjs'

const MESSAGE = 'Add gift cards to the booking site, send guests a reminder the day before, and fix the slow calendar.'
const ANSWER = 'I split this into three tasks. Each one starts with a plan for you to OK.'
const TASKS = ['Add gift cards to the booking site', 'Send guests a reminder the day before', 'Fix the slow calendar']

// A task that stays at work: [milliseconds before it, tool, what it is about].
const working = (task, ...steps) => ({
  task,
  do: [...steps.flatMap(([ms, tool, about]) => [{ pause: ms }, { tool, input: tool === 'Read' ? { file_path: about } : { pattern: about } }]), { cue: 'never' }],
})

export default {
  title: 'Say it. Get tasks.',
  projects: PROJECTS,
  ai: [
    { chat: 'gift cards', do: [
      { title: 'Gift cards, reminders and the calendar' },
      { cue: 'answer' },
      { stream: ANSWER },
      { say: `${ANSWER}\n\n${TASKS.map((task) => `FACTORY: ${task}`).join('\n')}` },
      { result: {} },
    ] },
    working('gift cards', [300, 'Read', 'README.md'], [2600, 'Grep', 'total'], [2600, 'Read', 'src/checkout.js']),
    working('reminder', [500, 'Grep', 'confirmation'], [3600, 'Read', 'src/emails.js'], [2600, 'Read', 'package.json']),
    working('calendar', [700, 'Read', 'src/calendar.js'], [4300, 'Grep', 'bookings'], [2000, 'Read', 'index.html']),
  ],

  // The sidebar's meters show a dash until their first figure is there.
  before: (d) => d.until(`/CPU\\s*(under|\\d)/.test(document.body.innerText)`),

  // Places are in page pixels (1280 × 800).
  async run(d) {
    const MAIN = 1020 // 16:9 leaves the sidebar out whole: half of one looks like a mistake
    d.say('One message in. A list of tasks out.')
    // 740 across holds the whole message box, so the close view never cuts the message.
    await d.focus({ x: 770, y: 200 }, 740, 0.9, MAIN)
    await d.pause(0.9)
    await d.click({ x: 900, y: 196 })
    await d.type(MESSAGE)
    d.say('Ask for work, and it switches to Factory.')
    await d.pause(2.4)
    await d.swap(async () => {
      await d.press('Enter')
      await d.wait(`location.hash.startsWith('#/chats/') && document.body.innerText.includes('Working')`)
    })
    // Said as soon as the chat is there: its message box reads "Normal", which is not what the caption before says.
    d.say('Your message becomes three tasks.')
    // 880 across holds the whole chat column, so neither the message nor the answer is cut.
    await d.focus({ x: 770, y: 570 }, 880, 0.9, MAIN)
    await d.pause(1.2)
    d.cue('answer')
    await d.wait(`document.body.innerText.includes('3 TODOs added')`, 1.5)
    await d.pause(1.6)
    await d.click('text:3 TODOs added')
    await d.wait(`document.body.innerText.includes('0 of 3')`)
    await d.pause(0.5) // the click is seen before the camera leaves it
    await d.focus({ x: 1110, y: 240 }, 540, 0.9, MAIN)
    d.say('They start at once, each with its own plan.')
    await d.move({ x: 900, y: 330 })
    await d.pause(2.6)
    d.say('Nothing is built until you OK the plan.')
    await d.pause(3)
  },
}
