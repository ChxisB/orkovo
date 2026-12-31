// The Git panel of a chat: how the folder stands, and commit, pull, push and a pull request.
import fs from 'node:fs'
import { behind, findProgram, openBrowser, run } from './run.mjs'
import { isRepo } from './project.mjs'

const LONG = 5 * 60_000
const GITHUB = /^(?:https:\/\/(?:[^/]*@)?github\.com\/|(?:ssh:\/\/)?git@github\.com[:/])([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/

// Nobody can answer a question that is asked in a terminal. The person's own sign-in and SSH settings stay as they are.
const options = (cwd, timeout) => ({ cwd, timeout, maxBuffer: 50e6, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1' } })

// What Git said when it failed: short, and without a sign-in that an address may hold.
function plain(error) {
  if (error.killed) return 'Git took too long and was stopped.'
  if (error.code === 'ENOENT') return 'Git was not found on this computer.'
  const said = error.stderr?.trim() || error.stdout?.trim() || error.message
  return said.replace(/\/\/[^/\s]*@/g, '//').split(/\r?\n/).filter((line) => line.trim() && !line.startsWith('hint:')).slice(-6).join('\n').slice(-400)
}

// By its full path, as Windows would look for a "git" in the project folder first.
async function git(dir, args, timeout = LONG) {
  try {
    return (await run(findProgram('git'), args, options(dir, timeout))).stdout
  } catch (error) {
    throw new Error(plain(error))
  }
}
const has = (dir, ref) => git(dir, ['rev-parse', '-q', '--verify', ref]).then(() => true, () => false)
const count = async (dir, ...refs) => Number(await git(dir, ['rev-list', '--count', ...refs, '--']))
// The commits of these that HEAD does not have. Without a commit yet, that is all of them.
const lacks = async (dir, ...refs) => count(dir, ...refs, ...((await has(dir, 'HEAD')) ? ['^HEAD'] : []))
// Without a time of its own it gets as long as every other Git command.
const fetchOrigin = (dir, timeout) => git(dir, ['fetch', 'origin'], timeout)

/** The branch the folder is on, and what origin has of it (`own`) and as its default branch (`main`). Each can be empty. */
async function where(dir) {
  const branch = (await git(dir, ['branch', '--show-current'])).trim()
  // shortcut: only the remote called origin, let the person choose when someone needs another
  const remote = (await git(dir, ['remote'])).split(/\r?\n/).includes('origin')
  const there = (name) => remote && name && has(dir, `refs/remotes/origin/${name}`)
  // origin/HEAD is often not set, or still names a branch that is gone.
  const head = (await git(dir, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']).catch(() => '')).trim().replace(/^origin\//, '')
  let main = ''
  for (const name of [head, 'main', 'master'])
    if (await there(name)) {
      main = name
      break
    }
  return { branch, remote, main, own: (await there(branch)) ? `origin/${branch}` : '' }
}

const howOf = (code) => (/U|AA|DD/.test(code) ? 'conflict' : code.includes('D') ? 'deleted' : /[?A]/.test(code) ? 'new' : 'changed')

// Every file of this folder that differs from the last commit. Without optional locks, or the folder watcher would fire.
async function filesOf(dir) {
  // Git names files from the top of the repository, which can be above this folder.
  const above = (await git(dir, ['rev-parse', '--show-prefix'])).replace(/\r?\n$/, '').length
  const rows = await git(dir, ['--no-optional-locks', 'status', '--porcelain', '-z', '-uall', '--no-renames', '--', '.'])
  return rows.split('\0').filter(Boolean).map((row) => ({ path: row.slice(3 + above), how: howOf(row.slice(0, 2)) }))
}

/** What the panel shows, or null when the folder is gone or has no Git. */
export async function gitState(dir) {
  // isRepo also looks further up, so it would find a repository above a folder that is gone.
  if (!fs.existsSync(dir) || !isRepo(dir)) return null
  const { branch, remote, main, own } = await where(dir)
  const born = await has(dir, 'HEAD')
  const theirs = [main && `origin/${main}`, own].filter(Boolean)
  const files = await filesOf(dir)
  const log = born ? await git(dir, ['log', '-10', '--no-show-signature', '--format=%s%x1f%cI']) : ''
  return {
    branch,
    main,
    remote,
    ahead: born && main ? await count(dir, 'HEAD', `^origin/${main}`) : 0,
    behind: born && theirs.length ? await lacks(dir, ...theirs) : 0,
    files: files.slice(0, 200),
    more: Math.max(0, files.length - 200),
    commits: log.split('\n').filter(Boolean).map((row) => {
      const [subject, at] = row.split('\x1f')
      return { subject, at }
    }),
  }
}

const noMerge = async (dir) => {
  if (await has(dir, 'MERGE_HEAD')) throw new Error('A merge is not finished. Finish or stop it first.')
}

// Brings a branch of origin into this one. What does not go by itself is undone.
async function merge(dir, ref) {
  // With autostash, unsaved work could come back with conflicts in it.
  const args = ['-c', 'merge.autoStash=false', 'merge']
  try {
    return await git(dir, [...args, '--ff-only', ref])
  } catch {}
  if ((await git(dir, ['status', '--porcelain', '-uno'])).trim()) throw new Error('Commit your changes first, then pull.')
  try {
    await git(dir, [...args, '--no-edit', ref])
  } catch (error) {
    if (!(await has(dir, 'MERGE_HEAD'))) throw error // Git did not start the merge
    const clashing = (await git(dir, ['diff', '--name-only', '--diff-filter=U', '-z'])).split('\0').filter(Boolean)
    await git(dir, ['merge', '--abort'])
    if (!clashing.length) throw error
    const more = clashing.length > 5 ? ` and ${clashing.length - 5} more` : ''
    throw new Error(`The pull has conflicts in ${clashing.slice(0, 5).join(', ')}${more}. Nothing was changed.`)
  }
}

// Sends the branch, never by force. Gives whether there was anything to send.
async function send(dir) {
  const { own } = await where(dir)
  if (own && (await lacks(dir, own))) throw new Error('The remote has commits that you do not have. Pull first.')
  if (!(await has(dir, 'HEAD'))) throw new Error('There is no commit to push yet.')
  if (own && !(await count(dir, 'HEAD', `^${own}`))) return false
  await git(dir, ['push', '-u', 'origin', 'HEAD'])
  return true
}

const ACTIONS = {
  // What opening the panel does, so it gives up on a slow remote early.
  async fetch(dir, _body, { quick }) {
    if ((await where(dir)).remote) await fetchOrigin(dir, quick)
    return { said: '' }
  },

  async commit(dir, { message }) {
    const text = typeof message === 'string' ? message.trim() : ''
    if (!text) throw new Error('Write a message for the commit.')
    if (text.length > 5000) throw new Error('That message is too long.')
    await noMerge(dir)
    const files = await filesOf(dir)
    if (!files.length) throw new Error('There is nothing to commit.')
    if (files.some((file) => file.how === 'conflict')) throw new Error('A file is in conflict. Solve that first.')
    await git(dir, ['add', '-A', '--', '.'])
    await git(dir, ['commit', '-m', text, '--', '.'])
    return { said: 'Committed.' }
  },

  async pull(dir) {
    await fetchOrigin(dir)
    const { main, own } = await where(dir)
    // Right before the merges: only a merge that starts here may be stopped here, never the person's own.
    await noMerge(dir)
    const head = async () => ((await has(dir, 'HEAD')) ? (await git(dir, ['rev-parse', 'HEAD'])).trim() : '')
    const before = await head()
    let pulled = 0
    let ownToo = false
    try {
      for (const ref of new Set([own, main && `origin/${main}`].filter(Boolean))) {
        const news = await lacks(dir, ref)
        if (!news) continue
        await merge(dir, ref)
        pulled += news
        ownToo ||= ref === own
      }
    } catch (error) {
      // The branch's own commits may be in already when main's can't come. A pull that fails changes nothing.
      if (before && (await head()) !== before) await git(dir, ['reset', '--keep', before])
      throw error
    }
    return { said: pulled ? `Pulled ${pulled} ${pulled === 1 ? 'commit' : 'commits'}${ownToo ? '' : ` from ${main}`}.` : 'Already up to date.' }
  },

  async push(dir) {
    await fetchOrigin(dir)
    return { said: (await send(dir)) ? 'Pushed.' : 'Nothing to push.' }
  },

  async pr(dir, _body, { gh, open }) {
    await fetchOrigin(dir)
    const { branch, main } = await where(dir)
    if (!main) throw new Error('Orkovo could not tell which is the default branch of the remote.')
    if (branch === main) throw new Error(`You are on ${main}. A pull request needs a branch of its own.`)
    if (!(await has(dir, 'HEAD')) || !(await count(dir, 'HEAD', `^origin/${main}`))) throw new Error(`There is no commit here that ${main} does not have.`)
    await send(dir)
    const subjects = (await git(dir, ['log', '--reverse', '--no-merges', '--no-show-signature', '--format=%s', `origin/${main}..HEAD`, '--'])).split('\n').filter(Boolean)
    // Cut, as a command line on Windows can't be longer than 32,767 letters.
    const title = (subjects[0] ?? branch).slice(0, 250)
    const body = subjects.map((subject) => `- ${subject}`).join('\n').slice(0, 20_000)
    const address = (text) => String(text).match(/https:\/\/[^\s'"]+\/pull\/\d+/)?.[0]
    try {
      const [program, ...first] = behind(gh ?? findProgram('gh'))
      const { stdout } = await run(program, [...first, 'pr', 'create', '--base', main, '--head', branch, '--title', title, '--body', body], options(dir, LONG))
      return { said: 'Pull request opened.', url: address(stdout) }
    } catch (error) {
      const known = /already exists/.test(error.stderr) && address(error.stderr)
      if (known) return { said: 'There is a pull request already.', url: known }
    }
    // Only the owner and the name are taken from the remote's address, as it can hold a password.
    const [, owner, name] = (await git(dir, ['config', '--get', 'remote.origin.url'])).trim().match(GITHUB) ?? []
    if (!owner) throw new Error('Orkovo could not open the pull request. Your branch is pushed, so open it on the website of your remote.')
    const encoded = (ref) => ref.split('/').map(encodeURIComponent).join('/')
    const lines = subjects.slice(0, 200).map((subject) => `- ${subject}`)
    const page = () => `https://github.com/${owner}/${name}/compare/${encoded(main)}...${encoded(branch)}?${new URLSearchParams({ quick_pull: 1, title: title.slice(0, 150), body: lines.join('\n') })}`
    // shortcut: Windows opens no address much over 2,000 letters, so a long list of commits is cut
    while (lines.length && page().length > 2000) lines.pop()
    const url = page()
    open(url)
    return { said: 'Finish the pull request in your browser.', url }
  },
}

/** Does one thing in the Git panel. Gives how the folder stands then, what to say, and the address of a pull request. */
export async function gitDo(dir, what, body = {}, { gh, open = openBrowser, quick = 30_000 } = {}) {
  if (!Object.hasOwn(ACTIONS, what)) throw new Error('Orkovo does not know this Git action.')
  if (!fs.existsSync(dir) || !isRepo(dir)) throw new Error('This folder has no Git, or it is gone.')
  const { branch, remote } = await where(dir)
  if (what !== 'fetch' && !branch) throw new Error('This folder is on no branch. Switch to a branch first.')
  if (['pull', 'push', 'pr'].includes(what) && !remote) throw new Error('This folder has no remote called origin.')
  const done = await ACTIONS[what](dir, body, { gh, open, quick })
  return { git: await gitState(dir), ...done }
}
