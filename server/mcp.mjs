// The live view's tools, the way AI programs ask for them: MCP over HTTP. Each run has an address of its own that nobody else knows.
const reply = (id, result) => JSON.stringify({ jsonrpc: '2.0', id, result })
const refuse = (id, code, message) => JSON.stringify({ jsonrpc: '2.0', id: id ?? null, error: { code, message } })

export async function answerMcp(request, response, { views, token, body }) {
  const json = (status, text = '') => {
    response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    response.end(text)
  }
  if (!views.knows(token)) return json(404, refuse(null, -32001, 'This step is over.'))
  if (request.method !== 'POST') return json(405)
  let id
  try {
    const message = await body()
    id = message.id
    const { method, params = {} } = message
    if (id === undefined) return json(202)
    if (method === 'initialize') return json(200, reply(id, { protocolVersion: params.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'orkovo-live', version: '1' } }))
    if (method === 'ping') return json(200, reply(id, {}))
    if (method === 'tools/list') return json(200, reply(id, { tools: views.tools(token) }))
    if (method !== 'tools/call') return json(200, refuse(id, -32601, `Orkovo does not know "${String(method).slice(0, 60)}".`))
    if (!request.headers.accept?.includes('text/event-stream')) return json(200, reply(id, await views.call(token, params.name, params.arguments)))
    // It can take minutes, when the person took over. A line now and then keeps the connection open.
    response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' })
    response.write(': working\n\n')
    const beat = setInterval(() => response.write(': working\n\n'), 15_000)
    const result = await views.call(token, params.name, params.arguments)
    clearInterval(beat)
    response.end(`event: message\ndata: ${reply(id, result)}\n\n`)
  } catch (error) {
    if (response.headersSent) response.end()
    else json(400, refuse(id, -32700, error.message))
  }
}
