// The factory floor of a task: a machine for each step, seen from above at an angle, with belts between them and a way
// back for the checks. The sums are in lib/floor.ts. All that is shown comes from the task.
import { createElement, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { XIcon } from 'lucide-react'
import { Chip, Word } from '@/components/bits'
import { Ran } from '@/components/task-story'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useViewer } from '@/components/viewer'
import { request, type ChatPicture, type FullTask, type Run, type Step, type Task } from '@/lib/api'
import { corner, lanes, layout, path, rounded, route, sentBy, toward, up, type Point } from '@/lib/floor'
import { clock, questionsOf, STATUS, statusNow, statusOf, stepIcon, stepName, stepSetup, stepState, type Tone } from '@/lib/format'
import { cn } from '@/lib/utils'

type Is = 'todo' | 'done' | 'working' | 'fixing' | 'waiting' | 'found' | 'failed' | 'stopped' | 'held' | 'sent'
type Look = { is: Is; label: string; tone: Tone }

function lookOf(task: Task, index: number, sender?: Step): Look {
  const step = task.steps[index]
  if (step === sender) return { is: 'sent', label: 'Sent back', tone: 'amber' }
  const state = stepState(task, index)
  if (state === 'done') return { is: 'done', label: 'Done', tone: 'green' }
  if (state === 'later') return { is: 'todo', label: 'Not started', tone: 'plain' }
  if (state === 'failed') return { is: 'failed', label: 'Failed', tone: 'red' }
  const status = statusOf(task)
  if (state === 'answer') {
    const found = task.runs.some((run) => run.step === step.id && run.status === 'waiting' && run.question?.kind === 'problem')
    return found ? { is: 'found', label: 'Found a problem', tone: 'red' } : { is: 'waiting', ...STATUS[status] }
  }
  if (status === 'working') return sender ? { is: 'fixing', label: 'Fixing', tone: 'amber' } : { is: 'working', label: 'Working', tone: 'blue' }
  return { is: status === 'held' || status === 'limit' ? 'held' : 'stopped', ...statusNow(task) }
}

const SIGNS: Record<Is, ReactNode> = {
  todo: null,
  done: <path d="M-4.5 .5l3 3 6-6.5" />,
  working: <path d="M-4 0h.01M0 0h.01M4 0h.01" style={{ strokeWidth: 2.8 }} />,
  waiting: <text y="4.3">?</text>,
  fixing: <path d="M3.6-2.6A4.4 4.4 0 1 0 4.4 1M4.6-5v2.8H1.8" />,
  sent: <path d="M-1-4l-4 4 4 4M-5 0h10" />,
  found: <path d="M0-4.5v5M0 4h.01" style={{ strokeWidth: 2.4 }} />,
  failed: <path d="M0-4.5v5M0 4h.01" style={{ strokeWidth: 2.4 }} />,
  stopped: <path d="M-3-3h6v6h-6z" />,
  held: <path d="M-2-3.5v7M2-3.5v7" />,
}
const DOES: Record<string, string> = {
  plan: 'Turns the task into a plan.', build: 'Does the work in the plan.', review: 'Reads the work and looks for mistakes.', security: 'Looks for security holes.',
  test: 'Runs the tests.', docs: 'Writes down what changed.', ship: 'Sends the finished work out.',
}
const does = (step: Step) => DOES[step.kind] ?? 'One of your own steps.'
const GATES = ['review', 'security', 'test']

type Spot = [u: number, v: number, z: number]
const iso = (u: number, v: number, z = 0) => [(u - v) * 0.866, (u + v) * 0.5 - z]
const flat = (x: number, y: number) => `matrix(.866 .5 -.866 .5 ${x} ${y})`
const line = (...spots: Spot[]) => `M${spots.map((spot) => iso(...spot).join(' ')).join('L')}`

