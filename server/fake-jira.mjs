// A pretend Jira on this computer, for the tests: it signs people in and answers the way Atlassian's MCP server does.
import http from 'node:http'
import { createHash } from 'node:crypto'
import { once } from 'node:events'

export async function fakeJira({ issues, projects, sites }) {
  const jira = { issues, access: '', refresh: '', client: null, asked: [], renewed: 0, revoked: [], expire: () => (jira.access = 'other') }
  let asking // the sign-in page that is open
  let turn = 0
  const tokens = () => {
    turn++
    return { access_token: (jira.access = `access-${turn}`), refresh_token: (jira.refresh = `refresh-${turn}`), expires_in: 3600, token_type: 'Bearer' }
  }
  const tools = {
    atlassianUserInfo: () => ({ account_id: '1', email: 'sam@example.com', name: 'Sam Rivera' }),
    getAccessibleAtlassianResources: () => sites,
    executeRead: ({ inputs = {} }) => ({ values: projects.filter(({ name }) => name.toLowerCase().includes((inputs.query ?? '').toLowerCase())), isLast: true }),
    // Two at a time, so the next page has to be asked for as well.
    searchJiraIssuesUsingJql: ({ jql, nextPageToken = '0' }) => {
      const found = jira.issues.filter((issue) => jql.includes(`"${issue.key.split('-')[0]}"`))
      const from = Number(nextPageToken)
      return { issues: found.slice(from, from + 2), isLast: from + 2 >= found.length, ...(from + 2 < found.length && { nextPageToken: String(from + 2) }) }
    },
  }
  const server = http.createServer(async (request, response) => {
    let text = ''
    for await (const chunk of request) text += chunk
    const url = new URL(request.url, `http://${request.headers.host}`)
    const json = (status, value, headers = {}) => response.writeHead(status, { 'Content-Type': 'application/json', ...headers }).end(JSON.stringify(value))
    const form = new URLSearchParams(text)
    const at = (name) => `${url.origin}/${name}`
    switch (url.pathname) {
      case '/.well-known/oauth-protected-resource/v2/mcp':
        return json(200, { resource: at('v2/mcp'), authorization_servers: [at('people')], scopes_supported: ['read:me', 'offline_access', 'read:jira:agent-interface', 'search:jira:agent-interface', 'write:jira:agent-interface'] })
      case '/people/.well-known/oauth-authorization-server':
        return json(200, { authorization_endpoint: at('authorize'), token_endpoint: at('token'), registration_endpoint: at('register'), revocation_endpoint: at('revoke') })
      case '/register':
        jira.client = JSON.parse(text)
        return json(201, { client_id: 'orkovo-here', ...jira.client })
      case '/authorize': {
        // A person would press "Accept" here.
        asking = Object.fromEntries(url.searchParams)
        jira.scope = asking.scope
        const back = new URL(asking.redirect_uri)
        back.searchParams.set('state', asking.state)
        back.searchParams.set('code', 'code-1')
        return response.writeHead(302, { Location: back.href }).end()
      }
      case '/token': {
        if (form.get('client_id') !== 'orkovo-here') return json(401, { error: 'invalid_client' })
        if (form.get('grant_type') === 'refresh_token') {
          if (form.get('refresh_token') !== jira.refresh) return json(400, { error: 'invalid_grant' })
          jira.renewed++
          return json(200, tokens())
        }
        const right = form.get('code') === 'code-1' && createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url') === asking?.code_challenge
        return right ? json(200, tokens()) : json(400, { error: 'invalid_grant' })
      }
      case '/revoke':
        jira.revoked.push(form.get('token'))
        return json(200, {})
      case '/v2/mcp': {
        if (request.headers.authorization !== `Bearer ${jira.access}`) return json(401, {})
        const { id, method, params } = JSON.parse(text)
        if (method === 'initialize') return json(200, { jsonrpc: '2.0', id, result: { protocolVersion: params.protocolVersion } }, { 'Mcp-Session-Id': (jira.session = `session-${turn}`) })
        if (request.headers['mcp-session-id'] !== jira.session) return json(404, {})
        if (id === undefined) return response.writeHead(202).end()
        jira.asked.push(params)
        const result = { content: [{ type: 'text', text: JSON.stringify(tools[params.name](params.arguments)) }] }
        // As a stream, with a note before the answer.
        const events = [{ method: 'notifications/message' }, { id, result }].map((message) => `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', ...message })}\n\n`)
        return response.writeHead(200, { 'Content-Type': 'text/event-stream' }).end(events.join(''))
      }
      default:
        return json(404, {})
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return Object.assign(jira, { url: `http://127.0.0.1:${server.address().port}/v2/mcp`, stop: () => (server.closeAllConnections(), server.close()) })
}
