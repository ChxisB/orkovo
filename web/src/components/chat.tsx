// A chat: reading it, one line about it in a list, the conversation, and how a new one starts. The Chats page and each project use these.
import { lazy, memo, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AppWindowIcon, FileDiffIcon, GitBranchIcon, ListChecksIcon, SquareIcon, WorkflowIcon } from 'lucide-react'
import { toast } from 'sonner'
import { AiSelect } from '@/components/ai'
import { LineRow, Quiet, Word } from '@/components/bits'
import { ChatSide } from '@/components/chat-side'
import { Added, changesOf, Diff } from '@/components/code'
import { Flow } from '@/components/flow-dialog'
import { GitPanel, useGit } from '@/components/git-panel'
import { Said } from '@/components/lines'
import { ChatLive } from '@/components/live-view'
import { begin, MessageBox, PermissionSelect, Unsent } from '@/components/message-box'
import { Back } from '@/components/page'
import { Questions, useTaskQuestion, useTomorrow, type Asked } from '@/components/question'
import { Ref } from '@/components/ref'
import { Beside, Foot, keepPlace, Log, Mine, NowLine, useEnd, usePanel, Who } from '@/components/story'
import { Button } from '@/components/ui/button'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useViewer } from '@/components/viewer'
import { usePermissionPick } from '@/hooks/use-permission-pick'
import { aiFor, go, keepSame, request, useStore, withSteps, type Chat, type ChatItem, type ChatPicture, type ChatState, type OpenChat, type Provider, type Task } from '@/lib/api'
import { aiName, clock, daysAgo, guessWork, isSnoozed, plural, questionsOf, SPACE, todosNow, wordOf, type Tone } from '@/lib/format'
import { isGiven } from '@/lib/refs'
import { cn } from '@/lib/utils'

// The terminal is large, so a chat that never shows one does not load it.
const TerminalView = lazy(() => import('@/components/terminal'))

const STATE: Record<ChatState, [string, Tone]> = { ask: ['Needs your answer', 'amber'], work: ['Working', 'blue'], open: ['Nothing running', 'plain'], stop: ['Stopped', 'plain'], done: ['Finished', 'green'] }
/** In a sentence. */
const place = (where: string) => (where === 'Terminal' ? 'a terminal' : where)

/** `watched`: the server notices chats that change in other programs. An older one does not say. */
type Answer = { chats: Chat[]; chat: (Omit<OpenChat, 'items'> & { items?: ChatItem[] }) | null; watched?: boolean }

/** Reads the list and the open chat when there is news of them, and now and then to be sure. With a `project`, the list is of that one only. */
export function useChats(id: string, project = '') {
  const [page, setPage] = useState<{ id: string; project: string; chats: Chat[]; chat: OpenChat | null }>()
  const again = useRef(async () => {})
  useEffect(() => {
    let on = true, timer = 0, turn = 0, last = '', readAt = 0, reading = false, heard = false
    let chat: OpenChat | null = null
    // News can come many times a second, so a read waits until some time has passed since the last one. The wait counts
    // from that read, so news that keeps coming can't push the next one away for ever. A list alone can wait longer.
    const soon = () => {
      clearTimeout(timer)
      timer = window.setTimeout(read, Math.max(0, readAt + (id ? 600 : 5000) - Date.now()))
    }
    const read = async () => {
      clearTimeout(timer)
      const mine = ++turn
      readAt = Date.now()
      reading = true
      heard = false
      const query = new URLSearchParams({ ...(project && { project }), ...(id && { open: id, ...(chat && { from: String(chat.from), have: chat.version }) }) })
      // When Orkovo stopped, the line at the top of the page says so.
      const next = await request<Answer>('GET', `/chats?${query}`).catch(() => null)
      if (!on || mine !== turn) return
      reading = false
      const text = JSON.stringify(next)
      if (next && text !== last) {
        const before: ChatItem[] = chat?.items ?? []
        const items = next.chat?.items ? keepSame(before, next.chat.items) : before
        chat = next.chat && { ...next.chat, items }
        setPage({ id, project, chats: next.chats, chat })
        last = text
      }
      if (document.hidden) return
      // News that came during the read may be newer than its answer.
      if (heard) return soon()
      // A read to be sure, for what no news tells. A message is only found to be lost when the server is asked.
      timer = window.setTimeout(read, chat?.waiting.some((message) => !message.lost) ? 1500 : next?.watched ? 15_000 : 3000)
    }
    // While a read is under way, the next one is planned when it is done. Otherwise a slow one would never get through.
    const news = () => {
      if (document.hidden) return
      heard = true
      if (!reading) soon()
    }
    const seen = () => void (document.hidden ? clearTimeout(timer) : read())
    again.current = read
    read()
    addEventListener('orkovo-chats', news)
    document.addEventListener('visibilitychange', seen)
    return () => ((on = false), clearTimeout(timer), removeEventListener('orkovo-chats', news), document.removeEventListener('visibilitychange', seen))
  }, [id, project])
  // A chat is numbered when it is first listed, which no news of the state tells. A link to it would stay plain text.
  const { state, refresh } = useStore()
  const behind = page?.chats.some((item) => item.ref?.startsWith('C-') && !isGiven(item.ref, state.refs))
  useEffect(() => {
    if (behind) refresh()
  }, [behind, refresh])
  // Just after a switch, what was read last is still of the project before.
  return { chats: page?.project === project ? page.chats : undefined, chat: page?.id === id ? page.chat : undefined, again }
}

