// A chat: reading it, one line about it in a list, the conversation, and how a new one starts. The Chats page and each project use these.
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CheckIcon, SquareIcon, TerminalIcon } from 'lucide-react'
import { toast } from 'sonner'
import { AiSelect, AiTile } from '@/components/ai'
import { LineRow, Pick, Quiet, Word } from '@/components/bits'
import { CodeBox, Diff, difference, type DiffFile } from '@/components/code'
import { Said } from '@/components/lines'
import { Markdown } from '@/components/markdown'
import { begin, MessageBox } from '@/components/message-box'
import { Bar } from '@/components/page'
import { Foot, keepPlace, Log, Mine, NowLine, SideButton, Split, useEnd, useSide, Who } from '@/components/story'
import { Button } from '@/components/ui/button'
import { useViewer } from '@/components/viewer'
import { aiFor, go, keepSame, request, useStore, type Chat, type ChatItem, type ChatPicture, type ChatQuestion, type ChatState, type OpenChat, type Provider } from '@/lib/api'
import { aiName, clock, guessWork, plural, SPACE, type Tone } from '@/lib/format'
import { cn } from '@/lib/utils'

const STATE: Record<ChatState, [string, Tone]> = { ask: ['Needs your answer', 'amber'], work: ['Working', 'blue'], open: ['Nothing running', 'plain'], stop: ['Stopped', 'plain'], done: ['Finished', 'green'] }
/** In a sentence. */
const place = (where: string) => (where === 'Terminal' ? 'a terminal' : where)

/** `watched`: the server notices chats that change in other programs. An older one does not say. */
type Answer = { chats: Chat[]; chat: (Omit<OpenChat, 'items'> & { items?: ChatItem[] }) | null; watched?: boolean }

/** Reads the list and the open chat when there is news of them, and now and then to be sure. With a `project`, the list is of that one only. */
export function useChats(id: string, project = '') {
  const [page, setPage] = useState<{ id: string; chats: Chat[]; chat: OpenChat | null }>()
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
        setPage({ id, chats: next.chats, chat })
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
  return { chats: page?.chats, chat: page?.id === id ? page.chat : undefined, again }
}

