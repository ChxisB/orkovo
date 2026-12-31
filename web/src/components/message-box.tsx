import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode, type ComponentProps } from 'react'
import { ArrowUpIcon, FileTextIcon, FolderIcon, ImageIcon, MicIcon, PlusIcon, XIcon } from 'lucide-react'
import { toast } from 'sonner'
import { MOST_BYTES, toBase64 } from '@/components/drop-files'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Sort, Viewer, type Shown } from '@/components/viewer'
import { go, request, useRead, type Permissions, type Provider, type Task, type Work } from '@/lib/api'
import { useDictation } from '@/lib/dictation'
import { asksForTasks, asksForWork, guessWork, PERMISSIONS, titleOf } from '@/lib/format'
import { drafts } from '@/lib/kept'
import { cn } from '@/lib/utils'

// shortcut: attached files are kept only while the page is open, use IndexedDB when they must survive a restart
/** The files that wait in each box. */
const attached = new Map<string, File[]>()
/** Whether the box with this id holds words or files that were not sent. */
export const holds = (id: string) => Boolean(drafts.get(id) || attached.get(id)?.length)
/** Says so, on what leads to the box. */
export const Unsent = ({ id, className }: { id: string; className?: string }) => holds(id) && <span className={cn('text-xs font-normal text-muted-foreground', className)}>Draft</span>
/** Normal answers straight away and changes nothing. The Factory plans, asks, builds and checks. Test tries the app and changes nothing. */
export type Mode = 'normal' | 'factory' | 'test'
/** `auto` says that the wording picked the Factory, and `stay` that the person picked Normal by hand. */
export type Message = { text: string; files: { name: string; data: string }[]; mode?: Mode; auto?: boolean; stay?: boolean }
const MODES = {
  normal: ['Normal', 'Normal answers straight away. It reads the project, other folders and the web, and changes nothing.'],
  factory: ['Factory', 'Factory plans, asks you, then builds and checks.'],
  test: ['Test', 'Test opens your app or site and tries it as a person would. It changes no code.'],
}
// Tab goes through them in this order.
const ORDER = Object.keys(MODES) as Mode[]
const lastMode = () => ORDER.find((mode) => mode === localStorage.getItem('orkovo-mode')) ?? 'normal'

/** The first message of something new: a chat, which splits the work into tasks, or a test. `at` is the address the new chat opens under. */
export async function begin({ mode, auto, stay, ...message }: Message, { project, provider, work, permissions, send, at = '/chats' }: { project: string; provider?: Provider; work?: Work; /** Only when the person picked it. */ permissions?: Permissions; send: <T>(method: string, path: string, body: object) => Promise<T | undefined>; at?: string }) {
  if (mode !== 'test') {
    // Always a Normal chat, as any other mode may change files. `stay` is only set where Normal was picked, so never in the Factory.
    const { id } = await request<{ id: string }>('POST', '/chats', { ...message, project, provider, permissions, mode: 'normal', stay, auto, byHand: mode === 'factory' && !auto, work: work ?? guessWork(message.text) })
    return go(`${at}/${id}`)
  }
  const task = await send<Task>('POST', '/tasks', { projectId: project, ...titleOf(message.text || message.files[0].name), files: message.files, tryOut: true, start: true })
  if (!task) return false
  go(`/tasks/${task.id}`)
}

// The address a waiting file has on this page, to show it before it is sent.
const addresses = new Map<File, string>()
const addressOf = (file: File) => addresses.get(file) ?? addresses.set(file, URL.createObjectURL(file)).get(file)!
const forget = (file: File) => {
  const address = addresses.get(file)
  if (address) URL.revokeObjectURL(address)
  addresses.delete(file)
}
const isPicture = (file: File) => /\.(png|jpe?g|gif|webp)$/i.test(file.name)
const sizeOf = ({ size }: File) => (size < 1e6 ? `${Math.max(1, Math.round(size / 1e3))} KB` : `${(size / 1e6).toFixed(1)} MB`)

/** The box to write in: on Home, in a task and in a chat. Enter sends. `left` and `right` hold the choices for this message. With a `project`, one of its files can be named.
 *  With `modes`, the message goes to Normal, to the Factory or to a test, Tab switches, and `modes` holds the choices that only one of them has.
 *  It starts on the mode chosen last, unless `start` says where this box starts.
 *  `off` says why nothing can be written now. What was typed is kept for later.
 *  `foot` is a line along the bottom, inside the frame. A button in it needs `type="button"`, or it sends the message. */
