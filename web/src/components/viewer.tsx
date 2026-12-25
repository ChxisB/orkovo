import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { ChevronLeftIcon, ChevronRightIcon, ExternalLinkIcon, GlobeIcon, XIcon } from 'lucide-react'
import { opener } from '@/components/document'
import { toBase64 } from '@/components/drop-files'
import { Markdown } from '@/components/markdown'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'
import { request, useStore, type ChatFile, type ChatLink, type ChatPicture, type TaskFile } from '@/lib/api'
import { plural } from '@/lib/format'
import { cn } from '@/lib/utils'

// ---- in the chat ------------------------------------------------------------------
const TILES = 6
/** Pictures in the chat. The ones that do not fit are there too, so the viewer can go through all of them. `large` is for the ones a person added: two side by side. */
export function Pictures({ items, large, className }: { items: ChatPicture[]; large?: boolean; className?: string }) {
  const one = items.length === 1
  const tiles = large ? 4 : TILES
  const more = items.length - tiles
  return (
    <ul aria-label={plural(items.length, 'picture')} className={cn(one ? 'flex' : cn('grid w-full gap-2', large ? 'grid-cols-2' : 'grid-cols-3'), className)}>
      {items.map(({ src, name }, at) => (
        <li key={src} className="min-w-0" hidden={at >= tiles}>
          <button type="button" data-picture={src} data-name={name} title={name} aria-label={`Show ${name}${more > 0 && at === tiles - 1 ? ` and ${more} more` : ''}`} className={cn('relative block max-w-full cursor-zoom-in overflow-hidden rounded-xl border bg-muted outline-none hover:border-control focus-visible:ring-3 focus-visible:ring-ring/50', !one && 'w-full', !one && (large ? 'aspect-[4/3]' : 'aspect-[16/10]'))}>
            <img src={src} alt="" loading="lazy" className={one ? 'max-h-80 max-w-full' : 'size-full object-cover object-top'} />
            {more > 0 && at === tiles - 1 && <span aria-hidden className="absolute inset-0 grid place-items-center bg-black/60 text-xl font-semibold text-white">+{more}</span>}
          </button>
          {!one && <p aria-hidden className="mt-1 truncate px-0.5 text-xs text-muted-foreground">{name}</p>}
        </li>
      ))}
    </ul>
  )
}

