import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { execFileSync, spawn } from 'node:child_process'

process.env.ORKOVO_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'orkovo-test-'))
// Stands in for the real claude command: asks for one permission, then reports what it was given.
process.env.ORKOVO_CLAUDE = path.join(process.env.ORKOVO_HOME, 'claude')
fs.writeFileSync(process.env.ORKOVO_CLAUDE, `#!${process.execPath}
const lines = require('node:readline').createInterface({ input: process.stdin })
const say = (value) => console.log(JSON.stringify(value))
let prompt
let asked = 0
lines.on('line', (line) => {
  const event = JSON.parse(line)
  if (event.type === 'user') {
    prompt = event.message.content
    if (process.env.FAKE_LIST) {
      // The first time it only has the built-in tool, which answers in plain words.
      say({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: '1', content: asked++ && process.env.CLAUDE_CODE_ARTIFACT ? process.env.FAKE_LIST : '2 published artifacts' }] } })
      return say({ type: 'result', session_id: 's' })
    }
    return say({ type: 'control_request', request_id: '1', request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'ls' } } })
  }
  const { behavior } = event.response.response
  if (process.env.FAKE_OUTPUT) {
    // Whoever reads files from outside must not have any tools.
    if (process.argv[process.argv.indexOf('--tools') + 1] !== '' || !process.argv.includes('--strict-mcp-config')) process.exit(1)
    return say({ type: 'result', session_id: 's', structured_output: JSON.parse(process.env.FAKE_OUTPUT) })
  }
  say({ type: 'result', session_id: 's', structured_output: { prompt, behavior, key: process.env.ANTHROPIC_API_KEY ?? '', settings: process.argv[process.argv.indexOf('--settings') + 1] } })
})
`, { mode: 0o755 })
// Stands in for the computer's own Trash.
process.env.ORKOVO_TRASH = path.join(process.env.ORKOVO_HOME, 'trash')
fs.writeFileSync(process.env.ORKOVO_TRASH, '#!/bin/sh\nmkdir -p "$ORKOVO_HOME/trashed" && mv "$1" "$ORKOVO_HOME/trashed/"\n', { mode: 0o755 })
const { HOME } = await import('./home.mjs')
assert.equal(HOME, process.env.ORKOVO_HOME, 'the tests must never use the real folder')
const store = await import('./store.mjs')
const { createFactory, CHOICE, rulePath } = await import('./factory.mjs')
const { fromCron, nextRun } = await import('./schedules.mjs')
const { artifactsFrom, listArtifacts, remember } = await import('./artifacts.mjs')
const { draw, filesFrom } = await import('./previews.mjs')
const { describeReadme, watchProject } = await import('./project.mjs')
const { findClaude, runClaude } = await import('./claude.mjs')
const { parseDiff } = await import('./changes.mjs')
const { notesFolder } = await import('./machine.mjs')
const { keepLogin, loginFiles, setStartAtLogin, startsAtLogin } = await import('./login.mjs')
const { docxText } = await import('./reading.mjs')
const { addStandards, changeStandard, getStandards, readStandards, removeStandard } = await import('./standards.mjs')
const { cleanDesign, contrast, getDesigns, listOnClaudeAi, readDesign, saveDesign } = await import('./designs.mjs')
test.after(() => fs.rmSync(process.env.ORKOVO_HOME, { recursive: true }))

const settled = () => new Promise((resolve) => setTimeout(resolve, 25))

// Waits for something the engine does by itself, such as opening a worktree or running a command.
async function until(check) {
  for (let i = 0; i < 200 && !check(); i++) await settled()
  assert.ok(check(), 'it never happened')
}

const step = (id, change = {}) => ({ ...store.MORE_STEPS.find((item) => item.id === id), ...change })
const folder = (repo) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(process.env.ORKOVO_HOME, 'project-')))
  const git = (...args) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { stdio: 'ignore' })
  if (repo) {
    fs.writeFileSync(path.join(dir, 'a.txt'), 'one\ntwo\n')
    git('init', '-q')
    git('add', '.')
    git('commit', '-q', '-m', 'start')
  }
  return dir
}

// A pretend Claude: every call waits until the test gives it an answer.
function setup(factory = {}, { repo = false, more = [] } = {}) {
  for (const task of store.listTasks()) store.removeTask(task.id)
  const { steps, ...limits } = factory
  const config = store.getConfig()
  config.relatedStart = 'look'
  config.projects = [{ id: 'p', name: 'P', path: folder(repo), tags: [], links: {}, overrides: store.overrideFactory(config, {}, { ...limits, ...(steps && { steps }) }) }, ...more]
  store.saveConfig(config)
  const calls = []
  const engine = createFactory({
    changed() {},
    notify() {},
    drawArtifacts() {},
    runClaude(options) {
      const call = { ...options, stopped: false }
      const done = new Promise((resolve, reject) => {
        call.reply = async (output) => (resolve({ sessionId: 's', output: { summary: 'ok', ...output }, denied: [] }), await settled())
        call.fail = async (message) => (reject(new Error(message)), await settled())
      })
      calls.push(call)
      options.onSession('s')
      return { done, stop: () => ((call.stopped = true), call.fail('killed')) }
    },
  })
  const task = (title) => store.listTasks().find((item) => !title || item.title === title)
  return { engine, calls, task, waiting: (title) => task(title).runs.find((run) => run.status === 'waiting') }
}

test('a project follows the global factory until it sets a step, and can go back', () => {
  const config = store.getConfig()
  const global = config.factory.steps
  const changed = global.map((item) => (item.id === 'build' ? { ...item, effort: 'max' } : item))
  const own = store.overrideFactory(config, {}, store.cleanFactory({ steps: changed, maxSubagents: 8 }, true))
  assert.deepEqual(Object.keys(own.steps), ['build'], 'only the changed step is kept')
  assert.equal(own.order, undefined)
  config.factory = { ...config.factory, steps: global.map((item) => (item.id === 'plan' ? { ...item, name: 'Think' } : item)) }
  const merged = store.factoryFor(config, { overrides: own })
  assert.equal(merged.steps[0].name, 'Think', 'the rest still follows the global factory')
  assert.equal(merged.steps[1].effort, 'max')
  assert.equal(merged.maxSubagents, 8)
  assert.deepEqual(store.overrideFactory(config, own, { steps: null, maxSubagents: null }), {})
})

test('a project can add, remove and move steps', () => {
  const config = store.getConfig()
  const steps = store.cleanFactory({ steps: [step('build'), step('security', { back: 'build' }), step('ship')] }).steps
  const own = store.overrideFactory(config, {}, { steps })
  assert.deepEqual(store.factoryFor(config, { overrides: own }).steps, steps)
})

test('settings from the browser are checked', () => {
  const clean = (change) => store.cleanFactory({ steps: [step('build'), step('review', change)] }).steps[1]
  assert.throws(() => clean({ effort: 'silly' }))
  assert.throws(() => clean({ kind: 'silly' }))
  assert.throws(() => clean({ id: 'build' }), /same id/)
  assert.throws(() => store.cleanFactory({ steps: [] }))
  assert.throws(() => store.cleanFactory({ permissions: 'bypassPermissions' }))
  assert.equal(clean({ agent: '--dangerously-skip-permissions' }).agent, '')
  assert.equal(clean({ back: 'ship' }).back, '', 'work can only go back')
  assert.equal(clean({ max: 99 }).max, 9)
  assert.equal(store.cleanFactory({ maxSubagents: 999 }).maxSubagents, 20)
})

