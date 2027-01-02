import { useEffect, useState, type ComponentProps, type ReactNode } from 'react'
import { ChevronRightIcon, MinusIcon, PlusIcon, Undo2Icon, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Task } from '@/lib/api'
import { duration, statusNow, waitedMs, workedMs, type Tone } from '@/lib/format'
import { peek } from '@/lib/peek'
import { cn } from '@/lib/utils'

const TONES: Record<Tone, string> = {
  plain: 'bg-card text-foreground',
  amber: 'border-tone-amber-line bg-tone-amber-bg text-tone-amber-fg',
  blue: 'border-tone-blue-line bg-tone-blue-bg text-tone-blue-fg',
  green: 'border-tone-green-line bg-tone-green-bg text-tone-green-fg',
  red: 'border-tone-red-line bg-tone-red-bg text-tone-red-fg',
}
const DOTS: Record<Tone, string> = { plain: 'bg-ring', amber: 'bg-tone-amber', blue: 'bg-tone-blue', green: 'bg-tone-green', red: 'bg-tone-red' }

/** `dot="live"`: someone works on it at this moment. */
export function Chip({ tone = 'plain', dot, className, children, ...props }: ComponentProps<'span'> & { tone?: Tone; dot?: boolean | 'live' }) {
  return (
    <span className={cn('inline-flex h-[22px] shrink-0 items-center gap-1.5 rounded-full border px-2 text-xs font-medium whitespace-nowrap [&_svg]:size-3', TONES[tone], className)} {...props}>
      {dot && <span aria-hidden className={cn('size-[7px] rounded-full', DOTS[tone], dot === 'live' && 'motion-safe:animate-live')} />}
      {children}
    </span>
  )
}
const WORDS: Record<Tone, string> = { plain: 'text-muted-foreground', amber: 'text-tone-amber-fg', blue: 'text-tone-blue-fg', green: 'text-tone-green-fg', red: 'text-tone-red-fg' }
/** How something is doing, in one or two coloured words. `live`: someone works on it at this moment. */
export function Word({ tone = 'plain', live, className, children }: { tone?: Tone; live?: boolean; className?: string; children: ReactNode }) {
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1.5 text-xs font-medium whitespace-nowrap', WORDS[tone], className)}>
      {live && <span aria-hidden className={cn('size-1.5 rounded-full motion-safe:animate-live', DOTS[tone])} />}
      {children}
    </span>
  )
}
export function StateWord({ task }: { task: Task }) {
  const { label, tone } = statusNow(task)
  return <Word tone={tone} live={tone === 'blue'}>{label}</Word>
}
/** One quiet line that opens to show more. */
export function Fold({ name, info, start = false, className, children }: { name: ReactNode; info?: ReactNode; start?: boolean; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(start)
  return (
    <div className={className}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="group -mx-1.5 flex min-h-7 max-w-full items-center gap-1.5 rounded-md px-1.5 text-left text-[13px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
        <ChevronRightIcon aria-hidden className={cn('size-3.5 shrink-0 transition-transform', open && 'rotate-90')} />
        {/* A long name is cut short, so that what stands after it, such as a time, stays whole. */}
        <span title={typeof name === 'string' ? name : undefined} className="min-w-0 truncate font-medium text-foreground">{name}</span>
        {info && <span className="shrink-0">{info}</span>}
      </button>
      {open && children}
    </div>
  )
}
/** A small heading above a few lines. */
export const SmallHead = ({ className, children, action }: { className?: string; children: ReactNode; action?: ReactNode }) => (
  <div className={cn('flex min-h-8 items-center justify-between gap-3 text-[13px] text-muted-foreground', className)}><h2 className="flex items-center gap-1.5 font-medium">{children}</h2>{action}</div>
)
/** One line of a quiet list, a bit wider than the text around it when the mouse is on it. */
export const LineRow = ({ className, ...props }: ComponentProps<'div'>) => <div className={cn('group relative -mx-2.5 flex min-h-11 items-center gap-3 rounded-[10px] px-2.5 text-sm hover:bg-muted/60', className)} {...props} />
/** A button that is only words until you point at it. */
export const Quiet = ({ className, ...props }: ComponentProps<typeof Button>) => <Button variant="ghost" size="sm" className={cn('px-2.5 text-[13px] font-normal text-muted-foreground hover:text-foreground', className)} {...props} />

/** Some lines in a frame, with their name above it. */
export function Section({ title, about, action, foot, className, children, ...props }: Omit<ComponentProps<'section'>, 'title' | 'about'> & { title?: ReactNode; about?: ReactNode; action?: ReactNode; foot?: ReactNode }) {
  return (
    <section className={cn('flex min-w-0 flex-col gap-3 text-sm', className)} {...props}>
      {title && (
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 px-1">
          <div className="min-w-0 flex-1 basis-52">
            <h2 className="font-medium">{title}</h2>
            {about && <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground">{about}</p>}
          </div>
          {action}
        </div>
      )}
      <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card text-card-foreground *:first:border-t-0">
        {children}
        {foot && <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t px-5 py-3 text-[13px] text-muted-foreground">{foot}</div>}
      </div>
    </section>
  )
}
/** The rows of a card, with a line above each. */
export const Rows = ({ className, ...props }: ComponentProps<'div'>) => <div className={cn('lined border-t', className)} {...props} />
export const Row = ({ className, ...props }: ComponentProps<'div'>) => <div className={cn('flex items-center gap-3 px-5 py-3.5', className)} {...props} />
/** One line of a flat list, with a line above it. */
export const Ruled = ({ children }: { children: ReactNode }) => <div className="relative flex min-h-10 items-center gap-3 border-t text-sm hover:bg-muted/60">{children}</div>

/** A task on such a line. The name opens it, wherever you click in the row. */
export function TaskLine({ task, about, children }: { task: Task; about: string; children: ReactNode }) {
  return (
    <Ruled>
      <a href={`#/tasks/${task.id}`} onClick={peek(task.id)} title={task.title} className="min-w-0 truncate outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/50">{task.title}</a>
      <span className="shrink-0 text-[13px] text-muted-foreground">{about}</span><span className="ml-auto flex shrink-0">{children}</span>
    </Ruled>
  )
}
export const Nothing = ({ children }: { children: ReactNode }) => <p className="border-t px-5 py-6 text-sm text-muted-foreground">{children}</p>

/** One line of text in which `words like this` are code. */
export const Ticks = ({ text }: { text: string }) => text.split(/`([^`]+)`/).map((part, at) => (at % 2 ? <code key={at} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.9em]">{part}</code> : part))

export function Tile({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
  return <span aria-hidden className={cn('grid size-9 shrink-0 place-items-center rounded-[10px] bg-muted [&_svg]:size-4', className)}><Icon /></span>
}
/** A setting: what it is, one plain line, and the control on the right. */
export function Setting({ title, about, htmlFor, children }: { title: string; about?: ReactNode; htmlFor?: string; children: ReactNode }) {
  return (
    <Row className="flex-wrap py-4">
      <div className="min-w-0 flex-1 basis-56">
        <label htmlFor={htmlFor} className="font-medium">{title}</label>
        {about && <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground">{about}</p>}
      </div>
      {children}
    </Row>
  )
}
export const Label = ({ className, ...props }: ComponentProps<'label'>) => <label className={cn('text-[13px] font-medium', className)} {...props} />

export function Stepper({ value, min, max, label, onChange }: { value: number; min: number; max: number; label: string; onChange: (value: number) => void }) {
  return (
    <div role="group" aria-label={label} className="flex items-center rounded-lg border border-input">
      {/* In a form, a button without a type would send it. */}
      <Button type="button" variant="ghost" size="icon-sm" aria-label="One less" disabled={value <= min} onClick={() => onChange(value - 1)}><MinusIcon /></Button>
      <output className="w-8 text-center text-sm font-medium tabular-nums">{value}</output>
      <Button type="button" variant="ghost" size="icon-sm" aria-label="One more" disabled={value >= max} onClick={() => onChange(value + 1)}><PlusIcon /></Button>
    </div>
  )
}
/** How many agents work at once: a number of its own, or else the one of its plan or project, which is then shown. */
export function AgentsAtOnce({ value, follows, from, unset = `Same as the ${from}`, onChange }: { value?: number; follows: number; from: 'plan' | 'project'; unset?: string; /** null: follow the plan or project again. */ onChange: (value: number | null) => void }) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Stepper label="Agents at once" value={value ?? follows} min={1} max={20} onChange={onChange} />
      {value === undefined
        ? <span className="text-[13px] font-normal text-muted-foreground">{unset}</span>
        : <Quiet type="button" onClick={() => onChange(null)}><Undo2Icon />Use the {from} setting ({follows})</Quiet>}
    </span>
  )
}
/** Pick one of a few, all in view. */
export function Choice<T extends string>({ value, options, label, onChange }: { value: T; options: [T, ReactNode][]; label: string; onChange: (value: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map(([id, name]) => <Pick key={id} on={id === value} onClick={() => onChange(id)}>{name}</Pick>)}
    </div>
  )
}
export function Pick({ on, className, ...props }: ComponentProps<typeof Button> & { on: boolean }) {
  return <Button type="button" variant="outline" size="sm" aria-pressed={on} className={cn('h-auto min-h-8 max-w-full py-1 text-left whitespace-normal', on && 'border-foreground bg-foreground text-background hover:bg-foreground/90 hover:text-background dark:bg-foreground dark:hover:bg-foreground/90', className)} {...props} />
}

/** One of a few views. Only words, and the one you see is lit. */
export const Tab = ({ on, className, ...props }: ComponentProps<'button'> & { on: boolean }) => (
  <button type="button" aria-pressed={on} className={cn('min-h-8 rounded-[9px] px-2.5 text-[13px] font-medium whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:bg-muted aria-pressed:text-foreground', className)} {...props} />
)
export function PageTabs({ value, tabs, label, onChange }: { value: string; tabs: { id: string; name: string; count?: number }[]; label: string; onChange: (id: string) => void }) {
  return (
    <div role="group" aria-label={label} className="flex max-w-full flex-wrap gap-0.5">
      {tabs.map(({ id, name, count }) => <Tab key={id} on={id === value} onClick={() => onChange(id)}>{name}{count !== undefined && <span className="ml-1.5 font-normal text-muted-foreground tabular-nums">{count}</span>}</Tab>)}
    </div>
  )
}

/** Times that go on counting while Claude works. */
export function useClock(on = true) {
  const [, tick] = useState(0)
  useEffect(() => {
    if (!on) return
    const timer = setInterval(() => tick((count) => count + 1), 20_000)
    return () => clearInterval(timer)
  }, [on])
}
export const Worked = ({ task }: { task: Task }) => {
  const waited = waitedMs(task.runs)
  return <>Worked {duration(workedMs(task.runs))}{waited >= 30_000 && `, waited for you ${duration(waited)}`}</>
}
