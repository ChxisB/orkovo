// The sound of a video: an original track made here from sine waves and noise, so there is nobody to ask before posting it.
// It rises under the title, drops when the app appears, sweeps with each change of page, ticks with each click and ends
// with the end card. Also the times of a video, as they sit on the beat of this track.
const RATE = 48000
export const BEAT = 0.5 // 120 a minute
const INTRO = 4 * BEAT // the title
const END_CARD = 7 * BEAT

/** When the app appears, when the end card starts (on a beat) and when the video ends, for a take of `duration` seconds. */
export function timeline(duration) {
  const outro = INTRO + Math.ceil(duration / BEAT) * BEAT
  return { intro: INTRO, outro, end: outro + END_CARD }
}

const hz = (note) => 440 * 2 ** ((note - 69) / 12)
const sine = (f, t) => Math.sin(2 * Math.PI * f * t)
// A chord: its bass note and three notes, as MIDI numbers.
const Am = [45, 57, 60, 64], F = [41, 57, 60, 65], C = [48, 55, 60, 64], G = [43, 55, 59, 62]
const ROUNDS = [[Am, F, C, G], [F, G, Am, Am], [C, G, Am, F]]
const KEYS = [0, 2, -2, 3, -3, 1, -1, 4] // each video in its own key

/** A 16-bit stereo WAV file. `swaps` and `clicks` are times in the video; `variant` picks the key and the chords. */
export function music({ intro, outro, end }, { swaps = [], clicks = [], variant = 0 } = {}) {
  const length = Math.ceil(end * RATE)
  const left = new Float32Array(length)
  const right = new Float32Array(length)
  let seed = 7 + variant
  const noise = () => (seed = (seed * 48271) % 2147483647) / 1073741823.5 - 1
  /** Adds `seconds` of `wave(t)` from `at` on. */
  const add = (at, seconds, gain, wave, pan = 0) => {
    const from = Math.round(at * RATE)
    for (let i = 0; i < seconds * RATE && from + i < length; i++) {
      const value = wave(i / RATE) * gain
      if (from + i < 0) continue
      left[from + i] += value * Math.min(1, 1 - pan)
      right[from + i] += value * Math.min(1, 1 + pan)
    }
  }
  // Noise through a low pass whose edge (0 to 1) may move.
  const soft = (edge) => {
    let last = 0
    return (t) => (last += edge(t) * (noise() - last))
  }
  const hiss = () => {
    let last = 0
    return () => {
      const next = noise()
      const high = next - last
      last = next
      return high / 2
    }
  }

  const kick = (at, gain = 0.9) => add(at, 0.35, gain, (t) => Math.sin(2 * Math.PI * (48 * t + (110 / 32) * (1 - Math.exp(-32 * t)))) * Math.exp(-9 * t))
  const clap = (at) => {
    const body = soft(() => 0.35)
    const high = hiss()
    add(at, 0.22, 0.5, (t) => (body(t) + high()) * (t < 0.03 ? 1 - (t % 0.01) / 0.01 : Math.exp(-22 * (t - 0.03))))
  }
  const hat = (at, gain, pan) => {
    const high = hiss()
    add(at, 0.08, gain, (t) => high() * Math.exp(-70 * t), pan)
  }
  const bass = (at, note) => add(at, 0.23, 0.34, (t) => (sine(hz(note), t) + 0.35 * sine(2 * hz(note), t) + 0.12 * sine(3 * hz(note), t)) * Math.min(1, t * 200) * Math.min(1, (0.23 - t) * 40))
  // A short bright note, and its two echoes, left and right of it.
  const pluck = (at, note, gain, pan) => {
    for (const [after, part, side] of [[0, 1, pan], [0.375, 0.42, -0.7], [0.75, 0.18, 0.7]])
      add(at + after, 0.4, gain * part, (t) => (sine(hz(note), t) + 0.45 * sine(2 * hz(note), t) * Math.exp(-18 * t) + 0.2 * sine(3 * hz(note), t) * Math.exp(-30 * t)) * Math.exp(-11 * t) * Math.min(1, t * 500), side)
  }
  // Two detuned saws per note, softened, that swell in and out. `duck` lets each kick breathe through.
  const pad = (at, seconds, notes, gain, duck) => notes.forEach((note, n) => [-1, 1].forEach((side) => {
    const f = hz(note) * (1 + side * 0.004)
    let low = 0
    add(at, seconds, gain, (t) => {
      low += 0.09 * (2 * ((f * t + n * 0.31) % 1) - 1 - low)
      const swell = Math.min(1, t / 0.35, (seconds - t) / 0.35)
      return low * swell * (duck ? 1 - 0.65 * Math.exp(-11 * ((at + t - intro) % BEAT)) : 1)
    }, side * 0.6)
  }))
  const boom = (at) => {
    add(at, 1.4, 0.8, (t) => sine(50, t) * Math.exp(-3.2 * t))
    const crash = hiss()
    add(at, 1.8, 0.28, (t) => crash() * Math.exp(-2.6 * t))
  }

  const round = ROUNDS[variant % ROUNDS.length]
  const key = KEYS[variant % KEYS.length]
  const chord = (bar) => round[bar % round.length].map((note) => note + key)

  // Under the title: the first chord swells and a sweep rises into the drop.
  const [, ...first] = chord(0)
  pad(0, intro, first, 0.11)
  const sweep = soft((t) => 0.02 + 0.5 * (t / intro) ** 3)
  add(0, intro, 0.5, (t) => sweep(t) * (t / intro) ** 2)
  first.concat(first.map((note) => note + 12)).forEach((note, n) => pluck(n * (intro / 8), note + 12, 0.09, n % 2 ? 0.3 : -0.3))
  boom(intro)

  // The groove, one chord a bar, until the end card.
  for (let beat = 0, at = intro; at < outro - 0.01; at = intro + ++beat * BEAT) {
    const [root, ...notes] = chord(Math.floor(beat / 4))
    kick(at)
    if (beat % 2) clap(at)
    hat(at + BEAT / 2, 0.2, 0.25)
    for (const part of [1, 3]) hat(at + (part * BEAT) / 4, 0.07, -0.35)
    bass(at + BEAT / 2, root)
    if (beat % 4 === 0) pad(at, Math.min(4 * BEAT, outro - at) + 0.2, notes, 0.085, true)
    const line = [0, 1, 2, 1, 2, 0, 2, 1]
    for (const half of [0, 1]) {
      const step = beat * 2 + half
      pluck(at + half * (BEAT / 2), notes[line[step % 8]] + 12 + (step % 16 > 11 ? 12 : 0), half ? 0.08 : 0.11, half ? 0.35 : -0.35)
    }
  }

  for (const at of swaps) {
    const air = soft((t) => 0.02 + 0.4 * Math.sin((Math.PI * Math.min(t, 0.7)) / 0.7) ** 2)
    add(at - 0.15, 0.7, 0.7, (t) => air(t) * Math.sin((Math.PI * t) / 0.7) ** 2)
  }
  for (const at of clicks) add(at, 0.06, 0.16, (t) => sine(1750, t) * Math.exp(-90 * t))

  // The end card: one hit, the home chord held, and a last run upward.
  const [root, ...home] = chord(0)
  kick(outro)
  boom(outro)
  pad(outro, end - outro, [root + 12, ...home], 0.1)
  home.concat(home.map((note) => note + 12)).forEach((note, n) => pluck(outro + n * (BEAT / 2), note + 12, 0.1, n % 2 ? 0.4 : -0.4))

  // Loud enough for a feed, with the peaks rounded off, and no click at either end.
  let power = 0
  for (let i = 0; i < length; i++) power += left[i] ** 2 + right[i] ** 2
  const boost = 0.2 / Math.sqrt(power / (2 * length))
  const file = Buffer.alloc(44 + length * 4)
  file.write('RIFF')
  file.writeUInt32LE(36 + length * 4, 4)
  file.write('WAVEfmt ', 8)
  file.writeUInt32LE(16, 16)
  file.writeUInt16LE(1, 20) // plain samples
  file.writeUInt16LE(2, 22)
  file.writeUInt32LE(RATE, 24)
  file.writeUInt32LE(RATE * 4, 28)
  file.writeUInt16LE(4, 32)
  file.writeUInt16LE(16, 34)
  file.write('data', 36)
  file.writeUInt32LE(length * 4, 40)
  for (let i = 0; i < length; i++) {
    const fade = Math.min(1, i / (0.02 * RATE), (length - i) / (1.2 * RATE))
    for (const [side, samples] of [left, right].entries())
      file.writeInt16LE(Math.round(Math.tanh(samples[i] * boost) * 0.89 * fade * 32767), 44 + i * 4 + side * 2)
  }
  return file
}