export function timeOf({ state, at }: Pick<Chat, 'state' | 'at'>) {
  const minutes = Math.floor((Date.now() - Date.parse(at)) / 60_000)
  if (state !== 'done') return minutes < 1 ? 'Now' : minutes < 60 ? `${minutes} min` : minutes < 24 * 60 ? `${Math.floor(minutes / 60)} h` : plural(Math.floor(minutes / 60 / 24), 'day')
  const days = daysAgo(at)
  return days < 2 ? clock(at) : new Date(at).toLocaleDateString('en-GB', days < 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' })
}

/** How many TODOs of a chat are done. Nothing for a chat without any. */
export function TodoCount({ chat, icon }: { chat: Chat; icon?: boolean }) {
  const todos = useStore().state.tasks.filter((task) => task.chat === chat.id && task.status !== 'dismissed')
  if (!todos.length) return null
  const done = todos.filter((task) => task.status === 'done').length
  return (
    <span className="flex shrink-0 items-center gap-1 text-xs font-normal text-muted-foreground tabular-nums" title={`${done} of ${todos.length} TODOs done`}>
      {icon && <ListChecksIcon aria-hidden className="size-3.5" />}
      {done}/{todos.length}<span className="sr-only"> TODOs done</span>
    </span>
  )
}

/** One chat in a list. */
export function ChatRow({ chat, todo }: { chat: Chat; /** A TODO of it that the line speaks for. */ todo?: Task }) {
  const word = todo && wordOf(todo)
  return (
    <LineRow>
      <a href={`#/chats/${chat.id}`} title={chat.title} className='min-w-0 truncate font-medium outline-none after:absolute after:inset-0 after:rounded-[10px] focus-visible:after:ring-3 focus-visible:after:ring-ring/50'>{chat.title}</a>
      <span className="mr-auto min-w-24 shrink-0 truncate text-[13px] text-muted-foreground">{chat.project}{chat.provider && `, ${aiName(chat.provider)}`}</span>
      <span className="flex shrink-0 items-center gap-3">
        {/* Above the link of the row, which covers all of it. */}
        <Ref value={chat.ref} className="relative z-10" />
        {/* A folder on both sides: whose plan it last worked with. */}
        {chat.side && !chat.foreign && <span className="shrink-0 text-xs text-muted-foreground"><span className="sr-only">Plan: </span>{SPACE[chat.side].name}</span>}
        <Unsent id={chat.id} />
        <TodoCount chat={chat} icon />
        {chat.state === 'ask' ? <Word tone="amber">Answer</Word> : word ? <Word tone={word.tone} live={word.live}>{word.label}</Word> : chat.state === 'work' ? <Word tone="blue" live>Working</Word> : <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{timeOf(chat)}</span>}
      </span>
    </LineRow>
  )
}

/** Before a chat has started: the question, and the box to write in. `draft` names what was typed and not sent. */
export function ChatStart({ draft, project, at, left }: { draft: string; project: { id: string; name: string }; /** The address the chats live under. */ at?: string; left?: ReactNode }) {
  const { state, space, send } = useStore()
  // Who it starts with is up to the side of the project, not the one you are on.
  const full = state.projects.find((item) => item.id === project.id)
  const [picked, setProvider] = useState<Provider>()
  const provider = picked ?? state.spaces[full?.space ?? space].provider
  const name = aiName(provider)
  const [permissions, setPermissions] = usePermissionPick(project.id)
  const who = (
    <>
      {full && <PermissionSelect value={permissions} follows={full.factory.permissions} onChange={setPermissions} />}
      <AiSelect quiet label="Who you chat with" accounts={full && aiFor(state, full)} value={provider} onChange={setProvider} />
    </>
  )
  return (
    // In the middle of the window. In one that is too low for it, it scrolls.
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="my-auto pb-20">
        <h2 className="mb-3 px-6 text-center text-[22px] leading-snug font-semibold tracking-tight">What should {name} do?</h2>
        <Foot>
          <MessageBox
            id={draft} label={`Message ${name}`} placeholder="Ask anything, or say what to make" project={project}
            left={left}
            modes={{ normal: who, factory: who }}
            onSend={(message) => begin(message, { project: project.id, provider, permissions, send, at })}
          />
        </Foot>
      </div>
    </div>
  )
}

/** The open chat: what was said, and the box to answer in. */
export function Conversation({ chat, again, at = '/chats', notice }: { chat: OpenChat; again: () => Promise<void>; /** The address the chats live under. */ at?: string; /** Shown under the top line. */ notice?: ReactNode }) {
  const { state, send } = useStore()
  const [older, setOlder] = useState<{ from: number; items: ChatItem[] }>()
  const [busy, setBusy] = useState(false)
  const side = usePanel()
  const git = useGit(chat, side.id === 'git')
  const end = useEnd()
  // The server does not know the pictures of a message that still waits.
  const { onClick, viewer } = useViewer(() => request<{ pictures: ChatPicture[] }>('GET', `/chats/${chat.id}/pictures`).then(({ pictures }) => [...pictures, ...chat.waiting.flatMap((message) => message.pictures ?? [])]))

  const from = older?.from ?? chat.from
  const away = chat.where !== 'Orkovo'
  const live = chat.state === 'work' || chat.state === 'ask'
  const where = place(chat.where)
  const name = aiName(chat.provider)
  const nextRead = chat.provider === 'google' ? 'when it is done with this' : 'at its next step'

  // A chat whose terminal still runs opens in it. Nothing is saved about the view.
  const { terminal } = chat
  const [picked, setView] = useState<View>(() => (terminal?.running ? 'terminal' : 'chat'))
  const view = terminal ? picked : 'chat'
  // While Claude answers here, the terminal can be picked, and opens when it is done.
  const off = view === 'chat' && !terminal?.running && !(live && !away) ? terminal?.reason : undefined
  // While Claude works or asks in the terminal, nothing can be sent from here.
  const inTerminal = Boolean(terminal?.running) && live
  useEffect(() => {
    if (!terminal) return
    const key = (event: KeyboardEvent) => {
      if (!event.ctrlKey || event.altKey || event.metaKey || event.repeat || (event.code !== 'Backquote' && event.key !== '`')) return
      event.preventDefault()
      if (off) toast(off)
      else setView(view === 'chat' ? 'terminal' : 'chat')
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  })
  // Back from the terminal, the message box takes the cursor: what had it is gone.
  const talk = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (view === 'chat' && document.activeElement === document.body) talk.current?.querySelector<HTMLElement>(`textarea[aria-label="Message ${name}"]`)?.focus()
  }, [view, name])

  const post = async (what: string, body: object = {}) => {
    const answer = await request<{ id?: string }>('POST', `/chats/${chat.id}/${what}`, body)
    end.atEnd.current = true
    if (answer.id && answer.id !== chat.id) go(`${at}/${answer.id}`)
    else await again()
  }
  const press = async (work: () => Promise<void>) => {
    setBusy(true)
    await work().catch((error: Error) => toast.error(error.message))
    setBusy(false)
  }
  const showEarlier = async () => {
    const more = await request<{ from: number; items: ChatItem[] }>('GET', `/chats/${chat.id}/earlier?before=${from}`)
    keepPlace(end.box.current!, () => setOlder({ from: more.from, items: [...more.items, ...(older?.items ?? [])] }))
  }

  const changes = useMemo(() => changesOf([...(older?.items ?? []), ...chat.items], [chat.provider ?? 'claude']), [older, chat.items, chat.provider])
  // The AI is named where it starts to speak after the person.
  const items = [...(older?.items ?? []), ...chat.items]
  let mine = true // the person spoke last
  const opens = items.map((item) => {
    const spoke = item.kind === 'claude' || item.kind === 'step'
    const first = spoke && mine
    if (spoke || item.kind === 'me') mine = !spoke
    return first
  })
  // From a Normal chat to the Factory: what Claude said is work, or what was typed here in Factory mode.
  const toFactory = (body: { text?: string; title?: string; later?: boolean }) => request<{ id: string; again?: boolean }>('POST', `/chats/${chat.id}/factory`, { ...body, work: guessWork(body.text ?? body.title ?? '') })
  const doIt = (title: string, later?: boolean) => press(async () => {
    await toFactory({ title, later })
    await again()
  })
  // A chat of a task goes by the choice of the task. Elsewhere, the chat can do what that program lets it do.
  const project = state.projects.find((item) => item.id === chat.projectId)
  const permission = !away && !chat.task && project && (
    <PermissionSelect value={chat.permissions} follows={project.factory.permissions} onChange={(permissions) => press(async () => {
      await request('PATCH', `/chats/${chat.id}`, { permissions })
      await again()
    })} />
  )
  // Elsewhere there is no Normal to offer either.
  const modes = chat.mode && !away ? { normal: permission, factory: permission } : undefined

  // What Claude asks here, then what the TODOs of this chat ask, the one that waits longest first.
  const taskQuestion = useTaskQuestion()
  const tomorrow = useTomorrow()
  const taskOf = (id?: string) => state.tasks.filter((task) => task.id === id)
  // The TODOs panel lists the task that the chat is of and those made from it, so the count, the flow and the status word do too.
  const listed = [...new Set([chat.task?.id, ...(chat.todos ?? [])])].flatMap(taskOf)
  // A reply that ended is not the end of its TODOs, so an open one speaks for the chat.
  const now = ['ask', 'work'].includes(chat.state) ? undefined : todosNow(listed.map((task) => withSteps(state, task)))
  const [status, tone] = now ? [now.label, now.tone] : STATE[chat.state]
  const parent = taskOf(chat.task?.id)[0]?.chat
  const todos = [...new Set((chat.todos ?? []).flatMap(taskOf).flatMap((task) => [task, ...task.runs.flatMap((run) => taskOf(run.childId))]))]
  const waiting = todos
    .flatMap((task) => questionsOf(task).filter((run) => run.id !== chat.question?.run && !isSnoozed(run)).map((run) => ({ task, run })))
    .sort((a, b) => (a.run.askedAt ?? '').localeCompare(b.run.askedAt ?? ''))
  const { question } = chat
  const asks = question?.run ? chat.task : undefined // this chat is of a step of a task
  // The chat is not told that its question was put off. The run of the task is.
  const asking = taskOf(asks?.id)[0]?.runs.find((run) => run.id === question?.run)
  const asked: Asked[] = [
    ...(question ? [{
      ...question, key: question.id, name,
      plan: question.kind === 'plan' ? taskOf(asks?.id).map((task) => withSteps(state, task))[0] : undefined,
      onAnswer: (text: string) => press(() => post('send', { text, question: question.id })),
      snoozed: asking && isSnoozed(asking),
      onTomorrow: asks && (() => tomorrow(asks.id, question.run!)),
    }] : []),
    ...waiting.map(({ task, run }) => taskQuestion(withSteps(state, task), run, `From the TODO “${task.title}”`)),
  ]

  // A dismissed one is not counted, as in the list of chats.
  const counted = listed.filter((task) => task.status !== 'dismissed')
  const done = counted.filter((task) => task.status === 'done').length
  const added = changes.reduce((sum, file) => sum + file.added, 0)
  const removed = changes.reduce((sum, file) => sum + file.removed, 0)
  const panels = [
    {
      id: 'todos', name: 'TODOs', icon: ListChecksIcon, width: 340,
      count: counted.length > 0 && <>{done}<span aria-hidden>/</span><span className="sr-only"> of </span>{counted.length}<span className="sr-only"> done</span></>,
      view: <ChatSide at={`/chats/${chat.id}/side`} stamp={chat.version} />,
    },
    { id: 'live', name: 'Live view', icon: AppWindowIcon, width: 620, view: <ChatLive id={chat.id} live={chat.live} again={again} /> },
    {
      id: 'flow', name: 'Flow', icon: WorkflowIcon, width: 520, whole: true,
      view: <div className="flex h-full flex-col"><Flow tasks={listed.map((task) => withSteps(state, task))} own={`/chats/${chat.id}/changes`} stamp={chat.version} ownBy={chat.provider ?? 'claude'} /></div>,
    },
    {
      id: 'changes', name: 'Changes', icon: FileDiffIcon, width: 640,
      // A long chat is only partly read, so its sum would be too low.
      count: from === 0 && changes.length > 0 && <Added added={added} removed={removed} />,
      view: from > 0 && !changes.length
        ? <p className="px-5 py-6 text-sm text-muted-foreground">No changes in the messages shown. Show earlier messages to see older ones.</p>
        : <Diff files={changes} />,
    },
    // Only for a folder with Git.
    ...(git.state ? [{
      id: 'git', name: 'Git', icon: GitBranchIcon, width: 420,
      count: (git.state.ahead > 0 || git.state.behind > 0) && <><span aria-hidden>{[git.state.ahead && `↑${git.state.ahead}`, git.state.behind && `↓${git.state.behind}`].filter(Boolean).join(' ')}</span><span className="sr-only">{[git.state.ahead && `${git.state.ahead} ahead`, git.state.behind && `${git.state.behind} behind`].filter(Boolean).join(', ')}</span></>,
      view: <GitPanel git={git.state} tools={git} live={live} />,
    }] : []),
  ]

  const top = (
    <>
      <header className="@container flex min-h-[58px] shrink-0 items-center gap-2 border-b px-3 py-2">
        <SidebarTrigger className="text-muted-foreground" />
        {parent && <Back chat={parent} />}
        <div className="mr-auto min-w-0">
          <h1 title={chat.title} className="truncate text-sm font-semibold">{chat.title}</h1>
          <p className="flex items-center gap-2 overflow-hidden text-xs whitespace-nowrap text-muted-foreground">
            {/* First, so that a narrow window does not cut it off. */}
            <Ref value={chat.ref} className="-mx-1" />
            <a href={`#/projects/${chat.projectId}`} className="truncate rounded outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset">{chat.project}</a>
            <Word tone={tone} live={tone === 'blue'}>{status}</Word>
            {away && <span className="truncate">{chat.state === 'done' || chat.state === 'stop' ? 'Was' : live ? 'Also' : ''} {live || chat.state === 'done' || chat.state === 'stop' ? 'open' : 'Open'} in {where}</span>}
            {chat.side && !chat.foreign && <span className="truncate">{SPACE[chat.side].name} plan</span>}
          </p>
        </div>
        {terminal && <ViewSwitch view={view} off={off} onView={setView} />}
        <div role="group" aria-label="Show beside the chat" className="flex shrink-0 gap-0.5 rounded-[11px] border p-0.5">
          {panels.map(({ id, name, icon: Icon, count }) => (
            <Button key={id} data-panel={id} variant="ghost" size="sm" aria-pressed={side.id === id} title={name} onClick={() => side.flip(id)} className="h-7 rounded-[9px] px-2 text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground">
              <Icon />
              <span className="@max-[56rem]/chat:sr-only">{name}</span>
              {count && <span className="text-xs font-normal tabular-nums">{count}</span>}
            </Button>
          ))}
        </div>
        {chat.task && <Quiet asChild><a href={`#/tasks/${chat.task.id}`}>Open task</a></Quiet>}
        {/* In the terminal, Claude is stopped with Esc. */}
        {live && !away && !inTerminal && view === 'chat' && <Quiet disabled={busy} onClick={() => press(() => post('stop'))}><SquareIcon />{chat.task ? 'Stop task' : 'Stop'}</Quiet>}
      </header>
      {notice}
    </>
  )

  return (
    <>
      <Beside side={side} top={top} panels={panels}>
        {/* Only hidden behind the terminal, so what was typed, opened and scrolled stays. */}
        <div ref={talk} className={view === 'chat' ? 'contents' : 'hidden'}>
        <Log end={end} onClick={onClick}>
          {from > 0 && <Button variant="ghost" size="sm" disabled={busy} className="self-center text-muted-foreground" onClick={() => press(showEarlier)}>Show earlier messages</Button>}
          {/* A step has its own key, so what was opened in it stays open when lines are added. */}
          {items.map((item, index) => {
            const key = item.kind === 'step' ? item.id : index - (older?.items.length ?? 0)
            if (!isTodo(item)) return <Item key={key} item={item} provider={chat.provider} first={opens[index]} onFactory={doIt} />
            // Those that were made one after the other are one line, drawn where the first is.
            if (index && isTodo(items[index - 1])) return null
            const end = items.findIndex((other, at) => at > index && !isTodo(other))
            const made = items.slice(index, end < 0 ? undefined : end)
            return <Button key={key} variant="link" size="sm" className="h-auto self-start p-0 text-left text-[13px] font-normal whitespace-normal text-muted-foreground underline hover:text-foreground" onClick={() => side.show('todos')}>{todosLine(made)}</Button>
          })}
          {chat.text && <>{mine && <Who provider={chat.provider} />}<Said writing item={{ kind: 'claude', at: '', text: chat.text }} name={name} /></>}
          {chat.waiting.map((message, index) => <Mine key={index} {...message} under={message.lost || !chat.items.length ? '' : chat.state === 'open' ? 'On its way' : `${name} reads this ${nextRead}`} />)}
          {chat.waiting.some((message) => message.lost) && (
            <div className="flex flex-wrap items-center justify-end gap-2 text-[13px] text-muted-foreground">
              <p className="min-w-0 flex-1 basis-72 text-right">{!away || !(live || chat.state === 'open') ? `${name} stopped before it read this.` : live ? `Claude did not get this. The chat was already open in ${where} before you let Orkovo write there. When Claude is done, you can carry on in a copy.` : `Claude did not get this. The chat was already open in ${where} before you let Orkovo write there.`}</p>
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => press(() => post('forget'))}>Remove</Button>
              {!(away && live) && <Button variant="outline" size="sm" disabled={busy} onClick={() => press(() => post('send', { lost: true }))}>{chat.state === 'open' ? 'Carry on in a copy' : 'Send again'}</Button>}
            </div>
          )}
          {chat.problem && <p role="alert" className="rounded-lg border border-tone-red-line bg-tone-red-bg px-3.5 py-2.5 text-sm wrap-anywhere text-tone-red-fg">{chat.problem}</p>}
          {chat.state === 'ask' && !chat.question && (
            <Card title={`Claude needs you in ${terminal?.running ? 'the terminal' : where}`} about="It asks something there. After your answer, this chat goes on.">
              {terminal?.running && <Button size="sm" className="mt-3" onClick={() => setView('terminal')}>Open Terminal</Button>}
            </Card>
          )}
          {chat.state === 'work' && <NowLine>{chat.doing}</NowLine>}
        </Log>

        <Foot>
      <Questions items={asked} />
      <MessageBox
        id={chat.id} label={`Message ${name}`} project={chat.projectId ? { id: chat.projectId, name: chat.project } : undefined}
        placeholder={chat.question ? `Type your own answer, or tell ${name} something else` : `Message ${name}`} modes={inTerminal ? undefined : modes} start="normal"
        off={inTerminal ? 'Claude is working in the terminal. Write there, or wait until it is done.' : undefined}
        right={<>{!modes && !inTerminal && permission}{chat.provider && <span className="px-1 text-[13px] text-muted-foreground">{name}</span>}</>}
        hint={inTerminal ? undefined : chat.state === 'open' && chat.foreign ? `Open in ${where} with an account that this project does not use, so sending from here carries on in a copy.`
            : (live || chat.state === 'open') && away && !chat.synced && !state.joinChats
          ? <>{live ? `Claude is working in ${where}. When it is done, you can carry on here in a copy.` : `Open in ${where}, so sending from here carries on in a copy.`} <a href="#/settings/computer" className="underline underline-offset-4 hover:text-foreground">Keep one chat instead</a></>
          : live ? `${away ? `Open in ${where}. ` : ''}${name} reads your message ${nextRead}.` : chat.state === 'open' ? (chat.synced ? `Open in ${where}. Your message goes into the same chat.` : `Open in ${where} since before you let Orkovo write there, so sending from here carries on in a copy. Reopen it there to keep one chat.`) : chat.state === 'stop' ? 'Stopped. Send a message to carry on.' : modes ? undefined : 'Send a message to carry on with this chat.'}
        onSend={async (message) => {
          if (message.mode === 'test') return begin(message, { project: chat.projectId, send })
          if (message.mode !== 'factory') return post('send', { ...message, work: guessWork(message.text), question: chat.question?.id })
          // No line in the chat tells that a typed one was there already.
          if ((await toFactory(message)).again) toast(`“${message.text.trim()}” is on the list already.`)
          await again()
          // The chat stays, and the new TODO shows beside it. A closed panel would hide that it was made.
          side.show('todos')
        }}
      />
        </Foot>
        </div>
        {view === 'terminal' && (
          <Suspense fallback={<div className="flex-1 bg-[#282c34]" />}>
            <TerminalView id={chat.id} at={at} running={Boolean(terminal?.running)} onLeave={() => setView('chat')} />
          </Suspense>
        )}
      </Beside>
      {viewer}
    </>
  )
}

