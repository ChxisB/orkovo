import { useState } from 'react'
import { CalendarClockIcon, ChevronRightIcon, ChevronsUpDownIcon, FolderIcon, HouseIcon, LayoutDashboardIcon, ListChecksIcon, MessageSquareIcon, MoonIcon, PlusIcon, SearchIcon, SettingsIcon, SquarePenIcon, SunIcon, TagIcon } from 'lucide-react'
import { useTheme } from 'next-themes'
import { Chip } from '@/components/bits'
import { openFind } from '@/components/find'
import { Edge } from '@/components/resize'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupAction, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuAction, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarMenuSub, SidebarMenuSubButton, SidebarMenuSubItem } from '@/components/ui/sidebar'
import { payerOf, SIDES, useStore, viewsOf, withSteps, type Limit, type Project, type Provider, type View } from '@/lib/api'
import { AI, aiName, isOpen, planLines, plural, SPACE, VIEW, waits, when } from '@/lib/format'
import { cn } from '@/lib/utils'

const PAGES = [
  { to: '/', name: 'Home', icon: HouseIcon },
  { to: '/dashboard', name: 'Dashboard', icon: LayoutDashboardIcon },
  { to: '/tasks', name: 'Tasks', icon: ListChecksIcon },
  { to: '/chats', name: 'Chats', icon: MessageSquareIcon },
  { to: '/schedules', name: 'Schedules', icon: CalendarClockIcon },
]
/** The parts of a project under its name. Its name opens the Overview, which has a cog for its settings. */
const PARTS = [['chat', 'Chats'], ['tasks', 'Tasks'], ['artifacts', 'Artifacts'], ['context', 'Context'], ['related', 'Related']]

const needs = (count: number) => `${count} ${count === 1 ? 'needs' : 'need'} you`
export const keys = (letter: string) => (/Mac/.test(navigator.userAgent) ? `⌘${letter}` : `Ctrl ${letter}`)