test('tags relate projects, but permission is only ever given by hand', () => {
  const config = { relatedStart: 'look', projects: [{ id: 'a', tags: ['Shop'], tagsOff: [] }, { id: 'b', tags: ['Shop'], tagsOff: [] }, { id: 'c', tags: [], tagsOff: [] }] }
  const [a, b] = config.projects
  store.saveConfig(config)
  assert.deepEqual(a.links, { b: { level: 'look', ask: true, hand: false, tags: ['Shop'] } })
  a.links.b.level = 'change'
  store.saveConfig(config)
  assert.equal(a.links.b.level, 'change')
  assert.equal(b.links.a.level, 'look', 'the other way is its own choice')
  b.tagsOff = ['Shop']
  store.saveConfig(config)
  assert.deepEqual(a.links, {})
  b.tagsOff = []
  store.saveConfig(config)
  assert.equal(a.links.b.level, 'look', 'an old permission does not come back')
})

test('plan, approve, build in parallel up to the limit, review, test', async () => {
  const { engine, calls, task, waiting } = setup({ maxSubagents: 2 })
  engine.add({ projectId: 'p', title: 'Add search', start: true })
  await settled()
  assert.equal(calls.length, 1)
  assert.equal(calls[0].permissionMode, 'dontAsk')
  assert.ok(calls[0].deny.includes('Edit'))
  await calls[0].reply({ status: 'done', plan: '# Plan', subtasks: [{ title: 'a', details: '' }, { title: 'b', details: '' }, { title: 'c', details: '' }, { title: 'd', details: '', dependsOn: [0, 9] }] })
  assert.equal(waiting().question.kind, 'plan')
  engine.answer(task().id, waiting().id, CHOICE.build)
  await settled()
  assert.equal(calls.length, 3, 'two of the four subtasks run at once')
  await calls[2].reply({ status: 'done' })
  await calls[3].reply({ status: 'done' })
  assert.equal(calls.length, 4, 'd waits for a')
  await calls[1].reply({ status: 'done' })
  await calls[4].reply({ status: 'done' })
  assert.equal(task().step, 'review')
  await calls[5].reply({ status: 'done' })
  await calls[6].reply({ status: 'done' })
  assert.equal(task().status, 'done', 'nothing to ship outside a git repository')
})

test('a question pauses the task and the answer resumes the same session', async () => {
  const { engine, calls, task, waiting } = setup({ approvePlan: false })
  engine.add({ projectId: 'p', title: 'Colour', start: true })
  await settled()
  await calls[0].reply({ status: 'question', question: 'Which colour?', options: ['Red', 'Blue'] })
  assert.deepEqual(waiting().question.options, ['Red', 'Blue'])
  const { id } = waiting()
  engine.answer(task().id, id, 'Blue')
  await settled()
  assert.equal(calls[1].resume, 's')
  assert.match(calls[1].prompt, /Which colour\?.*Blue/)
  assert.throws(() => engine.answer(task().id, id, 'Red'), /already been answered/)
})

test('a step sends the work back until its rounds are used up, then the person decides', async () => {
  const { engine, calls, task, waiting } = setup({ approvePlan: false, steps: [step('build'), step('review', { max: 3 })] })
  engine.add({ projectId: 'p', title: 'Fix', start: true })
  await settled()
  await calls[0].reply({ status: 'done' })
  for (const at of [1, 3]) {
    await calls[at].reply({ status: 'problem', summary: 'bug in a.js' })
    assert.match(calls[at + 1].prompt, /bug in a\.js/)
    await calls[at + 1].reply({ status: 'done' })
  }
  await calls[5].reply({ status: 'problem', summary: 'still' })
  assert.equal(calls.length, 6)
  assert.match(waiting().question.text, /After 3 rounds/)
  engine.answer(task().id, waiting().id, CHOICE.fix)
  await settled()
  await calls[6].reply({ status: 'done' })
  await calls[7].reply({ status: 'problem', summary: 'again' })
  engine.answer(task().id, waiting().id, CHOICE.carryOn)
  assert.equal(task().status, 'done')
})

test('a step that does not send work back asks at once', async () => {
  const { engine, calls, waiting } = setup({ steps: [step('build'), step('test', { back: '' })] })
  engine.add({ projectId: 'p', title: 'Ask', start: true })
  await settled()
  await calls[0].reply({ status: 'done' })
  await calls[1].reply({ status: 'problem', summary: 'red' })
  assert.equal(waiting().question.kind, 'problem')
})

test('a changed factory counts for new tasks only', async () => {
  const { engine, calls, task } = setup({ steps: [step('build'), step('test')] })
  engine.add({ projectId: 'p', title: 'Old', start: true })
  await settled()
  const config = store.getConfig()
  config.projects[0].overrides = store.overrideFactory(config, {}, { steps: [step('build')] })
  store.saveConfig(config)
  await calls[0].reply({ status: 'done' })
  assert.equal(task().step, 'test')
})

test('a command that must pass decides, whatever Claude says', async () => {
  const { engine, calls, task } = setup({ steps: [step('build'), step('test', { must: 'echo broken here; test -f fixed' })] })
  engine.add({ projectId: 'p', title: 'Must', start: true })
  await settled()
  await calls[0].reply({ status: 'done' })
  await calls[1].reply({ status: 'done' })
  await until(() => calls.length === 3)
  assert.match(calls[2].prompt, /broken here/)
  fs.writeFileSync(path.join(calls[2].cwd, 'fixed'), '')
  await calls[2].reply({ status: 'done' })
  await calls[3].reply({ status: 'done' })
  await until(() => task().status === 'done')
})

test('permission questions wait for the person, one at a time', async () => {
  const { engine, calls, task, waiting } = setup({ steps: [step('build')], permissions: 'manual' })
  engine.add({ projectId: 'p', title: 'Careful', start: true })
  await settled()
  const answers = ['rm -rf old', 'npm test'].map((command) => calls[0].onAsk({ tool_name: 'Bash', input: { command, description: 'Tidy up' } }))
  await settled()
  assert.equal(waiting().question.detail, 'rm -rf old', 'the real command is shown')
  engine.answer(task().id, waiting().id, CHOICE.refuse)
  await settled()
  engine.answer(task().id, waiting().id, CHOICE.allow)
  assert.deepEqual(await Promise.all(answers), [false, true])
  assert.equal(task().runs[0].status, 'running')
  await calls[0].reply({ status: 'done' })
  assert.equal(task().status, 'done')
})

test('a related project is changed only by a task of its own, after a yes', async () => {
  const other = { id: 'q', name: 'Shop API', path: folder(true), tags: [], links: {}, overrides: {} }
  const secret = { id: 'x', name: 'Secret', path: folder(), tags: [], links: {}, overrides: {} }
  const { engine, calls, task, waiting } = setup({ approvePlan: false, steps: [step('plan'), step('build')] }, { more: [other, secret] })
  const config = store.getConfig()
  config.projects[0].links = { q: { level: 'change', ask: true, hand: true, tags: [] } }
  config.projects[1].overrides = store.overrideFactory(config, {}, { steps: [step('plan'), step('build')] })
  store.saveConfig(config)

  engine.add({ projectId: 'p', title: 'Both', start: true })
  await until(() => calls.length === 1)
  assert.ok(calls[0].addDirs.includes(other.path))
  assert.ok(calls[0].deny.includes(`Edit(/${other.path}/**)`), 'never changed from here')
  assert.ok(!calls[0].deny.includes(`Read(/${other.path}/**)`))
  assert.ok(calls[0].deny.includes(`Read(/${secret.path}/**)`), 'other projects stay closed')
  await calls[0].reply({ status: 'done', subtasks: [{ title: 'Add the call', details: '', project: 'shop api' }, { title: 'Use it', details: '', dependsOn: [0] }] })
  await until(() => waiting('Both'))
  assert.match(waiting('Both').question.text, /Shop API/)
  assert.equal(calls.length, 1)

  engine.answer(task('Both').id, waiting('Both').id, CHOICE.yes)
  await until(() => calls.length === 2)
  assert.equal(task('Add the call').projectId, 'q')
  assert.ok(calls[1].cwd.includes('worktrees'), 'on a branch of its own')
  assert.notEqual(calls[1].permissionMode, 'dontAsk', 'it was planned already, so it builds')
  await calls[1].reply({ status: 'done', summary: 'Added.' })
  await until(() => calls.length === 3)
  assert.equal(task('Both').runs.find((run) => run.childId).summary, 'Added.')
  await calls[2].reply({ status: 'done' })
  assert.equal(task('Both').status, 'done')
})

