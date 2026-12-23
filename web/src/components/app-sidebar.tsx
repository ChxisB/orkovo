import { CalendarClockIcon, CheckIcon, ChevronsUpDownIcon, FolderIcon, LayoutDashboardIcon, ListChecksIcon, MessageSquareIcon, MoonIcon, PlusIcon, SettingsIcon, SunIcon, TagIcon, WorkflowIcon } from 'lucide-react'
import { useTheme } from 'next-themes'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupAction, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar'
import { useStore } from '@/lib/api'
import { statusOf } from '@/lib/format'

const PAGES = [
  { to: '/', name: 'Overview', icon: LayoutDashboardIcon },
  { to: '/tasks', name: 'Tasks', icon: ListChecksIcon },
  { to: '/chats', name: 'Chats', icon: MessageSquareIcon },
  { to: '/schedules', name: 'Schedules', icon: CalendarClockIcon },
]

export function AppSidebar({ path }: { path: string }) {
  const { state, projects, tags, tasks, tag, setTag } = useStore()
  const { resolvedTheme, setTheme } = useTheme()
  const needYou = tasks.filter((task) => ['answer', 'failed'].includes(statusOf(task))).length
  const isOn = (to: string) => (to === '/' ? path === '/' : path.startsWith(to))
  const count = (name: string) => state.projects.filter((project) => !name || project.tags.includes(name)).length

  return (
    <Sidebar variant="inset">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton size="lg">
                  <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground"><WorkflowIcon className="size-4" /></span>
                  <span className="grid flex-1 text-left leading-tight">
                    <span className="truncate text-sm font-medium">Orkovo</span>
                    <span className="truncate text-xs text-muted-foreground">{tag || 'All projects'}</span>
                    <span className="sr-only">, choose which projects to show</span>
                  </span>
                  <ChevronsUpDownIcon className="text-muted-foreground" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-60">
                <DropdownMenuLabel className="text-xs text-muted-foreground">Show projects tagged</DropdownMenuLabel>
                {['', ...tags].map((name) => (
                  <DropdownMenuItem key={name} onSelect={() => setTag(name)}>
                    {name ? <TagIcon /> : <FolderIcon />}
                    {name || 'All projects'}
                    <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">{tag === name && <CheckIcon className="size-4 text-foreground" />}{count(name)}</span>
                  </DropdownMenuItem>
                ))}
                {!tags.length && <><DropdownMenuSeparator /><p className="px-2 py-1.5 text-xs text-muted-foreground">Add tags like Work or Personal on a project’s page.</p></>}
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
                  {page.to === '/tasks' && needYou > 0 && <SidebarMenuBadge className="border border-tone-amber-line bg-tone-amber-bg text-tone-amber-fg!" aria-label={`${needYou} ${needYou === 1 ? 'needs' : 'need'} you`}>{needYou}</SidebarMenuBadge>}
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
              {!state.projects.length && (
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
            <SidebarMenuButton asChild isActive={path.startsWith('/settings')}><a href="#/settings"><SettingsIcon />Settings</a></SidebarMenuButton>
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
