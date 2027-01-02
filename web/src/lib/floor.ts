// The sums of the factory floor: where the machines stand and how the belts run. Nothing is drawn here.
import type { Step, Task } from '@/lib/api'
import { loopOf } from './format.ts'

export type Point = { x: number; y: number }
export type Place = Point & { row: number }

const TAN = Math.tan(Math.PI / 6)
const ROW = 160
// A turn at the end of a row goes this far round the side of its machine.
const SIDE = 146
const LEAST = 140
const MOST = 200

/** Rows that go there and back, as many machines wide as there is room for. In less room than that, the floor is wider
 *  than the view and scrolls. */
export function layout(count: number, width: number, height: number) {
  const columns = Math.min(count, Math.max(2, Math.min(7, Math.floor((width - 100) / 165))))
  const rows = Math.ceil(count / columns)
  const side = rows > 1 ? SIDE : 70
  // One machine alone has no gap, but its button is still as wide as one would allow.
  const gap = columns > 1 ? Math.max(LEAST, Math.min(MOST, (width - 2 * side) / (columns - 1))) : MOST
  const wide = Math.max(width, 2 * side + gap * (columns - 1))
  const tall = Math.max(height, 112 + (rows - 1) * ROW + 110)
  const left = (wide - gap * (columns - 1)) / 2
  // In the middle, a little high as the names hang below.
  const top = Math.max(112, (tall - (rows - 1) * ROW) / 2 - 30)
  const places: Place[] = Array.from({ length: count }, (_, at) => {
    const row = Math.floor(at / columns), column = at % columns
    return { x: left + (row % 2 ? columns - 1 - column : column) * gap, y: top + row * ROW, row }
  })
  return { places, width: wide, height: tall, gap }
}

export function toward(from: Point, to: Point, far: number): Point {
  const distance = Math.hypot(to.x - from.x, to.y - from.y) || 1
  return { x: from.x + ((to.x - from.x) / distance) * far, y: from.y + ((to.y - from.y) / distance) * far }
}
/** The return belts run this much above the others. */
export const up = (point: Point, by = 28): Point => ({ x: point.x, y: point.y - by })
/** Two machines of one row are joined by a V under them, and the end of a row by a turn round the side. */
export const corner = (a: Place, b: Place): Point =>
  a.row === b.row ? { x: (a.x + b.x) / 2, y: a.y + (Math.abs(b.x - a.x) / 2) * TAN } : { x: a.x + ((a.row % 2 ? -1 : 1) * (b.y - a.y)) / 2 / TAN, y: (a.y + b.y) / 2 }
/** Every point of a belt: machine, corner, machine, corner and so on. */
export const route = (places: Place[]) => places.flatMap((place, at): Point[] => (at ? [corner(places[at - 1], place), place] : [place]))

const bend = (points: Point[], at: number) => [toward(points[at], points[at - 1], 30), points[at], toward(points[at], points[at + 1], 30)]
/** The line of a belt, with round corners. */
export function path(points: Point[]) {
  if (points.length < 2) return ''
  const to = ({ x, y }: Point) => `${x} ${y}`
  const bends = points.slice(1, -1).map((_, at) => {
    const [a, b, c] = bend(points, at + 1)
    return `L${to(a)}Q${to(b)} ${to(c)}`
  })
  return `M${to(points[0])}${bends.join('')}L${to(points.at(-1)!)}`
}
/** The same points with each corner rounded the way the belt is, so that work stays on it. */
export const rounded = (points: Point[]) => points.flatMap((point, at) => {
  if (!at || at === points.length - 1) return [point]
  const [a, b, c] = bend(points, at)
  return [a, { x: (a.x + 2 * b.x + c.x) / 4, y: (a.y + 2 * b.y + c.y) / 4 }, c]
})

/** One way back for each step that work goes back to, from it to the furthest check that returns there. As in the flow,
 *  a step only goes back to an earlier one. */
export function lanes(steps: Pick<Step, 'id' | 'back'>[]) {
  const found = new Map<number, number[]>()
  steps.forEach((step, at) => {
    const target = steps.slice(0, at).findIndex((item) => item.id === step.back)
    if (target >= 0) found.set(target, [...(found.get(target) ?? []), at])
  })
  return [...found].map(([from, checks]) => ({ from, to: checks.at(-1)!, checks }))
}

/** The check that sent the work back to the step it is in. `loopOf` names the first check that ever did, which is not
 *  the one when several go back to the same step, so the runs say which. */
export function sentBy(task: Task) {
  const at = task.steps.findIndex((step) => step.id === task.step)
  if (at < 0 || !loopOf(task)) return
  const run = task.runs.findLast((item) => item.found && task.steps.findIndex((step) => step.id === item.step && step.back === task.step) > at)
  return run && task.steps.find((step) => step.id === run.step)
}
