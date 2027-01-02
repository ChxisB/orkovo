// Which entry of the scene's script answers a prompt. Both stand-ins use it.
//
// script.json in $PROMO_DEMO is a list of { chat: 'words in the message' } or { task: 'words in the task title' }, each with `do`.
// A task entry can name its step with `step: 'words in the prompt'`. With `once: true` it answers one run only, so that
// the next run of the same step gets the next entry.
import fs from 'node:fs'
import path from 'node:path'

export function entryFor(prompt) {
  const demo = process.env.PROMO_DEMO
  const title = /(?:^|\n)# Task\n(.*)/.exec(prompt)?.[1]
  const script = JSON.parse(fs.readFileSync(path.join(demo, 'script.json'), 'utf8'))
  const used = (index) => path.join(demo, `used-${index}`)
  const at = script.findIndex((one, index) => (title === undefined
    ? one.chat && prompt.includes(one.chat)
    : one.task && title.includes(one.task) && prompt.includes(one.step ?? '')) && !fs.existsSync(used(index)))
  const entry = script[at]
  if (!entry) {
    fs.appendFileSync(path.join(demo, 'stand-in.log'), `No answer in the script for: ${title ?? prompt.slice(0, 200)}\n`)
    process.exit(1)
  }
  if (entry.once) fs.writeFileSync(used(at), '')
  return entry
}
