// The sound of each video: an original tune made here from sine waves and noise, so there is nobody to ask before
// posting it. All eight are upbeat instrumentals on one dance beat, with warm piano chords off the beat, muted guitar,
// a round bouncing bass and a soft held pad, and nothing high or sharp. Each has its own key, chords, rhythm and
// melody, led by the piano, the guitar or both. Each track rises under the title, bounces when the app appears,
// brushes past with each change of page, taps with each click and ends with the end card.
// Also the times of a video, as they sit on that beat.
const RATE = 48000
export const BPM = 124
const STEPS = 4 // to a beat
const BAR = 4 * STEPS

// The same drums under all eight.
const DRUMS = [
  ['kick', 'x...x...x...x...', 0.6],
  ['clap', '....x.......x...', 0.4],
  ['shaker', '..x...x...x...x.', 0.22, 0.25],
]

// One tune a video, in the order of promo/scenes. A chord is its bass note and three notes, as MIDI numbers, one to a
// bar. A part is [instrument, pattern, loudness, side]. A pattern has one letter for each step, and loops:
//   x the drum, or the whole chord   0 the bass note   f its fifth   o its octave
//   1-3 the chord's notes   4-6 an octave up   - holds the note before   . rest
// The first part of a tune is also what is heard under the title.
export const TRACKS = [
  { // Say it: G, the piano leads with a skipping tune
    chords: [[43, 55, 59, 62], [48, 55, 60, 64], [40, 55, 59, 64], [38, 54, 57, 62]],
    parts: [
      ['epiano', '4-.4-.5-..6-5-4-3-.3-.4-..3-2-..', 0.24, 0.2],
      ['epiano', '..x...x...x...x.', 0.08, -0.3],
      ['pad', 'x---------------', 0.07],
      ['guitar', '1.3.2.3.1.3.2.3.', 0.18, -0.25],
      ['upright', '..0-..0-..0-..o-', 0.45],
    ],
  },
  { // See the change: C, from the F chord; the guitar leads over syncopated piano
    chords: [[41, 57, 60, 65], [43, 55, 59, 62], [45, 57, 60, 64], [36, 55, 60, 64]],
    parts: [
      ['epiano', 'x-----x-----x---', 0.14, -0.2],
      ['pad', 'x---------------', 0.07],
      ['guitar', '3-.4-.5-4-.3-.2-', 0.3, 0.3],
      ['upright', '..0-..0-..0-..o-', 0.45],
    ],
  },
  { // Factory floor: D, the guitar's riff and the piano's answer take turns over a steady machine
    chords: [[38, 54, 57, 62], [47, 54, 59, 62], [43, 55, 59, 62], [45, 57, 61, 64]],
    parts: [
      ['guitar', '1.1.4-.1..5-4-3-1.1.3.1.1.1.3.1.', 0.3, -0.25],
      ['epiano', '..x...x...x...x.6-..5-..4-5-....', 0.18, 0.25],
      ['pad', 'x---------------', 0.06],
      ['upright', '..0...0...0...f.', 0.5],
    ],
  },
  { // It tests your website: A, the piano leads off the beat, the guitar taps back
    chords: [[45, 57, 61, 64], [40, 56, 59, 64], [42, 54, 57, 61], [38, 54, 57, 62]],
    parts: [
      ['epiano', '..4-5-..5-4-..3-..4-6-..5-......', 0.24, 0.2],
      ['epiano', 'x-....x-....x-..', 0.1, -0.25],
      ['pad', 'x---------------', 0.07],
      ['guitar', '....1.2.....3.2.', 0.2, 0.3],
      ['upright', '..o-..0-..o-..f-', 0.42],
    ],
  },
  { // Every question, one list: F, the guitar leads with a singing line
    chords: [[41, 57, 60, 64], [38, 53, 57, 60], [46, 53, 57, 62], [48, 55, 60, 64]],
    parts: [
      ['guitar', '5-..5-4-..3-4-..6-5-..4-..3-....', 0.36, 0.2],
      ['epiano', '..x-..x-..x-..x-', 0.08, -0.3],
      ['pad', 'x---------------', 0.07],
      ['upright', '..0-..0-..f-..o-', 0.45],
    ],
  },
  { // An AI for every step: E, the guitar climbs step by step and the piano comes back down
    chords: [[40, 56, 59, 64], [45, 57, 61, 64], [37, 56, 61, 64], [47, 54, 59, 63]],
    parts: [
      ['guitar', '1-2-3-4-5-..4-..1..2..3.....2.3.', 0.32, -0.25],
      ['epiano', '..x-..x-..x-..x-6-..5-..4-3-....', 0.2, 0.25],
      ['pad', 'x---------------', 0.07],
      ['upright', '..0-..o-..0-..o-', 0.45],
    ],
  },
  { // Facts, checked: B flat, the piano leads in threes against the beat
    chords: [[46, 53, 58, 62], [39, 55, 58, 63], [43, 55, 58, 62], [41, 57, 60, 65]],
    parts: [
      ['epiano', 'x--x--x---x-x---', 0.13, -0.2],
      ['epiano', '4--5--4-3-..5---4--3--4-5-......', 0.2, 0.3],
      ['pad', 'x---------------', 0.06],
      ['guitar', '..1...1...2...2.', 0.22, 0.3],
      ['upright', '..0-..0-...0..o-', 0.45],
    ],
  },
  { // Two lives: E flat, one tune, two bars of it on the guitar and then two on the piano
    chords: [[39, 55, 58, 63], [36, 55, 60, 63], [44, 56, 60, 63], [46, 53, 58, 62]],
    parts: [
      ['guitar', '3-..4-5-..4-3-..5-..6-5-4-......1.3.2.3.1.3.2.3.1.3.2.3.1.3.2.3.', 0.3, -0.3],
      ['epiano', '..x...x...x...x...x...x...x...x.3-..4-5-..4-3-..5-..6-5-4-......', 0.22, 0.3],
      ['pad', 'x---------------', 0.07],
      ['upright', '..0-..0-..0-..f-', 0.45],
    ],
  },
]

