import { Fragment, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { ChevronRightIcon, Columns2Icon, FileCodeIcon, Maximize2Icon, XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import type { ChatItem, Provider } from '@/lib/api'
import { aiName, plural } from '@/lib/format'
import { cn } from '@/lib/utils'

/** `line` is the number in the new file, or in the old one for a removed line. `old` is where a line that stayed was before. */
export type CodeLine = { text: string; line?: number; old?: number; kind?: 'same' | 'added' | 'removed' | 'gap' }
export const toLines = (code: string, from = 1): CodeLine[] => code.replace(/\n$/, '').split('\n').map((text, at) => ({ text, line: from + at }))

/** Split shows before and after next to each other. One choice for every box, kept in this browser. */
const boxes = new Set<() => void>()
const isSplit = () => localStorage.getItem('orkovo-split') !== 'off'
// The second `isSplit` is for drawing without a browser, as the tests do.
const useSplit = () => useSyncExternalStore((tell) => (boxes.add(tell), () => void boxes.delete(tell)), isSplit, isSplit)
function setSplit(on: boolean) {
  localStorage.setItem('orkovo-split', on ? 'on' : 'off')
  for (const tell of boxes) tell()
}

type Mark = [from: number, to: number]
type Shown = CodeLine & { mark?: Mark }
/** What was removed on the left, what came in its place on the right. A line that stayed is on both sides. */
type Pair = { left?: Shown; right?: Shown }

/** The part of two lines that is different. Nothing when they have little in common, because then all of it is. */
function marksOf(before: string, after: string): [Mark, Mark] | undefined {
  const [a, b] = [before, after].map((text) => text.match(/\w+|\s+|./gu) ?? [])
  const most = Math.min(a.length, b.length)
  let start = 0, end = 0
  while (start < most && a[start] === b[start]) start++
  while (end < most - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++
  const first = a.slice(0, start).join('').length, last = a.slice(a.length - end).join('').length
  const same = `${before.slice(0, first)}${before.slice(before.length - last)}`.trim().length
  if (same * 2 < Math.min(before.trim().length, after.trim().length)) return
  return [[first, before.length - last], [first, after.length - last]]
}

function toPairs(lines: CodeLine[]): Pair[] {
  const pairs: Pair[] = []
  let removed: Shown[] = [], added: Shown[] = []
  const flush = () => {
    for (let at = 0; at < Math.max(removed.length, added.length); at++) {
      const left = removed[at], right = added[at]
      const marks = left && right && marksOf(left.text, right.text)
      pairs.push(marks ? { left: { ...left, mark: marks[0] }, right: { ...right, mark: marks[1] } } : { left, right })
    }
    removed = []
    added = []
  }
  for (const item of lines) {
    const line = { ...item, text: item.text.replaceAll('\t', '  ') }
    if (line.kind === 'removed') removed.push(line)
    else if (line.kind === 'added') added.push(line)
    else flush(), pairs.push({ left: line, right: line })
  }
  flush()
  return pairs
}

/** Long lines wrap under their own start, so nothing has to be scrolled sideways. */
function Line({ line, number, side }: { line?: Shown; number?: number; side?: 'left' | 'right' }) {
  if (!line) return <div aria-hidden data-side={side} className={cn('bg-muted/50', side === 'right' && 'border-l')} />
  const { text, kind = 'same', mark } = line
  const pad = Math.min(text.length - text.trimStart().length, 24) + 2
  const tone = { same: '', gap: '', added: 'text-tone-green-fg', removed: 'text-tone-red-fg' }[kind]
  return (
    <div data-side={side} className={cn('flex min-w-0', side ? 'pr-2 pl-1' : 'px-3', side === 'right' && 'border-l', kind === 'added' && 'bg-tone-green-bg', kind === 'removed' && 'bg-tone-red-bg')}>
      <span aria-hidden className={cn('w-[3em] shrink-0 pr-2 text-right select-none', tone || 'text-muted-foreground')}>{number || ''}</span>
      <span className={cn('w-[2em] shrink-0 text-center select-none', tone)} aria-label={kind === 'same' ? undefined : kind}>{{ same: '', gap: '', added: '+', removed: '−' }[kind]}</span>
      <span className="min-w-0 flex-1 wrap-anywhere whitespace-pre-wrap" style={{ paddingLeft: `${pad}ch`, textIndent: `-${pad}ch` }}>
        {mark && mark[0] < mark[1] ? <>{text.slice(0, mark[0])}<mark className={cn('rounded-[3px] text-inherit', kind === 'added' ? 'bg-tone-green/30' : 'bg-tone-red/30')}>{text.slice(...mark)}</mark>{text.slice(mark[1])}</> : text || ' '}
      </span>
    </div>
  )
}

function Lines({ lines, split, big }: { lines: CodeLine[]; split: boolean; big?: boolean }) {
  const pairs = useMemo(() => toPairs(lines), [lines])
  // Selecting code on one side must not take the other side with it.
  const [side, setSide] = useState('')
  const gap = ({ text }: CodeLine, at: number) => <div key={at} className="col-span-2 my-1.5 border-t border-dashed text-center text-muted-foreground">{text}</div>
  return (
    <div
      className={cn('py-3 font-mono leading-[1.7]', big ? 'text-base' : 'text-[13px]', split && 'grid grid-cols-2', side === 'left' && '**:data-[side=right]:select-none', side === 'right' && '**:data-[side=left]:select-none')}
      onMouseDown={(event) => setSide((event.target as HTMLElement).closest<HTMLElement>('[data-side]')?.dataset.side ?? '')}
    >
      {split
        ? pairs.map(({ left, right }, at) => left?.kind === 'gap' ? gap(left, at) : (
          <Fragment key={at}>
            <Line side="left" line={left} number={left && left === right ? left.old : left?.line} />
            <Line side="right" line={right} number={right?.line} />
          </Fragment>
        ))
        : inOrder(pairs).map((line, at) => line.kind === 'gap' ? gap(line, at) : <Line key={at} line={line} number={line.line} />)}
    </div>
  )
}

/** One below the other: first what was removed, then what came in its place. */
function inOrder(pairs: Pair[]): Shown[] {
  const lines: Shown[] = []
  let added: Shown[] = []
  for (const { left, right } of pairs) {
    if (left === right) lines.push(...added, left!), added = []
    else {
      if (left) lines.push(left)
      if (right) added.push(right)
    }
  }
  return [...lines, ...added]
}

/** How many lines of an `inline` box show before more is asked for. */
const SHORT = 12
/**
 * Code with its file name and a button that shows it large. `nav` (Back / Next) shows in both places.
 * `inline` is for code among other things: one column and the first lines only, and the large one as always.
 * `cut`: these are only the first lines of it.
 */
export function CodeBox({ file, title, lines, nav, className, inline, cut }: { file: string; title?: string; lines: CodeLine[]; nav?: ReactNode; className?: string; inline?: boolean; cut?: boolean }) {
  const [big, setBig] = useState(false)
  const [all, setAll] = useState(false)
  const wanted = useSplit()
  const two = hasTwo(lines)
  const split = wanted && two
  const long = Boolean(inline) && lines.length > SHORT
  // The other lines are left out until they are asked for, so a long chat stays quick.
  const shown = useMemo(() => (long && !all ? lines.slice(0, SHORT) : lines), [lines, long, all])
  const scrolls = !inline || all
  const toggle = two && <Button variant={split ? 'outline' : 'ghost'} size="sm" aria-pressed={split} title="Show before and after next to each other" onClick={() => setSplit(!split)}><Columns2Icon />Split</Button>
  const name = <span className="flex min-w-0 flex-1 items-center gap-2"><FileCodeIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" /><span className="truncate font-mono text-[13px]" title={file}>{file}</span></span>
  return (
    <div data-split={(split && !inline) || undefined} className={cn('overflow-hidden rounded-xl border bg-card', className)}>
      <div className={cn('flex items-center gap-3 border-b bg-muted/55 pr-1.5 pl-3.5', inline ? 'min-h-9' : 'min-h-11')}>
        {name}
        <span className="flex gap-1">{!inline && toggle}<Button variant="ghost" size="sm" aria-haspopup="dialog" aria-expanded={big} onClick={() => setBig(true)}><Maximize2Icon />Enlarge</Button></span>
      </div>
      <div className={cn(scrolls && 'max-h-[560px] overflow-y-auto')} {...(scrolls && { tabIndex: 0, role: 'region', 'aria-label': `Code in ${file}` })}><Lines lines={shown} split={split && !inline} /></div>
      {long && (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="flex min-h-8 w-full items-center justify-center border-t text-xs font-medium text-muted-foreground outline-none hover:bg-muted/60 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset">
          {all ? 'Show less' : `Show ${cut ? 'the first' : 'all'} ${lines.filter((line) => line.kind !== 'gap').length} lines`}
        </button>
      )}
      <Dialog open={big} onOpenChange={setBig}>
        <DialogContent showCloseButton={false} className={cn('flex h-[92svh] w-[calc(100vw-2rem)] flex-col gap-0 overflow-hidden p-0', split ? 'max-w-[1680px] sm:max-w-[1680px]' : 'max-w-[1240px] sm:max-w-[1240px]')}>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-5 py-3">
            <div className="min-w-0 flex-1 basis-60">
              <DialogTitle className="truncate">{title ?? file}</DialogTitle>
              <DialogDescription className={title ? 'truncate font-mono text-[13px]' : 'sr-only'}>{file}</DialogDescription>
            </div>
            {nav}
            {toggle}
            <DialogClose asChild><Button variant="outline" size="sm"><XIcon />Close</Button></DialogClose>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto" tabIndex={0} role="region" aria-label={`Code in ${file}`}><Lines lines={lines} split={split} big /></div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** A new file, or code that nothing happened to, has only one side. */
const hasTwo = (lines: CodeLine[]) => new Set(lines.map(({ kind = 'same' }) => kind).filter((kind) => kind !== 'gap')).size > 1

export type DiffFile = { path: string; added: number; removed: number; lines: CodeLine[]; /** Why there is nothing to show. */ note?: string; /** The AIs that edited it. Nothing when that is not known. */ by?: Provider[] }
/** The changes of a whole chat, one time each file. `by`: the AI that the chat is with. */
export function changesOf(items: ChatItem[], by?: Provider[]): DiffFile[] {
  const files = new Map<string, DiffFile>()
  for (const { file, lines, added, removed } of items.flatMap((item) => (item.kind === 'step' && item.change ? [item.change] : []))) {
    const before = files.get(file)
    files.set(file, { path: file, by, lines: before ? [...before.lines, { text: '', kind: 'gap' }, ...lines] : lines, added: (before?.added ?? 0) + added, removed: (before?.removed ?? 0) + removed })
  }
  return [...files.values()]
}
/** Every changed file, one below the other. The first ones are open. */
export function Diff({ files }: { files: DiffFile[] }) {
  const split = useSplit()
  if (!files.length) return <p className="px-5 py-6 text-sm text-muted-foreground">Nothing changed yet.</p>
  const sum = (key: 'added' | 'removed') => files.reduce((total, file) => total + file[key], 0)
  return (
    <div className="pb-4">
      <div className="flex min-h-10 items-center justify-between gap-3 pr-3 pb-1.5 pl-5 text-[13px] text-muted-foreground">
        <span className="flex gap-2.5">{plural(files.length, 'file')}<Added added={sum('added')} removed={sum('removed')} /></span>
        <Button variant="ghost" size="sm" aria-pressed={split} title="Show before and after next to each other" onClick={() => setSplit(!split)} className="text-[13px] aria-pressed:bg-muted aria-pressed:text-foreground"><Columns2Icon />Side by side</Button>
      </div>
      {files.map((file, at) => <DiffPart key={file.path} file={file} split={split} start={at < 2} />)}
    </div>
  )
}
export const Added = ({ added, removed }: { added: number; removed: number }) => <span className="flex shrink-0 gap-2 text-[13px] tabular-nums">{added > 0 && <span className="text-tone-green-fg">+{added}</span>}{removed > 0 && <span className="text-tone-red-fg">−{removed}</span>}</span>
function DiffPart({ file, split, start }: { file: DiffFile; split: boolean; start: boolean }) {
  const [open, setOpen] = useState(start)
  return (
    <div className="border-t">
      <button type="button" data-file={file.path} aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-[42px] w-full items-center gap-2 px-5 py-1.5 text-left text-[13px] outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset">
        <ChevronRightIcon aria-hidden className={cn('size-3.5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')} />
        <span className="min-w-0 flex-1 truncate font-mono" title={file.path}>{file.path}</span>
        {file.by && <span className="shrink-0 text-xs text-muted-foreground"><span className="sr-only">Changed by </span>{file.by.map(aiName).join(', ')}</span>}
        <Added {...file} />
      </button>
      {open && (file.lines.length ? <Lines lines={file.lines} split={split && hasTwo(file.lines)} /> : <p className="px-10 pb-4 text-[13px] text-muted-foreground">{file.note ?? 'Nothing to show here.'}</p>)}
    </div>
  )
}

/** What changes from one piece of code to the other, line by line. */
export function difference(before: string, after: string, from = 1): CodeLine[] {
  const [a, b] = [before, after].map((text) => (text ? text.split('\n') : []))
  // shortcut: compares every line with every line, move this to the server when parts get longer than about 2,000 lines
  const same = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) same[i][j] = a[i] === b[j] ? same[i + 1][j + 1] + 1 : Math.max(same[i + 1][j], same[i][j + 1])
  const lines: CodeLine[] = []
  let i = 0, j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) lines.push({ text: b[j], line: from + j, old: from + i }), i++, j++
    else if (i < a.length && (j === b.length || same[i + 1][j] >= same[i][j + 1])) lines.push({ text: a[i], line: from + i++, kind: 'removed' })
    else lines.push({ text: b[j], line: from + j++, kind: 'added' })
  }
  return lines
}
