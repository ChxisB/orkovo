import { useEffect, useState } from 'react'
import { PlusIcon, SearchIcon } from 'lucide-react'
import { SmallHead, useClock } from '@/components/bits'
import { ChatRow, ChatStart, Conversation, daysAgo, useChats } from '@/components/chat'
import { QuietTrigger } from '@/components/message-box'
import { Bar, Page } from '@/components/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { useStore, type Chat } from '@/lib/api'

function groupOf({ state, at }: Chat) {
  if (state !== 'done') return 'Going on now'
  const days = daysAgo(at)
  return days < 1 ? 'Today' : days < 2 ? 'Yesterday' : days < 7 ? 'Last 7 days' : 'Older'
}

export default function ChatsPage({ id = '', projectId }: { id?: string; projectId?: string }) {
  const { setChatProject } = useStore()
  const { chats, chat, again } = useChats(id === 'new' ? '' : id)
  // The app has to know the project of the open chat: opening one that this view does not have takes you there.
  const projectOf = (id && chats?.find((item) => item.id === id)?.projectId) || ''
  useEffect(() => {
    setChatProject(projectOf)
    return () => setChatProject('')
  }, [projectOf, setChatProject])

  if (!id) return <List chats={chats} />
  if (id === 'new') return <NewChat wanted={projectId ?? chats?.[0]?.projectId} />
  if (chat) return <Conversation key={chat.id} chat={chat} again={() => again.current()} />
  if (chat === null) return <Page title="This chat is gone" trail={TRAIL} about="Claude Code removes old chats after a while, or its project was removed from Orkovo."><Button asChild variant="outline" className="self-start"><a href="#/chats">See all chats</a></Button></Page>
  return <><Bar title="Chat" trail={TRAIL} /><div className="flex flex-1 items-center justify-center"><Spinner aria-label="Loading" className="size-5" /></div></>
}
const TRAIL: [string, string][] = [['Chats', '/chats']]

/** Every chat in your projects, wherever it was started, the newest first. */
function List({ chats }: { chats?: Chat[] }) {
  const { projects, tag, view } = useStore()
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
      {shown?.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{mine?.length ? 'No chats have these words.' : view === 'both' && !tag ? 'No chats in your folders on both sides yet.' : `No chats in your ${tag || view} projects yet.`}</p>}
    </Page>
  )
}

function NewChat({ wanted }: { wanted?: string }) {
  const { here, projects } = useStore()
  const [chosen, setChosen] = useState('')
  const project = [chosen, wanted, projects[0]?.id].map((id) => here.find((item) => item.id === id)).find(Boolean)
  if (!project) return <Page title="New chat" trail={TRAIL} about="A chat works in the folder of a project. Add a project first."><Button asChild className="self-start"><a href="#/add"><PlusIcon />Add a project</a></Button></Page>
  return (
    <>
      <Bar title="New chat" trail={TRAIL} />
      <ChatStart
        draft="new chat" project={project}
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
