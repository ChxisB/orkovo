// Brings in the list of artifacts from claude.ai, and one page of each to show on its card: the cover of a design, the first slide, the top of a doc or sheet, or the page itself.
import fs from 'node:fs'
import path from 'node:path'
import { artifactsFrom, artifactsToDraw, firstJson, getArtifacts, remember, savePreview, scanArtifacts } from './artifacts.mjs'
import { askClaudeAi, listOnClaudeAi, READ_DOC } from './designs.mjs'
import { accountsInUse, getConfig } from './store.mjs'

const MOST = 200
const PICTURES = 6
const NAME = /^[\p{L}\p{N}_ .()/-]{1,150}$/u
const FONTS = 'https://fonts.googleapis.com/css2?'
const NO_PICTURE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml' }

// ---- from an artifact's files to one page that needs nothing else -------------------
const read = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}
const size = (value, usual) => (value >= 100 && value <= 8000 ? Math.round(value) : usual)
// Text for inside a <script>, where "<!--" and "</script" would end it early or swallow what follows.
const inScript = (text) => text.replace(/<(?=!--|\/?script)/gi, '\\x3c')

function drawDesign(get) {
  const canvas = read(get('project/canvas.json'))
  const runtime = get('artifact-type/dc-runtime.js')
  get('project/Main.dc.html') // nearly always the cover, so ask for it along with the rest
  const boards = canvas?.boards ?? {}
  const cover = [canvas?.cover, ...(canvas?.order ?? []), ...Object.keys(boards)].find((name) => boards[name] && /\.dc\.html$/.test(name))
  if (!cover) return null
  const styled = (page) => page.replace(/<link\b[^>]*>/gi, (tag) => {
    const href = /rel=["']?stylesheet/i.test(tag) && tag.match(/href=["'](?:\.\/)?([^"':]+\.css)["']/i)?.[1]
    return href ? `<style>${get(`project/${href}`).replace(/<\/style/gi, '')}</style>` : tag
  })
  const parts = {}
  const collect = (page) => {
    for (const [, name] of page.matchAll(/<dc-import\b[^>]*?\sname=["']([^"'{}]+)["']/gi)) {
      const key = `./${encodeURIComponent(name)}.dc.html`
      if (key in parts) continue
      parts[key] = styled(get(`project/${name}.dc.html`))
      collect(parts[key])
    }
  }
  const page = styled(get(`project/${cover}`))
  collect(page)
  // The design's own runtime takes its parts from here instead of asking a server for them.
  // It draws after the page has loaded. The page is see-through until then, so the card shows its icon and not a white block.
  const start = `<script>window.__resources={};window.__resourceBlobs={};for(const [k,v] of Object.entries(${inScript(JSON.stringify(parts))})){__resources[k]=k;__resourceBlobs[k]=new Blob([v])}</script><script>${inScript(runtime)}</script><style>:where(html:has(#dc-root>*)){background:#fff}</style>`
  return { page: page.replace(/<script\b[^>]*support\.js[^>]*><\/script>/i, () => start), w: size(boards[cover].w, 1280), h: size(boards[cover].h, 800) }
}

// shortcut: a font that was uploaded with the deck falls back to a plain one. Bring it in the way pictures are when that looks wrong.
function drawSlides(get) {
  const deck = read(get('project/deck.json'))
  const cover = deck?.cover ?? deck?.order?.[0]
  if (!cover) return null
  const slide = get(`project/slides/${cover}.html`)
  const shared = (deck.format?.shared ?? []).map(get).join('\n').replace(/<\/style/gi, '')
  const fonts = Object.values(deck.faces ?? {}).filter((face) => String(face.href).startsWith(FONTS)).map((face) => `<link rel="stylesheet" href="${face.href.replaceAll('"', '')}">`)
  const w = deck.size === '4:3' ? 1440 : 1920
  // What a slide looks like before the deck's own rules.
  const usual = `*{margin:0${deck.format ? '' : ';box-sizing:border-box'}}body{font:400 32px/1.3 system-ui,sans-serif;background:#fff;color:#000}section{position:relative;overflow:hidden;box-sizing:border-box;width:${w}px;height:1080px}h1,h2,h3{font-weight:600;line-height:1.15}h1{font-size:96px}h2{font-size:64px}h3{font-size:44px}aside,x-connector{display:none}x-shape{display:block}x-shape[kind=ellipse]{border-radius:50%}`
  return { page: slide && `<!doctype html><meta charset="utf-8">${fonts.join('')}<style>${usual}\n${shared}</style>${slide.replace(/ hidden(?=[\s>])/, '')}`, w, h: 1080 }
}

