// This computer: free memory and disk, what it is and whether its firewall is on, notifications, and Obsidian if it is installed.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { powershell, run } from './run.mjs'

// Each answer is kept for a while, because the page asks far more often than these change.
export const keep = (seconds, read) => {
  let at = 0
  let value
  return () => {
    if (Date.now() - at > seconds * 1000) [at, value] = [Date.now(), read()]
    return value
  }
}

/** The memory a Mac uses, in bytes, as Activity Monitor counts it: what programs hold (without what they let macOS drop), what is wired
 * and what is compressed. Null when `vm_stat` does not say. */
export const parseVmStat = (text) => {
  const count = (pattern) => Number(pattern.exec(text)?.[1])
  const pages = count(/^Anonymous pages:\s*(\d+)/m) - count(/^Pages purgeable:\s*(\d+)/m) + count(/^Pages wired down:\s*(\d+)/m) + count(/^Pages occupied by compressor:\s*(\d+)/m)
  return pages * count(/page size of (\d+) bytes/) || null
}

export const machine = keep(60, async () => {
  const disk = fs.statfsSync(os.homedir())
  let free = os.freemem() / os.totalmem()
  let used // only a Mac counts it. Elsewhere it is what is not free.
  if (process.platform === 'darwin') {
    // os.freemem ignores memory macOS can hand back at once, so it always looks almost full.
    const { stdout } = await run('memory_pressure', ['-Q']).catch(() => ({ stdout: '' }))
    const percent = stdout.match(/free percentage: (\d+)%/)?.[1]
    if (percent) free = Number(percent) / 100
    // That share leaves out most of what open programs hold, so it says what can be started and not what is used.
    used = parseVmStat(await output(run, 'vm_stat', []))
  }
  return {
    memory: { total: os.totalmem(), free: Math.round(os.totalmem() * free), used },
    disk: { total: disk.blocks * disk.bsize, free: disk.bavail * disk.bsize },
    // One Claude takes about 1 GB. Two are left for everything else on the computer.
    room: Math.max(0, Math.floor((os.totalmem() * free) / 1e9) - 2),
  }
})

// ---- what this computer is -----------------------------------------------------

// For the Health page. Only single fields are picked from what a system tells, because it also tells the serial number, ids and
// the computer's name, and those are never sent. Each part is null on its own where the system can't tell.
// Windows and Linux are read as their documentation says, and not yet tried on a real one.

/** The highest of some percents, at most 100. Null without any. */
export const busiest = (percents) => {
  const known = percents.filter(Number.isFinite)
  return known.length ? Math.min(100, Math.max(...known)) : null
}

export const NVIDIA = ['--query-gpu=name,utilization.gpu', '--format=csv,noheader,nounits']
/** Each card that `nvidia-smi` lists when asked for NVIDIA: its name, and how busy it is in percent, or NaN where it can't tell. */
export const parseNvidia = (text) =>
  text.split('\n').flatMap((line) => {
    const [, name, busy] = /^(.+),([^,]+)$/.exec(line.trim()) ?? []
    return name ? [{ name: name.trim(), busy: Number(busy) }] : []
  })

// What makers leave in these fields when they fill in nothing.
const NOTHING = /^(|unknown|default string|not applicable|not specified|system (product name|manufacturer)|to be filled by o\.?e\.?m\.?)$/i
const known = (text) => (typeof text === 'string' && !NOTHING.test(text.trim()) ? text.trim() : null)

// "Dell Inc." and "XPS 15". A model that starts with the maker's name already is not given it twice.
function product(maker, model) {
  const [who, what] = [known(maker), known(model)]
  return who && what && !what.toLowerCase().startsWith(who.split(' ')[0].toLowerCase()) ? `${who} ${what}` : (what ?? who)
}

const LIMIT = { timeout: 20_000 }
// What a program writes, also when it ends with an error. '' when it is not there.
const output = (call, program, args) => call(program, args, LIMIT).then(({ stdout }) => stdout, (error) => error.stdout ?? '')
const json = (text) => {
  try {
    return JSON.parse(text) ?? {}
  } catch {
    return {}
  }
}

