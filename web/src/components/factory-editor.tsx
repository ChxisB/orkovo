import { useId, useState, type ReactNode } from 'react'
import { ArrowDownIcon, ArrowUpIcon, CheckIcon, FolderIcon, PlusIcon, RepeatIcon, Trash2Icon, Undo2Icon } from 'lucide-react'
import { Chip, Label, Pick, Section, Stepper, Tile } from '@/components/bits'
import { loopTarget, StepFlow } from '@/components/step-flow'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useStore, type SpaceId, type Step } from '@/lib/api'
import { agentName, EFFORT, modelName, SPACE, stepIcon, stepSetup } from '@/lib/format'

const ORDER = ['plan', 'build', 'review', 'second', 'security', 'test', 'docs', 'ship']
/** A step nobody listed goes just before Ship. */
const rank = (id: string) => (ORDER.includes(id) ? ORDER.indexOf(id) : 6)
const same = (a?: Step, b?: Step) => JSON.stringify(a) === JSON.stringify(b)

// Radix keeps '' for "nothing chosen", so "let Claude choose" needs a value of its own.
const NONE = '-'
function Picker({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (value: string) => void }) {
  return (
    <Select value={value || NONE} onValueChange={(next) => onChange(next === NONE ? '' : next)}>
      <SelectTrigger aria-label={label} className="min-w-32 bg-card"><SelectValue /></SelectTrigger>
      <SelectContent>{options.map(([id, name]) => <SelectItem key={id} value={id || NONE}>{name}</SelectItem>)}</SelectContent>
    </Select>
  )
}

