import { useEffect, useState, type ComponentProps, type ReactNode } from 'react'
import { MinusIcon, PlusIcon, RepeatIcon, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { Task } from '@/lib/api'
import { duration, progressText, roundOf, STATUS, statusOf, stepState, waitedMs, workedMs, type Tone } from '@/lib/format'
import { cn } from '@/lib/utils'

const TONES: Record<Tone, string> = {
  plain: 'bg-card text-foreground',
  amber: 'border-tone-amber-line bg-tone-amber-bg text-tone-amber-fg',
  blue: 'border-tone-blue-line bg-tone-blue-bg text-tone-blue-fg',
  green: 'border-tone-green-line bg-tone-green-bg text-tone-green-fg',
  red: 'border-tone-red-line bg-tone-red-bg text-tone-red-fg',
}
const DOTS: Record<Tone, string> = { plain: 'bg-ring', amber: 'bg-tone-amber', blue: 'bg-tone-blue', green: 'bg-tone-green', red: 'bg-tone-red' }

export function Chip({ tone = 'plain', dot, className, children, ...props }: ComponentProps<'span'> & { tone?: Tone; dot?: boolean }) {
  return (
    <span className={cn('inline-flex h-[22px] shrink-0 items-center gap-1.5 rounded-full border px-2 text-xs font-medium whitespace-nowrap [&_svg]:size-3', TONES[tone], className)} {...props}>
      {dot && <span aria-hidden className={cn('size-[7px] rounded-full', DOTS[tone])} />}
      {children}
    </span>
  )
}
export function StatusChip({ task }: { task: Task }) {
  const { label, tone } = STATUS[statusOf(task)]
  return <Chip tone={tone} dot>{label}</Chip>
}
export function RoundChip({ task, className }: { task: Task; className?: string }) {
  const round = roundOf(task)
  return round && <Chip className={className}><RepeatIcon />Round {round.round} of {round.max}</Chip>
}

export function Section({ title, about, action, foot, className, children, ...props }: Omit<ComponentProps<'section'>, 'title' | 'about'> & { title?: ReactNode; about?: ReactNode; action?: ReactNode; foot?: ReactNode }) {
  return (
    <section className={cn('flex flex-col overflow-hidden rounded-[14px] border bg-card text-sm text-card-foreground', className)} {...props}>
      {title && (
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 pt-[18px] pb-3.5">
          <div className="min-w-0 flex-1 basis-52">
            <h2 className="text-base leading-6 font-medium">{title}</h2>
            {about && <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground">{about}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
      {foot && <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t bg-muted/55 px-5 py-3 text-[13px] text-muted-foreground">{foot}</div>}
    </section>
  )
}
/** The rows of a card, with a line above each. */
export const Rows = ({ className, ...props }: ComponentProps<'div'>) => <div className={cn('lined border-t', className)} {...props} />
export const Row = ({ className, ...props }: ComponentProps<'div'>) => <div className={cn('flex items-center gap-3 px-5 py-3.5', className)} {...props} />
export const Nothing = ({ children }: { children: ReactNode }) => <p className="border-t px-5 py-6 text-sm text-muted-foreground">{children}</p>

/** One line of text in which `words like this` are code. */
export const Ticks = ({ text }: { text: string }) => text.split(/`([^`]+)`/).map((part, at) => (at % 2 ? <code key={at} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.9em]">{part}</code> : part))

export function Tile({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
  return <span aria-hidden className={cn('grid size-9 shrink-0 place-items-center rounded-[10px] bg-muted [&_svg]:size-4', className)}><Icon /></span>
}
/** A setting: what it is, one plain line, and the control on the right. */
export function Setting({ icon, title, about, htmlFor, children }: { icon?: LucideIcon; title: string; about?: ReactNode; htmlFor?: string; children: ReactNode }) {
  return (
    <Row className="flex-wrap py-4">
      {icon && <Tile icon={icon} />}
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
      <Button variant="ghost" size="icon-sm" aria-label="One less" disabled={value <= min} onClick={() => onChange(value - 1)}><MinusIcon /></Button>
      <output className="w-8 text-center text-sm font-medium tabular-nums">{value}</output>
      <Button variant="ghost" size="icon-sm" aria-label="One more" disabled={value >= max} onClick={() => onChange(value + 1)}><PlusIcon /></Button>
    </div>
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

export function PageTabs({ value, tabs, label, onChange }: { value: string; tabs: { id: string; name: string; count?: number }[]; label: string; onChange: (id: string) => void }) {
  return (
    <Tabs value={value} onValueChange={onChange} className="max-w-full">
      <TabsList aria-label={label} className="max-w-full flex-wrap justify-start group-data-horizontal/tabs:h-auto">
        {tabs.map((tab) => (
          <TabsTrigger key={tab.id} value={tab.id} className="h-[29px] flex-none px-3">
            {tab.name}{tab.count !== undefined && <span className="text-xs text-muted-foreground tabular-nums">{tab.count}</span>}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}

/** One bar per step. */
export function Segments({ task, className }: { task: Task; className?: string }) {
  return (
    <div role="img" aria-label={progressText(task)} className={cn('flex gap-1', className)}>
      {task.steps.map((step) => <span key={step.id} className={cn('seg', stepState(task, step))} />)}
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
