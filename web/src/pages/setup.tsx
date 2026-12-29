import { useEffect, useRef, useState, type ReactNode } from 'react'
import { BriefcaseIcon, CheckIcon, FolderOpenIcon, HouseIcon, LayersIcon, Trash2Icon, WorkflowIcon } from 'lucide-react'
import { Account, AiTile, firstAi } from '@/components/ai'
import { Nothing, Row, Rows, Section, Tile } from '@/components/bits'
import { AddStep } from '@/components/factory-editor'
import { FolderPick } from '@/components/folder-pick'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { sidesOf, useStore, type Provider, type SpaceId, type State, type Step } from '@/lib/api'
import { aiName, modelName, plural, PROVIDERS, SPACE } from '@/lib/format'
import { cn } from '@/lib/utils'

const STEPS = [['projects', 'Projects'], ['ai', 'AI accounts'], ['factory', 'Factory']] as const
const SIDES: { name: string; about: string; icon: typeof HouseIcon; sides: SpaceId[] }[] = [
  { name: 'Work', about: 'Projects for your job', icon: BriefcaseIcon, sides: ['work'] },
  { name: 'Personal', about: 'Your own projects', icon: HouseIcon, sides: ['personal'] },
  { name: 'Both', about: 'Work first, then Personal', icon: LayersIcon, sides: ['work', 'personal'] },
]
const and = new Intl.ListFormat('en-GB')

type Folders = { path: string; folders: { path: string; name: string; about: string; /** It is a project there already. */ side?: SpaceId; /** And on the other side too. */ both?: boolean }[] }
/** What was chosen for a side. It is saved after its last step. The AI accounts are saved at once. */
type Chosen = { root?: Folders; projects: string[]; steps?: Step[]; same: boolean }
const NOTHING: Chosen = { projects: [], same: true }