export function MessageBox({ id, label, placeholder, hint, left, right, modes, start, project, foot, off, focus = true, onSend }: { id: string; label: string; placeholder: string; hint?: ReactNode; left?: ReactNode; right?: ReactNode; modes?: Partial<Record<Mode, ReactNode>>; start?: Mode; project?: { id: string; name: string }; foot?: ReactNode; off?: string; focus?: boolean; /** Gives false when it was not sent, so the text stays. */ onSend: (message: Message) => Promise<unknown> }) {
  const [text, setText] = useState(() => drafts.get(id))
  const [chosen, setChosen] = useState<Mode>(() => start ?? lastMode())
  const [picked, setPicked] = useState<Mode>() // by hand, for this message
  const leaving = useRef(false)
  // Only Normal moves to Factory by the wording: what to try in a test often reads like work, such as "make a booking".
  // A wish to add tasks goes to Normal, which can add several.
  const several = chosen !== 'test' && asksForTasks(text)
  const mode = picked ?? (several ? 'normal' : chosen === 'normal' && asksForWork(text) ? 'factory' : chosen)
  const auto = mode === 'factory' && !picked && chosen === 'normal'
  const moved = auto ? 'Switched to Factory because you asked for work. Press Tab to change it.' : !picked && several && chosen !== 'normal' ? 'Switched to Normal, which can add several tasks from this. Press Tab to change it.' : ''
  const swap = () => {
    const next = ORDER[(ORDER.indexOf(mode) + 1) % ORDER.length]
    // On an empty box this chooses where to start, and the wording still counts. With words there, it overrules them.
    setPicked(text || next !== (start ?? next) ? next : undefined)
    if (start) return
    setChosen(next)
    localStorage.setItem('orkovo-mode', next)
  }
  const [files, setFiles] = useState<File[]>(() => attached.get(id) ?? [])
  const [busy, setBusy] = useState(false)
  const [shown, setShown] = useState<Shown | null>(null)
  const [naming, setNaming] = useState(false)
  const pictures = useRef<HTMLInputElement>(null), documents = useRef<HTMLInputElement>(null), before = useRef('')
  const box = useRef<HTMLTextAreaElement>(null)
  // A draft that comes back carries on where it ended, not at its start. Only in a box that has the cursor already,
  // because Safari moves it to any box whose cursor is set.
  useEffect(() => {
    const field = box.current!
    if (document.activeElement === field) field.setSelectionRange(field.value.length, field.value.length)
  }, [])
  const empty = !text.trim() && !files.length
  const type = (next: string) => {
    setText(next)
    drafts.set(id, next)
    if (!next) setPicked(undefined)
  }
  // Kept beside the page too, so they are still in the box after you were elsewhere.
  const hold = (next: File[]) => {
    attached.set(id, next)
    setFiles(next)
  }
  const add = (more: File[]) => {
    const all = [...files, ...more].slice(0, 10)
    if (all.reduce((sum, { size }) => sum + size, 0) > MOST_BYTES) toast.error('These files are too big together. Choose less than 10 MB.')
    else hold(all)
  }
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    add([...(event.target.files ?? [])])
    event.target.value = ''
  }
  const voice = useDictation((words) => type([before.current, words].filter(Boolean).join(' ')))
  const show = (at: number, from: HTMLElement) => setShown({ at, from, things: files.map((file) => ({ kind: isPicture(file) ? 'picture' : 'document', address: addressOf(file), name: file.name, file })) })
  const send = async (event?: FormEvent) => {
    event?.preventDefault()
    if (empty || busy || off) return
    voice.drop()
    setBusy(true)
    try {
      const sent = await onSend({ text: text.trim(), files: await Promise.all(files.map(async (file) => ({ name: file.name, data: await toBase64(file) }))), ...(modes && { mode, auto, stay: picked === 'normal' }) })
      if (sent !== false) {
        type('')
        files.forEach(forget)
        hold([])
      }
    } catch (error) {
      toast.error((error as Error).message)
    }
    setBusy(false)
  }
  return (
    <form onSubmit={send}>
      <div className={cn('rounded-[14px] border border-control bg-card shadow-xs focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50', off && 'border-border bg-muted shadow-none')}>
        {files.length > 0 && (
          <ul aria-label="To send" className="flex flex-wrap gap-2.5 px-3.5 pt-3.5">
            {files.map((file, at) => (
              <li key={addressOf(file)} className="relative">
                <button type="button" aria-label={`Show ${file.name}`} title={file.name} onClick={(event) => show(at, event.currentTarget)} className={cn('block h-[78px] cursor-zoom-in overflow-hidden rounded-xl border bg-muted outline-none hover:border-control focus-visible:ring-3 focus-visible:ring-ring/50', isPicture(file) ? 'w-[104px]' : 'flex w-48 items-center gap-2.5 bg-card p-2.5 text-left')}>
                  {isPicture(file)
                    ? <img src={addressOf(file)} alt="" className="size-full object-cover object-top" />
                    : <><Sort name={file.name} /><span className="min-w-0 text-[13px] leading-5"><span className="block truncate font-medium">{file.name}</span><span className="text-muted-foreground">{sizeOf(file)}</span></span></>}
                </button>
                <button type="button" aria-label={`Remove ${file.name}`} onClick={() => { forget(file); hold(files.filter((other) => other !== file)) }} className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full border bg-card shadow-xs outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"><XIcon aria-hidden className="size-3" /></button>
              </li>
            ))}
          </ul>
        )}
        <textarea
          ref={box} aria-label={label} autoFocus={focus} rows={2} value={off ? '' : text} placeholder={off ?? (voice.listening ? 'Speak now' : modes && mode === 'test' ? 'Say what to try, for example: sign up and book a time' : placeholder)} readOnly={voice.listening || Boolean(off)}
          onChange={(event) => type(event.target.value)}
          onPaste={(event) => { if (!off && event.clipboardData.files.length) { event.preventDefault(); add([...event.clipboardData.files]) } }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send() }
            // Tab switches the mode. After Escape it moves on, as it does everywhere else.
            else if (modes && event.key === 'Tab' && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey && !leaving.current) { event.preventDefault(); swap() }
            leaving.current = event.key === 'Escape'
          }}
          className="block field-sizing-content max-h-60 min-h-[66px] w-full resize-none bg-transparent px-4 pt-3.5 pb-1 text-sm leading-6 outline-none placeholder:text-muted-foreground"
        />
        <div className="flex items-center justify-between gap-2 px-2 pt-1 pb-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1">
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon-sm" title="Add something" aria-label="Add something" disabled={Boolean(off)} className="rounded-[9px] text-muted-foreground"><PlusIcon /></Button></DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="start" className="w-auto min-w-48">
                <DropdownMenuItem onSelect={() => pictures.current?.click()}><ImageIcon />Pictures</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => documents.current?.click()}><FileTextIcon />Documents</DropdownMenuItem>
                {project && <DropdownMenuItem onSelect={() => setNaming(true)}><FolderIcon />A file from {project.name}</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
            <input ref={pictures} type="file" multiple accept="image/*" className="hidden" onChange={pick} />
            <input ref={documents} type="file" multiple className="hidden" onChange={pick} />
            {voice.listening ? (
              <span className="flex items-center gap-2 px-1.5 text-[13px]">
                <span aria-hidden className="flex h-3.5 items-center gap-0.5">{[0, 150, 300, 450].map((ms) => <span key={ms} style={{ animationDelay: `${ms}ms` }} className="h-full w-0.5 animate-pulse rounded-full bg-foreground motion-reduce:animate-none" />)}</span>
                <span role="status">Listening</span>
                <Button type="button" variant="outline" size="xs" onClick={voice.stop}>Done</Button>
              </span>
            ) : voice.supported && !off && (
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Speak your message" title="Speak your message. Your computer turns it into text, and may send the sound to the company that makes it to do that." className="rounded-[9px] text-muted-foreground" onClick={() => { before.current = text.trimEnd(); voice.start() }}><MicIcon /></Button>
            )}
            {modes && (
              <Button type="button" variant="ghost" size="sm" title={`${MODES[mode][1]} Tab switches between Normal, Factory and Test.`} onClick={swap} className={cn('rounded-[9px] px-2 text-[13px] font-semibold', mode === 'factory' && 'text-tone-blue-fg hover:text-tone-blue-fg', mode === 'test' && 'text-tone-green-fg hover:text-tone-green-fg')}>
                <span className="sr-only">Mode: </span>{MODES[mode][0]}
                <kbd aria-hidden className="rounded border px-1 font-mono text-[11px] font-normal text-muted-foreground">Tab</kbd>
              </Button>
            )}
            {left}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {modes?.[mode]}
            {right}
            <Button type="submit" size="icon-sm" aria-label="Send" title="Send (Enter)" className="rounded-full" disabled={empty || busy || Boolean(off)}>{busy ? <Spinner /> : <ArrowUpIcon />}</Button>
          </div>
        </div>
        {foot}
      </div>
      {/* What the mode does is read out when it changes, and is in the title of its button. */}
      {(hint || modes) && <p role={modes && 'status'} className={hint || (modes && moved) ? 'mt-2 text-center text-xs text-muted-foreground' : 'sr-only'}>{(modes && moved) || (hint ?? MODES[mode][1])}</p>}
      <Viewer shown={shown} onChange={setShown} />
      {project && <NameFile project={project} open={naming} onClose={() => setNaming(false)} onName={(name) => { setNaming(false); type(`${[text.trimEnd(), name].filter(Boolean).join(' ')} `) }} />}
    </form>
  )
}

