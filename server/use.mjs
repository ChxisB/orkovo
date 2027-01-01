// How much of this computer's CPU and GPU Orkovo uses, which task or chat it is for, and how busy the whole computer is. Each
// system tells how much time every program has used since it started, and two such readings give the percent. Nothing is read
// until a page asks.
import fs from 'node:fs'
import os from 'node:os'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { run, workers } from './run.mjs'
import { NVIDIA, busiest, keep, parseNvidia } from './machine.mjs'

// shortcut: macOS itself starts the iPhone simulator, so it counts for no task. Find it by the simulator's folder if that matters.
// shortcut: a program left by an earlier start of the server, or whose parent ended before any reading saw it, has no owner.
// Keep owners in a file, or follow process groups, if such programs turn out to use much.

// A reading is { now, gpu: whether the graphics card can be read, own: [pid of the app's window], list: [program] }.
// A program is { pid, ppid, start, cpu, kids, gpu }, all times in ms. `now` and `start` count from the same moment.
// `cpu`, `gpu` and `kids` (the ended programs it waited for, null where that is unknown) are used since the program started.
const LIMITS = { timeout: 10_000, maxBuffer: 16 * 1024 * 1024 }

/** The programs that are one of the roots or were started by one, however far down. */
export function family(list, roots) {
  const children = Map.groupBy(list, (program) => program.ppid)
  const found = new Map()
  const add = (program) => {
    if (found.has(program.pid)) return
    found.set(program.pid, program)
    children.get(program.pid)?.forEach(add)
  }
  list.filter((program) => roots.has(program.pid)).forEach(add)
  return [...found.values()]
}

// Windows, and nvidia-smi on Linux, only tell how busy a card is right now, so the time of each program is added up here.
// shortcut: that takes one look to stand for the whole time between two readings. Read a running time if it jumps too much.
export function adding() {
  let last = { at: 0, ms: new Map() }
  return (now, busy) => {
    const passed = last.at && Math.min(now - last.at, 30_000)
    last = { at: now, ms: new Map([...busy].map(([pid, percent]) => [pid, (last.ms.get(pid) ?? 0) + (percent / 100) * passed])) }
    return last.ms
  }
}

// ---- macOS ------------------------------------------------------------------

export const parsePs = (text) =>
  text.split('\n').flatMap((line) => {
    const [pid, ppid] = line.trim().split(/\s+/).map(Number)
    return pid ? [{ pid, ppid }] : []
  })

// ps leaves out the time of programs that have ended, so builds would read far too low. proc_pid_rusage has it.
const USAGE = `ObjC.import('Foundation')
ObjC.bindFunction('proc_pid_rusage', ['int', ['int', 'int', 'void *']])
ObjC.bindFunction('mach_absolute_time', ['unsigned long long', []])
function run(pids) {
  const data = $.NSMutableData.dataWithLength(296)
  const read = pids.map((pid) => $.proc_pid_rusage(Number(pid), 4, data.mutableBytes) === 0 ? pid + ' ' + data.base64EncodedStringWithOptions(0).js : '')
  return ['now ' + $.mach_absolute_time(), ...read.filter(Boolean)].join('\\n')
}`

/** The answer of USAGE. Its numbers are ticks of the computer's clock, and `tick` is how many ms one is. */
export function parseUsage(text, tick) {
  const [first, ...lines] = text.trim().split('\n')
  return {
    now: Number(first.split(' ')[1]) * tick,
    of: new Map(
      lines.map((line) => {
        const [pid, data] = line.split(' ')
        const bytes = Buffer.from(data, 'base64')
        const at = (offset) => Number(bytes.readBigUInt64LE(offset)) * tick
        return [Number(pid), { start: at(80), cpu: at(16) + at(24), kids: at(96) + at(104) }]
      }),
    ),
  }
}

