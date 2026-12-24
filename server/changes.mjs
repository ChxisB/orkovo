// What a task changed, file by file, compared with how the folder was when the task began.
// shortcut: a file git did not track before the task is left out, copy those files first when someone misses one
import fs from 'node:fs'
import path from 'node:path'
import { git, isRepo } from './project.mjs'

const EMPTY = '4b825dc642cb6eb9a060e54bf8d69288fbee4904' // git's name for "no files at all"
const newFiles = async (cwd) => (await git(cwd, 'ls-files', '--others', '--exclude-standard', '-z')).split('\0').filter(Boolean)

// Remembers the folder as it is now, with any unsaved work. "stash create" makes that note without touching a file.
export async function snapshot(cwd) {
  if (!isRepo(cwd)) return null
  const commit = (await git(cwd, 'stash', 'create').catch(() => '')) || (await git(cwd, 'rev-parse', 'HEAD').catch(() => EMPTY))
  return { commit, extra: await newFiles(cwd).catch(() => []) }
}

export function parseDiff(text) {
  const files = []
  let current
  let inCode = false
  let line = 0
  let oldLine = 0
  for (const row of text.split('\n')) {
    if (row.startsWith('diff --git ')) {
      // "a/NAME b/NAME": both halves are equally long, so a name with spaces is still read right.
      const names = row.slice(11)
      current = { path: names.slice((names.length - 1) / 2 + 3), status: 'changed', added: 0, removed: 0, lines: [] }
      files.push(current)
      inCode = false
    } else if (!current) continue
    else if (row.startsWith('@@')) {
      const [, before, after] = row.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)/)
      if (current.lines.length) current.lines.push({ kind: 'gap', text: '' })
      oldLine = Number(before)
      line = Number(after)
      inCode = true
    } else if (!inCode) {
      if (row.startsWith('new file')) current.status = 'added'
      if (row.startsWith('deleted file')) current.status = 'removed'
      if (row.startsWith('Binary files')) current.binary = true
    } else if (row.startsWith('+')) {
      current.lines.push({ kind: 'added', line: line++, text: row.slice(1) })
      current.added++
    } else if (row.startsWith('-')) {
      current.lines.push({ kind: 'removed', line: oldLine++, text: row.slice(1) })
      current.removed++
    } else if (row.startsWith(' ')) {
      current.lines.push({ kind: 'same', line: line++, old: oldLine++, text: row.slice(1) })
    }
  }
  return files
}

function readNew(cwd, name) {
  const item = { path: name, status: 'added', added: 0, removed: 0, lines: [] }
  const target = path.join(cwd, name)
  const { size } = fs.lstatSync(target)
  const data = size < 500_000 && fs.lstatSync(target).isFile() ? fs.readFileSync(target) : null
  if (!data || data.includes(0)) return { ...item, binary: true }
  const lines = data.toString('utf8').replace(/\n$/, '').split('\n')
  return { ...item, added: lines.length, lines: lines.map((text, at) => ({ kind: 'added', line: at + 1, text })) }
}

export async function changedFiles(cwd, base) {
  if (!base || !fs.existsSync(cwd)) return []
  const diff = await git(cwd, '-c', 'core.quotepath=off', 'diff', '--no-ext-diff', '--no-color', '--no-renames', '--relative', '--src-prefix=a/', '--dst-prefix=b/', '-U5', base.commit)
  const extra = (await newFiles(cwd)).filter((name) => !base.extra.includes(name))
  return [...parseDiff(diff), ...extra.flatMap((name) => {
    try {
      return [readNew(cwd, name)]
    } catch {
      return [] // gone again before it could be read
    }
  })].sort((a, b) => a.path.localeCompare(b.path))
}
