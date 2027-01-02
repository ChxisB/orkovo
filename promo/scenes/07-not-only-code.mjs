// Video 7, "Not only code": a research task in the Personal project Summer Fair. Its Check step looks up every fact in
// its source, then the finished document has the answer. The parks and their files are invented.
import { PROJECTS } from '../projects.mjs'

const TASK = 'Which of our three parks fits 400 people and allows music after 8 pm?'

// Each park on its own line, so that a fact can name the line it comes from (the first one is line 5).
const list = (title, about, lines) => `# ${title}\n\n${about}\n\n${lines.map((line) => `- ${line}`).join('\n')}\n`
const SIZES = ['Bramblewick Green: up to 250 people', 'Otterby Meadow: up to 600 people', 'Kettle Rise: up to 450 people']
const RULES = ['Bramblewick Green: music until 11 pm', 'Otterby Meadow: music until 10 pm', 'Kettle Rise: music until 8 pm']

const NOTES = `# Parks for the summer fair

We need room for 400 people and music after 8 pm.

## Otterby Meadow

It takes up to 600 people, and music may play until 10 pm.

## Bramblewick Green

It takes up to 250 people, so it is too small.

## Kettle Rise

It takes up to 450 people, but music must stop at 8 pm.
`

const ANSWER = `# Hold the fair in Otterby Meadow

It is the only one of our three parks that takes 400 people and allows music after 8 pm.

- **Otterby Meadow** takes up to 600 people. Music may play until 10 pm.
- **Bramblewick Green** takes up to 250 people, so it is too small.
- **Kettle Rise** takes up to 450 people, but music must stop at 8 pm.

Sources: park-sizes.md and park-rules.md
`

// A fact of the notes: what it says, the words in the notes, and the line of the source that says it.
const FACTS = [
  ['Otterby Meadow takes up to 600 people.', 'It takes up to 600 people', 'park-sizes.md', SIZES, 1],
  ['Music in Otterby Meadow may play until 10 pm.', 'music may play until 10 pm', 'park-rules.md', RULES, 1],
  ['Bramblewick Green takes up to 250 people.', 'It takes up to 250 people', 'park-sizes.md', SIZES, 0],
  ['Kettle Rise takes up to 450 people.', 'It takes up to 450 people', 'park-sizes.md', SIZES, 2],
  ['Music in Kettle Rise stops at 8 pm.', 'music must stop at 8 pm', 'park-rules.md', RULES, 2],
].map(([fact, words, from, lines, at]) => ({ words, source: { fact, from, place: `line ${at + 5}`, quote: lines[at] } }))

const check = (id, note) => [{ live: 'check', input: { id, result: 'pass', note } }, { pause: 500 }]
const done = (summary, more) => ({ result: { status: 'done', summary, ...more } })

// The list of facts next to the document: how many have their tick, and scrolling to the card that gets one next.
const LIST = `document.querySelector('[aria-label="Facts"]')`
const ticked = (count) => `(${LIST}.innerText.match(/Matches the document/g) ?? []).length >= ${count}`
const show = (at) => `(${LIST}.scrollTo({ top: ${LIST}.children[${at}].getBoundingClientRect().top - ${LIST}.getBoundingClientRect().top + ${LIST}.scrollTop - 230, behavior: 'smooth' }), true)`

let task

