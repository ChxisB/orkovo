import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { ChevronRightIcon, FileIcon, Maximize2Icon, Minimize2Icon, PanelRightIcon, TriangleAlertIcon, XIcon } from 'lucide-react'
import { AiTile } from '@/components/ai'
import { Tab } from '@/components/bits'
import { Added } from '@/components/code'
import { Edge, useWidth } from '@/components/resize'
import { Button } from '@/components/ui/button'
import { Documents, Pictures, WithLinks } from '@/components/viewer'
import type { ChatFile, ChatPicture, Provider } from '@/lib/api'
import { aiName, followsEnd, plural } from '@/lib/format'
import { cn } from '@/lib/utils'

export type Panel = { id: string; name: string; /** Needs more room, like code next to code. */ roomy?: boolean; /** A narrow one, for a few facts. */ slim?: boolean; /** Does its own scrolling. */ whole?: boolean; view: ReactNode }

// Whether the panel was left open is kept in this browser, apart for a narrow window, where it leaves the story little room.
const narrow = () => window.innerWidth < 1024
const openKey = () => (narrow() ? 'orkovo-side-narrow' : 'orkovo-side')
const leftOpen = () => (localStorage.getItem(openKey()) ?? (narrow() ? 'closed' : 'open')) === 'open'

/** Which part of the panel on the right is open. With `asked`, the address names it, so it is open in any case. */
export function useSide(start: string, asked = false) {
  const [side, setSide] = useState(() => ({ tab: start, open: asked || leftOpen(), big: false, flipped: false }))
  return {
    ...side,
    show: (tab: string) => setSide((now) => ({ ...now, tab, open: true, flipped: false })),
    flip: () => {
      localStorage.setItem(openKey(), side.open ? 'closed' : 'open')
      setSide((now) => ({ ...now, open: !side.open, big: false, flipped: true }))
    },
    grow: () => setSide((now) => ({ ...now, big: !now.big })),
  }
}
export type Side = ReturnType<typeof useSide>

/** In the top line while the panel is closed, and in the panel while it is open. The focus goes along. */
export const SideButton = ({ side }: { side: Side }) => (
  <Button autoFocus={side.flipped} variant="ghost" size="icon-sm" aria-pressed={side.open} aria-label={side.open ? 'Close the side panel' : 'Open the side panel'} title={side.open ? 'Close the side panel' : 'Open the side panel'} onClick={side.flip} className="rounded-[9px] text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground"><PanelRightIcon /></Button>
)

/** What was said and done on the left, and the thing itself on the right, up to the top of the window. */
export function Split({ side, panels, label, top, children }: { side: Side; panels: Panel[]; label: string; /** The top line, over the left part only. */ top: ReactNode; children: ReactNode }) {
  const panel = panels.find(({ id }) => id === side.tab) ?? panels[0]
  const open = side.open && panel
  // The slim panel has a width of its own, so one that was dragged wide for code does not widen it.
  const wide = useWidth('panel'), thin = useWidth('overview')
  const [width, setWidth] = panel?.slim ? thin : wide
  return (
    // Where there is no room for both, the open panel takes all under the top line.
    <div className="@container/split flex min-h-0 flex-1">
      <div className={cn('flex min-h-0 min-w-0 flex-1', open && (side.big ? 'flex-col' : '@max-[40rem]/split:flex-col'))}>
        <div className={cn('flex min-w-0 flex-col', !open ? 'min-h-0 flex-1' : side.big ? 'shrink-0' : 'min-h-0 flex-1 @max-[40rem]/split:flex-none')}>
          {top}
          <section aria-label={label} className={cn('flex min-h-0 flex-1 flex-col', open && (side.big ? 'hidden' : '@max-[40rem]/split:hidden'))}>{children}</section>
        </div>
        {open && (
          <aside aria-label="Result" style={!side.big && width ? { width: `min(${width}px, calc(100% - 360px))` } : undefined} className={cn('relative flex min-h-0 min-w-0 flex-col', side.big ? 'flex-1' : ['border-l @max-[40rem]/split:w-full! @max-[40rem]/split:flex-1 @max-[40rem]/split:border-l-0', !width && (panel.slim ? 'w-[300px]' : panel.roomy ? 'w-[min(640px,56%)]' : 'w-[min(520px,50%)]')])}>
            {!side.big && <Edge side="left" label="Width of the side panel" min={panel.slim ? 260 : 320} max={(part) => part.parentElement!.clientWidth - 360} width={width} onWidth={setWidth} className="@max-[40rem]/split:hidden" />}
            <div className="flex min-h-12 shrink-0 items-center gap-0.5 border-b px-2.5 py-1">
              <div className="flex min-w-0 flex-1 flex-wrap gap-0.5">{panels.map(({ id, name }) => <Tab key={id} on={id === panel.id} onClick={() => side.show(id)}>{name}</Tab>)}</div>
              {(side.big || !panel.slim) && <Button variant="ghost" size="icon-sm" aria-label={side.big ? 'Make smaller' : 'Enlarge'} title={side.big ? 'Make smaller' : 'Enlarge'} onClick={side.grow} className={cn('shrink-0 rounded-[9px] text-muted-foreground', !side.big && '@max-[40rem]/split:hidden')}>{side.big ? <Minimize2Icon /> : <Maximize2Icon />}</Button>}
              <SideButton side={side} />
            </div>
            <div key={panel.id} tabIndex={0} role="region" aria-label={panel.name} className={cn('min-h-0 flex-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset', !panel.whole && 'overflow-y-auto [scrollbar-width:thin]')}>{panel.view}</div>
          </aside>
        )}
      </div>
    </div>
  )
}

