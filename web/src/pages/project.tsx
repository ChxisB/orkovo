import { useRef, useState } from 'react'
import { LayersIcon, PlusIcon, RefreshCwIcon, SettingsIcon, Undo2Icon, XIcon } from 'lucide-react'
import { Chip, Nothing, Quiet, Row, Rows, Section, Setting, StateWord, Stepper } from '@/components/bits'
import { Confirm } from '@/components/confirm'
import { Strip } from '@/components/design'
import { FactoryEditor } from '@/components/factory-editor'
import { JiraSection, JiraTrouble } from '@/components/jira'
import { Markdown } from '@/components/markdown'
import { Bar, Page } from '@/components/page'
import { ProjectArtifacts } from '@/components/project-artifacts'
import { ProjectChat } from '@/components/project-chat'
import { ContextFacts, ProjectOverview } from '@/components/project-overview'
import { RelatedProjects } from '@/components/related'
import { ConfirmShare, SharedSettings } from '@/components/sides'
import { PlanBar } from '@/components/task-extras'
import { TaskViews, useView } from '@/components/task-views'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { asRun, go, payerOf, SIDES, stepsOf, useRead, useStore, withSteps, type Context, type Project, type View } from '@/lib/api'
import { ago, plural, SPACE, WORKS } from '@/lib/format'
import { cn } from '@/lib/utils'

/** The parts of a project, by their address. The menu on the left leads to them, and the Overview has a cog for the Settings. */
const PARTS: Record<string, string> = { overview: 'Overview', chat: 'Chats', tasks: 'Tasks', artifacts: 'Artifacts', context: 'Context', related: 'Related', factory: 'Settings' }
const WIDTH: Record<string, string> = { overview: 'max-w-[860px]', context: 'max-w-[760px]', factory: 'max-w-[860px]' }

export default function ProjectPage({ id, tab = 'overview', part }: { id: string; tab?: string; /** What is open in the tab: in Chats, the chat. */ part?: string }) {
  const { state } = useStore()
  const { view, show, tabs } = useView()
  const project = state.projects.find((item) => item.id === id)
  if (!project) return <Page title="This project is gone" about="It was removed from Orkovo. Its folder is still on your computer."><div><Button asChild variant="outline"><a href="#/">Go to Home</a></Button></div></Page>
  const at = Object.hasOwn(PARTS, tab) ? tab : 'overview'
  // The top line says which part this is, and the name of the project leads back to its Overview.
  const title = at === 'overview' ? project.name : PARTS[at]
  const trail: [string, string][] = at === 'overview' ? [] : [[project.name, `/projects/${id}`]]
  const missing = project.missing && <Alert variant="destructive"><AlertTitle>The folder is not there any more</AlertTitle><AlertDescription>Orkovo looked in {project.path}. Put the folder back, or remove this project in <a href={`#/projects/${id}/factory`} className="underline underline-offset-4">its settings</a> and add it again from its new place.</AlertDescription></Alert>
  // A chat fills the window, with the box to write in at the bottom, so it does not scroll like a page.
  if (at === 'chat') return (
    <>
      <Bar title={title} trail={trail} />
      {missing && <div className="shrink-0 px-4 pb-3">{missing}</div>}
      <ProjectChat project={project} part={part} />
    </>
  )
  return (
    <Page
      title={title} trail={trail} className={WIDTH[at]}
      actions={at === 'tasks' ? <>{tabs}<Button asChild variant="ghost" size="icon-sm" title="New task" className="rounded-[9px] text-muted-foreground"><a href={`#/tasks/new/${id}`}><PlusIcon /><span className="sr-only">New task in {project.name}</span></a></Button></>
        : at === 'overview' && <Button asChild variant="ghost" size="icon-sm" title="Project settings" className="rounded-[9px] text-muted-foreground"><a href={`#/projects/${id}/factory`}><SettingsIcon /><span className="sr-only">Settings of {project.name}</span></a></Button>}
    >
      {missing}
      {at === 'overview' && <ProjectOverview project={project} />}
      {at === 'tasks' && <Tasks project={project} view={view} onAll={() => show('list')} />}
      {at === 'artifacts' && <ProjectArtifacts project={project} />}
      {at === 'context' && <ContextTab project={project} />}
      {at === 'related' && <RelatedProjects project={project} />}
      {at === 'factory' && <FactoryTab project={project} />}
    </Page>
  )
}

