// Brings the open issues of a Jira project in as tasks. The person signs in on Atlassian's own page, and Orkovo may only read.
// It goes through Atlassian's MCP server, because a program on someone's own computer can sign in there without a secret of its own.
import { createHash, randomBytes } from 'node:crypto'
import { openBrowser } from './run.mjs'
import { getConfig, line, load, save, tasksOf } from './store.mjs'

const TEST = process.env.ORKOVO_JIRA // a pretend Jira on this computer, for the tests
const MCP = TEST || 'https://mcp.atlassian.com/v2/mcp'
const READ_ONLY = ['read:me', 'read:account', 'offline_access', 'read:jira:agent-interface', 'search:jira:agent-interface']
const MINUTE = 60_000
const ENDED = 'Your sign-in to Jira has ended. Sign in again.'
const KEY = /^[A-Z][A-Z0-9_]{1,50}$/i

// ---- asking Atlassian ---------------------------------------------------------
async function ask(address, { body, form, headers, ...options } = {}) {
  const url = new URL(address)
  if (url.protocol !== 'https:' && !(TEST && url.hostname === '127.0.0.1')) throw new Error('Jira gave an address that is not safe to open.')
  return fetch(url, {
    redirect: 'error', signal: AbortSignal.timeout(MINUTE), ...options,
    ...(body && { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers } }),
    ...(form && { method: 'POST', body: new URLSearchParams(form) }),
  }).catch(() => { throw new Error('Jira could not be reached. Check your internet connection.') })
}
async function askJson(address, options) {
  const answer = await ask(address, options)
  const value = await answer.json().catch(() => ({}))
  if (!answer.ok) throw Object.assign(new Error(`Atlassian said no: ${line(value.error_description ?? value.error ?? value.message, 300) || answer.status}`), { status: answer.status })
  return value
}

// ---- signing in -----------------------------------------------------------------
// The sign-in stays here on the server. The page only hears who it is.
const accounts = () => load('jira', {})
const keep = (space, values) => save('jira', { ...accounts(), [space]: { ...accounts()[space], ...values } })
const fresh = ({ access_token: access, refresh_token: refresh, expires_in: seconds = 3600 }) => ({ access, ...(refresh && { refresh }), until: Date.now() + seconds * 1000 - MINUTE, ended: false })

export const jiraAccount = (space) => {
  const { email = '', name = '', ended = false } = accounts()[space] ?? {}
  return accounts()[space] ? { email, name, ended } : null
}

const started = new Map() // the word that Atlassian has to give back -> the sign-in it belongs to
export async function signInToJira(space, port) {
  const { origin, pathname } = new URL(MCP)
  const { resource, authorization_servers: [issuer], scopes_supported: scopes } = await askJson(`${origin}/.well-known/oauth-protected-resource${pathname}`)
  const server = await askJson(`${issuer.replace(/\/$/, '')}/.well-known/oauth-authorization-server`)
  const redirect = `http://127.0.0.1:${port}/jira/callback`
  const { client_id: client } = await askJson(server.registration_endpoint, {
    body: { client_name: 'Orkovo', redirect_uris: [redirect], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' },
  })
  const [state, verifier] = [randomBytes(24).toString('base64url'), randomBytes(48).toString('base64url')]
  for (const [word, one] of started) if (one.space === space) started.delete(word)
  started.set(state, { space, redirect, client, verifier, resource, server, at: Date.now() })
  const url = new URL(server.authorization_endpoint)
  if (url.protocol !== 'https:' && !TEST) throw new Error('Jira gave an address that is not safe to open.')
  for (const [name, value] of Object.entries({
    response_type: 'code', client_id: client, redirect_uri: redirect, state, resource, code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    scope: READ_ONLY.filter((scope) => !scopes || scopes.includes(scope)).join(' '),
  })) url.searchParams.set(name, value)
  openBrowser(url.href)
  return { url: url.href }
}

/** Atlassian sends the browser back here. Anyone can open this address, so only the word of a sign-in that is under way counts, once. */
export async function finishJira(query) {
  const one = started.get(query.get('state') ?? '')
  started.delete(query.get('state'))
  if (!one || Date.now() - one.at > 10 * MINUTE) throw new Error('This sign-in is out of date. Go back to Orkovo and press Sign in again.')
  if (!query.get('code')) throw new Error(query.get('error') === 'access_denied' ? 'Jira was not connected, because access was not given.' : `Atlassian said no: ${line(query.get('error_description') ?? query.get('error'), 300)}`)
  const { space, client, resource, server } = one
  const tokens = await askJson(server.token_endpoint, { form: { grant_type: 'authorization_code', code: query.get('code'), redirect_uri: one.redirect, client_id: client, code_verifier: one.verifier, resource } })
  sessions.delete(space)
  save('jira', { ...accounts(), [space]: { client, resource, token: server.token_endpoint, revoke: server.revocation_endpoint, ...fresh(tokens) } })
  // Nice to have: without it the settings only say "Signed in".
  const me = await call(space, 'atlassianUserInfo').catch(() => ({}))
  keep(space, { email: line(me.email ?? me.emailAddress, 200), name: line(me.name ?? me.displayName, 200) })
}

export async function signOutOfJira(space) {
  const { client, refresh, revoke } = accounts()[space] ?? {}
  save('jira', { ...accounts(), [space]: undefined })
  sessions.delete(space)
  if (refresh && revoke) await ask(revoke, { form: { token: refresh, client_id: client } }).catch(() => {})
}

const renewing = new Map()
async function renew(space, { client, refresh, resource, token }) {
  try {
    const tokens = await askJson(token, { form: { grant_type: 'refresh_token', refresh_token: refresh, client_id: client, resource } })
    // Each renewal ends the one before it. The person may have signed out or in again meanwhile.
    if (accounts()[space]?.refresh === refresh) keep(space, fresh(tokens))
    return tokens.access_token
  } catch (error) {
    if (!(error.status >= 400 && error.status < 500 && error.status !== 429)) throw error
    if (accounts()[space]?.refresh === refresh) keep(space, { ended: true })
    throw new Error(ENDED)
  }
}
async function accessFor(space, again) {
  const account = accounts()[space]
  if (!account) throw new Error('Sign in to Jira first.')
  if (account.ended || !account.refresh && (again || account.until < Date.now())) throw new Error(ENDED)
  if (!again && account.until > Date.now()) return account.access
  if (!renewing.has(space)) renewing.set(space, renew(space, account).finally(() => renewing.delete(space)))
  return renewing.get(space)
}

// ---- its tools --------------------------------------------------------------------
const sessions = new Map() // Work or Personal -> the open session with the MCP server
let count = 0

// The answer is one piece of JSON, or a stream in which it comes after a few notes.
async function answerOf(response, id) {
  if (!response.headers.get('content-type')?.includes('event-stream')) return response.json()
  let text = ''
  const find = (events) => events.map((event) => event.split(/\r?\n/).filter((row) => row.startsWith('data:')).map((row) => row.slice(5)).join('\n')).filter((data) => data.trim()).map((data) => JSON.parse(data)).find((message) => message.id === id)
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    const events = (text += chunk).split(/\r?\n\r?\n/)
    text = events.pop()
    const found = find(events)
    if (found) return found
  }
  return find([text]) ?? {}
}

