// Links from a chat, shown inside Orkovo. A site can forbid other pages to show it, and many do.
// Of those Orkovo shows a copy without scripts.
import { randomUUID } from 'node:crypto'

const MOST_BYTES = 5_000_000
const known = new Map() // address -> { at, answer, html }, so going back and forth is quick

function mayShow(headers) {
  const from = headers.get('content-security-policy')?.match(/frame-ancestors([^;,]*)/i)?.[1]
  return from === undefined ? !headers.has('x-frame-options') : from.trim().split(/\s+/).some((site) => site === '*' || site === 'http:')
}

async function textOf(answer) {
  const chunks = []
  let size = 0
  for await (const chunk of answer.body) {
    chunks.push(chunk)
    if ((size += chunk.length) > MOST_BYTES) break
  }
  const charset = answer.headers.get('content-type').match(/charset="?([\w-]+)/i)?.[1] ?? 'utf-8'
  return new TextDecoder(charset).decode(Buffer.concat(chunks))
}

function copyOf(html, address) {
  const page = html.replace(/<script\b[\s\S]*?<\/script\s*>|<base\b[^>]*>|<meta\b[^>]*http-equiv[^>]*>/gi, '')
  const words = page.replace(/<(style|svg|title)\b[\s\S]*?<\/\1\s*>|<[^>]*>/gi, ' ').replace(/\s+/g, ' ').trim()
  if (words.length < 200) return '' // it is made by its scripts
  const base = `<base href="${address.replaceAll('&', '&amp;').replaceAll('"', '%22')}" target="_blank">`
  return /<head\b[^>]*>/i.test(page) ? page.replace(/<head\b[^>]*>/i, (head) => head + base) : page.replace(/^(\s*<!doctype[^>]*>)?/i, (start) => start + base)
}

async function look(url) {
  const none = (why) => ({ answer: { as: 'none', why } })
  const answer = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Orkovo)', Accept: 'text/html,*/*;q=0.8' }, signal: AbortSignal.timeout(10_000) }).catch(() => null)
  if (!answer) return none('This page could not be reached.')
  try {
    const type = answer.headers.get('content-type') ?? ''
    if (/attachment/i.test(answer.headers.get('content-disposition')) || !/^(text|image)\/|json|xml/i.test(type)) return none('This link is a file.')
    if (mayShow(answer.headers)) return { answer: { as: 'page' } }
    const html = answer.ok && /html/i.test(type) ? copyOf(await textOf(answer), answer.url) : ''
    return html ? { answer: { as: 'copy', id: randomUUID() }, html } : none('This site does not let other pages show it.')
  } catch {
    return none('This page could not be read.')
  } finally {
    answer.body?.cancel().catch(() => {})
  }
}

/** How a link can be shown: the page itself, a copy, or not at all. `port` is Orkovo's own. */
export async function openLink(address, port) {
  const url = URL.canParse(address) ? new URL(address) : null
  if (!/^https?:$/.test(url?.protocol)) throw new Error('This link is not a web page.')
  if (['127.0.0.1', 'localhost'].includes(url.hostname) && url.port === String(port)) return { as: 'none', why: 'This is a page of Orkovo itself.' }
  let found = known.get(url.href)
  if (!found || Date.now() - found.at > 600_000) found = { at: Date.now(), ...(await look(url)) }
  known.delete(url.href)
  if (found.answer.as !== 'none') known.set(url.href, found)
  if (known.size > 30) known.delete(known.keys().next().value)
  return found.answer
}
export const linkCopy = (id) => [...known.values()].find((found) => found.answer.id === id)?.html
