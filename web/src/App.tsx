import { useCallback, useEffect, useState } from 'react'
import { AppSidebar } from '@/components/app-sidebar'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { Spinner } from '@/components/ui/spinner'
import { request, StoreContext, type State } from '@/lib/api'
import { cn } from '@/lib/utils'
import AddProjectPage from '@/pages/add-project'
import ChatsPage from '@/pages/chats'
import CleanUpPage from '@/pages/clean-up'
import { DesignPage, DesignsPage, ImportDesignPage } from '@/pages/designs'
import NewTaskPage from '@/pages/new-task'
import OverviewPage from '@/pages/overview'
import ProjectPage from '@/pages/project'
import SchedulesPage from '@/pages/schedules'
import SettingsPage from '@/pages/settings'
import { ImportStandardsPage, StandardsPage } from '@/pages/standards'
import TaskPage from '@/pages/task'
import TasksPage from '@/pages/tasks'

/** The version this page was built for. The server that runs may still be an older one. */
declare const __VERSION__: string

const readPath = () => location.hash.slice(1) || '/'

function Page({ path }: { path: string }) {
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
  if (name === 'settings') return <SettingsPage />
  return <OverviewPage />
}

export default function App() {
  const [state, setState] = useState<State>()
  const [error, setError] = useState('')
  const [path, setPath] = useState(readPath)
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
      events.onerror = () => setError('Orkovo stopped. Run /orkovo:dashboard in Claude to start it again.')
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
  useEffect(() => localStorage.setItem('orkovo-tag', tag), [tag])

  if (!state)
    return (
      <Empty className="min-h-svh">
        <EmptyHeader>
          {error ? <EmptyTitle>Can’t reach Orkovo</EmptyTitle> : <Spinner className="size-5" />}
          <EmptyDescription>{error || 'Loading'}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )

  // A tag that no project uses any more would hide everything.
  const known = state.projects.some((project) => project.tags.includes(tag)) ? tag : ''
  const problem = error || (state.version !== __VERSION__ && 'Orkovo was updated. Run /orkovo:dashboard in Claude to switch to the new version. If a task is running, wait until it is done.')
  return (
    <StoreContext value={{ state, tag: known, setTag, refresh }}>
      <SidebarProvider>
        <AppSidebar path={path} />
        <SidebarInset className={cn('min-w-0', path.startsWith('/chats') && 'h-[calc(100svh-1rem)] min-h-[560px]')}>
          {problem && <p role="alert" className="border-b border-tone-amber-line bg-tone-amber-bg px-6 py-2 text-sm text-tone-amber-fg">{problem}</p>}
          <Page path={path} />
        </SidebarInset>
      </SidebarProvider>
    </StoreContext>
  )
}
