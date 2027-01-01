import { useId, useState } from 'react'
import { ArrowLeftIcon, ArrowRightIcon } from 'lucide-react'
import { Chip, PageTabs } from '@/components/bits'
import { CodeBox, difference, toLines } from '@/components/code'
import { Button } from '@/components/ui/button'
import type { ChangedFile, FlowMap as Flow, MapNode } from '@/lib/api'
import { aiName, folderName, type Tone } from '@/lib/format'
import { cn } from '@/lib/utils'

const COLUMN = 210, WIDTH = 166, HEIGHT = 60, ROW = 88, TOP = 44, LEFT = 22
const CHANGE: Record<MapNode['change'], { label: string; tone: Tone; box: string; line: string }> = {
  same: { label: 'Same as now', tone: 'plain', box: 'border-input bg-card', line: 'var(--ring)' },
  added: { label: 'New', tone: 'green', box: 'border-tone-green bg-tone-green-bg text-tone-green-fg', line: 'var(--green)' },
  changed: { label: 'Changed', tone: 'amber', box: 'border-tone-amber bg-tone-amber-bg text-tone-amber-fg', line: 'var(--amber)' },
  removed: { label: 'Removed', tone: 'red', box: 'border-dashed border-tone-red bg-tone-red-bg text-tone-red-fg', line: 'var(--red)' },
}
const changeOf = (value?: string) => CHANGE[(value ?? 'same') as MapNode['change']] ?? CHANGE.same

type Spot = { x: number; y: number }
/** Side to side between columns, top to bottom inside one. `under`: how far a label hangs below the box that it goes to. */
function line(from: Spot, to: Spot, under = 0) {
  if (from.x === to.x) {
    const down = to.y > from.y
    // Past a box in between: go around it on the right.
    if (Math.abs(to.y - from.y) > ROW) {
      const x = from.x + WIDTH, out = x + 26
      return `M${x},${from.y + HEIGHT / 2} C${out},${from.y + HEIGHT / 2} ${out},${to.y + HEIGHT / 2} ${x + 4},${to.y + HEIGHT / 2}`
    }
    return `M${from.x + WIDTH / 2},${from.y + (down ? HEIGHT : 0)} V${to.y + (down ? -4 : HEIGHT + 4 + under)}`
  }
  const right = to.x > from.x
  const x1 = from.x + (right ? WIDTH : 0), x2 = to.x + (right ? -4 : WIDTH + 4), y1 = from.y + HEIGHT / 2, y2 = to.y + HEIGHT / 2
  const bend = Math.max(24, Math.abs(x2 - x1) / 2) * (right ? 1 : -1)
  return `M${x1},${y1} C${x1 + bend},${y1} ${x2 - bend},${y2} ${x2},${y2}`
}

type Changed = Pick<ChangedFile, 'path' | 'by'>

type Light = 'now' | 'touched' | 'affected'
const LIGHTS: Record<Light, { label: string; dot: string }> = {
  now: { label: 'Being worked on', dot: 'bg-tone-blue ring-4 ring-tone-blue/25 motion-safe:animate-live' },
  touched: { label: 'Files changed', dot: 'bg-tone-blue' },
  affected: { label: 'Also affected', dot: 'border-2 border-tone-blue bg-card' },
}
/** Which boxes this task touches: what is worked on now, what it changed, and everything that comes after those in the flow. */
function lightsOf({ nodes, edges }: Flow, files: Changed[], busy: string[]) {
  const lights = new Map<string, Light>()
  const same = (path: string, file: string) => path === file || path.endsWith(`/${file}`) || file.endsWith(`/${path}`)
  for (const { id, file } of nodes) {
    if (!file) continue
    if (busy.some((text) => text.includes(folderName(file)))) lights.set(id, 'now')
    else if (files.some(({ path }) => same(path, file))) lights.set(id, 'touched')
  }
  const next = [...lights.keys()]
  while (next.length) {
    const from = next.pop()
    for (const edge of edges) if (edge.from === from && !lights.has(edge.to)) { lights.set(edge.to, 'affected'); next.push(edge.to) }
  }
  return lights
}