/** Which panel of a chat is open. Each chat starts with none, and nothing is kept. */
export function usePanel() {
  const [panel, setPanel] = useState({ id: '', big: false })
  return {
    ...panel,
    show: (id: string) => setPanel((now) => ({ id, big: now.id === id && now.big })),
    flip: (id: string) => setPanel((now) => ({ id: now.id === id ? '' : id, big: false })),
    grow: () => setPanel((now) => ({ ...now, big: !now.big })),
    close: () => setPanel({ id: '', big: false }),
  }
}
type ChatPanels = ReturnType<typeof usePanel>

type ChatPanel = { id: string; name: string; /** Its width until it is dragged. */ width: number; /** Does its own scrolling. */ whole?: boolean; view: ReactNode }

/** The top bar of a chat over all of it, the chat under it, and the open panel on the right, or over the chat where there is little room. */
export function Beside({ side, panels, top, children }: { side: ChatPanels; panels: ChatPanel[]; top: ReactNode; children: ReactNode }) {
  const panel = panels.find(({ id }) => id === side.id)
  const box = useRef<HTMLDivElement>(null)
  const close = () => {
    // Its button in the top bar gets the focus back.
    box.current?.querySelector<HTMLElement>(`[data-panel="${side.id}"]`)?.focus()
    side.close()
  }
  return (
    <div ref={box} className="@container/chat flex min-h-0 flex-1 flex-col [--column:860px]">
      {top}
      <div className="relative flex min-h-0 flex-1">
        {/* The panel comes first here and is shown on the right, so Tab goes from its button into it. */}
        {panel && <Aside key={panel.id} panel={panel} big={side.big} onGrow={side.grow} onClose={close} />}
        {panel && !side.big && <button type="button" tabIndex={-1} aria-label="Close the panel" onClick={close} className="absolute inset-0 z-20 cursor-default bg-black/20 @min-[56rem]/chat:hidden" />}
        {/* Hidden and not taken away, so what was typed stays. */}
        <section aria-label="Chat" className={cn('flex min-w-0 flex-1 flex-col', side.big && panel && 'hidden')}>{children}</section>
      </div>
    </div>
  )
}

