import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeftIcon, ChevronRightIcon, ExternalLinkIcon, LinkIcon, ListChecksIcon, PlusIcon, RefreshCwIcon, SearchIcon, UnlinkIcon } from 'lucide-react'
import { ArtifactCard, Gallery, kindOf, kindsIn, KindTag, Preview } from '@/components/artifact-card'
import { Nothing, PageTabs, Pick, Section } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { accountOf, artifactsOf, go, payerOf, sidesOf, useStore, type Artifact, type Project } from '@/lib/api'
import { ago, plural, SPACE } from '@/lib/format'
import { drafts } from '@/lib/kept'

// One found in the Claude history of this computer, which claude.ai's list doesn't have, counts as yours.
const OWNERS = [
  { id: 'all', name: 'All', has: () => true },
  { id: 'yours', name: 'Yours', has: (item: Artifact) => item.mine !== false },
  { id: 'shared', name: 'Shared', has: (item: Artifact) => item.mine === false },
]

export function ProjectArtifacts({ project }: { project: Project }) {
  const { state } = useStore()
  const [picked, setPicked] = useState('')
  const [linking, setLinking] = useState(false)
  const { claudeAi } = state.spaces[payerOf(project)]
  const mine = artifactsOf(state, project)
  const uses = (item: Artifact) => state.tasks.filter((task) => task.projectId === project.id && task.artifacts.some(({ url }) => url === item.url)).length
  const now = mine.find((item) => item.slug === picked)
  const link = claudeAi && <Button size="sm" variant={mine.length ? 'outline' : 'default'} onClick={() => setLinking(true)}><LinkIcon />Link an artifact</Button>

  return (
    <>
      {mine.length ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[13px] text-muted-foreground">What Claude makes on claude.ai for this project is added here by itself.</p>
            {link}
          </div>
          <Gallery>{mine.map((item) => <ArtifactCard key={item.slug} item={item} onPick={() => setPicked(item.slug)} note={uses(item) ? `Used in ${plural(uses(item), 'task')}` : ''} />)}</Gallery>
        </>
      ) : (
        <Section title="No artifacts yet" about="Link the designs, docs and slides from claude.ai that belong to this project. What Claude makes there for this project is added by itself." action={link}>
          {!claudeAi && <Nothing><a className="underline underline-offset-4" href={SPACE[payerOf(project)].settings}>Connect claude.ai in Settings</a> first.</Nothing>}
        </Section>
      )}
      {now && <Details item={now} project={project} onClose={() => setPicked('')} />}
      {linking && <LinkArtifacts project={project} onClose={() => setLinking(false)} />}
    </>
  )
}

