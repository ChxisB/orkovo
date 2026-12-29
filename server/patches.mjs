// What a helper of Claude changed. Claude Code saves the patch of a change only for the chat itself, not for its helpers, so it
// is made again from what the helper sent: an edit has the text before and after, and a new file has its content. A file that
// was rewritten whole is compared with what the helper read or wrote of it before.
import path from 'node:path'

/** Whether a saved chat file is that of a helper. */
export const isHelper = (file) => path.basename(path.dirname(file)) === 'subagents'
/** What has to be kept while the file of one helper is read. */
export const helperState = () => ({ calls: new Map(), texts: new Map() })

const linesOf = (text) => (text ? text.replace(/\n$/, '').split('\n') : [])
const AROUND = 3 // lines of context, as in a patch of Claude Code

// The lines of both texts, marked as in a patch. Most changes are small, so the same start and end are set aside first.
function marked(before, after) {
  const [a, b] = [linesOf(before), linesOf(after)]
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let end = 0
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++
  const x = a.slice(start, a.length - end)
  const y = b.slice(start, b.length - end)
  let middle = [...x.map((line) => `-${line}`), ...y.map((line) => `+${line}`)]
  // shortcut: a very big rewrite counts every line between as removed and added, use a diff that needs less room if that is met
  if (x.length * y.length <= 4e6) {
    // How long the run of lines is that both have, in order, from each place on.
    const most = Array.from({ length: x.length + 1 }, () => new Uint32Array(y.length + 1))
    for (let i = x.length - 1; i >= 0; i--)
      for (let j = y.length - 1; j >= 0; j--) most[i][j] = x[i] === y[j] ? most[i + 1][j + 1] + 1 : Math.max(most[i + 1][j], most[i][j + 1])
    middle = []
    for (let i = 0, j = 0; i < x.length || j < y.length;) {
      if (i < x.length && j < y.length && x[i] === y[j]) (middle.push(` ${x[i++]}`), j++)
      else if (i < x.length && (j === y.length || most[i + 1][j] >= most[i][j + 1])) middle.push(`-${x[i++]}`)
      else middle.push(`+${y[j++]}`)
    }
  }
  return [...a.slice(0, start).map((line) => ` ${line}`), ...middle, ...a.slice(a.length - end).map((line) => ` ${line}`)]
}

// As `structuredPatch`. Without `numbered` the texts are only a part of the file, so there is no telling where they are.
function hunks(before, after, numbered) {
  const lines = marked(before, after)
  const found = []
  let hunk
  let old = 1
  let now = 1
  lines.forEach((line, at) => {
    if (lines.slice(Math.max(0, at - AROUND), at + AROUND + 1).every((other) => other[0] === ' ')) hunk = undefined
    else {
      if (!hunk) found.push((hunk = { ...(numbered && { oldStart: old, newStart: now }), lines: [] }))
      hunk.lines.push(line)
    }
    if (line[0] !== '+') old++
    if (line[0] !== '-') now++
  })
  return found
}

// The whole file from what Read gave back, which numbers the lines. Nothing when it gave only a part of it.
function wholeOf(input, content) {
  if (input.offset || input.limit) return
  const rows = (typeof content === 'string' ? content : (content ?? []).map((part) => part.text ?? '').join('\n')).split('\n')
  const lines = []
  for (const row of rows) {
    const found = /^ *(\d+)[\t→](.*)$/.exec(row)
    if (!found || Number(found[1]) !== lines.length + 1) break
    lines.push(found[2])
  }
  const rest = rows.slice(lines.length).join('\n').trim()
  // Only a note for Claude may come after it, and not one that says there is more.
  if (lines.length && (!rest || (rest.startsWith('<system-reminder>') && !/offset|truncated|partial/i.test(rest)))) return lines.join('\n')
}

/** Takes each event of one helper's file in turn. For a change that went well, gives what `toolUseResult` would have held. */
export function helperResult(state, event) {
  let made
  for (const block of Array.isArray(event.message?.content) ? event.message.content : []) {
    if (block.type === 'tool_use' && ['Read', 'Edit', 'Write'].includes(block.name)) state.calls.set(block.id, block)
    const call = block.type === 'tool_result' && state.calls.get(block.tool_use_id)
    if (!call) continue
    state.calls.delete(block.tool_use_id)
    const { name, input = {} } = call
    const filePath = input.file_path
    if (block.is_error || typeof filePath !== 'string') continue
    const before = state.texts.get(filePath)
    let after
    if (name === 'Read') after = wholeOf(input, block.content)
    else if (name === 'Write') {
      after = String(input.content ?? '')
      const answer = typeof block.content === 'string' ? block.content : (block.content?.[0]?.text ?? '')
      if (answer.startsWith('File created')) made = { filePath, type: 'create', structuredPatch: [], content: after }
      else if (before !== undefined) made = { filePath, type: 'update', structuredPatch: hunks(before, after, true) }
    } else {
      const [old, next] = [String(input.old_string ?? ''), String(input.new_string ?? '')]
      if (before?.includes(old)) after = input.replace_all ? before.split(old).join(next) : before.replace(old, () => next)
      // With the whole file, the lines have their numbers, and every place that was replaced shows.
      made = { filePath, type: 'update', structuredPatch: after === undefined ? hunks(old, next, false) : hunks(before, after, true) }
    }
    if (after === undefined) {
      if (name !== 'Read') state.texts.delete(filePath)
    } else state.texts.set(filePath, after)
  }
  return made
}