/** The first steps. With a `side` they are only about that one, next to the menu. */
export default function Setup({ side, onSaved, onClose }: { side?: SpaceId; /** The last one is saved. What is ready shows next. */ onSaved?: () => void; onClose: (space: SpaceId) => void }) {
  const { state, send } = useStore()
  const [sides, setSides] = useState<SpaceId[]>(side ? [side] : [])
  const [at, setAt] = useState(0)
  const [all, setAll] = useState<Partial<Record<SpaceId, Chosen>>>({})
  const [busy, setBusy] = useState(false)
  /** Between the two sides: go on with Personal, or leave it for later. */
  const [between, setBetween] = useState(false)
  const list = useRef<HTMLOListElement>(null)

  const start = (next: SpaceId[]) => { setSides(next); setAt(0) }
  const end = sides.length * STEPS.length

  if (!sides.length)
    return (
      <Middle key="welcome">
        <div className="flex flex-col items-center gap-5 text-center">
          <span className="grid size-13 place-items-center rounded-[15px] bg-primary text-primary-foreground"><WorkflowIcon aria-hidden className="size-6.5" /></span>
          <div className="flex flex-col gap-2"><Title big>Welcome to Orkovo</Title><p className="text-[15px] text-muted-foreground">Let’s get it ready before you start. What do you want to set up?</p></div>
        </div>
        <div role="group" aria-label="What do you want to set up?" className="grid grid-cols-3 gap-3">
          {SIDES.map((item) => <button key={item.name} type="button" onClick={() => start(item.sides)} className="flex flex-col items-start gap-3.5 rounded-xl border bg-card p-4.5 text-left text-sm outline-none hover:border-control focus-visible:ring-3 focus-visible:ring-ring/50"><Tile icon={item.icon} /><span><span className="block font-medium">{item.name}</span><span className="text-[13px] text-muted-foreground">{item.about}</span></span></button>)}
        </div>
        <p className="text-center text-[13px] leading-5 text-muted-foreground">Work and Personal stay apart. Each has its own projects, AI accounts and settings.<br />You can set up the other one later, and change everything in Settings.</p>
      </Middle>
    )

  if (between)
    return (
      <Middle key="between">
        <div className="flex flex-col items-center gap-5 text-center">
          <span className="flex items-center gap-1.5 text-sm font-medium text-tone-green-fg"><CheckIcon aria-hidden className="size-4" />Work is ready</span>
          <div className="flex flex-col gap-2"><Title big>Now let’s set up Personal</Title><p className="text-[15px] text-muted-foreground">Do you want to continue, or skip it for now? You can also do it when you first switch to Personal.</p></div>
          <div className="mt-2 flex gap-3"><Button size="lg" variant="outline" className="px-5.5" onClick={() => { setBetween(false); setAt(end) }}>Skip for now</Button><Button size="lg" className="px-5.5" onClick={() => setBetween(false)}>Continue</Button></div>
        </div>
      </Middle>
    )

  if (at >= end)
    return (
      <Middle key="ready">
        <div className="flex flex-col items-center gap-4.5 text-center">
          <span className="grid size-13 place-items-center rounded-full bg-tone-green-bg text-tone-green-fg"><CheckIcon aria-hidden className="size-6" /></span>
          <div className="flex flex-col gap-2"><Title big>{side ? SPACE[side].name : 'Orkovo'} is ready</Title><p className="text-[15px] text-muted-foreground">You can change all of this in Settings.</p></div>
        </div>
        <Section aria-label="What is set up">
          {(Object.keys(SPACE) as SpaceId[]).map((id) => {
            const { ready, factory } = state.spaces[id]
            const { name, icon } = SPACE[id]
            const { on } = firstAi(state.spaces[id])
            const projects = state.projects.filter((project) => sidesOf(project).includes(id)).length
            return (
              <Row key={id} className="not-first:border-t">
                <Tile icon={icon} />
                <div className="min-w-0 flex-1"><h2 className="font-medium">{name}</h2><p className="text-[13px] text-muted-foreground">{ready ? [projects ? plural(projects, 'project') : 'No projects yet', and.format(on.map(aiName)) || 'No AI yet', plural(factory.steps.length, 'step')].join(' · ') : 'Not set up yet. You can do it when you first switch to it.'}</p></div>
                {!ready && <Button variant="outline" size="sm" aria-label={`Set up ${name}`} onClick={() => (side ? onClose(id) : start([id]))}>Set up</Button>}
              </Row>
            )
          })}
        </Section>
        <Button size="lg" className="self-center px-5.5" onClick={() => onClose(side ?? (state.spaces.work.ready ? 'work' : 'personal'))}>Open {side ? SPACE[side].name : 'Orkovo'}</Button>
        {state.startAtLogin && <p className="text-center text-[13px] text-muted-foreground">Orkovo starts by itself when you log in, so tasks and schedules go on. You can switch that off in Settings.</p>}
      </Middle>
    )

  const space = sides[Math.floor(at / STEPS.length)]
  const [step] = STEPS[at % STEPS.length]
  const { name, icon: Icon } = SPACE[space]
  const { provider, factory, fromWork } = state.spaces[space]
  const { on, first } = firstAi(state.spaces[space])
  const chosen = all[space] ?? NOTHING
  const choose = (change: Partial<Chosen>) => setAll({ ...all, [space]: { ...chosen, ...change } })
  const steps = chosen.steps ?? factory.steps
  const copied = on.length && chosen.same ? fromWork?.steps : undefined
  const shown = copied ?? steps
  const other = space === 'work' ? 'personal' : 'work'
  const last = at === end - 1
  const nothing = step === 'projects' ? !chosen.projects.length : step === 'ai' && !on.length

  const next = async () => {
    setBusy(true)
    let went: unknown = true
    // The one that does every step has to be one that is signed in.
    if (step === 'ai' && first !== provider) went = await send('PATCH', `/spaces/${space}`, { provider: first })
    if (step === 'factory') {
      if (last) onSaved?.()
      went = await send('POST', `/spaces/${space}/set-up`, { projects: chosen.projects, same: Boolean(copied), steps })
    }
    setBusy(false)
    if (!went) return
    setAt(at + 1)
    setBetween(step === 'factory' && !last)
  }

  return (
    <>
      <header className="grid min-h-15 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-5 border-b px-5 py-2 text-sm">
        {side ? <SidebarTrigger className="text-muted-foreground" /> : <span className="flex items-center gap-2.5 font-semibold"><span className="grid size-6.5 place-items-center rounded-lg bg-primary text-primary-foreground"><WorkflowIcon aria-hidden className="size-3.5" /></span>Orkovo</span>}
        <div className="flex items-center gap-4.5">
          <span className="flex items-center gap-1.5 font-medium"><Icon aria-hidden className="size-4" />{name}</span>
          <ol aria-label={`Steps for ${name}`} className="flex items-center gap-2 text-[13px]">
            {STEPS.map(([id, label], n) => {
              const now = at % STEPS.length
              return (
                <li key={id} aria-current={n === now ? 'step' : undefined} className={cn('flex items-center gap-1.5', n === now ? 'font-medium text-tone-blue-fg' : n > now && 'text-muted-foreground')}>
                  {n > 0 && <span aria-hidden className="mr-0.5 h-px w-4.5 bg-border" />}
                  {n < now ? <CheckIcon aria-hidden className="size-3.5" /> : <span aria-hidden className={cn('size-2 rounded-full', n === now ? 'bg-tone-blue' : 'border border-control')} />}
                  {label}{n < now && <span className="sr-only">, done</span>}
                </li>
              )
            })}
          </ol>
        </div>
        {!side && state.spaces[other].ready && <Button variant="ghost" size="sm" className="justify-self-end text-muted-foreground" onClick={() => setAt(end)}>Skip {name} for now</Button>}
      </header>

      <div key={at} className="min-h-0 flex-1 overflow-y-auto px-6 pt-11 pb-7 [scrollbar-width:thin]">
        <div className="mx-auto flex w-full max-w-[680px] flex-col gap-6">
          {step === 'projects' && (
            <>
              <Top about="Choose the folder that holds them, then tick the ones Orkovo should work on.">Where are your {name} projects?</Top>
              {chosen.root ? <Projects root={chosen.root} space={space} picked={chosen.projects} onPick={(projects) => choose({ projects })} onChange={() => choose({ root: undefined, projects: [] })} />
                : <FolderPick text="Choose the folder…" onPick={async (path) => { const root = await send<Folders>('POST', '/folders/inside', { path }); if (root) choose({ root, projects: [] }) }} />}
            </>
          )}
          {step === 'ai' && (
            <>
              <Top about="Connect one, two or all three. Orkovo works with the plan you already pay for.">Connect your AI for {name}</Top>
              <Section aria-label="AI accounts"><div className="lined">{PROVIDERS.map((id) => <Account key={id} space={space} provider={id} simple />)}</div></Section>
              <p className="text-[13px] leading-5 text-muted-foreground">{on.length > 1 && 'The default does every step, unless you choose another one for a step. '}{space === 'personal' ? 'Personal has its own accounts, so nothing from Work ends up here.' : 'You can add another one later in Settings.'}</p>
            </>
          )}
          {step === 'factory' && (
            <>
              <Top about={`Bigger tasks go through ${shown.length > 1 ? `these ${shown.length} steps` : 'this step'}${copied ? ', the same as Work.' : `. ${on.length ? 'Choose a model, take' : 'Take'} a step out, or add one.`}`}>Set up your {name} factory</Top>
              {on.length > 0 && fromWork && (
                <div role="group" aria-label="How to set up the Personal factory" className="grid grid-cols-2 gap-3">
                  <Way on={chosen.same} name="Same as Work" about="Copies the steps and models from Work" onClick={() => choose({ same: true })} />
                  <Way on={!chosen.same} name="Choose for Personal" about="Pick the steps and models yourself" onClick={() => choose({ same: false })} />
                </div>
              )}
              <Section aria-label="Steps">
                <ol ref={list} tabIndex={-1} aria-label="Steps" className="lined outline-none">
                  {shown.map((item, n) => {
                    const change = (next: Partial<Step>) => choose({ steps: steps.with(n, { ...item, ...next }) })
                    return (
                      <li key={item.id} className={cn('flex items-center gap-3.5 px-4.5', copied ? 'min-h-12 py-1.5' : 'py-3')}>
                        <AiTile provider={item.provider ?? first} big />
                        {item.kind === 'own' && !copied ? (
                          <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                            <Input autoFocus aria-label="Name of your step" value={item.name} maxLength={60} onFocus={(event) => event.target.select()} onChange={(event) => change({ name: event.target.value })} />
                            <Textarea aria-label={`What happens in ${item.name || 'your step'}`} value={item.about} maxLength={2000} rows={1} placeholder="Say what should happen here" className="min-h-9" onChange={(event) => change({ about: event.target.value })} />
                          </span>
                        ) : <span className="min-w-0 flex-1"><span className="block font-medium wrap-anywhere">{item.name}</span>{!copied && <span className="line-clamp-2 text-[13px] text-muted-foreground">{item.about}</span>}</span>}
                        {copied ? <span className="text-[13px]">{nameOf(state, space, item.provider ?? first, item.model)}</span> : (
                          <>
                            {on.length > 0 && <ModelSelect space={space} step={item} onChange={change} />}
                            <Button variant="ghost" size="icon-sm" className="-mr-2 text-muted-foreground" disabled={steps.length === 1} aria-label={`Remove ${item.name || 'your step'}`} title="Remove" onClick={() => { choose({ steps: steps.toSpliced(n, 1) }); list.current?.focus({ preventScroll: true }) }}><Trash2Icon /></Button>
                          </>
                        )}
                      </li>
                    )
                  })}
                </ol>
                {!copied && <AddStep steps={steps} listed={state.options.steps} onAdd={(next) => choose({ steps: next })} />}
              </Section>
              <div className="flex items-center justify-between gap-4">
                <p role="status" className="text-[13px] leading-5 text-muted-foreground">
                  {!on.length ? `No AI is connected for ${name} yet. Connect one to choose its models.` : copied ? `${leftBehind(state, copied, first)}Changing Work later does not change Personal.` : 'The default model is the one your plan starts with. You can change all of this later, in Settings.'}
                </p>
                {!on.length && <Button variant="outline" size="sm" onClick={() => setAt(at - 1)}>Connect an AI</Button>}
              </div>
            </>
          )}
        </div>
      </div>

      <footer className="shrink-0 border-t bg-muted/55 px-6 py-3.5">
        <div className="mx-auto flex w-full max-w-[680px] justify-between gap-3">
          {/* Work is saved already, so from the first step of Personal it goes back to the page between them. */}
          {at > 0 ? <Button variant="ghost" size="lg" disabled={busy} onClick={() => (at % STEPS.length ? setAt(at - 1) : setBetween(true))}>Back</Button> : !side && !state.spaces[other].ready && <Button variant="ghost" size="lg" onClick={() => start([])}>Back</Button>}
          <Button size="lg" variant={nothing ? 'outline' : 'default'} disabled={busy} className="ml-auto" onClick={next}>{busy && <Spinner />}{nothing ? 'Skip this step' : last ? 'Finish' : 'Continue'}</Button>
        </div>
      </footer>
    </>
  )
}

