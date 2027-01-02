// Headless Chrome over its debugging pipe, as the app's own live view drives it (server/browser.mjs).
import { spawn } from 'node:child_process'

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

/** One Chrome with one page of `width` × `height`, and its own profile folder. */
export async function openChrome(profile, { width, height, scale = 1 }) {
  const child = spawn(CHROME, [
    '--headless=new', '--remote-debugging-pipe', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-sync', '--disable-background-networking', '--mute-audio', '--hide-scrollbars', '--use-mock-keychain',
    `--force-device-scale-factor=${scale}`, `--window-size=${width},${height}`, '--allow-file-access-from-files', 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] })
  const [, , , input, output] = child.stdio

  const waiting = new Map()
  const listeners = new Map()
  let number = 0
  let session
  let parts = [] // a picture comes in many pieces
  output.on('data', (chunk) => {
    let from = 0
    for (let end; (end = chunk.indexOf(0, from)) >= 0; from = end + 1) {
      const message = JSON.parse(Buffer.concat([...parts, chunk.subarray(from, end)]).toString())
      parts = []
      if (message.id) {
        const { resolve, reject, method } = waiting.get(message.id)
        waiting.delete(message.id)
        if (message.error) reject(new Error(`Chrome, ${method}: ${message.error.message}`))
        else resolve(message.result)
      } else listeners.get(message.method)?.(message.params)
    }
    if (from < chunk.length) parts.push(chunk.subarray(from))
  })
  const closed = new Promise((resolve) => child.on('close', resolve).on('error', resolve))
  closed.then(() => waiting.forEach(({ reject }) => reject(new Error('Chrome stopped.'))))
  input.on('error', () => {})

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    if (child.exitCode !== null) return reject(new Error('Chrome stopped.'))
    waiting.set(++number, { resolve, reject, method })
    input.write(`${JSON.stringify({ id: number, method, params, ...(session && { sessionId: session }) })}\0`)
  })

  const close = async () => {
    child.kill()
    const late = setTimeout(() => child.kill('SIGKILL'), 5000)
    await closed
    clearTimeout(late)
  }

  try {
    const { targetInfos } = await send('Target.getTargets')
    const page = targetInfos.find((target) => target.type === 'page')
    session = (await send('Target.attachToTarget', { targetId: page.targetId, flatten: true })).sessionId
    await send('Page.enable')
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false })
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] })
  } catch (error) {
    await close()
    throw error
  }

  return {
    send,
    on: (method, listener) => listeners.set(method, listener),
    async evaluate(expression) {
      const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
      return result.value
    },
    close,
  }
}