/** A line that a task was made of. It is a TODO beside the chat, so the chat only says that it was added. */
const isTodo = (item: ChatItem) => item.kind === 'factory' && Boolean(item.taskId)

/** What that line says: how many TODOs are new, and how many were there already. */
function todosLine(made: ChatItem[]) {
  const again = made.filter((one) => one.kind === 'factory' && one.again).length
  const fresh = made.length - again
  const added = !fresh
    ? `${again === 1 ? 'That TODO was' : `Those ${again} TODOs were`} there already`
    : `${plural(fresh, 'TODO')} added${again ? `, ${again} ${again === 1 ? 'was' : 'were'} there already` : ''}`
  const waits = made.every((one) => one.kind === 'factory' && one.starts)
  return `${added}${waits ? `. Nothing is done until you start ${made.length === 1 ? 'it' : 'them'}.` : again ? '.' : ''}`
}

const Item = memo(function Item({ item, provider, first, onFactory }: { item: ChatItem; provider?: Provider; /** The AI starts to speak here. */ first: boolean; onFactory: (title: string, later?: boolean) => void }) {
  const name = aiName(provider)
  if (item.kind === 'me') return <Mine {...item} under={item.read ? `Read by ${name}` : ''} />
  // One that has a task is not drawn here, so this is an offer.
  if (item.kind === 'factory') return (
    <div className="flex flex-col items-center gap-2 text-center text-[13px] text-muted-foreground">
      <p className="wrap-anywhere">{item.later ? `A task to add: “${item.text}”.` : `This is work for the Factory: “${item.text}”. Normal changes nothing.`}</p>
      <Button variant="outline" size="sm" onClick={() => onFactory(item.text, item.later)}>{item.later ? 'Add the task' : 'Do it in Factory'}</Button>
    </div>
  )
  return <>{first && <Who provider={provider} />}<Said item={item} name={name} /></>
}, (a, b) => a.item === b.item && a.provider === b.provider && a.first === b.first)

