// Reads the chats that Claude Code saves on this computer, and turns them into what the Chats page shows.
// Every line of such a file is one small event, and a file can be hundreds of megabytes: only the part on the screen is read.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { stripVTControlCharacters } from 'node:util'
import { describe } from './claude.mjs'
import { FROM_PERSON, HOME } from './home.mjs'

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
// Claude Code puts notes for Claude in the same place as what the person typed.
const NOTES = /<(ide_opened_file|ide_selection|system-reminder|browser_instruction|local-command-caveat|local-command-stdout|local-command-stderr|bash-stdout|bash-stderr|task-notification)(?: [^>]*)?>[\s\S]*?<\/\1>/g
export function typed(text) {
  const command = text.match(/<command-name>\/?([^<]*)<\/command-name>/)?.[1]
  if (command) return `/${command} ${text.match(/<command-args>([\s\S]*?)<\/command-args>/)?.[1] ?? ''}`.trim()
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
  if (name === 'Bash' || name === 'PowerShell') return ['run', firstLine(input.command), `Ran ${firstLine(input.command)}`]
  if (name === 'Grep' || name === 'Glob') return ['find', input.pattern, `Searched for ${firstLine(input.pattern)}`]
  if (name === 'WebSearch') return ['web', input.query, `Searched the web for ${firstLine(input.query)}`]
  if (name === 'WebFetch') return ['web', input.url, `Read ${firstLine(input.url)}`]
  if (name === 'Agent' || name === 'Task') return ['help', input.description, `Asked a helper: ${firstLine(input.description)}`]
  if (name === 'Skill') return ['other', input.skill, `Used the ${input.skill} skill`]
  return ['other', name, `Used ${name.replace(/^mcp__/, '').replaceAll('__', ': ')}`]
}

const count = (number, thing) => `${number} ${thing}${number === 1 ? '' : 's'}`
const TESTS = /\b(tests?|vitest|jest|pytest|rspec|phpunit)\b/i
// A command that failed did run, unless it was not allowed to. A change that failed was not made.
const REFUSED = /^(The person said no|The user doesn't want to|Permission .*has been denied|Tool permission request failed)/
const went = (step) => !step.failed || (step.did === 'run' && !step.refused)
const wording = (step) => (went(step) ? step.text : `${step.doing} ${step.refused ? 'was not allowed' : 'did not work'}`)
function sumUp(steps) {
  const done = steps.filter(went)
  if (steps.length === 1 || !done.length) return wording(steps[0])
  const of = (did) => done.filter((step) => step.did === did)
  const things = (did) => new Set(of(did).map((step) => step.what)).size
  const [read, change, web, help, other] = ['read', 'change', 'web', 'help', 'other'].map(things)
  const commands = of('run').filter((step) => !TESTS.test(step.what)).length
  const text = [
    read && `read ${count(read, 'file')}`,
    change && (read ? `changed ${change}` : `changed ${count(change, 'file')}`),
    of('find').length && 'searched the code',
    commands && `ran ${count(commands, 'command')}`,
    commands < of('run').length && 'ran the tests',
    web && 'looked on the web',
    help && `asked ${count(help, 'helper')}`,
    other && `used ${count(other, read || change || of('run').length ? 'other tool' : 'tool')}`,
  ].filter(Boolean).join(', ')
  return text[0].toUpperCase() + text.slice(1)
}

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
      lines.push({ text: part.slice(1), kind, line: kind === 'removed' ? old++ : line++, ...(kind === 'same' && { old: old++ }) })
    }
  }
  if (!lines.length && typeof result.content === 'string')
    result.content.replace(/\n$/, '').split('\n').forEach((text, at) => lines.push({ text, kind: 'added', line: at + 1 }))
  if (!lines.length) return null
  const more = lines.length - MOST_LINES
  return { file: inside(result.filePath, cwd), lines: more > 0 ? [...lines.slice(0, MOST_LINES), { text: `${more} more lines`, kind: 'gap' }] : lines }
}

// ---- lines to rows --------------------------------------------------------------
const textOf = (content) => (typeof content === 'string' ? content : (content ?? []).filter((part) => part.type === 'text').map((part) => part.text).join('\n'))

