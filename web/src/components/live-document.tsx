import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ExternalLinkIcon, FileTextIcon } from 'lucide-react'
import { PageTabs } from '@/components/bits'
import { CodeBox, difference } from '@/components/code'
import { FileBody, opener, shortName, SourceCard } from '@/components/document'
import { Spot, target } from '@/components/live-stage'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { useRead, useStore, type Check, type Fact, type Task, type TaskFile, type Try } from '@/lib/api'
import { cn } from '@/lib/utils'

/** Finds words on the page. White space and the marks of Markdown do not count, the AI may have read the file itself. */
function find(root: Element, words: string) {
  const plain = (text: string) => text.toLowerCase().replace(/[*_`#]/g, '').replace(/\s+/g, ' ')
  const wanted = plain(words).trim()
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const at: [Node, number][] = []
  let text = ''
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    for (let i = 0; i < node.textContent!.length; i++) {
      const letter = plain(node.textContent![i])
      if (letter.length !== 1 || (letter === ' ' && text.endsWith(' '))) continue
      text += letter
      at.push([node, i])
    }
  }
  const from = wanted ? text.indexOf(wanted) : -1
  if (from < 0) return
  const range = document.createRange()
  range.setStart(...at[from])
  const [last, end] = at[from + wanted.length - 1]
  range.setEnd(last, end + 1)
  return range
}

type Box = { x: number; y: number; w: number; h: number }
/** Where each of the words are, in shares of the sheet. */
function useBoxes(words: string[], text?: string) {
  const sheet = useRef<HTMLDivElement>(null)
  const [boxes, setBoxes] = useState<Box[][]>([])
  const key = words.join('\n')
  useLayoutEffect(() => {
    const el = sheet.current
    if (!el) return
    const watch = new ResizeObserver(() => {
      const all = el.getBoundingClientRect()
      setBoxes(key.split('\n').map((item) => [...(find(el, item)?.getClientRects() ?? [])].map(({ left, top, width, height }) => ({ x: (left - all.left) / all.width, y: (top - all.top) / all.height, w: width / all.width, h: height / all.height }))))
    })
    watch.observe(el)
    return () => watch.disconnect()
  }, [key, text])
  return { sheet, boxes }
}

const RESULT: Record<Exclude<Fact['status'], 'wait'>, string> = { match: 'Matches the document', problem: 'Does not match', missing: 'Nothing says so' }

/** A document with the problems on its words, and next to it where its facts come from. `chosen` is the check to point out. */
export function DocumentView({ task, item, chosen }: { task: Task; item: Try; chosen?: Check }) {
  const { send } = useStore()
  const [view, setView] = useState('read')
  const { data: file, error } = useRead<TaskFile & { file: number; before?: string }>(`/tasks/${task.id}/tries/${item.id}/file`, task.updatedAt)
  const facts = item.facts ?? []
  const problems = [...(item.checks ?? []), ...facts].filter((one) => one.status === 'problem' && one.words)
  const marks = [...problems, ...facts.filter((fact) => fact.status === 'match' && fact.words && !problems.some((one) => one.words === fact.words))]
  const { sheet, boxes } = useBoxes(marks.map((one) => one.words!.replaceAll('\n', ' ')), file?.text)
  const on = chosen ? marks.findIndex((one) => one.words === chosen.words) : problems.length - 1
  const spot = boxes[on]?.length ? boxes[on] : undefined
  const place = spot && { x: Math.min(...spot.map((box) => box.x)), y: spot[0].y, w: Math.max(...spot.map((box) => box.x + box.w)) - Math.min(...spot.map((box) => box.x)), h: spot.at(-1)!.y + spot.at(-1)!.h - spot[0].y }
  const changed = file?.before !== undefined && file.before !== file.text
  const scroller = useRef<HTMLDivElement>(null)
  const top = place?.y
  useEffect(() => {
    if (top !== undefined) scroller.current?.scrollTo({ top: Math.max(0, top * sheet.current!.offsetHeight - 120), behavior: 'smooth' })
  }, [on, top, sheet])

  return (
    <div className="flex w-full flex-col gap-3 self-stretch">
      <div className="flex min-h-9 flex-wrap items-center gap-3">
        <FileTextIcon aria-hidden className="size-4 shrink-0" />
        <h3 className="mr-auto min-w-0 font-medium wrap-anywhere">{shortName(item.file!)}</h3>
        {changed && <PageTabs label="How to show it" value={view} onChange={setView} tabs={[{ id: 'read', name: 'Read' }, { id: 'changes', name: 'Show changes' }]} />}
        {file && file.file >= 0 && <Button variant="outline" size="sm" onClick={() => send('POST', `/tasks/${task.id}/files/${file.file}/open`, {})}><ExternalLinkIcon />{opener(item.file!)}</Button>}
      </div>
      <div className="flex min-h-0 flex-wrap items-start gap-4">
        <div ref={scroller} tabIndex={0} role="region" aria-label={item.name} className="max-h-(--tall) min-w-0 flex-[999_1_380px] overflow-y-auto rounded-xl border bg-card shadow-md">
          {!file ? <p role={error ? 'alert' : undefined} className="flex items-center gap-2 p-5 text-muted-foreground">{error || <><Spinner />Opening the document</>}</p>
            : changed && view === 'changes' ? <CodeBox file={shortName(item.file!)} lines={difference(file.before!, file.text!)} className="rounded-none border-0 [&_[role=region]]:max-h-none" />
              : (
                <div ref={sheet} className="relative" {...target({})}>
                  <FileBody task={task.id} at={file.file} file={file} className="max-w-none" />
                  {boxes.map((parts, at) => parts.map((box, part) => <span key={`${at} ${part}`} aria-hidden className={cn('pointer-events-none absolute rounded-[4px]', at < problems.length ? 'bg-tone-red/10 ring-2 ring-tone-red' : 'bg-tone-green/20')} style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }} />))}
                  {place && marks[on].status === 'problem' && <div className="absolute inset-0 pointer-events-none"><Spot place={place} note={marks[on].note} bare /></div>}
                </div>
              )}
        </div>
        {facts.length > 0 && !(changed && view === 'changes') && (
          <section aria-label="Where the facts come from" className="flex min-w-0 flex-[1_1_240px] flex-col gap-2.5">
            <h3 className="text-[13px] font-medium">Where the facts come from</h3>
            <div tabIndex={0} role="region" aria-label="Facts" className="flex max-h-[calc(var(--tall)-30px)] flex-col gap-2.5 overflow-y-auto">
              {facts.map((fact, at) => <SourceCard key={at} source={fact} className="p-3 text-[13px]" result={fact.status === 'wait' ? undefined : { ok: fact.status === 'match', text: RESULT[fact.status], note: fact.note }} />)}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
