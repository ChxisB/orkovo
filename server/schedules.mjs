// Reminders and planned tasks. They run while the Orkovo server is up.
import { HOME, accountEnv } from './home.mjs'
import { accountOf, getConfig, load, newId, save as store } from './store.mjs'
import { runClaude } from './claude.mjs'
import { claudeAiSides } from './designs.mjs'

export const getSchedules = () => load('schedules', [])
const save = (schedules) => store('schedules', schedules)

// `days` are 0 (Sunday) to 6. Uses local time, so 09:00 stays 09:00 when the clocks change.
export function nextRun({ repeat, at, days, time }, from = new Date()) {
  if (!repeat) return new Date(at) > from ? new Date(at).toISOString() : null
  const [hours, minutes] = time.split(':').map(Number)
  for (let ahead = 0; ahead <= 7; ahead++) {
    const day = new Date(from.getFullYear(), from.getMonth(), from.getDate() + ahead, hours, minutes)
    if (days.includes(day.getDay()) && day > from) return day.toISOString()
  }
  return null
}

// A cloud schedule's cron line, which is in UTC, as days and a time here. Gives nothing for a line that is not "these days at this time".
export function fromCron(cron) {
  const [, minute, hour, , , week] = /^(\d+) (\d+) (\*) (\*) (\S+)$/.exec(cron) ?? []
  if (!week || !/^(\*|\d(-\d)?(,\d(-\d)?)*)$/.test(week)) return {}
  const wanted = week === '*' ? [0, 1, 2, 3, 4, 5, 6] : week.split(',').flatMap((part) => {
    const [from, to = from] = part.split('-').map(Number)
    return Array.from({ length: to - from + 1 }, (_, at) => (from + at) % 7)
  })
  const today = new Date()
  const times = wanted.map((day) => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - today.getUTCDay() + day, hour, minute)))
  const two = (value) => String(value).padStart(2, '0')
  return { days: [...new Set(times.map((time) => time.getDay()))], time: `${two(times[0].getHours())}:${two(times[0].getMinutes())}` }
}

function clean(input) {
  const title = String(input.title ?? '').trim().slice(0, 200)
  if (!title) throw new Error('Say what the schedule is for.')
  const { projects } = getConfig()
  const kind = input.kind === 'task' ? 'task' : 'remind'
  const projectId = projects.some((project) => project.id === input.projectId) ? input.projectId : ''
  if (kind === 'task' && !projectId) throw new Error('Choose the project this task belongs to.')
  const repeat = Boolean(input.repeat)
  const days = [...new Set((input.days ?? []).map(Number))].filter((day) => day >= 0 && day <= 6)
  if (repeat && !days.length) throw new Error('Choose at least one day.')
  if (repeat && !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time ?? '')) throw new Error('Choose a time.')
  if (!repeat && Number.isNaN(Date.parse(input.at))) throw new Error('Choose a date and time.')
  const schedule = { title, kind, projectId, work: input.work, on: input.on !== false, repeat, ...(repeat ? { days, time: input.time } : { at: new Date(input.at).toISOString() }) }
  schedule.next = nextRun(schedule)
  if (!schedule.next && schedule.on && !input.id) throw new Error('That time has already passed.')
  return schedule
}

export function addSchedule(input) {
  const schedule = { id: newId(), ...clean({ ...input, id: undefined }) }
  save([...getSchedules(), schedule])
  return schedule
}
export function changeSchedule(id, input) {
  save(getSchedules().map((item) => (item.id === id ? { ...item, ...clean({ ...item, ...input, id }) } : item)))
}
export const removeSchedule = (id) => save(getSchedules().filter((item) => item.id !== id))

// Fires everything that is due. One that was missed while the computer slept fires once, late.
export function runDue({ remind, startTask }, now = new Date()) {
  const schedules = getSchedules()
  const due = schedules.filter((item) => item.on && item.next && new Date(item.next) <= now)
  if (!due.length) return 0
  for (const item of due) {
    item.last = now.toISOString()
    item.next = nextRun(item, now)
    if (!item.next) item.on = false
  }
  // Saved before anything starts, so a crash can't run the same schedule twice.
  save(schedules)
  for (const item of due) item.kind === 'task' ? startTask(item) : remind(item)
  return due.length
}

export const getCloud = () => load('cloud', { items: [], syncedAt: null })

// Cloud schedules can only be read by Claude itself, so ask it for the list and keep the raw answer.
export async function syncCloud() {
  // A side that is switched off or not signed in has none.
  const sides = await claudeAiSides()
  const lists = await Promise.all(sides.map((space) => readCloud(accountOf(getConfig(), space))))
  const cloud = { syncedAt: new Date().toISOString(), items: lists.flat() }
  store('cloud', cloud)
  return cloud
}
async function readCloud(account) {
  let items = null
  await runClaude({
    cwd: HOME,
    env: accountEnv(account),
    prompt: 'Call the RemoteTrigger tool once with action "list". Then reply with the single word: done.',
    model: 'haiku',
    effort: 'low',
    permissionMode: 'dontAsk',
    allow: ['RemoteTrigger'],
    onToolResult: (text) => {
      try {
        const answer = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
        if (Array.isArray(answer.data)) items = answer.data
      } catch {}
    },
  }).done
  if (!items) throw new Error('Claude could not read your cloud schedules. Check that you are signed in to claude.ai.')
  return items.map((item) => ({
    id: String(item.id ?? item.trigger_id ?? ''),
    title: String(item.name ?? 'Untitled'),
    account,
    ...fromCron(item.cron_expression ?? ''),
    next: item.next_run_at ?? item.run_once_at ?? null,
    on: item.enabled !== false,
  }))
}