/** A rounded block. Its middle is at u,v on the floor, its bottom at height z, with half sizes a and b and height h. */
function Block({ u = 0, v = 0, z = 0, a, b = a, h, r = 6, accent }: { u?: number; v?: number; z?: number; a: number; b?: number; h: number; r?: number; accent?: boolean }) {
  const [x, y] = iso(u, v, z), k = r * 0.293
  const [l, ly] = iso(-a + k, b - k), [rx, ry] = iso(a - k, -b + k), [fx, fy] = iso(a - k, b - k)
  const face = (high: number, name: string) => <rect className={name} x={-a} y={-b} width={2 * a} height={2 * b} rx={r} transform={flat(x, y - high)} />
  return (
    <g className={cn('solid', accent && 'accent')}>
      {face(0, 'side')}
      <path className="wall" d={`M${x + l} ${y + ly}L${x + rx} ${y + ry}v${-h}L${x + l} ${y + ly - h}z`} />
      <path className="edges" d={`M${x + l} ${y + ly}v${-h}M${x + rx} ${y + ry}v${-h}M${x + fx} ${y + fy}v${-h}`} />
      {face(h, 'top')}
    </g>
  )
}

/** What a sort of step looks like: what stands still, and what moves while it works. */
function machine(step: Step, done: boolean): { still: ReactNode; move?: 'bob' | 'lift' | 'scan'; moves?: ReactNode } {
  if (step.kind === 'plan') {
    // A box with a slot, and the ticket that goes into it.
    return {
      still: <><Block a={26} h={22} /><rect className="paper" x="-17" y="-4" width="34" height="8" rx="4" transform={flat(0, -22)} /><Block u={30} v={6} a={7} b={11} h={12} r={3} /></>,
      move: 'bob',
      moves: <><path className="paper" d={`${line([-13, 0, 26], [13, 0, 26], [13, 0, 62], [-13, 0, 62])}z`} /><path className="ink" d={line([-8, 0, 54], [7, 0, 54]) + line([-8, 0, 47], [3, 0, 47])} /><circle className="dot" cx={iso(5, 0, 36)[0]} cy={iso(5, 0, 36)[1]} r="3.5" /></>,
    }
  }
  if (step.kind === 'build') {
    // A stack of layers whose top lifts.
    return {
      still: <>{[0, 9, 18].map((z) => <Block key={z} z={z} a={24} h={6} />)}<path className="guide" d="M-38 -22v-20M38 -22v-20" /><Block u={4} v={27} a={9} b={4} h={15} r={2} /><Block u={27} v={4} a={4} b={9} h={15} r={2} /></>,
      move: 'lift',
      moves: <><Block z={40} a={24} h={4} accent /><path className="ink tone" d={line([-12, -6, 44], [10, -6, 44]) + line([-12, 4, 44], [2, 4, 44])} /></>,
    }
  }
  if (GATES.includes(step.kind)) {
    // A gate that the work goes through.
    return {
      still: <><Block a={25} h={4} /><Block v={-28} a={3.5} h={46} r={2} /><Block v={28} a={3.5} h={46} r={2} /><Block z={46} a={4.5} b={33} h={7} r={2} accent /></>,
      move: 'scan',
      moves: <path className="ink tone" d={line([0, -23, 40], [0, 23, 40])} />,
    }
  }
  if (step.kind === 'ship') {
    // The loading dock.
    return {
      still: <><Block a={37} b={20} h={7} r={4} /><path className="ink" opacity=".5" d={[-24, -12, 0, 12, 24].map((u) => line([u, -14, 7], [u, 14, 7])).join('')} /><Block u={-18} z={7} a={10} h={16} r={3} accent={done} />{done && <Block u={13} z={7} a={10} h={16} r={3} accent />}</>,
    }
  }
  const Icon = stepIcon(step)
  return { still: <><Block a={25} h={26} /><g className="sign" transform="translate(-11 -37)"><Icon width={22} height={22} strokeWidth={1.7} /></g></> }
}

