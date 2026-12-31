import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Spinner } from '@/components/ui/spinner'
import { request, type AppOn, type Check, type LiveWindow, type Phone, type Task, type Try } from '@/lib/api'
import { cn } from '@/lib/utils'

export const RUNS_ON: Record<AppOn, string> = { android: 'Android', iphone: 'iPhone', desktop: 'this computer' }
export const isPhone = (view?: string): view is Phone => view === 'android' || view === 'iphone'
/** What a click on this part points at, for "Point at a problem". */
export type Target = { view?: LiveWindow['key']; check?: string; step?: string }
export const target = (value: Target) => ({ 'data-target': JSON.stringify(value) })

type Input = { type: 'down' | 'up' | 'move' | 'scroll' | 'text' | 'key' | 'choose'; x?: number; y?: number; down?: boolean; dy?: number; text?: string; key?: string; held?: Record<string, boolean>; ref?: number }
type Choices = { ref: number; options: { text: string; on: boolean }[]; x: number; y: number }

/** Sends what the person does, one after the other. What comes in while one is on its way is put together. */
function useHands(at: string, view: string) {
  const line = useRef<Input[]>([])
  const busy = useRef(false)
  const [choices, setChoices] = useState<Choices>()
  async function put(input: Input) {
    const last = line.current.at(-1)
    if (last?.type === input.type && input.type === 'move' && last.down === input.down) Object.assign(last, input)
    else if (last?.type === input.type && input.type === 'scroll') Object.assign(last, { ...input, dy: last.dy! + input.dy! })
    else if (last?.type === input.type && input.type === 'text') last.text += input.text!
    else line.current.push(input)
    if (busy.current) return
    busy.current = true
    for (let next = line.current.shift(); next; next = line.current.shift()) {
      try {
        const answer = await request<{ list?: Omit<Choices, 'x' | 'y'> }>('POST', `${at}/live`, { do: 'input', view, ...next })
        if (answer.list) setChoices({ ...answer.list, x: next.x!, y: next.y! })
      } catch (problem) {
        line.current = []
        toast.error((problem as Error).message)
      }
    }
    busy.current = false
  }
  return { put, choices, setChoices }
}

