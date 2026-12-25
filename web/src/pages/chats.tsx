import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { CheckIcon, PlusIcon, SearchIcon, SquareIcon, TerminalIcon } from 'lucide-react'
import { toast } from 'sonner'
import { AiSelect, AiTile } from '@/components/ai'
import { Fold, LineRow, Pick, Quiet, SmallHead, useClock, Word } from '@/components/bits'
import { CodeBox, Diff, difference, type DiffFile } from '@/components/code'
import { Markdown } from '@/components/markdown'
import { begin, MessageBox, QuietTrigger } from '@/components/message-box'
import { Bar, Page } from '@/components/page'
import { Did, FilesRow, Foot, Log, Mine, NowLine, SideButton, Split, useEnd, useSide } from '@/components/story'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Links, Pictures, Viewer, thingsAt, type Shown } from '@/components/viewer'
import { go, request, useStore, type Chat, type ChatItem, type ChatQuestion, type ChatState, type OpenChat, type Provider } from '@/lib/api'
import { aiName, clock, guessWork, plural, type Tone } from '@/lib/format'
import { cn } from '@/lib/utils'

const STATE: Record<ChatState, [string, Tone]> = { ask: ['Needs your answer', 'amber'], work: ['Working', 'blue'], open: ['Nothing running', 'plain'], stop: ['Stopped', 'plain'], done: ['Finished', 'green'] }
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
  if (state !== 'done') return 'Going on now'
  const days = daysAgo(at)
  return days < 1 ? 'Today' : days < 2 ? 'Yesterday' : days < 7 ? 'Last 7 days' : 'Older'
}
function timeOf({ state, at }: Chat) {
  const minutes = Math.floor((Date.now() - Date.parse(at)) / 60_000)
  if (state !== 'done') return minutes < 1 ? 'Now' : minutes < 60 ? `${minutes} min` : minutes < 24 * 60 ? `${Math.floor(minutes / 60)} h` : plural(Math.floor(minutes / 60 / 24), 'day')
  const days = daysAgo(at)
  return days < 2 ? clock(at) : new Date(at).toLocaleDateString('en-GB', days < 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' })
}

export default function ChatsPage({ id = '', projectId }: { id?: string; projectId?: string }) {
  const { state, setSpace } = useStore()
  const { chats, chat, again } = useChats(id === 'new' ? '' : id)
  // Opening a chat of the other side takes you there.
  const projectOf = id && chats?.find((item) => item.id === id)?.projectId
  const side = state.projects.find((project) => project.id === projectOf)?.space
  useEffect(() => {
    if (side) setSpace(side)
  }, [id, side, setSpace])

  if (!id) return <List chats={chats} />
  if (id === 'new') return <NewChat wanted={projectId ?? chats?.[0]?.projectId} />
  if (chat) return <Conversation key={chat.id} chat={chat} again={() => again.current()} />
  if (chat === null) return <Page title="This chat is gone" trail={TRAIL} about="Claude Code removes old chats after a while, or its project was removed from Orkovo."><Button asChild variant="outline" className="self-start"><a href="#/chats">See all chats</a></Button></Page>
  return <><Bar title="Chat" trail={TRAIL} /><div className="flex flex-1 items-center justify-center"><Spinner aria-label="Loading" className="size-5" /></div></>
}
const TRAIL: [string, string][] = [['Chats', '/chats']]

/** Every chat in your projects, wherever it was started, the newest first. */
function List({ chats }: { chats?: Chat[] }) {
  const { projects, tag, space } = useStore()
  const [search, setSearch] = useState('')
  useClock()
  const mine = chats?.filter((item) => projects.some((project) => project.id === item.projectId))
  const words = search.trim().toLowerCase()
  const shown = mine?.filter((item) => `${item.title} ${item.project}`.toLowerCase().includes(words))
  return (
    <Page title="Chats" className="max-w-[720px]" actions={<Button asChild size="sm" variant="outline"><a href="#/chats/new"><PlusIcon />New chat</a></Button>}>
      <div className="relative"><SearchIcon aria-hidden className="absolute top-3 left-3.5 size-4 text-muted-foreground" /><Input type="search" aria-label="Search chats" placeholder="Search chats and projects" value={search} onChange={(event) => setSearch(event.target.value)} className="h-10 rounded-xl pl-10" /></div>
      {!mine && <Spinner aria-label="Loading" className="mx-auto mt-10 size-5" />}
      {[...Map.groupBy(shown ?? [], groupOf)].map(([name, items]) => <section key={name} aria-label={name}><SmallHead>{name}</SmallHead><ul>{items.map((item) => <li key={item.id}><ChatRow chat={item} /></li>)}</ul></section>)}
      {shown?.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{mine?.length ? 'No chats have these words.' : `No chats in your ${tag || space} projects yet.`}</p>}
    </Page>
  )
}
function ChatRow({ chat }: { chat: Chat }) {
  return (
    <LineRow>
      <a href={`#/chats/${chat.id}`} title={chat.title} className="min-w-0 truncate font-medium outline-none after:absolute after:inset-0 after:rounded-[10px] focus-visible:after:ring-3 focus-visible:after:ring-ring/50">{chat.title}</a>
      <span className="mr-auto min-w-24 shrink-0 truncate text-[13px] text-muted-foreground">{chat.project}{chat.provider && `, ${aiName(chat.provider)}`}</span>
      {chat.state === 'ask' ? <Word tone="amber">Answer</Word> : chat.state === 'work' ? <Word tone="blue" live>Working</Word> : <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{timeOf(chat)}</span>}
    </LineRow>
  )
}

function NewChat({ wanted }: { wanted?: string }) {
  const { state, space, here, projects, send } = useStore()
  const [provider, setProvider] = useState<Provider>(state.spaces[space].provider)
  const name = aiName(provider)
  const [chosen, setChosen] = useState('')
  const project = [chosen, wanted, projects[0]?.id].map((id) => here.find((item) => item.id === id)).find(Boolean)
  if (!project) return <Page title="New chat" trail={TRAIL} about="A chat works in the folder of a project. Add a project first."><Button asChild className="self-start"><a href="#/add"><PlusIcon />Add a project</a></Button></Page>
  return (
    <>
      <Bar title="New chat" trail={TRAIL} />
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
        <h2 className="text-2xl font-semibold tracking-tight">What should {name} do?</h2>
        <p className="max-w-[46ch] text-sm text-muted-foreground">It already knows the project’s context, standards and design system.</p>
      </div>
      <Foot>
        <MessageBox
          id="new chat" label={`Message ${name}`} placeholder="Ask anything, or say what to make" project={project}
          left={(
            <Select value={project.id} onValueChange={setChosen}>
              <QuietTrigger aria-label="Project for the new chat"><SelectValue /></QuietTrigger>
              <SelectContent>{here.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
            </Select>
          )}
          modes={{ normal: <AiSelect quiet label="Who you chat with" value={provider} onChange={setProvider} /> }}
          onSend={(message) => begin(message, { project: project.id, provider, send })}
        />
      </Foot>
    </>
  )
}

/** The changes of a whole chat, one time each file. */
function changesOf(items: ChatItem[]): DiffFile[] {
  const files = new Map<string, DiffFile>()
  for (const { file, lines } of items.flatMap((item) => (item.kind === 'steps' ? item.changes : []))) {
    const before = files.get(file)
    files.set(file, { path: file, lines: before ? [...before.lines, { text: '', kind: 'gap' }, ...lines] : lines, ...sums(lines, before) })
  }
  return [...files.values()]
}
const sums = (lines: { kind?: string }[], before = { added: 0, removed: 0 }) => ({ added: before.added + lines.filter((line) => line.kind === 'added').length, removed: before.removed + lines.filter((line) => line.kind === 'removed').length })

function Conversation({ chat, again }: { chat: OpenChat; again: () => Promise<void> }) {
  const { state, send } = useStore()
  const [older, setOlder] = useState<{ from: number; items: ChatItem[] }>()
  const [busy, setBusy] = useState(false)
  const [shown, setShown] = useState<Shown | null>(null)
  const side = useSide('', false)
  const end = useEnd()

  const from = older?.from ?? chat.from
  const away = chat.where !== 'Orkovo'
  const live = chat.state === 'work' || chat.state === 'ask'
  const where = place(chat.where)
  const name = aiName(chat.provider)
  const nextRead = chat.provider === 'google' ? 'when it is done with this' : 'at its next step'
  const [status, tone] = STATE[chat.state]

  const post = async (what: string, body: object = {}) => {
    const answer = await request<{ id?: string }>('POST', `/chats/${chat.id}/${what}`, body)
    end.atEnd.current = true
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
    const box = end.box.current!
    const below = box.scrollHeight - box.scrollTop
    flushSync(() => setOlder({ from: more.from, items: [...more.items, ...(older?.items ?? [])] }))
    box.scrollTop = box.scrollHeight - below
  }

  const changes = useMemo(() => changesOf([...(older?.items ?? []), ...chat.items]), [older, chat.items])
  const see = () => side.show('changes')
  // From a Normal chat to the Factory: what Claude said is work, or what was typed here in Factory mode.
  const toFactory = (body: { text?: string; title?: string }) => request<{ id: string }>('POST', `/chats/${chat.id}/factory`, { ...body, work: guessWork(body.text ?? body.title ?? '') ?? 'code' })
  const doIt = (title: string) => press(async () => {
    await toFactory({ title })
    await again()
  })
  // Elsewhere, the chat can do what that program lets it do, so there is no Normal to offer.
  const modes = chat.mode && !away ? {} : undefined

  return (
    <>
      <Bar
        title={chat.title} trail={[[chat.project, `/projects/${chat.projectId}`]]}
        badge={<><Word tone={tone} live={chat.state === 'work'}>{status}</Word>{away && <span className="text-xs text-muted-foreground">{chat.state === 'done' || chat.state === 'stop' ? 'Was' : live ? 'Also' : ''} {live || chat.state === 'done' || chat.state === 'stop' ? 'open' : 'Open'} in {where}</span>}{chat.provider && <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><AiTile provider={chat.provider} />{name}</span>}</>}
        actions={(
          <>
            {chat.task && <Quiet asChild><a href={`#/tasks/${chat.task.id}`}>Open task</a></Quiet>}
            {live && !away && <Quiet disabled={busy} onClick={() => press(() => post('stop'))}><SquareIcon />{chat.task ? 'Stop task' : 'Stop'}</Quiet>}
            {changes.length > 0 && <SideButton side={side} />}
          </>
        )}
      />
      <Split side={side} label="Chat" panels={changes.length ? [{ id: 'changes', name: 'Changes', roomy: true, view: <Diff files={changes} /> }] : []}>
        <Log
          end={end}
          onClick={(event) => {
            const things = thingsAt(event)
            if (!things) return
            event.preventDefault()
            setShown(things)
          }}
        >
          {from > 0 && <Button variant="ghost" size="sm" disabled={busy} className="self-center text-muted-foreground" onClick={() => press(showEarlier)}>Show earlier messages</Button>}
          {older?.items.map((item, at) => <Item key={`${at - older.items.length}`} item={item} name={name} onSee={see} onFactory={doIt} />)}
          {chat.items.map((item, at) => <Item key={at} item={item} name={name} onSee={see} onFactory={doIt} />)}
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
          {chat.state === 'work' && <NowLine>{chat.doing}</NowLine>}
        </Log>

        <Foot>
      <MessageBox
        id={chat.id} label={`Message ${name}`} project={chat.projectId ? { id: chat.projectId, name: chat.project } : undefined}
        placeholder={chat.question ? `Type your own answer, or tell ${name} something else` : `Message ${name}`} modes={modes} start="normal"
        hint={chat.state === 'open' && chat.foreign ? `Open in ${where} with an account that this side does not use, so sending from here carries on in a copy.`
            : (live || chat.state === 'open') && away && !chat.synced && !state.joinChats
          ? <>{live ? `Claude is working in ${where}. When it is done, you can carry on here in a copy.` : `Open in ${where}, so sending from here carries on in a copy.`} <a href="#/settings/computer" className="underline underline-offset-4 hover:text-foreground">Keep one chat instead</a></>
          : live ? `${away ? `Open in ${where}. ` : ''}${name} reads your message ${nextRead}.` : chat.state === 'open' ? (chat.synced ? `Open in ${where}. Your message goes into the same chat.` : `Open in ${where} since before you let Orkovo write there, so sending from here carries on in a copy. Reopen it there to keep one chat.`) : chat.state === 'stop' ? 'Stopped. Send a message to carry on.' : modes ? undefined : 'Send a message to carry on with this chat.'}
        onSend={async (message) => {
          if (message.mode === 'test') return begin(message, { project: chat.projectId, send })
          if (message.mode !== 'factory') return post('send', { ...message, work: guessWork(message.text) ?? 'code', question: chat.question?.id })
          const { id } = await toFactory(message)
          go(`/tasks/${id}`)
        }}
      />
        </Foot>
      </Split>
      <Viewer shown={shown} onChange={setShown} />
    </>
  )
}

const Item = memo(function Item({ item, name, onSee, onFactory }: { item: ChatItem; name: string; onSee: () => void; onFactory: (title: string) => void }) {
  if (item.kind === 'me') return <Mine {...item} under={item.read ? `Read by ${name}` : ''} />
  if (item.kind === 'claude') return <div><span className="sr-only">{name}: </span><Markdown text={item.text} /></div>
  if (item.kind === 'factory') return (
    <div className="flex flex-col items-center gap-2 text-center text-[13px] text-muted-foreground">
      <p className="wrap-anywhere">{!item.taskId ? `This is work for the Factory: “${item.text}”. Normal changes nothing.` : item.starts ? 'Added to Factory. Nothing is done until you start it.' : item.plans ? 'Started in Factory. Nothing is built until you say OK to the plan.' : 'Started in Factory.'}</p>
      {item.taskId ? <Button asChild variant="outline" size="sm"><a href={`#/tasks/${item.taskId}`}>Open the task</a></Button> : <Button variant="outline" size="sm" onClick={() => onFactory(item.text)}>Do it in Factory</Button>}
    </div>
  )
  if (item.kind === 'note') return <p className={cn('self-center text-center text-[13px] wrap-anywhere', item.bad ? 'text-tone-red-fg' : 'text-muted-foreground')}>{item.text}</p>
  return (
    <>
      <Fold name={item.text}><Did items={item.list} /></Fold>
      {item.links && <Links items={item.links} />}
      {item.pictures && <Pictures items={item.pictures} />}
      {item.changes.length > 0 && <FilesRow count={new Set(item.changes.map((change) => change.file)).size} {...sums(item.changes.flatMap((change) => change.lines))} onClick={onSee} />}
    </>
  )
}, (a, b) => a.item === b.item && a.name === b.name)

function Card({ title, about, children }: { title: string; about?: string; children?: ReactNode }) {
  return (
    <div role="group" aria-label={title} className="flex flex-col gap-3 rounded-2xl border bg-card px-5 py-4 text-sm">
      <div>
        <h2 className="text-[17px] leading-6 font-medium wrap-anywhere">{title}</h2>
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
