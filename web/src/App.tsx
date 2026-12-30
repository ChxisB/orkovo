import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import { AppSidebar } from '@/components/app-sidebar'
import { Find } from '@/components/find'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { useWidth } from '@/components/resize'
import { TaskDrawer } from '@/components/task-drawer'
import { AskToStart } from '@/components/task-extras'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { Spinner } from '@/components/ui/spinner'
import { go, request, SIDES, StoreContext, viewsOf, type Project, type SpaceId, type State, type View } from '@/lib/api'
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
import { AccountsPage, CombinedPage, ComputerPage, FactoryPage } from '@/pages/settings'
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

/** The project that the page is about, when it is about one. The Chats page says which one its open chat is in. */
function projectOn(state: State, path: string, chat: string) {
  const [, name, id, tab] = path.split('/')
  const found = name === 'projects' ? id : id === 'new' ? tab : name === 'chats' ? id && chat : name === 'tasks' ? state.tasks.find((task) => task.id === id)?.projectId : ''
  return state.projects.find((item) => item.id === found)
}

/** The views that can show this page, when it is about something of one side or about one project. */
function viewsFor(state: State, path: string, project?: Project): View[] | undefined {
  const [, name, id, tab] = path.split('/')
  if (name !== 'settings') return name === 'agents' ? SIDES : project && viewsOf(project)
  const side = id === 'work' || id === 'personal' ? id : id === 'design' ? state.designs.find((item) => item.id === tab)?.space : undefined
  // Combined has one page of settings. All the others are those of one side.
  return side ? [side] : id ? SIDES : undefined
}

function Page({ path, view, space }: { path: string; view: View; space: SpaceId }) {
  const [, name, id, tab, artifact] = path.split('/')
  if (name === 'settings' && id === 'standards') return tab === 'import' ? <ImportStandardsPage /> : <StandardsPage />
  if (name === 'settings' && id === 'design') return tab === 'import' ? <ImportDesignPage /> : tab ? <DesignPage key={tab} id={tab} part={artifact} /> : <DesignsPage />
  // It starts again in another view, so words typed for one side are never added to the other.
  if (name === 'tasks' && id === 'new') return <NewTaskPage key={`${view} ${path}`} projectId={tab} artifact={artifact} />
  if (name === 'tasks' && id) return <TaskPage key={id} id={id} tab={tab} />
  if (name === 'dashboard') return <DashboardPage />
  if (name === 'chats') return <ChatsPage id={id} projectId={tab} />
  if (name === 'projects' && id) return <ProjectPage key={id} id={id} tab={tab} part={artifact} />
  if (name === 'add') return <AddProjectPage />
  if (name === 'schedules') return <SchedulesPage />
  // Each side has its own, so what is filled in does not go along to the other one.
  if (name === 'agents') return <AgentsPage key={space} />
  if (name === 'clean-up') return <CleanUpPage />
  if (name === 'settings') return id === 'computer' ? <ComputerPage /> : id === 'factory' || tab === 'factory' ? <FactoryPage key={space} space={space} /> : !id && view === 'both' ? <CombinedPage /> : <AccountsPage space={space} />
  return <HomePage />
}

export default function App() {
  const [state, setState] = useState<State>()
  const [error, setError] = useState('')
  const [path, setPath] = useState(readPath)
  const [saved, setSaved] = useState(() => localStorage.getItem('orkovo-space') as View | null)
  /** Combined was chosen just now, it is not only where the page was left. */
  const [chose, setChose] = useState(false)
  const [chatProject, setChatProject] = useState('')
  const setView = useCallback((next: View) => { setSaved(next); if (next === 'both') setChose(true) }, [])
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

  const shared = state.projects.find((project) => project.both)
  const fallback: SpaceId = state.projects.length && state.projects.every((project) => project.space === 'personal') ? 'personal' : 'work'
  // When the page was left in Combined and no folder is on both sides any more, it opens on a side.
  const empty = !shared && !(chose && state.spaces.work.ready && state.spaces.personal.ready)
  const kept = saved === 'both' && empty ? fallback : (saved ?? fallback)
  const project = projectOn(state, path, chatProject)
  const opened = viewsFor(state, path, project)
  // Opening something that this view does not have takes you there.
  const view = !opened || opened.includes(kept) ? kept : (opened.find((side) => side === shared?.space) ?? opened[0])
  if (view !== saved && (saved || opened)) setSaved(view)
  const space = view !== 'both' ? view : ((project ?? shared)?.space ?? fallback)
  const swap = (next: View) => {
    if (next === view) return
    setView(next)
    setTag('')
    setSetup('')
    // A page about one project, task or chat stays only when the new view has its project too.
    const [, name, id] = path.split('/')
    const chat = name === 'chats' && id && id !== 'new'
    if (opened ? opened.includes(next) : !chat) return
    // Combined has no page of agents, so there you go home.
    const to = name === 'projects' || (name === 'agents' && next === 'both') ? '/' : newAddress(`/${name}`)
    setPath(to)
    go(to)
  }
  // A tag that no project of this view uses would hide everything.
  const known = state.projects.some((item) => viewsOf(item).includes(view) && item.tags.includes(tag)) ? tag : ''
  const problem = error || (state.version !== __VERSION__ && 'Orkovo was updated. To switch to the new version, close and open the Orkovo app. If a task is running, wait until it is done.')
  const banner = problem && <p role="alert" className="border-b border-tone-amber-line bg-tone-amber-bg px-6 py-2 text-sm text-tone-amber-fg">{problem}</p>
  const store = { state, view, setView, space, tag: known, setTag, refresh, setChatProject }
  const leave = (next: SpaceId) => { setSetup(''); setView(next); setPath('/'); go('/') }
  if (setup === 'first')
    return (
      <StoreContext value={store}>
        <div className="h-svh min-h-[560px] bg-sidebar p-2"><main className="flex h-full flex-col overflow-hidden rounded-xl border bg-background">{banner}<Setup onClose={leave} /></main></div>
      </StoreContext>
    )
  // The settings of a side can be opened before it is ready. A side with a folder on it needs no first steps, and neither does Combined.
  const settingUp = view !== 'both' && !project?.both && (setup === 'saved' || (canSetUp(state) && !state.spaces[view].ready && !shared)) && !['settings', 'add', 'clean-up'].includes(path.split('/')[1])
  return (
    <StoreContext value={store}>
      <SidebarProvider style={{ '--sidebar-width': menuWidth ? `${menuWidth}px` : '17rem' } as CSSProperties}>
        <AppSidebar path={path} onSwap={swap} width={menuWidth} onWidth={setMenuWidth} />
        <SidebarInset className="h-[calc(100svh-1rem)] min-h-[560px] min-w-0 overflow-hidden">
          {banner}
          {settingUp ? <Setup key={space} side={space} onSaved={() => setSetup('saved')} onClose={leave} /> : <Page path={path} view={view} space={space} />}
        </SidebarInset>
        <AskToStart path={path} />
        <Find />
        {/* Going to another page closes it. */}
        <TaskDrawer key={path} />
      </SidebarProvider>
    </StoreContext>
  )
}
