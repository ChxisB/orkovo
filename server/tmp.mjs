// The temporary folder of each task: what an AI clones or downloads only to look something up. The factory deletes it
// when the task is over.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { HOME } from './home.mjs'
import { run } from './run.mjs'

const TMP = path.join(HOME, 'tmp')
// The project comes first, as fences() closes folders by project.
export const tmpDir = (task) => path.join(TMP, task.projectId, task.id)

const within = (dir) => {
  try {
    return fs.readdirSync(dir).map((name) => path.join(dir, name))
  } catch {
    return [] // not there, not a folder, or being deleted right now
  }
}
/** The folders of tasks that are there now. */
export const tmpDirs = () => within(TMP).flatMap(within)

// Only a repository on a public site. So no address can carry a sign-in, reach this computer or be read as an option.
const PUBLIC = /^https:\/\/((?:github\.com|gitlab\.com|bitbucket\.org|codeberg\.org)(?:\/\w[\w.-]*){2,6})\/?$/

/** Makes a shallow clone in `dir` and gives its path. Git runs outside every fence here, so it gets as little as it can. */
export async function cloneInto(dir, input) {
  const address = String(input)
  const [, at] = PUBLIC.exec(address) ?? []
  if (!at) throw new Error('Only a public repository on github.com, gitlab.com, bitbucket.org or codeberg.org can be cloned, such as https://github.com/owner/name.')
  // The site and each part of the path, with a + that none of them can hold, so no two addresses share a folder.
  const target = path.join(dir, at.replace(/\.git$/, '').replaceAll('/', '+'))
  if (fs.existsSync(target)) return target
  // Under another name until it is whole, so one that still runs never counts as done.
  const part = fs.mkdtempSync(path.join(dir, '.part-'))
  // shortcut: four public sites and no limit on size but the time, ask the person for another site as mayUse in live.mjs does when someone needs it
  try {
    await run('git', ['-c', 'credential.helper=', '-c', 'core.symlinks=false', '-c', `core.hooksPath=${os.devNull}`, 'clone', '--quiet', '--depth', '1', '--', address, part], {
      timeout: 5 * 60_000,
      // Its own HOME keeps the person's .netrc and Git settings out of it. Git for Windows knows /dev/null, and not Node's name for it.
      env: { ...process.env, HOME: dir, USERPROFILE: dir, GIT_CONFIG_GLOBAL: '/dev/null', GIT_ALLOW_PROTOCOL: 'https', GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '', GIT_LFS_SKIP_SMUDGE: '1' },
    })
    // shortcut: one try, add more if a virus scanner on Windows holds the new files and refuses it
    await fs.promises.rename(part, target)
  } catch {
    // Another call for the same address may have finished first.
    if (!fs.existsSync(target)) throw new Error(`${address} could not be cloned. It may be private, gone or too big.`)
  } finally {
    await fs.promises.rm(part, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }).catch(() => {})
  }
  return target
}