export default {
  title: 'Facts, checked.',
  projects: PROJECTS.map((project) => (project.name !== 'Summer Fair' ? project : { ...project, files: {
    ...project.files,
    'park-sizes.md': list('Park sizes', 'The most people each park takes for an event.', SIZES),
    'park-rules.md': list('Park rules', 'When amplified music has to stop.', RULES),
  } })),
  ai: [
    { task: TASK, step: 'Plan this research', do: [
      done('Three questions to answer.', { plan: '## Questions\n\n1. How many people does each park take?\n2. Until when may music play in each?\n3. Which park does both?' }),
    ] },
    // The Research and the Report step get the same words, so each entry answers once, in this order.
    { task: TASK, step: 'Do this piece of work', once: true, do: [
      { tool: 'Read', input: { file_path: 'park-sizes.md' } },
      { tool: 'Read', input: { file_path: 'park-rules.md' } },
      { tool: 'Write', input: { file_path: 'parks.md', content: NOTES } },
      done('Otterby Meadow does both.', { files: ['parks.md'], sources: FACTS.map((one) => one.source) }),
    ] },
    { task: TASK, step: 'Check the findings', do: [
      { live: 'plan_checks', input: { kind: 'document', name: 'Parks for the fair', file: 'parks.md', checks: [
        { title: 'Room for 400 people', about: 'The park takes at least 400.' },
        { title: 'Music after 8 pm', about: 'The park allows it.' },
        { title: 'Every fact has its source', about: 'Each one is in the file it names.' },
      ] } },
      { cue: 'facts' },
      ...FACTS.flatMap((one, at) => [{ live: 'fact', input: { source: at + 1, result: 'match', words: one.words } }, { pause: 1100 }]),
      ...check('1', 'Otterby Meadow takes up to 600.'),
      ...check('2', 'Music may play there until 10 pm.'),
      ...check('3', 'All 5 facts match their source.'),
      { cue: 'report' },
      done('All 5 facts are in their sources.'),
    ] },
    { task: TASK, step: 'Do this piece of work', once: true, do: [
      { tool: 'Write', input: { file_path: 'answer.md', content: ANSWER } },
      done('Otterby Meadow is the one park that does both.', { files: ['answer.md'], result: { title: 'Otterby Meadow fits 400 people, with music after 8 pm.', text: 'It takes up to 600 people and music may play until 10 pm. The other two parks do not do both.', before: [], same: '', checks: [], asked: [] } }),
    ] },
  ],

  async setup(demo) {
    const { projects } = await demo.api('GET', '/state')
    const { id: projectId } = projects.find((one) => one.name === 'Summer Fair')
    await demo.api('PATCH', `/projects/${projectId}`, { overrides: { approvePlan: false } })
    ;({ id: task } = await demo.api('POST', '/tasks', { projectId, title: TASK, work: 'research', start: true }))
  },

  // The app opens on Home, as the recorder waits for its message box.
  async before(d) {
    await d.until(`(location.hash = '#/tasks/${task}/live', true)`)
    await d.until(`document.querySelector('[aria-label="Live view"] aside')`)
    await d.until(`(document.querySelector('button[aria-label="Enlarge"]').click(), true)`)
    await d.until(`(document.querySelector('[data-sidebar="trigger"]').click(), true)`)
    await d.until(`document.querySelector('[aria-label="Where the facts come from"]')`)
    await d.pause(0.8)
    await d.move({ x: 1268, y: 792 }, 0.1)
  },

  // Places are in page pixels (1280 × 800). Nothing is cut while the facts are checked: that is what there is to watch.
  async run(d) {
    d.say('Not only code. Research, with every fact checked.')
    // The question, the document and its sources.
    await d.focus({ x: 470, y: 400 }, 940, 0.1)
    await d.pause(2.2)
    d.cue('facts')
    d.say('Which park fits 400 people, with music after 8 pm?')
    for (let at = 1; at <= FACTS.length; at++) {
      await d.wait(ticked(at), 30)
      if (at < FACTS.length) await d.until(show(at))
    }
    await d.focus({ x: 960, y: 330 }, 640)
    await d.wait(`document.body.innerText.includes('All 5 facts match their source.')`, 30)
    await d.pause(1)
    d.cue('report')
    await d.move('button[aria-label="Make smaller"]')
    await d.swap(async () => {
      await d.click('button[aria-label="Make smaller"]')
      await d.wait(`document.body.innerText.includes('Read the document')`)
    })
    // The layout changes all at once, so the view jumps to the answer rather than panning over half of it.
    await d.focus({ x: 380, y: 450 }, 760, 0.1)
    d.say('Then you get the answer, with its sources.')
    await d.pause(2)
    await d.click('text:Read the document')
    await d.focus({ x: 952, y: 380 }, 640)
    await d.wait(`document.body.innerText.includes('Hold the fair in Otterby Meadow')`)
    await d.pause(3.5)
  },
}