/** You are in Work, in Personal or in Combined, which has the folders that are on both. The menu at the top changes that. */
export function AppSidebar({ path, onSwap, width, onWidth }: { path: string; onSwap: (view: View) => void; /** How wide it was dragged. */ width?: number; onWidth: (width?: number) => void }) {
  const { state, here, projects, tasks, view, tag, setTag } = useStore()
  // Which projects were opened or closed by hand. The others show their parts while you are in them.
  const [folded, setFolded] = useState<Record<string, boolean | undefined>>({})
  const { resolvedTheme, setTheme } = useTheme()
  const needYou = waits(tasks)
  const isOn = (to: string) => (to === '/tasks' ? path === '/tasks' : to === '/' ? path === '/' : path.startsWith(to))
  const { name: side, icon: Side } = VIEW[view]
  // Combined is there once it can have something in it.
  const combined = view === 'both' || state.projects.some((project) => project.both) || Boolean(state.spaces.work.ready && state.spaces.personal.ready)
  const visible = new Set(here.map((project) => project.id))
  const views = (combined ? [...SIDES, 'both' as const] : SIDES).map((id) => {
    const all = state.projects.filter((project) => viewsOf(project).includes(id))
    // What waits in a folder that this view has too is not somewhere else.
    const elsewhere = new Set(all.filter((project) => !visible.has(project.id)).map((project) => project.id))
    const count = id === 'both' ? `${plural(all.length, 'folder')} in both` : plural(all.length, 'project')
    return { id, ...VIEW[id], count, waiting: waits(state.tasks.filter((task) => task.kind === 'task' && elsewhere.has(task.projectId))) }
  })
  const other = views.find((item) => item.waiting)
  // Before there were two sides, people used tags with these names.
  const tags = [...new Set(here.flatMap((project) => project.tags))].filter((name) => !(name.toLowerCase() in SPACE)).sort((a, b) => a.localeCompare(b))
  const dark = resolvedTheme === 'dark'
  // The project you are in and the part of it, also on the page of one of its tasks.
  const [, page, at, tab] = path.split('/')
  const task = page === 'tasks' ? state.tasks.find((item) => item.id === at && item.kind === 'task') : undefined
  const current = page === 'projects' ? at : task?.projectId
  // Its settings are reached from the Overview, so there the name of the project stays lit.
  const part = task ? 'tasks' : PARTS.some(([id]) => id === tab) ? tab : 'overview'
  // The project you are in stays listed when the tag leaves it out, as this menu is the way to its parts.
  const listed = here.filter((project) => project.id === current || projects.includes(project))

  return (
    <Sidebar variant="inset">
      <SidebarHeader className="gap-3">
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton className="h-10">
                  <span className="relative flex size-[26px] shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                    <Side className="size-3.5" />
                    {other && <span className="absolute -top-1 -right-1 size-2.5 rounded-full border-2 border-sidebar bg-tone-amber" />}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{side}{tag && <span className="font-normal text-muted-foreground">, {tag}</span>}</span>
                  <span className="sr-only">Switch between {combined ? 'Work, Personal and Combined' : 'Work and Personal'}{other && `. ${needs(other.waiting)} in ${other.name}`}</span>
                  <ChevronsUpDownIcon className="text-muted-foreground" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-60">
                <DropdownMenuRadioGroup aria-label={combined ? 'Work, Personal or Combined' : 'Work or Personal'} value={view} onValueChange={(id) => onSwap(id as View)}>
                  {views.map(({ id, name, icon: Icon, count, waiting }) => (
                    <DropdownMenuRadioItem key={id} value={id} className="gap-2.5 py-1.5">
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-md border bg-background"><Icon className="size-3.5" /></span>
                      <span className="grid leading-tight">
                        <span className="font-medium">{name}</span>
                        <span className="text-xs text-muted-foreground">{waiting > 0 ? <span className="text-tone-amber-fg">{needs(waiting)}</span> : count}</span>
                      </span>
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
                {tags.length > 0 && <><DropdownMenuSeparator /><DropdownMenuLabel className="text-xs text-muted-foreground">Only with the tag</DropdownMenuLabel></>}
                {tags.map((name) => <DropdownMenuCheckboxItem key={name} checked={tag === name} onCheckedChange={(on) => setTag(on ? name : '')} className="gap-2.5"><TagIcon className="mx-1.5 text-muted-foreground" />{name}</DropdownMenuCheckboxItem>)}
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
        <div className="flex items-center gap-1">
          <button type="button" onClick={openFind} className="flex h-[34px] min-w-0 flex-1 items-center gap-2 rounded-[9px] border bg-background pr-1.5 pl-2.5 text-[13px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
            <SearchIcon aria-hidden className="size-3.5" />Search<kbd className="ml-auto rounded-md bg-muted px-1.5 py-0.5 font-sans text-xs">{keys('K')}</kbd>
          </button>
          <Button asChild variant="ghost" size="icon-sm" title="New task" className="rounded-[9px] text-muted-foreground"><a href="#/"><SquarePenIcon /><span className="sr-only">New task</span></a></Button>
        </div>
      </SidebarHeader>

      <SidebarContent className="gap-1 [scrollbar-width:thin]">
        <SidebarGroup className="py-1">
          <SidebarGroupContent>
            <SidebarMenu>
              {PAGES.map((page) => (
                <SidebarMenuItem key={page.to}>
                  <SidebarMenuButton asChild isActive={isOn(page.to)}><a href={`#${page.to}`} aria-current={isOn(page.to) ? 'page' : undefined}><page.icon />{page.name}</a></SidebarMenuButton>
                  {page.to === '/' && needYou > 0 && <SidebarMenuBadge className="text-tone-amber-fg!" aria-label={needs(needYou)}>{needYou}</SidebarMenuBadge>}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup className="py-1">
          <SidebarGroupLabel className="font-normal text-muted-foreground">{tag ? `${tag} projects` : 'Projects'}</SidebarGroupLabel>
          <SidebarGroupAction asChild title="Add a project" className="top-2 text-muted-foreground"><a href="#/add"><PlusIcon /><span className="sr-only">Add a project</span></a></SidebarGroupAction>
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              {listed.map((project) => {
                const mine = state.tasks.filter((item) => item.projectId === project.id && item.kind === 'task').map((item) => withSteps(state, item))
                const open = mine.filter(isOpen).length
                const waiting = waits(mine)
                const expanded = folded[project.id] ?? project.id === current
                const on = project.id === current && part === 'overview'
                return (
                  <SidebarMenuItem key={project.id}>
                    <SidebarMenuButton asChild isActive={on}>
                      <a href={`#/projects/${project.id}`} aria-current={on ? 'page' : undefined} onClick={() => setFolded((now) => ({ ...now, [project.id]: undefined }))}>
                        <FolderIcon /><span className="truncate">{project.name}</span>
                        {!expanded && waiting > 0 && <span className="ml-auto text-xs text-tone-amber-fg tabular-nums" aria-label={needs(waiting)}>{waiting}</span>}
                      </a>
                    </SidebarMenuButton>
                    <SidebarMenuAction aria-expanded={expanded} aria-label={`${expanded ? 'Hide' : 'Show'} the parts of ${project.name}`} className="text-muted-foreground" onClick={() => setFolded((now) => ({ ...now, [project.id]: !expanded }))}><ChevronRightIcon className={cn('transition-transform', expanded && 'rotate-90')} /></SidebarMenuAction>
                    {expanded && (
                      <SidebarMenuSub className="mr-0 pr-0">
                        {PARTS.map(([id, name]) => {
                          const here = project.id === current && part === id
                          return (
                            <SidebarMenuSubItem key={id}>
                              <SidebarMenuSubButton asChild isActive={here} className="text-[13px]">
                                <a href={`#/projects/${project.id}/${id}`} aria-current={here ? 'page' : undefined}>
                                  <span>{name}</span>
                                  {id === 'tasks' && open > 0 && <span className={cn('ml-auto text-xs tabular-nums', waiting ? 'text-tone-amber-fg' : 'text-muted-foreground')} aria-label={waiting ? needs(waiting) : `${open} open`}>{waiting || open}</span>}
                                </a>
                              </SidebarMenuSubButton>
                            </SidebarMenuSubItem>
                          )
                        })}
                      </SidebarMenuSub>
                    )}
                  </SidebarMenuItem>
                )
              })}
              {!listed.length && <SidebarMenuItem><SidebarMenuButton asChild className="text-muted-foreground"><a href="#/add"><PlusIcon />Add a project</a></SidebarMenuButton></SidebarMenuItem>}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="gap-1">
        <PlanMeter project={state.projects.find((project) => project.id === current)} />
        <div className="flex items-center gap-1">
          <SidebarMenuButton asChild isActive={path.startsWith('/settings')} className="flex-1"><a href="#/settings"><SettingsIcon />Settings</a></SidebarMenuButton>
          <Button variant="ghost" size="icon-sm" className="rounded-[9px] text-muted-foreground" title={dark ? 'Light mode' : 'Dark mode'} aria-label={dark ? 'Light mode' : 'Dark mode'} onClick={() => setTheme(dark ? 'light' : 'dark')}>{dark ? <SunIcon /> : <MoonIcon />}</Button>
        </div>
        <p className="text-center text-xs text-muted-foreground tabular-nums">Orkovo {state.version}</p>
      </SidebarFooter>
      <Edge side="right" label="Width of the menu" min={220} max={() => Math.min(440, window.innerWidth - 560)} width={width} onWidth={onWidth} className="hidden md:block" />
    </Sidebar>
  )
}

const Meter = ({ label, used, className }: { label: string; used: number; className?: string }) => <span role="meter" aria-label={label} aria-valuenow={used} aria-valuemin={0} aria-valuemax={100} className={cn('block h-1 overflow-hidden rounded-full bg-track', className)}><span className={cn('block h-full rounded-full', used >= 90 ? 'bg-tone-amber' : 'bg-muted-foreground')} style={{ width: `${Math.min(100, used)}%` }} /></span>

const limitName = (provider: Provider, limit: Limit) => `${aiName(provider)}, ${limit.name[0].toLowerCase() + limit.name.slice(1)}`

/** A line for each signed-in AI that tells how much of its plan is used: the limit it is closest to. Press to see every limit. Or that someone has to sign in first. */
function PlanMeter({ project }: { /** The one that is open. */ project?: Project }) {
  const { state, view, space, here } = useStore()
  const { ai, provider } = state.spaces[space]
  // A folder on both sides can work with either Claude plan, so both of those are shown.
  const two = view === 'both' || Boolean(project?.both)
  const inUse = !two ? [] : project?.both ? [payerOf(project)] : here.filter((item) => item.both).map(payerOf)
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
      {signIn.map(({ side, account }) => <a key={side} href={SPACE[side].settings} className="flex min-h-8 items-center rounded-md px-2 text-[13px] text-tone-amber-fg outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">{account.installed ? `Sign in to ${aiName(provider)}${two ? ` for ${SPACE[side].name}` : ''}` : `${AI[provider].program} not found`}</a>)}
      {(two || others.length > 0) && (
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" className="@container flex flex-col gap-1.5 rounded-md px-2 py-1.5 text-left text-xs outline-none hover:bg-sidebar-accent focus-visible:ring-3 focus-visible:ring-ring/50">
              {two && (
                <span className="grid grid-cols-[minmax(0,auto)_auto_minmax(1.5rem,1fr)_auto] items-center gap-1.5">
                  <span className="col-span-4 text-muted-foreground">Claude plans</span>
                  {claude.map(({ side, account, used, line }) => (
                    <span key={side} className="contents">
                      <span className={cn('truncate', used && 'font-medium')}>{SPACE[side].name}</span>
                      <span className="whitespace-nowrap text-muted-foreground">{used && 'in use'}</span>
                      {line ? (
                        <>
                          <Meter label={`${SPACE[side].name}, ${limitName('claude', line.most)}`} used={line.most.used} />
                          <span className="text-right text-muted-foreground tabular-nums">{line.most.used}%<span className="@max-[15rem]:hidden"> used</span></span>
                        </>
                      ) : <span className="col-span-2 truncate text-right text-muted-foreground">{account.signedIn ? 'No figures' : account.checking ? 'Looking' : 'Not signed in'}</span>}
                    </span>
                  ))}
                </span>
              )}
              {others.length > 0 && (
                <span className="grid grid-cols-[minmax(0,auto)_minmax(1.5rem,1fr)_auto] items-center gap-1.5">
                  {others.map(({ id, most }) => (
                    <span key={id} className="contents">
                      <span className="truncate">{limitName(id, most).replace('this week', 'week')}</span>
                      <Meter label={limitName(id, most)} used={most.used} />
                      {/* A menu that was dragged narrow has no room for the word. */}
                      <span className="text-right text-muted-foreground tabular-nums">{most.used}%<span className="@max-[13rem]:hidden"> used</span></span>
                    </span>
                  ))}
                </span>
              )}
            </button>
          </PopoverTrigger>
          <PopoverContent side="top" align="start" className="max-h-(--radix-popover-content-available-height) w-80 gap-4 overflow-y-auto p-4 text-[13px]">
            {claude.map(({ side, account, used, line }) => (
              <div key={side} className="flex flex-col gap-3 border-b pb-4">
                <div className="flex items-center justify-between gap-3"><span className="min-w-0"><span className="block font-medium">{SPACE[side].name}</span>{account.email && <span className="block truncate text-muted-foreground">{account.email}</span>}</span>{used && <Chip>In use</Chip>}</div>
                {line ? line.limits.map((limit) => <LimitRow key={limit.name} provider="claude" limit={limit} />)
                  : <span className="text-muted-foreground">{account.signedIn ? 'Claude tells nothing about this plan now.' : account.checking ? 'Looking for your account' : 'Claude is not signed in.'}</span>}
              </div>
            ))}
            {others.flatMap(({ id, limits }) => limits.map((limit) => <LimitRow key={id + limit.name} provider={id} limit={limit} />))}
            <p className={cn('leading-5 text-muted-foreground', (others.length > 0 || !two) && 'border-t pt-3')}>When a plan runs out, your tasks wait and carry on by themselves once it starts again.{two && ' Orkovo never changes plans by itself.'}</p>
          </PopoverContent>
        </Popover>
      )}
    </>
  )
}

const LimitRow = ({ provider, limit }: { provider: Provider; limit: Limit }) => (
  <div className="flex flex-col gap-1.5">
    <div className="flex justify-between gap-3"><span className="font-medium">{limitName(provider, limit)}</span><span className="text-muted-foreground tabular-nums">{limit.used}% used</span></div>
    <Meter label={limitName(provider, limit)} used={limit.used} className="h-[5px]" />
    {limit.resets && <span className="text-muted-foreground">Starts again {when(limit.resets)}</span>}
  </div>
)
