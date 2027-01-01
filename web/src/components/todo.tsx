// The TODO of a task in a pop-up: its plan and its mini tasks, with what is done crossed off.
import { useRef, useState, type RefObject } from 'react'
import { ArrowUpRightIcon, ChevronRightIcon, FileTextIcon, WorkflowIcon, XIcon } from 'lucide-react'
import { StateWord, Word } from '@/components/bits'
import { BoxCount, BoxList, Mark, Progress } from '@/components/checklist'
import { FlowDialog } from '@/components/flow-dialog'
import { Markdown } from '@/components/markdown'
import { Ref } from '@/components/ref'
import { Main } from '@/components/task-extras'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useRead, useStore, type Task, type Todo } from '@/lib/api'
import { PART } from '@/lib/format'
import { cn } from '@/lib/utils'

/** How many of the mini tasks are done, with a thin bar. Nothing for a task without any. */
function Count({ task }: { task: Task }) {
  const list = task.checklist ?? []
  if (!list.length) return null
  const done = list.filter((item) => item.state === 'done').length
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-track"><span className="block h-full rounded-full bg-tone-green" style={{ width: `${(done / list.length) * 100}%` }} /></span>
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{done} of {list.length}<span className="sr-only"> done</span></span>
    </span>
  )
}

/** `task` stays while the pop-up closes, so it does not empty on the way. */
export function TodoDialog({ task, open, onOpenChange, back }: {
  task?: Task; open: boolean; onOpenChange: (open: boolean) => void
  /** Gets the focus when it closes, where what opened it is gone. */ back?: RefObject<HTMLElement | null>
}) {
  const opener = useRef<HTMLElement | null>(null)
  return (
    <Dialog open={open && Boolean(task)} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false} className="flex max-h-[88svh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
        // Radix gives the focus back only to a button of its own that opened it, and this one has none.
        onOpenAutoFocus={() => { opener.current = document.activeElement as HTMLElement }}
        onCloseAutoFocus={(event) => { event.preventDefault(); (opener.current?.isConnected ? opener.current : back?.current)?.focus() }}
      >
        {task && <Body key={task.id} task={task} close={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

function Body({ task, close }: { task: Task; close: () => void }) {
  const { send } = useStore()
  const { data, error } = useRead<Todo>(`/tasks/${task.id}/todo`, task.updatedAt)
  const [flow, setFlow] = useState(false)
  const [shown, setShown] = useState('') // the file of the mini task whose text is open
  const openFile = (file: string) => send('POST', `/tasks/${task.id}/todo/open`, { file })
  const planned = !task.steps.length || task.steps.some((step) => step.kind === 'plan')
  return (
    <>
      <div className="flex flex-col gap-2.5 border-b px-5 pt-4 pb-3">
        <div className="flex items-start gap-3">
          <DialogTitle className="min-w-0 flex-1 leading-6 wrap-anywhere">{task.title}</DialogTitle>
          <DialogClose asChild><Button variant="ghost" size="icon-sm" aria-label="Close" title="Close" className="-mt-1 -mr-2 rounded-[9px] text-muted-foreground"><XIcon /></Button></DialogClose>
        </div>
        <DialogDescription className="sr-only">The plan of this TODO and its mini tasks.</DialogDescription>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1"><Ref value={task.ref} className="-mx-1" /><StateWord task={task} /><Progress task={task} /></div>
        <Count task={task} />
        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="outline" size="sm" aria-haspopup="dialog" onClick={() => setFlow(true)}><WorkflowIcon />See the flow</Button>
          {data?.file && <Button variant="outline" size="sm" onClick={() => openFile(data.file)}><FileTextIcon />Open the file</Button>}
          <Button asChild variant="outline" size="sm"><a href={`#/tasks/${task.id}`} onClick={close}><ArrowUpRightIcon />Open the work</a></Button>
          <span className="ml-auto flex items-center gap-1.5"><Main task={task} /></span>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pt-3 pb-5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset" tabIndex={0} role="region" aria-label="Plan and mini tasks">
        {error && <p role="alert" className="text-tone-red-fg">{error}</p>}
        {data && (data.plan
          ? <Markdown text={data.plan} />
          : <p className="text-muted-foreground">{task.status === 'active' && planned ? 'The plan is being written.' : task.status === 'upcoming' && planned ? 'There is no plan yet. It is written after you start.' : 'There is no plan for this one.'}</p>)}
        {data && data.items.length > 0 && (
          <section aria-label="Mini tasks" className="flex shrink-0 flex-col gap-1.5">
            <h3 className="font-medium">Mini tasks</h3>
            <ul className="lined overflow-hidden rounded-xl border">
              {data.items.map((item) => {
                // The list of the store moves as the work does, so it says how far each one is.
                const state = task.checklist?.find((part) => part.title === item.title)?.state ?? item.state
                const on = shown === item.file
                return (
                  <li key={item.file}>
                    <button type="button" aria-expanded={on} onClick={() => setShown(on ? '' : item.file)} className="flex w-full items-start gap-2.5 px-3 py-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset">
                      <Mark state={state} />
                      <span className={cn('min-w-0 flex-1 wrap-anywhere', state === 'done' && 'text-muted-foreground line-through')}>{item.title}</span>
                      {!['todo', 'done'].includes(state) && <Word tone={PART[state].tone} className="mt-0.5">{PART[state].label}</Word>}
                      <BoxCount checks={item.checks} />
                      <ChevronRightIcon aria-hidden className={cn('mt-1 size-3.5 shrink-0 text-muted-foreground transition-transform', on && 'rotate-90')} />
                    </button>
                    {on && (
                      <div className="flex flex-col items-start gap-2 pr-3 pb-3 pl-9.5">
                        {item.details ? <Markdown text={item.details} /> : <p className="text-muted-foreground">Nothing more is said about this one.</p>}
                        <BoxList checks={item.checks} />
                        <Button variant="ghost" size="sm" className="-ml-2.5 text-muted-foreground" onClick={() => openFile(item.file)}><FileTextIcon />Open its file</Button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        )}
      </div>
      <FlowDialog open={flow} onOpenChange={setFlow} tasks={[task]} />
    </>
  )
}
