import { useEffect, useState } from 'react'
import { PlusIcon, SearchIcon } from 'lucide-react'
import { ChatStart, Conversation, useChats } from '@/components/chat'
import { holds, QuietTrigger, Unsent } from '@/components/message-box'
import { Bar, Page } from '@/components/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { WorkList } from '@/components/work-list'
import { useStore, type Chat } from '@/lib/api'
import { keepOpen, save } from '@/lib/kept'

export default function ChatsPage({ id = '', projectId }: { id?: string; projectId?: string }) {
  const { view, setChatProject } = useStore()
  // `of` is the list of one project, whose id comes after it.
  const { chats, chat, again } = useChats(id === 'new' || id === 'of' ? '' : id)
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

  if (!id || id === 'of') return <List chats={chats} only={id ? projectId : undefined} />
  if (id === 'new') return <NewChat key={view} wanted={projectId ?? chats?.[0]?.projectId} />
  if (chat) return <Conversation key={chat.id} chat={chat} again={() => again.current()} />
  if (chat === null) return <Page title="This chat is gone" trail={TRAIL} about="Claude Code removes old chats after a while, or its project was removed from Orkovo."><Button asChild variant="outline" className="self-start"><a href="#/chats">See all chats</a></Button></Page>
  return <><Bar title="Chat" trail={TRAIL} /><div className="flex flex-1 items-center justify-center"><Spinner aria-label="Loading" className="size-5" /></div></>
}
const TRAIL: [string, string][] = [['Chats', '/chats']]

/** Every chat and task in your projects, wherever it was started. With `only`, those of that project. */
function List({ chats, only }: { chats?: Chat[]; only?: string }) {
  const { projects, tasks, projectName, view } = useStore()
  const [search, setSearch] = useState('')
  const mine = chats?.filter((item) => (only ? item.projectId === only : projects.some((project) => project.id === item.projectId)))
  return (
    <Page
      title="Chats" trail={only ? [[projectName(only), `/projects/${only}`]] : undefined} className="max-w-[720px]"
      actions={<Button asChild size="sm" variant="outline"><a href={only ? `#/projects/${only}/chat/new` : '#/chats/new'}><PlusIcon />New chat<Unsent id={`new chat ${only ?? view}`} /></a></Button>}
    >
      <div className="relative"><SearchIcon aria-hidden className="absolute top-3 left-3.5 size-4 text-muted-foreground" /><Input type="search" aria-label="Search chats and tasks" placeholder={only ? 'Search chats and tasks' : 'Search chats, tasks and projects'} value={search} onChange={(event) => setSearch(event.target.value)} className="h-10 rounded-xl pl-10" /></div>
      {!chats && <Spinner aria-label="Loading" className="mx-auto mt-4 size-5" />}
      <WorkList chats={mine} tasks={only ? tasks.filter((task) => task.projectId === only) : tasks} search={search} none={only ? 'No chats or tasks in this project yet.' : view === 'both' ? 'No chats or tasks in your folders on both sides yet.' : `No chats or tasks in your ${view} projects yet.`} />
    </Page>
  )
}

function NewChat({ wanted }: { wanted?: string }) {
  const { projects, view } = useStore()
  const draft = `new chat ${view}`
  const projectKey = `orkovo-chat-project ${view}`
  const [chosen, setChosen] = useState('')
  /** The project on screen, also from before you left. */
  const [last, setLast] = useState(() => localStorage.getItem(projectKey) ?? '')
  // Words or files that wait stay with it. Looked up each time, as they can be typed just before a newer chat arrives.
  const held = holds(draft) ? last : ''
  const project = [chosen, held, wanted, projects[0]?.id].map((id) => projects.find((item) => item.id === id)).find(Boolean)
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
            <SelectContent>{projects.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
          </Select>
        )}
      />
    </>
  )
}
