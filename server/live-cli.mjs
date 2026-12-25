// The live view's tools as a command, for an AI program that takes no tools for a single run: node live-cli.mjs <tool> '<json>'
// Without a tool it says which ones there are.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const [name, input = '{}'] = process.argv.slice(2)
async function ask(method, params) {
  const answer = await fetch(process.env.ORKOVO_LIVE, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
  const text = await answer.text()
  const { result, error } = JSON.parse(/^data: (.*)$/m.exec(text)?.[1] ?? text)
  if (error) throw new Error(error.message)
  return result
}
try {
  if (!process.env.ORKOVO_LIVE) throw new Error('This only works in a step that Orkovo runs.')
  if (!name) {
    for (const { name: tool, description, inputSchema } of (await ask('tools/list')).tools) console.log(`${tool}: ${description}\n  ${JSON.stringify(inputSchema)}\n`)
  } else {
    const { content, isError } = await ask('tools/call', { name, arguments: JSON.parse(input) })
    for (const part of content) {
      if (part.type === 'text') console.log(part.text)
      else {
        const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'orkovo-')), part.mimeType === 'image/png' ? 'picture.png' : 'picture.jpg')
        fs.writeFileSync(file, Buffer.from(part.data, 'base64'))
        console.log(`Picture: ${file}`)
      }
    }
    if (isError) process.exitCode = 1
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