// Its own cover, with its colours and sizes as the CSS variables that cover is written with.
function drawSystem(get) {
  const tokens = read(get('project/tokens.json')) ?? {}
  const styles = get('project/components/bundle.css').replace(/<\/style/gi, '')
  const cover = get('project/components/Cover/preview.html')
  const plain = (value) => String(value ?? '').replace(/[;{}<>]/g, '')
  const usual = []
  const dark = []
  const add = (name, value) => {
    if (!/^[\w-]+$/.test(name)) return
    const say = (one) => `--${name}:${plain(String(one).replace(/^\{([\w-]+)\}$/, 'var(--$1)'))};`
    const themes = value && typeof value === 'object' ? value : { first: value }
    usual.push(say(Object.values(themes)[0]))
    if (themes.dark) dark.push(say(themes.dark))
  }
  for (const [name, stack] of Object.entries(tokens.type?.families ?? {})) add(`font-${name}`, stack)
  for (const { tokens: list } of Object.values(tokens)) for (const { name, value } of Array.isArray(list) ? list : []) add(name, value)
  // A cover is a low strip, so it sits in the middle of a page with its own background.
  return { page: cover && `<!doctype html><style>:root{${usual.join('')}}@media(prefers-color-scheme:dark){:root{${dark.join('')}}}${styles}\nbody{display:grid;align-content:center}</style>${cover}`, w: 960, h: 600 }
}

const safe = (text) => String(text ?? '').replace(/[&<>"]/g, (char) => `&#${char.charCodeAt()};`)
const PAPER = '<!doctype html><meta charset="utf-8"><style>:root{color-scheme:light dark}*{box-sizing:border-box}body{margin:0;font:16px/1.55 system-ui,sans-serif;background:light-dark(#fff,#1c1c1b);color:light-dark(#1c1c1b,#ececea);--line:light-dark(#e4e4e1,#3a3a38);--soft:light-dark(#f5f5f3,#282827)}'

// The first sheet, from its first filled cell.
function drawSheet(get) {
  const cells = firstJson(get('project'))?.workbook?.readCells?.[0]
  const [first] = Object.keys(cells?.rows ?? {}).map(Number)
  if (!first) return null
  const from = cells.range?.match(/^([A-Z])\d/)?.[1].charCodeAt() ?? 65
  const columns = [...Array(Math.min(8, 91 - from)).keys()]
  const text = (cell) => safe(cell && typeof cell === 'object' ? cell.value : cell)
  const body = Array.from({ length: 20 }, (_, at) => first + at).map((row) => `<tr><th>${row}${columns.map((at) => `<td>${text(cells.rows[row]?.[at])}`).join('')}`).join('')
  return { page: `${PAPER}table{border-collapse:collapse;table-layout:fixed;width:1240px;font-size:14px}td,th{height:30px;padding:0 9px;border:1px solid var(--line);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left}th{background:var(--soft);font-weight:400;text-align:center;opacity:.75}th:first-child{width:44px}</style><table><tr><th>${columns.map((at) => `<th>${String.fromCharCode(from + at)}`).join('')}${body}</table>`, w: 900, h: 560 }
}

const TAGS = { paragraph: 'p', bold: 'b', italic: 'i', code: 'code', list: 'ul', listItem: 'li', codeBlock: 'pre', hardBreak: 'br', table: 'table', tableRow: 'tr', tableCell: 'td', tableHeader: 'th' }
// The top of a doc. Only the tags above are kept, without anything that was in them.
function drawDoc(get) {
  const node = firstJson(get('project'))?.files?.[0]?.content?.id
  const text = node ? String(firstJson(get(String(node)))?.data?.xml ?? '').slice(0, 20_000) : ''
  const page = text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, inside) => safe(inside))
    .replace(/<(\/?)([\w:-]+)([^>]*)>/g, (_, end, name, rest) => {
      const has = (key) => rest.match(new RegExp(`\\s${key}=(["'])(.*?)\\1`))?.[2]
      if (name === 'mention') return end ? '' : `@${safe(has('name'))}`
      if (name === 'date') return end ? '' : safe(has('value'))
      const tag = name === 'list' && has('kind') && has('kind') !== 'bullet' ? 'ol' : TAGS[name]
      if (!tag) return ''
      const heading = name === 'paragraph' && has('heading')
      return `<${end}${tag}${heading ? ` class="h${Number(heading) || 3}"` : ''}>${rest.endsWith('/') && tag !== 'br' ? `</${tag}>` : ''}`
    })
  if (!page.replace(/<[^>]*>/g, '').trim()) return null
  return { page: `${PAPER}body{padding:44px 56px}p{margin:0 0 12px}.h1{font-size:32px;line-height:1.2;font-weight:700}.h2{margin-top:26px;font-size:22px;font-weight:650}.h3{margin-top:20px;font-size:17px;font-weight:650}ul,ol{margin:0 0 12px;padding-left:22px}li p{margin:0 0 4px}code,pre{border-radius:5px;background:var(--soft);font:13.5px/1.5 ui-monospace,monospace}code{padding:1px 4px}pre{padding:12px;white-space:pre-wrap}table{border-collapse:collapse}td,th{padding:6px 10px;border:1px solid var(--line);text-align:left}</style>${page}`, w: 760, h: 560 }
}

