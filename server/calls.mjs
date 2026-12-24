// Tries out an API as a flow: each person signs in and does their steps, one after the other. An AI writes the flow down once.
// Orkovo runs it, so running it again costs nothing.
import { setTimeout as sleep } from 'node:timers/promises'
import { line } from './store.mjs'

const MOST = 2000 // characters of an answer that are kept to show
const SECRET = /pass|token|secret|authori[sz]ation|cookie|api-?_?key|credential|session|jwt|bearer|^(auth|pin|otp|code)$/i
const HIDDEN = '•••'

const hide = (value, name = '') => {
  if (value && typeof value === 'object') return Array.isArray(value) ? value.map((item) => hide(item)) : Object.fromEntries(Object.entries(value).map(([key, item]) => [key, hide(item, key)]))
  return SECRET.test(name) && value !== null && value !== '' && typeof value !== 'boolean' ? HIDDEN : value
}
const readable = (address) => {
  try {
    return decodeURIComponent(address)
  } catch {
    return address
  }
}
const parsed = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}
/** What the page shows: without passwords and sign-ins, and not too long. */
function toShow(body) {
  if (body === undefined || body === '') return ''
  const data = typeof body === 'string' ? parsed(body) : body
  const text = data === undefined ? String(body) : JSON.stringify(hide(data), null, 2)
  return text.length > MOST ? `${text.slice(0, MOST)}\n…` : text
}
// "data.items.0.name" in an answer. "length" works on a list.
const reach = (data, at) => String(at ?? '').split('.').filter(Boolean).reduce((value, key) => value?.[key], data)

const NAMED = /\{\{\s*([\w.-]+)\s*\}\}/g
/** Puts the values that earlier steps kept in the place of their names. A person's own value goes first. */
function fill(value, values, missing) {
  if (typeof value === 'string') {
    const [, only] = /^\{\{\s*([\w.-]+)\s*\}\}$/.exec(value) ?? []
    const find = (name) => values[name] ?? (missing.add(name), '')
    return only ? find(only) : value.replace(NAMED, (_, name) => String(find(name)))
  }
  if (value && typeof value === 'object') return Array.isArray(value) ? value.map((item) => fill(item, values, missing)) : Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fill(item, values, missing)]))
  return value
}

const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b) || (typeof a !== typeof b && String(a) === String(b))
function judge({ text, path: at, is, has, exists }, data, body) {
  const got = at ? reach(data, at) : (data ?? body)
  const ok = is !== undefined ? same(got, is) : has !== undefined ? (typeof got === 'string' ? got : JSON.stringify(got) ?? '').includes(String(has)) : exists === false ? got === undefined : got !== undefined
  return { text: line(text, 200) || `${at || 'The answer'} is right`, ok, ...(!ok && { got: got === undefined ? 'not there' : line(typeof got === 'string' ? got : JSON.stringify(hide(got, at?.split('.').at(-1))), 160) }) }
}

/** Checks what an AI wrote down and gives it a fixed shape. */
export function cleanFlow({ base, people = [], steps = [] }) {
  const root = new URL(String(base))
  if (!/^https?:$/.test(root.protocol)) throw new Error('"base" has to be a web address, such as http://localhost:8080.')
  if (!steps.length || steps.length > 60) throw new Error('Give between 1 and 60 steps.')
  const cast = people.slice(0, 8).map((person, at) => ({ id: String(person.id ?? `p${at + 1}`), name: line(person.name, 40) || `Person ${at + 1}`, role: line(person.role, 60) }))
  if (!cast.length) cast.push({ id: 'anyone', name: 'Anyone', role: '' })
  const ids = new Set()
  return {
    base: root.href.replace(/\/$/, ''),
    people: cast,
    steps: steps.map((step, at) => {
      let id = String(step.id ?? `s${at + 1}`).slice(0, 40)
      while (ids.has(id)) id = `${id}-${at + 1}`
      ids.add(id)
      const person = cast.find((item) => item.id === step.person)?.id
      if (step.person && !person) throw new Error(`Step "${step.name ?? id}" is by "${step.person}", who is not in "people".`)
      return { ...step, id, person: person ?? cast[0].id, name: line(step.name, 80) || id, link: line(step.link, 24), method: String(step.method ?? 'GET').toUpperCase(), path: String(step.path ?? '/'), expect: step.expect ?? [], save: step.save ?? {} }
    }),
  }
}

