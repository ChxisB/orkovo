// Reads the chats that Claude Code saves on this computer, and turns them into what the Chats page shows.
// Every line of such a file is one small event, and a file can be hundreds of megabytes: only the part on the screen is read.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { stripVTControlCharacters } from 'node:util'
import { describe } from './claude.mjs'
import { FROM_PERSON, HOME } from './home.mjs'
import { helperResult, helperState } from './patches.mjs'
import { plainError } from './store.mjs'

export const FILES = 'Files I added, read them:'
export const STOPPED = 'Stopped'

export function readBytes(target, from, to) {
  const bytes = Buffer.alloc(Math.max(0, to - from))
  const handle = fs.openSync(target, 'r')
  try {
    return bytes.subarray(0, fs.readSync(handle, bytes, 0, bytes.length, from))
  } finally {
    fs.closeSync(handle)
  }
}

// ---- words ------------------------------------------------------------------
// Claude Code puts notes for Claude in the same place as what the person typed. Orkovo adds one too, about references.
const NOTES = /<(ide_opened_file|ide_selection|system-reminder|browser_instruction|local-command-caveat|local-command-stdout|local-command-stderr|bash-stdout|bash-stderr|task-notification|orkovo-references)(?: [^>]*)?>[\s\S]*?<\/\1>/g
export function typed(text) {
  const command = text.match(/<command-name>\/?([^<]*)<\/command-name>/)?.[1]
  // A note that follows a command is saved as part of what the command got.
  if (command) return `/${command} ${text.match(/<command-args>([\s\S]*?)<\/command-args>/)?.[1].replace(NOTES, '') ?? ''}`.trim()
  return text.replace(NOTES, '').replace(/<\/?pasted_content[^>]*>/g, '').replace(/<bash-input>([\s\S]*?)<\/bash-input>/g, '! $1').trim()
}

// What a command such as /context answered. Claude Code saves it between these.
const ANSWER = /<local-command-(stdout|stderr)>([\s\S]*?)<\/local-command-\1>/g

const ADDED = path.join(HOME, 'files') + path.sep // what the person added to a message
export const inside = (file, dir) => {
  if (typeof file !== 'string') return ''
  if (file.startsWith(ADDED)) return path.basename(file)
  const near = dir && path.relative(dir, file)
  return near && !near.startsWith('..') && !path.isAbsolute(near) ? near : file.replace(os.homedir(), '~')
}
export const firstLine = (text, most = 160) => {
  const [line = ''] = String(text ?? '').trim().split('\n')
  return line.length > most ? `${line.slice(0, most)}…` : line
}

// ---- pictures and links -------------------------------------------------------
// A picture is inside the line of the chat it belongs to, so it is still there when its file is gone. The page gets an address for it.
const PICTURE = { 'image/png': 'png', 'image/jpeg': 'jpe?g', 'image/gif': 'gif', 'image/webp': 'webp' }
const picturesIn = (content) =>
  (Array.isArray(content) ? content : []).flatMap((part) => (part.type === 'tool_result' ? picturesIn(part.content) : part.type === 'image' && part.source?.type === 'base64' && part.source.media_type in PICTURE ? [part] : []))
const contentOf = (event) => (event.type === 'attachment' ? event.attachment?.prompt : event.message?.content)

export function pictureAt(target, offset, number) {
  const { size } = fs.statSync(target)
  for (let length = 1024 * 1024; ; length *= 4) {
    const bytes = readBytes(target, offset, Math.min(size, offset + length))
    const end = bytes.indexOf(10)
    if (end < 0 && offset + length < size) continue
    const found = picturesIn(contentOf(JSON.parse(bytes.toString('utf8', 0, end < 0 ? bytes.length : end))))[number]
    return found && { type: found.source.media_type, data: Buffer.from(found.source.data, 'base64') }
  }
}

