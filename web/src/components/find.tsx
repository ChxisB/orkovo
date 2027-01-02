import { useEffect, useState } from 'react'
import { SearchIcon } from 'lucide-react'
import { Word } from '@/components/bits'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { go, request, useStore, type Chat } from '@/lib/api'
import { ago, wordOf, type Tone } from '@/lib/format'
import { drafts } from '@/lib/kept'
import { isGiven } from '@/lib/refs'
import { cn } from '@/lib/utils'

const OPEN = 'orkovo-find'
export const openFind = () => dispatchEvent(new Event(OPEN))

type Found = { group: string; name: string; /** Its reference, such as T-42. */ ref?: string; also?: string; word: string; tone?: Tone; live?: boolean; to: string; act?: () => void }
const PLACES: [string, string, string][] = [
  ['Dashboard', 'stats numbers overview chart projects', '/dashboard'], ['AI accounts', 'settings sign in claude openai google opencode ollama lm studio local models key default plan claude.ai obsidian', '/settings'], ['Agents', 'skills faces', '/agents'], ['Factory settings', 'steps model effort permissions worktrees subagents agents', '/settings/factory'], ['Coding standards', 'rules marketing seo', '/settings/standards'], ['Design systems', 'colours fonts', '/settings/design'],
  ['This computer', 'settings vs code start login', '/settings/computer'], ['Schedules', 'reminder repeat', '/schedules'], ['Add a project', 'folder', '/add'], ['Health', 'firewall cpu gpu memory storage disk space clean up', '/health'],
]

/** Finds a task, chat, project or page of this side, and starts a new chat from the same words. */
export function Find() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const show = () => setOpen(true)
    const key = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setOpen((before) => !before)
      }
    }
    addEventListener(OPEN, show)
    addEventListener('keydown', key)
    return () => (removeEventListener(OPEN, show), removeEventListener('keydown', key))
  }, [])
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent showCloseButton={false} className="top-[14vh] w-[620px] max-w-[calc(100%-2rem)] translate-y-0 gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[620px]">
        <DialogTitle className="sr-only">Search</DialogTitle>
        <DialogDescription className="sr-only">Type to find something, or to start a chat. The arrow keys and Enter choose.</DialogDescription>
        <Finder close={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}

function Finder({ close }: { close: () => void }) {
  const { state, tasks, projects, projectName, view } = useStore()
  const [text, setText] = useState('')
  const [at, setAt] = useState(0)
  const [chats, setChats] = useState<Chat[]>([])
  useEffect(() => { request<{ chats: Chat[] }>('GET', '/chats').then((answer) => setChats(answer.chats)).catch(() => undefined) }, [])

  const ids = new Set(projects.map((project) => project.id))
  const words = text.toLowerCase().split(/\s+/).filter(Boolean)
  const fits = ({ name, also = '', ref = '' }: Found) => words.every((word) => `${name} ${also} ${ref}`.toLowerCase().includes(word))
  const most = words.length ? 8 : 5
  // The one whose reference was typed comes first: T-4 is also in T-42.
  const typed = text.trim().toUpperCase()
  const pick = (list: Found[], count = most) => list.filter(fits).sort((a, b) => Number(b.ref === typed) - Number(a.ref === typed)).slice(0, count)
  const ofTasks = pick([...tasks].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((task) => { const { label, tone, live } = wordOf(task); return { group: 'Tasks', name: task.title, ref: task.ref, also: `${projectName(task.projectId)} ${task.group} ${task.jira?.key ?? ''}`, word: label, tone, live, to: `/tasks/${task.id}` } }))
  const ofChats = pick(chats.filter((chat) => ids.has(chat.projectId) && !chat.task).map((chat) => ({ group: 'Chats', name: chat.title, ref: chat.ref, also: chat.project, word: ago(chat.at), to: `/chats/${chat.id}` })))
  const work = ofChats[0]?.ref === typed ? [...ofChats, ...ofTasks] : [...ofTasks, ...ofChats]
  const found: Found[] = [
    // Such as an old finished task, or one of the other side: its address finds it.
    ...(isGiven(typed, state.refs) && !work.some((item) => item.ref === typed) ? [{ group: 'Reference', name: `Open ${typed}`, word: '', to: `/ref/${typed}` }] : []),
    ...work,
    ...pick(projects.map((project) => ({ group: 'Projects', name: project.name, also: project.tags.join(' '), word: '', to: `/projects/${project.id}` }))),
    ...(words.length ? pick(PLACES.map(([name, also, to]) => ({ group: 'Go to', name, also, word: '', to }))) : []),
    ...(words.length && projects.length ? [{ group: 'New', name: `Start a chat: “${text.trim()}”`, word: '', to: '/', act: () => drafts.set(`home ${view}`, text.trim()) }] : []),
  ]
  const now = Math.min(at, found.length - 1)
  const choose = (item?: Found) => {
    if (!item) return
    item.act?.()
    close()
    go(item.to)
    if (item.act) dispatchEvent(new Event('orkovo-draft'))
  }
  const move = (by: number) => setAt((now + by + found.length) % Math.max(1, found.length))

  return (
    <>
      <div className="flex items-center gap-3 border-b px-4.5">
        <SearchIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <input
          autoFocus role="combobox" aria-expanded aria-controls="found" aria-activedescendant={found.length ? `found-${now}` : undefined} aria-label="Search, or start a chat" placeholder="Search, or start a chat" value={text}
          onChange={(event) => { setText(event.target.value); setAt(0) }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); move(event.key === 'ArrowDown' ? 1 : -1) }
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); choose(found[now]) }
          }}
          className="h-[52px] min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
        />
        <kbd className="rounded-md bg-muted px-1.5 py-0.5 font-sans text-xs text-muted-foreground">Esc</kbd>
      </div>
      <div id="found" role="listbox" aria-label="Found" className="max-h-[min(420px,60vh)] overflow-y-auto p-2 [scrollbar-width:thin]">
        {[...Map.groupBy(found, (item) => item.group)].map(([group, items]) => (
          <div key={group} role="group" aria-label={group} className="pb-2 last:pb-0">
            <p aria-hidden className="px-2.5 pt-1.5 pb-1 text-xs font-medium text-muted-foreground">{group}</p>
            {items.map((item) => {
              const index = found.indexOf(item)
              return (
                <div key={index} id={`found-${index}`} role="option" aria-selected={index === now} ref={(row) => { if (index === now) row?.scrollIntoView({ block: 'nearest' }) }} onMouseMove={() => index !== now && setAt(index)} onClick={() => choose(item)} className={cn('flex min-h-[38px] cursor-default items-center gap-3 rounded-[10px] px-2.5 text-sm', index === now && 'bg-muted')}>
                  <span className="min-w-0 flex-1 truncate">{item.name}</span>{item.ref && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{item.ref}</span>}{item.word && <Word tone={item.tone} live={item.live} className={item.tone ? '' : 'font-normal'}>{item.word}</Word>}
                </div>
              )
            })}
          </div>
        ))}
        {!found.length && <p className="px-2.5 py-3 text-sm text-muted-foreground">Nothing found.</p>}
      </div>
    </>
  )
}