/** When the app appears, when the end card starts (on a beat) and when the video ends, for a take of `duration` seconds. */
export function timeline(duration) {
  const beat = 60 / BPM
  const about = (seconds) => Math.round(seconds / beat) * beat
  const intro = about(2) // the title
  const outro = intro + Math.ceil(duration / beat) * beat
  return { intro, outro, end: outro + about(3.5) }
}

const hz = (note) => 440 * 2 ** ((note - 69) / 12)
const sine = (f, t) => Math.sin(2 * Math.PI * f * t)

/** The notes that a letter of a pattern stands for. */
export function notesOf([root, ...notes], letter) {
  if (letter === 'x') return notes
  if ('0fo'.includes(letter)) return [root + { 0: 0, f: 7, o: 12 }[letter]]
  return [notes[(letter - 1) % 3] + 12 * Math.floor((letter - 1) / 3)]
}

/** A 16-bit stereo WAV file. `swaps` and `clicks` are times in the video; `variant` picks the track. */
export function music({ intro, outro, end }, { swaps = [], clicks = [], variant = 0 } = {}) {
  const { chords, parts } = TRACKS[variant % TRACKS.length]
  const beat = 60 / BPM
  const length = Math.ceil(end * RATE)
  const left = new Float32Array(length)
  const right = new Float32Array(length)
  const send = new Float32Array(length) // what the echo of the room hears
  let seed = 7 + variant
  const noise = () => (seed = (seed * 48271) % 2147483647) / 1073741823.5 - 1
  /** Adds `seconds` of `wave(t)` from `at` on. `wet` is how much of it the room hears. */
  const add = (at, seconds, gain, wave, pan = 0, wet = 0.3) => {
    const from = Math.round(at * RATE)
    for (let i = 0; i < seconds * RATE && from + i < length; i++) {
      const value = wave(i / RATE) * gain
      if (from + i < 0) continue
      left[from + i] += value * Math.min(1, 1 - pan)
      right[from + i] += value * Math.min(1, 1 + pan)
      send[from + i] += value * wet
    }
  }
  // Noise through a low pass; a smaller edge (0 to 1) is duller.
  const soft = (edge) => {
    let last = 0
    return () => (last += edge * (noise() - last))
  }
  // Fades in over `attack` seconds and out over the last `release`, so that a held note has no click.
  const held = (t, seconds, attack, release) => Math.max(0, Math.min(1, t / attack, (seconds - t) / release))
  // A plucked string: a burst of noise that goes round and round, duller each time.
  const string = (f, ring, bright) => {
    const delay = RATE / f - 0.5
    const line = new Float32Array(Math.ceil(delay) + 2)
    const burst = soft(bright)
    let i = 0
    return () => {
      const back = (ago) => (i >= ago ? line[(i - ago) % line.length] : 0)
      const whole = Math.floor(delay), part = delay - whole
      const old = back(whole) * (1 - part) + back(whole + 1) * part
      const older = back(whole + 1) * (1 - part) + back(whole + 2) * part
      const value = i < delay ? burst() : ring * 0.5 * (old + older)
      line[i % line.length] = value
      i++
      return value
    }
  }

  // Each takes (at, loudness, side).
  const drums = {
    kick: (at, gain) => add(at, 0.3, gain, (t) => Math.sin(2 * Math.PI * (48 * t + (80 / 32) * (1 - Math.exp(-32 * t)))) * Math.exp(-11 * t), 0, 0),
    clap: (at, gain) => {
      const body = soft(0.2)
      add(at, 0.25, gain, (t) => (body() * 1.6 + 0.3 * sine(175, t)) * Math.exp(-17 * t) * Math.min(1, t * 200), 0, 0.5)
    },
    shaker: (at, gain, pan) => {
      const body = soft(0.2)
      add(at, 0.12, gain, (t) => body() * Math.sin((Math.PI * t) / 0.12) ** 2, pan, 0.2)
    },
  }

  // Each takes (at, MIDI note, seconds, loudness, side). No vibrato: every note stays at its own pitch.
  const tones = {
    upright: (at, note, seconds, gain) => {
      const pluck = string(hz(note), 0.996, 0.15)
      const length = Math.max(seconds, 0.35)
      add(at, length, gain, (t) => (pluck() + 0.8 * sine(hz(note), t) * Math.exp(-4 * t)) * held(t, length, 0.008, 0.05), 0, 0.1)
    },
    epiano: (at, note, seconds, gain, pan) => {
      const length = seconds + 0.4
      add(at, length, gain, (t) => Math.sin(2 * Math.PI * hz(note) * t + 0.8 * Math.exp(-3 * t) * sine(hz(note), t)) * Math.exp(-1.6 * t) * (1 + 0.12 * sine(4.3, t)) * held(t, length, 0.015, 0.3), pan, 0.5)
    },
    guitar: (at, note, seconds, gain, pan) => {
      const pluck = string(hz(note), 0.996, 0.12)
      const length = seconds + 0.25 // muted soon after the note
      // A strum: the higher strings a little later.
      add(at + Math.max(0, note - 48) * 0.0015, length, gain * 4, (t) => pluck() * held(t, length, 0.008, 0.2), pan)
    },
    // A soft held chord of plain sine waves: one voice on each side, barely apart.
    pad: (at, note, seconds, gain) => {
      const length = seconds + 0.3
      for (const side of [-1, 1]) {
        const f = hz(note) * (1 + 0.001 * side)
        add(at, length, gain, (t) => (sine(f, t) + 0.3 * sine(2 * f, t)) * held(t, length, 0.15, 0.3), side)
      }
    },
  }

  const step = beat / STEPS
  /** Plays parts from `first` to `until`. */
  const play = (these, first, until) => {
    for (const [name, pattern, gain, pan] of these)
      for (let i = 0; ; i++) {
        const at = first + i * step
        if (at >= until - 0.01) break
        const letter = pattern[i % pattern.length]
        if (letter === '.' || letter === '-') continue
        if (drums[name]) {
          drums[name](at, gain, pan)
          continue
        }
        let long = 1
        while (pattern[(i % pattern.length) + long] === '-') long++
        for (const note of notesOf(chords[Math.floor(i / BAR) % chords.length], letter))
          tones[name](at, note, Math.min(long * step, until - at), gain, pan)
      }
  }

  play(parts.slice(0, 1), 0, intro) // under the title
  play(parts, intro, outro)
  // The bounce: the tune gives way to each kick and is back by the next. Over 5 ms, so that it does not tick.
  for (let i = Math.round(intro * RATE); i < Math.round(outro * RATE); i++) {
    const since = (i / RATE - intro) % beat
    const level = 1 - 0.5 * Math.exp(-9 * since) * Math.min(1, since * 200)
    left[i] *= level
    right[i] *= level
    send[i] *= level
  }
  play(DRUMS, intro, outro) // after it, so that the drums are not lowered

  // A low brush of air for a change of page, and a muted tap for a click.
  for (const at of swaps) {
    const air = soft(0.06)
    add(at - 0.15, 0.7, 0.3, (t) => air() * Math.sin((Math.PI * t) / 0.7) ** 2)
  }
  for (const at of clicks) add(at, 0.08, 0.08, (t) => sine(330, t) * Math.exp(-50 * t) * Math.min(1, t * 300), 0, 0.2)

  // The end card: the first chord held, and rolled up slowly on the guitar.
  const [root, ...home] = chords[0]
  drums.kick(outro, 0.45)
  tones.upright(outro, root, end - outro, 0.45)
  for (const note of home) tones.epiano(outro, note, end - outro, 0.13)
  for (const [n, note] of [...home, home[0] + 12].entries()) tones.guitar(outro + (n + 1) * (beat / 2), note, beat * 2, 0.12)

  // The room: four echoes that fade, then two that blur them. Each ear has its own, a little apart.
  for (const [samples, spread] of [[left, 0], [right, 23]]) {
    const wet = new Float32Array(length)
    for (const size of [1557, 1617, 1491, 1422]) {
      const line = new Float32Array(size + spread)
      let dull = 0
      for (let i = 0; i < length; i++) {
        const echo = line[i % line.length]
        dull += 0.6 * (echo - dull)
        line[i % line.length] = send[i] + dull * 0.76
        wet[i] += echo / 4
      }
    }
    for (const size of [556, 225]) {
      const line = new Float32Array(size + spread)
      for (let i = 0; i < length; i++) {
        const echo = line[i % line.length]
        line[i % line.length] = wet[i] + echo * 0.5
        wet[i] = echo - wet[i] * 0.5
      }
    }
    // The top taken off, twice over, so that nothing is sharp or hissy.
    let once = 0, twice = 0
    for (let i = 0; i < length; i++) {
      once += 0.4 * (samples[i] + wet[i] * 0.3 - once)
      samples[i] = twice += 0.4 * (once - twice)
    }
  }

  // Loud enough for a feed, with the peaks rounded off, and no click at either end.
  let power = 0
  for (let i = 0; i < length; i++) power += left[i] ** 2 + right[i] ** 2
  const boost = 0.15 / Math.sqrt(power / (2 * length))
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
