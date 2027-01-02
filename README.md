<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/readme/logo-dark.svg">
    <img src=".github/readme/logo-light.svg" alt="Orkovo logo, two connected boxes" width="96">
  </picture>
</p>

<h1 align="center">Orkovo</h1>

<p align="center">
  <b>A desktop app that turns Claude, OpenAI, Google and OpenCode into a factory for your work.</b><br>
  Code, documents and research, with every step in view and every question in one place.
</p>

<p align="center">
  <a href="server/package.json"><img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2FChxisB%2Forkovo%2Fmain%2Fserver%2Fpackage.json&query=%24.version&label=version&color=2563eb" alt="Version"></a>
  <a href="#get-started"><img src="https://img.shields.io/badge/works%20with-Claude%20%C2%B7%20OpenAI%20%C2%B7%20Google%20%C2%B7%20OpenCode-2563eb" alt="Works with Claude, OpenAI, Google and OpenCode"></a>
  <a href="#get-started"><img src="https://img.shields.io/badge/Node-22.13%2B-2563eb" alt="Node 22.13 or newer"></a>
  <a href="#which-computers"><img src="https://img.shields.io/badge/macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-2563eb" alt="macOS, Windows and Linux"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-2563eb" alt="License: MIT"></a>
</p>

<p align="center">
  <a href="#get-started"><b>Get started</b></a> ·
  <a href="#the-factory"><b>The factory</b></a> ·
  <a href="#agents"><b>Agents</b></a> ·
  <a href="#live-view"><b>Live view</b></a> ·
  <a href="#dashboard"><b>Dashboard</b></a> ·
  <a href="#tasks"><b>Tasks</b></a> ·
  <a href="#claude-openai-google-and-opencode"><b>Claude, OpenAI, Google and OpenCode</b></a> ·
  <a href="#work-and-personal"><b>Work and Personal</b></a> ·
  <a href="#flow-maps"><b>Flow maps</b></a> ·
  <a href="#look-around"><b>Look around</b></a> ·
  <a href="#how-it-works"><b>How it works</b></a> ·
  <a href="#which-computers"><b>Which computers</b></a> ·
  <a href="#change-the-code"><b>Change the code</b></a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/readme/overview-dark.webp">
    <img src=".github/readme/overview-light.webp" alt="The home page of Orkovo: a box to say what you want, a question to answer, a task to carry on with and tasks that are ready to check, with the chats of one project in the menu" width="100%">
  </picture>
</p>

You add your project folders and write down a task. The AI you choose plans it,
builds it, reviews it and tries it out, and you follow along in one window. One AI
can do every step, or each step can have another one. When one of them needs you,
the question waits on one page.

The first time you open Orkovo, it takes you through the setup: your projects, your
AI accounts and the steps of your factory, for Work, Personal or both. You can skip
a part and do it later.

## At a glance

