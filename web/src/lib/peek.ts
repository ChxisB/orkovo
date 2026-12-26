import type { MouseEvent } from 'react'

/** The drawer listens for this. */
export const PEEK = 'orkovo-task'
export type Peek = { id: string; /** The sub-task to start at. */ part?: string }

/** For a link to a task. A plain click shows it in a drawer at the side, and any other click does what a link does. */
export const peek = (id: string, part?: string) => (event: MouseEvent) => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  dispatchEvent(new CustomEvent<Peek>(PEEK, { detail: { id, part } }))
}
