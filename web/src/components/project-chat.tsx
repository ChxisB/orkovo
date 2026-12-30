// The chat of a project: the open one, or how a new one starts. The menu on the left lists them.
import { useEffect, useMemo, type ReactNode } from 'react'
import { ChatStart, Conversation, useChats } from '@/components/chat'
import { Bar } from '@/components/page'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import type { Project } from '@/lib/api'
import { keepOpen, openIn } from '@/lib/kept'

export function ProjectChat({ project, part, notice }: { project: Project; /** The chat in the address, or `new`. */ part?: string; /** Shown under the top line. */ notice?: ReactNode }) {
  // Read once for each address, so that another window of Orkovo does not move this one.
  const wanted = useMemo(() => part || openIn(project.id).chat || 'new', [project.id, part])
  const id = wanted === 'new' ? '' : wanted
  const { chat, again } = useChats(id, project.id)
  const lost = id !== '' && (chat === null || (chat !== undefined && chat.projectId !== project.id))
  // The chat that was open last can be gone by now. Then a new one starts.
  const open = lost && !part ? 'new' : wanted
  useEffect(() => { keepOpen(project.id, { chat: open }) }, [project.id, open])
  const at = `/projects/${project.id}/chat`
  /** The top line for when there is no conversation, which draws its own. */
  const top = (title: string) => <><Bar title={title} trail={[[project.name, `/projects/${project.id}`]]} />{notice}</>

  if (open === 'new') return <>{top('New chat')}<ChatStart draft={`new chat ${project.id}`} project={project} at={at} /></>
  if (lost) return (
    <>
      {top('Chat')}
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="max-w-[46ch] text-sm text-muted-foreground">This chat is gone, or it belongs to another project.</p>
        <Button asChild variant="outline" size="sm"><a href={`#${at}/new`}>Start a new chat</a></Button>
      </div>
    </>
  )
  if (chat) return <Conversation key={chat.id} chat={chat} again={() => again.current()} at={at} notice={notice} />
  return <>{top('Chat')}<div className="flex flex-1 items-center justify-center"><Spinner aria-label="Loading" className="size-5" /></div></>
}