const typeOf = (name) => Object.keys(PICTURE).find((type) => new RegExp(`\\.${PICTURE[type]}$`, 'i').test(name))
/** What the person added to a message: the pictures to show, the other files to open, and the names of files that are somewhere else. */
export function addedFrom(paths) {
  const kept = (start, item) => ({ src: `${start}/${path.relative(ADDED, item).split(path.sep).map(encodeURIComponent).join('/')}`, name: path.basename(item) })
  const mine = paths.filter((item) => item.startsWith(ADDED))
  const pictures = mine.filter(typeOf).map((item) => kept('/picture/added', item))
  const documents = mine.filter((item) => !typeOf(item)).map((item) => kept('/added', item))
  const files = paths.filter((item) => !item.startsWith(ADDED)).map((item) => path.basename(item))
  return { ...(files.length && { files }), ...(documents.length && { documents }), ...(pictures.length && { pictures }) }
}
/** Where a file is that the person added, by `<folder>/<name>`. Nothing outside that folder. */
export function addedFile(name) {
  const target = path.join(ADDED, String(name))
  if (!target.startsWith(ADDED) || !fs.statSync(target, { throwIfNoEntry: false })?.isFile()) throw new Error('That file is gone.')
  return target
}
// Every file that is listed under a message: only the lines straight under each heading, as more text can follow the list.
const LISTED = new RegExp(`(?:^|\n\n)${FILES}\n`)
const listedFiles = (text) => String(text ?? '').split(LISTED).slice(1).flatMap((part) => part.match(/^(?:- .*\n?)*/)[0].split('\n').filter(Boolean).map((line) => line.slice(2)))
/** The pictures that were added under a text, without the ones that were deleted since. */
export const addedPictures = (text) => (addedFrom(listedFiles(text)).pictures ?? []).filter((picture) => there(picture))
export function addedPicture(name) {
  const target = path.join(ADDED, name)
  return target.startsWith(ADDED) && typeOf(target) && fs.existsSync(target) ? { type: typeOf(target), data: fs.readFileSync(target) } : null
}

const isWeb = (url) => /^https?:\/\//.test(url) && URL.canParse(url)
const linksOf = (result) => (Array.isArray(result?.results) ? result.results : []).flatMap((item) => item?.content ?? []).filter((item) => isWeb(item?.url)).map(({ url, title }) => ({ url, title }))
const oncePer = (key, items) => [...new Map(items.map((item) => [item[key], item])).values()]

// What a step did, in the past tense: what kind of step, on what, and the line to show.
function stepOf(name, input = {}, cwd) {
  const file = inside(input.file_path ?? input.notebook_path, cwd)
  if (name === 'Read') return ['read', file, `Read ${file}`]
  if (name === 'Write') return ['change', file, `Wrote ${file}`]
  if (['Edit', 'MultiEdit', 'NotebookEdit'].includes(name)) return ['change', file, `Changed ${file}`]
  if (name === 'Bash' || name === 'PowerShell') return ['run', firstLine(input.command), firstLine(input.description) || `Ran ${firstLine(input.command)}`]
  if (name === 'Grep' || name === 'Glob') return ['find', input.pattern, `Searched for ${firstLine(input.pattern)}`]
  if (name === 'WebSearch') return ['web', input.query, `Searched the web for ${firstLine(input.query)}`]
  if (name === 'WebFetch') return ['web', input.url, `Read ${firstLine(input.url)}`]
  if (name === 'Agent' || name === 'Task') return ['help', input.description, `Asked a helper: ${firstLine(input.description)}`]
  if (name === 'Skill') return ['other', input.skill, `Used the ${input.skill} skill`]
  if (name.startsWith('mcp__live__')) return ['other', name, describe(name, input)]
  return ['other', name, `Used ${name.replace(/^mcp__/, '').replaceAll('__', ': ')}`]
}

