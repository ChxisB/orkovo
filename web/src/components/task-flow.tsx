import type { CSSProperties } from 'react'
import { RepeatIcon } from 'lucide-react'
import { useClock } from '@/components/bits'
import { loopTarget } from '@/components/step-flow'
import { columnsOf, type Column } from '@/components/task-board'
import { TaskLink } from '@/components/task-list'
import type { Project, Step, Task } from '@/lib/api'
import { activityOf, ago, plural, questionsOf, roundOf, statusOf, type Status } from '@/lib/format'
import { cn } from '@/lib/utils'

const SHOWN = 4
/** What matters most about the tasks in a step decides its colour. */
function look({ id, tasks }: Column): { tone: '' | 'answer' | 'failed' | 'now'; text: string } {
  const count = (...which: Status[]) => tasks.filter((task) => which.includes(statusOf(task))).length
  const you = count('answer'), failed = count('failed'), working = count('working')
  if (you) return { tone: 'answer', text: `${you} ${you === 1 ? 'needs' : 'need'} you` }
  if (failed) return { tone: 'failed', text: `${failed} ${failed === 1 ? 'needs' : 'need'} a look` }
  if (working) return { tone: 'now', text: `${working} working` }
  return { tone: '', text: tasks.length ? plural(tasks.length, 'task') : id === 'done' ? 'Nothing yet' : 'No tasks' }
}

/** The factory as a flow: every step is a box with the number of tasks in it, and the tasks hang under it. */
export function TaskFlow({ project, tasks, onOpen, onStep }: { project: Project; tasks: Task[]; onOpen: (id: string) => void; onStep: (id: string) => void }) {
  useClock(tasks.some((task) => task.status === 'active'))
  const columns = columnsOf(project, tasks)
  const { steps } = project.factory
  const at = (step?: Step) => columns.findIndex((column) => column.step === step)
  const loops = steps
    .flatMap((step) => { const target = loopTarget(steps, step); return target ? [{ step, from: at(target), to: at(step) }] : [] })
    .sort((a, b) => a.to - a.from - (b.to - b.from))
  return (
    <section data-fill aria-label="Tasks as a flow" tabIndex={0} className="canvas side-scroll @container min-h-0 flex-1 overflow-auto rounded-2xl border outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      <div className="nodes" style={{ '--count': columns.length, gridTemplateRows: `${loops.length ? `repeat(${loops.length}, 34px) ` : ''}auto auto` } as CSSProperties}>
        {loops.map(({ step, from, to }, index) => {
          const on = tasks.some((task) => roundOf(task)?.step.id === step.id)
          return <div key={step.id} className={cn('loop node-loop', on && 'on')} style={{ gridColumn: `${from + 1} / ${to + 1}`, gridRow: `${loops.length - index} / ${loops.length + 1}` }}><span><RepeatIcon aria-hidden className="size-3" />up to {plural(step.max, 'round')}</span></div>
        })}
        {columns.map((column, index) => {
          const { tone, text } = look(column)
          const Icon = column.icon
          const shown = column.id === 'done' ? column.tasks.slice(0, 2) : column.tasks.slice(0, SHOWN)
          return (
            <div key={column.id} className="contents">
              <button type="button" onClick={() => onStep(column.id)} aria-label={`${column.name}, ${text}`} className={cn('node', tone)} style={{ gridColumn: index + 1, gridRow: loops.length + 1 }}>
                <span aria-hidden className="node-icon"><Icon className="size-[18px]" /></span>
                <span className="min-w-0 flex-1"><span className="block truncate text-[15px] leading-5 font-semibold">{column.name}</span><span className="node-text block truncate text-xs leading-[18px]">{text}</span></span>
                {column.tasks.length > 0 && <span className="node-count">{column.tasks.length}</span>}
                {index < columns.length - 1 && <span aria-hidden className={cn('node-line', columns[index + 1].tasks.some((task) => statusOf(task) === 'working') && 'on')} />}
              </button>
              {column.tasks.length > 0 && (
                <ul className="node-tasks" aria-label={`Tasks in ${column.name}`} style={{ gridColumn: index + 1, gridRow: loops.length + 2 }}>
                  {shown.map((task) => <Hanging key={task.id} task={task} onOpen={onOpen} />)}
                  {column.tasks.length > shown.length && <li><button type="button" onClick={() => onStep(column.id)} className="node-task w-full text-left text-[13px] text-muted-foreground hover:text-foreground">{column.tasks.length - shown.length} more</button></li>}
                </ul>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

function Hanging({ task, onOpen }: { task: Task; onOpen: (id: string) => void }) {
  const status = statusOf(task)
  const text = status === 'answer' ? questionsOf(task)[0].question!.text : status === 'failed' ? 'Needs a look' : status === 'working' ? activityOf(task) || 'Working' : status === 'held' ? 'Waiting its turn' : status === 'stopped' ? 'Stopped' : status === 'done' ? ago(task.doneAt) : ''
  return (
    <li className={cn('node-task relative', status)}>
      <TaskLink task={task} onOpen={onOpen} className="line-clamp-2 text-[13px] leading-[18px] font-medium" />
      {text && <span className="node-text mt-0.5 line-clamp-2 text-xs leading-4 wrap-anywhere">{text}</span>}
    </li>
  )
}