async function macHealth({ call }) {
  const [wall, versions, ids, hardware, cards] = await Promise.all([
    output(call, '/usr/libexec/ApplicationFirewall/socketfilterfw', ['--getglobalstate']),
    output(call, 'sw_vers', []),
    output(call, 'sysctl', ['-n', 'machdep.cpu.brand_string', 'hw.model']),
    output(call, 'system_profiler', ['SPHardwareDataType', '-json']),
    output(call, 'ioreg', ['-r', '-d', '1', '-w', '0', '-c', 'IOAccelerator']),
  ])
  const version = (name) => new RegExp(`^${name}:\\s*(.+)`, 'm').exec(versions)?.[1].trim()
  const [chip, id] = ids.split('\n').map((text) => text.trim())
  const name = known(json(hardware).SPHardwareDataType?.[0]?.machine_name)
  return {
    // 1 lets signed programs in, 2 lets nothing in, and both are on.
    firewall: { 0: false, 1: true, 2: true }[/State = (\d)/.exec(wall)?.[1]] ?? null,
    model: name && id ? `${name} (${id})` : name || id || null,
    system: [version('ProductName'), version('ProductVersion')].filter(Boolean).join(' ') || null,
    chip: chip || null,
    graphics: [...cards.matchAll(/"model" = <?"([^"]+)"/g)].map(([, model]) => model),
  }
}

const ASK_WINDOWS = `
  $found = @{}
  try { $found.firewall = @(Get-NetFirewallProfile -PolicyStore ActiveStore -ErrorAction Stop | ForEach-Object { [string]$_.Enabled }) } catch {}
  try { $pc = Get-CimInstance Win32_ComputerSystem -ErrorAction Stop; $found.maker = $pc.Manufacturer; $found.model = $pc.Model } catch {}
  try { $found.graphics = @(Get-CimInstance Win32_VideoController -ErrorAction Stop | ForEach-Object { $_.Name }) } catch {}
  $found | ConvertTo-Json -Compress
`

async function windowsHealth({ ps }) {
  const found = json(await ps(ASK_WINDOWS, LIMIT).then(({ stdout }) => stdout, () => ''))
  const profiles = [found.firewall ?? []].flat()
  return {
    // On only when every profile is. Windows may refuse to say without administrator rights.
    firewall: profiles.includes('False') ? false : profiles.length && profiles.every((on) => on === 'True') ? true : null,
    model: product(found.maker, found.model),
    system: os.version() || null,
    graphics: [found.graphics ?? []].flat().map(known).filter(Boolean),
  }
}

// ufw's own file says whether it is on. Its service can be active while the firewall is off.
async function linuxFirewall({ env, call, read, exists }) {
  if (env.WSL_DISTRO_NAME) return null // Windows guards it
  const ufw = read('/etc/ufw/ufw.conf')
  if (/^ENABLED=yes\b/im.test(ufw)) return true
  if (!['/usr/sbin/firewalld', '/usr/bin/firewalld'].some((file) => exists(file))) return ufw ? false : null
  const state = (await output(call, 'systemctl', ['is-active', 'firewalld'])).trim()
  return state ? state === 'active' : null
}

