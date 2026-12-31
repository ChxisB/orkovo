// Reads what a project folder already says about itself. Nothing is copied or changed.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { SPACES, claudeAccounts, claudeDir } from './home.mjs'
import { powershell, run } from './run.mjs'
import { aboutChat } from './transcript.mjs'

export const git = async (cwd, ...args) => (await run('git', ['-C', cwd, ...args], { maxBuffer: 50e6 })).stdout.trim()

const read = (target) => {
  try {
    return fs.readFileSync(target, 'utf8')
  } catch {
    return ''
  }
}
const list = (dir) => {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
}

// Without Git: everything but hidden things and packages, and not without end.
export function walk(dir, most = 20_000) {
  const found = []
  const left = ['']
  for (let at = 0; at < left.length && found.length < most; at++) {
    for (const entry of list(path.join(dir, left[at]))) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
      const name = left[at] ? `${left[at]}/${entry.name}` : entry.name
      if (entry.isDirectory()) left.push(name)
      else found.push(name)
    }
  }
  return found
}
/** Files of a project whose path holds these letters, to name one in a message. */
export async function projectFiles(dir, query) {
  const known = isRepo(dir) && (await git(dir, 'ls-files', '--cached', '--others', '--exclude-standard', '-z').catch(() => null))
  const all = typeof known === 'string' ? known.split('\0').filter(Boolean) : walk(dir)
  const wanted = String(query ?? '').toLowerCase()
  return { files: all.filter((name) => name.toLowerCase().includes(wanted)).slice(0, 50) }
}

/** The folder of the repository that a folder is in, or empty. */
export function repoRoot(dir) {
  for (let at = dir; ; at = path.dirname(at)) {
    if (fs.existsSync(path.join(at, '.git'))) return at
    if (at === path.dirname(at)) return ''
  }
}
export const isRepo = (dir) => Boolean(repoRoot(dir))

const STACK = {
  'pubspec.yaml': 'Flutter', 'pyproject.toml': 'Python', 'requirements.txt': 'Python', 'go.mod': 'Go', 'Cargo.toml': 'Rust',
  Gemfile: 'Ruby', 'composer.json': 'PHP', 'Package.swift': 'Swift', 'pom.xml': 'Java', 'build.gradle': 'Java', 'deno.json': 'Deno',
  'main.tf': 'Terraform', Dockerfile: 'Docker', 'docker-compose.yml': 'Docker', 'turbo.json': 'Turborepo',
}
const PACKAGES = { next: 'Next.js', react: 'React', vue: 'Vue', svelte: 'Svelte', expo: 'Expo', express: 'Express', elysia: 'Elysia', typescript: 'TypeScript' }

function stackOf(dir) {
  const names = new Set(list(dir).map((entry) => entry.name))
  const found = Object.entries(STACK).filter(([name]) => names.has(name)).map(([, label]) => label)
  if (names.has('package.json')) {
    try {
      const pack = JSON.parse(read(path.join(dir, 'package.json')))
      const all = { ...pack.dependencies, ...pack.devDependencies }
      const known = Object.entries(PACKAGES).filter(([name]) => name in all).map(([, label]) => label)
      found.push(...(known.length ? known : ['Node.js']))
    } catch {
      found.push('Node.js')
    }
  }
  return [...new Set(found)]
}

