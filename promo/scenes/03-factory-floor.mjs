// Video 3, "Factory floor": one task goes from plan to build to test. The test finds a problem, the work goes back with the
// amber flag, is fixed, passes and is ready to check.
import { PROJECTS } from '../projects.mjs'

const TASK = 'Send guests a reminder the day before'
// The three machines, in the panel on the right (page pixels).
const FLOOR = { x: 955, y: 390 }

const STEPS = [['plan', 'Plan'], ['build', 'Build'], ['test', 'Test']].map(([id, name]) => ({ id, kind: id, name, effort: 'medium', ...(id === 'test' && { back: 'build', max: 3 }) }))

// One run of a step: what it does, then it waits for the recorder before it hands in its result.
const run = (step, cue, result, ...tools) => ({
  task: TASK,
  step,
  once: true,
  do: [...tools.flatMap(([tool, input]) => [{ pause: 500 }, { tool, input }]), { cue }, { result }],
})

export default {
  title: 'Meet the factory floor.',
  projects: PROJECTS,
  ai: [
    run('Plan this task', 'planned', { status: 'done', summary: 'Every morning, the guests who arrive tomorrow get an email.', plan: '## Plan\n\n1. Find the bookings that start tomorrow.\n2. Email each guest the arrival details.' },
      ['Read', { file_path: 'src/emails.js' }]),
    run('Do this piece of work', 'built', { status: 'done', summary: 'The reminder goes out the day before arrival.' },
      ['Write', { file_path: 'src/reminders.js' }], ['Edit', { file_path: 'src/emails.js' }]),
    run('Check that this task works', 'tested', { status: 'problem', summary: 'A guest who cancelled still gets the reminder.' },
      ['Bash', { command: 'npm test' }]),
    run('Do this piece of work', 'fixed', { status: 'done', summary: 'Cancelled bookings are left out.' },
      ['Edit', { file_path: 'src/reminders.js' }]),
    run('Check that this task works', 'passed', { status: 'done', summary: 'Only guests who are coming get the reminder.' },
      ['Bash', { command: 'npm test' }]),
  ],

  async setup(demo) {
    const { projects } = await demo.api('GET', '/state')
    const { id: projectId } = projects.find((one) => one.name === 'Lakeside Cabins')
    // A short line of three steps, with no stop after the plan.
    await demo.api('PATCH', `/projects/${projectId}`, { overrides: { approvePlan: false, steps: STEPS } })
    const { id } = await demo.api('POST', '/tasks', { projectId, title: TASK, start: true })
    demo.url += `#/tasks/${id}/floor`
  },

  async before(d) {
    // Without the sidebar the floor is wider.
    await d.until(`(document.querySelector('[data-sidebar="trigger"]').click(), true)`)
    // The floor stands still for a person who asks for less motion.
    await d.until(`matchMedia('(prefers-reduced-motion: no-preference)').matches`, 1)
    await d.pause(0.8)
    // Nothing is pressed in this one, so the pointer waits in a corner.
    await d.move({ x: 1262, y: 786 }, 0.1)
  },

  // Places are in page pixels (1280 × 800).
  async run(d) {
    const shows = (machine) => d.wait(`document.querySelector('button[aria-label="${machine}"]')`)
    d.say('Your work moves down the line. Mistakes go back.')
    // In 16:9 only the floor itself, which is the right half of the page.
    await d.focus(FLOOR, 570, 0.9, 660)
    await shows('Plan, working')
    await d.pause(2.4)
    d.cue('planned')
    await shows('Build, working')
    await d.pause(3)
    d.cue('built')
    await shows('Test, working')
    await d.pause(2.6)
    d.cue('tested')
    await shows('Build, fixing')
    d.say('The test found a problem. Back it goes.')
    await d.pause(4.4)
    d.cue('fixed')
    await shows('Test, working')
    await d.pause(2.6)
    d.cue('passed')
    await shows('Test, done')
    // Not "finished": the task is finished only when the person says that it is good.
    d.say('Fixed, passed and ready for you to check.')
    await d.pause(3)
  },
}
