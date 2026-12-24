import { useState } from 'react'
import { BotIcon, BookOpenIcon, CheckIcon, ChevronDownIcon, FileTextIcon, FolderIcon, FolderSyncIcon, GitForkIcon, GlobeIcon, ListIcon, PlusIcon, RefreshCwIcon, SquareKanbanIcon, TagIcon, Trash2Icon, Undo2Icon, WorkflowIcon, XIcon } from 'lucide-react'
import { Chip, Nothing, PageTabs, Row, Rows, Section, Setting, StatusChip, Stepper, Tile } from '@/components/bits'
import { Confirm } from '@/components/confirm'
import { Strip } from '@/components/design'
import { FactoryEditor } from '@/components/factory-editor'
import { JiraSection, JiraTrouble } from '@/components/jira'
import { Markdown } from '@/components/markdown'
import { Page } from '@/components/page'
import { ProjectArtifacts } from '@/components/project-artifacts'
import { RelatedProjects } from '@/components/related'
import { columnsOf, TaskBoard } from '@/components/task-board'
import { PlanBar } from '@/components/task-extras'
import { TaskFlow } from '@/components/task-flow'
import { TaskList } from '@/components/task-list'
import { TaskPanel } from '@/components/task-panel'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { artifactsOf, go, stepsOf, useRead, useStore, withSteps, type Context, type Project, type SpaceId, type Work } from '@/lib/api'
import { ago, plural, SPACE, WORK, WORKS } from '@/lib/format'
import { cn } from '@/lib/utils'

const TABS = [{ id: 'tasks', name: 'Tasks' }, { id: 'artifacts', name: 'Artifacts' }, { id: 'context', name: 'Context' }, { id: 'related', name: 'Related' }, { id: 'factory', name: 'Settings' }]