/** Each client of the graphics chip, from ioreg: the program that made it and the time it used, in ns. Null without any client. */
export function parseIoreg(text) {
  const clients = text.split('+-o ').slice(1)
  if (!clients.length) return null
  const used = new Map()
  for (const client of clients) {
    const pid = Number(/"IOUserClientCreator" = "pid (\d+),/.exec(client)?.[1])
    for (const [, ns] of client.matchAll(/"accumulatedGPUTime"=(\d+)/g)) used.set(pid, (used.get(pid) ?? 0) + Number(ns) / 1e6)
  }
  return used
}

/** The app's window and the programs that draw it, from `lsappinfo list`. The server did not start them. */
export const parseApps = (text) =>
  text.split(/^ *\d+\) /m).flatMap((app) => (/^"Orkovo[ "]/.test(app) ? Number(/\bpid = (\d+)/.exec(app)?.[1]) || [] : []))

const appPids = keep(60, () => run('lsappinfo', ['list'], LIMITS).then(({ stdout }) => parseApps(stdout), () => []))
let hertz // ticks of the computer's clock in a second

async function mac(roots) {
  hertz ??= Number((await run('sysctl', ['-n', 'hw.tbfrequency'], LIMITS)).stdout)
  const [ps, own] = await Promise.all([run('ps', ['-axo', 'pid=,ppid='], LIMITS), appPids()])
  const list = family(parsePs(ps.stdout), new Set([...roots, ...own]))
  const [usage, gpu] = await Promise.all([
    run('osascript', ['-l', 'JavaScript', '-e', USAGE, ...list.map((program) => String(program.pid))], LIMITS),
    run('ioreg', ['-r', '-w', '0', '-c', 'AGXDeviceUserClient'], LIMITS).then(({ stdout }) => parseIoreg(stdout), () => null),
  ])
  const { now, of } = parseUsage(usage.stdout, 1000 / hertz)
  return { now, gpu: Boolean(gpu), own, list: list.map((program) => ({ ...program, start: 0, cpu: 0, kids: 0, ...of.get(program.pid), gpu: gpu?.get(program.pid) ?? 0 })) }
}

// ---- Linux ------------------------------------------------------------------

/** /proc/<pid>/stat. The name may hold spaces and brackets, so the rest is counted from the last bracket. Ticks are 1/100 s. */
export function parseStat(text) {
  const close = text.lastIndexOf(')')
  const rest = text.slice(close + 2).split(' ')
  const field = (number) => Number(rest[number - 3]) // numbered as in `man proc`
  return {
    pid: Number.parseInt(text, 10),
    ppid: field(4),
    name: text.slice(text.indexOf('(') + 1, close),
    start: field(22) * 10,
    cpu: (field(14) + field(15)) * 10,
    kids: (field(16) + field(17)) * 10,
  }
}

/** One open graphics device, from /proc/<pid>/fdinfo. Null for any other file. */
export function parseDrm(text) {
  const value = (name) => new RegExp(`^${name}:\\s*(\\S+)`, 'm').exec(text)?.[1]
  const id = value('drm-client-id')
  // drm-engine-capacity-* is a number of engines, not a time.
  const times = [...text.matchAll(/^drm-engine-(?!capacity-)[^:]+:\s*(\d+) ns/gm)]
  // shortcut: the xe driver of newer Intel cards counts cycles, not time, so it is left out. Read drm-cycles-* if someone has one.
  if (!id || !times.length) return null
  return { client: `${value('drm-pdev') ?? value('drm-driver')} ${id}`, ms: times.reduce((sum, [, ns]) => sum + Number(ns), 0) / 1e6 }
}

