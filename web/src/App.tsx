import { useCallback, useEffect, useState } from 'react'
import { AppSidebar } from '@/components/app-sidebar'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { AskToStart } from '@/components/task-extras'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { Spinner } from '@/components/ui/spinner'
import { go, request, StoreContext, type SpaceId, type State } from '@/lib/api'
import { cn } from '@/lib/utils'
import AddProjectPage from '@/pages/add-project'
import ChatsPage from '@/pages/chats'
import CleanUpPage from '@/pages/clean-up'
import { DesignPage, DesignsPage, ImportDesignPage } from '@/pages/designs'
import NewTaskPage from '@/pages/new-task'
import OverviewPage from '@/pages/overview'
import ProjectPage from '@/pages/project'
import SchedulesPage from '@/pages/schedules'
import { ComputerPage, SpacePage } from '@/pages/settings'
import { ImportStandardsPage, StandardsPage } from '@/pages/standards'
import TaskPage from '@/pages/task'
import TasksPage from '@/pages/tasks'

/** The version this page was built for. The server that runs may still be an older one. */
declare const __VERSION__: string

const readPath = () => location.hash.slice(1) || '/'

/** Work or Personal, when a page is about something of that side. The chats page finds out by itself. */
function sideOf(state: State, path: string) {
  const [, name, id, tab] = path.split('/')
  if (name === 'settings' && id !== 'design') return id === 'work' || id === 'personal' ? id : undefined
  if (name === 'settings' && id === 'design' && tab) return state.designs.find((item) => item.id === tab)?.space || undefined
  const project = name === 'projects' ? id : id === 'new' ? tab : state.tasks.find((task) => task.id === id)?.projectId
  return state.projects.find((item) => item.id === project)?.space
}

function Page({ path, space }: { path: string; space: SpaceId }) {
  const [, name, id, tab, artifact] = path.split('/')
  if (name === 'settings' && id === 'standards') return tab === 'import' ? <ImportStandardsPage /> : <StandardsPage />
  if (name === 'settings' && id === 'design') return tab === 'import' ? <ImportDesignPage /> : tab ? <DesignPage key={tab} id={tab} part={artifact} /> : <DesignsPage />
  if (name === 'tasks' && id === 'new') return <NewTaskPage key={path} projectId={tab} artifact={artifact} />
  if (name === 'tasks') return id ? <TaskPage key={id} id={id} tab={tab} /> : <TasksPage />
  if (name === 'chats') return <ChatsPage id={id} projectId={tab} />
  if (name === 'projects' && id) return <ProjectPage key={id} id={id} tab={tab} />
  if (name === 'add') return <AddProjectPage />
  if (name === 'schedules') return <SchedulesPage />
  if (name === 'clean-up') return <CleanUpPage />
  if (name === 'settings') return id === 'computer' ? <ComputerPage /> : <SpacePage key={space} space={space} />
  return <OverviewPage />
}

export default function App() {
  const [state, setState] = useState<State>()
  const [error, setError] = useState('')
  const [path, setPath] = useState(readPath)
  const [saved, setSpace] = useState(() => localStorage.getItem('orkovo-space') as SpaceId | null)
  const [tag, setTag] = useState(() => localStorage.getItem('orkovo-tag') ?? '')

  const refresh = useCallback(
    () =>
      request<State>('GET', '/state')
        .then((next) => (setState(next), setError('')))
        .catch((problem: Error) => setError(problem.message)),
    [],
  )
  useEffect(() => {
    refresh()
    // A browser keeps at most six connections open to one address, so a tab nobody looks at gives its own back.
    let events: EventSource | undefined
    const listen = () => {
      events?.close()
      events = undefined
      if (document.hidden) return
      events = new EventSource('/api/events')
      events.onmessage = refresh
      events.onerror = () => setError('Orkovo stopped. To start it again, close and open the Orkovo app.')
    }
    listen()
    document.addEventListener('visibilitychange', listen)
    // Another tab of the same page keeps its place.
    const moved = () => setPath((before) => {
      const next = readPath()
      const page = (path: string) => path.split('/').slice(0, path.startsWith('/settings') ? 4 : 3).join()
      if (page(next) !== page(before)) window.scrollTo(0, 0)
      return next
    })
    addEventListener('hashchange', moved)
    return () => (events?.close(), document.removeEventListener('visibilitychange', listen), removeEventListener('hashchange', moved))
  }, [refresh])
  useEffect(() => {
    if (saved) localStorage.setItem('orkovo-space', saved)
    localStorage.setItem('orkovo-tag', tag)
  }, [saved, tag])

  if (!state)
    return (
      <Empty className="min-h-svh">
        <EmptyHeader>
          {error ? <EmptyTitle>Can’t reach Orkovo</EmptyTitle> : <Spinner className="size-5" />}
          <EmptyDescription>{error || 'Loading'}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )

  // Opening something of the other side takes you there.
  const opened = sideOf(state, path)
  if (opened && opened !== saved) setSpace(opened)
  const space = opened ?? saved ?? (state.projects.length && state.projects.every((project) => project.space === 'personal') ? 'personal' : 'work')
  const swap = (next: SpaceId) => {
    if (next === space) return
    setSpace(next)
    setTag('')
    // A page about one project, task or chat belongs to the side you leave.
    const [, name, id] = path.split('/')
    if (!opened && !(name === 'chats' && id && id !== 'new')) return
    const to = name === 'projects' ? '/' : `/${name}`
    setPath(to)
    go(to)
  }
  // A tag that no project of this side uses would hide everything.
  const known = state.projects.some((project) => project.space === space && project.tags.includes(tag)) ? tag : ''
  const problem = error || (state.version !== __VERSION__ && 'Orkovo was updated. To switch to the new version, close and open the Orkovo app. If a task is running, wait until it is done.')
  return (
    <StoreContext value={{ state, space, setSpace, tag: known, setTag, refresh }}>
      <SidebarProvider>
        <AppSidebar path={path} onSwap={swap} />
        <SidebarInset className={cn('min-w-0', 'has-[[data-fill]]:h-[calc(100svh-1rem)] has-[[data-fill]]:min-h-[560px]', path.startsWith('/chats') && 'h-[calc(100svh-1rem)] min-h-[560px]')}>
          {problem && <p role="alert" className="border-b border-tone-amber-line bg-tone-amber-bg px-6 py-2 text-sm text-tone-amber-fg">{problem}</p>}
          <Page path={path} space={space} />
        </SidebarInset>
        <AskToStart path={path} />
      </SidebarProvider>
    </StoreContext>
  )
}