/** Choose a file of the project, to say which one the message is about. */
function NameFile({ project, open, onClose, onName }: { project: { id: string; name: string }; open: boolean; onClose: () => void; onName: (name: string) => void }) {
  const [words, setWords] = useState('')
  const { data, error } = useRead<{ files: string[] }>(open ? `/projects/${project.id}/files?q=${encodeURIComponent(words)}` : '', project.id)
  return (
    <Dialog open={open} onOpenChange={(next) => next || onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogTitle>A file from {project.name}</DialogTitle>
        <DialogDescription>Its name is added to your message, so the AI knows which one you mean.</DialogDescription>
        <Input autoFocus aria-label="Find a file" placeholder="Find a file" value={words} onChange={(event) => setWords(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); if (data?.files[0]) onName(data.files[0]) } }} />
        {error ? <p role="alert">{error}</p> : !data ? <Spinner aria-label="Loading" /> : data.files.length ? (
          <ul className="max-h-72 overflow-y-auto">{data.files.map((name) => <li key={name}><button type="button" onClick={() => onName(name)} className="block w-full rounded-lg px-2.5 py-1.5 text-left text-[13px] wrap-anywhere outline-none hover:bg-muted focus-visible:bg-muted">{name}</button></li>)}</ul>
        ) : <p className="text-muted-foreground">No file has that in its name.</p>}
      </DialogContent>
    </Dialog>
  )
}