/** The sort of a file, in a few letters. */
export function Sort({ name }: { name: string }) {
  const end = name.includes('.') ? name.split('.').pop()!.toLowerCase() : ''
  const word = /^docx?$/.test(end) ? 'DOC' : end.slice(0, 4).toUpperCase() || 'FILE'
  return <span aria-hidden className={cn('grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-[10px] font-bold', word === 'PDF' ? 'text-tone-red-fg' : word === 'DOC' ? 'text-tone-blue-fg' : 'text-muted-foreground')}>{word}</span>
}
export function Documents({ items, className }: { items: ChatFile[]; className?: string }) {
  return (
    <ul aria-label={plural(items.length, 'file')} className={cn('grid w-full gap-2', items.length > 1 && 'grid-cols-2', className)}>
      {items.map(({ src, name }) => (
        <li key={src} className="min-w-0">
          <button type="button" data-document={src} data-name={name} title={name} aria-label={`Show ${name}`} className="flex w-full cursor-zoom-in items-center gap-2.5 rounded-xl border bg-card p-2.5 text-left outline-none hover:border-control focus-visible:ring-3 focus-visible:ring-ring/50">
            <Sort name={name} /><span className="truncate text-[13px] font-medium">{name}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

function parts(address: string) {
  try {
    const { host, pathname, search } = new URL(address)
    return { host: host.replace(/^www\./, ''), rest: decodeURI(pathname + search).replace(/^\/$/, '') }
  } catch {
    return { host: address, rest: '' }
  }
}
const CHIPS = 4
export function Links({ items }: { items: ChatLink[] }) {
  const [all, setAll] = useState(false)
  return (
    <ul aria-label={plural(items.length, 'link')} className="flex flex-wrap gap-1.5">
      {items.map(({ url, title }, at) => (
        <li key={url} className="max-w-full min-w-0" hidden={!all && at >= CHIPS}><LinkChip url={url} title={title} /></li>
      ))}
      {items.length > CHIPS && <li><Button variant="ghost" size="sm" aria-expanded={all} className="h-8 rounded-full text-muted-foreground" onClick={() => setAll(!all)}>{all ? 'Show less' : `${items.length - CHIPS} more`}</Button></li>}
    </ul>
  )
}
function LinkChip({ url, title }: ChatLink) {
  const { host, rest } = parts(url)
  return (
    <a href={url} target="_blank" rel="noreferrer" title={title ? `${title}\n${url}` : url} data-title={title} className="flex h-8 max-w-80 min-w-0 items-center gap-1.5 rounded-full border bg-card px-3 text-[13px] outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
      <GlobeIcon aria-hidden className="size-3.5 shrink-0 text-tone-blue" />
      <span className="max-w-48 shrink-0 truncate font-medium">{host}</span>
      <span className="truncate text-muted-foreground">{title ?? rest}</span>
    </a>
  )
}

const ADDRESS = /(https?:\/\/[^\s<>"'`]*[^\s<>"'`.,;:!?)\]])/
/** What the person typed, with its web addresses as links. */
export const WithLinks = ({ text }: { text: string }) =>
  text.split(ADDRESS).map((part, at) => (at % 2 && URL.canParse(part) ? <a key={at} href={part} target="_blank" rel="noreferrer" className="font-medium text-tone-blue-fg underline underline-offset-4">{part}</a> : part))

// ---- the viewer -------------------------------------------------------------------
type Thing = { kind: 'picture' | 'document' | 'link'; address: string; name: string; /** A file that is not sent yet. */ file?: File }
export type Shown = { things: Thing[]; at: number; from: HTMLElement }

const MEDIA = '[data-picture], [data-document]', LINK = 'a[href^="http"]'
const thingOf = (found: HTMLElement): Thing => {
  const { picture, document, name, title } = found.dataset
  if (picture) return { kind: 'picture', address: picture, name: name! }
  if (document) return { kind: 'document', address: document, name: name! }
  return { kind: 'link', address: found.getAttribute('href')!, name: title ?? (/^https?:/.test(found.innerText) ? '' : found.innerText) }
}

/** What was clicked, together with the others of its kind up to the next message of the person. Pictures and files are one kind. */
export function thingsAt(event: MouseEvent<HTMLElement>): Shown | null {
  const clicked = (event.target as HTMLElement).closest<HTMLElement>(`${MEDIA}, ${LINK}`)
  // With one of these keys a link opens in a tab, like everywhere.
  if (!clicked || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null
  const kind = clicked.matches(LINK) ? LINK : MEDIA
  let section: HTMLElement[] = []
  for (const found of event.currentTarget.querySelectorAll<HTMLElement>(`[data-mine], ${kind}`)) {
    if (!found.matches('[data-mine]')) section.push(found)
    else if (section.includes(clicked)) break
    else section = []
  }
  const things = [...Map.groupBy(section.map(thingOf), ({ address }) => address).values()].map((same) => same.find(({ name }) => name) ?? same[0])
  return { things, at: things.findIndex(({ address }) => address === thingOf(clicked).address), from: clicked }
}

/** Shows pictures, files or links large, one at a time. */
export function Viewer({ shown, onChange }: { shown: Shown | null; onChange: (shown: Shown | null) => void }) {
  // Stays the same while the viewer closes.
  const [last, setLast] = useState(shown)
  if (shown && shown !== last) setLast(shown)
  const now = shown ?? last
  if (!now) return null
  const { things, at, from } = now
  const thing = things[at]
  const move = (to: number) => to >= 0 && to < things.length && onChange({ ...now, at: to })
  const picture = thing.kind === 'picture', link = thing.kind === 'link'
  return (
    <Dialog open={Boolean(shown)} onOpenChange={(open) => open || onChange(null)}>
      <DialogContent
        showCloseButton={false} className="flex h-[92svh] w-[calc(100vw-2rem)] max-w-[1240px] flex-col gap-0 overflow-hidden p-0 sm:max-w-[1240px]"
        onKeyDown={(event) => { if (event.key === 'ArrowLeft') move(at - 1); else if (event.key === 'ArrowRight') move(at + 1) }}
        onCloseAutoFocus={() => from.focus()}
      >
        <div className="flex items-center gap-4 border-b px-5 py-3">
          <div className="min-w-0 flex-1">
            <DialogTitle className="truncate">{thing.name || parts(thing.address).host}</DialogTitle>
            <DialogDescription className={link ? 'truncate text-[13px]' : 'sr-only'} title={link ? thing.address : undefined}>{link ? thing.address : picture ? 'Picture from the message' : 'File from the message'}</DialogDescription>
          </div>
          {things.length > 1 && (
            <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
              <Button variant="outline" size="sm" className="text-foreground" disabled={!at} onClick={() => move(at - 1)}><ChevronLeftIcon />Back</Button>
              <span aria-live="polite" className="tabular-nums">{at + 1} of {things.length}</span>
              <Button variant="outline" size="sm" className="text-foreground" disabled={at === things.length - 1} onClick={() => move(at + 1)}>Next<ChevronRightIcon /></Button>
            </div>
          )}
          {(link || (picture && !thing.file)) && <Button asChild variant="outline" size="sm"><a href={thing.address} target="_blank" rel="noreferrer"><ExternalLinkIcon />{picture ? 'Full size' : 'Open in browser'}</a></Button>}
          <DialogClose asChild><Button variant="outline" size="sm"><XIcon />Close</Button></DialogClose>
        </div>
        {picture ? <div className="relative min-h-0 flex-1 bg-muted/55"><img key={thing.address} src={thing.address} alt={thing.name} className="absolute inset-0 m-auto max-h-[calc(100%-2rem)] max-w-[calc(100%-2rem)] rounded-lg" /></div>
          : link ? <Page key={thing.address} address={thing.address} />
          : <Paper key={thing.address} thing={thing} />}
        {things.length > 1 && (
          <ul aria-label={link ? 'All links here' : 'All pictures and files here'} className="flex shrink-0 gap-2 overflow-x-auto border-t px-5 py-3 [scrollbar-width:none]">
            {things.map((other, to) => <li key={other.address} className="shrink-0"><Small thing={other} on={to === at} onClick={() => move(to)} /></li>)}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}

function Small({ thing, on, onClick }: { thing: Thing; on: boolean; onClick: () => void }) {
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (on) button.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [on])
  const link = thing.kind === 'link'
  const name = thing.name || parts(thing.address).rest || parts(thing.address).host
  return (
    <button
      ref={button} type="button" aria-current={on || undefined} aria-label={link ? undefined : name} title={name} onClick={onClick}
      className={cn('block overflow-hidden border outline-none focus-visible:ring-3 focus-visible:ring-ring/50', link ? 'h-8 max-w-56 truncate rounded-full px-3 text-[13px]' : 'grid h-14 w-[90px] place-items-center rounded-lg', on ? 'border-foreground ring-1 ring-foreground' : link ? 'text-muted-foreground hover:bg-muted' : 'opacity-65 hover:opacity-100')}
    >
      {link ? name : thing.kind === 'picture' ? <img src={thing.address} alt="" loading="lazy" className="size-full object-cover object-top" /> : <Sort name={name} />}
    </button>
  )
}

type Preview = { as: TaskFile['as']; text?: string; /** The computer has a program for it. */ opens?: boolean }
/** A file that was added to a message, or is about to be. */
function Paper({ thing: { address, name, file } }: { thing: Thing }) {
  const { send } = useStore()
  const pdf = /\.pdf$/i.test(name)
  const [preview, setPreview] = useState<Preview>()
  const [problem, setProblem] = useState('')
  const at = address.slice('/added/'.length)
  useEffect(() => {
    if (pdf) return
    let on = true
    const asked = file ? toBase64(file).then((data) => request<Preview>('POST', '/preview', { name: file.name, data })) : request<Preview>('GET', `/added?at=${at}`)
    asked.then((next) => on && setPreview(next), (error: Error) => on && setProblem(error.message))
    return () => void (on = false)
  }, [pdf, file, at])
  const note = 'p-6 text-center text-sm text-muted-foreground'
  let body = <div className="grid h-full place-items-center"><Spinner aria-label="Loading" className="size-5" /></div>
  if (pdf) body = <iframe title={name} src={address} className="size-full rounded-lg border-0 bg-white" />
  else if (problem) body = <p role="alert" className={note}>{problem}</p>
  else if (preview && preview.text === undefined) body = <p className={note}>This sort of file cannot be shown here.{preview.opens && !file && ' Open it to read it.'}</p>
  else if (preview) body = (
    <div className="mx-auto w-full max-w-[76ch] rounded-lg border bg-card px-6 py-8 sm:px-10">
      {preview.as === 'text' ? <pre className="font-mono text-[13px] leading-6 wrap-anywhere whitespace-pre-wrap">{preview.text}</pre> : <Markdown text={preview.text!} />}
    </div>
  )
  const opens = !file && (pdf || preview?.opens)
  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto bg-muted/55 p-4">{body}</div>
      {(opens || preview?.as === 'word') && (
        <div className="flex items-center justify-between gap-3 border-t px-5 py-2 text-xs text-muted-foreground">
          <p>{preview?.as === 'word' && 'This shows the words. Pictures and page layout are only in the Word file itself.'}</p>
          {opens && <Button variant="outline" size="sm" className="text-foreground" onClick={() => send('POST', '/added/open', { at: decodeURIComponent(at) })}><ExternalLinkIcon />{opener(name)}</Button>}
        </div>
      )}
    </>
  )
}

type Answer = { as: 'page' } | { as: 'copy'; id: string } | { as: 'none'; why: string }
function Page({ address }: { address: string }) {
  const [answer, setAnswer] = useState<Answer>()
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    let on = true
    request<Answer>('POST', '/link', { url: address }).catch((error: Error): Answer => ({ as: 'none', why: error.message })).then((next) => on && setAnswer(next))
    return () => void (on = false)
  }, [address])
  if (answer?.as === 'none')
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3.5 p-6 text-center">
        <p className="text-sm text-muted-foreground">{answer.why}</p>
        <Button asChild><a href={address} target="_blank" rel="noreferrer"><ExternalLinkIcon />Open in browser</a></Button>
      </div>
    )
  return (
    <>
      {answer?.as === 'copy' && <p className="border-b bg-muted/55 px-5 py-1.5 text-xs text-muted-foreground">This site does not let other pages show it, so this is a simple copy. Some parts may be missing.</p>}
      <div className="relative min-h-0 flex-1 bg-white">
        {!loaded && <div className="absolute inset-0 grid place-items-center bg-popover"><Spinner aria-label="Loading" className="size-5" /></div>}
        {answer && (
          <iframe
            title={address} src={answer.as === 'copy' ? `/copy/${answer.id}` : address} onLoad={() => setLoaded(true)} referrerPolicy="no-referrer"
            sandbox={`allow-popups allow-popups-to-escape-sandbox${answer.as === 'page' ? ' allow-scripts allow-same-origin allow-forms' : ''}`}
            className="size-full border-0"
          />
        )}
      </div>
    </>
  )
}
