// Checks the video kit's own logic, without Chrome, ffmpeg or a download: node --test promo/promo.test.mjs
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { cut } from './record.mjs'
import { entryFor } from './script.mjs'

test('waiting is cut out of every time in a take', () => {
  const take = { frames: [{ t: 11, file: 'a' }, { t: 18, file: 'b' }], pointer: [], focus: [], captions: [{ t: 16, text: 'x' }], clicks: [14] }
  const done = cut(take, 10, 20, [[12, 15]])
  assert.equal(done.duration, 7)
  assert.deepEqual(done.frames, [{ t: 1, file: 'a' }, { t: 5, file: 'b' }])
  assert.deepEqual(done.captions, [{ t: 3, text: 'x' }])
  assert.deepEqual(done.clicks, [2]) // a click inside the waiting moves to where the cut starts
})

test('a prompt gets its own entry of the script, and a `once` entry only one', (t) => {
  const demo = fs.mkdtempSync(path.join(os.tmpdir(), 'promo-test-'))
  t.after(() => fs.rmSync(demo, { recursive: true, force: true }))
  process.env.PROMO_DEMO = demo
  const script = [
    { chat: 'reminder', do: 'chat' },
    { task: 'reminder', step: 'Review', once: true, do: 'first review' },
    { task: 'reminder', step: 'Review', do: 'second review' },
    { task: 'reminder', do: 'any other step' },
  ]
  fs.writeFileSync(path.join(demo, 'script.json'), JSON.stringify(script))
  const review = '# Task\nSend a reminder\n\nReview the changes'
  assert.equal(entryFor('please add a reminder').do, 'chat')
  assert.equal(entryFor(review).do, 'first review')
  assert.equal(entryFor(review).do, 'second review')
  assert.equal(entryFor('# Task\nSend a reminder\n\nPlan this task').do, 'any other step')
})

test('the OpenCode stand-in is ready with a local model, and ends when Orkovo lets go', { timeout: 10_000 }, async (t) => {
  const program = fileURLToPath(new URL('fake-others.mjs', import.meta.url))
  const child = spawn(process.execPath, [program, 'opencode', 'serve'], { stdio: ['pipe', 'pipe', 'inherit'] })
  t.after(() => child.kill())
  const closed = new Promise((resolve) => child.on('close', resolve))
  const line = await new Promise((resolve) => readline.createInterface({ input: child.stdout }).once('line', resolve))
  const { url } = JSON.parse(line)
  const { data } = await (await fetch(`${url}/api/model`)).json()
  assert.deepEqual(data.map((one) => one.providerID), ['ollama'])
  child.stdin.end()
  assert.equal(await closed, 0)
})