/** The picture of a flow. Press a box to see the code behind it, under the picture. `files`: what a task changed, `busy`: what it does now. */
export function FlowMap({ map, files = [], busy = [] }: { map: Flow; files?: Changed[]; busy?: string[] }) {
  const id = useId()
  const lights = lightsOf(map, files, busy)
  /** For each box, the AIs that edited its file. By the whole path from the project folder: a wrong name is worse than none. */
  const changers = new Map(map.nodes.map(({ id, file }) => [id, files.find(({ path }) => path === file?.replace(/^\.\//, ''))?.by?.map(aiName).join(', ')]))
  const plans = [...map.nodes, ...map.edges].some((item) => item.change && item.change !== 'same')
  const [view, setView] = useState<'now' | 'planned'>(plans ? 'planned' : 'now')
  const [picked, setPicked] = useState(map.nodes.find((node) => node.change !== 'same')?.id ?? map.nodes[0]?.id)
  const planned = view === 'planned'
  const nodes = map.nodes.filter((node) => planned || node.change !== 'added')
  if (!map.nodes.length) return <p className="p-5 text-sm text-muted-foreground">This map has no parts.</p>

  const lanes = [...new Set([...map.lanes, ...nodes.map((node) => node.lane)])].filter((lane) => nodes.some((node) => node.lane === lane))
  const spots = new Map<string, Spot>()
  for (const [column, lane] of lanes.entries()) nodes.filter((node) => node.lane === lane).forEach((node, row) => spots.set(node.id, { x: column * COLUMN + LEFT, y: row * ROW + TOP }))
  const width = lanes.length * COLUMN + 4
  const height = Math.max(...[...spots.values()].map((spot) => spot.y)) + HEIGHT + 24
  const edges = map.edges.filter((edge) => spots.has(edge.from) && spots.has(edge.to) && (planned || edge.change !== 'added'))

  const at = Math.max(0, nodes.findIndex((node) => node.id === picked))
  const node = nodes[at]
  const change = planned ? node.change : 'same'
  const after = planned && node.change !== 'removed' ? node.plannedCode || (node.change === 'same' ? node.code : '') : node.code
  const lines = planned && node.change === 'changed' && node.code && node.plannedCode ? difference(node.code, node.plannedCode, node.line)
    : toLines(after || node.code || '', node.line).map((item) => ({ ...item, kind: change === 'added' ? 'added' as const : change === 'removed' ? 'removed' as const : undefined }))
  const nav = (
    <span className="flex items-center gap-2">
      <span className="mr-1 text-[13px] whitespace-nowrap text-muted-foreground">Part {at + 1} of {nodes.length}</span>
      <Button variant="outline" size="sm" disabled={!at} onClick={() => setPicked(nodes[at - 1].id)}><ArrowLeftIcon />Back</Button>
      <Button variant="outline" size="sm" disabled={at === nodes.length - 1} onClick={() => setPicked(nodes[at + 1].id)}>Next part<ArrowRightIcon /></Button>
    </span>
  )

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
        {plans ? <PageTabs value={view} label="Which version" onChange={(next) => setView(next as 'now')} tabs={[{ id: 'now', name: 'Current' }, { id: 'planned', name: 'Planned' }]} /> : <Chip>Current</Chip>}
        <span className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-muted-foreground">
          {(['now', 'touched', 'affected'] as const).filter((kind) => nodes.some((item) => lights.get(item.id) === kind)).map((kind) => <span key={kind} className="flex items-center gap-1.5"><span aria-hidden className={cn('size-2 rounded-full', LIGHTS[kind].dot)} />{LIGHTS[kind].label}</span>)}
          {planned && (['added', 'changed', 'removed'] as const).map((kind) => <Chip key={kind} tone={CHANGE[kind].tone} dot>{CHANGE[kind].label}</Chip>)}
          Press a box to see its code.
        </span>
      </div>
      <div className="overflow-x-auto border-t bg-muted/30">
        <div className="relative mx-auto" style={{ width, height }}>
          {lanes.map((lane, column) => (
            <div key={lane} className="absolute top-2 bottom-2 rounded-xl bg-muted/70" style={{ left: column * COLUMN + 12, width: COLUMN - 24 }}>
              <span className="block truncate px-3 pt-2 text-xs font-medium text-muted-foreground" title={lane}>{lane}</span>
            </div>
          ))}
          <svg aria-hidden className="absolute inset-0" width={width} height={height} fill="none">
            <defs>
              {Object.entries(CHANGE).map(([kind, { line: color }]) => (
                <marker key={kind} id={`${id}${kind}`} viewBox="0 0 8 8" refX="5" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1 6 4 1 7" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></marker>
              ))}
            </defs>
            {edges.map((edge, index) => {
              const kind = planned && edge.change && edge.change in CHANGE ? edge.change : 'same'
              return <path key={index} d={line(spots.get(edge.from)!, spots.get(edge.to)!, changers.get(edge.to) ? 9 : 0)} stroke={changeOf(kind).line} strokeWidth="1.7" strokeDasharray={kind === 'removed' ? '5 4' : undefined} markerEnd={`url(#${id}${kind})`} />
            })}
          </svg>
          {nodes.map((item) => {
            const who = changers.get(item.id)
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={item === node}
                onClick={() => setPicked(item.id)}
                title={[item.label, planned && changeOf(item.change).label, lights.has(item.id) && LIGHTS[lights.get(item.id)!].label, who && `Changed by ${who}`].filter(Boolean).join(', ')}
                style={{ left: spots.get(item.id)!.x, top: spots.get(item.id)!.y, width: WIDTH, height: HEIGHT }}
                className={cn('absolute flex flex-col justify-center rounded-[10px] border px-3 text-left text-[13px] outline-none hover:border-foreground focus-visible:ring-3 focus-visible:ring-ring/50', (planned ? changeOf(item.change) : CHANGE.same).box, lights.get(item.id) === 'now' && 'border-tone-blue', item === node && 'border-foreground shadow-[0_0_0_2px_var(--foreground)]')}
              >
                {lights.has(item.id) && <span className={cn('absolute -top-1 -right-1 size-2.5 rounded-full', LIGHTS[lights.get(item.id)!].dot)}><span className="sr-only">{LIGHTS[lights.get(item.id)!].label}</span></span>}
                <span className={cn('line-clamp-2 leading-[18px] font-medium wrap-anywhere', planned && item.change === 'removed' && 'line-through')}>{item.label}</span>
                {item.file && <span className="truncate font-mono text-[11px] opacity-80">{folderName(item.file)}</span>}
                {who && <span className="absolute right-2 -bottom-2.5 rounded-full border bg-card px-1.5 text-[11px] leading-[14px] whitespace-nowrap text-muted-foreground"><span className="sr-only">Changed by </span>{who}</span>}
              </button>
            )
          })}
        </div>
      </div>
      <div className="border-t p-5">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-base font-medium wrap-anywhere">{node.label}</h3>
          <Chip tone={CHANGE[change].tone} dot={change !== 'same'}>{planned ? CHANGE[change].label : 'Current'}</Chip>
          <span className="ml-auto">{nav}</span>
        </div>
        {node.detail && <p className="mt-2 max-w-[75ch] text-sm leading-6 text-muted-foreground">{node.detail}</p>}
        {after || node.code ? <CodeBox key={view} className="mt-4" title={node.label} file={`${node.file ?? 'Code'}${node.line ? `:${node.line}` : ''}`} lines={lines} nav={nav} /> : <p className="mt-4 text-sm text-muted-foreground">There is no code for this part.</p>}
      </div>
    </>
  )
}
