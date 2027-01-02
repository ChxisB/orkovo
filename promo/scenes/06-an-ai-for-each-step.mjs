// Video 6, "A different AI for each step": in the factory of Lakeside Cabins the review goes to OpenAI and the test to
// Google. Then a task that ran with the three of them says at every step who did it.
import { PROJECTS } from '../projects.mjs'

const TASK = 'Send guests a reminder the day before'
const STEPS = [['plan', 'Plan'], ['build', 'Build'], ['review', 'Code review'], ['test', 'Test']].map(([id, name]) => ({ id, kind: id, name, effort: 'medium', ...(['review', 'test'].includes(id) && { back: 'build', max: 2 }) }))
const WHO = { review: 'openai', test: 'google' }

const run = (step, result, ...tools) => ({ task: TASK, step, do: [...tools.flatMap(([tool, input]) => [{ pause: 300 }, { tool, input }]), { result }] })

// A row of the factory, and the choice of AI in the form that it opens (1 Claude, 2 OpenAI, 3 Google, 4 OpenCode).
const row = (name, word = 'Change') => `button[aria-label="${word} ${name}"]`
const who = (number) => `[role="group"][aria-label="Who does it"] button:nth-child(${number})`

// Scrolls the page until the factory's heading is at the top.
const FACTORY = `[...document.querySelectorAll('h2, h3')].find((one) => one.textContent.startsWith('How the work is done'))`

let project
let task

export default {
  title: 'An AI for every step.',
  projects: PROJECTS,
  others: true,
  ai: [
    run('Plan this task', { status: 'done', summary: 'Every morning, the guests who arrive the next day get an email.', plan: '## Plan\n\n1. Find the bookings that start tomorrow.\n2. Email each guest the arrival details.' },
      ['Read', { file_path: 'src/emails.js' }]),
    run('Do this piece of work', { status: 'done', summary: 'The reminder goes out the day before arrival.' },
      ['Write', { file_path: 'src/reminders.js', content: "// Who gets a reminder today.\nexport const due = (bookings, tomorrow) => bookings.filter((one) => one.from === tomorrow && !one.cancelled)\n" }]),
    run('Review the changes', { status: 'done', summary: 'I read the new code and what calls it. Nothing needs fixing.' },
      ['Bash', { command: 'git status' }]),
    run('Check that this task works', { status: 'done', summary: 'The tests pass. Only guests who are coming get the reminder.' },
      ['Bash', { command: 'npm test' }]),
  ],

  async setup(demo) {
    const { projects } = await demo.api('GET', '/state')
    const { id: projectId } = projects.find((one) => one.name === 'Lakeside Cabins')
    project = projectId
    const set = (steps) => demo.api('PATCH', `/projects/${projectId}`, { overrides: { approvePlan: false, steps } })
    // A task that has run already, with OpenAI on the review and Google on the test.
    await set(STEPS.map((step) => ({ ...step, provider: WHO[step.id] })))
    ;({ id: task } = await demo.api('POST', '/tasks', { projectId, title: TASK, start: true }))
    for (let tries = 0, done = 0; done < STEPS.length; tries++) {
      const { tasks } = await demo.api('GET', '/state')
      const { runs, status } = tasks.find((one) => one.id === task)
      done = runs.filter((one) => one.status === 'done').length
      if (tries > 300) throw new Error(`The task did not finish: ${status}, ${JSON.stringify(runs.map((one) => [one.step, one.status, one.error]))}`)
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    // Back to Claude everywhere, so the video can choose them.
    await set(STEPS)
  },

  // The app opens on Home, as the recorder waits for its message box.
  async before(d) {
    await d.until(`(location.hash = '#/projects/${project}/factory', true)`)
    await d.until(`document.querySelector('${row('Test')}')`)
    await d.until(`(${FACTORY}.scrollIntoView(), true)`)
    await d.until(`(document.querySelector('[data-sidebar="trigger"]').click(), true)`)
    await d.pause(0.8)
    await d.move({ x: 1100, y: 690 }, 0.1)
  },

  // Places are in page pixels (1280 × 800). STEPS_VIEW is close on the four steps, CARD shows the factory from side to side.
  async run(d) {
    const STEPS_VIEW = { x: 585, y: 400 }
    const CARD = { x: 640, y: 400 }
    const ALL = 1280 // 16:9 keeps the whole page: the choice of AI opens at its bottom edge
    d.say('Claude builds. OpenAI reviews. Google tests.')
    await d.focus(STEPS_VIEW, 750, 0.1, ALL)
    await d.pause(2)
    await d.focus(CARD, 864, 0.9, ALL)
    await d.click(row('Code review'))
    await d.pause(0.6)
    await d.click(who(2))
    await d.pause(1.6)
    await d.click(row('Code review', 'Close'))
    await d.pause(0.5)
    await d.click(row('Test'))
    // The last step's choice opens below the window: bring all of it into view.
    await d.until(`(document.querySelector('${who(3)}').scrollIntoView({ behavior: 'smooth', block: 'center' }), true)`)
    await d.pause(0.9)
    await d.click(who(3))
    d.say('Choose the AI for each step.')
    await d.pause(2)
    await d.click(row('Test', 'Close'))
    await d.until(`(${FACTORY}.scrollIntoView({ behavior: 'smooth' }), true)`)
    await d.focus(STEPS_VIEW, 750, 0.9, ALL)
    await d.pause(2.6)

    await d.swap(async () => {
      await d.until(`(location.hash = '#/tasks/${task}', true)`)
      await d.wait(`document.body.innerText.includes('Only guests who are coming')`, 0.2)
    })
    d.say('Each step says who did it.')
    await d.focus({ x: 490, y: 500 }, 740, 0.1)
    await d.pause(1)
    await d.click('text:How it was made')
    await d.pause(1)
    // On to the review and the test, which are below.
    await d.until(`([...document.querySelectorAll('[data-who]')].find((one) => one.textContent.includes('OpenAI')).scrollIntoView({ behavior: 'smooth', block: 'center' }), true)`)
    await d.pause(3.8)
  },
}