// Each drawing is an element of its own, so that what moves is moved as a whole and the rest is not drawn again.
const Draw = ({ move, className, children }: { move?: string; className?: string; children: ReactNode }) => (
  <div className={cn('floor-part', move)}><svg className={cn('floor-draw', className)} width="140" height="150" viewBox="-70 -90 140 150">{children}</svg></div>
)
const Belt = ({ points, className }: { points: Point[]; className?: string }) =>
  points.length > 1 && <g className={cn('belt', className)}>{['edge', 'mat', 'slats'].map((part) => <path key={part} className={part} d={path(points)} />)}</g>

/** A small arrow on a belt, `part` of the way from one point to the next. */
function arrow(from: Point, to: Point, part: number) {
  const turn = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI
  return { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part, turn, move: toward({ x: 0, y: 0 }, { x: to.x - from.x, y: to.y - from.y }, 13) }
}
const Arrow = ({ turn, className }: { turn: number; className?: string }) => <path className={cn('chevron', className)} d="M-2.5-4L2.5 0L-2.5 4" transform={`rotate(${turn})`} />

/** The keyframes that carry a piece of work along some points. */
function ride(points: Point[]) {
  const far = [0]
  points.slice(1).forEach((point, at) => far.push(far[at] + Math.hypot(point.x - points[at].x, point.y - points[at].y)))
  const total = far.at(-1)!
  const to = ({ x, y }: Point) => `transform:translate(${x}px,${y}px)`
  const along = points.map((point, at) => `${(8 + (far[at] / total) * 80).toFixed(1)}%{${to(point)};opacity:1}`).join('')
  return { css: `@keyframes floor-ride{0%{${to(points[0])};opacity:0}${along}94%{${to(points.at(-1)!)};opacity:0}100%{${to(points[0])};opacity:0}}`, seconds: Math.max(2.6, total / 55) }
}

/** The same runs as the story shows, without the ones that only answered. */
const shows = (run: Run) => Boolean(run.startedAt && !run.answered && (run.childId || run.sessionId || run.answers.length || run.status !== 'queued'))

/** How one run went, as a mark, in words and as a colour. */
function markOf(task: Task, run: Run): [string, string, Tone] {
  if (run.status === 'running') return ['…', 'Working', 'blue']
  if (run.status === 'waiting') return run.question?.kind === 'problem' ? ['!', 'Found a problem', 'red'] : ['?', 'Needs your answer', 'amber']
  if (run.status === 'failed') return ['!', 'Failed', 'red']
  if (run.status === 'stopped') return ['■', 'Stopped', 'plain']
  if (run.status === 'queued') return ['‖', 'Waiting', 'plain']
  if (!run.found) return ['✓', 'Done', 'green']
  const back = task.steps.find((step) => step.id === run.step)?.back
  return task.runs.some((other) => other.step === back && other.round > run.round) ? ['←', 'Sent back', 'amber'] : ['!', 'Found a problem', 'red']
}

const FACTS = 'grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-2 gap-y-1 wrap-anywhere [&>dt]:text-muted-foreground'

