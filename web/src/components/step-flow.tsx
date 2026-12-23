import type { ReactNode } from 'react'
import { CheckIcon, RepeatIcon } from 'lucide-react'
import type { Step } from '@/lib/api'
import { stepIcon, type StepState } from '@/lib/format'
import { cn } from '@/lib/utils'

/** A step only sends work back to a step that comes before it. */
export const loopTarget = (steps: Step[], step: Step) => steps.slice(0, steps.indexOf(step)).find((item) => item.id === step.back)

/** The steps in a row, with the ways back drawn as brackets above them. */
export function StepFlow({ steps, state, loop, children }: { steps: Step[]; state?: (step: Step) => StepState; loop: (step: Step) => { text: string; on?: boolean }; children: (step: Step) => ReactNode }) {
  const loops = steps
    .map((step, to) => ({ step, from: steps.findIndex((item) => item === loopTarget(steps, step)), to }))
    .filter(({ from }) => from >= 0)
    .sort((a, b) => a.to - a.from - (b.to - b.from))
  return (
    <div className="@container">
      <div className="flow" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))`, gridTemplateRows: `${loops.length ? `repeat(${loops.length}, 30px) ` : ''}auto` }}>
        {loops.map(({ step, from, to }, index) => {
          const { text, on } = loop(step)
          return <div key={step.id} className={cn('loop', on && 'on')} style={{ gridColumn: `${from + 1} / ${to + 1}`, gridRow: `${loops.length - index} / ${loops.length + 1}` }}><span><RepeatIcon aria-hidden className="size-3" />{text}</span></div>
        })}
        {steps.map((step, at) => {
          const Icon = stepIcon(step.kind)
          const now = state?.(step) ?? 'later'
          return (
            <div key={step.id} className="flex min-w-0 flex-col gap-2" style={{ gridColumn: at + 1, gridRow: loops.length + 1 }}>
              <span className="flex items-center gap-3">
                <span className={cn('step-dot', now)}>{now === 'done' ? <CheckIcon aria-label="Done" className="size-4" /> : <Icon aria-hidden className="size-4" />}</span>
                {at < steps.length - 1 && <span className={cn('step-line', now === 'done' && 'done')} />}
              </span>
              <div className="min-w-0">{children(step)}</div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