const midnight = new Intl.DateTimeFormat('en-CA')
export const daysAgo = (iso: string) => Math.round((Date.parse(midnight.format(new Date())) - Date.parse(midnight.format(new Date(iso)))) / 864e5)
export function timeOf({ state, at }: Chat) {
  const minutes = Math.floor((Date.now() - Date.parse(at)) / 60_000)
  if (state !== 'done') return minutes < 1 ? 'Now' : minutes < 60 ? `${minutes} min` : minutes < 24 * 60 ? `${Math.floor(minutes / 60)} h` : plural(Math.floor(minutes / 60 / 24), 'day')
  const days = daysAgo(at)
  return days < 2 ? clock(at) : new Date(at).toLocaleDateString('en-GB', days < 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' })
}

/** One chat in a list. `short` leaves out the project and the AI, for the list inside a project. */
export function ChatRow({ chat, at = '/chats', short, current }: { chat: Chat; /** The address the chats live under. */ at?: string; short?: boolean; /** The one that is open. */ current?: boolean }) {
  return (
    <LineRow className={cn(current && 'bg-muted hover:bg-muted')}>
      <a href={`#${at}/${chat.id}`} title={chat.title} aria-current={current ? 'page' : undefined} className={cn('min-w-0 truncate font-medium outline-none after:absolute after:inset-0 after:rounded-[10px] focus-visible:after:ring-3 focus-visible:after:ring-ring/50', short && 'mr-auto')}>{chat.title}</a>
      {!short && <span className="mr-auto min-w-24 shrink-0 truncate text-[13px] text-muted-foreground">{chat.project}{chat.provider && `, ${aiName(chat.provider)}`}</span>}
      {/* A folder on both sides: whose plan it last worked with. */}
      {chat.side && !chat.foreign && <span className="shrink-0 text-xs text-muted-foreground"><span className="sr-only">Plan: </span>{SPACE[chat.side].name}</span>}
      {chat.state === 'ask' ? <Word tone="amber">Answer</Word> : chat.state === 'work' ? <Word tone="blue" live>Working</Word> : <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{timeOf(chat)}</span>}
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
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
        <h2 className="text-2xl font-semibold tracking-tight">What should {name} do?</h2>
        <p className="max-w-[46ch] text-sm text-muted-foreground">It already knows the project’s context, standards and design system.</p>
      </div>
      <Foot>
        <MessageBox
          id={draft} label={`Message ${name}`} placeholder="Ask anything, or say what to make" project={project}
          left={left}
          modes={{ normal: <AiSelect quiet label="Who you chat with" accounts={full && aiFor(state, full)} value={provider} onChange={setProvider} /> }}
          onSend={(message) => begin(message, { project: project.id, provider, send, at })}
        />
      </Foot>
    </>
  )
}

/** The changes of a whole chat, one time each file. */
function changesOf(items: ChatItem[]): DiffFile[] {
  const files = new Map<string, DiffFile>()
  for (const { file, lines, added, removed } of items.flatMap((item) => (item.kind === 'step' && item.change ? [item.change] : []))) {
    const before = files.get(file)
    files.set(file, { path: file, lines: before ? [...before.lines, { text: '', kind: 'gap' }, ...lines] : lines, added: (before?.added ?? 0) + added, removed: (before?.removed ?? 0) + removed })
  }
  return [...files.values()]
}
/** The open chat: what was said, and the box to answer in. */
export function Conversation({ chat, again, at = '/chats', top: Top = Bar }: { chat: OpenChat; again: () => Promise<void>; /** The address the chats live under. */ at?: string; /** Draws the top line. */ top?: typeof Bar }) {
  const { state, send } = useStore()
  const [older, setOlder] = useState<{ from: number; items: ChatItem[] }>()
  const [busy, setBusy] = useState(false)
  const side = useSide('', false)
  const end = useEnd()
  // The server does not know the pictures of a message that still waits.
  const { onClick, viewer } = useViewer(() => request<{ pictures: ChatPicture[] }>('GET', `/chats/${chat.id}/pictures`).then(({ pictures }) => [...pictures, ...chat.waiting.flatMap((message) => message.pictures ?? [])]))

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

  const changes = useMemo(() => changesOf([...(older?.items ?? []), ...chat.items]), [older, chat.items])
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
  const toFactory = (body: { text?: string; title?: string; later?: boolean }) => request<{ id: string }>('POST', `/chats/${chat.id}/factory`, { ...body, work: guessWork(body.text ?? body.title ?? '') ?? 'code' })
  const doIt = (title: string, later?: boolean) => press(async () => {
    await toFactory({ title, later })
    await again()
  })
  // Elsewhere, the chat can do what that program lets it do, so there is no Normal to offer.
  const modes = chat.mode && !away ? {} : undefined

  return (
    <>
      <Top
        title={chat.title} trail={[[chat.project, `/projects/${chat.projectId}`]]}
        badge={<><Word tone={tone} live={chat.state === 'work'}>{status}</Word>{away && <span className="text-xs text-muted-foreground">{chat.state === 'done' || chat.state === 'stop' ? 'Was' : live ? 'Also' : ''} {live || chat.state === 'done' || chat.state === 'stop' ? 'open' : 'Open'} in {where}</span>}{chat.provider && <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><AiTile provider={chat.provider} />{name}</span>}{chat.side && !chat.foreign && <span className="text-xs text-muted-foreground">{SPACE[chat.side].name} plan</span>}</>}
        actions={(
          <>
            {chat.task && <Quiet asChild><a href={`#/tasks/${chat.task.id}`}>Open task</a></Quiet>}
            {live && !away && <Quiet disabled={busy} onClick={() => press(() => post('stop'))}><SquareIcon />{chat.task ? 'Stop task' : 'Stop'}</Quiet>}
            {changes.length > 0 && <SideButton side={side} />}
          </>
        )}
      />
      <Split side={side} label="Chat" panels={changes.length ? [{ id: 'changes', name: 'Changes', roomy: true, view: <Diff files={changes} /> }] : []}>
        <Log end={end} onClick={onClick}>
          {from > 0 && <Button variant="ghost" size="sm" disabled={busy} className="self-center text-muted-foreground" onClick={() => press(showEarlier)}>Show earlier messages</Button>}
          {/* A step has its own key, so what was opened in it stays open when lines are added. */}
          {items.map((item, index) => <Item key={item.kind === 'step' ? item.id : index - (older?.items.length ?? 0)} item={item} provider={chat.provider} first={opens[index]} onFactory={doIt} />)}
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
          {chat.question && <Question key={chat.question.id} question={chat.question} name={name} busy={busy} onAnswer={(text) => press(() => post('send', { text, question: chat.question!.id }))} />}
          {chat.state === 'ask' && !chat.question && <Card title={`Claude needs you in ${where}`} about="It asks something there. After your answer, this chat goes on." />}
          {chat.state === 'work' && <NowLine>{chat.doing}</NowLine>}
        </Log>

        <Foot>
      <MessageBox
        id={chat.id} label={`Message ${name}`} project={chat.projectId ? { id: chat.projectId, name: chat.project } : undefined}
        placeholder={chat.question ? `Type your own answer, or tell ${name} something else` : `Message ${name}`} modes={modes} start="normal"
        hint={chat.state === 'open' && chat.foreign ? `Open in ${where} with an account that this project does not use, so sending from here carries on in a copy.`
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
      {viewer}
    </>
  )
}

const Item = memo(function Item({ item, provider, first, onFactory }: { item: ChatItem; provider?: Provider; /** The AI starts to speak here. */ first: boolean; onFactory: (title: string, later?: boolean) => void }) {
  const name = aiName(provider)
  if (item.kind === 'me') return <Mine {...item} under={item.read ? `Read by ${name}` : ''} />
  if (item.kind === 'factory') return (
    <div className="flex flex-col items-center gap-2 text-center text-[13px] text-muted-foreground">
      {item.taskId && <p className="font-medium text-foreground wrap-anywhere">{item.text}</p>}
      <p className="wrap-anywhere">{!item.taskId ? (item.later ? `A task to add: “${item.text}”.` : `This is work for the Factory: “${item.text}”. Normal changes nothing.`) : item.starts ? 'Added to Factory. Nothing is done until you start it.' : item.plans ? 'Started in Factory. Nothing is built until you say OK to the plan.' : 'Started in Factory.'}</p>
      {item.taskId ? <Button asChild variant="outline" size="sm"><a href={`#/tasks/${item.taskId}`}>Open the task</a></Button> : <Button variant="outline" size="sm" onClick={() => onFactory(item.text, item.later)}>{item.later ? 'Add the task' : 'Do it in Factory'}</Button>}
    </div>
  )
  return <>{first && <Who provider={provider} />}<Said item={item} name={name} /></>
}, (a, b) => a.item === b.item && a.provider === b.provider && a.first === b.first)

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