/** What one machine did, opened by pressing it. */
function Detail({ task, full, step, look, sender, picked, left, onClose }: { task: Task; full?: FullTask | null; step: Step; look: Look; sender?: Step; picked: string; left: boolean; onClose: () => void }) {
  const { onClick, viewer } = useViewer(() => request<{ pictures: ChatPicture[] }>('GET', `/tasks/${task.id}/pictures`).then(({ pictures }) => pictures), { links: false })
  const heading = useId()
  const asked = questionsOf(task)
  // One that asks before it starts, such as before shipping, is there for its question.
  const runs = task.runs.filter((run) => run.step === step.id && (shows(run) || asked.includes(run))).reverse()
  const looped = task.runs.some((run) => run.step === step.id && run.round)
  const at = task.steps.indexOf(step)
  const back = task.steps.slice(0, at).find((item) => item.id === step.back)
  const returns = task.steps.slice(at + 1).filter((item) => item.back === step.id).map((item) => item.name)
  const made = task.loops[step.id]
  const way = back ? (step === sender ? `Went back to ${back.name}.` : `If it finds problems, the work goes back to ${back.name}.${made ? ` Loops so far: ${made}.` : ''}`)
    : returns.length ? `Problems from ${returns.join(', ')} come back here.` : ''
  return (
    <div role="dialog" aria-labelledby={heading} onClick={onClick} className={cn('absolute top-3 z-10 flex max-h-[calc(100%-1.5rem)] w-[min(300px,calc(100%-1.5rem))] flex-col gap-3 overflow-y-auto rounded-2xl border bg-card p-3.5 text-[13px] shadow-lg [scrollbar-width:thin] *:shrink-0', left ? 'left-3' : 'right-3')}>
      <header className="flex items-center gap-2">
        {createElement(stepIcon(step), { 'aria-hidden': true, className: 'size-4 shrink-0' })}
        <h2 id={heading} className="min-w-0 flex-1 text-sm font-semibold wrap-anywhere">{step.name}</h2>
        <Chip tone={look.tone}>{look.label}</Chip>
        <Button autoFocus variant="ghost" size="icon-xs" aria-label="Close" onClick={onClose}><XIcon /></Button>
      </header>
      {runs.map((run) => (
        <section key={run.id} className={cn('flex flex-col gap-1.5 border-t pt-2.5', picked === run.id && 'border-foreground')}>
          <dl className={FACTS}>
            {/* Who did a step in a related project is shown with the task there. */}
            {/* shortcut: the model and effort are what the step is set to now, as a run keeps only its agent. */}
            {!run.projectId && <><dt>Who</dt><dd>{stepSetup(step, run.by?.name ?? '')}</dd></>}
            {run.startedAt && <><dt>Started</dt><dd>{clock(run.startedAt)}</dd></>}
            {asked.includes(run) && (
              <>
                <dt>It asks</dt>
                <dd>{run.question!.text}{run.question!.kind === 'permission' && <span className="line-clamp-3 text-muted-foreground">{run.question!.about || run.question!.change?.file || run.question!.detail}</span>}</dd>
              </>
            )}
          </dl>
          {run.startedAt && <Ran task={task} run={run} start={false} answers={full?.runs.find((item) => item.id === run.id)?.asks} name={[looped && `Round ${run.round + 1}`, runs.some((other) => other !== run && other.round === run.round) && run.title].filter(Boolean).join(', ') || step.name} />}
          {run.status === 'running' && <p className="text-muted-foreground wrap-anywhere">{run.activity || 'Still working.'}</p>}
        </section>
      ))}
      {!runs.length && (
        <dl className={cn(FACTS, 'border-t pt-2.5')}>
          <dt>Who</dt><dd>{stepSetup(step)}</dd>
          <dt>What</dt><dd>{step.about || does(step)}</dd>
        </dl>
      )}
      {way && <p className="border-t pt-2.5 text-muted-foreground"><span aria-hidden>↺ </span>{way}</p>}
      {viewer}
    </div>
  )
}

