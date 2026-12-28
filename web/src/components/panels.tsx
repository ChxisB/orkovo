// The large parts of the Dashboard and of the Overview of a project: a card with its name, the panel at the top, and the steps of a task.
import type { ComponentProps, ReactNode } from 'react'
import { Quiet } from '@/components/bits'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { Task } from '@/lib/api'
import { statusNow, type Tone } from '@/lib/format'
import { cn } from '@/lib/utils'

type PanelProps = Omit<ComponentProps<'section'>, 'title'> & {
  title?: ReactNode; /** How its numbers are counted. Opens from a small button. */ how?: ReactNode
  /** On the right of the name. */ action?: ReactNode; foot?: ReactNode
}

/** A card with its name inside. */
export function Panel({ title, how, action, foot, className, children, ...props }: PanelProps) {
  return (
    <section className={cn('flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-card text-sm text-card-foreground shadow-xs', className)} {...props}>
      {title && (
        <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3">
          <h2 className="mr-auto text-[15px] font-semibold tracking-tight">{title}</h2>
          {how && (
            <Popover>
              <PopoverTrigger asChild><Quiet size="xs" className="-mr-2 text-xs">How this is counted<span className="sr-only">: {title}</span></Quiet></PopoverTrigger>
              <PopoverContent align="end" aria-label="How this is counted" className="p-3 text-[13px] leading-5">{how}</PopoverContent>
            </Popover>
          )}
          {action}
        </div>
      )}
      {children}
      {foot && <div className="mt-auto border-t px-5 py-3 text-[13px] text-muted-foreground">{foot}</div>}
    </section>
  )
}

/** The large panel at the top: what matters now on the left, and a chart on the right. One above the other when it is narrow. */
export function Hero({ headline, text, actions, children }: { headline: ReactNode; text: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="@container shrink-0 rounded-2xl border bg-data-wash shadow-xs">
      <div className="flex flex-col gap-6 p-6 @2xl:flex-row @2xl:items-center @2xl:gap-10 @4xl:p-8">
        <div className="flex min-w-0 flex-col items-start gap-3 @2xl:flex-1">
          <h2 className="text-3xl font-semibold tracking-tight text-balance">{headline}</h2>
          <div className="text-sm leading-6 text-muted-foreground">{text}</div>
          {actions && <div className="flex flex-wrap gap-2 pt-1">{actions}</div>}
        </div>
        <div className="min-w-0 @2xl:flex-1">{children}</div>
      </div>
    </section>
  )
}

const NOW: Record<Tone, string> = { plain: 'bg-ring', amber: 'bg-tone-amber', blue: 'bg-tone-blue', green: 'bg-tone-green', red: 'bg-tone-red' }

/** One small part for each step of a task. Show `progressText` beside it, as this says nothing to a screen reader. */
export function StepBar({ task, className }: { task: Task; className?: string }) {
  // A task that has not started is in no step, so nothing is filled.
  const at = task.status === 'done' ? task.steps.length : task.steps.findIndex((step) => step.id === task.step)
  const { tone } = statusNow(task)
  return (
    <span aria-hidden className={cn('flex shrink-0 gap-0.5', className)}>
      {task.steps.map((step, index) => <span key={step.id} className={cn('h-1.5 w-4 rounded-full', index < at ? 'bg-foreground' : index === at ? NOW[tone] : 'bg-track')} />)}
    </span>
  )
}