/** `nvidia-smi pmon -c 1 -s u`: how busy each program kept a card just now, in percent. Null if the table is not there. */
export function parsePmon(text) {
  const lines = text.split('\n')
  const columns = lines.find((line) => /^#.*\bpid\b.*\bsm\b/.test(line))?.slice(1).trim().split(/\s+/)
  if (!columns) return null
  const used = new Map()
  for (const line of lines) {
    const values = line.trim().split(/\s+/)
    const pid = Number(values[columns.indexOf('pid')])
    if (!line.startsWith('#') && pid) used.set(pid, (used.get(pid) ?? 0) + (Number(values[columns.indexOf('sm')]) || 0))
  }
  return used
}

const nvidia = adding()
const allPids = async () => (await fs.promises.readdir('/proc')).filter((name) => /^\d+$/.test(name))

/** The graphics devices a program has open. Those of another person's program can not be read. */
async function drmOf(pid) {
  const files = await fs.promises.readdir(`/proc/${pid}/fd`).catch(() => [])
  const found = await Promise.all(
    files.map(async (fd) => {
      const to = await fs.promises.readlink(`/proc/${pid}/fd/${fd}`).catch(() => '')
      return to.startsWith('/dev/dri/') ? parseDrm(await fs.promises.readFile(`/proc/${pid}/fdinfo/${fd}`, 'utf8').catch(() => '')) : null
    }),
  )
  return found.filter(Boolean)
}

// Whether this system tells the time of its graphics card at all, which any program that uses it shows.
const drmWorks = keep(60, async () => {
  for (const pid of await allPids()) if ((await drmOf(pid)).length) return true
  return false
})

async function linux(roots) {
  const now = Number((await fs.promises.readFile('/proc/uptime', 'utf8')).split(' ')[0]) * 1000
  const all = (await Promise.all((await allPids()).map((pid) => fs.promises.readFile(`/proc/${pid}/stat`, 'utf8').then(parseStat, () => null)))).filter(Boolean)
  const own = all.filter((program) => program.name === 'orkovo').map((program) => program.pid)
  const list = family(all, new Set([...roots, ...own]))
  const [drm, pmon] = await Promise.all([
    Promise.all(list.map((program) => drmOf(program.pid))),
    run('nvidia-smi', ['pmon', '-c', '1', '-s', 'u'], LIMITS).then(({ stdout }) => parsePmon(stdout), () => null),
  ])
  const added = nvidia(now, pmon ?? [])
  const counted = new Set() // one client may be open in several programs, and counts once
  return {
    now,
    gpu: Boolean(pmon) || drm.some((clients) => clients.length) || (await drmWorks()),
    own,
    list: list.map((program, i) => ({
      ...program,
      gpu: drm[i].filter(({ client }) => !counted.has(client) && counted.add(client)).reduce((sum, { ms }) => sum + ms, added.get(program.pid) ?? 0),
    })),
  }
}

// ---- Windows ----------------------------------------------------------------

// Starting PowerShell is heavy itself, so one stays open. It gives a reading for each line, and ends when its input closes.
const LIST = [
  "$ErrorActionPreference = 'Stop';",
  'while ($null -ne [Console]::In.ReadLine()) {',
  'try {',
  "[Console]::Out.WriteLine('now ' + [DateTime]::UtcNow.Ticks);",
  'Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,CreationDate,KernelModeTime,UserModeTime,Name | ForEach-Object {',
  '$start = 0; if ($_.CreationDate) { $start = $_.CreationDate.ToUniversalTime().Ticks };',
  "[Console]::Out.WriteLine(($_.ProcessId, $_.ParentProcessId, $start, $_.KernelModeTime, $_.UserModeTime, $_.Name) -join ' ')",
  '}',
  '} catch {};',
  // In a try of its own, so that a computer without these figures still gets its programs. `gpu` alone says that it has them.
  'try {',
  '$engines = @(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -Property Name,UtilizationPercentage);',
  "if ($engines.Count) { [Console]::Out.WriteLine('gpu') };",
  "$engines | Where-Object { $_.UtilizationPercentage -gt 0 } | ForEach-Object { [Console]::Out.WriteLine('gpu ' + $_.UtilizationPercentage + ' ' + $_.Name) }",
  '} catch {};',
  "[Console]::Out.WriteLine('end'); [Console]::Out.Flush()",
  '}',
].join(' ')

/**
 * What LIST writes: `now`, then a program on each line, with times in units of 100 ns. Then what the graphics cards tell: how
 * busy each engine of a card is kept by each program that uses it, in percent. `gpu` has that for each program, and `card`
 * for the whole computer. Both are null where a card tells nothing.
 */
export function parseWindows(text) {
  const [first, ...lines] = text.split('\n')
  const list = lines.flatMap((line) => {
    const [, pid, ppid, start, kernel, user, name] = /^(\d+) (\d+) (\d+) (\d*) (\d*) (.*)$/.exec(line.trim()) ?? []
    return pid ? [{ pid: Number(pid), ppid: Number(ppid), name, start: Number(start) / 1e4, cpu: (Number(kernel) + Number(user)) / 1e4 }] : []
  })
  const started = new Map(list.map((program) => [program.pid, program.start]))
  // A program counts with its busiest engine, as Task Manager does: a card has several that work side by side. For the whole
  // computer, what all programs keep one engine busy adds up, and again the busiest engine counts.
  const gpu = lines.some((line) => line.trim() === 'gpu') ? new Map() : null
  const engines = new Map()
  for (const line of lines) {
    const [, percent, pid, engine] = /^gpu (\d+) pid_(\d+)_(.*)/.exec(line) ?? []
    if (!pid) continue
    gpu?.set(Number(pid), Math.max(gpu.get(Number(pid)) ?? 0, Number(percent)))
    engines.set(engine.trim(), (engines.get(engine.trim()) ?? 0) + Number(percent))
  }
  return {
    now: Number(first.split(' ')[1]) / 1e4,
    // Windows gives the number of an ended program to a new one, so a parent counts only if it started before its child.
    // shortcut: the time of ended programs is unknown here, so short ones are missed. Count with job objects if builds read too low.
    list: list.map((program) => ({ ...program, ppid: started.get(program.ppid) <= program.start ? program.ppid : 0, kids: null })),
    gpu,
    card: gpu && busiest([0, ...engines.values()]),
  }
}

let shell // the PowerShell that is open now

async function ask() {
  clearTimeout(shell?.idle)
  if (!shell) {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', LIST], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })
    child.on('error', () => {})
    child.stdin.on('error', () => {})
    // It never holds the server up: when the server ends, its input closes.
    for (const part of [child, child.stdin, child.stdout]) part.unref()
    shell = { child, lines: createInterface({ input: child.stdout })[Symbol.asyncIterator]() }
  }
  const mine = shell
  const late = setTimeout(() => mine.child.kill(), 20_000)
  try {
    mine.child.stdin.write('\n')
    const read = []
    for (;;) {
      const { value, done } = await mine.lines.next()
      if (done) throw new Error('PowerShell gave no list of programs.')
      if (value === 'end') break
      read.push(value)
    }
    mine.idle = setTimeout(() => ((shell = undefined), mine.child.stdin.end()), 60_000).unref()
    return read.join('\n')
  } catch (error) {
    shell = undefined
    mine.child.kill()
    throw error
  } finally {
    clearTimeout(late)
  }
}

const engines = adding()
let winCard = null // how busy the whole card was in the last reading

async function windows(roots) {
  winCard = null
  const { now, list, gpu, card } = parseWindows(await ask())
  winCard = card
  const own = list.filter((program) => program.name.toLowerCase() === 'orkovo.exe').map((program) => program.pid)
  const added = engines(now, gpu ?? [])
  return { now, gpu: Boolean(gpu), own, list: family(list, new Set([...roots, ...own])).map((program) => ({ ...program, gpu: added.get(program.pid) ?? 0 })) }
}

// ---- from two readings to percent ---------------------------------------------

const key = (program) => `${program.pid}:${program.start}`

/**
 * Gives each program who it works for: that of the nearest of itself and its parents that has one. It keeps it after its parent
 * ended, which the reading before tells. A new program with the number of an old one does not get it, as it started later.
 */
export function owned(list, workers, earlier = []) {
  const was = new Map(earlier.map((program) => [program.pid, program]))
  // One that can not be read, because it is just ending, keeps its last figures.
  const read = list.map((program) => (program.start ? program : { ...program, ...was.get(program.pid), ppid: program.ppid }))
  const kept = new Map(earlier.filter((program) => program.owner).map((program) => [key(program), program.owner]))
  const byPid = new Map(read.map((program) => [program.pid, program]))
  const ownerOf = (program) => {
    for (let at = program, seen = new Set(); at && !seen.has(at.pid); at = byPid.get(at.ppid)) {
      seen.add(at.pid)
      const owner = workers.get(at.pid) ?? kept.get(key(at))
      if (owner) return owner
    }
  }
  return read.map((program) => ({ ...program, owner: ownerOf(program) }))
}

/** What each task and chat used between two readings, in percent of the whole computer: 100 is every core, or the whole card. */
export function percents(before, after, { server, cores }) {
  const time = after.now - before?.now
  if (!(time > 0)) return { cpu: null, gpu: null, rows: [] }
  const was = new Map(before.list.map((program) => [program.pid, program]))
  const is = new Map(after.list.map((program) => [program.pid, program]))
  const stays = (program) => is.get(program.pid)?.start === program.start
  // Without the server's ended programs, or "Orkovo itself" would jump by a whole run each time one ends.
  const used = (program) => program.cpu + (program.pid === server ? 0 : (program.kids ?? 0))

  // An ended program is now in the figure of the parent that waited for it. What was counted before is taken off there.
  const counted = new Map() // pid of the parent -> ms
  for (const program of before.list) {
    if (stays(program)) continue
    let parent = was.get(program.ppid)
    for (let n = 0; parent && !stays(parent) && n < was.size; n++) parent = was.get(parent.ppid)
    if (parent && stays(parent) && parent.pid !== server && parent.kids !== null) counted.set(parent.pid, (counted.get(parent.pid) ?? 0) + used(program))
  }

  const itself = { kind: '', id: '', title: 'Orkovo itself', projectId: '' }
  const rows = new Map([[':', { ...itself, cpu: 0, gpu: 0 }]])
  for (const program of after.list) {
    const last = was.get(program.pid)?.start === program.start ? was.get(program.pid) : undefined
    // One that the last reading did not have counts only if it started since. Otherwise its whole life would count at once.
    if (!last && !(program.start >= before.now)) continue
    const owner = program.owner ?? itself
    const id = `${owner.kind}:${owner.id}`
    const row = rows.get(id) ?? { ...owner, cpu: 0, gpu: 0 }
    row.cpu += Math.max(0, used(program) - (last ? used(last) : 0) - (counted.get(program.pid) ?? 0))
    row.gpu += Math.max(0, program.gpu - (last?.gpu ?? 0))
    rows.set(id, row)
  }

  const list = [...rows.values()]
  const tenth = (number) => Math.round(number * 10) / 10
  // Turns the time in every row into percent, and gives the total.
  const share = (kind, whole) => {
    const percent = list.map((row) => (row[kind] / (time * whole)) * 100)
    // A reading is not taken in one instant, so a fully used computer can come out a little above 100.
    const over = Math.max(1, percent.reduce((sum, one) => sum + one, 0) / 100)
    list.forEach((row, i) => (row[kind] = tenth(percent[i] / over)))
    return tenth(list.reduce((sum, row) => sum + row[kind], 0))
  }
  const cpu = share('cpu', cores)
  let gpu = null
  if (before.gpu && after.gpu) gpu = share('gpu', 1)
  else list.forEach((row) => (row.gpu = null))
  return { cpu, gpu, rows: list.filter((row) => !row.kind || row.cpu || row.gpu).sort((a, b) => b.cpu - a.cpu || b.gpu - a.gpu) }
}

const READ = { darwin: mac, linux, win32: windows }
let before // the last reading

/** Reads now, and says what was used since the last reading. The first time, and after a long pause, there is nothing to say yet. */
export async function look(read = READ[process.platform]) {
  const started = new Map(workers) // one that ends while it is read still counts for its task
  const left = before?.list.filter((program) => program.owner).map((program) => program.pid) ?? []
  const reading = await read(new Set([process.pid, ...started.keys(), ...left]))
  const list = owned(reading.list, new Map([...started, ...workers]), before?.list)
  // A number that was asked for because an owned program had it may belong to a stranger by now.
  const ours = new Set(family(list, new Set([process.pid, ...reading.own])).map((program) => program.pid))
  const after = { ...reading, list: list.filter((program) => program.owner || ours.has(program.pid)) }
  const recent = before && after.now - before.now < 30_000
  const answer = percents(recent ? before : undefined, after, { server: process.pid, cores: os.cpus().length })
  before = after
  return answer
}

// ---- the whole computer, whoever uses it -------------------------------------

/** How busy all cores together were between two calls, from os.cpus(). Null the first time, and after a long pause. */
export function coresInUse() {
  let last
  return (now, cpus) => {
    let [total, idle] = [0, 0]
    for (const { times } of cpus) {
      total += times.user + times.nice + times.sys + times.idle + times.irq
      idle += times.idle
    }
    const before = last
    last = { now, total, idle }
    if (!before || now - before.now > 30_000 || total <= before.total) return null
    return Math.round(Math.min(1, Math.max(0, 1 - (idle - before.idle) / (total - before.total))) * 1000) / 10
  }
}

/** How busy the graphics chip of a Mac is, from `ioreg -c IOAccelerator`. With two of them, the busier one. */
export const parseDeviceUse = (text) => busiest([...text.matchAll(/"Device Utilization %"=(\d+)/g)].map(([, percent]) => Number(percent)))

let noNvidia = 0 // when nvidia-smi last failed, so that a missing one is not tried every few seconds

// NVIDIA tells it through its program, and AMD in a file. Other cards tell nothing about the whole of them.
async function linuxCard() {
  if (Date.now() - noNvidia > 10 * 60_000) {
    try {
      const percent = busiest(parseNvidia((await run('nvidia-smi', NVIDIA, LIMITS)).stdout).map((card) => card.busy))
      if (percent !== null) return percent
    } catch {
      noNvidia = Date.now()
    }
  }
  const cards = (await fs.promises.readdir('/sys/class/drm')).filter((name) => /^card\d+$/.test(name))
  return busiest(await Promise.all(cards.map((name) => fs.promises.readFile(`/sys/class/drm/${name}/device/gpu_busy_percent`, 'utf8').then(Number, () => null))))
}

const CARD = {
  darwin: async () => parseDeviceUse((await run('ioreg', ['-r', '-d', '1', '-w', '0', '-c', 'IOAccelerator'], LIMITS)).stdout),
  linux: linuxCard,
  win32: async () => winCard, // came with the programs, as only one PowerShell is asked
}

const cores = coresInUse()
let said = false // a system that can't be read says why once, not every few seconds

/** What Orkovo's own programs use, and under `all` what the whole computer does. The one can fail without the other. */
export async function reading(mine = look, card = CARD[process.platform]) {
  const own = await mine().catch((error) => {
    if (!said) console.error(new Date().toISOString(), error.message)
    said = true
    return { cpu: null, gpu: null, rows: [] }
  })
  const gpu = await card?.().catch(() => null)
  return { ...own, all: { cpu: cores(Date.now(), os.cpus()), gpu: gpu ?? null } }
}

let busy // one reading at a time

/** For GET /api/use. An answer is kept for a few seconds, so that two open pages do not read twice. */
export const use = keep(4, () => (busy ??= reading().finally(() => (busy = undefined))))
