import { CalendarClockIcon, ChevronsUpDownIcon, FolderIcon, HouseIcon, ListChecksIcon, MessageSquareIcon, MoonIcon, PlusIcon, SearchIcon, SettingsIcon, SquarePenIcon, SunIcon, TagIcon } from 'lucide-react'
import { useTheme } from 'next-themes'
import { Word } from '@/components/bits'
import { openFind } from '@/components/find'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupAction, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar'
import { useStore, type Limit, type SpaceId, type Task } from '@/lib/api'
import { AI, aiName, isOpen, plural, PROVIDERS, SPACE, statusOf, when, wordOf } from '@/lib/format'
import { cn } from '@/lib/utils'

const PAGES = [
  { to: '/', name: 'Home', icon: HouseIcon },
  { to: '/tasks', name: 'Tasks', icon: ListChecksIcon },
  { to: '/chats', name: 'Chats', icon: MessageSquareIcon },
  { to: '/schedules', name: 'Schedules', icon: CalendarClockIcon },
]
/** The tasks under a project, at most. The rest is on its page. */
const MOST = 6

const waits = (tasks: Task[]) => tasks.filter((task) => ['answer', 'failed'].includes(statusOf(task)) && wordOf(task).tone !== 'plain').length
const needs = (count: number) => `${count} ${count === 1 ? 'needs' : 'need'} you`
export const keys = (letter: string) => (/Mac/.test(navigator.userAgent) ? `⌘${letter}` : `Ctrl ${letter}`)

