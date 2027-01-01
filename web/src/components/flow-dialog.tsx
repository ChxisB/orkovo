// The flow of the work in a pop-up or a panel: the map that the plan drew, and the changed files in the order they were changed.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowRightIcon, XIcon } from 'lucide-react'
import { Added, changesOf, Diff, type DiffFile } from '@/components/code'
import { FlowMap } from '@/components/flow-map'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { request, useRead, type ChangedFile, type ChatItem, type FullTask, type Provider, type Task } from '@/lib/api'
import { folderName } from '@/lib/format'

type Props = { /** The TODOs to choose from. */ tasks: Task[]; /** Where what the chat itself changed is, read again when `stamp` changes. */ own?: string; stamp?: string; /** The AI that the chat is with. */ ownBy?: Provider }

export function FlowDialog({ open, onOpenChange, ...props }: Props & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const opener = useRef<HTMLElement | null>(null)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false} aria-describedby={undefined} className="flex h-[92svh] w-[calc(100vw-2rem)] max-w-[1240px] flex-col gap-0 overflow-hidden p-0 sm:max-w-[1240px]"
        // Radix gives the focus back only to a button of its own that opened it, and this one has none.
        onOpenAutoFocus={() => { opener.current = document.activeElement as HTMLElement }}
        onCloseAutoFocus={(event) => { event.preventDefault(); opener.current?.focus() }}
      >
        <Flow {...props} title={<DialogTitle>Flow</DialogTitle>} close={<DialogClose asChild><Button variant="outline" size="sm" className="ml-auto"><XIcon />Close</Button></DialogClose>} />
      </DialogContent>
    </Dialog>
  )
}

const CHAT = 'chat'
/** `title` and `close` are those of the pop-up. A panel has its own. */
export function Flow({ tasks, own = '', stamp, ownBy, title, close }: Props & { title?: ReactNode; close?: ReactNode }) {
  const [picked, setPicked] = useState('')
  // The server reads the whole chat for this. The page only has the end of a long one.
  const chat = useRead<{ items: ChatItem[] }>(own, stamp)
  const changed = useMemo(() => changesOf(chat.data?.items ?? [], ownBy && [ownBy]), [chat.data, ownBy])
  // Also when it could not be read, so that the reason can be seen.
  const options = [...(changed.length || chat.error ? [{ id: CHAT, name: 'This chat' }] : []), ...tasks.map((task) => ({ id: task.id, name: task.title }))]
  // What is worked on comes first, else the newest TODO.
  const first = (tasks.find((task) => task.status === 'active') ?? tasks.at(-1))?.id ?? CHAT
  const id = options.some((option) => option.id === picked) ? picked : first
  const task = tasks.find((item) => item.id === id)
  return (
    <>
      {(title || options.length > 1 || task) && <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-5 py-3">
        {title}
        {options.length > 1 && (
          <Select value={id} onValueChange={setPicked}>
            <SelectTrigger aria-label="Which TODO" className="h-8 max-w-[min(26rem,100%)] min-w-0 text-[13px]"><span className="min-w-0 truncate"><SelectValue /></span></SelectTrigger>
            <SelectContent>{options.map((option) => <SelectItem key={option.id} value={option.id}>{option.name}</SelectItem>)}</SelectContent>
          </Select>
        )}
        {options.length === 1 && task && <p className="min-w-0 flex-1 basis-40 truncate text-muted-foreground" title={task.title}>{task.title}</p>}
        {close}
      </div>}
      <div className="min-h-0 flex-1 overflow-y-auto outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset" tabIndex={0} role="region" aria-label="Flow of the work">
        {task ? <OfTask key={task.id} task={task} />
          : !own || chat.data ? <Changes files={changed} />
          : chat.error ? <p role="alert" className="p-5 text-tone-red-fg">{chat.error}</p>
          : <Spinner aria-label="Loading" className="mx-auto mt-10 size-5" />}
      </div>
    </>
  )
}