const Middle = ({ children }: { children: ReactNode }) => <div className="grid min-h-0 flex-1 items-center overflow-y-auto px-6 pt-6 pb-18"><div className="mx-auto flex w-full max-w-[680px] flex-col gap-8">{children}</div></div>
/** The title of each new screen gets the focus, so that a screen reader says where you are. */
function Title({ big, children }: { big?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => ref.current?.focus(), [])
  return <h1 ref={ref} tabIndex={-1} className={cn('font-semibold tracking-tight outline-none', big ? 'text-3xl' : 'text-2xl')}>{children}</h1>
}
const Top = ({ about, children }: { about: string; children: ReactNode }) => <div className="flex flex-col gap-1.5"><Title>{children}</Title><p className="text-sm text-muted-foreground">{about}</p></div>
const Way = ({ on, name, about, onClick }: { on: boolean; name: string; about: string; onClick: () => void }) => (
  <button type="button" aria-pressed={on} onClick={onClick} className={cn('rounded-xl border bg-card px-4 py-3.5 text-left text-sm outline-none hover:border-control focus-visible:ring-3 focus-visible:ring-ring/50', on && 'border-foreground ring-1 ring-foreground hover:border-foreground')}><span className="block font-medium">{name}</span><span className="text-[13px] text-muted-foreground">{about}</span></button>
)