test('stopping ends Claude, and carrying on resumes it', async () => {
  const { engine, calls, task } = setup()
  engine.add({ projectId: 'p', title: 'Stop me', start: true })
  await settled()
  engine.stop(task().id)
  await settled()
  assert.ok(calls[0].stopped)
  assert.equal(task().status, 'stopped')
  engine.start(task().id)
  await settled()
  assert.equal(calls[1].resume, 's')
  await calls[1].fail('no network')
  assert.equal(task().status, 'failed')
  assert.equal(task().runs[0].error, 'no network')
})

test('without worktrees, a second task waits before editing the same folder', async () => {
  const { engine, calls, task } = setup({ approvePlan: false })
  engine.add({ projectId: 'p', title: 'First', start: true })
  engine.add({ projectId: 'p', title: 'Second', start: true })
  await settled()
  await calls[0].reply({ status: 'done', subtasks: [] })
  await calls[1].reply({ status: 'done', subtasks: [] })
  assert.equal(task('Second').heldBy, 'First')
  assert.equal(calls.length, 3)
  engine.stop(task('First').id)
  engine.tick()
  await settled()
  assert.equal(task('Second').heldBy, '')
  assert.equal(calls.length, 4)
})

test('with worktrees, subtasks share one worktree and shipping waits for the person', async () => {
  const { engine, calls, task, waiting } = setup({ approvePlan: false, worktrees: true }, { repo: true })
  engine.add({ projectId: 'p', title: 'Tree!', start: true })
  await settled()
  await calls[0].reply({ status: 'done', subtasks: [{ title: 'a', details: '' }, { title: 'b', details: '' }] })
  await until(() => calls.length === 3)
  fs.writeFileSync(path.join(calls[1].cwd, 'a.txt'), 'one\n2\n')
  fs.writeFileSync(path.join(calls[1].cwd, 'new file.txt'), 'hi\n')
  assert.equal(calls[1].cwd, calls[2].cwd)
  assert.ok(fs.existsSync(calls[1].cwd) && calls[1].cwd !== store.getConfig().projects[0].path)
  for (const at of [1, 2, 3, 4]) {
    await until(() => calls.length > at)
    await calls[at].reply({ status: 'done' })
  }
  assert.equal(waiting().question.kind, 'ship')
  assert.deepEqual((await engine.changes(task().id)).map((file) => [file.path, file.status, file.added, file.removed]), [['a.txt', 'changed', 1, 1], ['new file.txt', 'added', 1, 0]])
  assert.equal(calls.length, 5, 'nothing is committed without an answer')
  engine.answer(task().id, waiting().id, CHOICE.leave)
  assert.equal(task().status, 'done')
  await assert.rejects(engine.removeWorktree(task().id), /not committed/)
  await until(() => store.savedChanges(task().id))
  fs.rmSync(path.join(task().worktree.root, 'new file.txt'))
  fs.writeFileSync(path.join(task().worktree.root, 'a.txt'), 'one\ntwo\n')
  await engine.removeWorktree(task().id)
  assert.equal(task().worktree, undefined)
})

test('a cloud schedule in UTC becomes days and a time here', () => {
  const here = new Date()
  here.setUTCHours(12, 30)
  const time = `${String(here.getHours()).padStart(2, '0')}:${String(here.getMinutes()).padStart(2, '0')}`
  assert.deepEqual(fromCron('30 12 * * 1-5'), { days: [1, 2, 3, 4, 5], time })
  assert.equal(fromCron('30 12 * * *').days.length, 7)
  assert.deepEqual(fromCron('*/5 * * * *'), {})
  assert.deepEqual(fromCron('0 9 1 * *'), {})
})

test('schedules find the next time', () => {
  const monday = new Date(2026, 11, 21, 10, 0)
  const at = (value) => new Date(value).getTime()
  assert.equal(at(nextRun({ repeat: true, days: [1], time: '11:30' }, monday)), at(new Date(2026, 11, 21, 11, 30)))
  assert.equal(at(nextRun({ repeat: true, days: [1], time: '09:00' }, monday)), at(new Date(2026, 11, 28, 9, 0)))
  assert.equal(nextRun({ repeat: false, at: '2026-01-01T00:00:00Z' }, monday), null)
})

test('artifacts are read from saved tool results', () => {
  const row = { slug: '4fdfca84-7d42-4646-a7d6-5ff669d7b4d3', title: 'A {b}', url: 'https://claude.ai/artifact/x', rel: 'mine' }
  const list = artifactsFrom('mcp__claude-artifacts__list_artifacts', {}, `<note/>\nText.\n${JSON.stringify({ artifacts: [row, { ...row, url: 'https://evil.example' }] })}\nmore`)
  assert.deepEqual(list.map((item) => [item.title, item.mine]), [['A {b}', true]])
  assert.deepEqual(artifactsFrom('mcp__claude-artifacts__describe_type', {}, JSON.stringify(row)), [])
  const page = artifactsFrom('mcp__claude-artifacts__read_artifact', {}, `${JSON.stringify(row)}\n<untrusted-document-1f>\n<!DOCTYPE html><p>hi</p></untrusted-document-1f>\nreminder`)
  assert.equal(page[0].html, '<!DOCTYPE html><p>hi</p>')
  // One file of it, or a few lines, is not the page.
  const answer = `${JSON.stringify(row)}\n<untrusted-document-1f>\n<!DOCTYPE html><p>hi</p></untrusted-document-1f>`
  assert.equal(artifactsFrom('mcp__claude-artifacts__read_file', { path: 'a.html' }, answer)[0].html, undefined)
  assert.equal(artifactsFrom('mcp__claude-artifacts__read_artifact', { limit: 5 }, answer)[0].html, undefined)
})

test('an artifact goes only when claude.ai says it was deleted', () => {
  const row = (slug, more) => ({ slug, title: slug, url: `https://claude.ai/artifact/${slug}`, ...more })
  const sync = (...rows) => remember(artifactsFrom('list_artifacts', {}, JSON.stringify({ artifacts: rows })))
  sync(row('stays-here'), row('goes-away'))
  sync(row('goes-away', { soft_deleted: true }))
  assert.deepEqual(listArtifacts().items.map((item) => item.slug), ['stays-here'])
})

const published = (slug, id) => JSON.stringify({ slug, url: `https://claude.ai/artifact/${id}` })
const linked = (id = 'p') => store.getConfig().projects.find((project) => project.id === id).artifacts ?? []

test('an artifact that Claude makes goes to the task and its project, and stays out once it is taken out', async () => {
  const { engine, calls, task } = setup({ steps: [step('build'), step('review')] })
  store.saveConfig({ ...store.getConfig(), claudeAi: true })
  engine.add({ projectId: 'p', title: 'T', start: true })
  await settled()
  assert.equal(calls[0].env.CLAUDE_CODE_ARTIFACT, '1')
  const make = () => calls[0].onToolResult(published('11111111-aaaa', 'made1'), { title: 'A design' }, 'mcp__claude-artifacts__publish_files')
  calls[0].onToolResult(published('22222222-aaaa', 'read1'), {}, 'mcp__claude-artifacts__get_artifact')
  make()
  make()
  assert.deepEqual(linked(), ['https://claude.ai/artifact/made1'])
  assert.deepEqual(task().artifacts.map((item) => item.slug), ['11111111-aaaa'])
  const config = store.getConfig()
  config.projects[0].artifacts = []
  store.saveConfig(config)
  make()
  assert.deepEqual(linked(), [])
  // One that the person picks for a task belongs to the project too.
  engine.addArtifact(task().id, { slug: '11111111-aaaa' })
  assert.deepEqual(linked(), ['https://claude.ai/artifact/made1'])
  store.saveConfig({ ...store.getConfig(), claudeAi: false })
  await calls[0].reply({ status: 'done' })
  await until(() => calls[1])
  assert.equal(calls[1].env, undefined)
})