function OfTask({ task }: { task: Task }) {
  const { data: full, error } = useRead<FullTask>(`/tasks/${task.id}`, task.updatedAt)
  const path = task.startedAt && task.kind === 'task' ? `/tasks/${task.id}/changes` : ''
  const changed = useRead<{ files: ChangedFile[] }>(path, task.updatedAt)
  const order = useOrder(task)
  const problem = error || changed.error
  if (!full || (path && !changed.data)) return problem ? <p role="alert" className="p-5 text-tone-red-fg">{problem}</p> : <Spinner aria-label="Loading" className="mx-auto mt-10 size-5" />
  // One that no chat told of, such as after a command, goes to the end.
  const at = (file: string) => (order.includes(file) ? order.indexOf(file) : order.length)
  const files = [...(changed.data?.files ?? [])].sort((a, b) => at(a.path) - at(b.path))
    .map((file) => ({ ...file, note: file.binary ? 'This is not a text file, so there is no code to show.' : 'The content did not change, only the file itself.' }))
  return (
    <>
      {full.map && <FlowMap key={full.updatedAt} map={full.map} files={files} busy={task.status === 'active' ? task.runs.filter((run) => run.status === 'running').map((run) => run.activity) : []} />}
      <Changes files={files} />
    </>
  )
}

/** The files of a task in the order they were changed, as the chats of its steps tell it. Git lists them by name. */
function useOrder({ id, runs, updatedAt }: Task) {
  const [order, setOrder] = useState<string[]>([])
  const started = runs.filter((run) => run.startedAt && !run.childId).map((run) => run.id).join()
  useEffect(() => {
    let current = true
    const read = async () => {
      const made: { at: string; file: string }[] = []
      for (const run of started ? started.split(',') : []) {
        const path = `/tasks/${id}/runs/${run}/chat`
        // The newest part of a chat comes first, then what is before it.
        for (let before: number | undefined; current && before !== 0;) {
          const page: { from?: number; items?: ChatItem[] } = await request('GET', before === undefined ? path : `${path}?before=${before}`)
          for (const item of page.items ?? []) if (item.kind === 'step' && item.change) made.push({ at: item.at, file: item.change.file.replaceAll('\\', '/') })
          before = page.from ?? 0
        }
      }
      if (current) setOrder([...new Set(made.sort((a, b) => a.at.localeCompare(b.at)).map((one) => one.file))])
    }
    // Without them, the files stay in the order of their names.
    read().catch(() => {})
    return () => void (current = false)
  }, [id, started, updatedAt])
  return order
}

/** The changed files one after the other, each a way to its change below. */
function Changes({ files }: { files: DiffFile[] }) {
  const box = useRef<HTMLDivElement>(null)
  const toChange = (at: number) => {
    const row = box.current!.querySelectorAll<HTMLButtonElement>('[data-file]')[at]
    if (row.getAttribute('aria-expanded') === 'false') row.click()
    row.focus({ preventScroll: true })
    row.scrollIntoView({ block: 'start' })
  }
  if (!files.length) return <p className="border-t px-5 py-6 text-sm text-muted-foreground first:border-t-0">Nothing changed yet.</p>
  return (
    <div ref={box} className="border-t first:border-t-0">
      <ol aria-label="Changed files, in the order they were changed" className="flex flex-wrap items-center gap-x-1.5 gap-y-2 px-5 py-3">
        {files.map((file, at) => (
          <li key={file.path} className="flex max-w-full items-center gap-1.5">
            {at > 0 && <ArrowRightIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />}
            <button type="button" title={file.path} onClick={() => toChange(at)} className="flex min-h-8 min-w-0 items-center gap-2 rounded-[9px] border bg-card px-2.5 text-[13px] outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
              <span className="text-muted-foreground tabular-nums">{at + 1}</span><span className="truncate font-mono">{folderName(file.path)}</span><Added added={file.added} removed={file.removed} />
            </button>
          </li>
        ))}
      </ol>
      <div className="border-t pt-1"><Diff files={files} /></div>
    </div>
  )
}
