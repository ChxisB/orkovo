import { useEffect, useState } from 'react'
import { ListChecksIcon, PlusIcon, SearchIcon } from 'lucide-react'
import { ChatStart, Conversation, useChats } from '@/components/chat'
import { attached, QuietTrigger } from '@/components/message-box'
import { Bar, Page } from '@/components/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { WorkList } from '@/components/work-list'
import { useStore, type Chat } from '@/lib/api'
import { drafts, keepOpen, save } from '@/lib/kept'

export default function ChatsPage({ id = '', projectId }: { id?: string; projectId?: string }) {
  const { view, setChatProject } = useStore()
  const { chats, chat, again } = useChats(id === 'new' ? '' : id)
  // The app has to know the project of the open chat: opening one that this view does not have takes you there.
  const projectOf = (id && chats?.find((item) => item.id === id)?.projectId) || ''
  useEffect(() => {
    setChatProject(projectOf)
    return () => setChatProject('')
  }, [projectOf, setChatProject])
  // Its project opens with it too.
  useEffect(() => {
    if (chat?.projectId) keepOpen(chat.projectId, { chat: chat.id })
  }, [chat?.projectId, chat?.id])

  if (!id) return <List chats={chats} />
  if (id === 'new') return <NewChat key={view} wanted={projectId ?? chats?.[0]?.projectId} />
  if (chat) return <Conversation key={chat.id} chat={chat} again={() => again.current()} />
  if (chat === null) return <Page title="This chat is gone" trail={TRAIL} about="Claude Code removes old chats after a while, or its project was removed from Orkovo."><Button asChild variant="outline" className="self-start"><a href="#/chats">See all chats</a></Button></Page>
  return <><Bar title="Chat" trail={TRAIL} /><div className="flex flex-1 items-center justify-center"><Spinner aria-label="Loading" className="size-5" /></div></>
}
const TRAIL: [string, string][] = [['Chats', '/chats']]

/** Every chat and task in your projects, wherever it was started. */
function List({ chats }: { chats?: Chat[] }) {
  const { projects, tasks, tag, view } = useStore()
  const [search, setSearch] = useState('')
  const mine = chats?.filter((item) => projects.some((project) => project.id === item.projectId))
  return (
    <Page
      title="Chats" className="max-w-[720px]"
      actions={<><Button asChild size="sm" variant="ghost"><a href="#/tasks/new"><ListChecksIcon />New task</a></Button><Button asChild size="sm" variant="outline"><a href="#/chats/new"><PlusIcon />New chat</a></Button></>}
    >
      <div className="relative"><SearchIcon aria-hidden className="absolute top-3 left-3.5 size-4 text-muted-foreground" /><Input type="search" aria-label="Search chats and tasks" placeholder="Search chats, tasks and projects" value={search} onChange={(event) => setSearch(event.target.value)} className="h-10 rounded-xl pl-10" /></div>
      {!chats && <Spinner aria-label="Loading" className="mx-auto mt-4 size-5" />}
      <WorkList chats={mine} tasks={tasks} search={search} none={view === 'both' && !tag ? 'No chats or tasks in your folders on both sides yet.' : `No chats or tasks in your ${tag || view} projects yet.`} />
    </Page>
  )
}

function NewChat({ wanted }: { wanted?: string }) {
  const { here, projects, view } = useStore()
  const draft = `new chat ${view}`
  const projectKey = `orkovo-chat-project ${view}`
  const [chosen, setChosen] = useState('')
  /** The project on screen, also from before you left. */
  const [last, setLast] = useState(() => localStorage.getItem(projectKey) ?? '')
  // Words or files that wait stay with it. Looked up each time, as they can be typed just before a newer chat arrives.
  const held = drafts.get(draft) || attached.get(draft)?.length ? last : ''
  const project = [chosen, held, wanted, projects[0]?.id].map((id) => here.find((item) => item.id === id)).find(Boolean)
  const shown = project?.id
  if (shown && shown !== last) setLast(shown)
  useEffect(() => {
    if (shown) save(projectKey, shown)
  }, [projectKey, shown])
  if (!project) return <Page title="New chat" trail={TRAIL} about="A chat works in the folder of a project. Add a project first."><Button asChild className="self-start"><a href="#/add"><PlusIcon />Add a project</a></Button></Page>
  return (
    <>
      <Bar title="New chat" trail={TRAIL} />
      <ChatStart
        draft={draft} project={project}
        left={(
          <Select value={project.id} onValueChange={setChosen}>
            <QuietTrigger aria-label="Project for the new chat"><SelectValue /></QuietTrigger>
            <SelectContent>{here.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
          </Select>
        )}
      />
    </>
  )
}
