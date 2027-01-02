// Video 5, "All questions in one place": three tasks in three projects each ask something. Home lists them, and each answer
// takes one off the list: two by a click, one by its number key.
import { PROJECTS } from '../projects.mjs'

// In the order in which they are asked, which is the order of the list.
const ASKS = [
  { project: 'Lakeside Cabins', title: 'Let guests move their dates', question: 'How late may a guest move their dates?', options: ['Up to 7 days before', 'Up to 2 days before', 'Until they arrive'] },
  { project: 'Corner Shop API', title: 'Warn when stock runs low', question: 'When should the warning go out?', options: ['Below 10 items', 'Below 5 items', 'Only when it is gone'] },
  { project: 'Team Handbook', title: 'Write the page about sick days', question: 'Who should hear about it first?', options: ['Their manager', 'The whole team'] },
]

export default {
  title: 'Every question. One list.',
  projects: PROJECTS,
  ai: ASKS.flatMap(({ title, question, options }) => [
    { task: title, once: true, do: [{ result: { status: 'question', summary: 'One thing to ask before the plan.', question, options } }] },
    // What the app says when the answer is there. The task then stays at work.
    { chat: `My answer to "${question}"`, do: [{ cue: 'never' }] },
  ]),

  async setup(demo) {
    const { projects } = await demo.api('GET', '/state')
    for (const { project, title } of ASKS) {
      const { id: projectId } = projects.find((one) => one.name === project)
      const { id } = await demo.api('POST', '/tasks', { projectId, title, start: true })
      for (const end = Date.now() + 20_000; !(await demo.api('GET', `/tasks/${id}`)).runs.some((run) => run.question); ) {
        if (Date.now() > end) throw new Error(`No question came from: ${title}`)
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
    }
  },

  // The sidebar's meters show a dash until their first figure is there.
  before: (d) => d.until(`/CPU\\s*(under|\\d)/.test(document.body.innerText)`),

  // Places are in page pixels (1280 × 800).
  async run(d) {
    const left = (count) => d.wait(`document.querySelectorAll('[aria-label="Needs you"] li').length === ${count}`)
    d.say('Many tasks. One list of questions.')
    await d.focus({ x: 768, y: 400 }, 740, 0.9, 1020) // 16:9 leaves the sidebar out whole
    await d.pause(3.2)
    d.say('Answer with a click.')
    await d.pause(0.6)
    await d.click('text:Up to 2 days before')
    await left(2)
    await d.pause(1.2)
    // The pointer gets out of the way, so that the key is seen to answer.
    await d.move({ x: 1060, y: 620 })
    d.say('Or just press 2.')
    await d.pause(0.8)
    // Tab goes to the next question, first to its task and then to its answers. There, 2 is the second answer.
    await d.press('Tab')
    await d.pause(0.5)
    await d.press('Tab')
    await d.pause(0.9)
    await d.press('2')
    await left(1)
    await d.pause(1.8)
    await d.click('text:Their manager')
    await d.wait(`document.body.innerText.includes('Nothing needs you')`)
    d.say('All answered, and the work goes on.')
    await d.pause(3.4)
  },
}
