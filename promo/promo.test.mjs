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
import { BPM, TRACKS, music, notesOf, timeline } from './music.mjs'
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

test('every video has its own track: on its beat, as long as the video, heard and not clipped', () => {
  const heard = new Set()
  TRACKS.forEach((track, variant) => {
    const times = timeline(3.1)
    const beats = (times.outro - times.intro) / (60 / BPM)
    assert.ok(Math.abs(beats - Math.round(beats)) < 1e-9, 'the end card starts on a beat')
    assert.ok(times.outro >= times.intro + 3.1)
    const wav = music(times, { swaps: [3], clicks: [2.5], variant })
    assert.equal(wav.length, 44 + Math.ceil(times.end * 48000) * 4)
    const samples = new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) / 2)
    const loud = (from, to) => {
      const part = samples.subarray(Math.round(from * 48000) * 2, Math.round(to * 48000) * 2)
      return Math.sqrt(part.reduce((sum, one) => sum + one * one, 0) / part.length) / 32767
    }
    const title = loud(0, times.intro), groove = loud(times.intro, times.outro)
    assert.ok(groove > 0.08 && groove < 0.4, `loudness of track ${variant + 1}: ${groove}`)
    assert.ok(title > 0.02 && title < groove, `title of track ${variant + 1}: ${title}, then ${groove}`)
    assert.ok(samples.every((one) => Math.abs(one) < 32000))
    assert.ok(wav.equals(music(times, { swaps: [3], clicks: [2.5], variant })), 'the same track every time')
    heard.add(wav.toString('base64'))
  })
  assert.equal(heard.size, 8)
})

test('no tune is high or sharp', () => {
  TRACKS.forEach(({ chords, parts }, variant) => {
    // Every note of every part, over the four bars of chords, and the end card's top note.
    const notes = [chords[0][1] + 12]
    for (const [, pattern] of parts)
      for (let i = 0; i < 4 * pattern.length; i++) {
        const letter = pattern[i % pattern.length]
        if (letter !== '.' && letter !== '-') notes.push(...notesOf(chords[Math.floor(i / 16) % chords.length], letter))
      }
    assert.ok(Math.max(...notes) <= 76, `highest note of track ${variant + 1}: ${Math.max(...notes)}`)
    // How fast the wave moves for its size: high sounds move it fast.
    const wav = music(timeline(8), { variant })
    const samples = new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) / 2)
    let moved = 0, size = 0
    for (let i = 2; i < samples.length; i++) {
      moved += (samples[i] - samples[i - 2]) ** 2
      size += samples[i] ** 2
    }
    assert.ok(moved / size < 0.006, `sharpness of track ${variant + 1}: ${(moved / size).toFixed(4)}`)
  })
})

test('the tune gives way to each kick and is back before the next', () => {
  TRACKS.push({ chords: [[45, 69, 73, 76]], parts: [['pad', '1---------------', 1]] }) // one held A, 440 Hz
  try {
    const times = timeline(3)
    const wav = music(times, { variant: TRACKS.length - 1 })
    const samples = new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) / 2)
    // How much of the A there is, apart from the drums, for 50 ms from `at` seconds after the third beat.
    const a = (at) => {
      const from = Math.round((times.intro + (2 * 60) / BPM + at) * 48000)
      let s = 0, c = 0
      for (let i = from; i < from + 2400; i++) {
        s += samples[i * 2] * Math.sin((2 * Math.PI * 440 * i) / 48000)
        c += samples[i * 2] * Math.cos((2 * Math.PI * 440 * i) / 48000)
      }
      return Math.hypot(s, c)
    }
    const dip = a(0.03) / a(0.41)
    assert.ok(dip > 0.5 && dip < 0.85, `after the kick, against before the next: ${dip.toFixed(2)}`)
  } finally {
    TRACKS.pop()
  }
})

test('a long note stays in tune', () => {
  // How often the wave repeats in the tenth of a second from `at`: where it best matches itself, shifted.
  const pitch = (samples, at, near) => {
    const from = Math.round(at * 48000)
    const match = (lag) => {
      let sum = 0
      for (let i = from; i < from + 4800; i++) sum += samples[i * 2] * samples[(i + lag) * 2]
      return sum
    }
    let best = Math.round((48000 / near) * 0.8)
    for (let lag = best; lag <= (48000 / near) * 1.25; lag++) if (match(lag) > match(best)) best = lag
    const [before, top, after] = [match(best - 1), match(best), match(best + 1)]
    return 48000 / (best + (before - after) / (2 * (before - 2 * top + after)))
  }
  for (const name of ['guitar', 'epiano', 'upright', 'pad']) {
    TRACKS.push({ chords: [[45, 57, 61, 64]], parts: [[name, '1---------------', 1]] }) // one A, 220 Hz, for a whole bar
    try {
      const times = timeline(3)
      const wav = music(times, { variant: TRACKS.length - 1 })
      const samples = new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) / 2)
      for (const later of [0.7, 2.7, 4.7].map((beats) => (beats * 60) / BPM)) { // just before the next kick
        const heard = pitch(samples, times.intro + later, 220)
        assert.ok(Math.abs(heard / 220 - 1) < 0.01, `${name}, ${later} s in: ${heard.toFixed(1)} Hz, not 220`)
      }
    } finally {
      TRACKS.pop()
    }
  }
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