/** The button of a choice inside the box: only words, no frame. */
export const QuietTrigger = ({ className, ...props }: ComponentProps<typeof SelectTrigger>) => <SelectTrigger size="sm" className={cn('max-w-56 border-0 bg-transparent px-2 text-[13px] text-muted-foreground shadow-none hover:bg-muted hover:text-foreground dark:bg-transparent dark:hover:bg-muted', className)} {...props} />

/** Auto or Manual, for one chat or task. `value` is its own choice, and `follows` the setting of its project, which counts without one. */
export function PermissionSelect({ value, follows, onChange }: { value?: Permissions; follows: Permissions; onChange: (value: Permissions) => void }) {
  const shown = value ?? follows
  // Accept edits is only offered where it counts already.
  const offered = (Object.keys(PERMISSIONS) as Permissions[]).filter((id) => id !== 'acceptEdits' || value === id || follows === id)
  return (
    <Select value={shown} onValueChange={(next) => onChange(next as Permissions)}>
      <QuietTrigger aria-label="Permissions" title={`${PERMISSIONS[shown].about}. A change counts from the next time the AI starts.`}><SelectValue>{PERMISSIONS[shown].name}</SelectValue></QuietTrigger>
      <SelectContent align="end">{offered.map((id) => <SelectItem key={id} value={id}>{PERMISSIONS[id].name}<span className="text-muted-foreground">{PERMISSIONS[id].about}</span></SelectItem>)}</SelectContent>
    </Select>
  )
}