function Aside({ panel, big, onGrow, onClose }: { panel: ChatPanel; big: boolean; onGrow: () => void; onClose: () => void }) {
  const [width, setWidth] = useWidth(`chat-${panel.id}`)
  // On the whole page: after a press on its button, the focus is on that button, or nowhere, as in Safari.
  useEffect(() => {
    // A pop-up, a menu or a question takes Esc for itself first, and the message box keeps it.
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented && !(event.target as Element).matches('textarea, input')) onClose() }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  })
  return (
    <aside
      aria-label={panel.name}
      style={big ? undefined : { '--wide': width ? `${width}px` : undefined, '--start': `${panel.width}px` } as CSSProperties}
      className={cn('relative order-last flex min-h-0 min-w-0 flex-col bg-background', big ? 'flex-1' : 'w-[min(var(--wide,var(--start)),calc(100%-360px))] shrink-0 border-l @max-[56rem]/chat:absolute @max-[56rem]/chat:inset-y-0 @max-[56rem]/chat:right-0 @max-[56rem]/chat:z-30 @max-[56rem]/chat:w-[min(var(--wide,var(--start)),100%)] @max-[56rem]/chat:shadow-xl')}
    >
      {!big && <Edge side="left" label="Width of the panel" min={320} max={(part) => part.parentElement!.clientWidth - 360} width={width} onWidth={setWidth} className="@max-[56rem]/chat:hidden" />}
      <div className="flex min-h-12 shrink-0 items-center gap-0.5 border-b py-1 pr-2.5 pl-4">
        <h2 className="min-w-0 flex-1 truncate text-sm font-medium">{panel.name}</h2>
        <Button variant="ghost" size="icon-sm" aria-label={big ? 'Make smaller' : 'Enlarge'} title={big ? 'Make smaller' : 'Enlarge'} onClick={onGrow} className="rounded-[9px] text-muted-foreground">{big ? <Minimize2Icon /> : <Maximize2Icon />}</Button>
        <Button variant="ghost" size="icon-sm" aria-label="Close the panel" title="Close the panel" onClick={onClose} className="rounded-[9px] text-muted-foreground"><XIcon /></Button>
      </div>
      <div tabIndex={0} role="region" aria-label={panel.name} className={cn('min-h-0 flex-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset', !panel.whole && 'overflow-y-auto [scrollbar-width:thin]')}>{panel.view}</div>
    </aside>
  )
}

/** Keeps the newest line in view, until the person scrolls up to read. */
export function useEnd(on = true) {
  const box = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const atEnd = useRef(on)
  const top = useRef(0)
  const measure = () => {
    const { current } = box
    if (!on || !current) return
    atEnd.current = followsEnd(atEnd.current, top.current, current)
    top.current = current.scrollTop
  }
  useEffect(() => {
    if (!on || !box.current || !inner.current) return
    const { current } = box
    atEnd.current = true
    const follow = new ResizeObserver(() => {
      if (!atEnd.current) return
      current.scrollTop = current.scrollHeight
      top.current = current.scrollTop
    })
    follow.observe(current)
    follow.observe(inner.current)
    return () => follow.disconnect()
  }, [on])
  return { box, inner, atEnd, measure }
}
export type End = ReturnType<typeof useEnd>

/** Draws what comes above the part in view, and keeps that part where it is. Safari does not do this by itself. */
export function keepPlace(box: Element, draw: () => void) {
  const below = box.scrollHeight - box.scrollTop
  flushSync(draw)
  box.scrollTo({ top: box.scrollHeight - below, behavior: 'instant' })
}

const COLUMN = 'mx-auto w-full max-w-[var(--column,720px)]'
/** Keeps the story and the message box in line, with or without a scroll bar. */
const EDGES = 'px-6 [scrollbar-gutter:stable_both-edges] [scrollbar-width:thin]'
export function Log({ end, gap = 'gap-3.5 pt-3 pb-6', onClick, children }: { end: End; gap?: string; onClick?: (event: MouseEvent<HTMLElement>) => void; children: ReactNode }) {
  return (
    <div
      ref={end.box as RefObject<HTMLDivElement>} role="log" aria-label="Conversation" tabIndex={0} onScroll={end.measure}
      // Opening something in here must not make the page jump to the end.
      onClickCapture={() => { end.atEnd.current = false; setTimeout(end.measure, 100) }}
      onClick={onClick}
      // `relative` keeps the words for screen readers inside, so that they never push the whole page up.
      className={cn(EDGES, 'relative flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset')}
    >
      {/* A short story sits at the bottom, by the box. A long one scrolls as before. */}
      <div ref={end.inner as RefObject<HTMLDivElement>} className={cn(COLUMN, 'mt-auto flex shrink-0 flex-col', gap)}>{children}</div>
    </div>
  )
}
/** Above the story: what stays in view. */
export const Top = ({ children }: { children: ReactNode }) => <div className={cn(EDGES, 'shrink-0 overflow-hidden border-b py-2.5')}><div className={cn(COLUMN, '@container flex flex-col gap-2')}>{children}</div></div>
/** Under the story, where the person writes. */
export const Foot = ({ children }: { children: ReactNode }) => <div className={cn(EDGES, 'shrink-0 overflow-hidden pt-1 pb-4')}><div className={COLUMN}>{children}</div></div>

