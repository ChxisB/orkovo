// The TODO of a task on disk: plan.md with the plan and a tick for every mini task, and one file for each mini task that the
// person can change before it is built. They are in Orkovo's own folder, never in the project, where Git would see them.
import fs from 'node:fs'
import path from 'node:path'
import { file } from './home.mjs'

const folderOf = (taskId) => {
  // The id is part of a path here, so nothing but an id gets through.
  if (!/^[\w-]+$/.test(taskId)) throw new Error('That task no longer exists.')
  return file(path.join('todos', taskId))
}
// Only the letters and numbers of a title go into a file name, so it can never lead out of the folder, and fits in a link.
const nameOf = (title, at) => `${String(at + 1).padStart(2, '0')}-${[...String(title).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '')].slice(0, 60).join('') || 'task'}.md`
const oneLine = (text) => String(text).replace(/\s+/g, ' ').trim()
const miniText = ({ title, details }) => `# ${oneLine(title)}\n\n${details ?? ''}\n`.replaceAll('\r\n', '\n')
const hasTodo = (task) => Boolean(task.plan || task.subtasks?.length)

function planText(task, states) {
  const list = (task.subtasks ?? []).map(({ title }, at) => `- [${states[at]?.state === 'done' ? 'x' : ' '}] [${oneLine(title).replace(/[\\[\]]/g, '\\$&')}](${nameOf(title, at)})`)
  return `${[`# ${oneLine(task.title)}`, String(task.plan ?? '').trim(), ...(list.length ? ['## Mini tasks', list.join('\n')] : [])].filter(Boolean).join('\n\n')}\n`
}

/** `states` is the checklist of the task. With `fresh`, for a new plan, the files of the one before go. Without it only what is missing is written, so edits stay. */
export function writeTodo(task, states, fresh = false) {
  const dir = folderOf(task.id)
  if (fresh) fs.rmSync(dir, { recursive: true, force: true })
  if (!hasTodo(task)) return
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const put = (name, text) => {
    try {
      fs.writeFileSync(path.join(dir, name), text, { flag: 'wx', mode: 0o600 })
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
    }
  }
  task.subtasks?.forEach((item, at) => put(nameOf(item.title, at), miniText(item)))
  put('plan.md', planText(task, states))
}

/** Ticks in plan.md what is done by now. Nothing else in the files changes. */
export function tickTodo(task, states) {
  const done = new Map(task.subtasks.map(({ title }, at) => [nameOf(title, at), states[at]?.state === 'done']))
  try {
    const target = path.join(folderOf(task.id), 'plan.md')
    const text = fs.readFileSync(target, 'utf8')
    const next = text.replace(/^(- \[)[ xX](\] \[.*\]\(([^()\n]+)\))/gm, (line, before, after, name) => (done.has(name) ? `${before}${done.get(name) ? 'x' : ' '}${after}` : line))
    if (next !== text) fs.writeFileSync(target, next)
  } catch {} // not written yet, or removed
}

/** What a mini task is to do: what its file says if the person changed it, else what the plan said. */
export function detailsOf(taskId, item, at) {
  try {
    const text = fs.readFileSync(path.join(folderOf(taskId), nameOf(item.title, at)), 'utf8').replaceAll('\r\n', '\n')
    // The first heading names it. The rest is for who builds it.
    if (text !== miniText(item)) return text.replace(/^\uFEFF?\s*# [^\n]*\n?/, '').trim().slice(0, 50_000)
  } catch {} // removed, or it can't be read
  return item.details ?? ''
}

/** For the page. The names of the files are only those in the folder, never a path. A task from before there were files gets them now. */
export function readTodo(task, states) {
  writeTodo(task, states)
  return {
    title: task.title, plan: task.plan ?? '', file: hasTodo(task) ? 'plan.md' : '',
    items: (task.subtasks ?? []).map((item, at) => ({ title: item.title, details: detailsOf(task.id, item, at), state: states[at].state, file: nameOf(item.title, at) })),
  }
}

/** Where one of these files is, to open it. Only a name from the list. */
export function todoPath(task, states, name) {
  const { file: plan, items } = readTodo(task, states)
  if (!name || ![plan, ...items.map((item) => item.file)].includes(name)) throw new Error('That file is not part of this TODO.')
  return path.join(folderOf(task.id), name)
}

export const removeTodo = (taskId) => fs.rmSync(folderOf(taskId), { recursive: true, force: true })
