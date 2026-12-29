// The claude.ai artifacts Orkovo knows. Between syncs, new ones are found in the sessions Claude Code saves on this computer:
// every list, publish or read is in that history, and looking there costs nothing.
import fs from 'node:fs'
import path from 'node:path'
import { HOME, claudeAccounts, claudeDir, holds } from './home.mjs'
import { getConfig, load, save, saveConfig } from './store.mjs'
import { toolText } from './claude.mjs'

export const SLUG = /^[\w-]{8,64}$/
export const LINK = /^https:\/\/claude\.ai\//
export const TOOL = /^Artifact$|^mcp__claude[-_]artifacts__/
const PUBLISHES = /^(create_from_type|publish_files|publish_version|edit_version)$/
// The built-in tool answers in words, and only gives the id that is in the link.
const BUILT_IN = /^(?:Created a new|Updated the) Artifact at (https:\/\/claude\.ai\/artifact\/([\w-]+))/
const htmlFile = (slug) => path.join(HOME, 'artifacts', `${slug}.html`)

export const getArtifacts = () => load('artifacts', { items: {}, scannedAt: null })

export function firstJson(text) {
  // Claude Code puts a very long answer in a file, and only says where.
  const saved = text.match(/^<persisted-output>\n.*saved to: ((?:\/|[a-z]:\\).+[\\/]tool-results[\\/][\w.-]+)\n/i)?.[1]
  if (saved && fs.existsSync(saved)) text = fs.readFileSync(saved, 'utf8')
  const start = text.indexOf('{')
  if (start < 0) return null
  // The JSON may be followed by more text, so end at its own closing bracket.
  let depth = 0
  let quoted = false
  for (let i = start; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char === '\\') i++
      else if (char === '"') quoted = false
    } else if (char === '"') quoted = true
    else if (char === '{') depth++
    else if (char === '}' && --depth === 0) {
      try {
        return JSON.parse(text.slice(start, i + 1))
      } catch {
        return null
      }
    }
  }
  return null
}

// One saved tool call and its answer -> the artifacts it tells us about.
export function artifactsFrom(name, input, text) {
  const [, link, id] = (name === 'Artifact' && text.match(BUILT_IN)) || []
  if (link) return [{ slug: id, url: link, made: true, ...(input.title && { title: String(input.title).slice(0, 200) }) }]
  const data = firstJson(text)
  if (!data) return []
  const action = name.split('__').at(-1)
  // A type is a template, not something the person made.
  if (/_types?$/.test(action) && action !== 'create_from_type') return []
  const rows = Array.isArray(data.artifacts) ? data.artifacts : [{ ...data, title: data.title ?? input.title }]
  // Only a whole page is a picture of the artifact. One of its files, or a few lines of it, is not.
  const whole = action === 'read_artifact' && !input.offset && !input.limit
  const html =
    (whole ? text.match(/<(untrusted-document-\w+)>\s*(<!doctype html[\s\S]*?)<\/\1>/i)?.[2] : undefined) ??
    (action === 'publish_version' && /^\s*<!doctype html/i.test(input.content ?? '') ? input.content : undefined)
  return rows
    .filter((row) => SLUG.test(row.slug ?? '') && (LINK.test(row.url ?? '') || html))
    .map((row) => ({
      slug: row.slug,
      ...(row.title && { title: String(row.title).slice(0, 200) }),
      ...(LINK.test(row.url ?? '') && { url: row.url }),
      ...(row.type_title && { type: String(row.type_title) }),
      ...(row.rel && { mine: row.rel === 'mine' }),
      ...(row.updated_at && { updatedAt: row.updated_at }),
      ...(row.version && { version: String(row.version) }),
      ...(row.soft_deleted && { deleted: true }),
      ...(PUBLISHES.test(action) && { made: true }),
      ...(html && { html }),
    }))
}

async function scanFile(target, from, found, account) {
  const calls = new Map()
  let rest = Buffer.alloc(0)
  let position = from
  for await (const chunk of fs.createReadStream(target, { start: from, highWaterMark: 4e6 })) {
    const data = rest.length ? Buffer.concat([rest, chunk]) : chunk
    const end = data.lastIndexOf(10) + 1
    rest = data.subarray(end)
    position += end
    if (!end || !data.includes('rtifact')) continue
    for (const line of data.toString('utf8', 0, end).split('\n')) {
      if (!line.includes('rtifact') || !/"type":"tool_(use|result)"/.test(line)) continue
      let entry
      try {
        entry = JSON.parse(line)
      } catch {
        continue
      }
      for (const block of Array.isArray(entry.message?.content) ? entry.message.content : []) {
        if (block.type === 'tool_use' && TOOL.test(block.name)) calls.set(block.id, block)
        if (block.type === 'tool_result' && calls.has(block.tool_use_id)) {
          const call = calls.get(block.tool_use_id)
          for (const item of artifactsFrom(call.name, call.input ?? {}, toolText(block))) found.push({ ...item, account, folder: entry.cwd })
        }
      }
    }
  }
  return position
}

