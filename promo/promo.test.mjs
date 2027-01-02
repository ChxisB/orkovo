// Checks the video kit's own logic, without Chrome, ffmpeg or a download: node --test promo/promo.test.mjs
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { BEAT, music, timeline } from './music.mjs'
import { cut } from './record.mjs'
import { entryFor } from './script.mjs'

test('waiting is cut out of every time in a take', () => {
  const take = { frames: [{ t: 11, file: 'a' }, { t: 18, file: 'b' }], pointer: [], focus: [], captions: [{ t: 16, text: 'x' }], clicks: [14], swaps: [{ from: 11, t: 16 }] }
  const done = cut(take, 10, 20, [[12, 15]])
  assert.equal(done.duration, 7)
  assert.deepEqual(done.frames, [{ t: 1, file: 'a' }, { t: 5, file: 'b' }])
  assert.deepEqual(done.captions, [{ t: 3, text: 'x' }])
  assert.deepEqual(done.clicks, [2]) // a click inside the waiting moves to where the cut starts
  assert.deepEqual(done.swaps, [{ from: 1, t: 3 }])
})

test('the end card starts on a beat, and the track is as long as the video, heard and not clipped', () => {
  const times = timeline(3.1)
  assert.equal((times.outro - times.intro) % BEAT, 0)
  assert.ok(times.outro >= times.intro + 3.1)
  const wav = music(times, { swaps: [3], clicks: [2.5], variant: 1 })
  assert.equal(wav.length, 44 + Math.ceil(times.end * 48000) * 4)
  const samples = new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) / 2)
  const loud = Math.sqrt(samples.reduce((sum, one) => sum + one * one, 0) / samples.length) / 32767
  assert.ok(loud > 0.08 && loud < 0.4, `loudness ${loud}`)
  assert.ok(samples.every((one) => Math.abs(one) < 32000))
  assert.ok(wav.equals(music(times, { swaps: [3], clicks: [2.5], variant: 1 })), 'the same track every time')
})

test('the camera glides from place to place, and the window stays on the page and on the picture', () => {
  // The stage's script, run without a browser: only what it asks of one as it loads is stood in.
  const stage = vm.createContext({ document: { querySelector: () => ({ getContext: () => ({}) }) } })
  const run = (code) => vm.runInContext(code, stage)
  run(fs.readFileSync(new URL('stage.html', import.meta.url), 'utf8').match(/<script>([^]*)<\/script>/)[1])
  run('take = { focus: [{ t: 0, x: 0, y: 0, w: 300 }, { t: 2, x: 1280, y: 800, w: 900, seconds: 1 }] }')
  assert.deepEqual([2, 2.5, 3].map((t) => run(`camera(${t}).x`)), [0, 640, 1280])
  for (const [tall, height] of [[true, 1920], [false, 1080]])
    for (let t = 0; t <= 4; t += 0.1) {
      const { box, crop } = run(`tall = ${tall}; view(camera(${t}))`)
      const onPage = crop.x >= 0 && crop.y >= 0 && crop.x + crop.w <= 1280.001 && crop.y + crop.h <= 800.001
      assert.ok(onPage && box.y + box.h + run('BAR') <= height, `tall ${tall}, ${t} s: ${JSON.stringify({ box, crop })}`)
    }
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