function Projects({ root, space, picked, onPick, onChange }: { root: Folders; space: SpaceId; picked: string[]; onPick: (paths: string[]) => void; onChange: () => void }) {
  const free = root.folders.filter((folder) => !folder.side).map((folder) => folder.path)
  const all = free.length > 0 && picked.length === free.length
  const line = 'flex min-h-11.5 cursor-pointer items-center gap-3.5 px-4.5 py-2 hover:bg-muted has-disabled:cursor-default has-disabled:hover:bg-transparent'
  return (
    <Section aria-label="Projects in this folder">
      <Row className="px-4.5">
        <Tile icon={FolderOpenIcon} />
        <div className="min-w-0 flex-1"><p className="font-mono text-[13px] wrap-anywhere">{root.path}</p><p className="text-[13px] text-muted-foreground">{plural(root.folders.length, 'folder')} found</p></div>
        <Button variant="outline" size="sm" aria-label="Change the folder" onClick={onChange}>Change</Button>
      </Row>
      {free.length > 0 && <label className={cn(line, 'border-t bg-muted/55')}><Checkbox checked={all} onCheckedChange={() => onPick(all ? [] : free)} /><span className="flex-1 font-medium">Select all</span><span role="status" className="text-[13px] text-muted-foreground tabular-nums">{picked.length} of {free.length} chosen</span></label>}
      {root.folders.length ? (
        <Rows>
          {root.folders.map(({ path, name, about, side, both }) => (
            <label key={path} className={line}>
              <Checkbox disabled={Boolean(side)} checked={side ? both || side === space : picked.includes(path)} onCheckedChange={(on) => onPick(on ? [...picked, path] : picked.filter((other) => other !== path))} />
              <span className="min-w-0 flex-1 truncate">{name}</span><span className="text-[13px] text-muted-foreground">{side ? `Already in ${both ? 'Work and Personal' : SPACE[side].name}` : about}</span>
            </label>
          ))}
        </Rows>
      ) : <Nothing>There are no folders in here. Choose another one.</Nothing>}
    </Section>
  )
}

