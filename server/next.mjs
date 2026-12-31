// Which task comes next. In a plan that runs by itself, one task starts after the other.
// About any other task that waits, Orkovo asks first: "Can I start this?"
import fs from 'node:fs'
import { load, openTasks } from './store.mjs'

const MINUTE = 60_000
const waits = (task) => task.status === 'upcoming'
const age = (time) => Date.now() - new Date(time)
const runsItself = (project, task) => Boolean(task.group && project.autoPlans?.includes(task.group))

/** The next task of each plan that runs by itself. While one is under way, or stopped or failed, the rest of its plan waits. */
export function dueInPlans(config) {
  const projects = config.projects.filter((project) => project.autoPlans?.length)
  if (!projects.length) return []
  const open = openTasks()
  return projects.flatMap((project) => project.autoPlans.flatMap((group) => {
    const tasks = open.filter((task) => task.projectId === project.id && task.group === group)
    return tasks.every(waits) ? tasks.slice(0, 1) : []
  }))
}

/** The one task to ask about on this side, or undefined. Never while its project is busy, and not right after it was added. */
export function toAsk(config, space, open = openTasks()) {
  // After "Not now" the whole side is left alone for an hour.
  if (!config.spaces[space].askToStart || age(load('notNow', {})[space] ?? 0) < 60 * MINUTE) return
  return config.projects
    .filter((project) => project.space === space && fs.existsSync(project.path))
    .flatMap((project) => {
      const tasks = open.filter((task) => task.projectId === project.id)
      if (tasks.some((task) => task.status === 'active')) return []
      return tasks.filter((task) => waits(task) && !runsItself(project, task) && age(task.createdAt) > 2 * MINUTE)
    })
    .sort((a, b) => (a.later ?? a.createdAt).localeCompare(b.later ?? b.createdAt))[0]
}
