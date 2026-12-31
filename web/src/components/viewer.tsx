import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { ChevronLeftIcon, ChevronRightIcon, ExternalLinkIcon, GlobeIcon, XIcon } from 'lucide-react'
import { opener } from '@/components/document'
import { toBase64 } from '@/components/drop-files'
import { Markdown } from '@/components/markdown'
import { RefLink } from '@/components/ref'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'
import { request, useStore, type ChatFile, type ChatLink, type ChatPicture, type TaskFile } from '@/lib/api'
import { plural } from '@/lib/format'
import { REF } from '@/lib/refs'
import { cn } from '@/lib/utils'

// ---- in the chat ------------------------------------------------------------------
const TILES = 4
const TILE = 'relative block max-w-full overflow-hidden rounded-xl border bg-muted outline-none hover:border-control focus-visible:ring-3 focus-visible:ring-ring/50'
/** Pictures in the chat, in one row. The ones that do not fit are there too, so the viewer can go through all of them. `large` is for the ones a person added: two side by side. */
export function Pictures({ items, large, className }: { items: ChatPicture[]; large?: boolean; className?: string }) {
  const one = items.length === 1
  // With more than fit, the last place says how many are left: on top of its picture, or for what the AI saw, in its place.
  const over = large ? items.length - TILES : 0
  const rest = !large && items.length > TILES ? items.length - (TILES - 1) : 0
  return (
    <ul aria-label={plural(items.length, 'picture')} className={cn(one ? 'flex' : cn('grid w-full gap-2', large ? 'grid-cols-2' : 'grid-cols-4'), className)}>
      {items.map(({ src, name }, at) => (
        <li key={src} className="min-w-0" hidden={at >= TILES}>
          {rest > 0 && at === TILES - 1
            ? <button type="button" data-picture={src} data-name={name} aria-label={`Show ${rest} more pictures`} className={cn(TILE, 'grid aspect-[16/10] w-full cursor-pointer place-items-center text-[13px] font-semibold text-muted-foreground hover:text-foreground')}>+{rest} more</button>
            : <Tile src={src} name={name} one={one} large={large} more={at === TILES - 1 && over > 0 ? over : 0} />}
        </li>
      ))}
    </ul>
  )
}

