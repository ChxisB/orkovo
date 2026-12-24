import { CalendarClockIcon, ChevronsUpDownIcon, FolderIcon, LayoutDashboardIcon, ListChecksIcon, MessageSquareIcon, MoonIcon, PlusIcon, SettingsIcon, SunIcon, TagIcon } from 'lucide-react'
import { useTheme } from 'next-themes'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupAction, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar'
import { useStore, type SpaceId, type Task } from '@/lib/api'
import { AI, aiName, plural, SPACE, statusOf } from '@/lib/format'

const PAGES = [
  { to: '/', name: 'Overview', icon: LayoutDashboardIcon },
  { to: '/tasks', name: 'Tasks', icon: ListChecksIcon },
  { to: '/chats', name: 'Chats', icon: MessageSquareIcon },
  { to: '/schedules', name: 'Schedules', icon: CalendarClockIcon },
]

const waits = (tasks: Task[]) => tasks.filter((task) => ['answer', 'failed'].includes(statusOf(task))).length
const needs = (count: number) => `${count} ${count === 1 ? 'needs' : 'need'} you`

/** You are always in Work or in Personal. The menu at the top changes sides. */
export function AppSidebar({ path, onSwap }: { path: string; onSwap: (space: SpaceId) => void }) {
  const { state, here, projects, tasks, space, tag, setTag } = useStore()
  const { resolvedTheme, setTheme } = useTheme()
  const needYou = waits(tasks)
  const isOn = (to: string) => (to === '/' ? path === '/' : path.startsWith(to))
  const { name: side, icon: Side } = SPACE[space]
  const sides = (Object.keys(SPACE) as SpaceId[]).map((id) => {
    const ids = state.projects.filter((project) => project.space === id).map((project) => project.id)
    return { id, ...SPACE[id], count: ids.length, waiting: id === space ? 0 : waits(state.tasks.filter((task) => task.kind === 'task' && ids.includes(task.projectId))) }
  })
  const other = sides.find((item) => item.waiting)
  const { ai, provider } = state.spaces[space]
  const account = ai[provider]
  // Before there were two sides, people used tags with these names.
  const tags = [...new Set(here.flatMap((project) => project.tags))].filter((name) => !(name.toLowerCase() in SPACE)).sort((a, b) => a.localeCompare(b))

  return (
    <Sidebar variant="inset">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton size="lg">
                  <span className="relative flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                    <Side className="size-4" />
                    {other && <span className="absolute -top-1 -right-1 size-3 rounded-full border-2 border-sidebar bg-tone-amber" />}
                  </span>
                  <span className="grid flex-1 text-left leading-tight">
                    <span className="truncate text-sm font-medium">{side}</span>
                    {tag && <span className="truncate text-xs text-muted-foreground">{tag}</span>}
                    {!tag && (other ? <span className="truncate text-xs text-tone-amber-fg">{needs(other.waiting)} in {other.name}</span> : <span className="truncate text-xs text-muted-foreground">Orkovo</span>)}
                    <span className="sr-only">, switch between Work and Personal</span>
                  </span>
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
                        <span className="text-xs text-muted-foreground">{plural(count, 'project')}{waiting > 0 && <span className="text-tone-amber-fg"> · {needs(waiting)}</span>}</span>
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
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {PAGES.map((page) => (
                <SidebarMenuItem key={page.to}>
                  <SidebarMenuButton asChild isActive={isOn(page.to)}>
                    <a href={`#${page.to}`}><page.icon />{page.name}</a>
                  </SidebarMenuButton>
                  {page.to === '/tasks' && needYou > 0 && <SidebarMenuBadge className="border border-tone-amber-line bg-tone-amber-bg text-tone-amber-fg!" aria-label={needs(needYou)}>{needYou}</SidebarMenuBadge>}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>{tag ? `${tag} projects` : 'Projects'}</SidebarGroupLabel>
          <SidebarGroupAction asChild title="Add a project"><a href="#/add"><PlusIcon /><span className="sr-only">Add a project</span></a></SidebarGroupAction>
          <SidebarGroupContent>
            <SidebarMenu>
              {projects.map((project) => {
                const statuses = tasks.filter((task) => task.projectId === project.id).map(statusOf)
                const [dot, label] = statuses.includes('answer') ? ['bg-tone-amber', 'Needs your answer'] : statuses.includes('failed') ? ['bg-tone-red', 'Needs a look'] : statuses.includes('working') ? ['bg-tone-blue', 'Working'] : ['bg-track', 'Nothing going on']
                return (
                  <SidebarMenuItem key={project.id}>
                    <SidebarMenuButton asChild isActive={path.split('/')[2] === project.id}>
                      <a href={`#/projects/${project.id}`}>
                        <FolderIcon />
                        <span className="truncate">{project.name}</span>
                        <span role="img" aria-label={label} title={label} className={`ml-auto size-2 shrink-0 rounded-full ${dot}`} />
                      </a>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
              {!projects.length && (
                <SidebarMenuItem>
                  <SidebarMenuButton asChild className="text-muted-foreground"><a href="#/add"><PlusIcon />Add a project</a></SidebarMenuButton>
                </SidebarMenuItem>
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild size="lg" isActive={path.startsWith('/settings')}>
              <a href="#/settings">
                <SettingsIcon />
                <span className="grid flex-1 text-left leading-tight">
                  <span className="truncate">{side} settings</span>
                  <span title={`The ${aiName(provider)} account of this side`} className={`truncate text-xs ${account.signedIn || account.checking ? 'text-muted-foreground' : 'text-tone-amber-fg'}`}>{account.signedIn ? account.email || `Signed in to ${aiName(provider)}` : account.checking ? 'Looking for your account' : account.installed ? `Not signed in to ${aiName(provider)}` : `${AI[provider].program} not found`}</span>
                </span>
              </a>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>
              {resolvedTheme === 'dark' ? <SunIcon /> : <MoonIcon />}{resolvedTheme === 'dark' ? 'Light mode' : 'Dark mode'}
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}
