<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/readme/logo-dark.svg">
    <img src=".github/readme/logo-light.svg" alt="Orkovo logo, two connected boxes" width="96">
  </picture>
</p>

<h1 align="center">Orkovo</h1>

<p align="center">
  <b>A software factory for Claude Code, in your browser.</b><br>
  See what Claude is doing in every project, and answer it in one place.
</p>

<p align="center">
  <a href="plugin/.claude-plugin/plugin.json"><img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2FChxisB%2Forkovo%2Fmain%2Fplugin%2F.claude-plugin%2Fplugin.json&query=%24.version&label=version&color=2563eb" alt="Version"></a>
  <a href="#get-started"><img src="https://img.shields.io/badge/Claude%20Code-plugin-2563eb" alt="Claude Code plugin"></a>
  <a href="#get-started"><img src="https://img.shields.io/badge/Node-22.13%2B-2563eb" alt="Node 22.13 or newer"></a>
  <a href="#which-computers"><img src="https://img.shields.io/badge/macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-2563eb" alt="macOS, Windows and Linux"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-2563eb" alt="License: MIT"></a>
</p>

<p align="center">
  <a href="#get-started"><b>Get started</b></a> ·
  <a href="#the-factory"><b>The factory</b></a> ·
  <a href="#flow-maps"><b>Flow maps</b></a> ·
  <a href="#look-around"><b>Look around</b></a> ·
  <a href="#how-it-works"><b>How it works</b></a> ·
  <a href="#which-computers"><b>Which computers</b></a> ·
  <a href="#change-the-code"><b>Change the code</b></a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/readme/overview-dark.webp">
    <img src=".github/readme/overview-light.webp" alt="The Orkovo overview: two questions to answer, the tasks Claude is working on, what is up next, and the memory and storage of this computer" width="100%">
  </picture>
</p>

You add your project folders and give Claude a task. Claude plans it, builds it,
reviews its own work and tests it, and you follow along in your browser. When
Claude needs you, the question waits on one page.

## At a glance