test('an artifact made in a folder goes to the project there, and is one item under both of its ids', () => {
  setup({}, { more: [{ id: 'in', name: 'In', path: '/x/a/b', tags: [] }, { id: 'out', name: 'Out', path: '/x/a', tags: [] }] })
  const made = artifactsFrom('Artifact', { title: 'Mine' }, 'Created a new Artifact at https://claude.ai/artifact/short9 (version 1) from the Artifact type')
  remember(made.map((item) => ({ ...item, folder: '/x/a/b/src' })))
  remember(artifactsFrom('Artifact', {}, 'Updated the Artifact at https://claude.ai/artifact/short9 (version 2)').map((item) => ({ ...item, folder: '/x/a' })))
  remember([{ slug: '33333333-aaaa', url: 'https://claude.ai/artifact/other9', made: true, folder: '/x/ab' }])
  assert.deepEqual([linked('in'), linked('out')], [['https://claude.ai/artifact/short9'], []])
  remember(artifactsFrom('mcp__claude-artifacts__list_artifacts', {}, JSON.stringify({ artifacts: [{ slug: '44444444-aaaa', title: 'Real', url: 'https://claude.ai/artifact/short9', rel: 'mine' }] })))
  const same = () => listArtifacts().items.filter((item) => item.url.endsWith('short9')).map((item) => [item.slug, item.title])
  assert.deepEqual(same(), [['44444444-aaaa', 'Real']])
  remember(made)
  assert.equal(same()[0][0], '44444444-aaaa')
})

// Gives the files that were asked for, until there is nothing left to ask.
function drawWith(type, files) {
  const have = {}
  for (let i = 0; i < 9; i++) {
    const drawn = draw(type, have)
    if (!drawn.need.length) return drawn
    for (const name of drawn.need) have[name.replace('/_blob/', '')] = files[name] ?? null
  }
  assert.fail('it keeps asking')
}

test('the cover of a design becomes one page that needs nothing else', () => {
  const files = {
    'project/canvas.json': JSON.stringify({ boards: { 'Other.dc.html': { w: 1, h: 1 }, 'Main.dc.html': { w: 1440, h: 900 } }, order: ['Main.dc.html', 'Other.dc.html'] }),
    'project/Main.dc.html': '<html><script src="./support.js"></script><link rel="stylesheet" href="theme.css"><dc-import name="Nav"></dc-import><dc-import name="../../secret"></dc-import><img src="/_blob/abc-1"></html>',
    'project/Nav.dc.html': '<p>Nav</p><script>1</script><dc-import name="Main"></dc-import>',
    'project/theme.css': 'p{color:red}',
    'artifact-type/dc-runtime.js': 'const a = "<!-- $& <script>"',
    '/_blob/abc-1': 'data:image/png;base64,AA',
  }
  const { page, w, h } = drawWith('Design', files)
  assert.deepEqual([w, h], [1440, 900])
  assert.match(page, /<style>p\{color:red\}<\/style>/)
  assert.match(page, /src="data:image\/png;base64,AA"/)
  // The runtime and the parts sit inside a script, so nothing in them may start or end one.
  assert.ok(page.includes('"\\x3c!-- $& \\x3cscript>"') && page.includes('./Nav.dc.html'))
  assert.equal(page.match(/<script/g).length, page.match(/<\/script>/g).length)
  assert.equal(drawWith('Design', {}).page, undefined)
  // Pictures are asked for once, and only the first few.
  const many = { ...files, 'project/Main.dc.html': Array.from({ length: 9 }, (_, i) => `<img src="/_blob/p${i}"><img src="/_blob/p${i}">`).join('') }
  for (let i = 0; i < 9; i++) many[`/_blob/p${i}`] = `picture ${i}`
  assert.equal(drawWith('Design', many).page.match(/"picture \d"/g).length, 12)
})

test('the first slide of a deck is shown without its notes', () => {
  const { page, w, h } = drawWith('Slides', {
    'project/deck.json': JSON.stringify({ order: ['one', 'two'], size: '4:3', faces: { a: { family: 'Inter', href: 'https://fonts.googleapis.com/css2?family=Inter' }, b: { family: 'X', href: 'https://evil.example/x.css' } } }),
    'project/slides/one.html': '<section id="one"><h1>Hello</h1><aside>Notes</aside></section>',
  })
  assert.deepEqual([w, h], [1440, 1080])
  assert.ok(page.includes('<h1>Hello</h1>') && page.includes('aside,x-connector{display:none}') && page.includes('family=Inter') && !page.includes('evil.example'))
})

test('the top of a doc is drawn from its text only', () => {
  const xml = `<doc node='n1'><paragraph id='a' heading='1'><text id='b'>Plan &amp; notes</text></paragraph><paragraph/><script>bad()</script><list kind='bullet'><listItem><paragraph onclick='bad()'><text><bold>One</bold> <mention name='Sam "x"' self='true'/> <date value='2026-11-11'/></text></paragraph></listItem></list><codeBlock language='go'><text><![CDATA[a < b </style><img src=x>]]></text></codeBlock></doc>`
  const files = { project: `Text first.\n${JSON.stringify({ verdict: 'allow', files: [{ content: { id: 'n1' } }] })}\nmore`, n1: JSON.stringify({ verdict: 'allow', data: { xml } }) }
  const { page } = drawWith('Docs', files)
  assert.ok(page.includes('<p class="h1">Plan &amp; notes</p><p></p>bad()<ul><li><p><b>One</b> @Sam &#34;x&#34; 2026-11-11</p></li></ul><pre>a &#60; b &#60;/style&#62;&#60;img src=x&#62;</pre>'))
  assert.equal(drawWith('Docs', { ...files, n1: JSON.stringify({ data: { xml: '<doc><paragraph/></doc>' } }) }).page, undefined)

  // Claude Code puts a very long answer in a file.
  const saved = path.join(process.env.ORKOVO_HOME, 'tool-results', 'a1.txt')
  fs.mkdirSync(path.dirname(saved), { recursive: true })
  fs.writeFileSync(saved, files.n1)
  const long = `<persisted-output>\nOutput too large (50KB). Full output saved to: ${saved}\n\nPreview (first 2KB):\n{"verdict":"al`
  assert.equal(drawWith('Docs', { ...files, n1: long }).page, page)
  assert.equal(drawWith('Docs', { ...files, n1: `x\n${long}` }).page, undefined)
})

test('the built web app belongs to this version', () => {
  // Otherwise it would tell people for ever that Orkovo was updated.
  const plugin = path.join(import.meta.dirname, '..')
  const { version } = JSON.parse(fs.readFileSync(path.join(plugin, '.claude-plugin/plugin.json'), 'utf8'))
  const assets = path.join(plugin, 'dist/assets')
  const code = fs.readdirSync(assets).filter((name) => name.endsWith('.js')).map((name) => fs.readFileSync(path.join(assets, name), 'utf8')).join('')
  assert.ok(['`', '"', "'"].some((quote) => code.includes(quote + version + quote)), 'run npm run build in web/')
})