// `place` is the address of the pictures in this line, up to their number.
function take(event, rows, steps, place) {
  if (event.isSidechain) return
  const at = event.timestamp
  const all = picturesIn(contentOf(event))
  const picturesOf = (content, name) => picturesIn(content).map((part) => ({ src: `${place}-${all.indexOf(part)}`, name }))
  const say = (content, more) => {
    const [text, files = ''] = typed(textOf(content)).split(`\n\n${FILES}\n`)
    const added = addedFrom(files.split('\n').filter(Boolean).map((line) => line.slice(2)))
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
      if (block.is_error) Object.assign(step, { failed: true, refused: REFUSED.test(textOf(block.content)) })
      else {
        step.change = changeOf(event.toolUseResult, event.cwd)
        // What the person added is in their message already.
        if (!step.added) step.pictures = picturesOf(block.content, step.did === 'read' ? path.basename(step.what) : 'Screenshot')
        if (step.did === 'web') step.links.push(...linksOf(event.toolUseResult))
      }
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
      const write = (text, id, plan) => {
        const row = { kind: 'claude', at, text: text?.trim(), ...(id && { asks: true }) }
        if (row.text) rows.push(row)
        if (id) steps.set(id, { asked: !plan, row })
      }
      if (block.type === 'text') {
        if (event.isApiErrorMessage) note(block.text, { bad: true })
        else if (event.message.model !== '<synthetic>') write(block.text)
      }
      if (block.type !== 'tool_use') continue
      const { name, input = {} } = block
      if (name === 'AskUserQuestion') {
        write((input.questions ?? []).map((item) => item.question).join('\n\n'), block.id)
      } else if (name === 'ExitPlanMode') write(input.plan, block.id, true)
      // How a step of a task gives its result.
      else if (name === 'StructuredOutput') write([input.summary, input.question].filter(Boolean).join('\n\n'))
      else {
        const [did, what, text] = stepOf(name, input, event.cwd)
        const step = { kind: 'step', at, did, what, text, doing: describe(name, input), added: String(input.file_path).startsWith(ADDED), links: isWeb(input.url) ? [{ url: input.url }] : [] }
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
function walk(target, bytes, rows, steps, offset) {
  const place = `/picture/${path.basename(target, '.jsonl')}`
  for (let start = 0; start < bytes.length; ) {
    let end = bytes.indexOf(10, start)
    if (end < 0) end = bytes.length
    const line = bytes.toString('utf8', start, end)
    if (WANTED.test(line))
      try {
        const before = rows.length
        take(JSON.parse(line), rows, steps, `${place}/${offset + start}`)
        for (const row of rows.slice(before)) row.offset = offset + start
      } catch {}
    start = end + 1
  }
  return rows
}

// ---- pages of a chat --------------------------------------------------------------
/** Where to start reading, to show about a screen or two that ends at `end`. At something the person wrote, if there is one. */
export function pageStart(target, end) {
  for (let size = 512 * 1024; ; size *= 4) {
    const from = Math.max(0, end - size)
    if (!from) return 0
    const bytes = readBytes(target, from, end)
    const first = bytes.indexOf(10) + 1 // the line that was cut in two is for the page before
    if (!first) continue
    const rows = walk(target, bytes.subarray(first), [], new Map(), from + first)
    if (!rows.length || (rows.length < 40 && size < 8e6)) continue
    const mine = rows.find((row) => row.kind === 'me')
    return mine && rows.length - rows.indexOf(mine) >= 20 ? mine.offset : from + first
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
  if (kept.size > 4) kept.delete(kept.keys().next().value)
  if (size > page.end) {
    const bytes = readBytes(target, page.end, size)
    const whole = bytes.lastIndexOf(10) + 1 // Claude may be in the middle of writing a line
    walk(target, bytes.subarray(0, whole), page.rows, page.steps, page.end)
    page.end += whole
  }
  return page
}

/** Rows as the page shows them: steps that follow each other become one line. */
export function itemsOf(rows) {
  const items = []
  for (const { offset, ...row } of rows) {
    if (row.kind !== 'step') items.push(row)
    else if (items.at(-1)?.kind === 'steps') items.at(-1).steps.push(row)
    else items.push({ kind: 'steps', at: row.at, steps: [row] })
  }
  return items.map((item) => {
    if (item.kind !== 'steps') return item
    const pictures = item.steps.flatMap((step) => step.pictures ?? [])
    // The pages Claude read come before the ones it only found.
    const links = oncePer('url', item.steps.filter(went).sort((a, b) => a.links.length - b.links.length).flatMap((step) => step.links))
    return {
      kind: 'steps', at: item.at, text: sumUp(item.steps),
      list: item.steps.map((step) => ({ text: wording(step), ...(step.failed && { failed: true }) })),
      changes: item.steps.flatMap((step) => step.change ?? []),
      ...(pictures.length && { pictures }), ...(links.length && { links }),
    }
  })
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
