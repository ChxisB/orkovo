// The Chats tab of a project: its chats and tasks on the left, and the open chat beside them.
import { useEffect, useMemo } from 'react'
import { ListChecksIcon, PlusIcon } from 'lucide-react'
import { ChatStart, Conversation, useChats } from '@/components/chat'
import type { Bar } from '@/components/page'
import { Edge, useWidth } from '@/components/resize'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { WorkList } from '@/components/work-list'
import { useStore, withSteps, type Chat, type Project } from '@/lib/api'
import { keepOpen, openIn } from '@/lib/kept'

export function ProjectChat({ project, part }: { project: Project; /** The chat in the address, or `new`. */ part?: string }) {
  // Read once for each address, so that another window of Orkovo does not move this one.
  const wanted = useMemo(() => part || openIn(project.id).chat || 'new', [project.id, part])
  const id = wanted === 'new' ? '' : wanted
  const { chats, chat, again } = useChats(id, project.id)
  const lost = id !== '' && (chat === null || (chat !== undefined && chat.projectId !== project.id))
  // The chat that was open last can be gone by now. Then a new one starts.
  const open = lost && !part ? 'new' : wanted
  useEffect(() => { keepOpen(project.id, { chat: open }) }, [project.id, open])
  const at = `/projects/${project.id}/chat`

  return (
    <div className="group/chat flex min-h-0 flex-1 border-t">
      {/* A task has one line for all its steps. An older server sends the chats of every project. */}
      <List project={project} chats={chats?.filter((item) => item.projectId === project.id && !item.task)} open={open} at={at} />
      <div className="flex min-w-0 flex-1 flex-col">
        {open === 'new' ? <ChatStart draft={`new chat ${project.id}`} project={project} at={at} />
          : lost ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
              <p className="max-w-[46ch] text-sm text-muted-foreground">This chat is gone, or it belongs to another project.</p>
              <Button asChild variant="outline" size="sm"><a href={`#${at}/new`}>Start a new chat</a></Button>
            </div>
          )
          : chat ? <Conversation key={chat.id} chat={chat} again={() => again.current()} at={at} top={ChatLine} />
          : <div className="flex flex-1 items-center justify-center"><Spinner aria-label="Loading" className="size-5" /></div>}
      </div>
    </div>
  )
}

function List({ project, chats, open, at }: { project: Project; chats?: Chat[]; open: string; at: string }) {
  const { state } = useStore()
  const [width, setWidth] = useWidth('chats')
  // Not the tasks of the store: with a tag chosen, those leave out a project that does not have it.
  const tasks = state.tasks.filter((task) => task.projectId === project.id && task.kind === 'task').map((task) => withSteps(state, task))
  return (
    // In a narrow window the list makes room while the panel on the right is open.
    <nav aria-label={`Chats and tasks in ${project.name}`} style={width ? { width: `min(${width}px, 45%)` } : undefined} className="relative flex w-60 shrink-0 flex-col border-r max-xl:group-has-[aside]/chat:hidden">
      <Edge side="right" label="Width of the list of chats" min={180} max={(part) => part.parentElement!.clientWidth * 0.45} width={width} onWidth={setWidth} className="-right-1" />
      <div className="flex shrink-0 flex-wrap gap-2 px-3 py-2">
        <Button asChild size="sm" variant="outline" className="flex-1"><a href={`#${at}/new`}><PlusIcon />New chat</a></Button>
        <Button asChild size="sm" variant="ghost" className="flex-1"><a href={`#/tasks/new/${project.id}`}><ListChecksIcon />New task</a></Button>
      </div>
      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-3 pb-3 [scrollbar-width:thin]">
        {!chats && <Spinner aria-label="Loading" className="mx-auto mt-4" />}
        <WorkList chats={chats} tasks={tasks} at={at} short current={open} none="No chats or tasks here yet." />
      </div>
    </nav>
  )
}

/** The top line of a chat here. The page has its own line above, with the name of the project. */
const ChatLine: typeof Bar = ({ title, badge, actions }) => (
  <div className="flex min-h-11 shrink-0 items-center gap-2.5 py-1.5 pr-3 pl-4">
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
      <h2 title={title} className="max-w-full truncate text-sm font-medium">{title}</h2>
      {badge && <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">{badge}</span>}
    </div>
    {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
  </div>
)
