// Video 2, "See the change first": a task waits for a yes to its plan. Its map shows the code as it is and as it is planned,
// a box shows its code, and one press starts the build.
import { PROJECTS } from '../projects.mjs'

const TASK = 'Add gift cards to checkout'
// The middle of the question card: its words sit left of it, and the close view would cut the card.
const QUESTION = { x: 490, y: 520 }

const node = (id, lane, label, file, change, code, plannedCode, detail) => ({ id, lane, label, file, line: 1, change, detail, ...(code && { code }), ...(plannedCode && { plannedCode }) })
const edge = (from, to, change = 'same') => ({ from, to, change })

const MAP = {
  lanes: ['Booking page', 'Booking code', 'Kept and sent'],
  nodes: [
    node('dates', 'Booking page', 'Guest picks dates', 'index.html', 'same', '<input type="date" name="arrive">\n<input type="date" name="leave">', '', 'The guest says when they arrive and leave.'),
    node('box', 'Booking page', 'Gift card box', 'src/gift-card-box.js', 'added', '', 'export const giftCardBox = (onCode) => {\n  const box = document.querySelector("#gift-card")\n  box.onchange = () => onCode(box.value)\n}', 'A new field for the code on the card.'),
    node('free', 'Booking code', 'Check the dates', 'src/calendar.js', 'same', 'export const isFree = (bookings, day) =>\n  !bookings.some((booking) => booking.days.includes(day))', '', 'A taken day cannot be booked again.'),
    node('card', 'Booking code', 'Check the gift card', 'src/gift-cards.js', 'added', '', 'export function cardValue(cards, code) {\n  const card = cards.get(code.trim().toUpperCase())\n  return card && !card.used ? card.value : 0\n}', 'An unknown or used card is worth nothing.'),
    node('total', 'Booking code', 'Work out the total', 'src/checkout.js', 'changed', 'export const total = (nights, price) =>\n  nights * price', 'export const total = (nights, price, card = 0) =>\n  Math.max(0, nights * price - card)', 'The card comes off the price, and the total never goes below zero.'),
    node('cards', 'Kept and sent', 'Gift card balances', 'src/balances.js', 'added', '', 'export const cards = new Map()', 'Which cards were sold, and what is left on them.'),
    node('email', 'Kept and sent', 'Confirmation email', 'src/emails.js', 'changed', 'export const confirmation = (guest) =>\n  `Hello ${guest.name}, your cabin is booked.`', 'export const confirmation = (guest, card = 0) =>\n  `Hello ${guest.name}, your cabin is booked.` +\n  (card ? ` Your gift card paid £${card}.` : "")', 'The email says what the gift card paid.'),
  ],
  edges: [edge('dates', 'free'), edge('free', 'total'), edge('box', 'card', 'added'), edge('card', 'cards', 'added'), edge('card', 'total', 'added'), edge('total', 'email')],
}

const PLAN = `## Gift cards at checkout

1. Add a box for the gift card code.
2. Check the code and take its value off the total.
3. Say in the confirmation email what the card paid.`

export default {
  title: 'See the change first.',
  projects: PROJECTS,
  ai: [
    { task: TASK, step: 'Plan this task', do: [{ result: { status: 'done', summary: 'Guests type a gift card code at checkout, and it comes off the total.', plan: PLAN, map: MAP } }] },
    {
      task: TASK, step: 'Do this piece of work', do: [
        { pause: 500 }, { tool: 'Read', input: { file_path: 'src/checkout.js' } },
        { pause: 900 }, { tool: 'Write', input: { file_path: 'src/gift-cards.js' } },
        { pause: 900 }, { tool: 'Edit', input: { file_path: 'src/checkout.js' } },
        { cue: 'never' },
      ],
    },
  ],

  async setup(demo) {
    const { projects } = await demo.api('GET', '/state')
    const { id } = await demo.api('POST', '/tasks', { projectId: projects.find((one) => one.name === 'Lakeside Cabins').id, title: TASK, start: true })
    for (let tries = 0; !(await demo.api('GET', `/tasks/${id}`)).runs.some((run) => run.question?.kind === 'plan'); tries++) {
      if (tries > 100) throw new Error('The plan never asked for an OK.')
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    demo.url += `#/tasks/${id}`
  },

  // Without the sidebar the map has room for its three lanes.
  async before(d) {
    await d.until(`(document.querySelector('[data-sidebar="trigger"]').click(), true)`)
    await d.pause(0.8)
  },

  // Places are in page pixels (1280 × 800).
  async run(d) {
    d.say('See the change before it is built.')
    await d.focus(QUESTION, 760)
    await d.pause(1.6)
    await d.focus({ x: 960, y: 250 }, 700)
    await d.click('text:Flow map')
    await d.until(`document.querySelector('[aria-label="Which version"]')`)
    await d.pause(0.4)
    await d.click('text:Current')
    await d.pause(1.3)
    await d.click('text:Planned')
    d.say('Green is new. Amber changes.')
    await d.pause(2.6)
    await d.click('button[title^="Work out the total"]')
    d.say('Press a box to see its code.')
    await d.focus({ x: 960, y: 520 }, 680)
    await d.pause(3.2)
    d.say('Happy with it? Then it builds.')
    // The flow map is open now, so the question is at the left: 640 across holds its whole card.
    await d.focus({ x: 320, y: 520 }, 640)
    await d.pause(1) // the camera rests on the question before it is answered
    await d.click('text:Build it')
    // The build's own log is at the left of the chat.
    await d.focus({ x: 378, y: 400 }, 755)
    await d.wait(`/Building/.test(document.body.innerText)`)
    await d.pause(2.8)
  },
}