export function FactoryFloor({ task, full }: { task: Task; full?: FullTask | null }) {
  const scroller = useRef<HTMLDivElement>(null)
  const stations = useRef(new Map<string, HTMLButtonElement>())
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [open, setOpen] = useState<{ id: string; run: string; left: boolean }>()
  useLayoutEffect(() => {
    const view = scroller.current!
    const watch = new ResizeObserver(() => setSize((old) => (old.width === view.clientWidth && old.height === view.clientHeight ? old : { width: view.clientWidth, height: view.clientHeight })))
    watch.observe(view)
    return () => watch.disconnect()
  }, [])

  const { places, width, height, gap } = layout(task.steps.length, size.width, size.height)
  const moving = statusOf(task) === 'working'
  const sender = sentBy(task)
  const at = Math.max(0, task.steps.findIndex((step) => step.id === task.step))
  const looks = task.steps.map((_, index) => lookOf(task, index, sender))

  // Where things stand comes into view when the floor is first shown, and when it moves on. News alone scrolls nothing.
  const { x, y } = places[at]
  const drawn = size.width > 0
  useEffect(() => {
    const view = scroller.current!
    view.scrollTo({ left: x - view.clientWidth / 2, top: y - view.clientHeight / 2 })
  }, [drawn, x, y])

  const show = (index: number, run = '') => {
    const view = scroller.current!
    const place = places[index]
    if (run) view.scrollTo({ left: place.x - view.clientWidth / 2, top: place.y - view.clientHeight / 2 })
    // It opens on the side away from its machine.
    setOpen({ id: task.steps[index].id, run, left: place.x - view.scrollLeft > view.clientWidth / 2 })
  }
  const close = () => {
    stations.current.get(open!.id)?.focus({ preventScroll: true })
    setOpen(undefined)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    // A tooltip or the picture viewer takes Escape for itself first.
    if (event.key !== 'Escape' || !open || event.defaultPrevented) return
    event.stopPropagation()
    close()
  }

  // The belt, used up to where the work got to.
  const belt = route(places)
  const last = looks.findLastIndex((look) => look.is === 'done')
  const fed = task.status === 'upcoming' ? 0 : Math.max(0, task.status === 'done' ? last : at) * 2
  const arrows = belt.slice(1).map((point, index) => ({ ...arrow(belt[index], point, index % 2 ? 0.32 : 0.68), on: moving && !sender && index >= fed - 2 && index < fed, tone: 'blue' as Tone }))

  // One way back for all the checks that return to the same step, each higher than the one before so that both show.
  const ways = lanes(task.steps).map(({ from, to, checks }, order) => {
    const sent = Boolean(sender) && checks.some((index) => task.steps[index] === sender)
    const made = (index: number) => task.loops[task.steps[index].id] ?? 0
    const check = sent ? sender! : task.steps[checks.reduce((best, index) => (made(index) > made(best) ? index : best))]
    const loops = task.loops[check.id] ?? 0
    const points = route(places.slice(from, to + 1)).map((point) => up(point, 28 + order * 18))
    // The name sits between two machines of one row, if it can one that neither of is at work.
    const level = Array.from({ length: to - from }, (_, index) => from + index).filter((index) => places[index].row === places[index + 1].row)
    const free = level.filter((index) => index !== at && index + 1 !== at)
    const pair = free.find((index) => index !== from) ?? free[0] ?? level[0] ?? from
    return {
      from, points,
      className: cn('lane', sent ? 'used' : !checks.some(made) && 'idle'),
      arrows: points.slice(1).map((point, index) => ({ ...arrow(point, points[index], index % 2 ? 0.68 : 0.32), on: moving && sent && index < 2, tone: 'amber' as Tone })),
      label: (loops || check.max > 1) && {
        text: `loop ${loops}${loops > check.max - 1 ? '' : ` of ${check.max - 1}`}`,
        x: corner(places[pair], places[pair + 1]).x,
        y: places[pair].y - 10 - order * 18,
        tone: (sent ? 'amber' : task.step === check.id && looks[at].is === 'found' ? 'red' : 'plain') as Tone,
      },
    }
  })
  const flowing = [...arrows, ...ways.flatMap((way) => way.arrows)].filter((item) => item.on)

  // The piece of work: where it rests, and the way it travels while a step works.
  // The first machine has no belt coming in, so there the work waits beside it, clear of its name.
  const entry = (index: number) => (index ? toward(places[index], corner(places[index - 1], places[index]), 60) : { x: places[0].x - 56, y: places[0].y + 6 })
  let work: { rest: Point; tone: Tone; flag?: boolean; trip?: Point[] } | undefined
  if (sender) {
    // Back along the return belt, as far as the check that sent it.
    const back = ways.find((way) => way.from === at)!.points.slice(0, (task.steps.indexOf(sender) - at) * 2 + 1).reverse()
    work = { rest: back[1], tone: 'amber', flag: true, trip: moving ? rounded(back) : undefined }
  } else if (task.status === 'done') {
    if (last >= 0) work = { rest: entry(last), tone: 'green' }
  } else if (task.status !== 'upcoming' && task.status !== 'dismissed') {
    const end = GATES.includes(task.steps[at].kind) ? up(places[at], 4) : entry(at)
    const turn = at > 0 ? corner(places[at - 1], places[at]) : undefined
    work = { rest: entry(at), tone: looks[at].tone, flag: looks[at].is === 'found' || looks[at].is === 'failed', trip: moving && turn ? rounded([toward(places[at - 1], turn, 56), turn, end]) : undefined }
  }
  const trip = work?.trip && ride(work.trip)

  const shown = task.steps.findIndex((step) => step.id === open?.id)
  const started = task.runs.filter((run) => shows(run) && task.steps.some((step) => step.id === run.step)).sort((a, b) => a.startedAt!.localeCompare(b.startedAt!))
  const wide = Math.min(124, gap - 22)
  return (
    <div className="flex h-full flex-col" onKeyDown={onKeyDown}>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <svg aria-hidden className="floor-grid"><defs><pattern id="floor-tiles" width="56" height="32.33" patternUnits="userSpaceOnUse"><path d="M0 0L56 32.33M56 0L0 32.33" /></pattern></defs><rect width="100%" height="100%" fill="url(#floor-tiles)" /></svg>
        <div ref={scroller} className="absolute inset-0 overflow-auto [scrollbar-gutter:stable] [scrollbar-width:thin]">
          {size.width > 0 && (
            <div className="floor relative" style={{ width, height }}>
              <div aria-hidden>
                <svg className="absolute inset-0" width={width} height={height}>
                  {ways.map((way) => (
                    <g key={way.from}>
                      <Belt points={way.points} className={way.className} />
                      {way.arrows.map((item, index) => !item.on && <g key={index} transform={`translate(${item.x} ${item.y})`}><Arrow turn={item.turn} /></g>)}
                    </g>
                  ))}
                  <Belt points={belt.slice(0, fed + 1)} />
                  <Belt points={belt.slice(fed)} className="later" />
                  {arrows.map((item, index) => !item.on && <g key={index} transform={`translate(${item.x} ${item.y})`}><Arrow turn={item.turn} /></g>)}
                </svg>
                {flowing.map((item) => (
                  <div key={`${item.x} ${item.y}`} className="floor-at" style={{ left: item.x, top: item.y }} data-tone={item.tone}>
                    <div className="floor-part floor-flows" style={{ '--dx': `${item.move.x}px`, '--dy': `${item.move.y}px` } as CSSProperties}><svg className="floor-draw" width="140" height="150" viewBox="-70 -90 140 150"><Arrow turn={item.turn} className="on" /></svg></div>
                  </div>
                ))}
                {['working', 'fixing', 'waiting', 'found', 'failed'].includes(looks[at].is) && (
                  // The ring says where things stand now.
                  <div className="floor-at" style={{ left: places[at].x, top: places[at].y, transform: 'matrix(.866,.5,-.866,.5,0,0)' }} data-tone={looks[at].tone}>
                    <Draw move={moving ? 'floor-spin' : undefined} className="halo">
                      <circle r="53" />
                      {[0, 90, 180, 270].map((turn) => <path key={turn} d="M-5-4L0 3L5-4" transform={`rotate(${turn}) translate(53 0)`} />)}
                    </Draw>
                  </div>
                )}
                {task.steps.map((step, index) => {
                  const { is, tone } = looks[index]
                  const { still, move, moves } = machine(step, is === 'done')
                  const working = is === 'working' || is === 'fixing'
                  return (
                    <div key={step.id} className={cn('floor-at', is === 'todo' && 'opacity-60')} style={{ left: places[index].x, top: places[index].y }} data-tone={tone}>
                      <Draw>{still}</Draw>
                      {/* The light of a gate is only there while it works. */}
                      {move && (move !== 'scan' || working) && <Draw move={working ? `floor-${move}` : undefined}>{moves}</Draw>}
                      {SIGNS[is] && <Draw><g className="badge" transform="translate(40 -40)"><circle r="9.5" />{SIGNS[is]}</g></Draw>}
                    </div>
                  )
                })}
                {trip && <style>{trip.css}</style>}
                {work && (
                  <div className={cn('floor-at', trip && 'floor-rides')} style={{ transform: `translate(${work.rest.x}px, ${work.rest.y}px)`, '--ride': trip && `${trip.seconds}s` } as CSSProperties} data-tone={work.tone}>
                    <Draw>
                      <Block a={8.5} h={13} r={2} accent />
                      {work.flag && <><path className="flagpole" d="M0-13v-19" /><path className="flag" d="M0-32l11 4.5-11 4.5z" /></>}
                    </Draw>
                  </div>
                )}
                {ways.map(({ from, label }) => label && <span key={from} className="floor-loop" style={{ left: label.x, top: label.y }} data-tone={label.tone}>{label.text}</span>)}
              </div>
              {task.steps.map((step, index) => {
                const look = looks[index]
                const expanded = open?.id === step.id
                const line = look.is === 'sent' ? `Sent the work back to ${stepName(task, step.back)}.` : look.is === 'fixing' ? `Fixing what ${sender!.name} found.`
                  : look.is === 'waiting' ? 'Waits for your answer.' : look.is === 'found' ? 'Found a problem. Waits for your answer.' : look.is === 'failed' ? 'Something went wrong here.'
                    : look.is === 'stopped' || look.is === 'held' ? `${look.label}.` : does(step)
                return (
                  <Tooltip key={step.id}>
                    <TooltipTrigger asChild>
                      <button
                        ref={(element) => void (element ? stations.current.set(step.id, element) : stations.current.delete(step.id))}
                        type="button" aria-haspopup="dialog" aria-expanded={expanded} aria-label={`${step.name}, ${look.label.toLowerCase()}`}
                        onClick={() => (expanded ? close() : show(index))}
                        className="absolute flex min-h-34 flex-col items-center rounded-xl border border-transparent px-0.5 pt-24 text-center outline-none hover:bg-foreground/5 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-expanded:border-ring aria-expanded:bg-foreground/5"
                        style={{ left: places[index].x - wide / 2, top: places[index].y - 58, width: wide }}
                      >
                        <span className="max-w-full text-[12.5px] leading-4 font-medium wrap-anywhere">{step.name}</span>
                        {look.is !== 'todo' && look.is !== 'done' && <Word tone={look.tone} className="text-[11px] leading-[14px] whitespace-normal">{look.label}</Word>}
                      </button>
                    </TooltipTrigger>
                    {!expanded && <TooltipContent><span className="flex max-w-56 flex-col"><span className="font-semibold">{step.name}</span><span>{line}</span></span></TooltipContent>}
                  </Tooltip>
                )
              })}
            </div>
          )}
        </div>
        {shown >= 0 && <Detail key={`${open!.id} ${open!.run}`} task={task} full={full} step={task.steps[shown]} look={looks[shown]} sender={sender} picked={open!.run} left={open!.left} onClose={close} />}
      </div>
      {started.length > 0 && (
        <nav aria-label="When each step started" className="floor-times flex shrink-0 gap-0.5 overflow-x-auto border-t px-2 py-1 [scrollbar-width:thin]">
          {started.map((run) => {
            const [mark, said, tone] = markOf(task, run)
            return (
              <button key={run.id} type="button" aria-pressed={open?.run === run.id} data-tone={tone} onClick={() => show(task.steps.findIndex((step) => step.id === run.step), run.id)}
                className="flex min-w-18 shrink-0 flex-col items-center rounded-lg px-1.5 py-0.5 text-[11px] leading-[14px] whitespace-nowrap text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:bg-muted aria-pressed:text-foreground">
                <time dateTime={run.startedAt!} className="font-mono text-(--tone-fg)">{clock(run.startedAt!)} <span aria-hidden>{mark}</span></time>
                <span>{stepName(task, run.step)}{run.round > 0 && ', again'}<span className="sr-only">, {said}</span></span>
              </button>
            )
          })}
        </nav>
      )}
    </div>
  )
}