type View = 'chat' | 'terminal'
/** The same chat as messages, or as the real Claude Code. `off` says why there is no terminal now. */
function ViewSwitch({ view, off, onView }: { view: View; off?: string; onView: (view: View) => void }) {
  return (
    <div role="group" aria-label="View" className="flex gap-0.5 rounded-[10px] bg-sidebar-accent p-0.5">
      {(['chat', 'terminal'] as const).map((one) => {
        const why = one === 'terminal' ? off : undefined
        return (
          <Tooltip key={one}>
            <TooltipTrigger asChild>
              {/* Not disabled, so the keyboard reaches it and reads why. */}
              <button type="button" aria-pressed={view === one} aria-disabled={why ? true : undefined} onClick={(event) => (why ? event.preventDefault() : onView(one))} className={cn('h-7 rounded-lg px-3 text-[13px] text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:bg-background aria-pressed:font-medium aria-pressed:text-foreground aria-pressed:shadow-sm', why ? 'opacity-45' : 'hover:text-foreground')}>{one === 'chat' ? 'Chat' : 'Terminal'}</button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{why ?? 'Ctrl+` switches views'}</TooltipContent>
          </Tooltip>
        )
      })}
    </div>
  )
}

function Card({ title, about, children }: { title: string; about?: string; children?: ReactNode }) {
  return (
    <div role="group" aria-label={title} className="rounded-2xl border bg-card px-5 py-4 text-sm">
      <h2 className="text-[17px] leading-6 font-medium wrap-anywhere">{title}</h2>
      {about && <p className="text-muted-foreground wrap-anywhere">{about}</p>}
      {children}
    </div>
  )
}