| Question | Answer |
| --- | --- |
| What is it? | A Claude Code plugin with a dashboard that runs on your own computer |
| What does it cost? | Work counts towards [your own Claude plan](#how-it-works). No API key is asked for or used |
| Where is my data? | On your computer, in [`~/.orkovo`](#how-it-works) |
| Can I change how Claude works? | Yes. [Add, change and repeat steps](#the-factory), for every project or for one |
| Can I see a change before it is built? | Yes. A [flow map](#flow-maps) shows how it works now and how it will work |
| Can I see and steer my chats? | Yes. Every Claude Code chat in your projects is [in one list](#chats) |
| Can Claude work across projects? | Yes. You choose per project: [look only, or look and change](#look-around) |
| Where does it run? | macOS, Windows and Linux. [So far it has only been tried on macOS](#which-computers) |

## Get started

You need Claude Code, installed and signed in, and Node 22.13 or newer.

1. In Claude Code, add the plugin:

   ```
   /plugin marketplace add ChxisB/orkovo
   /plugin install orkovo@orkovo
   ```

2. Start a new Claude session and open the dashboard:

   ```
   /orkovo:dashboard
   ```

3. Press **Add a project** and choose its folder.
4. Bookmark the page. From then on Orkovo starts by itself when you log in to
   your computer, so you only open the bookmark.

To stop it starting by itself, switch off **Start when I log in** in
**Settings**.

<details>
<summary><b>Try it for one session, without installing</b></summary>

<br>

```bash
git clone https://github.com/ChxisB/orkovo.git
claude --plugin-dir orkovo/plugin
```

Then type `/orkovo:dashboard`. Orkovo does not start at login this way.

</details>

<details>
<summary><b>More about starting when you log in</b></summary>

<br>

- Orkovo runs in the background, so reminders and schedules run too.
- macOS may tell you that a background item was added.
- Each browser needs `/orkovo:dashboard` once. After that the bookmark is
  enough.
- If you switch it off, it stays off, also after an update.
- If you remove the plugin, it clears itself up the next time you log in.
- If Orkovo is not there after you log in, look in `~/.orkovo/login.log` and
  `~/.orkovo/server.log`.

</details>

## The factory

Every task goes through the same steps. A step that finds a problem sends the
work back, so it is fixed and checked again.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/readme/factory-dark.webp">
    <img src=".github/readme/factory-light.webp" alt="The factory of a project: Plan, Build, Review, Security check, Test and Ship, with arrows from Review, Security check and Test back to Build" width="100%">
  </picture>
</p>

These are the steps you start with:

| Step | What Claude does | Effort | If it finds a problem |
| --- | --- | --- | --- |
| **Plan** | Reads the code, writes the plan and draws the flow | Extra high | |
| **Build** | Makes the changes, split between subagents | High | |
| **Review** | Looks for bugs and missing parts | Extra high | Back to Build |
| **Test** | Runs your tests and checks it works | High | Back to Build |
| **Ship** | Asks you, then commits or opens a pull request | Medium | |

- **Your own steps.** Add a second review, a security check, a step that writes
  the docs, or one you describe yourself.
- **Each step has its own settings:** the agent, the model, the effort from low
  to max, and a command that must pass.
- **Rounds have a limit.** A step checks the work in up to 3 rounds, or any
  number from 2 to 9. After that Claude stops and asks you.
- **One factory, with exceptions.** Settings has the global factory. A project
  follows it until you change a step there.

<details>
<summary><b>Limits and safety</b></summary>

<br>

| Setting | Starts as | What it does |
| --- | --- | --- |
| Subagents at once | 3 | The most that may work on one project together, from 1 to 20 |
| Worktrees | Off | Gives each task its own copy of the code, so tasks can run side by side |
| Wait for my OK after the plan | On | Claude builds nothing until you agree with the plan |
| Permissions | Only ask at Ship | Or ask before risky commands, or before every change |

Whatever you already allow in your own Claude settings stays allowed. If you
allow every command there, Orkovo will not ask about commands either.

</details>

## Flow maps

Claude draws the part of your code that a task touches. Switch between
**Current** and **Planned** to see what will be new, changed or removed, and
press a box to see its code.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/readme/map-dark.webp">
    <img src=".github/readme/map-light.webp" alt="A flow map from the page to the API and the database, with new and changed boxes in colour and the changed code of one box below it" width="100%">
  </picture>
</p>

## Chats

Every Claude Code chat in your projects is in one list, with the live ones on
top. Open one to read along, tell Claude something while it works, or carry on
with an old one.

| Where the chat is | Read along | Send a message | Stop |
| --- | --- | --- | --- |
| Started in Orkovo | Yes | Yes, Claude reads it at its next step | Yes |
| Working in VS Code or a terminal | Yes | Yes, Claude reads it at its next step | Stop it there |
| Open there, but not working | Yes | Carries on in a copy, so the two don't mix | |
| Finished | Yes | Carries on with the same chat | |

Sending to a chat in VS Code or a terminal works for chats you start after
installing Orkovo.

<details>
<summary><b>Questions and old chats</b></summary>

<br>

When Claude asks something in a chat that runs in Orkovo, or wants to run a
command, you answer in the chat. A question in VS Code or a terminal is answered
there.

Orkovo reads the chats that Claude Code saves on your computer. Claude Code
deletes them after 30 days, unless you set `cleanupPeriodDays` higher in your
Claude Code settings.

</details>

## Look around

<table>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/task-dark.webp">
        <img src=".github/readme/task-light.webp" alt="A task in its second review round, with the time each step took" width="100%">
      </picture>
      <br><b>Tasks</b><br>
      Which step it is in, how long each step took, and what was found.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/related-dark.webp">
        <img src=".github/readme/related-light.webp" alt="A project connected to two related projects, with what Claude may do in each" width="100%">
      </picture>
      <br><b>Related projects</b><br>
      Projects with the same tag are connected. A cog sets what Claude may do.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/standards-dark.webp">
        <img src=".github/readme/standards-light.webp" alt="A table of standards with their kind, tags and the projects that read them" width="100%">
      </picture>
      <br><b>Standards</b><br>
      Your rules for code, writing and SEO. Build follows them, Review checks them.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/design-dark.webp">
        <img src=".github/readme/design-light.webp" alt="A design system split into colours, fonts, spacing, components and rules" width="100%">
      </picture>
      <br><b>Design systems</b><br>
      Colours, fonts and rules, from claude.ai or from your own files.
    </td>
  </tr>
</table>

The projects in these pictures are made up.

<details>
<summary><b>Standards</b></summary>

<br>

In Settings, import .md, .html, .txt, .doc or .docx files, or add a row by hand.
The old Word format, .doc, only works on a Mac. Claude sorts what it reads into
kinds and tags, and you check the rows before they are saved. Every project
reads them, unless you switch a kind off on its Context page.

</details>

<details>
<summary><b>Design systems</b></summary>

<br>

In Settings, press **Sync now** to bring in the ones you have on claude.ai, or
import .json, .css, .md, .html or .txt files. Choose one for a project on its
Context page. A font only shows if it is installed on your computer.

</details>

<details>
<summary><b>claude.ai artifacts</b></summary>

<br>

Every project has an **Artifacts** tab. Press **Link an artifact** there to
choose from everything you have on claude.ai, and **Sync** to bring in the
newest. What Claude makes on claude.ai while it works on a project is added to
that project by itself.

Claude fetches them, so it counts towards your plan. The first time takes a few
minutes. After that only what changed is fetched. One that is empty shows an
icon.

</details>

<details>
<summary><b>Schedules and reminders</b></summary>

<br>

Schedules made in Orkovo run while Orkovo is running. Schedules from claude.ai
run in the cloud.

</details>

<details>
<summary><b>Cleaning up storage</b></summary>

<br>

On Overview, press **Ask Claude to clean up storage**. Orkovo measures your home
folder, and Claude sees only names, sizes and dates, never what is in a file.
You choose what goes.

- It moves to the Trash, or on Windows to the Recycle Bin. The room comes back
  when you empty that.
- Windows removes the oldest things when the Recycle Bin is full, and asks you
  first when something is too big for it.
- Worktrees of finished tasks are the exception. They are removed at once, and
  their branches stay.
- Orkovo never offers anything git keeps for you, a project folder, your photos
  or mail, synced folders such as OneDrive and Dropbox, or the data of other
  apps such as Docker.

</details>

<details>
<summary><b>Obsidian</b></summary>

<br>

If it is installed, Orkovo finds your vaults. Otherwise choose the vault folder
in Settings.

</details>

## How it works

The dashboard talks to a small server on your computer. That server starts the
Claude Code you already have, in the folder of your project.

```mermaid
flowchart LR
    cloud(["Claude<br>your own plan"])
    subgraph computer["Your computer"]
        direction LR
        claude["Claude Code<br>your own sign-in"]
        server["Orkovo server<br>127.0.0.1"]
        browser["Dashboard<br>in your browser"]
        projects["Your project folders"]
        data[("~/.orkovo<br>SQLite")]
        claude <--> server
        claude <--> projects
        server <--> browser
        server <--> data
    end
    cloud <--> claude
    style computer fill:none,stroke:#8b949e
```

- **Your Claude plan.** Work runs through the Claude Code on your computer, with
  your own sign-in, and counts towards your own plan.
- **Your data.** Settings, tasks and history are in `~/.orkovo`, in an SQLite
  database named `orkovo.db`.
- **Worktrees.** When they are on, the copies Claude works in are in
  `~/.orkovo/worktrees`. Do not remove that folder while a task is unfinished:
  changes that are not committed yet would be lost.
- **Local only.** The server listens on `127.0.0.1` and only answers with the
  key that `/orkovo:dashboard` gives your browser.
- **Look only is a rule, not a lock.** Claude Code refuses to change a related
  project that is set to **Look only**. A script that Claude runs could still
  write there.

## Which computers

| | macOS | Windows | Linux |
| --- | --- | --- | --- |
| Projects, tasks, chats, schedules, artifacts | Yes | Yes | Yes |
| Starts when you log in | Yes | Yes | Yes, on a desktop such as GNOME or KDE |
| Window to choose a folder | Yes | Yes | Needs `zenity` or `kdialog`. Without them, type the folder |
| Notifications | Yes | Yes | Needs `notify-send` |
| Import .doc files | Yes | No, save as .docx | No, save as .docx |
| Clean up storage | macOS 15 or newer | Yes | Yes |

- **Tried so far:** macOS. The Windows and Linux parts are built and have
  automatic tests, but have not been used on a real computer yet.
- **Screen size:** Orkovo is made for a desktop or laptop screen. There is no
  phone version.
- **Windows:** a small window can show for a moment when you log in.
- **Linux inside Windows (WSL):** Orkovo can't start by itself or clean up
  storage there. Use `/orkovo:dashboard`.

## Change the code

The server is plain Node without packages. The web app is React, Tailwind and
shadcn/ui.

```bash
node --test plugin/server/server.test.mjs   # server tests

cd web
npm install
npm run build                               # builds into plugin/dist
npm run lint
```

Commit `plugin/dist` too. People who install the plugin do not build it
themselves.

<details>
<summary><b>Folders and test settings</b></summary>

<br>

| Folder | What is in it |
| --- | --- |
| `plugin/` | The plugin: commands, start hook, server, and the built web app in `dist/` |
| `plugin/server/` | The server |
| `web/` | The web app |

| Setting | What it does |
| --- | --- |
| `ORKOVO_HOME` | Uses another data folder |
| `ORKOVO_NO_BROWSER=1` | Does not open the browser |

</details>

Something not working? [Open an issue](https://github.com/ChxisB/orkovo/issues).

## License

Orkovo is under the [MIT license](LICENSE), so you can use, change and share it.
The packages and the Geist font built into it keep their own licenses.