function Tile({ src, name, one, large, more }: ChatPicture & { one: boolean; large?: boolean; /** Lies on top of this one. */ more: number }) {
  const [gone, setGone] = useState(false)
  const shape = !one && (large ? 'aspect-[4/3]' : 'aspect-[16/10]')
  // Its file was deleted, so there is nothing to open.
  if (gone) return (
    <div className={cn('flex flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed p-2 text-xs text-muted-foreground', one ? 'h-20 w-44 max-w-full' : shape)}>
      <p title={name} className="max-w-full truncate">{name}</p>
      <p>Deleted</p>
    </div>
  )
  return (
    <>
      <button type="button" data-picture={src} data-name={name} title={name} aria-label={`Show ${name}${more ? ` and ${more} more` : ''}`} className={cn(TILE, 'cursor-zoom-in', !one && 'w-full', shape)}>
        <img src={src} alt="" loading="lazy" onError={() => setGone(true)} className={one ? 'max-h-80 max-w-full' : 'size-full object-cover object-top'} />
        {more > 0 && <span aria-hidden className="absolute inset-0 grid place-items-center bg-black/60 text-xl font-semibold text-white">+{more}</span>}
      </button>
      {!one && <p aria-hidden className="mt-1 truncate px-0.5 text-xs text-muted-foreground">{name}</p>}
    </>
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
/** What the person typed, with its web addresses and references as links. */
export const WithLinks = ({ text }: { text: string }) =>
  text.split(ADDRESS).map((part, at) => (at % 2 && URL.canParse(part)
    ? <a key={at} href={part} target="_blank" rel="noreferrer" className="font-medium text-tone-blue-fg underline underline-offset-4">{part}</a>
    : <Fragment key={at}>{part.split(REF).map((word, n) => (n % 2 ? <RefLink key={n} value={word} /> : word))}</Fragment>))

// ---- the viewer -------------------------------------------------------------------
type Thing = { kind: 'picture' | 'document' | 'link'; address: string; name: string; /** A file that is not sent yet. */ file?: File }
export type Shown = { things: Thing[]; at: number; from: HTMLElement; /** The file of this picture was deleted: what is shown is the copy in the chat. */ deleted?: boolean }

const MEDIA = '[data-picture], [data-document]', LINK = 'a[href^="http"]'
const thingOf = (found: HTMLElement): Thing => {
  const { picture, document, name, title } = found.dataset
  if (picture) return { kind: 'picture', address: picture, name: name! }
  if (document) return { kind: 'document', address: document, name: name! }
  return { kind: 'link', address: found.getAttribute('href')!, name: title ?? (/^https?:/.test(found.innerText) ? '' : found.innerText) }
}

/** Each address one time, with a name if one of them has it. */
const unique = (things: Thing[]) => [...Map.groupBy(things, ({ address }) => address).values()].map((same) => same.find(({ name }) => name) ?? same[0])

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
  const things = unique(section.map(thingOf))
  return { things, at: things.findIndex(({ address }) => address === thingOf(clicked).address), from: clicked }
}

// Back and Next look off at an end, but stay in focus: else the arrow keys stop working there.
const STEP = 'text-foreground aria-disabled:pointer-events-none aria-disabled:opacity-50'

/** Shows pictures, files or links large, one at a time. Pictures can also be swiped through. */
export function Viewer({ shown, onChange }: { shown: Shown | null; onChange: (shown: Shown | null) => void }) {
  // Stays the same while the viewer closes.
  const [last, setLast] = useState(shown)
  if (shown && shown !== last) setLast(shown)
  // The pictures that did not load since it was opened. They are left out.
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set())
  const [open, setOpen] = useState(false)
  if (open !== Boolean(shown)) {
    setOpen(!open)
    if (!open) setGone(new Set())
  }
  const now = shown ?? last
  const list = now?.things
  const things = useMemo(() => list?.filter(({ address }) => !gone.has(address)) ?? [], [list, gone])
  if (!now) return null
  const { from } = now
  // The one in view. When it did not load, the next one that did.
  const at = Math.max(0, Math.min(things.length - 1, now.things.slice(0, now.at).filter(({ address }) => !gone.has(address)).length))
  const thing = things[at] ?? now.things[now.at]
  const move = (to: number) => shown && to >= 0 && to < things.length && onChange({ ...now, at: now.things.indexOf(things[to]) })
  const picture = thing.kind === 'picture', link = thing.kind === 'link'
  const pictures = now.things.every(({ kind }) => kind === 'picture')
  const leaveOut = (address: string) => setGone((before) => new Set(before).add(address))
  return (
    <Dialog open={Boolean(shown)} onOpenChange={(open) => open || onChange(null)}>
      <DialogContent
        showCloseButton={false} className="flex h-[92svh] w-[calc(100vw-2rem)] max-w-[1240px] flex-col gap-0 overflow-hidden p-0 sm:max-w-[1240px]"
        onKeyDown={(event) => {
          const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
          if (!step) return
          // The row of pictures must not scroll by itself too.
          if (pictures && !event.metaKey && !event.altKey) event.preventDefault()
          move(at + step)
        }}
        onCloseAutoFocus={() => from.focus()}
      >
        <div className="flex items-center gap-4 border-b px-5 py-3">
          <div className="min-w-0 flex-1">
            <DialogTitle className="truncate">{thing.name || parts(thing.address).host}</DialogTitle>
            <DialogDescription className={link ? 'truncate text-[13px]' : 'sr-only'} title={link ? thing.address : undefined}>{link ? thing.address : picture ? 'Picture from the message' : 'File from the message'}</DialogDescription>
          </div>
          {things.length > 1 && (
            <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
              <Button variant="outline" size="sm" className={STEP} aria-disabled={!at} onClick={() => move(at - 1)}><ChevronLeftIcon />Back</Button>
              <span aria-live="polite" className="tabular-nums">{at + 1} of {things.length}</span>
              <Button variant="outline" size="sm" className={STEP} aria-disabled={at === things.length - 1} onClick={() => move(at + 1)}>Next<ChevronRightIcon /></Button>
            </div>
          )}
          {(link || (picture && !thing.file)) && <Button asChild variant="outline" size="sm"><a href={thing.address} target="_blank" rel="noreferrer"><ExternalLinkIcon />{picture ? 'Full size' : 'Open in browser'}</a></Button>}
          <DialogClose asChild><Button variant="outline" size="sm"><XIcon />Close</Button></DialogClose>
        </div>
        {now.deleted && <p role="status" className="border-b bg-muted/55 px-5 py-1.5 text-xs text-muted-foreground">The file of this picture was deleted. This is the copy in the chat.</p>}
        {pictures ? (things.length ? <Row things={things} at={at} onAt={move} onGone={leaveOut} /> : <p className="grid min-h-0 flex-1 place-items-center bg-muted/55 p-6 text-center text-sm text-muted-foreground">This picture could not be loaded.</p>)
          : picture ? <div className="relative min-h-0 flex-1 bg-muted/55"><img key={thing.address} src={thing.address} alt={thing.name} className="absolute inset-0 m-auto max-h-[calc(100%-2rem)] max-w-[calc(100%-2rem)] rounded-lg" /></div>
          : link ? <Page key={thing.address} address={thing.address} />
          : <Paper key={thing.address} thing={thing} />}
        {things.length > 1 && (
          <ul aria-label={link ? 'All links here' : 'All pictures and files here'} className="flex shrink-0 gap-2 overflow-x-auto border-t px-5 py-3 [scrollbar-width:none]">
            {things.map((other, to) => <li key={other.address} className="shrink-0"><Small thing={other} on={to === at} onClick={() => move(to)} onGone={pictures ? () => leaveOut(other.address) : undefined} /></li>)}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** How many pictures are drawn on each side of the one in view. */
const NEAR = 2
/** The pictures side by side. The browser does the swiping and stops at each one. Only the ones near the one in view are drawn: a chat can have hundreds. */
function Row({ things, at, onAt, onGone }: { things: Thing[]; at: number; onAt: (at: number) => void; onGone: (address: string) => void }) {
  const row = useRef<HTMLDivElement>(null)
  // What the row shows, or is on its way to.
  const place = useRef<{ things: Thing[]; at: number }>(null)
  const wait = useRef<number>(undefined)
  const tell = useRef(onAt)
  useLayoutEffect(() => void (tell.current = onAt))
  useLayoutEffect(() => {
    const box = row.current!, was = place.current
    if (was?.things === things && was.at === at) return
    // One step along is a move to see. Opening, a new list and a far one are jumps. So is a step when the row is too
    // far behind, after many quick ones: it would glide over places that are not drawn.
    const glide = was?.things === things && Math.abs(at - was.at) === 1 && Math.abs(at - box.scrollLeft / box.clientWidth) <= NEAR && !matchMedia('(prefers-reduced-motion: reduce)').matches
    place.current = { things, at }
    clearTimeout(wait.current)
    box.scrollTo({ left: at * box.clientWidth, behavior: glide ? 'smooth' : 'instant' })
  }, [things, at])
  // A window that changes size keeps the same picture in view.
  useEffect(() => {
    const box = row.current!
    let width = box.clientWidth
    const watch = new ResizeObserver(() => {
      if (box.clientWidth === width) return
      width = box.clientWidth
      box.scrollTo({ left: place.current!.at * width, behavior: 'instant' })
    })
    watch.observe(box)
    return () => { watch.disconnect(); clearTimeout(wait.current) }
  }, [])
  // Reads the place a moment after it stops, so the count does not run through the ones in between. Safari does not say when it stops.
  const read = () => {
    clearTimeout(wait.current)
    wait.current = window.setTimeout(() => {
      const box = row.current
      if (!box?.clientWidth) return
      const to = Math.round(box.scrollLeft / box.clientWidth)
      if (to === place.current!.at || to < 0 || to >= things.length) return
      place.current = { things, at: to }
      tell.current(to)
    }, 150)
  }
  return (
    <div ref={row} tabIndex={-1} onScroll={read} className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain bg-muted/55 outline-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {things.map((thing, to) => (
        <div key={thing.address} aria-hidden={to !== at || undefined} className="relative w-full shrink-0 snap-center snap-always">
          {Math.abs(to - at) <= NEAR && <img src={thing.address} alt={thing.name} onError={() => onGone(thing.address)} className="absolute inset-0 m-auto max-h-[calc(100%-2rem)] max-w-[calc(100%-2rem)] rounded-lg" />}
        </div>
      ))}
    </div>
  )
}

function Small({ thing, on, onClick, onGone }: { thing: Thing; on: boolean; onClick: () => void; onGone?: () => void }) {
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
      {link ? name : thing.kind === 'picture' ? <img src={thing.address} alt="" loading="lazy" onError={onGone} className="size-full object-cover object-top" /> : <Sort name={name} />}
    </button>
  )
}

/**
 * Opens what is clicked in a story. `onClick` goes on the element around the story, `viewer` is drawn anywhere.
 * A picture opens at once by itself, then with all the pictures that `all` gives. `links: false` leaves links to the browser.
 */
export function useViewer(all: () => Promise<ChatPicture[]>, { links = true }: { links?: boolean } = {}) {
  const [shown, setShown] = useState<Shown | null>(null)
  // Goes up with all that is opened or closed, so that a late answer is left alone.
  const asked = useRef(0)
  const change = (next: Shown | null) => {
    if (!next) asked.current++
    setShown(next)
  }
  const onClick = (event: MouseEvent<HTMLElement>) => {
    const story = event.currentTarget
    // A click in the viewer comes by here too, when it is drawn in the story.
    if (!story.contains(event.target as Node)) return
    const found = thingsAt(event)
    const thing = found?.things[found.at]
    if (!found || !thing || (thing.kind === 'link' && !links)) return
    event.preventDefault()
    const mine = ++asked.current
    if (thing.kind !== 'picture') return setShown(found)
    const alone: Shown = { things: [thing], at: 0, from: found.from }
    setShown(alone)
    const around = (things: Thing[]) => {
      if (mine !== asked.current) return
      const at = things.findIndex(({ address }) => address === thing.address)
      setShown(at < 0 ? { ...alone, deleted: true } : { things, at, from: found.from })
    }
    void all().then(
      (pictures) => around(unique(pictures.map(({ src, name }) => ({ kind: 'picture', address: src, name })))),
      () => around(unique(Array.from(story.querySelectorAll<HTMLElement>('[data-picture]'), thingOf))),
    )
  }
  return { onClick, viewer: <Viewer shown={shown} onChange={change} /> }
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
