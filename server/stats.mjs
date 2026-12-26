// The numbers for the Dashboard and the Overview of a project. The page only gets the newest finished tasks, so they are counted here.
import { finishedTasks, getConfig, lastTouched, workedSince } from './store.mjs'

const two = (number) => String(number).padStart(2, '0')
// The date where the person is, which near midnight is not the date in the saved time.
export const dayOf = (date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
/** The last 14 days where the person is, today last, and `midnight`: the start of the day that many before today. */
export function lastDays(now) {
  // Counted by date and not by 24 hours, so a change of the clock does not skip or repeat a day.
  const midnight = (ago) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago)
  return { days: Array.from({ length: 14 }, (_, at) => dayOf(midnight(13 - at))), midnight }
}

/** `chatted`: when each project's newest chat was last written to. */
export function taskStats(now = new Date(), chatted = {}) {
  const { days, midnight } = lastDays(now)
  // Only the projects of now. The tasks of a removed one stay in the database.
  const projects = Object.fromEntries(getConfig().projects.map(({ id }) => [id, { done: 0, perDay: days.map(() => 0), worked: 0, last: chatted[id] ?? '' }]))
  for (const { project, at } of finishedTasks()) {
    const stats = projects[project]
    if (!stats) continue
    stats.done++
    const day = at ? days.indexOf(dayOf(new Date(at))) : -1
    if (day >= 0) stats.perDay[day]++
  }
  // The same days as the last 7 of perDay, today included.
  for (const { project, worked } of workedSince(midnight(6).toISOString())) if (projects[project]) projects[project].worked = worked
  for (const { project, at } of lastTouched()) if (projects[project] && at > projects[project].last) projects[project].last = at
  return { days, projects }
}