/** The name above what an AI says, where it starts to speak. */
export const Who = ({ provider, shown }: { provider?: Provider; /** More than one AI speaks here. */ shown?: boolean }) => <p data-who className={shown ? 'mt-1 flex items-center gap-2 text-[13px] leading-5 font-semibold' : 'sr-only'}>{shown && <AiTile provider={provider} />}{aiName(provider)}</p>

const LONG = 1500
/** What the person said: on the right, on grey. */
export function Mine({ text, files, pictures, documents, under, children }: { text: string; files?: string[]; pictures?: ChatPicture[]; documents?: ChatFile[]; under?: ReactNode; /** Above the words. */ children?: ReactNode }) {
  const [all, setAll] = useState(text.length <= LONG)
  return (
    // The pictures and links from here to the next one of these belong together.
    <div data-mine className="mt-1 flex flex-col items-end gap-1">
      <p className="sr-only">You</p>
      {children}
      {pictures && <Pictures large items={pictures} className={pictures.length > 1 ? 'max-w-[min(80%,400px)]' : 'max-w-[80%] justify-end'} />}
      {documents && <Documents items={documents} className={documents.length > 1 ? 'max-w-[min(82%,400px)]' : 'max-w-[min(82%,240px)]'} />}
      <div hidden={!text && !files} className="max-w-[80%] rounded-[14px] bg-muted px-3.5 py-[9px] text-sm leading-[1.65]">
        <p className="wrap-anywhere whitespace-pre-wrap"><WithLinks text={all ? text : `${text.slice(0, LONG).trimEnd()}…`} /></p>
        {!all && <button type="button" className="mt-1 text-[13px] font-medium underline underline-offset-4" onClick={() => setAll(true)}>Show all of it</button>}
        {files?.map((name, at) => <p key={at} className="mt-1 flex items-center gap-1.5 text-[13px]"><FileIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" /><span className="wrap-anywhere">{name}</span></p>)}
      </div>
      {under && <span className="text-xs text-muted-foreground">{under}</span>}
    </div>
  )
}
/** What an AI did, one line each. */
export const Did = ({ items }: { items: { text: string; failed?: boolean }[] }) => <ul className="mt-1.5 mb-1 ml-1.5 flex flex-col gap-1.5 border-l pl-4 text-[13px] text-muted-foreground">{items.map((item, at) => <li key={at} className={cn('wrap-anywhere', item.failed && 'text-tone-red-fg')}>{item.text}</li>)}</ul>
/** Something that went wrong, in the story. */
export const Trouble = ({ children }: { children: ReactNode }) => <div className="flex gap-2.5 text-sm leading-6"><TriangleAlertIcon aria-hidden className="mt-1 size-4 shrink-0 text-tone-amber-fg" /><div className="min-w-0 flex-1 wrap-anywhere">{children}</div></div>
/** What happens at this moment. */
export const NowLine = ({ live = true, children }: { live?: boolean; children: ReactNode }) => <div className="flex min-h-7 items-center gap-2.5 text-[13px] text-muted-foreground"><span aria-hidden className={cn('size-2 shrink-0 rounded-full', live ? 'bg-tone-blue motion-safe:animate-live' : 'bg-ring')} /><div className="min-w-0 wrap-anywhere">{children}</div></div>
/** Opens the changes on the right. */
export function FilesRow({ count, added, removed, onClick }: { count: number; added: number; removed: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-11 w-full items-center gap-3 rounded-xl border px-3.5 py-2 text-left text-sm outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50">
      <span className="font-medium">{plural(count, 'changed file')}</span><Added added={added} removed={removed} />
      <span className="ml-auto flex items-center gap-1.5 text-[13px] text-muted-foreground">See changes<ChevronRightIcon aria-hidden className="size-3.5" /></span>
    </button>
  )
}