test('a sheet shows its cells, and a design system its own cover', () => {
  const project = JSON.stringify({ workbook: { readCells: [{ range: 'B2:C4', rows: { 2: ['Name', 'Count'], 4: ['<b>', { formula: '=1+1', value: 2 }] } }] } })
  const { page } = drawWith('Sheets', { project })
  assert.ok(page.includes('<tr><th><th>B<th>C<th>D') && page.includes('<tr><th>2<td>Name<td>Count<td>') && page.includes('<tr><th>4<td>&#60;b&#62;<td>2<td>'))
  assert.equal(drawWith('Sheets', { project: '{"workbook":{}}' }).page, undefined)

  const tokens = { color: { tokens: [{ name: 'ink', value: { light: '#111', dark: '#eee' } }, { name: 'text', value: '{ink}' }, { name: 'x}', value: 'red' }] }, radius: { tokens: [{ name: 'round', value: '4px;}</style>' }] }, type: { families: { sans: 'Inter' } } }
  const system = drawWith('Design System', { 'project/components/Cover/preview.html': '<p>Cover</p>', 'project/tokens.json': JSON.stringify(tokens) })
  assert.ok(system.page.includes(':root{--font-sans:Inter;--ink:#111;--text:var(--ink);--round:4px/style;}@media(prefers-color-scheme:dark){:root{--ink:#eee;}}') && system.page.endsWith('<p>Cover</p>'))
  assert.equal(drawWith('Design System', {}).page, undefined)
})

test('files that Claude saved are read, and nothing else on the computer is', () => {
  const at = path.join(folder(), 'artifact-files', 'some-slug')
  fs.mkdirSync(at, { recursive: true })
  fs.writeFileSync(path.join(at, 'a b.css'), 'x')
  const secret = path.join(folder(), 'secret.txt')
  fs.writeFileSync(secret, 'no')
  const say = (link, place) => `[Resource from claude-artifacts at artifact://${link}] Binary content (text/css, 1 bytes) saved to ${place}`
  assert.deepEqual(filesFrom([say('some-slug/project/a%20b.css', path.join(at, 'a b.css')), say('some-slug/secret.txt', secret)].join('\n')), { 'some-slug': { 'project/a b.css': 'x' } })
  fs.writeFileSync(path.join(at, 'p.png'), 'x')
  assert.deepEqual(filesFrom(`[Resource from claude-artifacts at artifact-asset://some-slug/12ab]\n[Image: source: ${path.join(at, 'p.png')}]`), { 'some-slug': { '12ab': 'data:image/png;base64,eA==' } })
  const svg = '{"slug":"some-slug"}\n<untrusted-document-1f>\n<svg></svg>\n</untrusted-document-1f>\nreminder'
  assert.deepEqual(filesFrom(svg, { slug: 'some-slug', id: '12ab' }), { 'some-slug': { '12ab': `data:image/svg+xml;base64,${Buffer.from('<svg></svg>').toString('base64')}` } })
})

test('the project description skips badges and headings', () => {
  assert.equal(describeReadme('# Title\n\n[![x](y)](z)\n\nA **small** [tool](u) for\nthings.\n\nMore'), 'A small tool for things.')
})

test('changes are read per file, with line numbers', () => {
  const [file, gone] = parseDiff(['diff --git a/my b/x.js b/my b/x.js', 'index 1..2 100644', '--- a/my b/x.js', '+++ b/my b/x.js', '@@ -4,3 +4,3 @@ top', ' same', '--- old', '+++ new', ' end', 'diff --git a/y b/y', 'deleted file mode 100644', '@@ -1 +0,0 @@', '-bye', ''].join('\n'))
  assert.equal(file.path, 'my b/x.js')
  assert.deepEqual(file.lines, [{ kind: 'same', line: 4, text: 'same' }, { kind: 'removed', line: 5, text: '-- old' }, { kind: 'added', line: 5, text: '++ new' }, { kind: 'same', line: 6, text: 'end' }])
  assert.deepEqual([gone.path, gone.status, gone.removed], ['y', 'removed', 1])
})

test('a notes folder can not lead out of the vault', () => {
  const vault = folder()
  fs.mkdirSync(path.join(vault, 'Work'))
  fs.symlinkSync(os.homedir(), path.join(vault, 'Home'))
  const at = (notes) => notesFolder({ on: true, vault }, { notes })
  assert.equal(at('Work'), path.join(vault, 'Work'))
  assert.deepEqual([at('Home'), at('..'), at('Nope'), at('')], ['', '', '', ''])
})

test('Claude runs on the plan of the person, and a yes or no reaches it', async () => {
  process.env.ANTHROPIC_API_KEY = 'left over'
  const run = async (yes) => (await runClaude({ cwd: folder(), prompt: '--help', schema: {}, permissionMode: 'manual', deny: ['Edit(//a, b/**)'], onAsk: async () => yes }).done).output
  assert.deepEqual(await run(true), { prompt: '--help', behavior: 'allow', key: '', settings: '{"permissions":{"deny":["Edit(//a, b/**)"]}}' })
  assert.equal((await run(false)).behavior, 'deny')
  const more = ['second', 'third']
  assert.equal((await runClaude({ cwd: folder(), prompt: 'first', schema: {}, permissionMode: 'manual', onResult: () => more.shift() }).done).output.prompt, 'third')
  delete process.env.ANTHROPIC_API_KEY
})

test('claude.ai tools that connect late are asked again', async () => {
  process.env.FAKE_LIST = '{"artifacts":[]}'
  assert.equal(await listOnClaudeAi('limit 1'), '{"artifacts":[]}')
  process.env.FAKE_LIST = 'nothing here'
  await assert.rejects(listOnClaudeAi('limit 1'), /could not open your artifacts/)
  delete process.env.FAKE_LIST
})

const asFile = (name, text) => ({ name, data: Buffer.from(text).toString('base64') })

test('files are split into standards, and nothing is added before the person says so', async () => {
  store.save('standards', [])
  addStandards([{ rule: 'Never use var.', kind: 'coding', tags: ['JS'] }])
  process.env.FAKE_OUTPUT = JSON.stringify({ rows: [
    { rule: 'never use VAR', kind: 'Coding', tags: [], file: 'rules.md', sure: true, have: false },
    { rule: 'One h1 on a page.', kind: 'seo', tags: ['Pages'], file: 'made-up.md', sure: false, have: false },
    { rule: ' ', kind: 'SEO', tags: [], file: 'rules.md', sure: true, have: false },
  ] })
  const { rows } = await readStandards([asFile('rules.md', '# Rules')])
  assert.deepEqual(rows.map((row) => [row.kind, row.from, row.have, row.sure]), [['Coding', 'rules.md', true, true], ['SEO', 'rules.md', false, false]])
  assert.equal(getStandards().length, 1)
  await assert.rejects(readStandards([asFile('run.sh', 'ls')]), /cannot be read here/)
  await assert.rejects(readStandards([asFile('empty.md', ' ')]), /no text/)
  if (process.platform === 'darwin') {
    const word = path.join(process.env.ORKOVO_HOME, 'rules.docx')
    execFileSync('/usr/bin/textutil', ['-convert', 'docx', '-stdin', '-output', word], { input: 'Be kind.' })
    assert.equal((await readStandards([{ name: 'rules.docx', data: fs.readFileSync(word).toString('base64') }])).rows[0].from, 'rules.docx')
    execFileSync('/usr/bin/textutil', ['-convert', 'docx', '-stdin', '-output', word], { input: 'Büttons < 3 & “calm”.\nTwo\twords.' })
    assert.equal(docxText(fs.readFileSync(word)).trim(), 'Büttons < 3 & “calm”.\nTwo\twords.')
    await assert.rejects(readStandards([{ name: 'empty.docx', data: '' }]), /could not be opened|no text/)
  }
  delete process.env.FAKE_OUTPUT
})