async function tell(space, message, again = false) {
  const session = sessions.get(space)
  const response = await ask(MCP, {
    body: { jsonrpc: '2.0', ...message },
    headers: {
      Authorization: `Bearer ${await accessFor(space, again)}`, Accept: 'application/json, text/event-stream',
      ...(session && { 'Mcp-Protocol-Version': session.protocol }), ...(session?.id && { 'Mcp-Session-Id': session.id }),
    },
  })
  if (response.status === 401 && !again) return tell(space, message, true)
  if (response.status === 404 && session) throw Object.assign(new Error('Jira closed the connection.'), { lost: true })
  if (response.status === 429) throw new Error('Jira wants a short break. Orkovo tries again in a few minutes.')
  if (!response.ok) throw new Error([401, 403].includes(response.status) ? 'Jira does not let Orkovo in. Sign in again, or ask your Jira admin whether apps may connect.' : `Jira had a problem (${response.status}). Try again later.`)
  if (message.id === undefined) return
  const { result, error } = await answerOf(response, message.id)
  if (!result) throw new Error(`Jira had a problem: ${line(error?.message, 300) || 'no answer'}`)
  return { result, session: response.headers.get('mcp-session-id') }
}

const fromJson = (text) => { try { return JSON.parse(text) } catch {} }
async function call(space, name, args = {}, again = false) {
  if (!sessions.has(space)) {
    const { result, session: id } = await tell(space, { id: ++count, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Orkovo', version: '1' } } })
    sessions.set(space, { id, protocol: result.protocolVersion })
    await tell(space, { method: 'notifications/initialized' })
  }
  try {
    const { result } = await tell(space, { id: ++count, method: 'tools/call', params: { name, arguments: args } })
    const texts = (result.content ?? []).map((part) => part.text ?? '')
    if (result.isError) throw new Error(`Jira said: ${line(texts.join(' '), 300)}`)
    return result.structuredContent ?? texts.map(fromJson).find((value) => value && typeof value === 'object')
  } catch (error) {
    if (!error.lost || again) throw error
    sessions.delete(space)
    return call(space, name, args, true)
  }
}

// The list in an answer, whatever it is wrapped in. Without one the answer means nothing, so nothing may follow from it.
function listIn(answer, deep = 0) {
  if (Array.isArray(answer)) return answer
  for (const key of ['issues', 'projects', 'resources', 'sites', 'values', 'nodes', 'data', 'result', 'results']) {
    const found = answer?.[key] && deep < 3 && listIn(answer[key], deep + 1)
    if (found) return found
  }
  if (!deep) throw new Error('Jira gave an answer that Orkovo does not understand.')
}

export const jiraSites = async (space) =>
  listIn(await call(space, 'getAccessibleAtlassianResources'))
    .map((site) => ({ id: String(site.id ?? site.cloudId ?? ''), name: line(site.name, 80), url: String(site.url ?? '') }))
    .filter((site, at, all) => site.id && /^https:\/\/[\w.-]+$/.test(site.url) && all.findIndex((other) => other.id === site.id) === at)

// shortcut: shows the first 100 projects that match. The person can type more of the name.
export const jiraProjects = async (space, site, query = '') =>
  listIn(await call(space, 'executeRead', { name: 'listJiraProjects', cloudId: site, inputs: { maxResults: 100, ...(query && { query: line(query, 80) }) } }))
    .map(({ key, name }) => ({ key: String(key), name: line(name, 80) }))
    .filter(({ key }) => KEY.test(key))

/** Checks which Jira project the tasks of a project come from. */
export async function chooseJira(space, { site: id, key, name, mine }) {
  const site = (await jiraSites(space)).find((item) => item.id === id)
  if (!site || !KEY.test(key ?? '')) throw new Error('Choose a Jira project first.')
  return { site: site.id, url: site.url, key: key.toUpperCase(), name: line(name, 80) || key, mine: mine !== false }
}

// ---- issues become tasks --------------------------------------------------------------
// Jira can give a text as a tree of parts instead of plain text.
const words = (part) => (typeof part === 'string' ? part : !part ? '' : `${part.text ?? ''}${(part.content ?? []).map(words).join('')}${/paragraph|heading|listItem|codeBlock|hardBreak/.test(part.type) ? '\n' : ''}`)

const syncs = new Map() // project id -> { busy, at, error }
export const jiraSync = (projectId) => syncs.get(projectId) ?? null

async function openIssues({ space, jira: { site, key, mine } }) {
  const issues = []
  let page
  // shortcut: at most 500 issues of one project. Sync only your own, or add paging when someone has more.
  for (let turn = 0; turn < 5; turn++) {
    const answer = await call(space, 'searchJiraIssuesUsingJql', {
      cloudId: site, jql: `project = "${key}" AND statusCategory != Done${mine ? ' AND assignee = currentUser()' : ''} ORDER BY priority DESC, created ASC`,
      fields: ['summary', 'description', 'status', 'parent'], maxResults: 100, responseContentFormat: 'markdown', view: 'evidence', ...(page && { nextPageToken: page }),
    })
    issues.push(...listIn(answer))
    page = answer.isLast ? undefined : answer.nextPageToken ?? answer.issues?.nextPageToken
    if (!page) return { issues, all: true }
  }
  return { issues, all: false }
}

async function bringIn(project, factory) {
  const { issues, all } = await openIssues(project)
  const known = new Map(tasksOf(project.id).filter((task) => task.jira).map((task) => [task.jira.id, task]))
  const here = new Set()
  for (const issue of issues) {
    const fields = issue.fields ?? issue
    const id = String(issue.id ?? issue.key)
    const title = line(fields.summary, 300)
    if (!issue.key || !title) continue
    here.add(id)
    const plan = line(fields.parent?.fields?.summary ?? fields.parent?.summary, 80)
    const jira = { id, key: line(issue.key, 60), url: `${project.jira.url}/browse/${encodeURIComponent(issue.key)}`, status: line(fields.status?.name ?? fields.status, 60), plan }
    const details = words(fields.description).trim().slice(0, 20_000)
    const task = known.get(id)
    if (!task) {
      // One that the person removed for good stays away.
      if (!project.jiraRemoved?.includes(id)) factory.add({ projectId: project.id, title, details, group: plan }, { jira })
      continue
    }
    if (task.status === 'dismissed' && task.gone) factory.restore(task.id)
    // Once a task has started, its text stays what Claude is working from. A plan that the person chose stays too.
    const now = { jira, ...(task.status === 'upcoming' && { title, details, ...(task.group === task.jira.plan && { group: plan }) }) }
    if (Object.entries(now).some(([name, value]) => JSON.stringify(value) !== JSON.stringify(task[name]))) factory.change(task.id, now)
  }
  // Done in Jira, or not theirs any more. What has started here goes on.
  if (all) for (const [id, task] of known) if (task.status === 'upcoming' && !here.has(id)) factory.dismiss(task.id, { gone: true })
}

export async function syncJira(projectId, { factory, changed }) {
  const project = getConfig().projects.find((item) => item.id === projectId)
  if (!project?.jira || syncs.get(projectId)?.busy) return
  const before = syncs.get(projectId)
  syncs.set(projectId, { ...before, busy: true })
  changed()
  try {
    await bringIn(project, factory)
    syncs.set(projectId, { at: new Date().toISOString() })
  } catch (error) {
    syncs.set(projectId, { at: before?.at, error: error.message })
    throw error
  } finally {
    changed()
  }
}