/** Runs one step. `as` is the person whose sign-in it uses. */
export async function runStep(flow, step, values, { allowed, as = step.person } = {}) {
  const missing = new Set()
  const mine = { ...values.all, ...values[as] }
  const to = new URL(fill(step.path, Object.fromEntries(Object.entries(mine).map(([key, value]) => [key, encodeURIComponent(value)])), missing), `${flow.base}/`)
  // "/users" goes below the base address, also when that has a path of its own.
  const url = /^https?:/i.test(step.path) ? to : new URL(flow.base + (to.href.slice(to.origin.length) || '/'))
  const body = fill(step.body, mine, missing)
  const text = body === undefined || typeof body === 'string' ? body : JSON.stringify(body)
  const headers = { ...(text !== undefined && typeof body !== 'string' && { 'content-type': 'application/json' }), ...Object.fromEntries(Object.entries(fill(step.headers ?? {}, mine, missing)).map(([key, value]) => [key.toLowerCase(), String(value)])) }
  const shown = new URL(url)
  for (const name of [...shown.searchParams.keys()]) if (SECRET.test(name)) shown.searchParams.set(name, HIDDEN)
  const out = { status: 'problem', sent: { url: readable(`${shown.pathname}${shown.search}`), headers: hide(headers), body: toShow(body) } }
  const wrong = (why) => ({ ...out, why })
  if (missing.size) return wrong(`It needs ${[...missing].map((name) => `"${name}"`).join(' and ')} from an earlier step, and that step did not give it.`)
  if (!allowed(url.href)) return wrong(`${url.origin} is not an address that may be used here.`)
  const began = performance.now()
  let response, answer
  try {
    response = await fetch(url, { method: step.method, headers, body: ['GET', 'HEAD'].includes(step.method) ? undefined : text, redirect: 'manual', signal: AbortSignal.timeout(30_000) })
    answer = await response.text()
  } catch (error) {
    return wrong(error.name === 'TimeoutError' ? 'There was no answer within 30 seconds.' : `Nothing answers at ${url.origin}. Is the API running?`)
  }
  const data = parsed(answer)
  const checks = step.expect.map((item) => judge(item, data, answer))
  const right = step.status === undefined ? response.status < 400 : response.status === Number(step.status)
  for (const [name, at] of Object.entries(step.save)) {
    const value = /^header:/i.test(at) ? response.headers.get(at.slice(7).trim()) : reach(data, at)
    if (value !== undefined && value !== null) (values[as] ??= {})[name] = value
    else checks.push({ text: `The answer has "${at}"`, ok: false, got: 'not there' })
  }
  const failed = checks.filter((item) => !item.ok)
  return {
    ...out,
    status: right && !failed.length ? 'pass' : 'problem',
    got: response.status, ms: Math.round(performance.now() - began), checks, answer: toShow(answer),
    ...(!right ? { why: `It should answer ${step.status ?? 'without an error'}, but it answered ${response.status}.` } : failed.length && { why: `${failed[0].text}: it did not. It was ${failed[0].got}.` }),
  }
}

/** Runs the whole flow. `onStep(id, result)` comes before and after each one. */
export async function runFlow(flow, { allowed, onStep, wait = async () => {}, pace = 250 }) {
  const values = { all: {} }
  for (const step of flow.steps) {
    await wait()
    onStep(step.id, { status: 'now' })
    // Slow enough to follow with your eyes.
    const [result] = await Promise.all([runStep(flow, step, values, { allowed }), sleep(pace)])
    // What one person got, such as the id of a team, is there for the next one too. A sign-in is only for who signed in.
    for (const [name, value] of Object.entries(values[step.person] ?? {})) if (!SECRET.test(name)) values.all[name] = value
    onStep(step.id, result)
  }
  return values
}
/** A step the way the page shows it, before it has run. */
export const stepToShow = ({ id, person, name, link, method, path: to, status, why }) => ({ id, person, name, link, method, path: line(to, 200), want: status, about: line(why, 300), status: 'wait' })
