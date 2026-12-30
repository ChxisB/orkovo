import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import { AppSidebar } from '@/components/app-sidebar'
import { Find } from '@/components/find'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { useWidth } from '@/components/resize'
import { TaskDrawer } from '@/components/task-drawer'
import { AskToStart } from '@/components/task-extras'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { Spinner } from '@/components/ui/spinner'
import { go, request, StoreContext, type SpaceId, type State } from '@/lib/api'
import AddProjectPage from '@/pages/add-project'
import AgentsPage from '@/pages/agents'
import ChatsPage from '@/pages/chats'
import CleanUpPage from '@/pages/clean-up'
import DashboardPage from '@/pages/dashboard'
import { DesignPage, DesignsPage, ImportDesignPage } from '@/pages/designs'
import NewTaskPage from '@/pages/new-task'
import HomePage from '@/pages/home'
import ProjectPage from '@/pages/project'
import SchedulesPage from '@/pages/schedules'
import Setup from '@/pages/setup'
import { AccountsPage, ComputerPage, FactoryPage } from '@/pages/settings'
import { ImportStandardsPage, StandardsPage } from '@/pages/standards'
import TaskPage from '@/pages/task'

/** The version this page was built for. The server that runs may still be an older one. */
declare const __VERSION__: string

/** A server from before the first steps does not know who is ready. */
const canSetUp = (state: State) => state.version === __VERSION__

/** The board, list and flow of tasks are gone, so an old link to them leads to the chats. */
const newAddress = (path: string) => path.replace(/^\/tasks\/?$/, '/chats').replace(/^\/projects\/([^/]+)\/tasks\/?$/, '/projects/$1/chat')

function readPath() {
  const path = location.hash.slice(1) || '/'
  const to = newAddress(path)
  // In place of the old address, so that Back does not lead there again.
  if (to !== path) history.replaceState(null, '', `#${to}`)
  return to
}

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
  // It starts again on the other side, so words typed for one side are never added to the other.
  if (name === 'tasks' && id === 'new') return <NewTaskPage key={`${space} ${path}`} projectId={tab} artifact={artifact} />
  if (name === 'tasks' && id) return <TaskPage key={id} id={id} tab={tab} />
  if (name === 'dashboard') return <DashboardPage />
  if (name === 'chats') return <ChatsPage id={id} projectId={tab} />
  if (name === 'projects' && id) return <ProjectPage key={id} id={id} tab={tab} part={artifact} />
  if (name === 'add') return <AddProjectPage />
  if (name === 'schedules') return <SchedulesPage />
  // Each side has its own, so what is filled in does not go along to the other one.
  if (name === 'agents') return <AgentsPage key={space} />
  if (name === 'clean-up') return <CleanUpPage />
  if (name === 'settings') return id === 'computer' ? <ComputerPage /> : id === 'factory' || tab === 'factory' ? <FactoryPage key={space} space={space} /> : <AccountsPage space={space} />
  return <HomePage />
}

export default function App() {
  const [state, setState] = useState<State>()
  const [error, setError] = useState('')
  const [path, setPath] = useState(readPath)
  const [saved, setSpace] = useState(() => localStorage.getItem('orkovo-space') as SpaceId | null)
  const [tag, setTag] = useState(() => localStorage.getItem('orkovo-tag') ?? '')
  /** The first steps: 'first' takes the whole window, 'saved' shows what is ready, until you go on. */
  const [setup, setSetup] = useState<'first' | 'saved' | ''>()
  const [menuWidth, setMenuWidth] = useWidth('menu')

  const refresh = useCallback(
    () =>
      request<State>('GET', '/state')
        // The same state once more is not taken, so the page is not drawn again for nothing.
        .then((next) => (setState((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next)), setError(''), setSetup((now) => now ?? (canSetUp(next) && !next.spaces.work.ready && !next.spaces.personal.ready ? 'first' : ''))))
        .catch((problem: Error) => setError(problem.message)),
    [],
  )
  useEffect(() => {
    refresh()
    // A browser keeps at most six connections open to one address, so a tab nobody looks at gives its own back.
    let events: EventSource | undefined
    // The chats that are on the page read again when they hear this.
    const chatNews = () => dispatchEvent(new Event('orkovo-chats'))
    const listen = () => {
      events?.close()
      events = undefined
      if (document.hidden) return
      events = new EventSource('/api/events')
      events.onmessage = () => (refresh(), chatNews())
      events.addEventListener('chats', chatNews)
      events.onerror = () => setError('Orkovo stopped. To start it again, close and open the Orkovo app.')
    }
    listen()
    document.addEventListener('visibilitychange', listen)
    // Another tab of the same page keeps its place.
    const moved = () => (setPath(readPath()), setSetup((now) => (now === 'saved' ? '' : now)))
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
    setSetup('')
    // A page about one project, task or chat belongs to the side you leave.
    const [, name, id] = path.split('/')
    if (!opened && !(name === 'chats' && id && id !== 'new')) return
    const to = name === 'projects' ? '/' : newAddress(`/${name}`)
    setPath(to)
    go(to)
  }
  // A tag that no project of this side uses would hide everything.
  const known = state.projects.some((project) => project.space === space && project.tags.includes(tag)) ? tag : ''
  const problem = error || (state.version !== __VERSION__ && 'Orkovo was updated. To switch to the new version, close and open the Orkovo app. If a task is running, wait until it is done.')
  const banner = problem && <p role="alert" className="border-b border-tone-amber-line bg-tone-amber-bg px-6 py-2 text-sm text-tone-amber-fg">{problem}</p>
  const store = { state, space, setSpace, tag: known, setTag, refresh }
  const leave = (next: SpaceId) => { setSetup(''); setSpace(next); setPath('/'); go('/') }
  if (setup === 'first')
    return (
      <StoreContext value={store}>
        <div className="h-svh min-h-[560px] bg-sidebar p-2"><main className="flex h-full flex-col overflow-hidden rounded-xl border bg-background">{banner}<Setup onClose={leave} /></main></div>
      </StoreContext>
    )
  // The settings of a side can be opened before it is ready.
  const settingUp = (setup === 'saved' || (canSetUp(state) && !state.spaces[space].ready)) && !['settings', 'add', 'clean-up'].includes(path.split('/')[1])
  return (
    <StoreContext value={store}>
      <SidebarProvider style={{ '--sidebar-width': menuWidth ? `${menuWidth}px` : '17rem' } as CSSProperties}>
        <AppSidebar path={path} onSwap={swap} width={menuWidth} onWidth={setMenuWidth} />
        <SidebarInset className="h-[calc(100svh-1rem)] min-h-[560px] min-w-0 overflow-hidden">
          {banner}
          {settingUp ? <Setup key={space} side={space} onSaved={() => setSetup('saved')} onClose={leave} /> : <Page path={path} space={space} />}
        </SidebarInset>
        <AskToStart path={path} />
        <Find />
        {/* Going to another page closes it. */}
        <TaskDrawer key={path} />
      </SidebarProvider>
    </StoreContext>
  )
}