async function linuxHealth(tools) {
  const { call, read } = tools
  const [firewall, cards] = await Promise.all([linuxFirewall(tools), output(call, 'nvidia-smi', NVIDIA)])
  return {
    firewall,
    model: product(read('/sys/class/dmi/id/sys_vendor'), read('/sys/class/dmi/id/product_name')),
    system: /^PRETTY_NAME=["']?(.*?)["']?$/m.exec(read('/etc/os-release'))?.[1] || null,
    // shortcut: only NVIDIA cards are named. Ask lspci if people with other cards miss theirs.
    graphics: parseNvidia(cards).map((card) => card.name),
  }
}

const HEALTH = { darwin: macHealth, win32: windowsHealth, linux: linuxHealth }

/** What this computer is. The tools are given in the tests, so that every system can be read on any of them. */
export async function readHealth({ platform = process.platform, env = process.env, call = run, ps = powershell, read = (file) => fs.readFileSync(file, 'utf8'), exists = fs.existsSync } = {}) {
  const soft = (file) => {
    try {
      return read(file)
    } catch {
      return ''
    }
  }
  const found = (await HEALTH[platform]?.({ env, call, ps, read: soft, exists })) ?? {}
  const cpus = os.cpus()
  let since = null
  try {
    since = new Date(Date.now() - os.uptime() * 1000).toISOString()
  } catch {}
  return {
    firewall: found.firewall ?? null,
    model: found.model ?? null,
    system: found.system ?? null,
    chip: found.chip ?? known(cpus[0]?.model),
    cores: cpus.length || null,
    graphics: found.graphics?.length ? [...new Set(found.graphics)] : null,
    since,
  }
}

/** For GET /api/health. */
export const health = keep(30, () => readHealth())

// ---- notifications and Obsidian ------------------------------------------------

// The title and text are always passed apart from the script, so they can't be run as one.
const NOTIFY = {
  darwin: (title, text) =>
    run('osascript', [...['on run argv', 'display notification (item 2 of argv) with title (item 1 of argv)', 'end run'].flatMap((line) => ['-e', line]), title, text]),
  linux: (title, text) => run('notify-send', ['--app-name=Orkovo', '--', title, text]),
  // Windows only shows notifications of apps it knows, so this one goes out under the name of PowerShell.
  win32: (title, text) =>
    powershell(`
      $from = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
      $toast = $from::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)
      $lines = $toast.GetElementsByTagName('text')
      $null = $lines.Item(0).AppendChild($toast.CreateTextNode($env:ORKOVO_TITLE))
      $null = $lines.Item(1).AppendChild($toast.CreateTextNode($env:ORKOVO_TEXT))
      $from::CreateToastNotifier('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe').Show([Windows.UI.Notifications.ToastNotification]::new($toast))
    `, { env: { ORKOVO_TITLE: title, ORKOVO_TEXT: text } }),
}
export function notify(title, text) {
  if (!process.env.ORKOVO_NO_BROWSER) NOTIFY[process.platform]?.(title, text).catch(() => {})
}

const OBSIDIAN = {
  darwin: 'Library/Application Support/obsidian/obsidian.json',
  win32: 'AppData/Roaming/obsidian/obsidian.json',
  linux: '.config/obsidian/obsidian.json',
}
export function obsidianVaults() {
  try {
    const { vaults } = JSON.parse(fs.readFileSync(path.join(os.homedir(), OBSIDIAN[process.platform]), 'utf8'))
    return Object.values(vaults).map((vault) => vault.path).filter((dir) => fs.existsSync(dir))
  } catch {
    return []
  }
}

// Folders in the vault, to choose from. Hidden ones hold Obsidian's own settings.
export function noteFolders(vault, inside = '', depth = 3) {
  if (!vault || !depth) return []
  try {
    return fs.readdirSync(path.join(vault, inside), { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .flatMap((entry) => [path.join(inside, entry.name), ...noteFolders(vault, path.join(inside, entry.name), depth - 1)])
      .slice(0, 300)
  } catch {
    return []
  }
}

// The project's folder in the vault, or '' when there is none. A link that leads out of the vault does not count.
export function notesFolder({ on, vault }, project) {
  if (!on || !vault || !project.notes) return ''
  try {
    const target = fs.realpathSync(path.join(vault, project.notes))
    return target.startsWith(fs.realpathSync(vault) + path.sep) ? target : ''
  } catch {
    return ''
  }
}

export function listNotes(folder) {
  if (!folder) return []
  return fs.readdirSync(folder)
    .filter((name) => name.endsWith('.md'))
    .map((name) => ({ name: name.slice(0, -3), updatedAt: fs.statSync(path.join(folder, name)).mtime.toISOString() }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 8)
}

export function savePlanNote(vault, project, task) {
  const safe = (text) => text.replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/^\.+/, '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Untitled'
  const folder = path.join(vault, 'Orkovo', safe(project.name))
  fs.mkdirSync(folder, { recursive: true })
  const target = path.join(folder, `${safe(task.title)} (${task.id}).md`)
  const tags = project.tags.map((tag) => `  - ${tag.replace(/[^\p{L}\p{N}]+/gu, '-')}`)
  const front = ['---', `project: ${JSON.stringify(project.name)}`, `created: ${new Date().toISOString().slice(0, 10)}`]
  if (tags.length) front.push('tags:', ...tags)
  const done = task.status === 'done' ? task.runs.filter((item) => item.summary).map((item) => `- **${item.title}**: ${item.summary}`) : []
  const report = done.length ? `\n## What was done\n\n${done.join('\n')}\n` : ''
  fs.writeFileSync(target, `${front.join('\n')}\n---\n\n${task.plan}\n${report}`)
  return target
}
