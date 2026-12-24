import { useState, type ReactNode } from 'react'
import { ExternalLinkIcon, FileTextIcon } from 'lucide-react'
import { Chip, PageTabs, Rows, Section } from '@/components/bits'
import { CodeBox } from '@/components/code'
import { Markdown } from '@/components/markdown'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { useRead, useStore, type ChangedFile, type Source, type Task, type TaskFile } from '@/lib/api'
import { cn } from '@/lib/utils'

const isLink = (name: string) => /^https?:/.test(name)
export const shortName = (name: string) => (isLink(name) ? new URL(name).host.replace(/^www\./, '') : name.split(/[\\/]/).at(-1)!)
/** A person asks for "Word", not for a program that opens .docx files. */
export const opener = (name: string) => (/\.docx?$/i.test(name) ? 'Open in Word' : /docs\.google\.com/.test(name) ? 'Open in Google Docs' : isLink(name) ? 'Open in your browser' : 'Open')

/** The inside of a file. */
export function FileBody({ task, at, file, className }: { task: string; at: number; file: TaskFile; className?: string }) {
  const src = `/file/${task}/${at}?at=${file.at}`
  if (at < 0 && file.text === undefined) return <p className="p-5 text-muted-foreground">This file is no longer one of the files of this task.</p>
  if (file.as === 'picture') return <img src={src} alt={file.name} className={cn('mx-auto max-w-full', className)} />
  if (file.as === 'pdf' || file.as === 'page') return <iframe title={file.name} src={src} className={cn('h-[70svh] min-h-96 w-full bg-white', className)} />
  if (file.text === undefined) return <p className={cn('p-5 text-muted-foreground', className)}>This sort of file cannot be shown here. Open it to read it.</p>
  return <div className={cn('mx-auto w-full max-w-[76ch] px-6 py-8 sm:px-10', className)}>{file.as === 'text' ? <pre className="font-mono text-[13px] leading-6 wrap-anywhere whitespace-pre-wrap">{file.text}</pre> : <Markdown text={file.text} />}</div>
}

/** What a task wrote, to read here or to open in its own program. */
export function Files({ task, changes }: { task: Task; changes?: ChangedFile[] }) {
  const { send } = useStore()
  const names = task.files ?? []
  const [picked, setPicked] = useState('')
  const [view, setView] = useState('read')
  const at = Math.max(0, names.indexOf(picked))
  const name = names[at]
  const { data: file, error } = useRead<TaskFile>(isLink(name) ? '' : `/tasks/${task.id}/files/${at}`, task.updatedAt)
  const changed = changes?.find((item) => item.status === 'changed' && !item.binary && item.lines.length > 0 && item.path === name)
  let body: ReactNode = <div className="flex items-center gap-2 p-5 text-muted-foreground"><Spinner />Opening the file</div>
  if (isLink(name)) body = <p className="p-5 text-muted-foreground wrap-anywhere">This one is on the web: {name}</p>
  else if (error) body = <p role="alert" className="p-5">{error}</p>
  else if (changed && view === 'changes') body = <div className="p-5"><CodeBox file={changed.path} lines={changed.lines} /></div>
  else if (file) body = <FileBody key={`${at} ${file.at}`} task={task.id} at={at} file={file} />
  return (
    <div className="flex flex-wrap items-start gap-4">
      {names.length > 1 && (
        <Section title={`${names.length} files`} className="flex-[1_1_240px]">
          <Rows className="max-h-[640px] overflow-y-auto">
            {names.map((item) => (
              <button key={item} type="button" aria-pressed={item === name} onClick={() => setPicked(item)} className={cn('block w-full px-5 py-2.5 text-left hover:bg-muted/40', item === name && 'bg-muted')}>
                <span className="block truncate font-medium">{shortName(item)}</span><span className="block truncate text-xs text-muted-foreground">{isLink(item) ? 'On the web' : item.split(/[\\/]/).slice(0, -1).join('/') || 'Project folder'}</span>
              </button>
            ))}
          </Rows>
        </Section>
      )}
      <Section className="min-w-0 flex-[3_1_520px]">
        <div className="flex flex-wrap items-center gap-3 border-b px-5 py-3">
          <FileTextIcon aria-hidden className="size-4 shrink-0" />
          <h2 className="mr-auto min-w-0 text-[15px] font-medium wrap-anywhere">{shortName(name)}</h2>
          {changed && <PageTabs label="How to show it" value={view} onChange={setView} tabs={[{ id: 'read', name: 'Read' }, { id: 'changes', name: 'Show changes' }]} />}
          {isLink(name)
            ? <Button asChild variant="outline" size="sm"><a href={name} target="_blank" rel="noreferrer"><ExternalLinkIcon />{opener(name)}</a></Button>
            : <Button variant="outline" size="sm" onClick={() => send('POST', `/tasks/${task.id}/files/${at}/open`, {})}><ExternalLinkIcon />{opener(name)}</Button>}
        </div>
        {body}
        {file?.as === 'word' && <p className="border-t bg-muted/55 px-5 py-3 text-[13px] text-muted-foreground">This shows the words. Pictures and page layout are only in the Word file itself.</p>}
      </Section>
    </div>
  )
}

/** One fact and the words it comes from. `result` is what a check found. */
export function SourceCard({ source: { fact, from, place, quote }, result, className }: { source: Omit<Source, 'step' | 'round'>; result?: { ok: boolean; text: string; note?: string }; className?: string }) {
  const where = <>{shortName(from)}{place && `, ${place}`}</>
  return (
    <div className={cn('flex flex-col gap-2 rounded-xl border bg-card p-3.5', result && !result.ok && 'border-tone-red', className)}>
      <p className="font-medium wrap-anywhere">{fact}</p>
      {quote && <blockquote className="rounded-lg bg-muted/70 px-3 py-2 text-[13px] leading-5 wrap-anywhere">{quote}</blockquote>}
      {result?.note && <p className="text-[13px] leading-5 wrap-anywhere">{result.note}</p>}
      <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-muted-foreground">
        {result && <Chip tone={result.ok ? 'green' : 'red'} dot>{result.text}</Chip>}
        {isLink(from) ? <a className="underline underline-offset-4 wrap-anywhere" href={from} target="_blank" rel="noreferrer">{where}</a> : <span className="wrap-anywhere">{where}</span>}
      </p>
    </div>
  )
}

export const Sources = ({ items }: { items: Source[] }) => (
  <Section title="Where the facts come from" about="Every fact, with the words it is based on.">
    <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-3 border-t p-5">{items.map((source, at) => <SourceCard key={at} source={source} />)}</div>
  </Section>
)