function Tasks({ project, view, onAll }: { project: Project; view: string; onAll: () => void }) {
  const { state } = useStore()
  const [chosen, setPlan] = useState('')
  const all = state.tasks.filter((task) => task.projectId === project.id && task.kind === 'task').map((task) => withSteps(state, task))
  const plan = all.some((task) => task.group === chosen && task.status !== 'dismissed') ? chosen : ''
  const tasks = plan ? all.filter((task) => task.group === plan) : all
  const work = WORKS.find((kind) => tasks.some((task) => (task.work ?? 'code') === kind && task.status !== 'dismissed'))
  return (
    <>
      <JiraTrouble project={project} />
      <PlanBar project={project} tasks={all} value={plan} onChange={setPlan} />
      <TaskViews view={view} tasks={tasks} steps={stepsOf(project.factory, work).map((step) => asRun(state, project.space, step))} projectId={project.id} group={plan} work={work} onAll={onAll} />
    </>
  )
}

/** Whose settings and accounts it uses, its tags, and the way to take it out of Orkovo. */
function About({ project }: { project: Project }) {
  const { state, send } = useStore()
  const save = (change: object) => send('PATCH', `/projects/${project.id}`, change)
  const [asking, setAsking] = useState(false)
  const select = useRef<HTMLButtonElement>(null)
  const choose = (next: View) => (next === 'both' ? setAsking(true) : save(project.both ? { both: false, space: next } : { space: next }))
  return (
    <Section title={project.name} about={<span className="font-mono text-xs wrap-anywhere">{project.path}</span>}>
      <Setting title="Work, Personal or Both" about={project.both ? 'It shows in Work, Personal and Combined. Choose one side to end that. Chats that were copied already stay in both accounts.' : 'This decides which settings and accounts it uses. If you change it, projects on the other side lose access to it.'}>
        <Select value={project.both ? 'both' : project.space} onValueChange={choose}>
          <SelectTrigger ref={select} aria-label="Work, Personal or Both" className="w-44"><SelectValue /></SelectTrigger>
          {/* The Enter that picks Both must not go on to press Cancel in the question it opens. */}
          <SelectContent onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}>
            {SIDES.map((side) => { const { name, icon: Icon } = SPACE[side]; return <SelectItem key={side} value={side}><Icon />{name}</SelectItem> })}
            <SelectItem value="both"><LayersIcon />Both</SelectItem>
          </SelectContent>
        </Select>
        <ConfirmShare name={project.name} open={asking} onOpenChange={setAsking} back={select} onYes={() => save({ both: true })} />
      </Setting>
      {project.both && <SharedSettings project={project} />}
      <Setting title="Tags" htmlFor="tag" about="To show only the projects that belong together.">
        <span className="flex flex-wrap items-center justify-end gap-1.5">
          {project.tags.map((tag) => <Chip key={tag} className="h-7 pr-1 pl-2.5">{tag}<button type="button" aria-label={`Remove tag ${tag}`} className="grid size-5 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => save({ tags: project.tags.filter((other) => other !== tag) })}><XIcon className="size-3" /></button></Chip>)}
          <form onSubmit={async (event) => { event.preventDefault(); const form = event.currentTarget; const tag = String(new FormData(form).get('tag')).trim(); if (tag && (await save({ tags: [...project.tags, tag] }))) form.reset() }}>
            <Input id="tag" name="tag" placeholder="New tag" list="tags" className="h-8 w-28 text-[13px]" />
            <datalist id="tags">{[...new Set(state.projects.flatMap((other) => other.tags))].filter((tag) => !project.tags.includes(tag)).map((tag) => <option key={tag} value={tag} />)}</datalist>
          </form>
        </span>
      </Setting>
      <Setting title="Remove from Orkovo" about="The folder and everything in it stay on your computer.">
        <Confirm title={`Remove ${project.name} from Orkovo?`} text="Its tasks and their history go away for good. The folder and everything in it stay on your computer." yes="Remove" onYes={async () => { if (await send('DELETE', `/projects/${project.id}`)) go('/') }}><Button variant="outline" size="sm">Remove</Button></Confirm>
      </Setting>
    </Section>
  )
}

const FILES: Record<string, string> = { Instructions: 'How to work here, and what to avoid', Readme: 'What the project is and how to start it', Plan: 'A plan for this project', Docs: 'Notes about the project', Agent: 'An agent that can do a step here', Command: 'A command you can give Claude here', Skill: 'Something Claude knows how to do here' }

function ContextTab({ project }: { project: Project }) {
  const { state, send } = useStore()
  const [asked, setAsked] = useState(0)
  const [reading, setReading] = useState(false)
  const [all, setAll] = useState(false)
  const { data: context, error } = useRead<Context>(`/projects/${project.id}/context`, `${project.filesAt} ${asked} ${project.notes}`)
  const { obsidian } = state.spaces[project.space]
  const maps = state.tasks.filter((task) => task.projectId === project.id && (task.kind === 'map' || task.hasMap))
  if (error) return <Alert><AlertTitle>The folder could not be read</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>
  if (!context) return <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner />Reading the folder</p>
  if (context.missing) return null
  return (
    <>
      <Section
        title="What it is"
        about={context.description || 'This folder has no README or CLAUDE.md that says what it is.'}
        action={<Quiet title="Orkovo reads the folder again by itself when a file changes" onClick={() => { setAsked(asked + 1); setReading(true); setTimeout(() => setReading(false), 600) }}><RefreshCwIcon className={cn(reading && 'motion-safe:animate-spin')} /><span role="status">Read {ago(context.readAt)}</span></Quiet>}
      >
        <ContextFacts context={context} />
      </Section>
      <Section title="What the AI follows">
        <Standards project={project} />
        <Design project={project} />
        <Setting title="Notes from Obsidian" about={obsidian.on ? 'The AI also reads this folder in your vault.' : <>Not connected. <a className="underline underline-offset-4" href={SPACE[project.space].settings}>Connect Obsidian</a></>}>
          {obsidian.on && (
            <Select value={context.notes || '-'} onValueChange={(notes) => send('PATCH', `/projects/${project.id}`, { notes: notes === '-' ? '' : notes })}>
              <SelectTrigger aria-label="Notes folder" className="w-52"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="-">No folder</SelectItem>
                {[...new Set([context.notes, ...context.noteFolders])].filter(Boolean).map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
        </Setting>
      </Section>
      <Section title="What the AI reads first">
        {context.files.length ? <Rows>{(all ? context.files : context.files.slice(0, 5)).map((file) => <FileRow key={file.path} project={project} file={file} />)}{!all && context.files.length > 5 && <Row className="py-1.5"><Quiet className="-ml-2.5" onClick={() => setAll(true)}>See all {context.files.length} files</Quiet></Row>}</Rows> : <Nothing>No CLAUDE.md, README or docs in this folder yet.</Nothing>}
      </Section>
      <Section title="Flow maps" about="Pictures of how things work, with the code behind each part.">
        {maps.length > 0 && (
          <Rows>
            {maps.map((task) => (
              <Row key={task.id} className="relative py-3 hover:bg-muted/40">
                <a href={`#/tasks/${task.id}/map`} className="min-w-0 flex-1 truncate font-medium after:absolute after:inset-0">{task.title}</a>
                {task.hasMap ? <span className="text-[13px] text-muted-foreground">{task.kind === 'map' ? 'Current' : 'Current and planned'}</span> : <StateWord task={task} />}
              </Row>
            ))}
          </Rows>
        )}
        <form className="flex gap-2 border-t px-5 py-3.5" onSubmit={async (event) => { event.preventDefault(); const form = event.currentTarget; const title = String(new FormData(form).get('title')).trim(); if (title && (await send('POST', '/tasks', { projectId: project.id, title, kind: 'map', start: true }))) form.reset() }}>
          <Input name="title" aria-label="What should be drawn" placeholder="For example: what happens when someone pays" className="min-w-0 flex-1" />
          <Button type="submit" variant="outline">Draw a flow map</Button>
        </form>
      </Section>
    </>
  )
}

/** Which kinds of standards count in this project. */
function Standards({ project }: { project: Project }) {
  const { state, send, setView } = useStore()
  const [open, setOpen] = useState(false)
  // Those of the side whose settings count. The page in Settings shows the side you are on, so go there with it.
  const standards = state.standards.filter((item) => item.space === project.space)
  const off = project.standardsOff ?? []
  const mine = standards.filter((item) => !item.readBy || project.tags.includes(item.readBy))
  const kinds = [...new Set([...state.standardKinds, ...mine.map((item) => item.kind)])].filter((kind) => mine.some((item) => item.kind === kind))
  const count = mine.filter((item) => !off.includes(item.kind)).length
  if (!kinds.length) return <Setting title="Standards" about={<>{standards.length ? 'None of your standards are for this project.' : 'No standards yet.'} <a className="underline underline-offset-4" href="#/settings/standards" onClick={() => setView(project.space)}>{standards.length ? 'See standards' : 'Add them in Settings'}</a></>}>{null}</Setting>
  return (
    <>
      <Setting title="Standards" about={`${count} of your ${plural(standards.length, 'standard')} ${count === 1 ? 'counts' : 'count'} here. Build follows them and Review checks them.`}><Button variant="outline" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Choose'}</Button></Setting>
      {open && (
        <div className="lined border-t bg-muted/40">
          {kinds.map((kind) => (
            <Row key={kind} className="py-2.5">
              <label htmlFor={`kind-${kind}`} className="min-w-0 flex-1 wrap-anywhere">{kind} <span className="ml-1 text-[13px] text-muted-foreground tabular-nums">{mine.filter((item) => item.kind === kind).length}</span></label>
              <Switch id={`kind-${kind}`} checked={!off.includes(kind)} onCheckedChange={(on) => send('PATCH', `/projects/${project.id}`, { standardsOff: on ? off.filter((other) => other !== kind) : [...off, kind] })} />
            </Row>
          ))}
        </div>
      )}
    </>
  )
}

function Design({ project }: { project: Project }) {
  const { state, send, setView } = useStore()
  const designs = state.designs.filter((item) => item.space === project.space)
  const design = state.designs.find((item) => item.id === project.design)
  if (!designs.length && !design) return <Setting title="Design system" about={<>None yet, so the AI follows the look that is already in the code. <a className="underline underline-offset-4" href="#/settings/design" onClick={() => setView(project.space)}>Add one in Settings</a></>}>{null}</Setting>
  return (
    <Setting title="Design system" about={design ? <><a className="underline underline-offset-4" href={`#/settings/design/${design.id}`}>See {design.name}</a><Strip design={design} className="mt-2 h-5 max-w-64 rounded-md border" /></> : 'The AI follows the look that is already in the code.'}>
      <Select value={design?.id ?? '-'} onValueChange={(next) => send('PATCH', `/projects/${project.id}`, { design: next === '-' ? '' : next })}>
        <SelectTrigger aria-label="Design system" className="w-52"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="-">None</SelectItem>{[...new Set([...designs, ...(design ? [design] : [])])].map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
      </Select>
    </Setting>
  )
}

function FileRow({ project, file }: { project: Project; file: Context['files'][number] }) {
  const [open, setOpen] = useState(false)
  const { data, error } = useRead<{ text: string }>(open ? `/projects/${project.id}/file?path=${encodeURIComponent(file.path)}` : '', file.updatedAt)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button type="button" className="flex w-full items-center gap-3.5 px-5 py-3 text-left hover:bg-muted/40">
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
  const { name: side, settings } = SPACE[project.space]
  const kinds = [overrides, ...Object.values(overrides.works ?? {})]
  const own = kinds.reduce((sum, { steps }) => sum + Object.keys(steps ?? {}).length, 0)
  const changed = own > 0 || kinds.some(({ order }) => order)
  const save = (change: object) => send('PATCH', `/projects/${project.id}`, { overrides: change })
  /** Where a setting comes from. */
  const from = (name: 'maxSubagents' | 'worktrees') => overrides[name] === undefined ? <span className="text-[13px] text-muted-foreground">Same as {side}</span> : <Button variant="ghost" size="sm" onClick={() => save({ [name]: null })}><Undo2Icon />Use the {side} setting</Button>
  return (
    <>
      <About project={project} />
      <FactoryEditor
        title="How the work is done on this project"
        about={<>Follows your {side} settings. Change, add or remove a step here and it counts for {project.name} only. {own ? `${plural(own, 'step is', 'steps are')} set just for ${project.name}.` : changed ? `The order or number of steps is set just for ${project.name}.` : `Every step follows your ${side} settings.`}</>}
        action={
          <span className="flex flex-wrap gap-2">
            {changed && <Button variant="outline" size="sm" onClick={() => save({ steps: null, works: Object.fromEntries(Object.keys(factory.works).map((work) => [work, null])) })}><Undo2Icon />Use {side} for all</Button>}
            <Button asChild variant="ghost" size="sm"><a href={`${settings}/factory`}>{side} settings</a></Button>
          </span>
        }
        factory={factory}
        follows={project.space}
        pays={payerOf(project)}
        agents={[...new Set([...(context?.agents ?? []), ...state.spaces[payerOf(project)].agents])]}
        onChange={save}
      />
      <Section title="Limits">
        <Rows>
          <Setting title="Subagents at once" about={`The most that may work on ${project.name} together. ${project.busy || 'None'} busy now.`}>{from('maxSubagents')}<Stepper label="Subagents at once" value={factory.maxSubagents} min={1} max={20} onChange={(maxSubagents) => save({ maxSubagents })} /></Setting>
          <Setting title="Worktrees" htmlFor="worktrees" about="Each task gets its own copy of the code, so tasks do not get in each other's way.">{from('worktrees')}<Switch id="worktrees" checked={factory.worktrees} onCheckedChange={(worktrees) => save({ worktrees })} /></Setting>
          {project.testServers?.map((address) => (
            <Setting key={address} title={address.replace(/^https?:\/\//, '')} about="A test server you allowed. The live view may open it and send requests to it.">
              <Button variant="ghost" size="sm" aria-label={`Do not allow ${address} any more`} onClick={() => send('PATCH', `/projects/${project.id}`, { testServers: project.testServers!.filter((item) => item !== address) })}><XIcon />Remove</Button>
            </Setting>
          ))}
        </Rows>
      </Section>
      <JiraSection project={project} />
    </>
  )
}
