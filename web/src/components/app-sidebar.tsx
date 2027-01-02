import { useEffect, useState } from 'react'
import { BotIcon, CalendarClockIcon, ChevronRightIcon, FolderIcon, FolderOpenIcon, HeartPulseIcon, HouseIcon, LayoutDashboardIcon, MessageSquareIcon, MoonIcon, PlusIcon, SearchIcon, SettingsIcon, SquarePenIcon, SunIcon } from 'lucide-react'
import { useTheme } from 'next-themes'
import { Chip, Word } from '@/components/bits'
import { timeOf, TodoCount, useChats } from '@/components/chat'
import { openFind } from '@/components/find'
import { holds, Unsent } from '@/components/message-box'
import { LimitRow, Meter } from '@/components/meter'
import { Edge } from '@/components/resize'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarHeader, SidebarMenu, SidebarMenuAction, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarSeparator } from '@/components/ui/sidebar'
import { payerOf, SIDES, useRead, useStore, viewsOf, withSteps, type Chat, type Project, type Task, type Use, type View } from '@/lib/api'
import { AI, aiName, goingOf, limitName, menuLines, nearlyFull, planLines, planWords, plural, SPACE, VIEW, waits, wordOf, type Listed } from '@/lib/format'
import { chatsOf, openIn } from '@/lib/kept'
import { cn } from '@/lib/utils'

const PAGES = [
  { to: '/', name: 'Home', icon: HouseIcon },
  { to: '/dashboard', name: 'Dashboard', icon: LayoutDashboardIcon },
  { to: '/chats', name: 'Chats', icon: MessageSquareIcon },
  { to: '/schedules', name: 'Schedules', icon: CalendarClockIcon },
  { to: '/agents', name: 'Agents', icon: BotIcon },
  { to: '/health', name: 'Health', icon: HeartPulseIcon },
]
/** A line of the menu. */
const ROW = 'h-[30px] gap-2.5 text-[13px] [&>svg]:text-muted-foreground'
/** A line of a chat, under its project. `pr-2!`: its button would leave room for the arrow of the project above it. */
const SUB = 'h-7 pr-2! pl-[34px] text-[13px]'
/** How many chats an open project shows before "Show all". */
const FIRST = 6

const needs = (count: number) => `${count} ${count === 1 ? 'needs' : 'need'} you`
export const keys = (letter: string) => (/Mac/.test(navigator.userAgent) ? `⌘${letter}` : `Ctrl ${letter}`)