/** You are always in Work or in Personal. The menu at the top changes sides. */
export function AppSidebar({ path, onSwap }: { path: string; onSwap: (space: SpaceId) => void }) {
  const { state, here, projects, tasks, space, tag, setTag } = useStore()
  const { resolvedTheme, setTheme } = useTheme()
  const needYou = waits(tasks)
  const isOn = (to: string) => (to === '/tasks' ? path === '/tasks' : to === '/' ? path === '/' : path.startsWith(to))
  const { name: side, icon: Side } = SPACE[space]
  const sides = (Object.keys(SPACE) as SpaceId[]).map((id) => {
    const ids = state.projects.filter((project) => project.space === id).map((project) => project.id)
    return { id, ...SPACE[id], count: ids.length, waiting: id === space ? 0 : waits(state.tasks.filter((task) => task.kind === 'task' && ids.includes(task.projectId))) }
  })
  const other = sides.find((item) => item.waiting)
  // Before there were two sides, people used tags with these names.
  const tags = [...new Set(here.flatMap((project) => project.tags))].filter((name) => !(name.toLowerCase() in SPACE)).sort((a, b) => a.localeCompare(b))
  const dark = resolvedTheme === 'dark'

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
                  <span className="sr-only">Switch between Work and Personal{other && `. ${needs(other.waiting)} in ${other.name}`}</span>
                  <ChevronsUpDownIcon className="text-muted-foreground" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-60">
                <DropdownMenuRadioGroup aria-label="Work or Personal" value={space} onValueChange={(id) => onSwap(id as SpaceId)}>
                  {sides.map(({ id, name, icon: Icon, count, waiting }) => (
                    <DropdownMenuRadioItem key={id} value={id} className="gap-2.5 py-1.5">
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-md border bg-background"><Icon className="size-3.5" /></span>
                      <span className="grid leading-tight">
                        <span className="font-medium">{name}</span>
                        <span className="text-xs text-muted-foreground">{waiting > 0 ? <span className="text-tone-amber-fg">{needs(waiting)}</span> : plural(count, 'project')}</span>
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
            <SidebarMenu className="gap-0">
              {projects.map((project) => {
                const open = tasks.filter((task) => task.projectId === project.id && isOpen(task))
                return (
                  <SidebarMenuItem key={project.id} className="pb-1.5">
                    <SidebarMenuButton asChild isActive={path.startsWith(`/projects/${project.id}`)}><a href={`#/projects/${project.id}`}><FolderIcon /><span className="truncate">{project.name}</span></a></SidebarMenuButton>
                    {open.length > 0 && <ul>{open.slice(0, MOST).map((task) => <li key={task.id}><TaskLine task={task} on={path.split('/')[2] === task.id} /></li>)}</ul>}
                    {open.length > MOST && <a href={`#/projects/${project.id}`} className="flex min-h-7 items-center rounded-md pl-[34px] text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">{open.length - MOST} more</a>}
                  </SidebarMenuItem>
                )
              })}
              {!projects.length && <SidebarMenuItem><SidebarMenuButton asChild className="text-muted-foreground"><a href="#/add"><PlusIcon />Add a project</a></SidebarMenuButton></SidebarMenuItem>}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="gap-1">
        <PlanMeter />
        <div className="flex items-center gap-1">
          <SidebarMenuButton asChild isActive={path.startsWith('/settings')} className="flex-1"><a href="#/settings"><SettingsIcon />Settings</a></SidebarMenuButton>
          <Button variant="ghost" size="icon-sm" className="rounded-[9px] text-muted-foreground" title={dark ? 'Light mode' : 'Dark mode'} aria-label={dark ? 'Light mode' : 'Dark mode'} onClick={() => setTheme(dark ? 'light' : 'dark')}>{dark ? <SunIcon /> : <MoonIcon />}</Button>
        </div>
      </SidebarFooter>
    </Sidebar>
  )
}

function TaskLine({ task, on }: { task: Task; on: boolean }) {
  const { label, tone, live } = wordOf(task)
  return (
    <a href={`#/tasks/${task.id}`} aria-current={on ? 'page' : undefined} title={task.title} className={cn('flex min-h-[30px] items-center gap-2 rounded-md pr-2 pl-[34px] text-[13px] outline-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-3 focus-visible:ring-ring/50', on ? 'bg-sidebar-accent text-sidebar-accent-foreground' : tone === 'amber' || tone === 'green' || tone === 'red' ? 'text-foreground' : 'text-muted-foreground')}>
      <span className="min-w-0 flex-1 truncate">{task.title}</span><Word tone={tone} live={live}>{label}</Word>
    </a>
  )
}

const Meter = ({ label, used, className }: { label: string; used: number; className?: string }) => <span role="meter" aria-label={label} aria-valuenow={used} aria-valuemin={0} aria-valuemax={100} className={cn('block h-1 overflow-hidden rounded-full bg-track', className)}><span className={cn('block h-full rounded-full', used >= 90 ? 'bg-tone-amber' : 'bg-muted-foreground')} style={{ width: `${Math.min(100, used)}%` }} /></span>

/** How much of the plan is used, and when it starts again. Or that someone has to sign in first. */
function PlanMeter() {
  const { state, space } = useStore()
  const { ai, provider } = state.spaces[space]
  const account = ai[provider]
  const most = account.limits?.reduce<Limit | undefined>((top, limit) => (!top || limit.used > top.used ? limit : top), undefined)
  if (!account.signedIn && !account.checking) return <a href={SPACE[space].settings} className="flex min-h-8 items-center rounded-md px-2 text-[13px] text-tone-amber-fg outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">{account.installed ? `Sign in to ${aiName(provider)}` : `${AI[provider].program} not found`}</a>
  if (!most) return null
  const all = PROVIDERS.filter((id) => ai[id].limits?.length)
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="flex min-h-8 items-center gap-2.5 rounded-md px-2 text-[13px] outline-none hover:bg-sidebar-accent focus-visible:ring-3 focus-visible:ring-ring/50"><span>{aiName(provider)} plan</span><Meter label={`${aiName(provider)} plan used`} used={most.used} className="flex-1" /><span className="text-muted-foreground tabular-nums">{most.used}% used</span></button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-80 gap-4 p-4 text-[13px]">
        {all.flatMap((id) => ai[id].limits!.map((limit) => (
          <div key={id + limit.name} className="flex flex-col gap-1.5">
            <div className="flex justify-between gap-3"><span className="font-medium">{aiName(id)}, {limit.name[0].toLowerCase() + limit.name.slice(1)}</span><span className="text-muted-foreground tabular-nums">{limit.used}% used</span></div>
            <Meter label={`${aiName(id)}, ${limit.name}`} used={limit.used} className="h-[5px]" />
            {limit.resets && <span className="text-muted-foreground">Starts again {when(limit.resets)}</span>}
          </div>
        )))}
        <p className="border-t pt-3 leading-5 text-muted-foreground">When a plan runs out, your tasks wait and carry on by themselves once it starts again.</p>
      </PopoverContent>
    </Popover>
  )
}