const count = (number, thing) => `${number} ${thing}${number === 1 ? '' : 's'}`
// A command that failed did run, unless it was not allowed to. A change that failed was not made.
const REFUSED = /^(The person said no|The user doesn't want to|Permission .*has been denied|Tool permission request failed)/
const went = (step) => !step.failed || (step.did === 'run' && !step.refused)
// Without an answer it did not come to an end, or not yet, so it is not said in the past tense.
const wording = (step) => (!step.done ? step.doing : went(step) ? step.text : `${step.doing} ${step.refused ? 'was not allowed' : 'did not work'}`)

// ---- code ---------------------------------------------------------------------
const MOST_LINES = 400
function changeOf(result, cwd) {
  if (!result?.filePath || !Array.isArray(result.structuredPatch)) return null
  const lines = []
  for (const { oldStart, newStart, lines: parts } of result.structuredPatch) {
    if (lines.length) lines.push({ text: '', kind: 'gap' })
    let line = newStart || oldStart
    let old = oldStart
    for (const part of parts) {
      if (part[0] === '\\') continue // "No newline at end of file"
      const kind = { '+': 'added', '-': 'removed' }[part[0]] ?? 'same'
      // What a helper changed in a file it did not read whole has no line numbers.
      const where = (newStart || oldStart) && { line: kind === 'removed' ? old++ : line++, ...(kind === 'same' && { old: old++ }) }
      lines.push({ text: part.slice(1), kind, ...where })
    }
  }
  if (!lines.length && typeof result.content === 'string')
    result.content.replace(/\n$/, '').split('\n').forEach((text, at) => lines.push({ text, kind: 'added', line: at + 1 }))
  if (!lines.length) return null
  // Counted before it is cut, so a big change does not look smaller than it is.
  const of = (kind) => lines.filter((line) => line.kind === kind).length
  const more = lines.slice(MOST_LINES).filter((line) => line.kind !== 'gap').length
  return {
    file: inside(result.filePath, cwd), added: of('added'), removed: of('removed'),
    ...(more ? { cut: true, lines: [...lines.slice(0, MOST_LINES), { text: count(more, 'more line'), kind: 'gap' }] } : { lines }),
  }
}

/** The steps of one helper that changed a file. They are not in the chat itself. */
export function helperChanges(target) {
  const state = helperState()
  const found = []
  let text = ''
  try {
    text = fs.readFileSync(target, 'utf8')
  } catch {} // Claude Code can remove an old chat at any moment
  text.split('\n').forEach((line, at) => {
    let event
    try {
      event = JSON.parse(line)
    } catch {
      return
    }
    const made = helperResult(state, event)
    const failed = [event.message?.content].flat().some((part) => part?.type === 'tool_result' && part.is_error)
    const change = !failed && changeOf(event.toolUseResult?.structuredPatch ? event.toolUseResult : made, event.cwd)
    if (change) found.push({ kind: 'step', id: `${path.basename(target, '.jsonl')}-${at}`, at: event.timestamp ?? '', did: 'change', text: `Changed ${path.basename(change.file)}`, change })
  })
  return found
}

// ---- lines to rows --------------------------------------------------------------
const textOf = (content) => (typeof content === 'string' ? content : (content ?? []).filter((part) => part.type === 'text').map((part) => part.text).join('\n'))

const COLOURS = /\x1b\[[0-?]*[ -/]*[@-~]/g
const MOST_OUTPUT = { lines: 40, letters: 4000 }
// Claude Code puts these tags around its own reason why a step failed. A command can print them too, so only around all of it.
const WRAPPED = /^\s*<tool_use_error>([\s\S]*)<\/tool_use_error>\s*$/
const answerOf = (content) => textOf(content).replace(NOTES, '').replace(WRAPPED, '$1')
// What a step answered, cut to what fits on the page: the start of it, or the end when it failed.
export function outputOf(content, failed) {
  const text = answerOf(content).replace(COLOURS, '').replaceAll('\r\n', '\n').replace(/^\s*\n/, '').trimEnd()
  if (!text) return {}
  const lines = text.split('\n')
  const kept = []
  let letters = 0
  for (const line of failed ? lines.toReversed() : lines) {
    if (kept.length === MOST_OUTPUT.lines || (kept.length && letters + line.length > MOST_OUTPUT.letters)) break
    kept.push(line)
    letters += line.length + 1
  }
  const output = (failed ? kept.reverse() : kept).join('\n') // one line alone can be too long
  const more = lines.length - kept.length
  return { output: failed ? output.slice(-MOST_OUTPUT.letters) : output.slice(0, MOST_OUTPUT.letters), ...(more && { more }) }
}

// `place` is the address of the pictures in this line, up to their number.
function take(event, rows, steps, place) {
  if (event.isSidechain) return
  const at = event.timestamp
  const all = picturesIn(contentOf(event))
  const picturesOf = (content, name) => picturesIn(content).map((part) => ({ src: `${place}-${all.indexOf(part)}`, name }))
  const say = (content, more) => {
    const whole = typed(textOf(content))
    const [text] = whole.split(LISTED)
    const added = addedFrom(listedFiles(whole))
    // Not what is inside a tool_result: that belongs to its step.
    const own = (type) => (Array.isArray(content) ? content.filter((part) => part.type === type) : [])
    const inside = own('document').length
    const names = [...(added.files ?? []), ...(inside ? [count(inside, 'file')] : [])]
    const pictures = [...(added.pictures ?? []), ...picturesOf(own('image'), 'Picture')]
    const { documents } = added
    if (text || names.length || documents || pictures.length) rows.push({ kind: 'me', at, text, ...(names.length && { files: names }), ...(documents && { documents }), ...(pictures.length && { pictures }), ...more })
  }
  const note = (text, more) => rows.push({ kind: 'note', at, text, ...more })
  // One short line is a note. Anything longer, or with Markdown, reads like Claude's words.
  const answered = (content) => {
    const text = stripVTControlCharacters([...content.matchAll(ANSWER)].map(([, , part]) => part).join('\n')).trim()
    // The note about summing up says "Compacted" already.
    if (!text || text.startsWith('Compacted')) return
    // Two spaces keep each line on a line of its own in Markdown.
    if (text.length > 160 || /\n|\*\*|`|\]\(|^#/.test(text)) rows.push({ kind: 'claude', at, text: text.replaceAll('\n', '  \n') })
    else note(text)
  }
  // What the person wrote on the Chats page reached Claude through message.mjs.
  const handed = (text, more) => text.split(FROM_PERSON).slice(1).forEach((part) => say(part.replace(/<\/system-reminder>\s*$/, '').trim(), more))

  if (event.type === 'attachment') {
    const { type, commandMode, prompt, content, origin } = event.attachment ?? {}
    // Typed while Claude was at work.
    if (type === 'queued_command' && commandMode === 'prompt' && (origin?.kind ?? 'human') === 'human') say(prompt, { read: true })
    else if (type === 'queued_command') handed(textOf(prompt), { read: true })
    else if (type === 'hook_additional_context') handed([content].flat().join('\n\n'), { read: true })
  } else if (event.type === 'system') {
    if (event.subtype === 'compact_boundary') note('The chat so far was summed up, to make room for more.')
    // A command and its answer. Some commands are saved as what the person wrote instead, further down.
    if (event.subtype === 'local_command') String(event.content).includes('<command-name>') ? say(event.content) : answered(String(event.content))
  } else if (event.type === 'user') {
    const content = event.message?.content
    for (const block of Array.isArray(content) ? content : []) {
      const step = block.type === 'tool_result' && steps.get(block.tool_use_id)
      if (!step) continue
      step.done = at
      if (step.row) delete step.row.asks
      if (step.asked) {
        const answers = Object.values(event.toolUseResult?.answers ?? {})
        if (answers.length) say(answers.join('\n'))
        else if (block.is_error) note('Not answered.')
      }
      if (block.is_error) Object.assign(step, { failed: true, refused: REFUSED.test(answerOf(block.content)) })
      else {
        step.change = changeOf(event.toolUseResult, event.cwd)
        // What the person added is in their message already.
        if (!step.added) step.pictures = picturesOf(block.content, step.shows)
        if (step.did === 'web') step.links.push(...linksOf(event.toolUseResult))
      }
      // Chats saved before have "Done" as the answer of a change by OpenAI that was not made.
      const silent = step.refused || (step.did === 'change' && block.content === 'Done')
      if ((step.did === 'run' || step.failed) && !silent) Object.assign(step, outputOf(block.content, step.failed))
    }
    const words = textOf(content)
    if (event.isCompactSummary || !(words || Array.isArray(content))) return
    if (event.isMeta) return handed(words, { read: true })
    if (/^\[Request interrupted by user/.test(words)) return note(STOPPED)
    if (/^\s*<local-command-std(out|err)>/.test(words)) return answered(words)
    if ((event.origin?.kind ?? 'human') === 'human' && event.promptSource !== 'system') say(content)
    else handed(words)
  } else if (event.type === 'assistant') {
    for (const block of Array.isArray(event.message?.content) ? event.message.content : []) {
      // `asks` stays on a question or a plan until the person has answered it.
      const write = (text, id, plan, result) => {
        const row = { kind: 'claude', at, text: text?.trim(), ...(id && { asks: true }), ...(result && { result }) }
        if (row.text) rows.push(row)
        if (id) steps.set(id, { asked: !plan, row })
      }
      if (block.type === 'text') {
        // Saved as it came, so it can be raw data. The lines that Orkovo saves for the other AIs name no model.
        if (event.isApiErrorMessage) note(plainError(event.message.model ? 'Claude' : 'The AI', block.text, false), { bad: true })
        else if (event.message.model !== '<synthetic>') write(block.text)
      }
      if (block.type !== 'tool_use') continue
      const { name, input = {} } = block
      if (name === 'AskUserQuestion') {
        write((input.questions ?? []).map((item) => item.question).join('\n\n'), block.id)
      } else if (name === 'ExitPlanMode') write(input.plan, block.id, true)
      // How a step of a task gives its result. The task shows that by itself, so it is marked.
      else if (name === 'StructuredOutput') write([input.summary, input.question].filter(Boolean).join('\n\n'), undefined, false, true)
      else {
        const [did, what, text] = stepOf(name, input, event.cwd)
        const step = { kind: 'step', at, did, text, doing: describe(name, input), added: String(input.file_path).startsWith(ADDED), links: isWeb(input.url) ? [{ url: input.url }] : [] }
        // The name of its pictures, and the file they come from, to know when that is deleted.
        step.shows = did === 'read' ? path.basename(what) : name.startsWith('mcp__live__') ? text : 'Screenshot'
        if (did === 'read' && input.file_path) step.source = path.resolve(event.cwd ?? '', input.file_path)
        if (did === 'run') step.command = String(input.command ?? '').slice(0, MOST_OUTPUT.letters)
        steps.set(block.id, step)
        rows.push(step)
      }
    }
  }
}

/** How many messages to the AI a saved line is: what the person wrote, and what Orkovo wrote to start a step. */
export function promptsIn(event) {
  const rows = []
  take(event, rows, new Map(), '')
  return rows.filter((row) => row.kind === 'me').length
}

const WANTED = /"type":"(user|assistant|attachment|system)"/
// `seen` gets every line that is read, with where it starts.
function walk(target, bytes, rows, steps, offset, seen) {
  const place = `/picture/${path.basename(target, '.jsonl')}`
  for (let start = 0; start < bytes.length; ) {
    let end = bytes.indexOf(10, start)
    if (end < 0) end = bytes.length
    const line = bytes.toString('utf8', start, end)
    if (WANTED.test(line))
      try {
        const before = rows.length
        const event = JSON.parse(line)
        seen?.(event, offset + start)
        take(event, rows, steps, `${place}/${offset + start}`)
        rows.slice(before).forEach((row, number) => Object.assign(row, { offset: offset + start, number }))
      } catch {}
    start = end + 1
  }
  return rows
}

// ---- pages of a chat --------------------------------------------------------------
/**
 * Where to start reading, to show about a screen or two that ends at `end`. At something the person wrote, if there is one.
 * Not between a step and its answer: the step would be without what it changed, said or saw.
 */
export function pageStart(target, end) {
  for (let size = 512 * 1024; ; size *= 4) {
    const from = Math.max(0, end - size)
    if (!from) return 0
    const bytes = readBytes(target, from, end)
    const first = bytes.indexOf(10) + 1 // the line that was cut in two is for the page before
    if (!first) continue
    const asked = new Map() // id of a step -> where the line that started it is
    const steps = [] // from there to where the line with its answer is
    const rows = walk(target, bytes.subarray(first), [], new Map(), from + first, (event, at) => {
      if (event.isSidechain || !Array.isArray(event.message?.content)) return
      for (const block of event.message.content) {
        if (block.type === 'tool_use') asked.set(block.id, at)
        if (block.type === 'tool_result') steps.push([asked.get(block.tool_use_id) ?? -1, at]) // -1: started before this part
      }
    })
    if (!rows.length || (rows.length < 40 && size < 8e6)) continue
    const whole = (row) => !steps.some(([start, answer]) => start < row.offset && row.offset <= answer)
    const mine = rows.find((row) => row.kind === 'me' && whole(row))
    if (mine && rows.length - rows.indexOf(mine) >= 20) return mine.offset
    const at = rows.findIndex(whole)
    if (at >= 0 && (rows.length - at >= 20 || size >= 8e6)) return rows[at].offset
    // A step that takes more of the file than this is cut after all.
    if (size >= 32e6) return from + first
  }
}

export const pageRows = (target, from, end) => walk(target, readBytes(target, from, end), [], new Map(), from)

const kept = new Map() // file -> the part that was read last time, so only what is new has to be read
export function rowsSince(target, from) {
  const { size } = fs.statSync(target)
  let page = kept.get(target)
  if (page?.from !== from || page.end > size) page = { from, end: from, rows: [], steps: new Map() }
  kept.delete(target)
  kept.set(target, page)
  if (kept.size > 24) kept.delete(kept.keys().next().value) // up to 20 runs of tasks can work at once
  if (size > page.end) {
    const bytes = readBytes(target, page.end, size)
    const whole = bytes.lastIndexOf(10) + 1 // Claude may be in the middle of writing a line
    walk(target, bytes.subarray(0, whole), page.rows, page.steps, page.end)
    page.end += whole
  }
  return page
}

// A step as the page gets it. What else is known of it stays here.
function stepItem(step) {
  const { offset, number, at, did, done, failed, command, output, more, change, pictures, links } = step
  return {
    kind: 'step', id: `${offset}-${number}`, at, did, text: wording(step), ...(!done && { unfinished: true }), ...(failed && { failed }),
    ...(command && { command }), ...(output && { output }), ...(more && { more }), ...(change && { change }),
    ...(pictures?.length && { pictures }), ...(went(step) && links.length && { links: oncePer('url', links) }),
  }
}
const looked = (row) => row?.kind === 'step' && !row.failed && row.pictures?.length > 0

/** Rows as the page shows them. Steps with pictures that follow each other become one, so their pictures stay together. */
export function itemsOf(rows) {
  const groups = []
  for (const row of rows) {
    if (looked(row) && looked(groups.at(-1)?.[0])) groups.at(-1).push(row)
    else groups.push([row])
  }
  return groups.map((group) => {
    const [{ offset, number, result, ...row }] = group
    if (row.kind !== 'step') return row
    const [first, ...others] = group.map(stepItem)
    if (!others.length) return first
    const pictures = [first, ...others].flatMap((item) => item.pictures)
    const links = oncePer('url', [first, ...others].flatMap((item) => item.links ?? []))
    return { kind: 'step', id: first.id, at: first.at, did: 'look', text: `Looked at ${count(pictures.length, 'picture')}`, pictures, ...(links.length && { links }) }
  })
}

// ---- all pictures of a chat ----------------------------------------------------
// A picture whose file is not on this computer any more was deleted. Pasted ones and screenshots never had a file.
function there({ src }, source) {
  const file = src.startsWith('/picture/added/') ? path.join(ADDED, ...src.split('/').slice(3).map(decodeURIComponent)) : source
  return !file || fs.existsSync(file)
}

// shortcut: kept for every chat that was asked about until Orkovo closes, drop the oldest when that takes too much memory
const galleries = new Map() // file -> how far it was read, and the rows with pictures until there
const CHUNK = 8 * 1024 * 1024

/** Every picture of a chat, in order. With `stepsOnly`, not those that came with a message. */
export async function allPictures(target, stepsOnly = false) {
  const { size } = fs.statSync(target)
  let found = galleries.get(target)
  if (!found || found.end > size) galleries.set(target, (found = { end: 0, rows: [], steps: new Map() }))
  while (found.end < size) {
    let bytes
    let whole // whole lines only
    for (let length = CHUNK; ; length *= 4) {
      bytes = readBytes(target, found.end, Math.min(size, found.end + length))
      whole = bytes.lastIndexOf(10) + 1
      if (whole || found.end + length >= size) break
    }
    if (!whole) break // Claude is in the middle of writing a line
    walk(target, bytes.subarray(0, whole), found.rows, found.steps, found.end)
    found.end += whole
    // A step and its result can be in two parts. What is done and has no picture is not needed any more.
    found.rows = found.rows.filter((row) => row.pictures?.length || (row.kind === 'step' && !row.done))
    for (const [id, step] of found.steps) if (step.done) found.steps.delete(id)
    await new Promise(setImmediate) // a chat can be hundreds of megabytes: others get their turn
  }
  // Looked at each time, as a file can be deleted at any moment.
  return found.rows.filter((row) => !stepsOnly || row.kind === 'step').flatMap((row) => (row.pictures ?? []).filter((picture) => there(picture, row.source)))
}

// ---- what a chat is about ------------------------------------------------------------
const lastOf = (text, key) => {
  const found = [...text.matchAll(new RegExp(`"${key}":("(?:[^"\\\\]|\\\\.)*")`, 'g'))].at(-1)
  return found ? JSON.parse(found[1]) : ''
}
/** The name Claude Code gave a chat, or the person did, and the program it was open in. */
export function aboutChat(target, size) {
  const end = readBytes(target, Math.max(0, size - 200_000), size).toString('utf8')
  return { title: lastOf(end, 'customTitle') || lastOf(end, 'aiTitle'), program: lastOf(end, 'entrypoint') }
}
/** The first thing the person wrote, for a chat without a name. */
export function firstWords(target, size) {
  const rows = walk(target, readBytes(target, 0, Math.min(size, 512 * 1024)), [], new Map(), 0)
  const mine = rows.find((row) => row.kind === 'me')
  return mine ? firstLine(mine.text || mine.files?.[0] || 'Picture', 80) : ''
}