test('standards can be changed and removed, and need a rule', () => {
  store.save('standards', [])
  addStandards([{ rule: 'A', kind: 'Brand', tags: ['x'] }, { rule: 'B' }])
  const [a, b] = getStandards()
  changeStandard(a.id, { kind: 'brand', readBy: 'Shop' })
  assert.deepEqual(getStandards()[0], { ...a, kind: 'Brand', readBy: 'Shop' })
  assert.throws(() => changeStandard(a.id, { rule: '' }), /Write the rule/)
  assert.throws(() => changeStandard('gone', {}), /no longer there/)
  removeStandard(b.id)
  assert.equal(getStandards().length, 1)
})

test('text is checked against what is behind it', () => {
  assert.equal(contrast('#000000', '#FFFFFF'), 21)
  assert.equal(contrast('#FFFFFF', '#777777'), 4.4) // 4.48 is not enough, so it must not round up
  assert.equal(contrast('#767676', '#FFFFFF'), 4.5)
})

const FOUND = {
  name: 'Court Club',
  colours: [{ name: 'Blue', value: '#2546b0', use: 'Buttons' }, { name: 'Lime', value: '#D3F36B' }, { name: 'White', value: '#fff' }, { name: 'Trick', value: 'url(https://example.com)' }],
  fonts: [{ name: 'Sora', use: 'Headings', weight: 700 }], sizes: [], spacing: [16, 4, 16, 'x'], corners: [{ name: 'Buttons', px: 6 }],
  components: [{ name: 'Button', about: 'The main button.', look: 'button', background: '#2546B0', text: 'red' }], rules: ['Lime is never for text.'],
  pairs: [{ text: 'White', background: 'Blue', use: 'Main button' }, { text: 'Lime', background: 'White', use: 'Lime as text' }, { text: 'Nope', background: 'White', use: '' }],
  questions: [{ question: 'Which blue?', part: 'colours', item: 'Blue', options: [{ value: '#2546B0', from: 'a.json' }, { value: '#1D5BD8', from: 'b.html' }] }],
}

test('a design system waits for an answer where the files disagree', async () => {
  store.save('designs', [])
  process.env.FAKE_OUTPUT = JSON.stringify({ ...FOUND, files: [{ name: 'a.json', holds: 'Colours' }] })
  const { found, files, design } = await readDesign([asFile('a.json', '{}'), asFile('b.html', '<p>b')])
  delete process.env.FAKE_OUTPUT
  assert.deepEqual(files, [{ name: 'a.json', holds: 'Colours' }, { name: 'b.html', holds: '' }])
  assert.deepEqual(design.colours.map((item) => item.value), ['', '#D3F36B', '#FFFFFF']) // no colour yet, and no trick
  assert.deepEqual(design.pairs.map((item) => [item.text, item.ratio]), [['Lime', 1.2]])
  assert.deepEqual([design.spacing, design.components[0].text], [[4, 16], ''])
  assert.throws(() => saveDesign({ name: 'Court Club', found }), /Answer the question/)
  assert.throws(() => saveDesign({ name: 'Court Club', found, answers: ['#000000'] }), /Answer the question/)
  assert.deepEqual(cleanDesign(found, ['#1D5BD8']).pairs.map((item) => item.text), ['Lime', 'White'])
  const button = { ...found, components: [{ name: 'Button', about: '', look: 'button', background: '#2546b0' }] }
  assert.deepEqual([[], ['#1D5BD8']].map((answers) => cleanDesign(button, answers).components[0].background), ['#2546B0', '#1D5BD8']) // it follows the choice
  const { id } = saveDesign({ name: 'Court Club', found, answers: ['#1D5BD8'], files: ['a.json'] })
  assert.equal(saveDesign({ name: 'court club', found, answers: ['#2546B0'] }).id, id) // newer files, same place
  assert.deepEqual(getDesigns().map((item) => [item.name, item.colours[0].value]), [['court club', '#2546B0']])
})

test('Build, Review and Plan are told the standards and the design system of the project', async () => {
  store.save('standards', [])
  addStandards([{ rule: 'Never use var.', kind: 'Coding', why: 'Use const.' }, { rule: 'Say please.', kind: 'Writing' }, { rule: 'Only for the shop.', kind: 'Coding', readBy: 'Shop' }])
  store.save('designs', [])
  const design = saveDesign({ name: 'Court Club', found: FOUND, answers: ['#2546B0'] }).id
  const { engine, calls } = setup({ worktrees: false, waitForPlan: false, steps: [step('build'), step('review'), step('security')] })
  const config = store.getConfig()
  Object.assign(config.projects[0], { standardsOff: ['Writing'], design })
  store.saveConfig(config)
  await engine.add({ projectId: 'p', title: 'T', start: true })
  await until(() => calls.length === 1)
  const [build] = calls
  assert.match(build.prompt, /# Standards\nFollow these.*\n## Coding\n- Never use var\. Use const\./)
  assert.doesNotMatch(build.prompt, /Say please|Only for the shop/)
  assert.match(build.prompt, /"Court Club"[^]*Blue #2546B0: Buttons[^]*never use for text\n- Lime on White \(contrast 1\.2\)/)
  await build.reply({ status: 'done' })
  await until(() => calls.length === 2)
  assert.match(calls[1].prompt, /A change that breaks one is a "problem"[^]*Never use var/)
  await calls[1].reply({ status: 'done' })
  await until(() => calls.length === 3)
  assert.doesNotMatch(calls[2].prompt, /Never use var|Court Club/)
  store.save('standards', [])
})

test('cleaning up only offers what may go, and moves only what was picked', { skip: process.platform === 'win32' }, async () => {
  const { clearRows, lookForSpace, measure, removable, storage } = await import('./storage.mjs')
  const home = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'orkovo-home-'))
  const before = process.env.HOME
  process.env.HOME = home
  const at = (name) => path.join(home, name)
  const put = (name, mb = 2) => (fs.mkdirSync(path.dirname(at(name)), { recursive: true }), fs.writeFileSync(at(name), Buffer.alloc(mb * 1048576, 1)))
  try {
    for (const name of ['Library/Caches/tool/a/b/c/d/big', 'Library/Caches/other/x', 'Library/Mail/x', '.ssh/x', 'Downloads/old.dmg', 'Pictures/Mine.photoslibrary/x', 'code/shop/node_modules/half1/x', 'code/shop/node_modules/half2/x', 'code/shop/data/x', 'code/busy/cache/x', 'code/cloned/x', 'code/more/half1/x', 'code/more/half2/x']) put(name, name.includes('half') ? 0.7 : 2)
    const kept = ['AppData/Local/Packages/app/x', 'AppData/Local/wsl/x', 'OneDrive - Work/film/x', 'Dropbox/film/x', '.local/share/containers/x']
    for (const name of [...kept, 'AppData/Local/Temp/old/x', '.local/share/tool/x']) put(name)
    fs.linkSync(at('code/more/half1/x'), at('code/more/half1/same'))
    for (const name of ['shop', 'cloned']) execFileSync('git', ['init', '-q', at(`code/${name}`)])
    fs.writeFileSync(at('code/shop/.gitignore'), 'node_modules\n')
    fs.symlinkSync(at('.ssh'), at('Downloads/link'))

    const found = await measure(home, { big: 1 })
    assert.ok(Math.abs(found.get(at('Library/Caches/tool')) - 2 * 1048576) < 50_000, 'a deep folder has its whole size')
    assert.ok(found.has(at('code/more')) && !found.has(at('code/more/half1')), 'small parts add up to a big folder')
    assert.ok(found.get(at('code/more')) < 1.6 * 1048576, 'a file with two names takes room once')
    assert.ok(![...found.keys()].some((file) => /Mail|\.ssh|photoslibrary|Packages|wsl|OneDrive|Dropbox|containers/.test(file)), 'guarded folders are not even measured')

    const projects = [{ path: at('code/shop'), busy: false }, { path: at('code/busy'), busy: true }]
    const may = (name) => removable(path.resolve(home, name), projects)
    for (const name of ['Library/Caches/tool', 'Downloads/old.dmg', 'code/shop/node_modules', 'AppData/Local/Temp/old', '.local/share/tool']) assert.equal(await may(name), true, name)
    for (const name of [...kept, 'AppData/Local/Temp', 'AppData/Local', '.local/share', '.', 'Downloads', '..', '/usr/share', 'Library/Mail/x', '.ssh/x', 'Downloads/link', 'Downloads/link/x', 'Pictures/Mine.photoslibrary', 'Downloads/gone', 'code/shop', 'code/shop/data', 'code/shop/.git/objects', 'code/cloned', 'code/busy/cache'])
      assert.equal(await may(name), false, name)

    // Claude answers with every number there is, one that is not there, and a folder together with what it holds.
    process.env.FAKE_OUTPUT = JSON.stringify({ rows: [-1, 0, ...Array(60).keys()].map((number) => ({ number, name: 'Thing', after: 'Nothing.', sure: true })) })
    lookForSpace({ projects, trees: [], changed: () => {}, big: 1 })
    await assert.rejects(clearRows([0], { projects: () => projects }), /look again/)
    while (storage().status !== 'ready') { assert.equal(storage().error, ''); await new Promise((resolve) => setTimeout(resolve, 20)) }
    const places = storage().rows.map((row) => row.place)
    assert.ok(places.includes('~/Downloads/old.dmg') && places.includes('~/code/shop/node_modules'))
    assert.ok(!places.includes('~/Library/Caches') && places.every((place) => !/busy|cloned|shop\/data|\.ssh|Mail/.test(place)))

    const id = (place) => storage().rows.find((row) => row.place === place).id
    const [dmg, modules] = [id('~/Downloads/old.dmg'), id('~/code/shop/node_modules')]
    // A task has started in that project since Claude looked.
    assert.deepEqual(await clearRows([dmg, modules, 999], { projects: () => [{ path: at('code/shop'), busy: true }] }), { kept: 1 })
    assert.ok(!fs.existsSync(at('Downloads/old.dmg')) && fs.existsSync(path.join(process.env.ORKOVO_HOME, 'trashed/old.dmg')), 'moved, not deleted')
    assert.ok(fs.existsSync(at('code/shop/node_modules/half1/x')) && fs.existsSync(at('Library/Caches/other/x')), 'the rest stays')
    assert.match(storage().rows.find((row) => row.id === modules).problem, /kept/)
    assert.ok(storage().inTrash > 2e6)
  } finally {
    process.env.HOME = before
    delete process.env.FAKE_OUTPUT
    fs.rmSync(home, { recursive: true, force: true })
  }
})