/** What is open now, as it moves. With `hands` the person can press, scroll and type in it. */
export function Screen({ task, at = `/tasks/${task}`, window: { key, shape }, hands, name, className }: { /** The id of a task, or of a chat, which has its own `at`. */ task: string; at?: string; window: LiveWindow; hands: boolean; name: string; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [ready, setReady] = useState(false)
  const { put, choices, setChoices } = useHands(at, key)
  const send = useRef(put)
  useEffect(() => void (send.current = put))

  useEffect(() => {
    let gone = false
    let asking = new AbortController()
    let seen = () => {}
    // A page that nobody sees asks for no pictures: they cost battery, and asking keeps the view open.
    const turned = () => (document.hidden ? asking.abort() : seen())
    document.addEventListener('visibilitychange', turned)
    async function follow() {
      let after = 0
      while (!gone) {
        if (document.hidden) {
          await new Promise<void>((go) => (seen = go))
          after = 0 // the newest one, also when the view was closed and opened again meanwhile
          continue
        }
        asking = new AbortController()
        const response = await fetch(`/live/${task}/picture/${key}?after=${after}`, { signal: asking.signal }).catch(() => null)
        if (asking.signal.aborted) continue
        if (response?.status !== 200) {
          await new Promise((go) => setTimeout(go, response?.ok ? 300 : 2000))
          continue
        }
        after = Number(response.headers.get('X-Picture'))
        const picture = await response.blob().then(createImageBitmap).catch(() => null)
        const to = canvas.current
        if (!picture || !to || gone) continue
        if (to.width !== picture.width || to.height !== picture.height) Object.assign(to, { width: picture.width, height: picture.height })
        to.getContext('2d')!.drawImage(picture, 0, 0)
        picture.close()
        setReady(true)
      }
    }
    follow()
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', turned)
      asking.abort()
      seen()
    }
  }, [task, key])

  // React listens to the wheel in a way that cannot keep the page itself from scrolling.
  useEffect(() => {
    const el = canvas.current
    if (!el || !hands) return
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      send.current({ type: 'scroll', ...spot(event, el), dy: event.deltaMode ? event.deltaY * 32 : event.deltaY })
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [hands])

  const spot = (event: { clientX: number; clientY: number }, el: Element) => {
    const { left, top, width, height } = el.getBoundingClientRect()
    return { x: Math.min(Math.max((event.clientX - left) / width, 0), 1), y: Math.min(Math.max((event.clientY - top) / height, 0), 1) }
  }
  const press = (type: 'down' | 'up') => (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.button) return
    if (type === 'down') event.currentTarget.setPointerCapture(event.pointerId)
    put({ type, ...spot(event, event.currentTarget) })
  }
  // shortcut: letters made of two keys (´ and e) and Asian input do not get through, that needs a hidden text field
  function type(event: KeyboardEvent<HTMLCanvasElement>) {
    const { key: name, shiftKey: shift, ctrlKey: ctrl, altKey: alt, metaKey: meta } = event
    if ((ctrl || meta) && name.toLowerCase() === 'v') return
    if (['Shift', 'Control', 'Alt', 'Meta', 'Dead', 'Process', 'CapsLock'].includes(name)) return
    event.preventDefault()
    if (name === 'Escape') event.currentTarget.blur()
    put(name.length === 1 && !ctrl && !meta ? { type: 'text', text: name } : { type: 'key', key: name, held: { shift, ctrl, alt, meta } })
  }
  // An app is only told where the mouse is while it is pressed, a website all the time.
  const touch = key !== 'website'
  return (
    <div className={cn('relative', className)} style={{ aspectRatio: `${shape[0]} / ${shape[1]}` }}>
      <canvas
        ref={canvas} {...target({ view: key })}
        role={hands ? 'application' : 'img'} aria-label={hands ? `${name}. Press, scroll and type in it. Escape gives the keyboard back.` : `${name}, live`} tabIndex={hands ? 0 : undefined}
        className={cn('block size-full touch-none rounded-[inherit] outline-none', hands && 'focus-visible:ring-3 focus-visible:ring-ring/60', hands && touch && 'cursor-pointer')}
        {...(hands && {
          onPointerDown: press('down'), onPointerUp: press('up'), onPointerCancel: press('up'), onKeyDown: type,
          onPointerMove: (event: PointerEvent<HTMLCanvasElement>) => (event.buttons || !touch) && put({ type: 'move', ...spot(event, event.currentTarget), down: Boolean(event.buttons) }),
          onPaste: (event) => put({ type: 'text', text: event.clipboardData.getData('text') }),
        })}
      />
      {!ready && <p className="absolute inset-0 flex items-center justify-center gap-2 text-[13px] text-muted-foreground"><Spinner />Opening</p>}
      {choices && (
        // Closes with Escape, and as soon as the person goes on somewhere else. Without the mouse line Safari would close it before a click counts.
        <div onKeyDown={(event) => event.key === 'Escape' && (event.stopPropagation(), setChoices(undefined))} onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && setChoices(undefined)} onMouseDown={(event) => event.preventDefault()}>
          <button type="button" aria-label="Close the list" className="absolute inset-0 cursor-default rounded-[inherit]" onClick={() => setChoices(undefined)} />
          <ul className="absolute z-10 max-h-56 min-w-40 overflow-y-auto rounded-lg border bg-popover p-1 text-[13px] text-popover-foreground shadow-lg" style={{ left: `min(${choices.x * 100}%, calc(100% - 170px))`, ...(choices.y < 0.6 ? { top: `${choices.y * 100}%` } : { bottom: `${(1 - choices.y) * 100}%` }) }}>
            {choices.options.map((option, at) => (
              <li key={at}><button type="button" autoFocus={option.on || (!at && !choices.options.some(({ on }) => on))} className={cn('w-full rounded-md px-2.5 py-1.5 text-left hover:bg-muted focus-visible:bg-muted', option.on && 'font-medium')} onClick={() => { put({ type: 'choose', ref: choices.ref, text: option.text }); setChoices(undefined) }}>{option.text}</button></li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/** The words of a problem, next to the spot. `place` is in shares of what is around it. */
export function Spot({ place, note, bare }: { place?: Check['place']; note?: string; /** Without the ring. */ bare?: boolean }) {
  const { x, y, w, h } = place ?? { x: 0, y: 1, w: 0, h: 0 }
  const below = y + h < 0.72
  const right = x + w / 2 > 0.6
  return (
    <>
      {place && !bare && <span aria-hidden className="pointer-events-none absolute rounded-[10px] ring-3 ring-tone-red" style={w && h ? { left: `calc(${x * 100}% - 5px)`, top: `calc(${y * 100}% - 5px)`, width: `calc(${w * 100}% + 10px)`, height: `calc(${h * 100}% + 10px)` } : { left: `calc(${x * 100}% - 18px)`, top: `calc(${y * 100}% - 18px)`, width: 36, height: 36 }} />}
      {note && (
        <p
          className="pointer-events-none absolute z-[1] w-max max-w-[min(270px,92%)] rounded-[10px] bg-[#b01c1c] px-3 py-2 text-[13px] leading-[1.45] text-white shadow-lg wrap-anywhere"
          style={{
            ...(right ? { right: `max(4%, calc(${(1 - x - w) * 100}% - 5px))` } : { left: `max(4%, calc(${x * 100}% - 5px))` }),
            ...(below ? { top: `calc(${(y + h) * 100}% + 14px)` } : place ? { bottom: `calc(${(1 - y) * 100}% + 14px)` } : { bottom: 14 }),
          }}
        >{note}</p>
      )}
    </>
  )
}

/** A phone around a picture. */
function Frame({ phone, children }: { phone: Phone; children: ReactNode }) {
  return (
    <figure className="flex flex-col items-center gap-2.5">
      <figcaption className="text-[13px] font-medium">{RUNS_ON[phone]}</figcaption>
      <div className={cn('relative border border-white/10 bg-[#15171c] p-[9px] shadow-xl', phone === 'iphone' ? 'rounded-[46px]' : 'rounded-[34px]')}>
        <div className={cn('relative bg-[#0d0e11]', phone === 'iphone' ? 'rounded-[37px]' : 'rounded-[25px]')}>{children}</div>
      </div>
    </figure>
  )
}

/** Wide things fill the room, tall ones stop at `--tall`. */
export const fit = ([w, h]: [number, number]) => ({ aspectRatio: `${w} / ${h}`, width: `min(100%, calc(var(--tall) * ${w / h}))` })
const phoneFit = ([w, h]: [number, number]) => ({ aspectRatio: `${w} / ${h}`, width: `calc((var(--tall) - 60px) * ${w / h})` })

/** A website or an app: live, or as it was at one check. */
export function Stage({ task, item, check, open, hands, empty }: { task: Task; item: Try; /** Shows this one, and not what is open. */ check?: Check; open: LiveWindow[]; hands: boolean; empty: ReactNode }) {
  if (check?.shot) {
    const phone = isPhone(check.view) && check.view
    const inside = <><img key={check.at} {...target({ check: check.id })} src={`/live/${task.id}/${item.id}/${check.id}?at=${check.at}`} alt={`${item.name}: ${check.title}`} className="block size-full rounded-[inherit]" />{check.status === 'problem' && <Spot place={check.place} note={check.note} />}</>
    return phone
      ? <Frame phone={phone}><div className="relative rounded-[inherit]" style={phoneFit(check.shape!)}>{inside}</div></Frame>
      : <div className="relative rounded-xl border bg-white shadow-lg" style={fit(check.shape!)}>{inside}</div>
  }
  if (!open.length) return empty
  return open.map((window) => {
    const { key, shape } = window
    const screen = <Screen task={task.id} window={window} hands={hands && window.hands} name={isPhone(key) ? `${item.name} on ${RUNS_ON[key]}` : item.name} className="rounded-[inherit]" />
    if (!isPhone(key)) return <div key={key} className="rounded-xl border bg-white shadow-lg" style={fit(shape)}>{screen}</div>
    return <Frame key={key} phone={key}><div className="rounded-[inherit]" style={phoneFit(shape)}>{screen}</div></Frame>
  })
}
