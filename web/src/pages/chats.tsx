import { memo, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { ArrowUpIcon, CheckIcon, ChevronRightIcon, FileIcon, FolderIcon, PaperclipIcon, PlusIcon, SearchIcon, SquareIcon, TerminalIcon, XIcon } from 'lucide-react'
import { toast } from 'sonner'
import { AiSelect, AiTile } from '@/components/ai'
import { Chip, Pick, useClock } from '@/components/bits'
import { CodeBox, difference } from '@/components/code'
import { MOST_BYTES, toBase64 } from '@/components/drop-files'
import { Markdown } from '@/components/markdown'
import { Bar } from '@/components/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Links, Pictures, Viewer, WithLinks, thingsAt, type Shown } from '@/components/viewer'
import { go, request, useStore, type Chat, type ChatItem, type ChatPicture, type ChatQuestion, type ChatState, type OpenChat, type Provider } from '@/lib/api'
import { aiName, clock, plural, type Tone } from '@/lib/format'
import { cn } from '@/lib/utils'

const STATE: Record<ChatState, [string, Tone]> = { ask: ['Needs you', 'amber'], work: ['Working', 'blue'], open: ['Nothing running', 'plain'], stop: ['Stopped', 'plain'], done: ['Finished', 'green'] }
/** Keeps the conversation and the message box in line, with or without a scroll bar. */
const EDGES = 'px-6 [scrollbar-gutter:stable_both-edges] [scrollbar-width:thin]'
/** In a sentence. */
const place = (where: string) => (where === 'Terminal' ? 'a terminal' : where)

type Answer = { chats: Chat[]; chat: (Omit<OpenChat, 'items'> & { items?: ChatItem[] }) | null }

/** Reads the list and the open chat again and again. Chats in other programs change without telling Orkovo. */
function useChats(id: string) {
  const [page, setPage] = useState<{ id: string; chats: Chat[]; chat: OpenChat | null }>()
  const again = useRef(async () => {})
  useEffect(() => {
    let on = true, timer = 0, turn = 0, last = ''
    let chat: OpenChat | null = null
    const read = async () => {
      clearTimeout(timer)
      const mine = ++turn
      const query = new URLSearchParams(id ? { open: id, ...(chat && { from: String(chat.from), have: chat.version }) } : {})
      // When Orkovo stopped, the line at the top of the page says so.
      const next = await request<Answer>('GET', `/chats?${query}`).catch(() => null)
      if (!on || mine !== turn) return
      const text = JSON.stringify(next)
      if (next && text !== last) {
        const before: ChatItem[] = chat?.items ?? []
        // What stayed the same keeps its object, so only new messages are drawn again.
        const items = next.chat?.items?.map((item, at) => (JSON.stringify(item) === JSON.stringify(before[at]) ? before[at] : item)) ?? before
        chat = next.chat && { ...next.chat, items }
        setPage({ id, chats: next.chats, chat })
        last = text
      }
      if (!document.hidden) timer = window.setTimeout(read, chat?.where === 'Orkovo' && chat.state === 'work' ? 600 : 1500)
    }
    const seen = () => void (document.hidden || read())
    again.current = read
    read()
    document.addEventListener('visibilitychange', seen)
    return () => ((on = false), clearTimeout(timer), document.removeEventListener('visibilitychange', seen))
  }, [id])
  return { chats: page?.chats, chat: page?.id === id ? page.chat : undefined, again }
}

const midnight = new Intl.DateTimeFormat('en-CA')
const daysAgo = (iso: string) => Math.round((Date.parse(midnight.format(new Date())) - Date.parse(midnight.format(new Date(iso)))) / 864e5)
function groupOf({ state, at }: Chat) {
  if (state !== 'done') return 'Live now'
  const days = daysAgo(at)
  return days < 1 ? 'Earlier today' : days < 2 ? 'Yesterday' : days < 7 ? 'Last 7 days' : 'Older'
}
function timeOf({ state, at }: Chat) {
  const minutes = Math.floor((Date.now() - Date.parse(at)) / 60_000)
  if (state !== 'done') return minutes < 1 ? 'Now' : minutes < 60 ? `${minutes} min` : minutes < 24 * 60 ? `${Math.floor(minutes / 60)} h` : plural(Math.floor(minutes / 60 / 24), 'day')
  const days = daysAgo(at)
  return days < 2 ? clock(at) : new Date(at).toLocaleDateString('en-GB', days < 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' })
}

export default function ChatsPage({ id = '', projectId }: { id?: string; projectId?: string }) {
  const { state, projects, space, setSpace, tag } = useStore()
  const fresh = id === 'new'
  const { chats, chat, again } = useChats(fresh ? '' : id)
  const [search, setSearch] = useState('')
  const [only, setOnly] = useState('all')
  useClock()
  const mine = chats?.filter((item) => projects.some((project) => project.id === item.projectId))
  const filter = projects.some((project) => project.id === only) ? only : 'all'
  const shown = mine?.filter((item) => (filter === 'all' || item.projectId === filter) && `${item.title} ${item.project}`.toLowerCase().includes(search.trim().toLowerCase()))
  const first = mine && (mine[0]?.id ?? 'new')
  // Opening a chat of the other side takes you there.
  const projectOf = id && chats?.find((item) => item.id === id)?.projectId
  const side = state.projects.find((project) => project.id === projectOf)?.space
  useEffect(() => {
    if (side) setSpace(side)
  }, [id, side, setSpace])
  useEffect(() => {
    if (!id && first) location.replace(`#/chats/${first}`)
  }, [id, first])

  return (
    <>
      <Bar crumb="Chats" top={<Button asChild size="sm"><a href="#/chats/new"><PlusIcon />New chat</a></Button>} />
      <div className="flex min-h-0 flex-1">
        <section aria-label="All chats" className="flex w-80 shrink-0 flex-col border-r">
          <div className="flex flex-col gap-2 p-4 pb-2.5">
            <div className="relative"><SearchIcon aria-hidden className="absolute top-2.5 left-3 size-4 text-muted-foreground" /><Input type="search" aria-label="Search chats" placeholder="Search chats" value={search} onChange={(event) => setSearch(event.target.value)} className="pl-9" /></div>
            <Select value={filter} onValueChange={setOnly}>
              <SelectTrigger aria-label="Project" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">All projects</SelectItem>{projects.map((project) => <SelectItem key={project.id} value={project.id}>{project.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="relative flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-2 pb-4 [scrollbar-width:thin]">
            {[...Map.groupBy(shown ?? [], groupOf)].map(([name, items]) => (
              <div key={name}>
                <h2 className="px-3 py-1 text-xs text-muted-foreground">{name}</h2>
                <ul className="mt-0.5 flex flex-col gap-0.5">{items.map((item) => <li key={item.id}><ChatRow chat={item} on={item.id === id} /></li>)}</ul>
              </div>
            ))}
            {shown?.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground">{mine?.length ? 'No chats match. Try another word or project.' : `No chats in your ${tag || space} projects yet.`}</p>}
          </div>
        </section>
        <section aria-label={fresh ? 'New chat' : chat?.title ?? 'Chat'} className="flex min-w-0 flex-1 flex-col">
          {fresh ? <NewChat wanted={projectId ?? mine?.[0]?.projectId} />
            : chat ? <Conversation key={chat.id} chat={chat} again={() => again.current()} />
            : chat === null && id ? <Middle title="This chat is gone" about="Claude Code removes old chats after a while, or its project was removed from Orkovo." />
            : <Middle><Spinner aria-label="Loading" className="size-5" /></Middle>}
        </section>
      </div>
    </>
  )
}

function ChatRow({ chat, on }: { chat: Chat; on: boolean }) {
  return (
    <a href={`#/chats/${chat.id}`} aria-current={on || undefined} className={cn('flex flex-col gap-0.5 rounded-[10px] px-3 py-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50', on ? 'bg-sidebar-accent' : 'hover:bg-muted')}>
      <span className="flex items-center gap-2 text-sm leading-5">
        {chat.provider && <><AiTile provider={chat.provider} /><span className="sr-only">{aiName(chat.provider)}:</span></>}
        <span className="min-w-0 flex-1 truncate font-medium" title={chat.title}>{chat.title}</span>
        {chat.state === 'ask' && <Chip tone="amber" className="h-5">Needs you</Chip>}
        {chat.state === 'work' && <Live label="Working" />}
      </span>
      <span className="flex gap-2 text-[13px] leading-5 text-muted-foreground">
        <span className="min-w-0 flex-1 truncate">{chat.project} · {chat.where.replace('the ', '')}</span>
        <span className="tabular-nums">{timeOf(chat)}</span>
      </span>
    </a>
  )
}
const Live = ({ label }: { label?: string }) => <span role={label && 'img'} aria-label={label} title={label} className="size-2 shrink-0 rounded-full bg-tone-blue motion-safe:animate-pulse" />

function Middle({ title, about, children }: { title?: string; about?: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3.5 p-6 text-center">
      {title && <h1 className="text-xl font-semibold tracking-tight">{title}</h1>}
      {about && <p className="max-w-[46ch] text-sm text-muted-foreground">{about}</p>}
      {children}
    </div>
  )
}

function NewChat({ wanted }: { wanted?: string }) {
  const { state, space, here, projects } = useStore()
  const [provider, setProvider] = useState<Provider>(state.spaces[space].provider)
  const name = aiName(provider)
  const [chosen, setChosen] = useState('')
  const project = [chosen, wanted, projects[0]?.id].map((id) => here.find((item) => item.id === id)).find(Boolean)
  if (!project) return <Middle title="Add a project first" about="A chat works in the folder of a project."><Button asChild><a href="#/add"><PlusIcon />Add a project</a></Button></Middle>
  return (
    <>
      <Middle title={`What should ${name} do?`} about={`${name} works in the project folder and already knows its context, standards and design system.`}>
        <div className="flex flex-wrap justify-center gap-2">
          <Select value={project.id} onValueChange={setChosen}>
            <SelectTrigger aria-label="Project for the new chat" className="w-60"><SelectValue /></SelectTrigger>
            <SelectContent>{here.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
          </Select>
          <AiSelect label="Who you chat with" value={provider} onChange={setProvider} />
        </div>
      </Middle>
      <MessageBox
        id="new" name={name} hint={`Uses your own ${name} plan.`} placeholder={`Message ${name}`}
        onSend={async (message) => {
          const { id } = await request<{ id: string }>('POST', '/chats', { project: project.id, provider, ...message })
          go(`/chats/${id}`)
        }}
      />
    </>
  )
}

function Conversation({ chat, again }: { chat: OpenChat; again: () => Promise<void> }) {
  const { state } = useStore()
  const [older, setOlder] = useState<{ from: number; items: ChatItem[] }>()
  const [busy, setBusy] = useState(false)
  const [shown, setShown] = useState<Shown | null>(null)
  const log = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  // The newest message stays in view, until the person scrolls up to read.
  const atEnd = useRef(true)
  const measure = () => {
    const box = log.current
    if (box) atEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < 60
  }
  useEffect(() => {
    const box = log.current!
    const follow = new ResizeObserver(() => atEnd.current && (box.scrollTop = box.scrollHeight))
    follow.observe(box)
    follow.observe(inner.current!)
    return () => follow.disconnect()
  }, [])

  const from = older?.from ?? chat.from
  const away = chat.where !== 'Orkovo'
  const live = chat.state === 'work' || chat.state === 'ask'
  const where = place(chat.where)
  const name = aiName(chat.provider)
  const nextRead = chat.provider === 'google' ? 'when it is done with this' : 'at its next step'
  const [status, tone] = STATE[chat.state]

  const post = async (what: string, body: object = {}) => {
    const answer = await request<{ id?: string }>('POST', `/chats/${chat.id}/${what}`, body)
    atEnd.current = true
    if (answer.id && answer.id !== chat.id) go(`/chats/${answer.id}`)
    else await again()
  }
  const press = async (work: () => Promise<void>) => {
    setBusy(true)
    await work().catch((error: Error) => toast.error(error.message))
    setBusy(false)
  }
  const showEarlier = async () => {
    const more = await request<{ from: number; items: ChatItem[] }>('GET', `/chats/${chat.id}/earlier?before=${from}`)
    const box = log.current!
    const below = box.scrollHeight - box.scrollTop
    flushSync(() => setOlder({ from: more.from, items: [...more.items, ...(older?.items ?? [])] }))
    box.scrollTop = box.scrollHeight - below
  }

  return (
    <>
      <header className="flex items-center justify-between gap-4 border-b px-6 py-3.5">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h1 className="truncate text-lg leading-6 font-semibold tracking-tight" title={chat.title}>{chat.title}</h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted-foreground">
            <Chip tone={tone} dot>{status}</Chip>
            {chat.provider && <span className="inline-flex items-center gap-1.5"><AiTile provider={chat.provider} />{name}</span>}
            <a href={`#/projects/${chat.projectId}`} className="inline-flex items-center gap-1.5 hover:text-foreground"><FolderIcon aria-hidden className="size-3.5" />{chat.project}</a>
            <span>{away ? `${chat.state === 'done' || chat.state === 'stop' ? 'Was' : 'Open'} in ${where}` : live ? 'Runs in Orkovo' : 'Ran in Orkovo'}</span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {chat.task && <Button asChild variant="outline" size="sm"><a href={`#/tasks/${chat.task.id}`}>Open task</a></Button>}
          {live && !away && <Button variant="outline" size="sm" disabled={busy} onClick={() => press(() => post('stop'))}><SquareIcon />{chat.task ? 'Stop task' : 'Stop'}</Button>}
        </div>
      </header>

      <div
        ref={log} role="log" aria-label="Conversation" tabIndex={0} onScroll={measure}
        // Opening something in here must not make the page jump to the end.
        onClickCapture={() => { atEnd.current = false; setTimeout(measure, 100) }}
        onClick={(event) => {
          const things = thingsAt(event)
          if (!things) return
          event.preventDefault()
          setShown(things)
        }}
        className={cn(EDGES, '@container/chat relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto pt-5 pb-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset')}
      >
        <div ref={inner} className="mx-auto flex max-w-[780px] flex-col gap-3.5">
          {from > 0 && <Button variant="ghost" size="sm" disabled={busy} className="self-center text-muted-foreground" onClick={() => press(showEarlier)}>Show earlier messages</Button>}
          {older?.items.map((item, at) => <Item key={`${at - older.items.length}`} item={item} name={name} />)}
          {chat.items.map((item, at) => <Item key={at} item={item} name={name} />)}
          {chat.text && <div aria-live="off"><Markdown text={chat.text} /></div>}
          {chat.waiting.map((message, at) => <Mine key={at} {...message} under={message.lost || !chat.items.length ? '' : chat.state === 'open' ? 'On its way' : `${name} reads this ${nextRead}`} />)}
          {chat.waiting.some((message) => message.lost) && (
            <div className="flex flex-wrap items-center justify-end gap-2 text-[13px] text-muted-foreground">
              <p className="min-w-0 flex-1 basis-72 text-right">{!away || !(live || chat.state === 'open') ? `${name} stopped before it read this.` : live ? `Claude did not get this. The chat was already open in ${where} before you let Orkovo write there. When Claude is done, you can carry on in a copy.` : `Claude did not get this. The chat was already open in ${where} before you let Orkovo write there.`}</p>
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => press(() => post('forget'))}>Remove</Button>
              {!(away && live) && <Button variant="outline" size="sm" disabled={busy} onClick={() => press(() => post('send', { lost: true }))}>{chat.state === 'open' ? 'Carry on in a copy' : 'Send again'}</Button>}
            </div>
          )}
          {chat.problem && <p role="alert" className="rounded-lg border border-tone-red-line bg-tone-red-bg px-3.5 py-2.5 text-sm wrap-anywhere text-tone-red-fg">{chat.problem}</p>}
          {chat.question && <Question key={chat.question.id} question={chat.question} name={name} busy={busy} onAnswer={(text) => press(() => post('send', { text, question: chat.question!.id }))} />}
          {chat.state === 'ask' && !chat.question && <Card title={`Claude needs you in ${where}`} about="It asks something there. After your answer, this chat goes on." />}
          {chat.state === 'work' && <p className="flex items-center gap-2 text-[13px] wrap-anywhere text-muted-foreground"><Live />{chat.doing}</p>}
        </div>
      </div>

      <Viewer shown={shown} onChange={setShown} />
      <MessageBox
        id={chat.id} name={name}
        placeholder={chat.question ? `Type your own answer, or tell ${name} something else` : `Message ${name}`}
        hint={(live || chat.state === 'open') && away && !chat.synced && !state.joinChats
          ? <>{live ? `Claude is working in ${where}. When it is done, you can carry on here in a copy.` : `Open in ${where}, so sending from here carries on in a copy.`} <a href="#/settings/computer" className="underline underline-offset-4 hover:text-foreground">Keep one chat instead</a></>
          : live ? `${away ? `Open in ${where}. ` : ''}${name} reads your message ${nextRead}.` : chat.state === 'open' ? (chat.synced ? `Open in ${where}. Your message goes into the same chat.` : `Open in ${where} since before you let Orkovo write there, so sending from here carries on in a copy. Reopen it there to keep one chat.`) : chat.state === 'stop' ? 'Stopped. Send a message to carry on.' : 'Send a message to carry on with this chat.'}
        onSend={(message) => post('send', { ...message, question: chat.question?.id })}
      />
    </>
  )
}

const Item = memo(function Item({ item, name }: { item: ChatItem; name: string }) {
  if (item.kind === 'me') return <Mine {...item} under={item.read ? `Read by ${name}` : ''} />
  if (item.kind === 'claude') return <div><span className="sr-only">{name}: </span><Markdown text={item.text} /></div>
  if (item.kind === 'note') return <p className={cn('self-center text-center text-[13px] wrap-anywhere', item.bad ? 'text-tone-red-fg' : 'text-muted-foreground')}>{item.text}</p>
  return <Steps item={item} />
})

const LONG = 1500
function Mine({ text, files, pictures, under }: { text: string; files?: string[]; pictures?: ChatPicture[]; under?: string }) {
  const [all, setAll] = useState(text.length <= LONG)
  return (
    // The pictures and links from here to the next one of these belong together.
    <div data-mine className="flex flex-col items-end gap-1">
      {pictures && <Pictures items={pictures} className={pictures.length > 1 ? 'max-w-[78%]' : 'max-w-[78%] justify-end'} />}
      <div hidden={!text && !files} className="max-w-[78%] rounded-[14px] rounded-br-[4px] bg-muted px-3.5 py-2 text-sm leading-6">
        <p className="wrap-anywhere whitespace-pre-wrap"><span className="sr-only">You: </span><WithLinks text={all ? text : `${text.slice(0, LONG).trimEnd()}…`} /></p>
        {!all && <button type="button" className="mt-1 text-[13px] font-medium underline underline-offset-4" onClick={() => setAll(true)}>Show all of it</button>}
        {files?.map((name, at) => <p key={at} className="mt-1 flex items-center gap-1.5 text-[13px]"><FileIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" /><span className="wrap-anywhere">{name}</span></p>)}
      </div>
      {under && <span className="text-xs text-muted-foreground">{under}</span>}
    </div>
  )
}

/** What it did between two messages: one line that opens, and the code it changed. */
function Steps({ item }: { item: Extract<ChatItem, { kind: 'steps' }> }) {
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState(0)
  const { length } = item.changes
  const change = item.changes[at]
  const nav = length > 1 && (
    <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
      <Button variant="outline" size="sm" disabled={!at} onClick={() => setAt(at - 1)}>Back</Button>
      <span className="tabular-nums">{at + 1} of {length}</span>
      <Button variant="outline" size="sm" disabled={at === length - 1} onClick={() => setAt(at + 1)}>Next</Button>
    </div>
  )
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="-ml-1.5 flex min-h-7 max-w-full min-w-0 items-center gap-1.5 rounded-lg pr-2 pl-1 text-left text-[13px] text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
          <ChevronRightIcon aria-hidden className={cn('size-3.5 shrink-0 transition-transform', open && 'rotate-90')} /><span className="truncate">{item.text}</span>
        </button>
        {nav}
        {open && <ul className="ml-1.5 flex w-full flex-col gap-1 border-l pl-4 text-[13px] text-muted-foreground">{item.list.map((step, row) => <li key={row} className={cn('wrap-anywhere', step.failed && 'text-tone-red-fg')}>{step.text}</li>)}</ul>}
      </div>
      {item.links && <Links items={item.links} />}
      {item.pictures && <Pictures items={item.pictures} />}
      {change && <CodeBox key={at} file={change.file} lines={change.lines} nav={nav} className="shrink-0 @min-[1000px]/chat:data-split:-mx-28 @min-[1240px]/chat:data-split:-mx-52 [&_[role=region]]:max-h-72" />}
    </>
  )
}

function Card({ title, about, children }: { title: string; about?: string; children?: ReactNode }) {
  return (
    <div role="group" aria-label={title} className="flex flex-col gap-3 rounded-[14px] border border-tone-amber-line bg-card px-[18px] py-4 text-sm">
      <div>
        <h2 className="text-[15px] leading-6 font-medium wrap-anywhere">{title}</h2>
        {about && <p className="text-muted-foreground wrap-anywhere">{about}</p>}
      </div>
      {children}
    </div>
  )
}
function Question({ question, name, busy, onAnswer }: { question: ChatQuestion; name: string; busy: boolean; onAnswer: (text: string) => void }) {
  const [picked, setPicked] = useState<string[]>([])
  const { kind, detail, change, options, many } = question
  const wide = options.some((option) => option.about)
  const yesNo = kind === 'permission' || kind === 'plan'
  return (
    <Card title={question.text} about={question.about}>
      {change && <CodeBox file={change.file} lines={difference(change.before, change.after).map(({ text, kind }) => ({ text, kind }))} className="[&_[role=region]]:max-h-72" />}
      {detail && (kind === 'permission'
        ? <div className="flex max-h-60 gap-2.5 overflow-y-auto rounded-xl border bg-muted/55 px-3 py-2.5 font-mono text-[13px] leading-6" tabIndex={0} role="region" aria-label={`What ${name} wants to run`}><TerminalIcon aria-hidden className="mt-1 size-4 shrink-0 text-muted-foreground" /><span className="min-w-0 wrap-anywhere whitespace-pre-wrap">{detail}</span></div>
        : <div className="max-h-96 overflow-y-auto rounded-xl border px-4 py-3" tabIndex={0} role="region" aria-label="More about this"><Markdown text={detail} /></div>)}
      {options.length > 0 && (
        <div className={cn('flex gap-2', wide ? 'flex-col' : 'flex-wrap')}>
          {options.map(({ label, about }, at) => {
            const words = <span className="min-w-0">{label}{about && <span className="block font-normal opacity-75">{about}</span>}</span>
            const look = wide ? 'h-auto justify-start py-2 text-left whitespace-normal' : 'h-auto min-h-8 max-w-full py-1 text-left whitespace-normal'
            return many
              ? <Pick key={label} on={picked.includes(label)} className={look} onClick={() => setPicked(picked.includes(label) ? picked.filter((item) => item !== label) : [...picked, label])}>{picked.includes(label) && <CheckIcon aria-hidden />}{words}</Pick>
              : <Button key={label} size="sm" variant={yesNo && !at ? 'default' : 'outline'} disabled={busy} className={look} onClick={() => onAnswer(label)}>{words}</Button>
          })}
        </div>
      )}
      {many && <Button size="sm" className="self-start" disabled={busy || !picked.length} onClick={() => onAnswer(options.map(({ label }) => label).filter((label) => picked.includes(label)).join(', '))}>Send answer</Button>}
    </Card>
  )
}

const drafts = new Map<string, string>() // what was typed and not sent, while the page is open

function MessageBox({ id, name, hint, placeholder, onSend }: { id: string; name: string; hint: ReactNode; placeholder: string; onSend: (message: { text: string; files: { name: string; data: string }[] }) => Promise<void> }) {
  const [text, setText] = useState(drafts.get(id) ?? '')
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const empty = !text.trim() && !files.length
  const type = (next: string) => {
    setText(next)
    drafts.set(id, next)
  }
  const add = (more: File[]) => {
    const all = [...files, ...more].slice(0, 10)
    if (all.reduce((sum, { size }) => sum + size, 0) > MOST_BYTES) toast.error('These files are too big together. Choose less than 10 MB.')
    else setFiles(all)
  }
  const send = async (event?: FormEvent) => {
    event?.preventDefault()
    if (empty || busy) return
    setBusy(true)
    try {
      await onSend({ text: text.trim(), files: await Promise.all(files.map(async (file) => ({ name: file.name, data: await toBase64(file) }))) })
      type('')
      setFiles([])
    } catch (error) {
      toast.error((error as Error).message)
    }
    setBusy(false)
  }
  return (
    <form onSubmit={send} className={cn(EDGES, 'shrink-0 overflow-hidden pt-1 pb-4')}>
      <div className="mx-auto flex max-w-[780px] flex-col gap-2">
        <div className="rounded-[14px] border border-control bg-background shadow-xs focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
          <textarea
            aria-label={`Message ${name}`} autoFocus rows={2} value={text} placeholder={placeholder}
            onChange={(event) => type(event.target.value)}
            onPaste={(event) => { if (event.clipboardData.files.length) { event.preventDefault(); add([...event.clipboardData.files]) } }}
            onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send() } }}
            className="block field-sizing-content max-h-60 min-h-[58px] w-full resize-none bg-transparent px-4 pt-3 pb-1 text-sm leading-6 outline-none placeholder:text-muted-foreground"
          />
          <div className="flex items-center justify-between gap-2 px-2 pt-1 pb-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Button asChild variant="ghost" size="icon-sm" title="Add a picture or file" className="relative cursor-pointer focus-within:ring-3 focus-within:ring-ring/50">
                <label><PaperclipIcon aria-hidden /><span className="sr-only">Add a picture or file</span><input type="file" multiple className="sr-only" onChange={(event) => { add([...(event.target.files ?? [])]); event.target.value = '' }} /></label>
              </Button>
              {files.map((file, at) => (
                <Chip key={at} className="h-7 max-w-60 min-w-0 shrink pr-1 pl-2.5"><span className="truncate">{file.name}</span><Button type="button" variant="ghost" size="icon-xs" className="size-5 rounded-full" aria-label={`Remove ${file.name}`} onClick={() => setFiles(files.filter((other) => other !== file))}><XIcon /></Button></Chip>
              ))}
            </div>
            <Button type="submit" size="sm" disabled={empty || busy}>{busy ? <Spinner /> : <ArrowUpIcon />}Send</Button>
          </div>
        </div>
        <div className="flex justify-between gap-4 text-xs text-muted-foreground"><span>{hint}</span><span className="whitespace-nowrap">Shift + Enter for a new line</span></div>
      </div>
    </form>
  )
}