test('on Linux things go to the Trash of the desktop, and stay when that fails', { skip: process.platform === 'win32' }, async () => {
  const { trashOnLinux } = await import('./storage.mjs')
  const dir = fs.mkdtempSync(path.join(HOME, 'trash-'))
  const old = process.env.XDG_DATA_HOME
  process.env.XDG_DATA_HOME = path.join(dir, 'share')
  const trash = (...parts) => path.join(dir, 'share/Trash', ...parts)
  try {
    for (const name of ['a/Café 1%', 'b/Café 1%']) {
      fs.mkdirSync(path.join(dir, name), { recursive: true })
      fs.writeFileSync(path.join(dir, name, 'x'), name)
      trashOnLinux(path.join(dir, name))
      assert.ok(!fs.existsSync(path.join(dir, name)))
    }
    assert.deepEqual(['Café 1%', 'Café 1%.2'].map((name) => fs.readFileSync(trash('files', name, 'x'), 'utf8')), ['a/Café 1%', 'b/Café 1%'])
    const info = fs.readFileSync(trash('info', 'Café 1%.2.trashinfo'), 'utf8')
    assert.match(info, /^\[Trash Info\]\nPath=\/[^\n]*\/b\/Caf%C3%A9%201%25\nDeletionDate=\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\n$/)
    assert.throws(() => trashOnLinux(path.join(dir, 'gone')))
    assert.ok(!fs.existsSync(trash('info', 'gone.trashinfo')))
  } finally {
    if (old === undefined) delete process.env.XDG_DATA_HOME
    else process.env.XDG_DATA_HOME = old
  }
})

// A home folder of its own, so the real login items are never touched.
async function awayFromHome(job) {
  const real = process.env.HOME
  const home = (process.env.HOME = fs.mkdtempSync(path.join(process.env.ORKOVO_HOME, 'it\'s & home-')))
  try {
    return await job(home)
  } finally {
    process.env.HOME = real
  }
}
const gone = (pid) => {
  try {
    return !process.kill(pid, 0)
  } catch {
    return true
  }
}
const pingOn = (port) => fetch(`http://127.0.0.1:${port}/ping`).then((answer) => answer.json(), () => null)
async function answering(port) {
  let answer
  for (let i = 0; i < 100 && !(answer = await pingOn(port)); i++) await new Promise((resolve) => setTimeout(resolve, 100))
  return answer
}