| Question | Answer |
| --- | --- |
| What is it? | A desktop app that works with Claude Code, Codex, Antigravity and OpenCode on your own computer |
| Which AI can I use? | [Claude, OpenAI, Google and OpenCode](#claude-openai-google-and-opencode). You choose for each step who does it |
| Can I use a model on my own computer? | Yes, through [OpenCode](#claude-openai-google-and-opencode) with Ollama or LM Studio. Small models may fail a step |
| Is it only for code? | No. Also for [documents, research and any other job](#kinds-of-work) you want split into steps |
| What does it cost? | Claude, OpenAI and Google count towards [your own plan](#how-it-works), with no API key. OpenCode uses a key of your own, or a model on your computer |
| Where is my data? | On your computer, in [`~/.orkovo`](#how-it-works) |
| Can I change how the work is done? | Yes. [Add, change and repeat steps](#the-factory), for every project or for one |
| Can I set up agents of my own? | Yes, if you want to. [Each has its own knowledge and skills](#agents), and it works without them too |
| Can I choose how many work at once? | Yes. For each [side, project, plan or task](#how-many-work-at-once) |
| Can I watch it try out the work? | Yes. The [live view](#live-view) shows the website, app, API or document while it is checked, and you can take over |
| Can I keep work and my own projects apart? | Yes. [Work and Personal each have their own](#work-and-personal) accounts and settings. Only a folder that you put [on both sides](#one-folder-on-both-sides) is shared |
| Can I just ask something? | Yes. [Press Tab for Normal](#normal-factory-and-test) |
| Can it test my app like a person would? | Yes. [Press Tab for Test](#normal-factory-and-test), say what to try, and it shows what it found |
| Can I see a change before it is built? | Yes. A [flow map](#flow-maps) shows how it works now and how it will work |
| Can I see and steer my chats? | Yes. Every Claude Code chat in your projects is [in one list](#chats), with your tasks |
| Can I see what a chat used? | Yes. **TODOs** in the [top bar](#the-top-bar-and-the-sidebar) of a chat shows the lines changed, the cost, the tokens and your limits |
| Can I commit and push from a chat? | Yes. **Git** in the [top bar](#the-top-bar-and-the-sidebar) of a chat commits, pulls, pushes and opens a pull request |
| How much of my computer does it use? | The bottom left shows the CPU and GPU that Orkovo uses. Press it to see each task and chat. **Health** shows the whole computer |
| Can it keep my disk from filling up? | Partly. Switch it on at **Health**, and at 90% full it deletes old caches and build files that programs make again. The rest you choose there |
| Can I see how my projects are doing? | Yes. The [Dashboard](#dashboard) shows all of them, and each one has an Overview |
| Can it work through a list by itself? | Yes. Put tasks in [a plan](#plans) and let the plan run |
| What if my plan runs out? | The work waits, and [carries on by itself](#when-a-plan-runs-out) when your plan starts again |
| Can it use my Jira issues? | Yes. They [come in as tasks](#jira), and nothing changes in Jira |
| Can I say something about a task? | Yes. Ask, steer or interrupt with a [message](#tasks). The AI working on it answers you, and says so if it does not agree |
| Can I show it a picture, or talk to it? | Yes. [Add pictures and documents, or speak your message](#add-things-to-a-message) |
| Can it work across projects? | Yes. You choose per project: [look only, or look and change](#look-around) |
| Where does it run? | macOS, Windows and Linux. [So far it has only been tried on macOS](#which-computers) |

## Get started

You need [Node](https://nodejs.org) 22.13 or newer, and at least one of these,
installed and ready to use:

| For | Program |
| --- | --- |
| **Claude** | [Claude Code](https://code.claude.com/docs/en/setup), signed in |
| **OpenAI** | [Codex](https://github.com/openai/codex), signed in |
| **Google** | [Antigravity](https://antigravity.google/), signed in |
| **OpenCode** | [OpenCode](https://opencode.ai/) version 2, with a key of an AI service, or with [Ollama](https://ollama.com) or [LM Studio](https://lmstudio.ai) |

To see a website in the [live view](#live-view), you also need Chrome, Edge, Brave
or Chromium.

1. Download Orkovo:

   | Your computer | File |
   | --- | --- |
   | **Mac**, Apple or Intel chip | [Orkovo-macOS.dmg](https://github.com/ChxisB/orkovo/releases/latest/download/Orkovo-macOS.dmg) |
   | **Windows** | [Orkovo-Windows.exe](https://github.com/ChxisB/orkovo/releases/latest/download/Orkovo-Windows.exe) |
   | **Linux** | [Orkovo-Linux.AppImage](https://github.com/ChxisB/orkovo/releases/latest/download/Orkovo-Linux.AppImage) |
   | **Debian or Ubuntu** | [Orkovo-Linux.deb](https://github.com/ChxisB/orkovo/releases/latest/download/Orkovo-Linux.deb) |

2. Open it and follow the setup: your projects, your AI accounts and the steps of
   your factory.
3. On **Home**, say what you want in your own words.

Claude does every step, until you make another AI the default. You can do that in
the setup, or later in Settings under **Default AI**. If you did not connect Claude,
another AI that you connected is the default.

<details>
<summary><b>Your computer warns you when you open it</b></summary>

<br>

The files are not signed with a paid certificate, so your computer does not know
who made them. Only go on if you downloaded the file from this page.

- **macOS:** drag Orkovo to **Applications** and open it once. Then go to **System
  Settings**, **Privacy & Security**, scroll down and press **Open Anyway**.
- **Windows:** press **More info** and then **Run anyway**.
- **Linux:** allow the AppImage to run first, with
  `chmod +x Orkovo-Linux.AppImage`.

You can also [build the app yourself](#change-the-code).

</details>

<details>
<summary><b>Closing Orkovo, and starting when you log in</b></summary>

<br>

- The work goes on when you close the window. Open Orkovo again to see how
  far it is.
- After you open the app for the first time, Orkovo also starts in the background
  when you log in, so reminders and schedules run without the window. Switch off
  **Start when I log in** in **Settings**, **This computer** if you do not want
  that. It then stays off, also after an update.
- macOS may tell you that a background item was added.
- The app does not update itself. Download the new version and open it.
- If you delete the app, the background part clears itself up the next time you
  log in. Your tasks and history stay in `~/.orkovo`.
- If something does not start, look in `~/.orkovo/login.log` and
  `~/.orkovo/server.log`.

</details>

## The factory

Every task goes through the same steps. A step that finds a problem sends the
work back, so it is fixed and checked again.

A greeting or a simple question is not work: you get an answer, and no other step
runs. Ask for something to be made or changed and the factory starts. With
[Normal](#normal-factory-and-test), an answer comes sooner.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/readme/factory-dark.webp">
    <img src=".github/readme/factory-light.webp" alt="The factory: Claude plans and builds, OpenAI reviews, Google tests, and Claude ships, with arrows from the review, security and test steps back to Build" width="100%">
  </picture>
</p>

These are the steps for code you start with:

| Step | What happens | Effort | If it finds a problem |
| --- | --- | --- | --- |
| **Plan** | Reads the code, writes the plan and draws the flow | Extra high | |
| **Build** | Makes the changes, split between subagents | High | |
| **Code review** | Looks for bugs, missing parts and broken standards | Extra high | Back to Build |
| **Security** | Looks for ways in, leaked passwords and unsafe packages | Extra high | Back to Build |
| **Test** | Runs your tests and checks it works | High | Back to Build |
| **Ship** | On [Auto](#auto-and-manual) it opens, merges and releases the pull request once you agreed to the plan. Else it asks you first | Medium | |

- **Your own steps.** Add a second review, a step that writes the docs, or one
  you describe yourself.
- **Each step has its own settings:** who does it, the model, the effort from low
  to max, and a command that must pass. A step where you chose nobody follows your
  [default AI](#claude-openai-google-and-opencode).
- **An agent for a step**, if you want one. Choose one of [your own](#agents), or
  one of Claude Code. Without one, the AI does the step by itself.
- **A second opinion.** A step can
  [ask the AI of another company](#ask-another-ai-while-it-works) in the middle
  of its work.
- **Loops have a limit.** A step that checks sends the work back once. For each
  step, choose any number from 0 (no loop) to 8. After that the task stops and
  asks you.
- **Work and Personal each have a factory.** A project follows the one of
  [its side](#work-and-personal), or of **Settings from** for a folder on both
  sides, until you change a step for that project.

### Kinds of work

Orkovo picks the kind of work from your words. On Home, in
[Factory](#normal-factory-and-test) mode, you can choose another one. Each kind has
its own steps, and you can change those too.

| Kind | Good for | Steps |
| --- | --- | --- |
| **Code** | An app, website or API | Plan, Build, Code review, Security, Test, Ship |
| **Document** | A letter, a policy, slides | Outline, Write, Review, Finish |
| **Research** | Finding out and comparing | Questions, Research, Check, Report |
| **Something else** | Any other job | Plan, Do, Check |

A document is checked against its sources, and you see for each fact where it
came from. In research, every source is opened again to see if it really says so.

<details>
<summary><b>Limits and safety</b></summary>

<br>

| Setting | Starts as | What it does |
| --- | --- | --- |
| Agents at once | 1 | The most that may work on one task together, from 1 to 20. With more, work is done sooner and your plan is used up faster. A [plan or a task](#how-many-work-at-once) can have its own number |
| Worktrees | Off | Gives every task its own copy of the code. When off, a task [only gets one](#how-many-work-at-once) if another task is working in the folder |
| Wait for my OK after the plan | On | Nothing is built until you agree with the plan |
| Permissions | Auto | Goes ahead without asking. After your OK on a plan it also merges and releases. Or **Accept edits**, which asks before risky commands, or **Manual**, which asks before it changes a file or runs a command. A chat or a task can have [its own choice](#auto-and-manual) |

Whatever you already allow in your own Claude settings stays allowed. If you
allow every command there, Orkovo will not ask about commands either.

**Looking never asks.** In every step and chat, Claude can read files in other
folders, open web pages and pictures, and search the web. Looking changes
nothing. A step that only reads can also have Orkovo clone a public repository
from github.com, gitlab.com, bitbucket.org or codeberg.org into the task's
temporary folder. These stay closed to it:

- Your other projects, with the copies, chats and saved changes that Orkovo and
  Claude Code keep of them. A related project can be read. A project folder that
  is inside this one, or around it, shares its files, so those can be read.
- The chats of the other side, Work or Personal, and those of any Claude account
  folder that this side does not use now.
- Sign-ins and keys, such as `~/.ssh`, `~/.aws` and your Claude sign-in.
- What Orkovo keeps for itself, such as its database and log.

**Everything else on your computer can be read**, also passwords in a `.env` file
of a folder that is not a project here. A bad web page can try to trick an AI
into sending such a file out. If you turned on Claude Code's own sandbox, its
commands can not read the closed places either, so `git push` over SSH can fail.

</details>

### How many work at once

When a plan splits a task into [sub-tasks](#sub-tasks), several can be worked on
side by side. You choose how many, from 1 to 20. The closest number counts:

| Where you set it | What it limits |
| --- | --- |
| **The task**: when you write it, or under **Details** in its menu, also while it works | That task alone |
| **The plan**: beside the plan, on the Overview of a project | All tasks of that [plan](#plans) together |
| **The project**: in its settings | Each task in that project |
| **The side**: in **Settings**, **Factory** | Each task in every project of Work or Personal that has no number of its own |

A task or a plan with its own number uses that one, also when it is higher than
the project's. The planner is told the number of a task or a plan, so it splits
the work to match when it can.

Tasks do not wait for each other, so several chats can have work going at the
same time. This uses up your AI plan faster. To limit a group of tasks together,
put them in a [plan](#plans) and give it a number.

With worktrees off, a second code task gets its own copy of the code when
another task is working in the folder. That copy is on its own branch and starts
from the last commit: changes that are not committed, and files Git ignores, are
not in it. A task still waits for the other one when:

- the folder does not use Git, or is not in the last commit (there is none yet,
  or Git ignores the folder, or it is new),
- the work is not code, such as a document, or
- its own changes are already in the folder.

## Agents

An agent is a helper that you set up once and use again, such as a tester or a
writer. Make them on the **Agents** page. They are an extra: without any, Claude,
or the AI you chose, does everything.

| In a profile | What it is for |
| --- | --- |
| **Name** and a face or picture of your own | So you see on each task who works on it |
| **What it is good at** | The planner reads this to choose who does what |
| **How it works** | Instructions for the way it does its job |
| **What it should know** | Facts and rules, and files you add for it to read |
| **Skills** | Skills of Claude Code, from your own folder or your projects. It uses them without asking |

- **Give one to a step** in your factory, and it does that step every time.
- **Or let the planner choose.** For each sub-task it picks the agent that fits
  best, or none. That is what **The plan chooses** means on Build.
- **The AI and the model stay with the step.** An agent says who does the work and
  what it knows, not which AI runs it. All four AI can work as one of your
  agents.
- **An agent gets no new permissions.** It can do what its step can do, and its
  skills.
- **Work and Personal each have their own** agents. One side never gets those of
  the other.
- **You see who works on what.** The faces are on the task lines in
  [Chats](#tasks), in the checklist and in the story of a task. Where no agent did
  it, you see the AI.
- **Removing an agent** puts its steps back to no agent. Finished work still shows
  its name.

## Live view

When the AI tries out the work, you see it happen inside the task. The list below
it shows what is checked, what passed and what went wrong.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/readme/live-dark.webp">
    <img src=".github/readme/live-light.webp" alt="A task with the live view of a booking website next to it: two checks passed, and a red mark on the page where two hours still cost the price of one" width="100%">
  </picture>
</p>

| What it is | What you see |
| --- | --- |
| **Website** | The real page in a browser, at the size of a computer or a phone |
| **Phone app** | The app on an Android phone, an iPhone, or both next to each other |
| **Desktop app** | A Flutter app in a window on your computer |
| **API** | The calls as a flow, such as signing in, loading a team, and being refused without permission |
| **Document** | The pages, with a mark at each place that was checked |

- **Take over.** Click and type in the website or app yourself. The AI waits until
  you give it back.
- **Point at a problem.** Click the spot and write what is wrong. The AI gets it
  with a picture.
- **Look back.** Go through the checks one by one, or play them again. After a
  problem is fixed there is a new round, and you can compare the two.
- **Try it yourself** when the AI is done. Where Ship waits for you, try it
  before you answer.

A chat has a live view too, for a website that you open yourself: press **Live
view** in its top bar, type the address and press **Open**. The AI does not work
in it, and the address is remembered for each chat. The website has to be running
already, and it closes about a minute after you stop looking at it.

<details>
<summary><b>What you need for apps, and what does not work</b></summary>

<br>

- **Android:** the emulator that comes with Android Studio, and one phone made in
  its Device Manager. Orkovo makes a test phone of its own from the same image, and
  leaves your own phones there alone.
- **iPhone:** only on a Mac, with the simulator that comes with Xcode. Touching the
  app works for Flutter apps, because the AI builds them with a small start file
  from Orkovo. Other iPhone apps can only be looked at. Switching off the internet
  does not work there.
- **Desktop apps:** only Flutter apps, built for the computer you are on. The
  project needs its `macos`, `windows` or `linux` folder. The app runs as you: its
  window opens on your screen, and it uses your real saved data. Larger text and
  switching off the internet do not work there.
- **Room:** each test phone takes about 2 GB, in `~/.orkovo/phones`. If you delete
  that folder while Orkovo is closed, the phones are made again when needed.
- **Websites:** they open in an empty browser where nobody is signed in.
- **Only this computer.** The AI tries things out on servers on your computer. For
  any other address it asks you first. What you allowed is in the Settings of the
  project, and you can remove it there.
- **When the step is over**, the server that the AI started stops. Start your
  website or API yourself if you want to try it later.
- **Links to online documents**, such as Google Docs, open in your browser.

</details>

## Dashboard

The **Dashboard** shows how your projects are doing. It opens with one sentence
about what matters most, such as "2 tasks need you", and a chart of the tasks you
finished on each day for two weeks. Below are four numbers: how many tasks need
you, are being worked on and are ready to check, and how many you finished in the
last 7 days.

Each project is a card, with the ones that need you first. A card shows what goes
on there, what you finished, its code and your AI use, and takes you to its chat.
Choose **Table** to see the projects as rows.

It also shows your code and your AI use, for all projects and for each one:

| Number | Where it comes from |
| --- | --- |
| Lines of code | The code files in the folder. Documents, data, lock files and built files are not counted |
| Lines added and removed each day | Git commits on the branch that is checked out. What is not committed yet is shown apart |
| Prompts | Every message to the AI in your chats and task steps |
| Tokens and estimated cost | What Claude Code saves about each answer. The cost is what the same tokens would cost at Anthropic's API prices |

The cost is an estimate, not a bill: a Claude plan does not report credits.
Tokens and cost count Claude only.

### Add a project

On the **Add a project** page, choose **From a folder** to use one that is on your
computer. Or choose **Clone from Git**, paste an address such as
`https://github.com/name/project.git` or `git@github.com:name/project.git`, and
pick the folder it goes into. Orkovo makes a new folder there.

Cloning needs Git installed. It uses the sign-in that is already on your computer,
so Orkovo does not ask for your password. It stops after 10 minutes. For a larger
project, clone it in a terminal and add the folder.

### A project in the menu

Press a project in the menu on the left, and its chats open below it: the ones
that need you or are being worked on first, then the newest. Each line says
**Answer**, **Working** or since when, and how many of the chat's
[TODOs](#the-top-bar-and-the-sidebar) are done, such as 2/5. The menu shows six,
and **Show all** shows the rest. Tasks that no chat made are on the list of all
chats. The arrow beside a project opens and closes its chats.

From another project or page, pressing a name brings you back to the chat or
task you left there. In the project already, or with nothing left there, it opens
the **Overview**.

The Overview says what matters most there and the start of what the project says
it is, with a button for a new chat. Below are the same four numbers, the tasks
that are going on with how far each one is, its [plans](#plans), what was
finished on each of the last 7 days and what the folder is, such as its branch
and last commit. **All tasks** lists every chat and task of this project. Its
code and AI use are on the **Dashboard**.

At the top of the page are **Overview**, **Artifacts**, **Context** and
**Related**, and the cog opens the project's settings.

## Tasks

Tasks are in the same lists as your chats: **Chats** in the menu and the list of
one project. There, a task has one line with how it is doing and how many of its
sub-tasks are done, such as 2/5.

A task that was made from a chat is different: it is a TODO in that chat, under
[TODOs](#the-top-bar-and-the-sidebar), and has no line of its own. A task that a
TODO added, or one you asked for in the chat of its step, is a TODO of the same
chat, also after that TODO is removed. The chat's line says how many of its TODOs
are done, such as 2/5, and when one needs you or is being worked on, and moves to
that group. A search on **Chats** still finds the task. If the chat is gone, the
task gets its own line on those lists.

| Group | What is in it |
| --- | --- |
| **Needs you** | A question, a problem, or work that is ready to check |
| **Going on** | Work and chats that are not finished, also stopped tasks |
| **Up next** | Tasks that wait to start. It stays closed until you open it |
| **Today** to **Older** | What is finished, by day |
| **No longer needed** | Tasks you put aside. It stays closed, and **Bring back** gets one again |

**New chat** above the list starts a chat, which splits the work you ask for into
tasks. The search on **Chats** finds tasks by their name, project, plan or Jira
key. To find any task, chat or project from anywhere, press ⌘K on a Mac, or
Ctrl K.

Each task has a short reference such as `T-42`, and each chat one such as
`C-17`. Press it to copy it; search finds it, and typed in a chat or a comment it
is a link to that task or chat.

Small faces on the line of a task show who is on it: the [agents](#agents) working
on it now, or else the ones that did. Where there is no agent, it is the letter of
the AI. Point at them to see the names. A task that has not started shows none.


Press a task and it opens. It reads like a [chat](#chats): every step line by
line, with the code it changed and the pictures it saw, then what you said. What
you wrote is on the right, under **You**, and the AI is named where it starts to
speak. New lines come in while the AI works. The top shows how far it is, and
[the sidebar](#the-top-bar-and-the-sidebar) is beside it. From **Home**, or from a project's
Overview, a task opens in a drawer over the page you are on, and **Full view**
gives it the whole window.

**Back to chat** at the top of a TODO goes back to the chat it was made from. The
chat of one of its steps has the same button.

Write a message about the task or one sub-task at the bottom. You can ask, steer
or interrupt while the AI works. It stops what it does and answers you first.

A line along the bottom of the message box says how the task is doing, such as
**Ready to check**, with **Stop** or **Continue** beside it.

- **After a question it waits.** Write **continue**, or press **Continue**, and it
  goes on with the plan. The word is understood in English only.
- **After a clear instruction it goes on by itself.**
- **A command that was running is cut off**, and run again.
- **A stopped task answers too.** It stays stopped until you say continue. If it
  cannot answer, it says why.
- **A message for a later step** waits for that step.

The AI is asked to tell you when it does not agree, and why, and to ask you first
if what you want could break something.

You can drag the edge of the menu, the drawer, the sidebar and a panel of a chat
to make them narrower or wider. Press an edge twice to put it back.

A plan that waits for your OK can also be the end of it. Press **Stop here, keep
the plan**, and nothing is built.

When the work is done, you get a short summary: how it was before, how it is now,
and a few things to check yourself. Press **Looks good**, ask for a change, or
just write. A question is answered, “this is done” marks the task as done, and
only a change goes back to Build. The answer comes under the summary. When
Orkovo asks what to do with the changes, you still press the button yourself.
**How it was made** has every step, line by line.

A task that waits starts when you press **Start** beside it under **Up next**, or
**Start now** on the task itself. A [plan can also run by itself](#plans).

### Questions

When the AI needs an answer, the question pops up right above the message box, as
it does in Claude Code. Press one of the answers, or write your own. The number of
an answer picks it, and so do the arrow keys and Enter. **Esc** closes the
question without answering it, and **Show the question** brings it back.

Before a command or a change to a file, you see the command or the change itself.
You can say **Yes**, **No**, or what to do instead. Where Claude offers it, you
can also say yes and not be asked again for that in this project.

Everything that needs you is also in one list on **Home**, called **Needs you**.
Each waiting task is in it once, with its name, project and step, the whole
question and the answers to press. The one that waits longest is first. A question
pops up once on your computer too, and that message names the task. If it can
wait, press **Ask me tomorrow**.

### The top bar and the sidebar

A chat has one bar over its full width, with its title, its project and how it is
doing. On the right are **TODOs**, **Live view**, **Flow**, **Changes** and
**Git**. Each opens a panel on the right, and the same button closes it. **TODOs**
says how many are done, **Changes** how many lines were added and removed, and
**Git** how many commits you are ahead and behind. In **Live view** you open a
website next to the chat, and click, scroll and type in it.

- **A panel of a chat starts closed**, in every chat you open.
- **Enlarge** in the head of a panel gives it all the room under the bar.
- **In a narrow window** the buttons show only icons and numbers, and a panel lies
  over the chat. Close it with the cross, **Esc** or a press beside it.

**Git** is only there when the folder of the chat has Git. Its panel shows the
branch, the files that are not committed and the last commits.

- **Commit** takes every file in the list, with your message.
- **Pull** brings in what is new on your branch and on the main branch. If that
  ends in a conflict, it undoes itself and nothing changes.
- **Push** sends your commits. It never forces.
- **Open pull request** pushes your branch and uses `gh`. If `gh` does not work,
  a project on GitHub opens in your browser, with the title and text filled in
  from your commits.

It uses the Git sign-in of your computer and the remote called `origin`. While the
AI works in the chat, the buttons are off.

A task has a sidebar on the right, on the **Overview** tab. The button at the top
right closes and opens it, and Orkovo remembers which. In a narrow window it
starts closed.

The **TODOs** panel of a chat and the sidebar of a task have these parts:

| Part | What you see |
| --- | --- |
| **TODOs** | The tasks of this chat, each with its stage, such as Planning or Testing, what the AI does now, and how many of its sub-tasks are done. In a chat, each has a button to [remove it](#removing-a-todo) |
| **Context** | The lines added and removed, the cost, how many tokens the chat holds now and how much of each limit of your plan is used. Point at a line for more: the tokens read and written, how much was this chat, and today's use |
| **MCP in use** | Only when there are some: the MCP servers that the chat used, and those you set up yourself, each with whether it is connected |

- **The cost is an estimate**, not a bill: what the same tokens would cost at
  Anthropic's API prices.
- **The plan lines count your whole plan.** The part of this chat is an estimate:
  Claude does not say it, so Orkovo works it out from what all the chats of that
  account on this computer cost in the same time. It is too high if you also used
  Claude on another computer or on claude.ai.
- **When a limit starts again** is in the main menu, when you press the plan line
  there.
- **There is no limit for a day.** The weekly line also says how much of this
  week's limit was used since midnight, also as an estimate. It shows for Claude
  only, like the part of this chat.
- **What is not known says so.** OpenAI, Google and OpenCode do not keep tokens
  or a cost, and Google keeps no changes either.
- **A Normal chat** of Claude starts without MCP servers.
- **Connectors of claude.ai and servers of plugins** show once the chat uses
  them.

In a chat, the TODOs are the tasks that were made from it, and the ones those
added or that you asked for in the chat of one of their steps. The numbers count
their work too. What a TODO asks pops up in the chat. On a task, they are the task
itself and the tasks it added. The chat of one step of a task also lists that
task, and counts only its own work.

#### Removing a TODO

In the **TODOs** panel of a chat, press **×** on a TODO.

- **One that is not finished** stops and is put aside, as a dismissed task.
  Nothing of it is lost, and **Undo** shows for a moment.
- **One that is done** is removed for good, after Orkovo asks. Its plan, history
  and answers go away. Changes in your code stay.

The ones that were put aside are under **No longer needed**, below the list.
**Bring back** returns one to the list, and **×** there removes it for good.

The word at the top of a chat is of its most urgent open TODO, such as
**Needs your answer**, **Checking** or **Up next**. While the AI works or asks
in the chat itself, the word is about that. **Finished** shows only when no TODO
is open.

### The flow

Press **Flow** in the top bar of a chat, and it opens in a panel. **Flow** in the
sidebar of a task, and **See the flow** on a TODO, open a large pop-up. Both show
the [flow map](#flow-maps) that the plan drew, and the files in the order they
were changed. Press a file to go to its change. In the panel of a chat, you
choose the chat or one of its TODOs at the top.

### The factory floor

A task with two or more steps has a **Factory floor** tab in the panel on the
right of its page. It draws the task as a small factory: a machine for each step,
belts between them and the work on its way. When a check finds a problem, the work
goes back on a belt of its own, with an amber flag.

Press a machine to see who worked there, how long it took, what came out of it
and what it asks you.
The times at the bottom say when each step started. **Enlarge** gives the floor
more room.

Things move only while a step works, and never when your computer is set to reduce
motion.

### Add tasks by asking

Say “add these two as tasks” in a chat, or in a message on a task, and the AI
adds one task or several. They wait until you start them, and each one gets what
was said, so you do not explain it again. Tasks added from a task join its plan.
If that plan runs by itself, they start when their turn comes.

A chat does not add the same TODO twice. The same means the same title, in the
same project, as one of its TODOs that is not done or dismissed; capitals, extra
spaces and a dot at the end do not count.

### Sub-tasks and TODO files

When the plan splits a task into pieces, the step line at the top of the task
counts the ones that are done, such as **3 of 5**, and so does its line in the
lists. Press the count to see them as a **checklist**, with the agent for each
one, also before it starts. It opens by itself when one needs you or failed. Press a sub-task to read what was said about it, and to
write about it. What you write goes to the AI that does that piece. If it has not
started yet, it reads it when it does.

Press a TODO in the sidebar, or in the **TODOs** panel of a chat, to read its plan
and its sub-tasks in a pop-up. It calls them **Mini tasks**. The ones that are
done are crossed off, and you can open the text of each one.

The plan is also in files, in `~/.orkovo/todos`, one folder for each task.
`plan.md` has the plan, with a tick for each sub-task, and each sub-task has a
file of its own. In the pop-up, **Open the file** opens the plan, and **Open its
file** under a sub-task opens that one. Change the file of a sub-task before it is
built, and the AI builds what you wrote. The files are not in your project, so Git
does not see them.

The plan also gives each sub-task a few checkboxes: things that must be true when
it is finished. They are under `## Checklist` in the file of the sub-task. Add,
change, remove or tick them there before the building starts. Only the boxes in
that part count.

The AI ticks each box as it gets there, and the ticks show in the file too. A
sub-task is not done while a box is open, also when the AI says it is. Orkovo then
sends the AI back to it, as often as the step allows, and after that asks you.
**Fix these** lets the AI go on with the same boxes. **Carry on anyway** finishes
the sub-task with boxes open. A sub-task without boxes works as it did before.

### Plans

A plan is a group of tasks that belong together. A task says which plan it is
part of in its **Details**, behind the three dots. On the Overview of a project,
you look at one plan at a time: how many of its tasks are done, and each of them
under **Tasks of this plan**. Switch on **Run this plan by itself**, and the next task starts when
one is done. You still get the questions.

### Jira

In the settings of a project (the cog on its Overview), press **Sign in to
Jira**. You sign in on Atlassian's own page. Choose a Jira project, and its open
issues come in as tasks: only the ones assigned to you, or all of them. Issues of the same epic
become a plan.

- Orkovo looks for changes every five minutes while you can see its window, and
  every 15 minutes while it is closed or hidden.
- Orkovo only reads, so nothing changes in Jira.
- New issues wait in **Up next**. When they stop coming in, the Overview of the
  project says so.
- An issue that is finished in Jira moves to **No longer needed**, unless work on it
  had already started.
- If signing in does not work, your company may have switched off this way of
  connecting. An Atlassian admin can allow it.

### Normal, Factory and Test

The message box on Home, in Chats and in a chat is on **Normal**, **Factory** or
**Test**. Press **Tab**, or the button in the box, to change.

| | What it does |
| --- | --- |
| **Normal** | Answers straight away. It reads the project, other folders and the web, and changes nothing |
| **Factory** | Plans, asks you, then builds and checks |
| **Test** | Opens your app or website and tries it as a person would. It changes no code |

- **It switches by itself.** Write “Can we plan a sign-up page?” or “Fix the
  total” on Normal and the box goes to Factory. A task started that way waits for
  your OK before anything is built. Press Tab to change it. This reads English only.
- **A chat splits the work.** On Home or in a new chat, Normal and Factory both
  open a chat. Ask it to make or change something, and it plans the split, says
  how it split it, and starts one task for each piece that can be built and
  checked by itself. Each task is a TODO in that chat. In a chat that is
  already open, a message sent on Factory makes one task.
- **When a task waits for your OK.** A task that the chat starts by itself waits
  for your OK before anything is built. If you picked Factory yourself, the tasks
  from your first message follow the project’s setting for that OK.
- **You can stay in Normal.** If you chose Normal with Tab, the chat offers
  **Do it in Factory** and starts nothing. Asking it to
  [add tasks](#add-tasks-by-asking) only adds them.
- **Normal is made to be quick.** A new chat on Factory is this quick chat too.
  Claude answers with Sonnet at low effort, and
  leaves out your Claude Code hooks and connected services. Commands you denied
  stay denied. After an answer it waits 5 minutes for your next message.
- **Test shows what it found.** Say what to try, such as “sign up and book a
  time”. You watch it in the [live view](#live-view), and get a card for each
  problem. **Fix these** makes a Factory task that waits for your OK, and **Test
  again** tries it once more. Claude cannot edit files while it tests; the other
  AI are asked not to.
- **On the keyboard**, press Escape and then Tab, or Shift and Tab, to leave the
  box.

### Auto and Manual

The message box also has a choice for how much happens without asking you, for
one chat or one task.

| | What it does |
| --- | --- |
| **Auto** | Goes ahead without asking. After your OK on a plan it also merges and releases |
| **Manual** | Asks before it changes a file or runs a command |

Without a choice, the **Permissions** setting of [the factory](#the-factory)
counts. **Accept edits** is only listed where that setting, or the chat or task,
has it already.

- **The choice stays** with the chat or task, and the tasks that it makes get it
  too.
- **The Factory still asks.** It waits for your OK after the plan, when that is
  switched on. At Ship it asks what to do with the changes, unless Auto ships
  them by itself.
- **Auto ships by itself** when the task changes code and you agreed to its
  plan. It commits, opens a pull request, reviews it, waits for the checks,
  merges, and releases if the project makes releases. Without a remote, it only
  commits.
- **Auto still asks** before it pushes passwords, keys or personal data. It also
  asks before it merges or releases anything sensitive, such as a change to
  sign-in, payments, the deleting of data or how personal data is used, and when
  the change breaks something or goes past the plan, when someone else has a say,
  or when a check or a finding cannot be solved.
- **Normal changes nothing**, so there the choice is for the tasks the chat makes.
- **A change counts from the next step**, not for the one at work. In a chat, it
  counts from the next time the AI starts.
- **Auto does not go along to a related project.** The setting over
  there counts. Manual does go along.
- **The others** differ. In Auto, OpenAI can still ask when it has to go
  outside the folder, or before a commit or push at Ship. OpenCode asks when it
  has to go outside the folder, and on Accept edits it asks before every command.
  Google cannot ask while it works, so on Manual it skips what needs a yes, and
  at Ship what it may not do comes back as a question.

### Add things to a message

Press **+** in any message box to add pictures or documents, or to name a file of
the project. You can also paste them. Pictures show large, and documents show
their type and name. Click one to open it, and use the arrows to go through the
others.

Press the microphone to speak your message. The words land in the box, so you can
check them before you send. Your computer turns the sound into text, and may send
it to Apple or Microsoft to do that. The button only shows where the computer can
do this.

## Claude, OpenAI, Google and OpenCode

Use one of them, or all four. For each step of the factory you choose who does
it, so one can build and another can review.

| | Claude | OpenAI | Google | OpenCode |
| --- | --- | --- | --- | --- |
| Works through | [Claude Code](https://code.claude.com/docs/en/setup) | [Codex](https://github.com/openai/codex) | [Antigravity](https://antigravity.google/) | [OpenCode 2](https://opencode.ai/) |
| Plan, build, review and test | Yes | Yes | Yes | Yes |
| Chat in Orkovo | Yes | Yes | Yes | Yes |
| Asks when it needs a yes | While it works | While it works | Skips that part, then tells you | While it works |
| Answers you while it works | Yes | Yes | Yes | Yes |
| Same chat in VS Code | Yes | No | No | No |
| [Your own agents](#agents) | Yes | Yes | Yes | Yes |
| Agents of Claude Code, and artifacts on claude.ai | Yes | No | No | No |

Install the program, then open Settings and find it under **AI accounts**.

- **Claude, OpenAI and Google:** press **Sign in**. You sign in on the page of
  that company, and Orkovo never sees your password or key. All work counts
  towards your own plan there.
- **OpenCode with a key:** press **Connect a service**, choose the service and
  paste your key. The key goes on to OpenCode, which keeps it for that side only.
  Orkovo does not keep it. The service charges you as it does for any use of that
  key.
- **OpenCode with a model on your computer:** start Ollama or LM Studio. It needs
  no key. OpenCode finds the models by itself, and Orkovo lists those that can use
  tools.

OpenCode needs version 2. The one that you set up on your computer yourself, with
its keys and settings, is not used.

Under the accounts you choose your **Default AI**. It does every step where you did
not choose another one, and new chats start with it. You can change it at any time:
the steps you set yourself stay as they are, and so do tasks that already started.

### Ask another AI while it works

Claude is building and is not sure about something: can someone pay twice if they
press Pay twice? It can ask OpenAI, wait for the answer, and carry on in the same
step. The task shows the question, what the other AI is reading, and the answer.
Any of the four can ask any of the others.

This is off until you choose it. Open a step in the factory, and under **Ask
another AI while it works** choose who it can ask.

- **It only looks.** The other company's AI can read the project, and Claude can
  also read [other folders and the web](#the-factory). It cannot change
  anything, and the answers use your plan or key there.
- **At most 3 questions** each time the step is done. The AI that is asked cannot
  ask anyone else.
- **Work and Personal stay apart.** A step only asks an AI that is signed in on
  its own side. For a [folder on both sides](#one-folder-on-both-sides), Claude is
  that of the plan in use, and the others are those of the side in
  **Settings from**.
- **No answer is no problem.** If the other plan has run out, the task says so and
  the step carries on.

### When a plan runs out

The bottom left has a line for each AI you are signed in to: Claude and OpenAI.
It shows how much is used of the limit you are closest to, such as the one for 5
hours or for the week. Press it to see every limit and when each starts again.
Google and OpenCode do not tell Orkovo.

When a plan runs out during a task, the task waits and says until when. It then
carries on by itself from the step it was in, as long as Orkovo runs. Steps with
another AI go on. A chat does not carry on by itself.

A [folder on both sides](#one-folder-on-both-sides) has two Claude plans, and the
menu shows both. When the one in use runs out, the task says which, and **Carry on
with Personal** (or **Work**) lets it go on with the other. That changes the plan
in use for the whole folder. Orkovo never changes it by itself.

### Good to know

- **Google works on one side only**, because Antigravity keeps one sign-in on a
  computer.
- **OpenAI has fewer locks.** Codex only writes in the folders you allow, but
  Orkovo cannot stop it from reading other folders, also those that are closed to
  Claude.
- **OpenCode has no sandbox around commands.** It follows rules about folders,
  but a command that it runs can reach other folders, also those that are closed
  to Claude.
- **Small models may fail a step.** A step has to end with its result in a set
  form. When a model gets that wrong, Orkovo asks twice more, and then the step
  fails.
- **Cloud models of Ollama are left out.** Ollama has one account for the whole
  computer, so Work and Personal would share it.
- **Always Claude:** reading in your standards and design systems, cleaning up
  storage, and everything from claude.ai.
- **Long chats** are summed up by Claude Code, which calls it auto-compact.
  **Sum up long chats** under **Claude Code** in Settings switches that off and
  on, for each side by itself.

## Work and Personal

Every project is on one of two sides, **Work** or **Personal**, or on
[both](#one-folder-on-both-sides). You switch with the menu at the top left. Home,
the Dashboard, Chats and the list of projects then show only that side. If
something that is not in view needs you, the menu says so.

The two sides share nothing but the folders that you put on both. Each side has
its own factory, limits, [agents](#agents),
[AI accounts](#claude-openai-google-and-opencode), claude.ai connection, Obsidian vault,
Jira, standards and design systems.

**The two sides never use the same Claude, OpenAI or Google account, or the same
key in OpenCode.** The
account that Claude Code or Codex is signed in with on your computer belongs to
one side, **Work** at first. For the other side, switch to it, open Settings and
press **Sign in**. The sign-in page opens in your browser, and Orkovo never sees
your password. If you choose the account that the other side has, Orkovo does not
keep it. If the page chooses it by itself, sign out on that website in your
browser first. Accounts are told apart by their email address, so one email with
two plans counts as one account.

In OpenCode each side has keys of its own, and a key that the other side has is
refused. OpenCode does not say whose a key is, so two different keys of one
account go unnoticed. Both sides can use the models on your computer.

- **Move a project** to the other side with **Work, Personal or Both** in its
  settings (the cog on its Overview). Its notes folder, design system and Jira link
  stay behind.
- **Projects do not see across.** A project starts with no access to one on the
  other side, also when they have the same tag.
- **Chats follow the project.** A chat that began with another account goes on as
  a copy, with the account of its project's side, or of the plan in use.
- **This computer** has what counts for both: starting when you log in, and writing
  in chats of other programs. Storage is on **Health**, also for both.

### One folder on both sides

A folder can be on Work and on Personal at once, so that you can use both Claude
plans for it. It is one project, with one list of tasks. Choose **Both** when you
add it, press **Use on both sides** on the **Add a project** page for a project
that is on the other side, or choose **Both** in the project's settings.

The menu at the top left then also has **Combined**, which shows only the folders
that are on both. They show in Work and in Personal too. Such a folder has two
more choices, in its settings and under **Settings** in Combined:

- **Settings from** says whose steps, agents, limits, standards, design system, Obsidian
  vault and Jira count for it, and whose OpenAI, Google and OpenCode accounts. It is
  **Work** or **Personal**, never a mix.
- **Claude plan in use** says which plan does Claude's work, and whether claude.ai
  is used. You change it, Orkovo never does. Running work finishes on the plan it
  started with. A chat of such a folder shows whose plan it last worked with.

**Both Claude accounts can get what is in this folder's chats.** Claude keeps
chats, and what it remembers about a folder, with the account. For a folder on
both sides, Orkovo copies them to the other account, so that it can carry on
where the first one stopped. It deletes none of them, and keeps the newest of
each. Choosing one side again stops the copying, and what was copied already
stays in both accounts.

Nothing else is shared. Every other project, and each side's accounts and
settings, stay as they were.

<details>
<summary><b>Using the second account in VS Code or a terminal</b></summary>

<br>

An account of its own is a second Claude Code setup, in
`~/.orkovo/accounts/personal` or `~/.orkovo/accounts/work`. It has its own
settings, skills, agents and plugins. To use it in a terminal on macOS or Linux:

```bash
CLAUDE_CONFIG_DIR=~/.orkovo/accounts/personal claude
```

If no page opens when you sign in, press **Cancel**, run this, and then press
**Sign in** again:

```bash
CLAUDE_CONFIG_DIR=~/.orkovo/accounts/personal claude auth login
```

A new account starts without what you set up for Claude Code yourself. On that
side, **Copy my setup** under **Claude Code** in Settings copies your
`CLAUDE.md`, rules, skills, commands, agents, output styles, workflows, hooks and
other settings. It overwrites nothing. Sign-ins, keys (with the `env` block of
your settings), plugins and connected services stay behind.

</details>

## Flow maps

In the first step, the AI draws the part of your code that a task touches. Switch between
**Current** and **Planned** to see what will be new, changed or removed, and
press a box to see its code. The task has it on its **Flow map** tab, and in
[the flow pop-up](#the-flow).

A box whose file was changed names the AIs that edited it (Claude, OpenAI, Google
or OpenCode), and so does each changed file of a task. A file that only a command
changed has no name.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/readme/map-dark.webp">
    <img src=".github/readme/map-light.webp" alt="A task with its flow map: boxes from the shop to the API and the storage, new and changed ones in colour, and the changed code of one box below it" width="100%">
  </picture>
</p>

## Chats

Every Claude Code chat in your projects is in one list, together with your
[tasks](#tasks), and what needs you is on top. A task has one line there, not one
for each of its steps, and a task made from a chat is a TODO in that chat
instead. **New chat** starts one. Ask for work, and it plans it and
[splits it into tasks](#normal-factory-and-test). Open a chat to read along,
tell Claude something while it works, or carry on with an old one. Chats with
OpenAI, Google and OpenCode that you start in Orkovo are in the same list.

Each project also has its own chats, under its name in the menu, and **All
tasks** on its Overview lists them all. There you can talk to each project on its
own.

A project opens where you left it. What you typed and did not send is
still there, also after you close Orkovo. Attached files stay until you close it.
The line of a chat, or **New chat**, says **Draft** when something there was not
sent.

| Where the chat is | Read along | Send a message | Stop |
| --- | --- | --- | --- |
| Started in Orkovo | Yes | Yes. Claude, OpenAI and OpenCode read it while they work, Google when it is done | Yes |
| Working in VS Code or a terminal | Yes | With the switch on, Claude reads it at its next step | Stop it there |
| Open there, but not working | Yes | With the switch on, Claude answers in the same chat | |
| Finished | Yes | Carries on with the same chat | |

Orkovo can write in chats that are open in VS Code or a terminal after you switch
on **Write in chats that are open in VS Code or a terminal** in **Settings**,
**This computer**. It then stays one chat: what you send from Orkovo shows up
there too. This works for chats you open from then on.

For this, Orkovo adds itself to the hooks in Claude Code's own settings, and
takes itself out when you switch it off. Without it, Orkovo waits until Claude is
done there, and then carries on in a copy.

Claude sums up a long chat by itself to make room, and the chat says so. Type
`/compact` to do it now, or `/context` to see how full the chat is. A message
that Orkovo writes into a chat open in VS Code or a terminal can't run a
command, so type it there.

A chat reads line by line, like Claude Code in VS Code: what the AI says, and
every step it takes. A step has a green dot when it is done, and a red one when
it failed. A command shows four lines of what it printed. Press **Show more**
for the rest.

A code change shows right under its step, with how many lines were added and
removed. Of a long one you see the first 12 lines until you ask for all of it.
Press **Enlarge** to see it large as a split diff, with the old code on the left
and the new code on the right. Switch **Split** off to see it as one column.
**Changes** in the top bar shows every changed file of the chat together, each
with the name of the AI that the chat is with.

Screenshots and other pictures show under the step that looked at them. When
there are more than four in a row, you see three and how many more there are.
Click one to see it large, then swipe or use the arrows to go through all
pictures of the chat. Pictures whose file was deleted are left out. A task works
the same way. Links in a chat open on top of it too, with Back and Next. When a
site does not let other pages show it, you see a simple copy, or a button that
opens it in your browser.

A chat with Claude has a **Chat | Terminal** switch at the top. **Terminal**
shows the same conversation as the real Claude Code, and **Ctrl+`** switches
too, also from inside it. While Claude works or asks something there, **Chat**
shows the progress, and you write in the terminal or wait until it is done. You
stop it with **Esc**. A terminal that is not working closes when you send from
Chat, or after five minutes that nobody looks at it. When the chat is open in VS
Code or another terminal, the switch is off and says why. Chats with another AI
than Claude, and those of a task step, have no switch.

<details>
<summary><b>Questions and old chats</b></summary>

<br>

When the AI asks something in a chat that runs in Orkovo, or wants to run a
command, the [question pops up](#questions) in the chat. A question in VS Code or
a terminal is answered there.

Orkovo reads the chats that Claude Code saves on your computer. Claude Code
deletes them after 30 days, unless you set `cleanupPeriodDays` higher in your
Claude Code settings. When the chat of a finished task is gone, what you write
on that task goes straight back to Build.

</details>

## Look around

<table>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/task-dark.webp">
        <img src=".github/readme/task-light.webp" alt="A finished task: what was wrong before, what it shows now, and a list of things to check" width="100%">
      </picture>
      <br><b>Finished work</b><br>
      What changed, what to check yourself, and one button when it is good.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/related-dark.webp">
        <img src=".github/readme/related-light.webp" alt="A project connected to two related projects, with what the AI may do in each" width="100%">
      </picture>
      <br><b>Related projects</b><br>
      Projects with the same tag are connected. A cog sets what the AI may do there.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/standards-dark.webp">
        <img src=".github/readme/standards-light.webp" alt="A list of standards with their kind, tags and the projects that read them" width="100%">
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
kinds and tags, and you check the rows before they are saved. Every project of
that side reads them, unless you switch a kind off on its Context page.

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

Every project has **Artifacts** in the menu. Press **Link an artifact** there to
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
<summary><b>Health and cleaning up storage</b></summary>

<br>

**Health** in the menu shows the whole computer: whether its firewall is on, how
busy its CPU and GPU are, its memory and storage, and what kind of computer it is.
Where Orkovo can't read something, it says so. Orkovo never turns the firewall on
or off. When it is off, the page says where your system does that. An amber dot
on **Health** means storage is 90% full or more.

**Cleaning by itself.** **Clean up by itself at 90%** on Health is the switch. It
starts switched off, and Orkovo deletes nothing by itself until you switch it on.
You can switch it off again at any time.

- **When:** storage is 90% full or more and no project is busy, at most once a day.
- **What is deleted for good:** downloads kept by npm, pip, Yarn, CocoaPods,
  Homebrew, Rust and NuGet, programs that npx fetched and that are not running,
  and build files of Go and Xcode. Only what has not changed for 7 days.
  Programs download or build it again when they need it.
- **What never goes:** your own files, anything in a project folder, logs, and
  anything that is not in the list above. No AI chooses.
- When that does not make enough room, or the switch is off, Orkovo tells you with
  a notification, once a day.

**Cleaning up yourself.** On Health, press **Start looking**. Orkovo measures your
home folder, and Claude sees only names, sizes and dates, never what is in a file.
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
in Settings. Work and Personal each choose their own, and cannot use the same
one.

</details>

## How it works

The Orkovo window talks to a small server on your computer. That server starts the
Claude Code, Codex, Antigravity or OpenCode you already have, in the folder of
your project.

```mermaid
flowchart LR
    cloud(["Claude, OpenAI, Google or<br>a service in OpenCode"])
    subgraph computer["Your computer"]
        direction LR
        ai["Claude Code, Codex, Antigravity or OpenCode<br>your own sign-in or key"]
        server["Orkovo server<br>127.0.0.1"]
        window["Orkovo window"]
        projects["Your project folders"]
        data[("~/.orkovo<br>SQLite")]
        ai <--> server
        ai <--> projects
        server <--> window
        server <--> data
    end
    cloud <--> ai
    style computer fill:none,stroke:#8b949e
```

- **Your own plan.** Work runs through the Claude Code, Codex or Antigravity on
  your computer, with your own sign-in, and counts towards your own plan there.
  With [two accounts](#work-and-personal), each side counts towards its own.
- **OpenCode** gets a private server of its own for each run. Its keys, chats and
  settings are in `~/.orkovo/opencode`, one folder for each side. It gets none of
  the keys that are set in your environment, but the commands that it runs do.
- **Your data.** Settings, tasks and history are in `~/.orkovo`, in an SQLite
  database named `orkovo.db`.
- **Worktrees.** When they are on, or two tasks would work in the same folder,
  the copies the AI works in are in `~/.orkovo/worktrees`. Do not remove that
  folder while a task is unfinished: changes that are not committed yet would be
  lost.
- **Temporary folder.** What an AI clones or downloads only to look something up
  goes into a folder of its task in `~/.orkovo/tmp`. Orkovo deletes it when the
  task is finished, dismissed or removed. A stopped task keeps it. In steps that
  may run commands, using that folder is an instruction to the AI, not a lock.
- **Local only.** The server listens on `127.0.0.1` and only answers with the
  key that the app gives its own window.
- **Looking is free, private places are closed.** Claude reads files and web
  pages without asking. Other projects, the other side's chats, sign-ins and keys
  stay closed. See [Permissions](#the-factory).
- **Look only is a rule, not a lock.** The AI is told not to change a related
  project that is set to **Look only**, and Claude Code refuses it. A script that
  the AI runs could still write there.

## Which computers

| | macOS | Windows | Linux |
| --- | --- | --- | --- |
| Projects, tasks, chats, schedules, artifacts | Yes | Yes | Yes |
| Starts when you log in | Yes | Yes | Yes, on a desktop such as GNOME or KDE |
| Window to choose a folder | Yes | Yes | Needs `zenity` or `kdialog`. Without them, type the folder |
| Notifications | Yes | Yes | Needs `notify-send` |
| Desktop app | Yes | Yes | Yes, needs WebKitGTK 4.1 |
| Import .doc files | Yes | No, save as .docx | No, save as .docx |
| Health: CPU, memory, storage, what computer it is | Yes | Yes | Yes |
| Health: firewall on or off | Yes | Yes, where Windows lets it be read | With `ufw` or `firewalld` |
| Health: GPU | Yes | Yes | NVIDIA. For AMD how busy it is, without its name |
| Clean up by itself | Yes | Yes, without Homebrew, Xcode and CocoaPods | Yes, without Xcode and CocoaPods |
| Clean up storage | macOS 15 or newer | Yes | Yes |
| Live view of a website, API or document | Yes | Yes | Yes |
| Live view of an Android app | Yes | Yes | Yes |
| Live view of an iPhone app | Yes, with Xcode | No | No |
| Speak your message | Yes | Where Windows offers it | No |

- **Tried so far:** macOS, with Claude. On Windows and Linux the automatic tests
  pass, but nobody has used Orkovo on a real computer there yet. OpenAI, Google
  and OpenCode have only been tried with pretend programs, not with a real
  account or model. Speaking a
  message has not been tried with a real voice yet.
- **Screen size:** Orkovo is made for a desktop or laptop screen. There is no
  phone version.
- **Windows:** a small black window can show for a moment when you log in.
- **Linux inside Windows (WSL):** Orkovo can't start by itself or clean up
  storage there, and can't read the firewall, which Windows guards.

## Change the code

The server is plain Node with one package, for the terminal. The web app is React,
Tailwind and shadcn/ui. The desktop app is Rust with Tauri.

To try it from the code, in your browser:

```bash
git clone https://github.com/ChxisB/orkovo.git
cd orkovo/web
npm ci
npm run build                     # builds the web app into server/dist
cd ../server
npm ci --ignore-scripts           # the terminal package
node start.mjs --open
```

To build the desktop app, install
[what Tauri needs](https://v2.tauri.app/start/prerequisites/), run `npm ci` in
`web/` and `npm ci --ignore-scripts` in `server/`, and then:

```bash
cd app
npx @tauri-apps/cli@2.13.1 build
```

To check a change:

```bash
node --test server/server.test.mjs
cd web && npm run build && npm run lint
```

GitHub runs the same checks on macOS, Windows and Linux for every change. To publish
a new version, raise the version in `server/package.json` and push it to `main`. If
the checks pass, GitHub builds the app for all three and puts the files on the
[releases page](https://github.com/ChxisB/orkovo/releases).

<details>
<summary><b>Folders and test settings</b></summary>

<br>

| Folder | What is in it |
| --- | --- |
| `app/` | The desktop app, a window around the server and the web app |
| `server/` | The server. The version of Orkovo is in its `package.json` |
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
