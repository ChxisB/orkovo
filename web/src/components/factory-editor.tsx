import { useId, useState, type ReactNode } from 'react'
import { ArrowDownIcon, ArrowUpIcon, CheckIcon, InfoIcon, MessagesSquareIcon, PlusIcon, RepeatIcon, Trash2Icon, Undo2Icon } from 'lucide-react'
import { AgentFace } from '@/components/agent-face'
import { AiTile, SignIn } from '@/components/ai'
import { Choice, Label, PageTabs, Pick, Section, Stepper, Word } from '@/components/bits'
import { loopTarget, StepFlow } from '@/components/step-flow'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { asRun, effortsOf, MOST_ASKS, stepsOf, useStore, type Agent, type Factory, type Provider, type SpaceId, type Step, type Work } from '@/lib/api'
import { AI, aiName, EFFORT, modelName, modelsOfAi, notReady, plural, PROVIDERS, SPACE, stepSetup, WORK, WORKS } from '@/lib/format'
import { cn } from '@/lib/utils'

const ORDER = ['plan', 'build', 'review', 'second', 'security', 'test', 'docs', 'ship']
/** A step nobody listed goes just before the last one. */
const rank = (order: string[], id: string) => (order.includes(id) ? order.indexOf(id) : order.length - 2)
// A step that was saved before there was a `who` has none, which is the same as an empty one.
const noWho = (key: string, value: unknown) => (key === 'who' && !value ? undefined : value)
const same = (a?: Step, b?: Step) => JSON.stringify(a, noWho) === JSON.stringify(b, noWho)
/** The agent of a step: one of the person's own, or one of Claude Code by its name. Nothing when the one it named is gone. */
const agentOf = (step: Step, team: Agent[]) => team.find((item) => item.id === step.who) ?? (step.agent ? { id: '', name: step.agent } : undefined)

// Radix keeps '' for "nothing chosen", so a choice with that meaning needs a value of its own.
const NONE = '-'
function Picker({ label, value, options, onChange }: { label: string; value: string; options: [string, ReactNode][]; onChange: (value: string) => void }) {
  return (
    <Select value={value || NONE} onValueChange={(next) => onChange(next === NONE ? '' : next)}>
      <SelectTrigger aria-label={label} className="max-w-full min-w-32 bg-card"><SelectValue /></SelectTrigger>
      <SelectContent>{options.map(([id, name]) => <SelectItem key={id} value={id || NONE}>{name}</SelectItem>)}</SelectContent>
    </Select>
  )
}

/** Adds a step that is not there yet, in the place where it usually is. */
export function AddStep({ steps, listed, order = ORDER, onAdd }: { steps: Step[]; listed: Step[]; order?: string[]; onAdd: (steps: Step[], added: Step) => void }) {
  if (steps.length >= 15) return null
  const add = (step: Step) => {
    const at = steps.findIndex((item) => rank(order, item.id) > rank(order, step.id))
    onAdd(steps.toSpliced(at < 0 ? steps.length : at, 0, step), step)
  }
  const own = (): Step => ({ id: `own-${Date.now().toString(36)}`, kind: 'own', name: 'My step', about: '', agent: '', who: '', model: '', effort: 'high', back: '', max: 2, must: '' })
  return (
    <div className="flex flex-wrap items-center gap-2 border-t bg-muted/55 px-5 py-3.5">
      <span className="mr-1.5 font-medium">Add a step</span>
      {listed.filter((step, at, all) => all.findIndex((item) => item.id === step.id) === at && !steps.some((item) => item.id === step.id)).map((step) => (
        <Button key={step.id} variant="outline" size="sm" onClick={() => add(step)}><PlusIcon />{step.name}</Button>
      ))}
      <Button variant="outline" size="sm" onClick={() => add(own())}><PlusIcon />My own step</Button>
    </div>
  )
}