test('starting at login works without anything from a terminal', { skip: process.platform === 'win32' }, () =>
  awayFromHome(async (home) => {
    setup()
    const files = loginFiles()
    assert.equal(startsAtLogin(), false)
    assert.equal(keepLogin(undefined), false)
    assert.deepEqual(fs.readdirSync(home), [], 'only when it is asked for')

    setStartAtLogin(true)
    assert.equal(startsAtLogin(), true)
    if (process.platform === 'darwin') assert.deepEqual(JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', files.login.path])).ProgramArguments, [files.script.path])

    // An update moves the plugin, so the next start has to point at the new place.
    fs.writeFileSync(files.script.path, 'old')
    assert.equal(keepLogin(true), true)
    fs.writeFileSync(path.join(home, '.zshrc'), '')
    const child = spawn(files.script.path, { env: { HOME: home, PATH: '/usr/bin:/bin', ORKOVO_PORT: '47911', ORKOVO_NO_SCAN: '1', ORKOVO_CLAUDE: process.env.ORKOVO_CLAUDE }, stdio: 'ignore' })
    try {
      const answer = await answering(47911)
      assert.equal(answer?.home, process.env.ORKOVO_HOME)
      assert.equal(answer.pid, child.pid, 'nothing is left between the system and the server')
    } finally {
      child.kill()
      await until(() => gone(child.pid))
    }

    setStartAtLogin(false)
    assert.equal(startsAtLogin(), false)
    assert.deepEqual([files.login, files.script].map((file) => fs.existsSync(file.path)), [false, false])

    // Claude Code leaves a marked folder behind. After an update the new version is next to it, and after a removal nothing is.
    const version = (name) => {
      const server = path.join(home, 'plugins/cache', name, 'server')
      fs.mkdirSync(server, { recursive: true })
      fs.writeFileSync(path.join(server, 'index.mjs'), `import fs from 'node:fs'; fs.writeFileSync('started', '${name}')`)
      return path.join(home, 'plugins/cache', name)
    }
    const [first, second] = [version('1.0.0'), version('1.1.0')]
    const old = loginFiles({ plugin: first })
    const started = () => {
      fs.rmSync(path.join(HOME, 'started'), { force: true })
      execFileSync(old.script.path, { env: { HOME: home, PATH: '/usr/bin:/bin' } })
      return fs.existsSync(path.join(HOME, 'started')) ? fs.readFileSync(path.join(HOME, 'started'), 'utf8') : ''
    }
    setStartAtLogin(true, old)
    assert.equal(started(), '1.0.0')
    fs.writeFileSync(path.join(first, '.orphaned_at'), '')
    assert.equal(started(), '1.1.0')
    fs.writeFileSync(path.join(second, '.orphaned_at'), '')
    assert.equal(started(), '')
    assert.deepEqual([old.login, old.script].map((file) => fs.existsSync(file.path)), [false, false])
    assert.equal(keepLogin(true), true, 'and when the plugin is back, so is this')
    // Taken away by hand, in the settings of the system.
    fs.rmSync(files.login.path)
    assert.deepEqual([keepLogin(true), startsAtLogin(), fs.existsSync(files.script.path)], [false, false, false])
  }))

test('the login files fit Linux and Windows too', () =>
  awayFromHome((home) => {
    const linux = loginFiles({ platform: 'linux', env: {}, shell: '/usr/bin/bash', home, data: '/home/a "b" 5%/.orkovo' })
    assert.equal(linux.login.path, path.join(home, '.config/autostart/com.orkovo.dashboard.desktop'))
    assert.match(linux.login.text, /^Exec="\/home\/a \\\\"b\\\\" 5%%\/\.orkovo\/Orkovo"$/m)
    assert.match(linux.script.text, /^exec '\/usr\/bin\/bash' -lic /m)
    assert.doesNotMatch(linux.script.text, /ORKOVO_HOME/)
    assert.match(loginFiles({ platform: 'linux', env: {}, shell: '/usr/bin/nu', home }).script.text, /^exec '\/bin\/sh' -lic /m)
    assert.equal(loginFiles({ platform: 'linux', env: { WSL_DISTRO_NAME: 'Ubuntu' } }), null)
    assert.equal(startsAtLogin(null), null)

    // Switched off in the desktop's own settings: that stays as it is.
    const files = { login: linux.login, script: { ...linux.script, path: path.join(home, 'Orkovo') } }
    setStartAtLogin(true, files)
    fs.appendFileSync(files.login.path, 'Hidden=true\n')
    assert.deepEqual([keepLogin(true, files), startsAtLogin(files)], [true, false])

    const windows = loginFiles({ platform: 'win32', home: 'C:\\Users\\José', env: { APPDATA: 'C:\\Users\\José\\AppData\\Roaming' }, data: 'C:\\Users\\José\\.orkovo', plugin: 'C:\\100% mine\\plugins\\cache\\1.0.0', node: 'C:\\Program Files\\nodejs\\node.exe' })
    assert.equal(windows.login.path, 'C:\\Users\\José\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\Orkovo.cmd')
    assert.match(windows.login.text, /^@echo off\r\n[\s\S]*\r\nif exist "C:\\Users\\José\\\.orkovo\\Orkovo\.cmd" "C:\\Users\\José\\\.orkovo\\Orkovo\.cmd"\r\n$/)
    assert.match(windows.script.text, /\r\nset "ORKOVO_NODE=C:\\Program Files\\nodejs\\node\.exe"\r\n/)
    assert.match(windows.script.text, /\r\nfor \/d %%p in \("C:\\100%% mine\\plugins\\cache\\1\.0\.0" "C:\\100%% mine\\plugins\\cache\\\*"\) do /)
    // Next to a copy that Claude Code did not install can be anything.
    for (const platform of ['win32', 'linux']) assert.ok(!loginFiles({ platform, env: {}, plugin: '/code/orkovo/plugin' }).script.text.includes('*'))
    assert.match(windows.script.text, /\r\n"%ORKOVO_NODE%" "%ORKOVO_PLUGIN%\\server\\start\.mjs" > login\.log 2>&1 & exit \/b\r\n$/)
  }))

test('installed as a plugin, it starts at login from the first time on, until the person switches it off', { skip: process.platform === 'win32' }, () =>
  awayFromHome(async (home) => {
    const plugin = path.join(home, '.claude/plugins/cache/orkovo/orkovo/1.0.0')
    for (const part of ['server', '.claude-plugin']) fs.cpSync(path.join(import.meta.dirname, '..', part), path.join(plugin, part), { recursive: true })
    const { ORKOVO_HOME, ...env } = process.env
    const files = loginFiles({ home, env, data: path.join(home, '.orkovo') })
    const during = async (folder, job) => {
      const child = spawn(process.execPath, [path.join(folder, 'server/index.mjs')], { env: { ...env, HOME: home, ORKOVO_PORT: '47912', ORKOVO_NO_SCAN: '1', ORKOVO_CLAUDE: '/usr/bin/false' }, stdio: 'ignore' })
      try {
        assert.equal((await answering(47912))?.home, path.join(home, '.orkovo'))
        const { key } = JSON.parse(fs.readFileSync(path.join(home, '.orkovo/server.json')))
        const ask = (method, where, body) => fetch(`http://127.0.0.1:47912/api${where}`, { method, headers: { Cookie: `orkovo_47912=${key}` }, body: body && JSON.stringify(body) }).then((answer) => answer.json())
        await job(ask)
      } finally {
        child.kill()
        await until(() => gone(child.pid))
      }
    }
    fs.mkdirSync(path.join(home, '.orkovo'))
    await during(path.join(import.meta.dirname, '..'), async (ask) => assert.equal((await ask('GET', '/state')).startAtLogin, false, 'not for a copy that is only tried'))
    await during(plugin, async (ask) => {
      assert.equal((await ask('GET', '/state')).startAtLogin, true)
      assert.ok(fs.readFileSync(files.script.path, 'utf8').includes('/1.0.0'))
      await ask('PATCH', '/settings', { startAtLogin: false })
      assert.equal(startsAtLogin(files), false)
    })
    await during(plugin, async (ask) => assert.equal((await ask('GET', '/state')).startAtLogin, false, 'off stays off'))
  }))

test('on Windows, Claude and the folders it must stay out of are found in the way Windows writes them', () =>
  awayFromHome((home) => {
    assert.equal(rulePath('C:\\Users\\ana\\my (old) app', true), '/c/Users/ana/my \\(old\\) app')
    assert.equal(rulePath('/Users/ana/app', false), '/Users/ana/app')

    const real = process.env.PATH
    try {
      process.env.PATH = [path.join(home, 'other'), path.join(home, 'npm')].join(path.delimiter)
      assert.equal(findClaude(true), 'claude')
      const make = (...parts) => (fs.mkdirSync(path.join(home, ...parts, '..'), { recursive: true }), fs.writeFileSync(path.join(home, ...parts), ''), path.join(home, ...parts))
      const npm = make('npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe')
      assert.equal(findClaude(true), npm)
      assert.equal(findClaude(true) === findClaude(false), false)
      const own = make('.local/bin/claude.exe')
      assert.equal(findClaude(true), own)
    } finally {
      process.env.PATH = real
    }
  }))

test('on Linux only the folders that matter are watched', async () => {
  const dir = fs.mkdtempSync(path.join(process.env.ORKOVO_HOME, 'watch-'))
  for (const folder of ['docs', 'node_modules/thing', '.claude/agents']) fs.mkdirSync(path.join(dir, folder), { recursive: true })
  await new Promise((resolve) => setTimeout(resolve, 200)) // the Mac still reports what was made just before
  let seen = 0
  const watcher = watchProject(dir, () => seen++, true)
  try {
    fs.writeFileSync(path.join(dir, 'node_modules/thing/readme.md'), 'x')
    await new Promise((resolve) => setTimeout(resolve, 300))
    assert.equal(seen, 0)
    for (const file of ['CLAUDE.md', 'docs/a.md', '.claude/agents/b.md']) {
      const before = seen
      fs.writeFileSync(path.join(dir, file), 'x')
      await until(() => seen > before)
    }
  } finally {
    watcher.close()
  }
})