/** One line of pills. What doesn't fit scrolls sideways; the arrows are there because a plain mouse can't do that. */
function PillRow({ label, children }: { label: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const row = useRef<HTMLDivElement>(null)
  const pills = useRef<HTMLDivElement>(null)
  const [over, setOver] = useState(false)
  const [left, setLeft] = useState(false)
  const [right, setRight] = useState(false)
  const look = () => {
    const { scrollLeft, clientWidth, scrollWidth } = row.current!
    setOver(pills.current!.offsetWidth > box.current!.clientWidth)
    setLeft(scrollLeft > 1)
    setRight(scrollLeft + clientWidth < scrollWidth - 1)
  }
  useEffect(() => {
    const watch = new ResizeObserver(look)
    for (const { current } of [box, row, pills]) watch.observe(current!)
    return () => watch.disconnect()
  }, [])
  const move = (way: 1 | -1) => row.current!.scrollBy({ left: way * row.current!.clientWidth * 0.7 })
  return (
    <div ref={box} className="flex items-center gap-3">
      <div ref={row} onScroll={look} className="no-scrollbar -m-1 min-w-0 flex-1 overflow-x-auto p-1 motion-safe:scroll-smooth">
        {/* The browser leaves a pill that is half in view where it is. */}
        <div ref={pills} role="group" aria-label={label} onFocus={(event) => event.target.scrollIntoView({ block: 'nearest', inline: 'nearest' })} className="flex w-max gap-2">{children}</div>
      </div>
      {over && (
        <div className="flex gap-1">
          <Button type="button" variant="outline" size="icon-sm" aria-label="Earlier types" disabled={!left} onClick={() => move(-1)} className="rounded-full"><ChevronLeftIcon /></Button>
          <Button type="button" variant="outline" size="icon-sm" aria-label="More types" disabled={!right} onClick={() => move(1)} className="rounded-full"><ChevronRightIcon /></Button>
        </div>
      )}
    </div>
  )
}

/** Everything on claude.ai. Pressing one links it to the project, or takes it out again. */
function LinkArtifacts({ project, onClose }: { project: Project; onClose: () => void }) {
  const { state, send } = useStore()
  const [owner, setOwner] = useState('all')
  const [filter, setFilter] = useState('')
  const [search, setSearch] = useState('')
  const { scannedAt, syncing } = state.artifacts
  // Claude can only open what the account of this project can see. A folder on both sides has two.
  const accounts = sidesOf(project).map((side) => accountOf(state, side))
  const items = state.artifacts.items.filter((item) => accounts.includes(item.account ?? '') || project.artifacts.includes(item.url))
  const found = items.filter((item) => item.title.toLowerCase().includes(search.trim().toLowerCase()))
  const { has: owned } = OWNERS.find(({ id }) => id === owner)!
  const listed = found.filter(owned)
  const filters = [
    { name: 'All types', icon: null, tint: '', has: () => true },
    ...kindsIn(items.filter(owned)).map(({ many, icon, tint }) => ({ name: many, icon, tint, has: (item: Artifact) => kindOf(item).many === many })),
  ]
  const chosen = filters.find(({ name }) => name === filter) ?? filters[0]
  const shown = listed.filter(chosen.has)
  const toggle = (item: Artifact) => send('POST', `/projects/${project.id}/artifacts`, { slug: item.slug, on: !project.artifacts.includes(item.url) })

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="flex h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
        <div className="flex flex-col gap-4 border-b p-5">
          <div className="pr-8">
            <DialogTitle className="text-lg leading-6">Link an artifact</DialogTitle>
            <DialogDescription className="mt-1 text-[13px]">Press the ones that belong to {project.name}. Press again to take one out.</DialogDescription>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <PageTabs label="Whose artifacts" value={owner} onChange={setOwner} tabs={OWNERS.map(({ id, name, has }) => ({ id, name, count: found.filter(has).length }))} />
            <div className="relative w-full sm:w-64"><SearchIcon aria-hidden className="absolute top-2.5 left-3 size-4 text-muted-foreground" /><Input type="search" aria-label="Search artifacts" placeholder="Search artifacts" value={search} onChange={(event) => setSearch(event.target.value)} className="pl-9" /></div>
          </div>
          <PillRow label="Type">
            {filters.map(({ name, icon: Icon, tint, has }) => <Pick key={name} on={name === chosen.name} onClick={() => setFilter(name)} className="rounded-full px-3 whitespace-nowrap">{Icon && <Icon aria-hidden className={name === chosen.name ? undefined : tint} />}{name}<span className="text-xs tabular-nums opacity-70">{listed.filter(has).length}</span></Pick>)}
          </PillRow>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {shown.length ? <Gallery>{shown.map((item) => <ArtifactCard key={item.slug} item={item} on={project.artifacts.includes(item.url)} onPick={() => toggle(item)} />)}</Gallery>
            : <p className="py-6 text-center text-sm text-muted-foreground">{items.length ? (owner === 'shared' && !items.some(owned) ? 'Nothing has been shared with you yet.' : 'No artifacts found.') : 'No artifacts yet. Press Sync to bring them in from claude.ai.'}</p>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/55 px-5 py-3">
          <span className="flex items-center gap-3"><Button variant="outline" size="sm" disabled={!!syncing} onClick={() => send('POST', '/artifacts/sync')}>{syncing ? <Spinner /> : <RefreshCwIcon />}Sync</Button><span role="status" className="text-[13px] text-muted-foreground">{syncing ? (syncing.total ? `Getting pictures, ${syncing.done} of ${syncing.total}` : 'Looking on claude.ai') : scannedAt ? `Synced ${ago(scannedAt)}` : 'Not synced yet'}</span></span>
          <Button size="sm" onClick={onClose}>Done</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function Details({ item, project, onClose }: { item: Artifact; project: Project; onClose: () => void }) {
  const { state, tasks, send } = useStore()
  const has = (task: (typeof tasks)[number]) => task.artifacts.some(({ url }) => url === item.url)
  const used = state.tasks.filter((task) => task.projectId === project.id && has(task))
  const open = tasks.filter((task) => task.projectId === project.id && task.status !== 'done' && !has(task))
  // Added under what was typed for this project's new chat and not sent. The chat gives each task it makes the artifacts that are linked there.
  const chat = () => {
    const key = `new chat ${project.id}`
    drafts.set(key, [drafts.get(key), `${item.title}: ${item.url}`].filter(Boolean).join('\n'))
    go(`/projects/${project.id}/chat/new`)
  }
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-5 overflow-y-auto p-6 sm:max-w-3xl">
        <div className="pr-8">
          <DialogTitle className="text-lg leading-6 wrap-anywhere">{item.title}</DialogTitle>
          <DialogDescription asChild><div className="mt-2 flex flex-wrap items-center gap-2 text-[13px]"><KindTag item={item} />{[item.updatedAt && `Changed ${ago(item.updatedAt)}`, item.mine === false && 'Shared with you', !item.preview && 'No picture: it is empty, or not synced yet'].filter(Boolean).join(' · ')}</div></DialogDescription>
        </div>
        <Preview key={item.slug} item={item} className="aspect-[16/10] w-full" />
        <div><h3 className="mb-1.5 font-medium">Used in</h3>{used.length ? <ul className="flex flex-col gap-1.5">{used.map((task) => <li key={task.id} className="flex gap-2"><ListChecksIcon aria-hidden className="mt-0.5 size-[15px] shrink-0 text-muted-foreground" /><a className="underline underline-offset-4 wrap-anywhere" href={`#/tasks/${task.id}`}>{task.title}</a></li>)}</ul> : <p className="text-[13px] text-muted-foreground">No task uses this yet.</p>}</div>
        <div className="flex flex-wrap gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button><PlusIcon />Use in a task</Button></DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-w-80">
              <DropdownMenuItem onSelect={chat}><PlusIcon />A new chat</DropdownMenuItem>
              {open.length > 0 && <><DropdownMenuSeparator /><DropdownMenuLabel>Which task?</DropdownMenuLabel>{open.map((task) => <DropdownMenuItem key={task.id} onSelect={() => send('POST', `/tasks/${task.id}/artifacts`, { slug: item.slug })}>{task.title}</DropdownMenuItem>)}</>}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button asChild variant="outline"><a href={item.url} target="_blank" rel="noreferrer"><ExternalLinkIcon />Open on claude.ai</a></Button>
          <Button variant="ghost" className="sm:ml-auto" onClick={async () => { if (await send('POST', `/projects/${project.id}/artifacts`, { slug: item.slug, on: false })) onClose() }}><UnlinkIcon />Take out of this project</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
