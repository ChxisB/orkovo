// Parts of the window that can be dragged wider or narrower.
import { useEffect, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { cn } from '@/lib/utils'

/** The width someone dragged a part to, kept for the next visit. Nothing until they do. */
export function useWidth(name: string) {
  const key = `orkovo-width-${name}`
  const [width, setWidth] = useState(() => Number(localStorage.getItem(key)) || undefined)
  const change = (next?: number) => {
    if (next) localStorage.setItem(key, String(next))
    else localStorage.removeItem(key)
    setWidth(next)
  }
  return [width, change] as const
}

const BY_KEY: Record<string, number> = { ArrowLeft: -16, ArrowRight: 16 }

type Props = {
  /** Which edge of its part it is on. */ side: 'left' | 'right'
  label: string; min: number
  /** The widest the part may get at this moment. */ max: (part: HTMLElement) => number
  width?: number; onWidth: (width?: number) => void; className?: string
}

/** The edge of a part, to drag. The arrow keys do the same, and two clicks put it back. */
export function Edge({ side, label, min, max, width, onWidth, className }: Props) {
  // A part can close while its edge is held.
  useEffect(() => () => void delete document.documentElement.dataset.resizing, [])
  const grows = side === 'right' ? 1 : -1
  // The edge sits in the part that it changes: the nearest one around it with a position.
  const from = (edge: HTMLElement) => {
    const part = edge.offsetParent as HTMLElement
    const start = part.getBoundingClientRect().width
    return (moved: number) => onWidth(Math.round(Math.max(min, Math.min(max(part), start + moved * grows))))
  }
  const drag = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    const edge = event.currentTarget
    const at = event.clientX
    const change = from(edge)
    const move = (next: globalThis.PointerEvent) => change(next.clientX - at)
    edge.setPointerCapture(event.pointerId)
    document.documentElement.dataset.resizing = ''
    edge.addEventListener('pointermove', move)
    edge.addEventListener('lostpointercapture', () => { edge.removeEventListener('pointermove', move); delete document.documentElement.dataset.resizing }, { once: true })
  }
  const press = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!BY_KEY[event.key]) return
    event.preventDefault()
    from(event.currentTarget)(BY_KEY[event.key])
  }
  return (
    <div
      role="separator" aria-orientation="vertical" aria-label={label} aria-valuenow={width} aria-valuemin={min} tabIndex={0} title="Drag to change the width. Two clicks put it back."
      onPointerDown={drag} onKeyDown={press} onDoubleClick={() => onWidth(undefined)}
      className={cn('absolute inset-y-0 z-20 w-2 cursor-col-resize touch-none outline-none after:absolute after:inset-y-3 after:left-1/2 after:w-0.5 after:-translate-x-1/2 after:rounded-full hover:after:bg-ring/50 focus-visible:after:bg-ring', side === 'left' ? 'left-0' : 'right-0', className)}
    />
  )
}