/** You are in Work, in Personal or in Combined, which has the folders that are on both. The buttons at the top change that. */
export function AppSidebar({ path, project: opened, onSwap, width, onWidth }: { path: string; /** The one the page is about. */ project?: Project; onSwap: (view: View) => void; /** How wide it was dragged. */ width?: number; onWidth: (width?: number) => void }) {
  const { state, projects, tasks, view } = useStore()
  // Which projects were opened or closed by hand. The others show their chats while you are in them.
  const [folded, setFolded] = useState<Record<string, boolean | undefined>>({})
  const { resolvedTheme, setTheme } = useTheme()
  const needYou = waits(tasks)
  const full = nearlyFull(state.machine.disk)
  const isOn = (to: string) => (to === '/' ? path === '/' : path.startsWith(to) && !path.startsWith('/chats/new'))
  // Combined is there once it can have something in it.
  const combined = view === 'both' || state.projects.some((project) => project.both) || Boolean(state.spaces.work.ready && state.spaces.personal.ready)
  const visible = new Set(projects.map((project) => project.id))
  const views = (combined ? [...SIDES, 'both' as const] : SIDES).map((id) => {
    const all = state.projects.filter((project) => viewsOf(project).includes(id))
    // What waits in a folder that this view has too is not somewhere else.
    const elsewhere = new Set(all.filter((project) => !visible.has(project.id)).map((project) => project.id))
    const count = id === 'both' ? `${plural(all.length, 'folder')} in both` : plural(all.length, 'project')
    return { id, name: VIEW[id].name, count, waiting: waits(state.tasks.filter((task) => task.kind === 'task' && elsewhere.has(task.projectId))) }
  })
  const dark = resolvedTheme === 'dark'
  const [, page, at, tab, part] = path.split('/')
  const task = page === 'tasks' ? state.tasks.find((item) => item.id === at && item.kind === 'task') : undefined
  const current = opened?.id

  return (
    <Sidebar>
      <SidebarHeader className="gap-px px-2 pt-2.5 pb-0">
        <div role="group" aria-label={combined ? 'Work, Personal or Combined' : 'Work or Personal'} className="mb-2 flex gap-0.5 rounded-lg bg-sidebar-accent p-0.5">
          {views.map(({ id, name, count, waiting }) => (
            <button key={id} type="button" aria-pressed={id === view} title={waiting ? `${needs(waiting)} in ${name}` : count} onClick={() => onSwap(id)} className="relative h-7 min-w-0 flex-1 rounded-md text-[13px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:bg-background aria-pressed:font-medium aria-pressed:text-foreground aria-pressed:shadow-sm">
              <span className="block truncate px-1">{name}</span>
              {waiting > 0 && <><span aria-hidden className="absolute top-1 right-1 size-1.5 rounded-full bg-tone-amber" /><span className="sr-only">. {needs(waiting)}</span></>}
            </button>
          ))}
        </div>
        <SidebarMenu className="gap-px">
          <SidebarMenuItem>
            <SidebarMenuButton asChild isActive={path.startsWith('/chats/new')} className={cn(ROW, 'font-medium')}>
              <a href="#/chats/new" aria-current={path.startsWith('/chats/new') ? 'page' : undefined}><SquarePenIcon /><span className="flex-1">New chat</span><Unsent id={`new chat ${view}`} /></a>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton onClick={openFind} className={ROW}>
              <SearchIcon /><span className="flex-1">Search</span><kbd className="rounded border px-1 font-sans text-[11px] text-muted-foreground">{keys('K')}</kbd>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <SidebarSeparator className="my-2" />
      </SidebarHeader>

      <SidebarContent className="gap-0 [scrollbar-width:thin]">
        <SidebarGroup className="px-2 py-0">
          <SidebarMenu className="gap-px">
            {PAGES.map((page) => (
              <SidebarMenuItem key={page.to}>
                <SidebarMenuButton asChild isActive={isOn(page.to)} className={ROW}><a href={`#${page.to}`} aria-current={isOn(page.to) ? 'page' : undefined}><page.icon />{page.name}</a></SidebarMenuButton>
                {page.to === '/' && needYou > 0 && <SidebarMenuBadge className="top-[5px]! text-tone-amber-fg!" aria-label={needs(needYou)}>{needYou}</SidebarMenuBadge>}
                {page.to === '/health' && full && <SidebarMenuBadge className="top-[5px]!"><span aria-hidden className="size-2 rounded-full bg-tone-amber" /><span className="sr-only">Storage is nearly full</span></SidebarMenuBadge>}
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>

        <SidebarGroup className="px-2 pt-2.5">
          <div className="flex h-8 shrink-0 items-center justify-between gap-2 pr-1 pl-2 text-xs text-muted-foreground">
            <h2>Projects</h2>
            <Button asChild variant="ghost" size="icon-xs" className="text-muted-foreground" title="Add a project"><a href="#/add"><PlusIcon /><span className="sr-only">Add a project</span></a></Button>
          </div>
          <SidebarMenu className="gap-px">
            {projects.map((project) => {
              const mine = state.tasks.filter((item) => item.projectId === project.id && item.kind === 'task').map((item) => withSteps(state, item))
              const waiting = waits(mine)
              const inside = project.id === current
              const expanded = folded[project.id] ?? inside
              // Its Overview and the other parts that are not a chat: those have tabs at the top.
              const on = inside && page === 'projects' && tab !== 'chat'
              // From elsewhere, back to what was left there. A new chat with nothing in it is not something left.
              const to = () => {
                const left = openIn(project.id)
                const back = !inside && (left.task || (left.chat && (left.chat !== 'new' || holds(`new chat ${project.id}`))))
                return `#${back ? chatsOf(project.id, mine) : `/projects/${project.id}`}`
              }
              const lit = !inside ? [] : page === 'chats' ? [at] : page === 'tasks' ? [task?.chat] : tab === 'chat' ? [part || openIn(project.id).chat] : []
              return (
                <SidebarMenuItem key={project.id}>
                  <div className="group/row relative">
                    <SidebarMenuButton asChild isActive={on} className={ROW}>
                      {/* The menu is not drawn again when a chat is kept, so the address is looked up once more on a press. */}
                      <a href={to()} aria-current={on ? 'page' : undefined} onClick={(event) => { event.currentTarget.href = to(); setFolded((now) => ({ ...now, [project.id]: undefined })) }}>
                        {expanded ? <FolderOpenIcon /> : <FolderIcon />}<span className="min-w-0 flex-1 truncate">{project.name}</span>
                        {!expanded && waiting > 0 && <span className="-mr-6 text-xs text-tone-amber-fg tabular-nums group-focus-within/row:opacity-0 group-hover/row:opacity-0" aria-label={needs(waiting)}>{waiting}</span>}
                      </a>
                    </SidebarMenuButton>
                    <SidebarMenuAction aria-expanded={expanded} aria-label={`${expanded ? 'Hide' : 'Show'} the chats of ${project.name}`} className="top-[5px]! text-muted-foreground opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100" onClick={() => setFolded((now) => ({ ...now, [project.id]: !expanded }))}><ChevronRightIcon className={cn('transition-transform', expanded && 'rotate-90')} /></SidebarMenuAction>
                  </div>
                  {expanded && <MenuChats project={project} tasks={mine} lit={lit} />}
                </SidebarMenuItem>
              )
            })}
            {!projects.length && <SidebarMenuItem><SidebarMenuButton asChild className={cn(ROW, 'text-muted-foreground')}><a href="#/add"><PlusIcon />Add a project</a></SidebarMenuButton></SidebarMenuItem>}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="gap-px px-2 pt-1 pb-2.5">
        <PlanMeter project={state.projects.find((project) => project.id === current)} />
        <UseMeter />
        <div className="flex items-center gap-1">
          <SidebarMenuButton asChild isActive={path.startsWith('/settings')} className={cn(ROW, 'flex-1')}><a href="#/settings"><SettingsIcon />Settings</a></SidebarMenuButton>
          <Button variant="ghost" size="icon-sm" className="text-muted-foreground" title={dark ? 'Light mode' : 'Dark mode'} aria-label={dark ? 'Light mode' : 'Dark mode'} onClick={() => setTheme(dark ? 'light' : 'dark')}>{dark ? <SunIcon /> : <MoonIcon />}</Button>
        </div>
        <p className="pt-1 text-center text-xs text-muted-foreground tabular-nums">Orkovo {state.version}</p>
      </SidebarFooter>
      <Edge side="right" label="Width of the menu" min={220} max={() => Math.min(440, window.innerWidth - 560)} width={width} onWidth={onWidth} className="hidden md:block" />
    </Sidebar>
  )
}

const whole = (used: number) => (used < 1 ? used : Math.round(used))
const percent = (used: number) => (used > 0 && used < 1 ? 'under 1%' : `${whole(used)}%`)

/** What GET /api/use says. It is read every 5 seconds while the page can be seen, and at once when it can be again. */
export function useUse() {
  const [asked, setAsked] = useState(0)
  useEffect(() => {
    let timer = 0
    const ask = () => setAsked((times) => times + 1)
    const seen = () => {
      clearInterval(timer)
      if (document.hidden) return
      ask()
      timer = window.setInterval(ask, 5000)
    }
    seen()
    document.addEventListener('visibilitychange', seen)
    return () => (clearInterval(timer), document.removeEventListener('visibilitychange', seen))
  }, [])
  return useRead<Use>(asked ? '/use' : '', asked)
}

/** The lines of the box, heaviest first. A name shows where this view has its project. Of the others only the total of their side shows: the names stay over there. */
export function linesOfUse({ gpu, rows }: Use, projects: Project[], view: View) {
  const named = rows.flatMap((row) => {
    const project = projects.find((item) => item.id === row.projectId)
    return project ? [{ ...row, project, here: viewsOf(project).includes(view) }] : []
  })
  const elsewhere = SIDES.flatMap((side) => {
    const theirs = named.filter((row) => !row.here && row.project.space === side)
    const sum = (kind: 'cpu' | 'gpu') => theirs.reduce((total, row) => total + (row[kind] ?? 0), 0)
    return theirs.length ? [{ key: side, name: SPACE[side].name, to: '', cpu: sum('cpu'), gpu: gpu === null ? null : sum('gpu') }] : []
  })
  return [
    ...named.filter((row) => row.here).map((row) => ({ key: `${row.kind}:${row.id}`, name: row.title, to: row.kind === 'chat' ? `#/projects/${row.projectId}/chat/${row.id}` : `#/tasks/${row.id}`, cpu: row.cpu, gpu: row.gpu })),
    ...elsewhere,
    ...rows.filter((row) => !row.kind).map((row) => ({ key: 'itself', name: row.title, to: '', cpu: row.cpu, gpu: row.gpu })),
  ].sort((a, b) => b.cpu - a.cpu || (b.gpu ?? 0) - (a.gpu ?? 0))
}

/** How much of this computer's CPU and GPU Orkovo uses. Press to see what each task and chat uses. */
function UseMeter() {
  const { state, view } = useStore()
  const { data, error } = useUse()
  const [open, setOpen] = useState(false)
  // A server from before this has no figures. The page can be newer than the server.
  if (error || !data) return null
  const { cpu, gpu, rows } = data
  // Before the first figure there is a dash. Once the CPU has one, a GPU without one can't be read: it has no text.
  const meters = ([['CPU', cpu], ['GPU', gpu]] as const).map(([name, used]) => ({ name, used, text: used !== null ? percent(used) : cpu === null ? '–' : '' }))
  const spoken = meters.map(({ name, used, text }) => `${name} ${used !== null ? text : text ? 'no figure yet' : 'not available on this computer'}`).join(', ')
  const lines = linesOfUse(data, state.projects, view)
  const columns = gpu === null ? 'grid-cols-[minmax(0,1fr)_3.75rem]' : 'grid-cols-[minmax(0,1fr)_3.75rem_3.75rem]'
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={`This computer: ${spoken}`} className="grid min-h-[46px] grid-cols-[1.75rem_minmax(1.5rem,1fr)_minmax(3.5rem,auto)] content-center items-center gap-x-2.5 rounded-md px-2 py-[5px] text-left text-[13px] leading-[18px] outline-none hover:bg-sidebar-accent focus-visible:ring-3 focus-visible:ring-ring/50">
          {meters.map(({ name, used, text }) => (
            <span key={name} className="contents">
              <span>{name}</span>
              {text ? (
                <>
                  <Meter label={name} used={whole(used ?? 0)} />
                  <span className="text-right text-muted-foreground tabular-nums">{text}</span>
                </>
              ) : <span className="col-span-2 text-xs text-muted-foreground">Not available on this computer</span>}
            </span>
          ))}
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" aria-label="What uses this computer" className="max-h-(--radix-popover-content-available-height) w-80 gap-2.5 overflow-y-auto p-4 text-[13px]">
        {cpu !== null && (
          <>
            {!rows.some((row) => row.kind) && <p>No task uses this computer right now.</p>}
            <div aria-hidden className={cn('grid gap-2 text-right text-xs font-medium text-muted-foreground', columns)}><span /><span>CPU</span>{gpu !== null && <span>GPU</span>}</div>
            <ul className="flex flex-col gap-2">
              {lines.map((line) => (
                <li key={line.key} className={cn('grid gap-2', columns)}>
                  <span className="wrap-anywhere">{line.to ? <a href={line.to} onClick={() => setOpen(false)} className="rounded outline-none hover:underline hover:underline-offset-3 focus-visible:ring-3 focus-visible:ring-ring/50">{line.name}</a> : line.name}</span>
                  <span className="text-right tabular-nums"><span className="sr-only">CPU </span>{percent(line.cpu)}</span>
                  {line.gpu !== null && <span className="text-right tabular-nums"><span className="sr-only">GPU </span>{percent(line.gpu)}</span>}
                </li>
              ))}
            </ul>
            {gpu === null && <p className="text-muted-foreground">GPU: Not available on this computer.</p>}
          </>
        )}
        <p className="border-t pt-2.5 leading-5 text-muted-foreground">The AI thinks on its maker's servers. This is what builds, tests and browsers use on this computer. 100% is the whole computer.</p>
      </PopoverContent>
    </Popover>
  )
}

/** The chats of an open project. Only an open project is read. */
function MenuChats({ project, tasks, lit }: { project: Project; tasks: Task[]; /** The one that is open. */ lit: (string | undefined)[] }) {
  const { chats } = useChats('', project.id)
  const [all, setAll] = useState(false)
  if (!chats) return null
  const lines = menuLines(chats, tasks, project.id)
  if (!lines.length) return <p className={cn(SUB, 'flex items-center text-muted-foreground')}>No chats yet</p>
  const isLit = (line: ChatLine) => lit.includes(line.chat.id)
  return (
    <SidebarMenu aria-label={`Chats in ${project.name}`} className="mt-px gap-px">
      {/* The open one stays in view, however far down it is. */}
      {lines.filter((line, at) => all || at < FIRST || isLit(line)).map((line) => {
        const { id, title } = line.chat
        const on = isLit(line)
        return (
          <SidebarMenuItem key={id}>
            <SidebarMenuButton asChild isActive={on} className={SUB}>
              <a href={`#/projects/${project.id}/chat/${id}`} title={title} aria-current={on ? 'page' : undefined}>
                <span className="min-w-0 flex-1 truncate">{title}</span><TodoCount chat={line.chat} /><Right line={line} on={on} />
              </a>
            </SidebarMenuButton>
          </SidebarMenuItem>
        )
      })}
      {lines.length > FIRST && <SidebarMenuItem><SidebarMenuButton aria-expanded={all} onClick={() => setAll(!all)} className={cn(SUB, 'text-muted-foreground')}>{all ? 'Show less' : 'Show all'}</SidebarMenuButton></SidebarMenuItem>}
    </SidebarMenu>
  )
}

type ChatLine = Extract<Listed, { chat: Chat }>

/** What a chat's line says on the right: that it waits for you, that it works, that something is not sent, or since when. */
export function Right({ line, on }: { line: ChatLine; on: boolean }) {
  const { chat, todo, at } = line
  if (chat.state === 'ask') return <Word tone="amber">Answer</Word>
  // The TODO that the chat speaks for.
  const going = todo && goingOf(todo)
  if (going === 'you' || going === 'check') return <Word tone={wordOf(todo!).tone}>{wordOf(todo!).label}</Word>
  if (going === 'working' || chat.state === 'work') return <Word tone="blue" live>Working</Word>
  // The open chat shows its box.
  if (!on && holds(chat.id)) return <Unsent id={chat.id} />
  return <span className="shrink-0 text-xs font-normal text-muted-foreground tabular-nums">{timeOf({ state: 'done', at })}</span>
}

/** One line for a plan: whose it is, and how much of it is used. */
const PlanLine = ({ name, words, used }: { name: string; words: string; /** The folder that is open works with this one. */ used?: boolean }) => (
  <span className="flex items-baseline gap-2" title={`${name}: ${words}${used ? ', in use' : ''}`}>
    <span className={cn('shrink-0', used && 'font-medium text-foreground')}>{name}{used && <span className="sr-only">, in use</span>}</span>
    <span className="ml-auto min-w-0 truncate">{words}</span>
  </span>
)

/** A line for each signed-in AI that tells how much of its plan is used. Press to see every limit. Or that someone has to sign in first. */
function PlanMeter({ project }: { /** The one that is open. */ project?: Project }) {
  const { state, view, space, projects } = useStore()
  const { ai, provider } = state.spaces[space]
  // A folder on both sides can work with either Claude plan, so both of those are shown.
  const two = view === 'both' || Boolean(project?.both)
  const inUse = !two ? [] : project?.both ? [payerOf(project)] : projects.filter((item) => item.both).map(payerOf)
  const claude = !two ? [] : SIDES.map((side) => {
    const account = state.spaces[side].ai.claude
    return { side, account, used: inUse.includes(side), line: planLines(state.spaces[side].ai).find(({ id }) => id === 'claude') }
  })
  const others = planLines(ai).filter(({ id }) => !two || id !== 'claude')
  // Who has to sign in: the default AI of this side, and where that is Claude, whoever pays for it.
  const signIn = (provider === 'claude' && inUse.length ? SIDES.filter((side) => inUse.includes(side)) : [space])
    .map((side) => ({ side, account: state.spaces[side].ai[provider] }))
    .filter(({ account }) => !account.signedIn && !account.checking)
  return (
    <>
      {signIn.map(({ side, account }) => <a key={side} href={SPACE[side].settings} className="flex min-h-8 items-center rounded-md px-2 text-[13px] text-tone-amber-fg outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">{!account.installed ? `${AI[provider].program} not found` : account.old ? 'OpenCode needs an update' : `${provider === 'opencode' ? 'No model for OpenCode' : `Sign in to ${aiName(provider)}`}${two ? ` for ${SPACE[side].name}` : ''}`}</a>)}
      {(two || others.length > 0) && (
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" className="flex flex-col gap-1 rounded-md px-2 py-1.5 text-left text-xs text-muted-foreground tabular-nums outline-none hover:bg-sidebar-accent focus-visible:ring-3 focus-visible:ring-ring/50">
              {claude.map(({ side, account, used, line }) => <PlanLine key={side} name={`Claude, ${SPACE[side].name}`} used={used} words={line ? planWords(line) : account.signedIn ? 'No figures' : account.checking ? 'Looking' : 'Not signed in'} />)}
              {others.map((line) => <PlanLine key={line.id} name={aiName(line.id)} words={planWords(line)} />)}
              <span className="sr-only">Used of each plan. Show every limit.</span>
            </button>
          </PopoverTrigger>
          <PopoverContent side="top" align="start" className="max-h-(--radix-popover-content-available-height) w-80 gap-4 overflow-y-auto p-4 text-[13px]">
            {claude.map(({ side, account, used, line }) => (
              <div key={side} className="flex flex-col gap-3 border-b pb-4">
                <div className="flex items-center justify-between gap-3"><span className="min-w-0"><span className="block font-medium">{SPACE[side].name}</span>{account.email && <span className="block truncate text-muted-foreground">{account.email}</span>}</span>{used && <Chip>In use</Chip>}</div>
                {line ? line.limits.map((limit) => <LimitRow key={limit.name} name={limitName('claude', limit)} limit={limit} />)
                  : <span className="text-muted-foreground">{account.signedIn ? 'Claude tells nothing about this plan now.' : account.checking ? 'Looking for your account' : 'Claude is not signed in.'}</span>}
              </div>
            ))}
            {others.flatMap(({ id, limits }) => limits.map((limit) => <LimitRow key={id + limit.name} name={limitName(id, limit)} limit={limit} />))}
            <p className={cn('leading-5 text-muted-foreground', (others.length > 0 || !two) && 'border-t pt-3')}>When a plan runs out, your tasks wait and carry on by themselves once it starts again.{two && ' Orkovo never changes plans by itself.'}</p>
          </PopoverContent>
        </Popover>
      )}
    </>
  )
}
