import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { ChevronLeftIcon, ChevronRightIcon, ExternalLinkIcon, GlobeIcon, XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'
import { request, type ChatLink, type ChatPicture } from '@/lib/api'
import { plural } from '@/lib/format'
import { cn } from '@/lib/utils'

// ---- in the chat ------------------------------------------------------------------
const TILES = 6
/** Pictures in the chat. The ones that do not fit are there too, so the viewer can go through all of them. */
export function Pictures({ items, className }: { items: ChatPicture[]; className?: string }) {
  const one = items.length === 1
  const more = items.length - TILES
  return (
    <ul aria-label={plural(items.length, 'picture')} className={cn(one ? 'flex' : 'grid w-full grid-cols-3 gap-2', className)}>
      {items.map(({ src, name }, at) => (
        <li key={src} className="min-w-0" hidden={at >= TILES}>
          <button type="button" data-picture={src} data-name={name} title={name} aria-label={`Show ${name}${more > 0 && at === TILES - 1 ? ` and ${more} more` : ''}`} className={cn('relative block max-w-full cursor-zoom-in overflow-hidden rounded-xl border bg-muted outline-none hover:border-control focus-visible:ring-3 focus-visible:ring-ring/50', !one && 'aspect-[16/10] w-full')}>
            <img src={src} alt="" loading="lazy" className={one ? 'max-h-80 max-w-full' : 'size-full object-cover object-top'} />
            {more > 0 && at === TILES - 1 && <span aria-hidden className="absolute inset-0 grid place-items-center bg-black/60 text-xl font-semibold text-white">+{more}</span>}
          </button>
          {!one && <p aria-hidden className="mt-1 truncate px-0.5 text-xs text-muted-foreground">{name}</p>}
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
type Thing = { kind: 'picture' | 'link'; address: string; name: string }
export type Shown = { things: Thing[]; at: number; from: HTMLElement }

const PICTURE = '[data-picture]', LINK = 'a[href^="http"]'
const thingOf = (found: HTMLElement): Thing =>
  found.matches(PICTURE) ? { kind: 'picture', address: found.dataset.picture!, name: found.dataset.name! }
    : { kind: 'link', address: found.getAttribute('href')!, name: found.dataset.title ?? (/^https?:/.test(found.innerText) ? '' : found.innerText) }

/** What was clicked, together with the others of its kind up to the next message of the person. */
export function thingsAt(event: MouseEvent<HTMLElement>): Shown | null {
  const clicked = (event.target as HTMLElement).closest<HTMLElement>(`${PICTURE}, ${LINK}`)
  // With one of these keys a link opens in a tab, like everywhere.
  if (!clicked || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null
  const kind = clicked.matches(PICTURE) ? PICTURE : LINK
  let section: HTMLElement[] = []
  for (const found of event.currentTarget.querySelectorAll<HTMLElement>(`[data-mine], ${kind}`)) {
    if (!found.matches('[data-mine]')) section.push(found)
    else if (section.includes(clicked)) break
    else section = []
  }
  const things = [...Map.groupBy(section.map(thingOf), ({ address }) => address).values()].map((same) => same.find(({ name }) => name) ?? same[0])
  return { things, at: things.findIndex(({ address }) => address === thingOf(clicked).address), from: clicked }
}

/** Shows pictures or links large, one at a time. */
export function Viewer({ shown, onChange }: { shown: Shown | null; onChange: (shown: Shown | null) => void }) {
  // Stays the same while the viewer closes.
  const [last, setLast] = useState(shown)
  if (shown && shown !== last) setLast(shown)
  const now = shown ?? last
  if (!now) return null
  const { things, at, from } = now
  const thing = things[at]
  const move = (to: number) => to >= 0 && to < things.length && onChange({ ...now, at: to })
  const picture = thing.kind === 'picture'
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
            <DialogDescription className={picture ? 'sr-only' : 'truncate text-[13px]'} title={picture ? undefined : thing.address}>{picture ? 'Picture from the chat' : thing.address}</DialogDescription>
          </div>
          {things.length > 1 && (
            <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
              <Button variant="outline" size="sm" className="text-foreground" disabled={!at} onClick={() => move(at - 1)}><ChevronLeftIcon />Back</Button>
              <span aria-live="polite" className="tabular-nums">{at + 1} of {things.length}</span>
              <Button variant="outline" size="sm" className="text-foreground" disabled={at === things.length - 1} onClick={() => move(at + 1)}>Next<ChevronRightIcon /></Button>
            </div>
          )}
          <Button asChild variant="outline" size="sm"><a href={thing.address} target="_blank" rel="noreferrer"><ExternalLinkIcon />{picture ? 'Full size' : 'Open in browser'}</a></Button>
          <DialogClose asChild><Button variant="outline" size="sm"><XIcon />Close</Button></DialogClose>
        </div>
        {picture
          ? <div className="relative min-h-0 flex-1 bg-muted/55"><img key={thing.address} src={thing.address} alt={thing.name} className="absolute inset-0 m-auto max-h-[calc(100%-2rem)] max-w-[calc(100%-2rem)] rounded-lg" /></div>
          : <Page key={thing.address} address={thing.address} />}
        {things.length > 1 && (
          <ul aria-label={picture ? 'All pictures here' : 'All links here'} className="flex shrink-0 gap-2 overflow-x-auto border-t px-5 py-3 [scrollbar-width:none]">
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
  const picture = thing.kind === 'picture'
  const name = thing.name || parts(thing.address).rest || parts(thing.address).host
  return (
    <button
      ref={button} type="button" aria-current={on || undefined} aria-label={picture ? name : undefined} title={name} onClick={onClick}
      className={cn('block overflow-hidden border outline-none focus-visible:ring-3 focus-visible:ring-ring/50', picture ? 'h-14 w-[90px] rounded-lg' : 'h-8 max-w-56 truncate rounded-full px-3 text-[13px]', on ? 'border-foreground ring-1 ring-foreground' : picture ? 'opacity-65 hover:opacity-100' : 'text-muted-foreground hover:bg-muted')}
    >
      {picture ? <img src={thing.address} alt="" loading="lazy" className="size-full object-cover object-top" /> : name}
    </button>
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