// The first real sentence of the README: not a heading, badge, quote, list or HTML.
export function describeReadme(text) {
  const paragraph = text
    .replace(/<!--[\s\S]*?-->|```[\s\S]*?```/g, '')
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .find((part) => part && !/^(#|!\[|\[!|<|>|---|\||[-*] |={3,})/.test(part))
  return (paragraph ?? '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '').replace(/\s+/g, ' ').slice(0, 280)
}

const frontmatterName = (text) => text.match(/^---\n[\s\S]*?^name:\s*["']?([^"'\n]+)/m)?.[1].trim()

export function agentsIn(dir) {
  return list(dir)
    .filter((entry) => entry.name.endsWith('.md'))
    .map((entry) => frontmatterName(read(path.join(dir, entry.name))) || entry.name.slice(0, -3))
}
export const userAgents = (account) => agentsIn(path.join(claudeDir(account), 'agents'))

// The description at the top of a SKILL.md: on one line, or over the indented lines below it.
function frontmatterAbout(text) {
  const top = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? ''
  const [, first = '', rest = ''] = top.match(/^description:[ \t]*(.*)((?:\r?\n[ \t]+.*)*)/m) ?? []
  return `${first.trim().replace(/^[>|][-+]?$/, '')} ${rest}`.replace(/\s+/g, ' ').trim().replace(/^(["'])(.*)\1$/, '$2').slice(0, 300)
}

/** The skills in a folder of them: each is a folder with a SKILL.md, and goes by the name of its folder. */
export function skillsIn(dir) {
  return list(dir)
    .map(({ name }) => ({ name, file: path.join(dir, name, 'SKILL.md') }))
    .filter(({ file }) => fs.existsSync(file))
    .map(({ name, file }) => ({ name, about: frontmatterAbout(read(file)), file }))
}

const MARKDOWN = [
  ['Instructions', '.', /^(CLAUDE|AGENTS)(\.local)?\.md$/],
  ['Instructions', '.claude', /^CLAUDE\.md$/],
  ['Instructions', '.claude/rules', /\.md$/],
  ['Readme', '.', /^readme\.md$/i],
  ['Plan', 'docs/plans', /\.md$/],
  ['Plan', 'plans', /\.md$/],
  ['Plan', '.claude/plans', /\.md$/],
  ['Docs', 'docs', /\.md$/],
  ['Agent', '.claude/agents', /\.md$/],
  ['Command', '.claude/commands', /\.md$/],
]

export function contextFiles(dir) {
  const files = MARKDOWN.flatMap(([kind, folder, pattern]) =>
    list(path.join(dir, folder))
      .filter((entry) => entry.isFile() && pattern.test(entry.name))
      .map((entry) => ({ kind, name: entry.name, path: path.join(folder, entry.name) })),
  )
  for (const entry of list(path.join(dir, '.claude/skills')))
    if (fs.existsSync(path.join(dir, '.claude/skills', entry.name, 'SKILL.md')))
      files.push({ kind: 'Skill', name: entry.name, path: path.join('.claude/skills', entry.name, 'SKILL.md') })
  return files.map((item) => ({ ...item, updatedAt: fs.statSync(path.join(dir, item.path)).mtime.toISOString() }))
}

// Only files the page itself lists can be read, so a request can't reach the rest of the disk.
export function readContextFile(dir, wanted) {
  const item = contextFiles(dir).find((entry) => entry.path === wanted)
  if (!item) throw new Error('That file is not part of this project’s context.')
  return read(path.join(dir, item.path))
}

export const sessionsFolder = (dir, account) => path.join(claudeDir(account), 'projects', dir.replace(/[^a-zA-Z0-9]/g, '-'))

// The copy keeps the time of what it is a copy of, so the newest one is still the one that was written to last.
// A millisecond earlier, as Windows can round a time up and the copy must never look newer.
function copy(source, target) {
  const { atimeMs, mtimeMs } = fs.statSync(source)
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 })
  fs.copyFileSync(source, target)
  fs.utimesSync(target, atimeMs / 1000, (mtimeMs - 1) / 1000)
}
const chatIn = (account, dir, id) => path.join(sessionsFolder(dir, account), `${id}.jsonl`)
// A chat is only ever added to. So one that is how another one begins has nothing that the other one lacks.
function begins(part, whole) {
  const start = fs.readFileSync(part)
  return fs.readFileSync(whole).subarray(0, start.length).equals(start)
}

const realPath = (dir) => {
  try {
    return fs.realpathSync(dir)
  } catch {
    return dir // gone
  }
}
/** Whether the chat that ran in this folder is still saved, with any account. Claude Code deletes old ones. */
export const hasChat = (id, dir) => [dir, realPath(dir)].some((at) => claudeAccounts().some((account) => fs.existsSync(path.join(sessionsFolder(at, account), `${id}.jsonl`))))

/** Claude Code only goes on with a chat that is in the folder of the account it runs with. So when a project changes accounts, its chat comes along. */
export function bringChat(id, dir, account) {
  const target = chatIn(account, dir, id)
  const [newest] = claudeAccounts().map((from) => chatIn(from, dir, id)).filter((source) => fs.existsSync(source)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
  if (!newest || newest === target) return
  // One that went on by itself here is kept beside it. Its name does not end in .jsonl, so it is not taken for a chat.
  if (fs.existsSync(target) && !begins(target, newest)) {
    let kept = `${target}.old`
    for (let next = 2; fs.existsSync(kept); next++) kept = `${target}.${next}.old`
    fs.renameSync(target, kept)
  }
  copy(newest, target)
}

/** Gives another account the chat too, as it is in `from`. One that went on by itself there is left alone. */
export function passChat(id, dir, from, to) {
  const [source, target] = [chatIn(from, dir, id), chatIn(to, dir, id)]
  if (source === target || !fs.existsSync(source) || (fs.existsSync(target) && !begins(target, source))) return
  copy(source, target)
}

// Claude keeps what it remembers of a folder by the Git repository that it is in, and for a worktree by the main checkout.
function memoryRoot(dir) {
  for (let at = dir; at !== path.dirname(at); at = path.dirname(at)) {
    const dot = path.join(at, '.git')
    const found = fs.statSync(dot, { throwIfNoEntry: false })
    if (!found) continue
    if (found.isDirectory()) return at
    // In a worktree this is a file. It says where the worktree's part of the repository is, and that says where the rest is.
    try {
      const own = path.resolve(at, read(dot).match(/^gitdir: (.+)$/m)[1].trim())
      const common = path.resolve(own, fs.readFileSync(path.join(own, 'commondir'), 'utf8').trim())
      return path.basename(common) === '.git' ? path.dirname(common) : at
    } catch {
      return at // a submodule has a repository of its own
    }
  }
  return dir
}

// MEMORY.md is the list of what is remembered. A line is told apart by the file it points to, so one that was worded anew
// is not listed twice.
const entry = (line) => line.match(/^\s*[-*] \[.*?\]\(([^)]+)\)/)?.[1] ?? line.trim()
function addLines(source, target) {
  const mine = read(target)
  const known = new Set(mine.split('\n').map(entry))
  const more = read(source).split('\n').filter((line) => line.trim() && !known.has(entry(line)))
  if (more.length) fs.appendFileSync(target, `${mine && !mine.endsWith('\n') ? '\n' : ''}${more.join('\n')}\n`)
}

// Links are left out on both ends, so nothing outside these two folders is read or written.
function merge(from, to) {
  const at = (target) => fs.lstatSync(target, { throwIfNoEntry: false })
  if (!at(from)?.isDirectory() || at(to)?.isDirectory() === false) return
  fs.mkdirSync(to, { recursive: true, mode: 0o700 })
  for (const found of list(from)) {
    const [source, target] = [path.join(from, found.name), path.join(to, found.name)]
    if (found.isDirectory()) merge(source, target)
    if (!found.isFile()) continue
    const mine = at(target)
    if (mine && !mine.isFile()) continue
    if (mine && found.name === 'MEMORY.md') addLines(source, target)
    else if (!mine || fs.statSync(source).mtimeMs > mine.mtimeMs) copy(source, target)
  }
}

/** Brings what the other accounts remember of a folder to this one. Of each file the newest stays, and nothing is deleted. */
export function bringMemory(dir, account) {
  const root = memoryRoot(dir)
  const at = (from) => path.join(sessionsFolder(root, from), 'memory')
  for (const from of claudeAccounts()) if (at(from) !== at(account)) merge(at(from), at(account))
}

function recentSessions(dir) {
  const seen = new Set()
  return claudeAccounts()
    .flatMap((account) => list(sessionsFolder(dir, account)).map((entry) => path.join(sessionsFolder(dir, account), entry.name)))
    .filter((target) => target.endsWith('.jsonl'))
    .map((target) => {
      const { mtime, size } = fs.statSync(target)
      return { id: path.basename(target, '.jsonl'), target, size, updatedAt: mtime.toISOString() }
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .filter(({ id }) => !seen.has(id) && seen.add(id))
    .slice(0, 8)
    .map(({ target, size, ...session }) => ({ ...session, title: aboutChat(target, size).title }))
}

async function gitInfo(dir) {
  if (!isRepo(dir)) return null
  const [branch, status, last, trees] = await Promise.all([
    git(dir, 'branch', '--show-current').catch(() => ''),
    // Without its optional locks, so Git does not write its index. The watcher would see that, and the page would read the folder again.
    git(dir, '--no-optional-locks', 'status', '--porcelain').catch(() => ''),
    git(dir, 'log', '-1', '--format=%s%x1f%cI').catch(() => ''),
    git(dir, 'worktree', 'list', '--porcelain').catch(() => ''),
  ])
  const [subject, when] = last.split('\x1f')
  return {
    branch: branch || 'no branch',
    changed: status ? status.split('\n').length : 0,
    lastCommit: subject ? { subject, when } : null,
    worktrees: trees.split('\n\n').slice(1).map((block) => ({
      path: block.match(/^worktree (.*)$/m)?.[1],
      branch: block.match(/^branch refs\/heads\/(.*)$/m)?.[1] ?? '',
    })),
  }
}

/** The folders in this one, to choose projects from. The folder itself is one too when it has a Git of its own. */
export function foldersIn(dir) {
  const about = (at) => ({ path: at, name: path.basename(at), about: [...(fs.existsSync(path.join(at, '.git')) ? ['Git'] : []), ...stackOf(at)].join(', ') })
  const inside = list(dir).filter((entry) => entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules').map((entry) => about(path.join(dir, entry.name)))
  return [...(fs.existsSync(path.join(dir, '.git')) ? [about(dir)] : []), ...inside.sort((a, b) => a.name.localeCompare(b.name))]
}

export async function projectContext(dir) {
  if (!fs.existsSync(dir)) return { missing: true }
  const files = contextFiles(dir)
  const readme = files.find((item) => item.kind === 'Readme')
  let description = readme ? describeReadme(read(path.join(dir, readme.path))) : ''
  if (!description)
    try {
      description = JSON.parse(read(path.join(dir, 'package.json'))).description ?? ''
    } catch {}
  return {
    description,
    stack: stackOf(dir),
    git: await gitInfo(dir),
    files,
    agents: agentsIn(path.join(dir, '.claude/agents')),
    readAt: new Date().toISOString(),
    sessions: recentSessions(dir),
  }
}

// Folders Claude has already been used in, offered when adding a project.
export function knownFolders(added) {
  const known = [os.homedir(), ...SPACES.map(claudeDir)].flatMap((dir) => {
    try {
      return Object.keys(JSON.parse(read(path.join(dir, '.claude.json'))).projects ?? {})
    } catch {
      return []
    }
  })
  return [...new Set(known)]
    .map((dir) => path.resolve(dir)) // on Windows, Claude writes them with /
    .filter((dir) => dir !== os.homedir() && !added.includes(dir) && !/^(\/private)?\/(tmp|var)\/|\\AppData\\Local\\Temp\\|[\\/]worktrees[\\/]/.test(dir) && fs.existsSync(dir))
    .map((dir) => ({ path: dir, name: path.basename(dir) }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

// Each gives the chosen folder, or '' when the person pressed Cancel.
const PICK = {
  darwin: () =>
    run('osascript', ['-e', 'activate', '-e', 'POSIX path of (choose folder with prompt "Choose a folder")']).catch((error) => {
      if (/-128/.test(error.stderr)) return { stdout: '' }
      throw error
    }),
  // GNOME and most others have zenity, KDE has kdialog. Both end with code 1 on Cancel.
  async linux() {
    if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) throw new Error('There is no screen.')
    const cancelled = (error) => {
      if (error.code === 1) return { stdout: '' }
      throw error
    }
    return run('zenity', ['--file-selection', '--directory', '--title=Choose a folder'])
      .catch((error) => (error.code === 'ENOENT' ? run('kdialog', ['--getexistingdirectory', os.homedir()]) : Promise.reject(error)))
      .catch(cancelled)
  },
  // Not with windowsHide, because that would hide the folder window too.
  win32: () =>
    powershell(`
      [Console]::OutputEncoding = [Text.Encoding]::UTF8
      Add-Type -AssemblyName System.Windows.Forms
      $front = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true }
      $window = New-Object System.Windows.Forms.FolderBrowserDialog -Property @{ Description = 'Choose a folder' }
      if ($window.ShowDialog($front) -eq 'OK') { $window.SelectedPath }
    `, { args: ['-STA', '-WindowStyle', 'Hidden'], windowsHide: false }),
}
export async function pickFolder() {
  try {
    return (await PICK[process.platform]()).stdout.trim().replace(/(?<=[^:])[\\/]$/, '')
  } catch {
    throw new Error('The folder window could not be opened. Paste the folder’s path instead.')
  }
}

// https://, ssh:// or user@host:path, and nothing else that Git takes, such as a helper that runs a program.
// No password or token: Git would save it in the project, where an AI can read it.
const ADDRESS = /^(?:(?:https|ssh):\/\/(?:\w[^\s:@/]*@)?\w[\w.-]*(?::\d+)?\/|\w[\w.-]*@\w[\w.-]*:)\S*[^\s/]\/*$/
// A token in place of the user name: the start GitHub, GitLab or Bitbucket give one, 40 hex digits, or longer than a name gets.
// shortcut: a shorter token with no such start gets through, add its start here when one turns up.
const TOKEN = /^(?:\w+:\/\/)?(?:(?:gh[pousr]_|github_pat_|gl(?:pat|dt|cbt|oas)-|ATBB)[^@/:]*|[\da-f]{40}|[^%@/:]{51}[^@/:]*)@/

/** Clones a repository into a new folder, with the person's own Git settings and sign-in. */
// shortcut: no progress and no Stop button, add them when someone needs longer than 10 minutes.
export async function cloneProject(address, target) {
  if (!ADDRESS.test(address) || TOKEN.test(address)) throw new Error('Type a Git address such as https://github.com/owner/name.git or git@github.com:owner/name.git. Leave a password or token out of it.')
  // Made here, so it is safe to remove when the clone fails. One that was there is never removed.
  try {
    fs.mkdirSync(target)
  } catch (error) {
    throw new Error(error.code === 'EEXIST' ? `The folder ${target} is already there. Choose another one, or add it with From a folder.` : `The folder ${target} could not be made.`)
  }
  try {
    await run('git', ['clone', '--quiet', '--', address, target], { timeout: 10 * 60_000, env: { ...process.env, GIT_ALLOW_PROTOCOL: 'https:ssh', GIT_TERMINAL_PROMPT: '0' } })
  } catch (error) {
    await fs.promises.rm(target, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }).catch(() => {})
    if (error.code === 'ENOENT') throw new Error('Git is not installed on this computer.')
    if (error.killed) throw new Error('Cloning took longer than 10 minutes. Clone it in a terminal and add the folder.')
    // Not a warning from Git or SSH, whose lines of one can start with ** alone, nor a frame around the reason: GitLab's is "remote:" and rows of =.
    const said = error.stderr.split('\n').map((text) => text.replace(/^remote:/i, '').trim()).find((text) => /\p{L}/u.test(text) && !/^(warning|\*\*)/i.test(text))
    throw new Error(`It could not be cloned. Check the address, and that Git on this computer is signed in to that site.${said ? ` Git says: ${said}` : ''}`)
  }
  return target
}

const RELEVANT = /^(CLAUDE|AGENTS|readme)[^/]*\.md$|^package\.json$|^\.claude\/|^(docs|plans)\/|^\.git\/(HEAD|index|refs\/heads\/)/i
// Linux cannot watch a whole tree at once: Node would watch every folder in it, node_modules too. There, only these are watched.
// shortcut: one of these that is made later is only watched after Orkovo starts again.
const FLAT = ['.', '.claude', '.git']
const DEEP = ['.claude/agents', '.claude/commands', '.claude/plans', '.claude/rules', '.claude/skills', '.git/refs/heads', 'docs', 'plans']
export function watchProject(dir, changed, linux = process.platform === 'linux') {
  const watch = (place, recursive) => {
    try {
      return fs.watch(path.join(dir, place), { recursive }, (_event, name) => name && RELEVANT.test(path.join(place, name).replaceAll('\\', '/')) && changed()).on('error', () => {})
    } catch {
      return null
    }
  }
  const watchers = linux ? [...FLAT.map((place) => watch(place, false)), ...DEEP.map((place) => watch(place, true))] : [watch('.', true)]
  return { close: () => watchers.forEach((watcher) => watcher?.close()) }
}
