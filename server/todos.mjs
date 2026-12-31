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
// A box is one line of a file, and short enough to read.
const boxText = (value) => [...oneLine(value)].slice(0, 300).join('').trim()
export const cleanChecks = (list) => (Array.isArray(list) ? list : []).flatMap((item) => (typeof item === 'string' && boxText(item)) || []).slice(0, 20)
const miniText = ({ title, details, checks }) => `# ${oneLine(title)}\n\n${details ?? ''}\n${checks?.length ? `\n## Checklist\n\n${checks.map((text) => `- [ ] ${text}`).join('\n')}\n` : ''}`.replaceAll('\r\n', '\n')
// A box in parts: what is before its mark, the mark, what is after it, and its words.
const BOX = /^(\s*[-*+]\s*\[)([ xX]?)(\]\s+)([\s\S]*)$/
const boxIn = (row) => {
  const [, , mark, , words] = row.match(BOX) ?? []
  const text = words && boxText(words)
  return text ? { text, done: mark === 'x' || mark === 'X' } : undefined
}
// Where the last Checklist part is in these lines: from its heading up to the next one. Only its boxes count.
function checklistIn(rows) {
  const from = rows.findLastIndex((row) => /^##[ \t]+checklist\s*$/i.test(row))
  if (from < 0) return [rows.length, rows.length]
  const to = rows.findIndex((row, at) => at > from && /^#{1,2}(\s|$)/.test(row))
  return [from, to < 0 ? rows.length : to]
}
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

function rewrite(taskId, name, change) {
  try {
    const target = path.join(folderOf(taskId), name)
    const text = fs.readFileSync(target, 'utf8')
    const next = change(text)
    if (next !== text) fs.writeFileSync(target, next)
  } catch {} // not written yet, or removed
}

// Sets the marks of a mini task file to what its run has, box for box by their words.
function marked(text, checks) {
  const rows = text.split('\n')
  const [from, to] = checklistIn(rows)
  const left = [...checks]
  return rows.map((row, at) => {
    const box = at > from && at < to && boxIn(row)
    const found = box ? left.findIndex((item) => item.text === box.text) : -1
    if (found < 0) return row
    const [{ done }] = left.splice(found, 1)
    return done === box.done ? row : row.replace(BOX, `$1${done ? 'x' : ' '}$3$4`)
  }).join('\n')
}

/** Ticks in plan.md what is done by now, and in the file of a mini task the boxes of its run. Nothing else in the files changes. */
export function tickTodo(task, states) {
  const done = new Map(task.subtasks.map(({ title }, at) => [nameOf(title, at), states[at]?.state === 'done']))
  rewrite(task.id, 'plan.md', (text) => text.replace(/^(- \[)[ xX](\] \[.*\]\(([^()\n]+)\))/gm, (line, before, after, name) => (done.has(name) ? `${before}${done.get(name) ? 'x' : ' '}${after}` : line)))
  task.subtasks.forEach(({ title }, at) => {
    const checks = states[at]?.checks
    if (checks) rewrite(task.id, nameOf(title, at), (text) => marked(text, checks))
  })
}

/** What a mini task is to do and what has to be true then: what its file says if the person changed it, else what the plan said. */
export function miniOf(taskId, item, at) {
  try {
    const text = fs.readFileSync(path.join(folderOf(taskId), nameOf(item.title, at)), 'utf8').replaceAll('\r\n', '\n')
    if (text !== miniText(item)) {
      // The first heading names it. The rest is for who builds it.
      const rows = text.replace(/^\uFEFF?\s*# [^\n]*\n?/, '').split('\n')
      const [from, to] = checklistIn(rows)
      // Only the heading and the boxes leave the text. A note the person wrote among them stays, and so does a box too many.
      const checks = []
      const notes = rows.slice(from + 1, to).filter((row) => {
        const box = checks.length < 20 && boxIn(row)
        if (box) checks.push(box)
        return !box
      }).join('\n').trim()
      return { details: [...rows.slice(0, from), ...(notes ? [notes, ''] : []), ...rows.slice(to)].join('\n').trim().slice(0, 50_000), checks }
    }
  } catch {} // removed, or it can't be read
  return { details: item.details ?? '', checks: (item.checks ?? []).map((text) => ({ text, done: false })) }
}

/** For the page. The names of the files are only those in the folder, never a path. A task from before there were files gets them now. */
export function readTodo(task, states) {
  writeTodo(task, states)
  return {
    title: task.title, plan: task.plan ?? '', file: hasTodo(task) ? 'plan.md' : '',
    items: (task.subtasks ?? []).map((item, at) => {
      const { details, checks } = miniOf(task.id, item, at)
      return { title: item.title, details, state: states[at].state, checks: states[at].checks ?? checks, file: nameOf(item.title, at) }
    }),
  }
}

/** Where one of these files is, to open it. Only a name from the list. */
export function todoPath(task, states, name) {
  const { file: plan, items } = readTodo(task, states)
  if (!name || ![plan, ...items.map((item) => item.file)].includes(name)) throw new Error('That file is not part of this TODO.')
  return path.join(folderOf(task.id), name)
}

export const removeTodo = (taskId) => fs.rmSync(folderOf(taskId), { recursive: true, force: true })
