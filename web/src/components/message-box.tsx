import { useState, type FormEvent, type ReactNode, type ComponentProps } from 'react'
import { ArrowUpIcon, PaperclipIcon, XIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Chip } from '@/components/bits'
import { MOST_BYTES, toBase64 } from '@/components/drop-files'
import { Button } from '@/components/ui/button'
import { SelectTrigger } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/utils'

/** What was typed and not sent, while the page is open. */
export const drafts = new Map<string, string>()
export type Message = { text: string; files: { name: string; data: string }[] }

/** The box to write in: on Home, in a task and in a chat. Enter sends. `left` and `right` hold the choices for this message. */
export function MessageBox({ id, label, placeholder, hint, left, right, focus = true, onSend }: { id: string; label: string; placeholder: string; hint?: ReactNode; left?: ReactNode; right?: ReactNode; focus?: boolean; /** Gives false when it was not sent, so the text stays. */ onSend: (message: Message) => Promise<unknown> }) {
  const [text, setText] = useState(drafts.get(id) ?? '')
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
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
  const send = async (event?: FormEvent) => {
    event?.preventDefault()
    if (empty || busy) return
    setBusy(true)
    try {
      const sent = await onSend({ text: text.trim(), files: await Promise.all(files.map(async (file) => ({ name: file.name, data: await toBase64(file) }))) })
      if (sent !== false) {
        type('')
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
        <textarea
          aria-label={label} autoFocus={focus} rows={2} value={text} placeholder={placeholder}
          onChange={(event) => type(event.target.value)}
          onPaste={(event) => { if (event.clipboardData.files.length) { event.preventDefault(); add([...event.clipboardData.files]) } }}
          onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send() } }}
          className="block field-sizing-content max-h-60 min-h-[66px] w-full resize-none bg-transparent px-4 pt-3.5 pb-1 text-sm leading-6 outline-none placeholder:text-muted-foreground"
        />
        <div className="flex items-center justify-between gap-2 px-2 pt-1 pb-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1">
            <Button asChild variant="ghost" size="icon-sm" title="Add a picture or file" className="relative cursor-pointer rounded-[9px] text-muted-foreground focus-within:ring-3 focus-within:ring-ring/50">
              <label><PaperclipIcon aria-hidden /><span className="sr-only">Add a picture or file</span><input type="file" multiple className="sr-only" onChange={(event) => { add([...(event.target.files ?? [])]); event.target.value = '' }} /></label>
            </Button>
            {left}
            {files.map((file, at) => (
              <Chip key={at} className="h-7 max-w-60 min-w-0 shrink pr-1 pl-2.5"><span className="truncate">{file.name}</span><Button type="button" variant="ghost" size="icon-xs" className="size-5 rounded-full" aria-label={`Remove ${file.name}`} onClick={() => setFiles(files.filter((other) => other !== file))}><XIcon /></Button></Chip>
            ))}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {right}
            <Button type="submit" size="icon-sm" aria-label="Send" title="Send (Enter)" className="rounded-full" disabled={empty || busy}>{busy ? <Spinner /> : <ArrowUpIcon />}</Button>
          </div>
        </div>
      </div>
      {hint && <p className="mt-2 text-center text-xs text-muted-foreground">{hint}</p>}
    </form>
  )
}

/** The button of a choice inside the box: only words, no frame. */
export const QuietTrigger = ({ className, ...props }: ComponentProps<typeof SelectTrigger>) => <SelectTrigger size="sm" className={cn('max-w-56 border-0 bg-transparent px-2 text-[13px] text-muted-foreground shadow-none hover:bg-muted hover:text-foreground dark:bg-transparent dark:hover:bg-muted', className)} {...props} />