/** The steps for each kind of work. */
export function FactoryEditor({ title, about, action, factory, follows, pays, agents, onChange: save }: { title: string; about: ReactNode; action?: ReactNode; factory: Factory; /** The side whose steps a project follows, when these are the steps of one project. */ follows?: SpaceId; /** And whose Claude plan does its work. */ pays?: SpaceId; agents: string[]; onChange: (change: { steps: Step[] } | { works: Partial<Record<Work, Step[]>> }) => void }) {
  const { state, space: here } = useStore()
  const space = follows ?? here
  // Your own agents are those of the side whose steps these are, which need not be the side you are on.
  const team = (state.agents ?? []).filter((item) => item.space === space)
  const [work, setWork] = useState<Work>('code')
  const steps = stepsOf(factory, work)
  const theirs = follows && stepsOf(state.spaces[follows].factory, work)
  const listed = work === 'code' ? state.options.steps : state.options.works[work]
  const order = work === 'code' ? ORDER : listed.map((step) => step.id)
  const onChange = (next: Step[]) => save(work === 'code' ? { steps: next } : { works: { [work]: next } })
  const { name: side } = SPACE[follows ?? 'work']
  const [open, setOpen] = useState('')

  return (
    <Section title={title} about={about} action={action}>
      <div className="px-3 py-2.5"><PageTabs label="Steps for" value={work} onChange={(next) => (setWork(next as Work), setOpen(''))} tabs={WORKS.map((id) => ({ id, name: WORK[id].name }))} /></div>
      <div aria-hidden className="flow-pic border-t px-5 pt-3.5 pb-[18px] max-md:hidden">
        <StepFlow steps={steps.map((step) => asRun(state, space, step))} loop={(step) => ({ text: `up to ${plural(step.max - 1, 'loop')}` })}>
          {(step) => {
            const agent = agentOf(step, team)
            return <><span className="block leading-tight font-medium wrap-anywhere">{step.name}</span><span className="mt-1.5 flex items-center gap-1.5 text-[13px] leading-5 text-muted-foreground">{agent ? <AgentFace agent={agent} /> : <AiTile provider={step.provider} />}<span className="min-w-0 truncate">{agent?.name ?? (step.model.includes('/') ? step.model.split('/').at(-1) : step.model ? modelName(step.model) : aiName(step.provider))}</span></span></>
          }}
        </StepFlow>
      </div>
      <ol className="lined border-t">
        {steps.map((step, at) => {
          const back = loopTarget(steps, step)
          const base = theirs?.find((item) => item.id === step.id)
          const mine = follows && !same(step, base)
          const isOpen = open === step.id
          const run = asRun(state, space, step)
          const { ask } = run
          const agent = agentOf(step, team)
          return (
            <li key={step.id}>
              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 px-5 py-3.5">
                <div className="min-w-0 flex-1 basis-52">
                  <h3 className="font-medium wrap-anywhere">{step.name}</h3>
                  <p className="line-clamp-2 text-[13px] text-muted-foreground">{step.about || 'Say what should happen here'}</p>
                </div>
                {agent ? <AgentFace agent={agent} /> : <AiTile provider={run.provider} />}
                <div className="min-w-0 flex-[1.2] basis-60">
                  <p>{stepSetup(run, agent?.name)}</p>
                  {step.max > 1 && (back || step.must) && <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground"><RepeatIcon aria-hidden className="size-3.5 shrink-0" />{back ? `Back to ${back.name} if it finds problems` : 'Tries again if its command fails'}, up to {plural(step.max - 1, 'loop')}</p>}
                  {ask && <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground"><MessagesSquareIcon aria-hidden className="size-3.5 shrink-0" />Can ask {aiName(ask)} while it works</p>}
                </div>
                {follows && mine && <Word tone="blue">Only here</Word>}
                <Button variant="ghost" size="sm" aria-expanded={isOpen} aria-label={`${isOpen ? 'Close' : 'Change'} ${step.name}`} onClick={() => setOpen(isOpen ? '' : step.id)}>{isOpen ? 'Close' : 'Change'}</Button>
              </div>
              {isOpen && (
                <StepForm
                  key={JSON.stringify(step)}
                  step={step} before={steps.slice(0, at)} agents={agents} code={work === 'code'} space={space} pays={pays ?? space}
                  options={state.options}
                  onChange={(change) => onChange(steps.with(at, { ...step, ...change }))}
                >
                  <Button variant="outline" size="sm" disabled={!at} onClick={() => onChange(steps.with(at, steps[at - 1]).with(at - 1, step))}><ArrowUpIcon />Move up</Button>
                  <Button variant="outline" size="sm" disabled={at === steps.length - 1} onClick={() => onChange(steps.with(at, steps[at + 1]).with(at + 1, step))}><ArrowDownIcon />Move down</Button>
                  <Button variant="outline" size="sm" disabled={steps.length === 1} onClick={() => (onChange(steps.toSpliced(at, 1)), setOpen(''))}><Trash2Icon />Remove step</Button>
                  {mine && base && <Button variant="outline" size="sm" onClick={() => onChange(steps.with(at, base))}><Undo2Icon />Use the {side} step</Button>}
                  <Button size="sm" className="ml-auto" onClick={() => setOpen('')}><CheckIcon />Done</Button>
                </StepForm>
              )}
            </li>
          )
        })}
      </ol>
      <AddStep steps={steps} listed={[...(theirs ?? []), ...listed]} order={order} onAdd={(next, added) => (onChange(next), setOpen(added.id))} />
    </Section>
  )
}

/** Choices save at once. Text saves when you leave the field. */
function StepForm({ step, before, agents, code, space, pays, options, onChange, children }: { step: Step; before: Step[]; agents: string[]; code: boolean; space: SpaceId; pays: SpaceId; options: { models: string[] }; onChange: (change: Partial<Step>) => void; children: ReactNode }) {
  const id = useId()
  const { state } = useStore()
  const team = (state.agents ?? []).filter((item) => item.space === space)
  const { provider: first } = state.spaces[space]
  // Claude is that of whoever pays, which for a folder on both sides can be the other side.
  const ai = { ...state.spaces[space].ai, claude: state.spaces[pays].ai.claude }
  const sideOf = (provider: Provider) => (provider === 'claude' ? pays : space)
  // Someone who is not signed in can be looked at, but does not get the step yet.
  const [wanted, setWanted] = useState<Provider>()
  const { provider: now = first, effort, ask } = asRun(state, space, step)
  const provider = wanted && !ai[wanted].signedIn ? wanted : now
  const [helper, setHelper] = useState<Provider>()
  const missing = helper && !ai[helper].signedIn ? helper : undefined
  const models = now === 'claude' ? options.models.map((id) => [id, modelName(id)]) : [...modelsOfAi(now, ai[now]), ['', modelName('')]]
  if (!models.some(([id]) => id === step.model)) models.push([step.model, modelName(step.model)])
  /** A step without a model or an agent of Claude Code follows the default AI, also when that becomes another one. */
  const by = (provider: Provider, model: string, agent: string, who = step.who) => onChange({ provider: provider === first && !model && !agent ? undefined : provider, model, agent, who, ask: step.ask === provider ? undefined : step.ask })
  // The person's own agents work with any AI. Those of Claude Code only with Claude.
  const files = now === 'claude' ? [...new Set([...agents, step.agent])].filter(Boolean) : []
  const own = team.find((item) => item.id === step.who)
  // One that was removed shows as no agent.
  const doer = own ? `who:${own.id}` : files.includes(step.agent) ? `file:${step.agent}` : ''
  const doers: [string, ReactNode][] = [
    ['', step.kind === 'build' ? 'The plan chooses' : 'No agent'],
    ...team.map((item): [string, ReactNode] => [`who:${item.id}`, <><AgentFace agent={item} /><span className="truncate">{item.name}</span></>]),
    ...files.map((name): [string, ReactNode] => [`file:${name}`, name]),
  ]
  const pickDoer = (value: string) => {
    const [kind, name = ''] = value.split(/:(.*)/)
    by(now, step.model, kind === 'file' ? name : '', kind === 'who' ? name : '')
  }
  const choose = (next: Provider) => {
    setWanted(next)
    if (ai[next].signedIn && next !== now) by(next, '', '')
  }
  const back = before.find((item) => item.id === step.back)
  // `max` counts the first check too. Without a step to go back to, only a command that failed is tried again.
  const loops = back || step.must ? step.max - 1 : 0
  const setLoops = (next: number) => {
    const to = back ?? before.find((item) => item.kind === 'build') ?? (step.must ? undefined : before.at(-1))
    onChange({ max: next + 1, back: !next ? '' : loops ? step.back : (to?.id ?? '') })
  }
  const text = (key: 'name' | 'about' | 'must') => ({
    id: `${id}${key}`, defaultValue: step[key], className: 'bg-card',
    onBlur: (event: { target: { value: string } }) => event.target.value.trim() !== step[key] && onChange({ [key]: event.target.value.trim() }),
  })
  return (
    <div className="px-5 pb-5">
      <div className="flex flex-col gap-[18px] rounded-xl bg-muted/70 p-[18px]">
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div className="flex flex-col gap-1.5"><Label htmlFor={`${id}name`}>Name</Label><Input {...text('name')} maxLength={60} /></div>
          <div className="flex flex-col gap-1.5"><Label htmlFor={`${id}about`}>What happens here</Label><Textarea {...text('about')} maxLength={2000} rows={1} placeholder="Say what should happen here" className="min-h-9 bg-card" /></div>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium">Who does it</span>
          <div role="group" aria-label="Who does it" className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-4">
            {PROVIDERS.map((id) => (
              <button key={id} type="button" aria-pressed={id === provider} onClick={() => choose(id)} className={cn('flex min-w-0 items-center gap-3 rounded-xl border bg-card px-3.5 py-2.5 text-left outline-none hover:border-control focus-visible:ring-3 focus-visible:ring-ring/50', id === provider && 'border-foreground hover:border-foreground')}>
                <AiTile provider={id} big />
                <span className="min-w-0"><span className="block font-medium">{AI[id].name}{id === first && <span className="ml-2 text-[13px] font-normal text-muted-foreground">Default</span>}</span><span className="block truncate text-[13px] text-muted-foreground">{ai[id].signedIn ? AI[id].planName(ai[id].plan) : id === 'opencode' ? 'Not ready' : 'Not signed in'}</span></span>
              </button>
            ))}
          </div>
        </div>
        {!ai[provider].signedIn ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-3.5">
            <div className="min-w-0 flex-1 basis-60">
              <h4 className="font-medium">{provider === 'opencode' ? (!ai.opencode.installed ? 'First get OpenCode 2' : ai.opencode.old ? 'Update OpenCode to version 2' : 'OpenCode has no model to use yet')
                : ai[provider].signingIn ? 'Sign in on the page that opened in your browser' : ai[provider].installed ? `Sign in to ${AI[provider].name} first` : `First get ${AI[provider].program}, then sign in here`}</h4>
              <p className="text-[13px] text-muted-foreground">{provider === 'opencode' && ai.opencode.installed && !ai.opencode.old && 'Start Ollama or LM Studio, or connect a service with a key. '}{provider === now ? 'This step cannot start until then.' : 'Then you can choose it for this step.'} {provider === 'opencode' ? 'It uses your own key, or a model on this computer.' : 'It counts towards your own plan there.'}</p>
            </div>
            <SignIn space={sideOf(provider)} provider={provider} />
          </div>
        ) : (
          <div className="flex flex-wrap gap-x-8 gap-y-3.5">
            <div className="flex min-w-0 flex-col gap-1.5"><span className="text-[13px] font-medium">Model</span>
              {/* A service of OpenCode can have hundreds of models, which is too many to lay out. */}
              {models.length > 8 ? <Picker label="Model" value={step.model} options={models as [string, string][]} onChange={(model) => by(now, model, step.agent)} />
                : <Choice label="Model" value={step.model} options={models as [string, string][]} onChange={(model) => by(now, model, step.agent)} />}
            </div>
            <div className="flex flex-col gap-1.5"><span className="text-[13px] font-medium">How hard it thinks</span><Choice label="How hard it thinks" value={effort} options={effortsOf(state, space, now, step.model).map((name) => [name, EFFORT[name]])} onChange={(effort) => onChange({ effort })} /></div>
            {(doers.length > 1 || step.who) && <div className="flex flex-col gap-1.5"><span className="text-[13px] font-medium">Agent</span><Picker label="Agent" value={doer} options={doers} onChange={pickDoer} /></div>}
          </div>
        )}
        {(now === 'google' || now === 'opencode') && provider === now && <p className="flex items-center gap-2.5 rounded-xl border border-tone-amber-line bg-tone-amber-bg px-4 py-2.5 text-[13px] text-tone-amber-fg"><InfoIcon aria-hidden className="size-4 shrink-0" />{now === 'google' ? 'Google cannot ask you while it works. It skips what it may not do, and Orkovo tells you what was skipped.' : 'Small local models may not finish a step.'}</p>}
        <div className="flex flex-col gap-3 rounded-xl border bg-card px-4 py-3.5">
          <div className="flex items-center gap-3">
            <MessagesSquareIcon aria-hidden className="size-[18px] shrink-0" />
            <div className="min-w-0 flex-1">
              <h4 id={`${id}ask`} className="text-[13px] font-medium">Ask another AI while it works</h4>
              <p className="text-[13px] text-muted-foreground">For a second opinion in the middle of the step. It waits for the answer and then carries on.</p>
            </div>
          </div>
          <div role="group" aria-labelledby={`${id}ask`} className="flex flex-wrap gap-2">
            <Pick on={!ask && !missing} onClick={() => (setHelper(undefined), ask && onChange({ ask: undefined }))}>Nobody</Pick>
            {PROVIDERS.filter((other) => other !== now).map((other) => <Pick key={other} on={other === (missing ?? ask)} onClick={() => (setHelper(other), ai[other].signedIn && other !== ask && onChange({ ask: other }))}>{aiName(other)}</Pick>)}
          </div>
          <p role="status" className="text-[13px] leading-5 text-muted-foreground">
            {missing ? `${aiName(missing)} is ${notReady(missing)} for ${SPACE[sideOf(missing)].name}. ${missing === 'opencode' ? 'Set it up' : 'Sign in'} first, then you can choose it here.`
              : !ask ? `${aiName(now)} does this step alone. Nothing goes to another AI.`
              : !ai[ask].signedIn ? `${aiName(ask)} is ${notReady(ask)} for ${SPACE[sideOf(ask)].name}, so ${aiName(now)} gets no answer. ${ask === 'opencode' ? 'Set it up' : 'Sign in'} first.`
              : `${aiName(now)} can ask ${aiName(ask)} up to ${MOST_ASKS} questions in this step. ${aiName(ask)} can read this project but cannot change it. ${ask === 'opencode' ? 'The answers use your key, or a model on this computer.' : `The answers count towards your ${aiName(ask)} plan.`}`}
          </p>
        </div>
        {(before.length > 0 || step.must) && (
          <div className="flex flex-col gap-3.5 rounded-xl border bg-card px-4 py-3.5">
            <div className="flex flex-wrap items-center gap-3">
              <RepeatIcon aria-hidden className="size-[18px] shrink-0" />
              <div className="min-w-0 flex-1 basis-52">
                <h4 className="text-[13px] font-medium">Loops</h4>
                <p className="text-[13px] text-muted-foreground">{loops ? `Problems get fixed and checked again, up to ${plural(loops, 'time')}. Then the task stops and asks you.` : 'No loop. If there is a problem, the task stops and asks you.'}</p>
              </div>
              <Stepper label="Loops" value={loops} min={0} max={8} onChange={setLoops} />
            </div>
            {loops > 0 && (
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] text-muted-foreground">Go back to</span>
                <div role="group" aria-label="Go back to" className="flex flex-wrap gap-2">
                  {before.map((item) => <Pick key={item.id} on={item === back} onClick={() => onChange({ back: item.id })}>{item.name}</Pick>)}
                  {step.must && <Pick on={!back} onClick={() => onChange({ back: '' })}>This step, if its command fails</Pick>}
                </div>
              </div>
            )}
          </div>
        )}
        {(code || step.must) && <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}must`}>Command that must pass (if you want one)</Label>
          <Input {...text('must')} maxLength={300} placeholder="For example: npm test" className="bg-card font-mono text-[13px]" autoComplete="off" spellCheck={false} aria-describedby={`${id}mustnote`} />
          <p id={`${id}mustnote`} className="text-[13px] text-muted-foreground">The step is only done when this command works, not just when {aiName(now)} says so.{navigator.platform.startsWith('Win') && ' On Windows it runs in the Command Prompt, not in PowerShell.'}</p>
        </div>}
        <div className="flex flex-wrap gap-2">{children}</div>
      </div>
    </div>
  )
}