let scanning = null
export function scanArtifacts() {
  scanning ??= scan().finally(() => (scanning = null))
  return scanning
}

async function scan() {
  const seen = load('scanned', {})
  const oldest = Date.now() - 90 * 864e5
  const files = []
  const names = (dir) => {
    try {
      return fs.readdirSync(dir)
    } catch {
      return []
    }
  }
  for (const account of claudeAccounts()) {
    const sessions = path.join(claudeDir(account), 'projects')
    for (const folder of names(sessions))
      for (const name of names(path.join(sessions, folder))) {
        if (!name.endsWith('.jsonl')) continue
        const target = path.join(sessions, folder, name)
        const { mtimeMs, size } = fs.statSync(target)
        const from = seen[target] > size ? 0 : (seen[target] ?? 0)
        if (mtimeMs > oldest && size > from) files.push({ target, from, mtimeMs, account })
      }
  }
  files.sort((a, b) => a.mtimeMs - b.mtimeMs)

  const found = []
  for (const { target, from, account } of files) {
    try {
      seen[target] = await scanFile(target, from, found, account)
    } catch {} // a session removed while we read it
  }

  remember(found)
  save('scanned', seen)
  return found.length
}

function savePage(slug, page) {
  fs.mkdirSync(path.join(HOME, 'artifacts'), { recursive: true, mode: 0o700 })
  fs.writeFileSync(htmlFile(slug), page, { mode: 0o600 })
}

/** Shows an artifact on the Artifacts page of a project. */
export function linkArtifact(projectId, url) {
  const config = getConfig()
  const project = config.projects.find(({ id }) => id === projectId)
  if (!project || !LINK.test(url) || project.artifacts?.includes(url)) return
  project.artifacts = [...(project.artifacts ?? []), url]
  saveConfig(config)
}
// The project whose folder this is, or is in. With one project inside another, the inner one.
const projectAt = (folder) =>
  getConfig().projects.filter((project) => folder && holds(project.path, folder)).sort((a, b) => b.path.length - a.path.length)[0]?.id

export function remember(found) {
  const saved = getArtifacts()
  for (const { html, folder, deleted, project, ...item } of found) {
    const twin = item.url && Object.values(saved.items).find(({ url }) => url === item.url)
    const known = saved.items[item.slug] ?? twin
    // What the built-in tool made is kept under the id in its link, until a list gives the real one.
    if (twin && item.url.endsWith(`/${item.slug}`)) item.slug = twin.slug
    else if (twin) delete saved.items[twin.slug]
    if (deleted) {
      delete saved.items[item.slug]
      continue
    }
    // Only the first time, so one that the person took out of the project stays out.
    if (item.made && !known?.made) linkArtifact(project ?? projectAt(folder), item.url)
    if (html) savePage(item.slug, html)
    // Keep the folder it was first made in. A later list from another folder says nothing about where it belongs.
    // A chat can be saved in two accounts, so which file it was read from does not say whose the artifact is. A list from
    // claude.ai does.
    const account = item.mine === undefined ? (known?.account ?? item.account) : item.account
    saved.items[item.slug] = { title: 'Untitled', ...known, ...item, ...(account !== undefined && { account }), folder: known?.folder ?? (item.mine === undefined ? folder : undefined) }
  }
  saved.scannedAt = new Date().toISOString()
  save('artifacts', saved)
}

// Those that changed on claude.ai since their preview was made, newest first.
export const artifactsToDraw = () =>
  Object.values(getArtifacts().items).filter((item) => !item.drawn || item.drawn.version !== item.version).sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))

// Without a page there was nothing to show. That is kept too, so it is not asked for again until it changes.
export function savePreview({ slug, version }, { page, w, h }) {
  const saved = getArtifacts()
  if (!saved.items[slug]) return
  if (page) savePage(slug, page)
  saved.items[slug].drawn = { version, w, h }
  save('artifacts', saved)
}

export const listArtifacts = () => {
  const { items, scannedAt } = getArtifacts()
  return {
    scannedAt,
    items: Object.values(items)
      .filter((item) => item.url)
      // What was read of a design, deck or doc in some session is only its frame, which looks empty.
      .map(({ drawn, ...item }) => ({ ...item, preview: (drawn?.w || !item.type) && fs.existsSync(htmlFile(item.slug)) ? { w: drawn?.w ?? 1280, h: drawn?.h ?? 800 } : null }))
      .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')),
  }
}

export const artifactPage = (slug) => (SLUG.test(slug) && fs.existsSync(htmlFile(slug)) ? fs.readFileSync(htmlFile(slug)) : null)
export const artifactPath = (slug) => (artifactPage(slug) ? htmlFile(slug) : '')