export function FactoryEditor({ title, about, action, steps, follows, agents, onChange }: { title: string; about: ReactNode; action?: ReactNode; steps: Step[]; /** The side whose steps a project follows, when these are the steps of one project. */ follows?: SpaceId; agents: string[]; onChange: (steps: Step[]) => void }) {
  const { state } = useStore()
  const theirs = follows && state.spaces[follows].factory.steps
  const { name: side, icon: SideIcon } = SPACE[follows ?? 'work']
  const [open, setOpen] = useState('')
  const add = (step: Step) => {
    const at = steps.findIndex((item) => rank(item.id) > rank(step.id))
    onChange(steps.toSpliced(at < 0 ? steps.length : at, 0, step))
    setOpen(step.id)
  }
  const own = (): Step => ({ id: `own-${Date.now().toString(36)}`, kind: 'own', name: 'My step', about: '', agent: '', model: '', effort: 'high', back: '', max: 3, must: '' })

  return (
    <Section title={title} about={about} action={action}>
      <div aria-hidden className="flow-pic border-t px-5 pt-3.5 pb-[18px] max-md:hidden">
        <StepFlow steps={steps} loop={(step) => ({ text: `up to ${step.max} rounds` })}>
          {(step) => <span className="block leading-tight font-medium wrap-anywhere">{step.name}</span>}
        </StepFlow>
      </div>
      <ol className="lined border-t">
        {steps.map((step, at) => {
          const back = loopTarget(steps, step)
          const base = theirs?.find((item) => item.id === step.id)
          const mine = follows && !same(step, base)
          const isOpen = open === step.id
          return (
            <li key={step.id}>
              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 px-5 py-3.5">
                <Tile icon={stepIcon(step.kind)} />
                <div className="min-w-0 flex-1 basis-52">
                  <h3 className="text-[15px] font-medium wrap-anywhere">{step.name}</h3>
                  <p className="line-clamp-2 text-[13px] text-muted-foreground">{step.about || 'Say what Claude should do here'}</p>
                </div>
                <div className="min-w-0 flex-[1.2] basis-60">
                  <p>{stepSetup(step)}</p>
                  {back && <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground"><RepeatIcon aria-hidden className="size-3.5 shrink-0" />Back to {back.name} if it finds problems, up to {step.max} rounds</p>}
                </div>
                {follows && (mine ? <Chip tone="blue" className="min-w-24 justify-center"><FolderIcon />Only here</Chip> : <Chip className="min-w-24 justify-center text-muted-foreground"><SideIcon />{side}</Chip>)}
                <Button variant="outline" size="sm" aria-expanded={isOpen} aria-label={`${isOpen ? 'Close' : 'Change'} ${step.name}`} onClick={() => setOpen(isOpen ? '' : step.id)}>{isOpen ? 'Close' : 'Change'}</Button>
              </div>
              {isOpen && (
                <StepForm
                  key={JSON.stringify(step)}
                  step={step} before={steps.slice(0, at)} agents={agents}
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
      {steps.length < 15 && (
        <div className="flex flex-wrap items-center gap-2 border-t bg-muted/55 px-5 py-3.5">
          <span className="mr-1.5 font-medium">Add a step</span>
          {[...(theirs ?? []), ...state.options.steps].filter((step, at, all) => all.findIndex((item) => item.id === step.id) === at && !steps.some((item) => item.id === step.id)).map((step) => (
            <Button key={step.id} variant="outline" size="sm" onClick={() => add(step)}><PlusIcon />{step.name}</Button>
          ))}
          <Button variant="outline" size="sm" onClick={() => add(own())}><PlusIcon />My own step</Button>
        </div>
      )}
    </Section>
  )
}

/** Choices save at once. Text saves when you leave the field. */
function StepForm({ step, before, agents, options, onChange, children }: { step: Step; before: Step[]; agents: string[]; options: { models: string[]; efforts: string[] }; onChange: (change: Partial<Step>) => void; children: ReactNode }) {
  const id = useId()
  const back = before.find((item) => item.id === step.back)
  const text = (key: 'name' | 'about' | 'must') => ({
    id: `${id}${key}`, defaultValue: step[key], className: 'bg-card',
    onBlur: (event: { target: { value: string } }) => event.target.value.trim() !== step[key] && onChange({ [key]: event.target.value.trim() }),
  })
  return (
    <div className="px-5 pb-5">
      <div className="flex flex-col gap-[18px] rounded-xl bg-muted/70 p-[18px]">
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div className="flex flex-col gap-1.5"><Label htmlFor={`${id}name`}>Name</Label><Input {...text('name')} maxLength={60} /></div>
          <div className="flex flex-col gap-1.5"><Label htmlFor={`${id}about`}>What Claude does here</Label><Textarea {...text('about')} maxLength={2000} rows={1} placeholder="Say what Claude should do here" className="min-h-9 bg-card" /></div>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium">Who does it, and how hard they think</span>
          <div className="flex flex-wrap gap-2">
            <Picker label="Agent" value={step.agent} options={[...new Set(['', ...agents, step.agent])].map((name) => [name, agentName(name)])} onChange={(agent) => onChange({ agent })} />
            <Picker label="Model" value={step.model} options={options.models.map((name) => [name, modelName(name)])} onChange={(model) => onChange({ model })} />
            <Picker label="Effort" value={step.effort} options={options.efforts.map((name) => [name, EFFORT[name]])} onChange={(effort) => onChange({ effort })} />
          </div>
        </div>
        {before.length > 0 && (
          <div className="flex flex-col gap-3.5 rounded-xl border bg-card px-4 py-3.5">
            <div className="flex items-center gap-3">
              <RepeatIcon aria-hidden className="size-[18px] shrink-0" />
              <div className="min-w-0 flex-1">
                <Label htmlFor={`${id}loop`}>Send it back when there are problems</Label>
                <p className="text-[13px] text-muted-foreground">Claude fixes them, then this step checks again.</p>
              </div>
              <Switch id={`${id}loop`} checked={Boolean(back)} onCheckedChange={(on) => onChange({ back: on ? (before.find((item) => item.id === 'build') ?? before.at(-1)!).id : '' })} />
            </div>
            {back && (
              <div className="flex flex-wrap gap-x-8 gap-y-3.5">
                <div className="flex flex-col gap-1.5">
                  <span className="text-[13px] text-muted-foreground">Go back to</span>
                  <div role="group" aria-label="Go back to" className="flex flex-wrap gap-2">{before.map((item) => <Pick key={item.id} on={item === back} onClick={() => onChange({ back: item.id })}>{item.name}</Pick>)}</div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[13px] text-muted-foreground">Rounds at most</span>
                  <span className="flex flex-wrap items-center gap-3"><Stepper label="Rounds at most" value={step.max} min={2} max={9} onChange={(max) => onChange({ max })} /><span className="text-[13px] text-muted-foreground">Then Claude stops and asks you.</span></span>
                </div>
              </div>
            )}
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}must`}>Command that must pass (if you want one)</Label>
          <Input {...text('must')} maxLength={300} placeholder="For example: npm test" className="bg-card font-mono text-[13px]" autoComplete="off" spellCheck={false} aria-describedby={`${id}mustnote`} />
          <p id={`${id}mustnote`} className="text-[13px] text-muted-foreground">The step is only done when this command works, not just when Claude says so.</p>
        </div>
        <div className="flex flex-wrap gap-2">{children}</div>
      </div>
    </div>
  )
}