const modelsOf = (state: State, space: SpaceId, provider: Provider): [string, string][] => [['', modelName('')], ...(provider === 'claude' ? state.options.models.filter(Boolean).map((id): [string, string] => [id, modelName(id)]) : (state.spaces[space].ai[provider].models ?? []).map(({ id, name }): [string, string] => [id, name]))]
const nameOf = (state: State, space: SpaceId, provider: Provider, model: string) => `${aiName(provider)} · ${modelsOf(state, space, provider).find(([id]) => id === model)?.[1] ?? modelName(model)}`

/** Every model of everyone who is signed in here. */
function ModelSelect({ space, step, onChange }: { space: SpaceId; step: Step; onChange: (step: Step) => void }) {
  const { state } = useStore()
  const { on, first } = firstAi(state.spaces[space])
  const now = step.provider ?? first
  const value = `${now} ${step.model}`
  const all = on.flatMap((provider) => modelsOf(state, space, provider).map(([model]) => ({ id: `${provider} ${model}`, name: nameOf(state, space, provider, model) })))
  if (!all.some(({ id }) => id === value)) all.push({ id: value, name: nameOf(state, space, now, step.model) })
  const pick = (id: string) => {
    const [next, model] = id.split(' ') as [Provider, string]
    // Without a model it follows the default AI, also when that becomes another one.
    onChange({ ...step, provider: next === first && !model ? undefined : next, model, agent: next === now ? step.agent : '', ask: step.ask === next ? undefined : step.ask })
  }
  return (
    <Select value={value} onValueChange={pick}>
      <SelectTrigger aria-label={`Model for ${step.name}`} className="w-56 shrink-0 bg-card"><SelectValue /></SelectTrigger>
      <SelectContent>{all.map(({ id, name }) => <SelectItem key={id} value={id}>{name}</SelectItem>)}</SelectContent>
    </Select>
  )
}

/** The steps that get another AI in Personal, because the one of Work is not signed in there. */
function leftBehind(state: State, copied: Step[], first: Provider) {
  const { factory, provider } = state.spaces.work
  const moved = copied.flatMap((step, at) => { const was = factory.steps[at].provider ?? provider; return was === (step.provider ?? first) ? [] : [{ was, name: step.name }] })
  if (!moved.length) return ''
  const who = [...new Set(moved.map(({ was }) => aiName(was)))]
  return `${and.format(who)} ${who.length > 1 ? 'are' : 'is'} not connected for Personal, so ${aiName(first)} does ${moved.length === copied.length ? 'every step' : and.format(moved.map(({ name }) => name))}. `
}