export default function ProjectPage({ id, tab = 'tasks' }: { id: string; tab?: string }) {
  const { state, send } = useStore()
  const [adding, setAdding] = useState(false)
  const [view, setView] = useState(savedView)
  const [first, setFirst] = useState('all')
  const project = state.projects.find((item) => item.id === id)
  if (!project) return <Page title="This project is gone" crumb="Project" about="It was removed from Orkovo. Its folder is still on your computer."><div><Button asChild variant="outline"><a href="#/">Go to the overview</a></Button></div></Page>
  const save = (change: object) => send('PATCH', `/projects/${id}`, change)
  const at = TABS.some((item) => item.id === tab) ? tab : 'tasks'
  const show = (next: string, from = 'all') => { localStorage.setItem('orkovo-view', next); setView(next); setFirst(from) }

  return (
    <Page
      title={project.name}
      crumb={at === 'tasks' ? undefined : TABS.find((item) => item.id === at)!.name}
      trail={at === 'tasks' ? [] : [[project.name, `/projects/${id}`]]}
      className={at === 'tasks' && view !== 'list' ? 'min-h-0 max-w-none' : undefined}
      icon={<Tile icon={FolderIcon} />}
      about={<span className="font-mono text-[13px] wrap-anywhere">{project.path}</span>}
      actions={
        <div className="flex flex-wrap items-center gap-1.5">
          <Side project={project} />
          {project.tags.map((tag) => <Chip key={tag} className="h-7 pr-1">{tag}<button type="button" aria-label={`Remove tag ${tag}`} className="grid size-5 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => save({ tags: project.tags.filter((other) => other !== tag) })}><XIcon className="size-3" /></button></Chip>)}
          {adding ? (
            <form className="flex items-center gap-1.5" onSubmit={async (event) => { event.preventDefault(); const tag = String(new FormData(event.currentTarget).get('tag')).trim(); if (!tag || (await save({ tags: [...project.tags, tag] }))) setAdding(false) }}>
              <Input name="tag" autoFocus aria-label="New tag" placeholder="Tag name" list="tags" className="h-8 w-32 text-[13px]" onKeyDown={(event) => event.key === 'Escape' && setAdding(false)} />
              <datalist id="tags">{[...new Set(state.projects.flatMap((other) => other.tags))].filter((tag) => !project.tags.includes(tag)).map((tag) => <option key={tag} value={tag} />)}</datalist>
              <Button type="submit" size="sm">Add</Button>
            </form>
          ) : <Button variant="ghost" size="sm" onClick={() => setAdding(true)}><TagIcon />Add tag</Button>}
          <Confirm title={`Remove ${project.name} from Orkovo?`} text="Its tasks and their history go away for good. The folder and everything in it stay on your computer." yes="Remove" onYes={async () => { if (await send('DELETE', `/projects/${id}`)) go('/') }}>
            <Button variant="ghost" size="icon-sm" aria-label="Remove this project"><Trash2Icon /></Button>
          </Confirm>
        </div>
      }
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <PageTabs label="Parts of this project" value={at} tabs={TABS.map((item) => (item.id === 'artifacts' ? { ...item, count: artifactsOf(state, project).length || undefined } : item))} onChange={(next) => go(`/projects/${id}/${next}`)} />
        {at === 'tasks' && (
          <div className="ml-auto flex flex-wrap items-center gap-4">
            <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground" title={project.busy >= project.factory.maxSubagents ? 'The next one starts when one is free' : undefined}><BotIcon aria-hidden className="size-4" />{project.busy} of {project.factory.maxSubagents} subagents busy</span>
            <div role="group" aria-label="How to show the tasks" className="flex rounded-lg border p-0.5">
              {VIEWS.map(({ id: name, name: label, icon: Icon }) => <Button key={name} variant="ghost" size="sm" aria-pressed={view === name} className={cn('h-7 text-muted-foreground', view === name && 'bg-muted text-foreground')} onClick={() => show(name)}><Icon />{label}</Button>)}
            </div>
          </div>
        )}
      </div>
      {project.missing && <Alert variant="destructive"><AlertTitle>The folder is not there any more</AlertTitle><AlertDescription>Orkovo looked in {project.path}. Put the folder back, or remove this project and add it again from its new place.</AlertDescription></Alert>}
      {at === 'tasks' && <Tasks project={project} view={view} first={first} onAll={() => show('list', 'done')} />}
      {at === 'artifacts' && <ProjectArtifacts project={project} />}
      {at === 'context' && <ContextTab project={project} />}
      {at === 'related' && <RelatedProjects project={project} />}
      {at === 'factory' && <FactoryTab project={project} />}
    </Page>
  )
}

/** Work or Personal: which settings and which accounts this project uses. */
function Side({ project }: { project: Project }) {
  const { state, send } = useStore()
  const { name, icon: Icon } = SPACE[project.space]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="outline" size="sm" className="h-7 rounded-full" aria-label={`${name} project, change`}><Icon />{name}<ChevronDownIcon className="text-muted-foreground" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        {(Object.keys(SPACE) as SpaceId[]).map((space) => {
          const { name: label, icon: Each } = SPACE[space]
          return (
            <DropdownMenuItem key={space} onSelect={() => space !== project.space && send('PATCH', `/projects/${project.id}`, { space })}>
              <Each />
              <span className="min-w-0 flex-1">{label}<span className="block truncate text-xs text-muted-foreground">{state.spaces[space].ai.claude.email || 'Not signed in'}</span></span>
              {space === project.space && <CheckIcon />}
            </DropdownMenuItem>
          )
        })}
        <DropdownMenuSeparator />
        <p className="px-2 py-1.5 text-xs text-muted-foreground">This decides which settings and accounts it uses. If you change it, projects on the other side lose access to it.</p>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const VIEWS = [{ id: 'board', name: 'Board', icon: SquareKanbanIcon }, { id: 'list', name: 'List', icon: ListIcon }, { id: 'flow', name: 'Flow', icon: WorkflowIcon }]
/** The view you chose last, for every project. */
const savedView = () => { const view = localStorage.getItem('orkovo-view'); return VIEWS.some((item) => item.id === view) ? view! : 'board' }

function Tasks({ project, view, first, onAll }: { project: Project; view: string; first: string; onAll: () => void }) {
  const { state } = useStore()
  const [open, setOpen] = useState('')
  const [step, setStep] = useState('')
  const [chosen, setPlan] = useState('')
  const [picked, setWork] = useState<Work>()
  const all = state.tasks.filter((task) => task.projectId === project.id && task.kind === 'task').map((task) => withSteps(state, task))
  const plan = all.some((task) => task.group === chosen && task.status !== 'dismissed') ? chosen : ''
  const tasks = plan ? all.filter((task) => task.group === plan) : all
  // The board and the flow show one kind of work at a time, because each has steps of its own.
  const kinds = WORKS.filter((kind) => tasks.some((task) => (task.work ?? 'code') === kind && task.status !== 'dismissed'))
  const work = picked && kinds.includes(picked) ? picked : kinds[0] ?? 'code'
  const steps = stepsOf(project.factory, work)
  const shown = tasks.filter((task) => (task.work ?? 'code') === work)
  const every = [...new Map(kinds.flatMap((kind) => stepsOf(project.factory, kind)).map((item) => [item.id, item])).values()]
  const column = columnsOf(steps, shown).find((item) => item.id === step)
  return (
    <>
      <JiraTrouble project={project} />
      <PlanBar project={project} tasks={all} value={plan} onChange={setPlan} />
      {view !== 'list' && kinds.length > 1 && <PageTabs label="Kind of work" value={work} onChange={(next) => setWork(next as Work)} tabs={kinds.map((kind) => ({ id: kind, name: WORK[kind].name, count: tasks.filter((task) => (task.work ?? 'code') === kind && !['done', 'dismissed'].includes(task.status)).length }))} />}
      {view === 'board' && <TaskBoard steps={steps} tasks={shown} projectId={project.id} group={plan} work={work} onAdd={setWork} onOpen={setOpen} onAll={onAll} />}
      {view === 'list' && <TaskList key={first} project={project} steps={every} tasks={tasks} first={first} onOpen={setOpen} />}
      {view === 'flow' && <TaskFlow steps={steps} tasks={shown} onOpen={setOpen} onStep={setStep} />}
      <TaskPanel id={open} step={column && { name: column.name, setup: column.step, tasks: column.tasks }} onClose={() => (setOpen(''), setStep(''))} />
    </>
  )
}

const FILES: Record<string, string> = { Instructions: 'How to work here, and what to avoid', Readme: 'What the project is and how to start it', Plan: 'A plan for this project', Docs: 'Notes about the project', Agent: 'An agent that can do a step here', Command: 'A command you can give Claude here', Skill: 'Something Claude knows how to do here' }

function ContextTab({ project }: { project: Project }) {
  const { state, send, projectName } = useStore()
  const [asked, setAsked] = useState(0)
  const [reading, setReading] = useState(false)
  const { data: context, error } = useRead<Context>(`/projects/${project.id}/context`, `${project.filesAt} ${asked} ${project.notes}`)
  const maps = state.tasks.filter((task) => task.projectId === project.id && (task.kind === 'map' || task.hasMap))
  if (error) return <Alert><AlertTitle>The folder could not be read</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>
  if (!context) return <Section><div className="flex items-center gap-2 p-5 text-muted-foreground"><Spinner />Reading the folder</div></Section>
  if (context.missing) return null
  const { git } = context
  return (
    <>
      <Section>
        <div className="flex flex-wrap items-center gap-3 px-5 py-3.5">
          <FolderSyncIcon aria-hidden className="size-[18px] text-tone-green-fg" />
          <p className="flex-1 basis-80"><span className="font-medium">Read from the folder on this computer.</span> <span className="text-muted-foreground">When a file changes, this page changes too.</span></p>
          <span role="status" className="text-[13px] text-muted-foreground">Synced {ago(context.readAt)}</span>
          <Button variant="outline" size="sm" onClick={() => { setAsked(asked + 1); setReading(true); setTimeout(() => setReading(false), 600) }}><RefreshCwIcon className={cn(reading && 'motion-safe:animate-spin')} />Sync now</Button>
        </div>
      </Section>
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[1.9_1_480px] flex-col gap-4 max-sm:basis-full">
          <Section title="What it is">
            <div className="flex flex-col gap-3 px-5 pb-5">
              <p className={cn('max-w-[68ch] wrap-anywhere', !context.description && 'text-muted-foreground')}>{context.description || 'This folder has no README or CLAUDE.md that says what it is.'}</p>
              {context.stack.length > 0 && <div className="flex flex-wrap gap-1.5">{context.stack.map((name) => <Chip key={name}>{name}</Chip>)}</div>}
            </div>
          </Section>
          <Section title="What Claude reads first" about="These files tell Claude how to work in this project.">
            {context.files.length ? <Rows className="max-h-[420px] overflow-y-auto">{context.files.map((file) => <FileRow key={file.path} project={project} file={file} />)}</Rows> : <Nothing>No CLAUDE.md, README or docs in this folder yet.</Nothing>}
          </Section>
          <Section title="Flow maps" about="Pictures of how things work, with the code behind each part.">
            {maps.length > 0 && (
              <Rows>
                {maps.map((task) => (
                  <Row key={task.id}>
                    <WorkflowIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                    <a href={`#/tasks/${task.id}/map`} className="min-w-0 flex-1 font-medium wrap-anywhere hover:underline">{task.title}</a>
                    {task.hasMap ? <span className="text-[13px] text-muted-foreground">{task.kind === 'map' ? 'Current' : 'Current and planned'}</span> : <StatusChip task={task} />}
                  </Row>
                ))}
              </Rows>
            )}
            <form className="flex flex-wrap gap-2 border-t bg-muted/55 px-5 py-3.5" onSubmit={async (event) => { event.preventDefault(); const form = event.currentTarget; const title = String(new FormData(form).get('title')).trim(); if (title && (await send('POST', '/tasks', { projectId: project.id, title, kind: 'map', start: true }))) form.reset() }}>
              <Input name="title" aria-label="What should Claude draw" placeholder="For example: what happens when someone pays" className="min-w-0 flex-1 basis-60 bg-background" />
              <Button type="submit" variant="outline"><PlusIcon />Draw a flow map</Button>
            </form>
          </Section>
        </div>
        <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-4">
          <Section title="Git">
            {git ? (
              <dl className="flex flex-col gap-2.5 px-5 pb-5 text-[13px]">
                {[['Branch', git.branch], ['Not saved yet', git.changed ? plural(git.changed, 'file') : 'Nothing'], ['Worktrees', git.worktrees.length ? `${git.worktrees.length} open` : 'None'], ['Last commit', git.lastCommit ? `${git.lastCommit.subject}, ${ago(git.lastCommit.when)}` : 'None yet']].map(([name, value]) => <div key={name} className="flex justify-between gap-4"><dt className="shrink-0 text-muted-foreground">{name}</dt><dd className={cn('text-right wrap-anywhere', name === 'Branch' && 'font-mono')}>{value}</dd></div>)}
              </dl>
            ) : <p className="px-5 pb-5 text-[13px] text-muted-foreground">This folder does not use Git, so tasks work in the folder itself and one at a time.</p>}
          </Section>
          <StandardsCard project={project} />
          <DesignCard project={project} />
          <Section title="Recent chats with Claude">
            {context.sessions.length ? <Rows>{context.sessions.map((chat) => <a key={chat.id} href={`#/chats/${chat.id}`} className="block px-5 py-3 hover:bg-muted/40"><span className="line-clamp-2 font-medium wrap-anywhere">{chat.title}</span><span className="block text-[13px] text-muted-foreground">{ago(chat.updatedAt)}</span></a>)}</Rows> : <Nothing>No chats in this folder yet.</Nothing>}
          </Section>
          <Section title="Notes from Obsidian" about={state.obsidian.on ? 'Claude also reads this folder in your vault.' : undefined}>
            <div className="px-5 pb-5">
              {state.obsidian.on ? (
                <Select value={context.notes || '-'} onValueChange={(notes) => send('PATCH', `/projects/${project.id}`, { notes: notes === '-' ? '' : notes })}>
                  <SelectTrigger aria-label="Notes folder" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="-">No folder</SelectItem>
                    {[...new Set([context.notes, ...context.noteFolders])].filter(Boolean).map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
                  </SelectContent>
                </Select>
              ) : <p className="flex items-start gap-2 text-[13px] text-muted-foreground"><BookOpenIcon aria-hidden className="mt-0.5 size-4 shrink-0" /><span>Not connected. <a className="underline underline-offset-4" href="#/settings/computer">Connect Obsidian</a> to give {projectName(project.id)} your notes.</span></p>}
            </div>
          </Section>
        </div>
      </div>
    </>
  )
}

/** Which kinds of standards count in this project. */
function StandardsCard({ project }: { project: Project }) {
  const { state, standards, send } = useStore()
  const off = project.standardsOff ?? []
  const mine = standards.filter((item) => !item.readBy || project.tags.includes(item.readBy))
  const kinds = [...new Set([...state.standardKinds, ...mine.map((item) => item.kind)])].filter((kind) => mine.some((item) => item.kind === kind))
  const count = mine.filter((item) => !off.includes(item.kind)).length
  return (
    <Section title="Standards" about={mine.length ? `${count} of your ${plural(standards.length, 'standard')} ${count === 1 ? 'counts' : 'count'} here. Build follows them and Review checks them.` : undefined} action={mine.length > 0 && <a className="text-[13px] leading-6 underline underline-offset-4" href="#/settings/standards">See all</a>}>
      {kinds.length ? (
        <Rows>
          {kinds.map((kind) => (
            <Row key={kind} className="py-2.5">
              <label htmlFor={`kind-${kind}`} className="min-w-0 flex-1 font-medium wrap-anywhere">{kind}</label>
              <span className="text-[13px] text-muted-foreground tabular-nums">{mine.filter((item) => item.kind === kind).length}</span>
              <Switch id={`kind-${kind}`} checked={!off.includes(kind)} onCheckedChange={(on) => send('PATCH', `/projects/${project.id}`, { standardsOff: on ? off.filter((other) => other !== kind) : [...off, kind] })} />
            </Row>
          ))}
        </Rows>
      ) : <p className="px-5 pb-5 text-[13px] text-muted-foreground">{standards.length ? 'None of your standards are for this project.' : 'No standards yet.'} <a className="underline underline-offset-4" href="#/settings/standards">{standards.length ? 'See standards' : 'Add them in Settings'}</a></p>}
    </Section>
  )
}

function DesignCard({ project }: { project: Project }) {
  const { state, designs, send } = useStore()
  const design = state.designs.find((item) => item.id === project.design)
  return (
    <Section title="Design system" action={design && <a className="text-[13px] leading-6 underline underline-offset-4" href={`#/settings/design/${design.id}`}>Open</a>}>
      <div className="flex flex-col gap-3 px-5 pb-5 text-[13px] text-muted-foreground">
        {designs.length || design ? (
          <>
            <Select value={design?.id ?? '-'} onValueChange={(next) => send('PATCH', `/projects/${project.id}`, { design: next === '-' ? '' : next })}>
              <SelectTrigger aria-label="Design system" className="w-full text-foreground"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="-">None</SelectItem>{[...new Set([...designs, ...(design ? [design] : [])])].map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
            </Select>
            {design ? <><Strip design={design} className="h-8 rounded-lg border" /><p className="wrap-anywhere">{[...new Set(design.fonts.map((font) => font.name))].join(', ')}</p></> : <p>Claude follows the look that is already in the code.</p>}
          </>
        ) : <p>None yet, so Claude follows the look that is already in the code. <a className="underline underline-offset-4" href="#/settings/design">Add one in Settings</a></p>}
      </div>
    </Section>
  )
}

function FileRow({ project, file }: { project: Project; file: Context['files'][number] }) {
  const [open, setOpen] = useState(false)
  const { data, error } = useRead<{ text: string }>(open ? `/projects/${project.id}/file?path=${encodeURIComponent(file.path)}` : '', file.updatedAt)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button type="button" className="flex w-full items-center gap-3.5 px-5 py-3 text-left hover:bg-muted/40">
          <FileTextIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1"><span className="block truncate font-mono text-[13px]">{file.path}</span><span className="block text-[13px] text-muted-foreground">{FILES[file.kind] ?? file.kind}</span></span>
          <span className="text-[13px] whitespace-nowrap text-muted-foreground">{ago(file.updatedAt)}</span>
        </button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[85svh] flex-col sm:max-w-3xl">
        <DialogTitle className="pr-8 font-mono text-sm wrap-anywhere">{file.path}</DialogTitle>
        <DialogDescription>Changed {ago(file.updatedAt)}. To change it, edit the file in its folder.</DialogDescription>
        <div tabIndex={0} className="min-h-0 overflow-y-auto border-t pt-4">{data ? <Markdown text={data.text} /> : error ? <p role="alert">{error}</p> : <Spinner />}</div>
      </DialogContent>
    </Dialog>
  )
}

function FactoryTab({ project }: { project: Project }) {
  const { state, send } = useStore()
  const { data: context } = useRead<Context>(`/projects/${project.id}/context`)
  const { overrides, factory } = project
  const space = state.spaces[project.space]
  const { name: side, icon: SideIcon, settings } = SPACE[project.space]
  const kinds = [overrides, ...Object.values(overrides.works ?? {})]
  const own = kinds.reduce((sum, { steps }) => sum + Object.keys(steps ?? {}).length, 0)
  const changed = own > 0 || kinds.some(({ order }) => order)
  const save = (change: object) => send('PATCH', `/projects/${project.id}`, { overrides: change })
  const from = (name: 'maxSubagents' | 'worktrees') => overrides[name] === undefined ? <Chip><SideIcon />{side}</Chip> : <Button variant="ghost" size="sm" onClick={() => save({ [name]: null })}><Undo2Icon />Use the {side} setting</Button>
  return (
    <>
      <FactoryEditor
        title="How the work is done on this project"
        about={<>Follows your {side} settings. Change, add or remove a step here and it counts for {project.name} only. {own ? `${plural(own, 'step is', 'steps are')} set just for ${project.name}.` : changed ? `The order or number of steps is set just for ${project.name}.` : `Every step follows your ${side} settings.`}</>}
        action={
          <span className="flex flex-wrap gap-2">
            {changed && <Button variant="outline" size="sm" onClick={() => save({ steps: null, works: Object.fromEntries(Object.keys(factory.works).map((work) => [work, null])) })}><Undo2Icon />Use {side} for all</Button>}
            <Button asChild variant="ghost" size="sm"><a href={settings}><SideIcon />{side} settings</a></Button>
          </span>
        }
        factory={factory}
        follows={project.space}
        agents={[...new Set([...(context?.agents ?? []), ...space.agents])]}
        onChange={save}
      />
      <Section aria-label="Limits for this project">
        <Rows className="border-t-0">
          <Setting icon={BotIcon} title="Subagents at once" about={`The most that may work on ${project.name} together.`}>{from('maxSubagents')}<Stepper label="Subagents at once" value={factory.maxSubagents} min={1} max={20} onChange={(maxSubagents) => save({ maxSubagents })} /></Setting>
          <Setting icon={GitForkIcon} title="Worktrees" htmlFor="worktrees" about="Each task gets its own copy of the code, so tasks do not get in each other's way.">{from('worktrees')}<Switch id="worktrees" checked={factory.worktrees} onCheckedChange={(worktrees) => save({ worktrees })} /></Setting>
          {project.testServers?.map((address) => (
            <Setting key={address} icon={GlobeIcon} title={address.replace(/^https?:\/\//, '')} about="A test server you allowed. The live view may open it and send requests to it.">
              <Button variant="ghost" size="sm" aria-label={`Do not allow ${address} any more`} onClick={() => send('PATCH', `/projects/${project.id}`, { testServers: project.testServers!.filter((item) => item !== address) })}><XIcon />Remove</Button>
            </Setting>
          ))}
        </Rows>
      </Section>
      <JiraSection project={project} />
    </>
  )
}
