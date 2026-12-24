// Prints the size in kB of every folder and file above some MB in the folders it is given, and the total on the last line.
// Like `du`, which Windows does not have, and just as fast. A program of its own, so the dashboard stays quick while it runs.
// node du.mjs 200 folder…
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL)
const [big, ...folders] = process.argv.slice(2)
const lines = []
const seen = new Set() // one file can be in several folders, but takes room once

const weigh = (file, stat) => {
  if (stat.nlink > 1) {
    const { ino } = fs.lstatSync(file, { bigint: true })
    if (seen.has(ino)) return 0
    seen.add(ino)
  }
  return stat.blocks * 512
}
function look(folder, dev) {
  let size = 0
  let entries = []
  try {
    entries = fs.readdirSync(folder, { withFileTypes: true })
  } catch {} // may not be read, so it can't be offered either
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue
    const file = path.join(folder, entry.name)
    try {
      const stat = fs.lstatSync(file)
      if (process.platform !== 'win32' && stat.dev !== dev) continue // another disk, which on Windows shows as a link
      const part = entry.isDirectory() ? look(file, dev) : weigh(file, stat)
      if (!entry.isDirectory()) say(part, file)
      size += part
    } catch {} // gone since
  }
  say(size, folder)
  return size
}
const say = (size, file) => size >= big * 1048576 && lines.push(`${Math.ceil(size / 1024)}\t${file}`)

let total = 0
for (const folder of folders) {
  const stat = fs.lstatSync(folder, { throwIfNoEntry: false })
  if (stat) total += look(folder, stat.dev)
}
console.log([...lines, `${Math.ceil(total / 1024)}\ttotal`].join('\n'))
