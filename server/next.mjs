// Which task comes next. In a plan that runs by itself, one task starts after the other.
// Any other task that waits is started by you.
import { openTasks } from './store.mjs'

const waits = (task) => task.status === 'upcoming'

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
