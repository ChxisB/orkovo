// Makes the promotion videos in promo/videos, each in 16:9 and 9:16.
//
//   node promo/make.mjs      all videos
//   node promo/make.mjs 1    one video, by its number in promo/scenes
//
// Needs a Mac with Node, Google Chrome and ffmpeg (with libx264). No packages.
// It downloads the released Orkovo (VERSION in demo.mjs), runs it with made-up projects and a stand-in Claude in
// /Users/Shared/orkovo-demo, records it, draws both shapes and checks the files. That folder is deleted at the end.
// A video is one file in promo/scenes: its title, projects, scripted answers (see fake-claude.mjs), clicks and captions.
// The app is recorded in dark mode. stage.html draws the show around it and music.mjs makes each video's own track.
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { openChrome } from './chrome.mjs'
import { DEMO, VERSION, release, startOrkovo } from './demo.mjs'
import { music, timeline } from './music.mjs'
import { record } from './record.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const videos = path.join(here, 'videos')
const SHAPES = { '16x9': { width: 1920, height: 1080 }, '9x16': { width: 1080, height: 1920 } }
const FPS = 30

async function render(take, server, name, { width, height }, { title, times, sound }, out) {
  const assets = path.join(server, 'dist', 'assets')
  const font = fs.readdirSync(assets).find((file) => /^geist-latin-wght-normal.*\.woff2$/.test(file))
  const chrome = await openChrome(path.join(DEMO, `draw-${name}`), { width, height })
  let encoder
  try {
    await chrome.send('Page.navigate', { url: pathToFileURL(path.join(here, 'stage.html')).href })
    for (let tries = 0; !(await chrome.evaluate(`typeof draw === 'function'`).catch(() => false)); tries++)
      if (tries > 100) throw new Error('The stage did not open.')
      else await new Promise((resolve) => setTimeout(resolve, 50))
    const recording = { ...take, frames: take.frames.map(({ t, file }) => ({ t, src: pathToFileURL(file).href })) }
    const options = { width, height, title, times, font: pathToFileURL(path.join(assets, font)).href, logoFile: pathToFileURL(path.join(here, '..', '.github', 'readme', 'logo-dark.svg')).href }
    await chrome.evaluate(`load(${JSON.stringify(recording)}, ${JSON.stringify(options)})`)

    encoder = spawn('ffmpeg', [
      '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
      '-i', sound,
      '-vf', 'scale=in_color_matrix=bt601:in_range=pc:out_color_matrix=bt709:out_range=tv,format=yuv420p',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
      '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', out,
    ], { stdio: ['pipe', 'ignore', 'inherit'] })
    const encoded = new Promise((resolve, reject) => encoder.on('error', reject).on('close', (code) => (code ? reject(new Error(`ffmpeg failed (${code}).`)) : resolve())))
    encoded.catch(() => {})
    encoder.stdin.on('error', () => {})
    for (let number = 0; number < Math.round(times.end * FPS); number++) {
      const picture = await chrome.evaluate(`draw(${number / FPS})`)
      if (!encoder.stdin.write(Buffer.from(picture.slice(picture.indexOf(',') + 1), 'base64')))
        await Promise.race([new Promise((resolve) => encoder.stdin.once('drain', resolve)), encoded])
    }
    encoder.stdin.end()
    await encoded
  } finally {
    encoder?.kill()
    await chrome.close()
  }
}

// An MP4 can be played while it still loads when its index (moov) comes before its pictures (mdat).
function startsFast(file) {
  const bytes = fs.readFileSync(file)
  for (let at = 0; at + 8 <= bytes.length;) {
    const type = bytes.toString('latin1', at + 4, at + 8)
    if (type === 'moov' || type === 'mdat') return type === 'moov'
    const size = bytes.readUInt32BE(at)
    if (size < 8) break
    at += size
  }
  return false
}

function check(file, { width, height }) {
  const { streams, format } = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate,pix_fmt:format=duration', '-of', 'json', file]))
  const video = streams.find((stream) => stream.codec_type === 'video') ?? {}
  const audio = streams.find((stream) => stream.codec_type === 'audio') ?? {}
  const seconds = Number(format.duration)
  const wrong = [
    [video.width === width && video.height === height, `size is ${video.width}x${video.height}, not ${width}x${height}`],
    [video.r_frame_rate === `${FPS}/1`, `${video.r_frame_rate} pictures a second, not ${FPS}`],
    [video.codec_name === 'h264' && video.pix_fmt === 'yuv420p', `video is ${video.codec_name} ${video.pix_fmt}, not h264 yuv420p`],
    [audio.codec_name === 'aac', 'no AAC sound track'],
    [seconds >= 15 && seconds <= 30, `length is ${seconds} s, not 15 to 30`],
    [startsFast(file), 'not faststart'],
  ].filter(([right]) => !right).map(([, why]) => why)
  if (wrong.length) throw new Error(`${path.basename(file)}: ${wrong.join('; ')}.`)
  console.log(`${path.relative(process.cwd(), file)}  ${width}x${height}  ${seconds.toFixed(1)} s  ok`)
}

const wanted = process.argv[2]
const scenes = fs.readdirSync(path.join(here, 'scenes'))
  .filter((file) => file.endsWith('.mjs') && (!wanted || parseInt(file) === Number(wanted)))
  .sort()
if (!scenes.length) throw new Error(`No scene ${wanted ?? ''} in promo/scenes.`)

// Made here, so that two runs can not use it at once, and only our own is ever deleted.
try {
  fs.mkdirSync(DEMO, { mode: 0o700 })
} catch (error) {
  if (error.code !== 'EEXIST') throw error
  throw new Error(`${DEMO} is there already: another run is at work, or one was cut off. Delete the folder and try again.`)
}
let demo
const clean = () => fs.rmSync(DEMO, { recursive: true, force: true, maxRetries: 5 })
// Chrome stops by itself when this process does, as its pipe closes. The server is stopped here.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'])
  process.once(signal, async () => {
    await demo?.stop()
    clean()
    process.exit(130)
  })

try {
  const server = await release(path.join(DEMO, 'release'))
  fs.mkdirSync(videos, { recursive: true })
  for (const file of scenes) {
    const { default: scene } = await import(pathToFileURL(path.join(here, 'scenes', file)))
    const name = file.replace('.mjs', '')
    console.log(`${name}: recording Orkovo ${VERSION}`)
    let take
    demo = await startOrkovo(server, scene)
    try {
      take = await record(scene, demo)
    } finally {
      await demo.stop()
    }
    if (take.version !== VERSION) throw new Error(`The page reported version ${take.version}, not ${VERSION}.`)
    console.log(`${name}: page reported ${take.version}, ${take.frames.length} pictures, ${take.duration.toFixed(1)} s`)
    const times = timeline(take.duration)
    const inVideo = (t) => times.intro + t
    const sound = path.join(DEMO, `${name}.wav`)
    fs.writeFileSync(sound, music(times, { swaps: take.swaps.map((one) => inVideo(one.t)), clicks: take.clicks.map(inVideo), variant: parseInt(file) - 1 }))
    for (const [shape, size] of Object.entries(SHAPES)) {
      const out = path.join(videos, `${name}-${shape}.mp4`)
      await render(take, server, shape, size, { title: scene.title, times, sound }, out)
      check(out, size)
    }
  }
} finally {
  clean()
}