const drawPage = (get) => ({ page: get('index.html'), w: 1280, h: 800 })
const DRAW = { Design: drawDesign, Slides: drawSlides, Docs: drawDoc, Sheets: drawSheet, 'Design System': drawSystem, '': drawPage }
export const canDraw = (item) => (item.type ?? '') in DRAW

// Draws with the files we have, and says which ones are still needed. A file that is not there is null.
export function draw(type, have) {
  const need = new Set()
  const get = (name) => {
    if (!NAME.test(name) || name.includes('..')) return ''
    if (!(name in have)) need.add(name)
    return have[name] ?? ''
  }
  const drawn = DRAW[type ?? ''](get)
  if (!drawn?.page) return { need: [...need] }
  const blob = /(?<=["'(])\/_blob\/([\w-]+)/g
  for (const id of [...new Set([...drawn.page.matchAll(blob)].map((match) => match[1]))].slice(0, PICTURES)) if (!(id in have)) need.add(`/_blob/${id}`)
  const page = drawn.page.replace(blob, (_, id) => have[id] ?? NO_PICTURE)
  return { ...drawn, page, need: [...need] }
}

// ---- asking claude.ai ---------------------------------------------------------------
// The files are saved on this computer and Claude only sees where, so even a big design costs next to nothing.
// Only a drawing (SVG) comes as text, in the answer to a call for one picture.
export function filesFrom(answer, { slug: asked, id } = {}) {
  const found = {}
  const drawing = id && answer.match(/<(untrusted-document-\w+)>\s*(<(?:svg|\?xml|!--)[\s\S]*?)\s*<\/\1>/i)?.[2]
  if (drawing) return { [asked]: { [id]: `data:image/svg+xml;base64,${Buffer.from(drawing).toString('base64')}` } }
  for (const [, link, saved, picture] of answer.matchAll(/^\[Resource from \S+ at (artifact(?:-asset)?:\/\/.+?)\]\s+(?:\S.*? saved to (.+)|\[Image: source: (.+)\])$/gm)) {
    const place = saved ?? picture
    if (!/[\\/](artifact-files|tool-results)[\\/]/.test(place) || !fs.existsSync(place)) continue
    const [, slug, name] = link.match(/:\/\/([^/]+)\/(.+)$/) ?? []
    const type = TYPES[path.extname(place).toLowerCase()]
    if (slug) (found[slug] ??= {})[decodeURIComponent(name)] = type ? `data:${type};base64,${fs.readFileSync(place, 'base64')}` : fs.readFileSync(place, 'utf8')
  }
  return found
}

const inDocs = ({ type }) => type === 'Docs' || type === 'Sheets'
const callsFor = ({ slug, url, type, need }) => {
  // What is in a doc or a sheet comes from its own tool, which goes by the last part of the link.
  const id = url.split('/').at(-1)
  if (inDocs({ type })) return need.map((name) => `${READ_DOC} ${JSON.stringify(name === 'project' ? { ref: { object: 'project', id } } : { ref: { object: 'node', id: name }, container: { kind: 'project', id } })}`)
  const files = need.filter((name) => !name.startsWith('/_blob/')).slice(0, 32)
  const pictures = need.filter((name) => name.startsWith('/_blob/')).map((name) => `read_asset ${JSON.stringify({ slug, id: name.slice(7) })}`)
  return [...(files.length ? [`read_file ${JSON.stringify({ slug, paths: files })}`] : []), ...pictures]
}

let progress = null
export const syncProgress = () => progress

async function drawAll(listed, account, tell) {
  const waiting = []
  const next = (items) => {
    for (const item of items) {
      const { need, ...drawn } = draw(item.type, item.have)
      item.need = need
      // A file without any answer, twice: leave this one for the next sync.
      const stuck = need.some((name) => item.asked[name] > 1)
      if (need.length && !stuck) {
        // Those that are partly in go first, so cards fill in one after the other and not all at the end.
        waiting[Object.keys(item.have).length ? 'unshift' : 'push'](item)
        continue
      }
      if (!stuck) savePreview(item, drawn)
      progress.done++
    }
    tell()
  }
  const items = artifactsToDraw().filter((item) => canDraw(item) && listed.has(item.slug))
  progress.total += items.length
  const fresh = (some) => some.map((item) => ({ ...item, have: {}, asked: {} }))
  next(fresh(items.filter((item) => !inDocs(item))))

  // What the list leaves out may only belong to someone else. It goes when claude.ai can not find it either.
  const missing = Object.values(getArtifacts().items).filter((item) => (item.account ?? '') === account && !listed.has(item.slug)).map(({ slug }) => `get_artifact ${JSON.stringify({ slug })}`)
  const others = []

  // One Claude that gets the next handful each time it is done. Starting one for every handful is slow, and sets off whatever else the person runs around a session.
  async function work() {
    let batch
    const take = () => {
      const calls = missing.splice(0)
      batch = []
      while (waiting.length && calls.length < 20) {
        batch.push(waiting.shift())
        calls.push(...callsFor(batch.at(-1)))
      }
      return calls.length ? `Make each of these tool calls once, with exactly these arguments, all in one message. Do not look at what they return. If one fails, leave it. Then reply with the single word: done.\n${calls.join('\n')}` : ''
    }
    const prompt = take()
    if (!prompt) return
    await askClaudeAi({
      account, prompt, model: 'haiku', effort: 'low',
      onToolResult: (answer, input) => {
        const { slug, paths, id, ref, container } = input
        if (ref) {
          const doc = batch.find((item) => item.url.endsWith(`/${(container ?? ref).id}`))
          if (doc && firstJson(answer)?.verdict === 'allow') doc.have[container ? ref.id : 'project'] = answer
          return
        }
        if (!paths && !id && !listed.has(slug) && /^not found\b/.test(answer)) others.push({ slug, deleted: true })
        // Someone in another company shared it. claude.ai does not say what type it is, so do not call it a page.
        if (!listed.has(slug) && firstJson(answer)?.outside_organization && !getArtifacts().items[slug]?.type) others.push({ slug, type: 'Shared with you', mine: false })
        const have = batch.find((item) => item.slug === slug)?.have
        if (!have) return
        Object.assign(have, filesFrom(answer, input)[slug])
        // It answered, so a file that did not come is not there.
        if (paths && firstJson(answer)?.slug === slug) for (const name of paths) have[name] ??= null
      },
      onResult: () => {
        for (const { need, have, asked } of batch)
          for (const name of need) {
            asked[name] = (asked[name] ?? 0) + 1
            const picture = name.startsWith('/_blob/') && name.slice(7)
            if (picture && !(picture in have) && asked[name] > 1) have[picture] = null
          }
        next(batch)
        return take()
      },
    })
  }
  // Three at a time, so a sync never takes over the computer.
  const ends = await Promise.allSettled([work(), work(), work()])
  // Docs and sheets come from a connector, which is often late or missing when several Claudes start at once. So these get one of their own.
  next(fresh(items.filter(inDocs)))
  ends.push(...(await Promise.allSettled([work()])))
  remember(others.filter(({ slug }) => slug))
  const failed = ends.find((end) => end.status === 'rejected')
  if (failed) throw failed.reason
}

let syncing = null
export const syncArtifacts = (tell) => (syncing ??= sync(tell).finally(() => (syncing = progress = null)))
async function sync(tell) {
  if (!getConfig().claudeAi) throw new Error('claude.ai is switched off in Settings.')
  progress = { done: 0, total: 0 }
  tell()
  await scanArtifacts()
  for (const account of accountsInUse(getConfig())) {
    const items = artifactsFrom('list_artifacts', {}, await listOnClaudeAi(`limit ${MOST}`, account))
    remember(items.map((item) => ({ ...item, account })))
    await drawAll(new Set(items.map((item) => item.slug)), account, tell)
  }
}
