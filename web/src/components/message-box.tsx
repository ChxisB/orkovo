import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode, type ComponentProps } from 'react'
import { ArrowUpIcon, FileTextIcon, FolderIcon, ImageIcon, MicIcon, PlusIcon, XIcon } from 'lucide-react'
import { toast } from 'sonner'
import { MOST_BYTES, toBase64 } from '@/components/drop-files'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { SelectTrigger } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Sort, Viewer, type Shown } from '@/components/viewer'
import { useRead } from '@/lib/api'
import { useDictation } from '@/lib/dictation'
import { cn } from '@/lib/utils'

/** What was typed and not sent, while the page is open. */
export const drafts = new Map<string, string>()
export type Message = { text: string; files: { name: string; data: string }[] }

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

/** The box to write in: on Home, in a task and in a chat. Enter sends. `left` and `right` hold the choices for this message. With a `project`, one of its files can be named. */
export function MessageBox({ id, label, placeholder, hint, left, right, project, focus = true, onSend }: { id: string; label: string; placeholder: string; hint?: ReactNode; left?: ReactNode; right?: ReactNode; project?: { id: string; name: string }; focus?: boolean; /** Gives false when it was not sent, so the text stays. */ onSend: (message: Message) => Promise<unknown> }) {
  const [text, setText] = useState(drafts.get(id) ?? '')
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [shown, setShown] = useState<Shown | null>(null)
  const [naming, setNaming] = useState(false)
  const pictures = useRef<HTMLInputElement>(null), documents = useRef<HTMLInputElement>(null), before = useRef('')
  const waiting = useRef(files)
  useEffect(() => { waiting.current = files }, [files])
  useEffect(() => () => waiting.current.forEach(forget), [])
  const empty = !text.trim() && !files.length
  const type = (next: string) => {
    setText(next)
    drafts.set(id, next)
  }
  const add = (more: File[]) => {
    const all = [...files, ...more].slice(0, 10)
    if (all.reduce((sum, { size }) => sum + size, 0) > MOST_BYTES) toast.error('These files are too big together. Choose less than 10 MB.')
    else setFiles(all)
  }
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    add([...(event.target.files ?? [])])
    event.target.value = ''
  }
  const voice = useDictation((words) => type([before.current, words].filter(Boolean).join(' ')))
  const show = (at: number, from: HTMLElement) => setShown({ at, from, things: files.map((file) => ({ kind: isPicture(file) ? 'picture' : 'document', address: addressOf(file), name: file.name, file })) })
  const send = async (event?: FormEvent) => {
    event?.preventDefault()
    if (empty || busy) return
    voice.drop()
    setBusy(true)
    try {
      const sent = await onSend({ text: text.trim(), files: await Promise.all(files.map(async (file) => ({ name: file.name, data: await toBase64(file) }))) })
      if (sent !== false) {
        type('')
        files.forEach(forget)
        setFiles([])
      }
    } catch (error) {
      toast.error((error as Error).message)
    }
    setBusy(false)
  }
  return (
    <form onSubmit={send}>
      <div className="rounded-2xl border border-control bg-card shadow-xs focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
        {files.length > 0 && (
          <ul aria-label="To send" className="flex flex-wrap gap-2.5 px-3.5 pt-3.5">
            {files.map((file, at) => (
              <li key={addressOf(file)} className="relative">
                <button type="button" aria-label={`Show ${file.name}`} title={file.name} onClick={(event) => show(at, event.currentTarget)} className={cn('block h-[78px] cursor-zoom-in overflow-hidden rounded-xl border bg-muted outline-none hover:border-control focus-visible:ring-3 focus-visible:ring-ring/50', isPicture(file) ? 'w-[104px]' : 'flex w-48 items-center gap-2.5 bg-card p-2.5 text-left')}>
                  {isPicture(file)
                    ? <img src={addressOf(file)} alt="" className="size-full object-cover object-top" />
                    : <><Sort name={file.name} /><span className="min-w-0 text-[13px] leading-5"><span className="block truncate font-medium">{file.name}</span><span className="text-muted-foreground">{sizeOf(file)}</span></span></>}
                </button>
                <button type="button" aria-label={`Remove ${file.name}`} onClick={() => { forget(file); setFiles(files.filter((other) => other !== file)) }} className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full border bg-card shadow-xs outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"><XIcon aria-hidden className="size-3" /></button>
              </li>
            ))}
          </ul>
        )}
        <textarea
          aria-label={label} autoFocus={focus} rows={2} value={text} placeholder={voice.listening ? 'Speak now' : placeholder} readOnly={voice.listening}
          onChange={(event) => type(event.target.value)}
          onPaste={(event) => { if (event.clipboardData.files.length) { event.preventDefault(); add([...event.clipboardData.files]) } }}
          onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send() } }}
          className="block field-sizing-content max-h-60 min-h-[66px] w-full resize-none bg-transparent px-4 pt-3.5 pb-1 text-sm leading-6 outline-none placeholder:text-muted-foreground"
        />
        <div className="flex items-center justify-between gap-2 px-2 pt-1 pb-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1">
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon-sm" title="Add something" aria-label="Add something" className="rounded-[9px] text-muted-foreground"><PlusIcon /></Button></DropdownMenuTrigger>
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
            ) : voice.supported && (
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Speak your message" title="Speak your message. Your computer turns it into text, and may send the sound to the company that makes it to do that." className="rounded-[9px] text-muted-foreground" onClick={() => { before.current = text.trimEnd(); voice.start() }}><MicIcon /></Button>
            )}
            {left}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {right}
            <Button type="submit" size="icon-sm" aria-label="Send" title="Send (Enter)" className="rounded-full" disabled={empty || busy}>{busy ? <Spinner /> : <ArrowUpIcon />}</Button>
          </div>
        </div>
      </div>
      {hint && <p className="mt-2 text-center text-xs text-muted-foreground">{hint}</p>}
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
