// Starts Orkovo when the person logs in. Two files do that:
// - the login file, in the place where macOS, Linux or Windows looks. It being there is the setting: there means on.
// - the script in Orkovo's own folder, which it runs. Written again at every start, because an update moves the plugin.
// Claude Code keeps the folder of a plugin for some days after it was updated or removed, with a file .orphaned_at in it.
// So the script takes a folder without that file: this one, or the new version next to it. With none left, it removes both files.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { HOME, makeHome } from './home.mjs'

const LABEL = 'com.orkovo.dashboard'
const xml = (text) => text.replace(/[&<>]/g, (sign) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[sign])
const quote = (text) => `'${text.replaceAll("'", "'\\''")}'`
const about = 'Starts Orkovo when you log in. Orkovo writes this file. Switch it off in Orkovo, under Settings.'

/** Whether Claude Code installed this copy. Its folder then has a folder for each version of Orkovo next to it, and nothing else. */
export const isInstalled = (plugin = path.dirname(import.meta.dirname)) => /[\\/]plugins[\\/]cache[\\/]/.test(plugin)

/** Both files, as { path, text }, or null where Orkovo cannot do this. The tests ask for other systems than their own. */
export function loginFiles({
  platform = process.platform, home = os.homedir(), env = process.env, shell = os.userInfo().shell ?? '',
  data = HOME, plugin = path.dirname(import.meta.dirname), node = process.execPath,
} = {}) {
  if (platform === 'win32') {
    const { join, dirname } = path.win32
    const login = join(env.APPDATA ?? join(home, 'AppData/Roaming'), 'Microsoft/Windows/Start Menu/Programs/Startup/Orkovo.cmd')
    const script = join(data, 'Orkovo.cmd')
    const say = (text) => text.replaceAll('%', '%%')
    // 65001 is UTF-8, for a name with an accent in the path.
    const batch = (...lines) => ['@echo off', `rem ${about}`, 'chcp 65001 >nul', ...lines, ''].join('\r\n')
    return {
      login: { path: login, text: batch(`if exist "${say(script)}" "${say(script)}"`) },
      script: {
        path: script,
        text: batch(
          'set "ORKOVO_PLUGIN="',
          `for /d %%p in ("${say(plugin)}"${isInstalled(plugin) ? ` "${say(join(dirname(plugin), '*'))}"` : ''}) do if not defined ORKOVO_PLUGIN if exist "%%~p\\server\\start.mjs" if not exist "%%~p\\.orphaned_at" set "ORKOVO_PLUGIN=%%~p"`,
          `if not defined ORKOVO_PLUGIN (del "${say(login)}" & del "%~f0" & exit /b)`,
          ...(env.ORKOVO_HOME ? [`set "ORKOVO_HOME=${say(data)}"`] : []),
          `set "ORKOVO_NODE=${say(node)}"`,
          'if not exist "%ORKOVO_NODE%" set "ORKOVO_NODE=node"',
          `cd /d "${say(data)}"`,
          '"%ORKOVO_NODE%" "%ORKOVO_PLUGIN%\\server\\start.mjs" > login.log 2>&1 & exit /b', // ends here, because cmd reads on in a file that Orkovo has just written again
        ),
      },
    }
  }

  const { join, dirname } = path.posix
  const script = join(data, 'Orkovo') // macOS shows this name under Login Items
  let login
  if (platform === 'darwin')
    login = {
      path: join(home, 'Library/LaunchAgents', `${LABEL}.plist`),
      // Interactive: without it macOS slows down everything that Orkovo starts, Claude too.
      text: `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key><array><string>${xml(script)}</string></array>
  <key>RunAtLoad</key><true/>
  <key>ProcessType</key><string>Interactive</string>
</dict>
</plist>
`,
    }
  // Linux inside Windows (WSL) has no login of its own.
  else if (platform === 'linux' && !env.WSL_DISTRO_NAME)
    login = {
      path: join(env.XDG_CONFIG_HOME || join(home, '.config'), 'autostart', `${LABEL}.desktop`),
      text: `[Desktop Entry]
Type=Application
Name=Orkovo
Comment=${about}
Exec="${script.replace(/["`$\\]/g, '\\$&').replaceAll('\\', '\\\\').replaceAll('%', '%%')}"
`,
    }
  else return null

  // Goes through the person's own shell, so Claude finds the same programs and settings as in their terminal.
  // The server takes the place of this script, because Linux can end whatever a login file leaves behind.
  return {
    login,
    script: {
      path: script,
      text: `#!/bin/sh
# ${about}
${env.ORKOVO_HOME ? `export ORKOVO_HOME=${quote(data)}\n` : ''}export ORKOVO_NODE=${quote(node)}
export ORKOVO_SERVER=
for folder in ${quote(plugin)}${isInstalled(plugin) ? ` ${quote(dirname(plugin))}/*` : ''}; do
  if [ -z "$ORKOVO_SERVER" ] && [ -f "$folder/server/index.mjs" ] && [ ! -e "$folder/.orphaned_at" ]; then
    ORKOVO_SERVER=$folder/server/index.mjs
  fi
done
if [ -z "$ORKOVO_SERVER" ]; then
  rm -f ${quote(login.path)} ${quote(script)}
  exit 0
fi
[ -x "$ORKOVO_NODE" ] || ORKOVO_NODE=node
cd ${quote(data)} || exit 1
exec ${quote(/\/(zsh|bash|fish|ksh|dash|sh)$/.test(shell) ? shell : '/bin/sh')} -lic 'exec "$ORKOVO_NODE" "$ORKOVO_SERVER" >> server.log 2>&1' > login.log 2>&1 < /dev/null
`,
    },
  }
}

const write = (file, mode) => {
  fs.mkdirSync(path.dirname(file.path), { recursive: true })
  fs.writeFileSync(file.path, file.text, { mode })
}

/** True or false, or null on a computer where this can not be set. */
export function startsAtLogin(files = loginFiles()) {
  if (!files) return null
  try {
    // Linux desktops switch a login file off by adding one of these lines to it.
    return !/^(Hidden=true|X-GNOME-Autostart-enabled=false)\s*$/m.test(fs.readFileSync(files.login.path, 'utf8'))
  } catch {
    return false
  }
}

export function setStartAtLogin(on, files = loginFiles()) {
  if (!files) return
  for (const file of [files.login, files.script]) fs.rmSync(file.path, { force: true })
  if (!on) return
  makeHome()
  write(files.script, 0o700)
  write(files.login, 0o644)
}

/**
 * Called when Orkovo starts, with what was chosen before. Returns whether it is on from now on.
 * The login file is not written again: that would undo it if the person switched it off in their system's own settings.
 */
export function keepLogin(wanted, files = loginFiles()) {
  if (!wanted || !files) return false
  const [login, script] = [files.login, files.script].map((file) => fs.existsSync(file.path))
  // Without a plugin the script removes both. With only the login file gone, a person did it.
  if (script && !login) {
    setStartAtLogin(false, files)
    return false
  }
  if (login) write(files.script, 0o700)
  else setStartAtLogin(true, files)
  return true
}
