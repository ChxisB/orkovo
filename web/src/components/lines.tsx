// What an AI said and did, one thing below the other, the way Claude Code shows it in VS Code. The chat and the task use this.
import { memo, useEffect, useRef, useState, type ReactNode } from 'react'
import { Added, CodeBox } from '@/components/code'
import { Markdown } from '@/components/markdown'
import { Links, Pictures } from '@/components/viewer'
import type { ChatItem, ChatLink, ChatStep } from '@/lib/api'
import { plural } from '@/lib/format'
import { cn } from '@/lib/utils'

export type AiItem = Extract<ChatItem, { kind: 'claude' | 'note' | 'step' }>

// The line down the left goes from the dot of one thing to the dot of the next. So it stops where something else comes.
const LINE = 'relative min-w-0 pl-[18px] before:absolute before:top-2.5 before:-bottom-6 before:left-[3.5px] before:hidden before:w-px before:bg-border has-[+[data-said]]:before:block'

/** One thing that was said or done. */
export const Said = memo(function Said({ item, name, writing }: { item: AiItem; name: string; /** It is being written at this moment, so it is not read out yet. */ writing?: boolean }) {
  return (
    <div data-said aria-live={writing ? 'off' : undefined} className={LINE}>
      <span aria-hidden className={cn('absolute left-0 size-2 rounded-full', item.kind === 'claude' ? 'top-2' : 'top-1.5', item.kind !== 'step' ? 'bg-ring' : item.unfinished ? 'border border-muted-foreground bg-background' : item.failed ? 'bg-tone-red' : 'bg-tone-green')} />
      {item.kind === 'claude' ? <><span className="sr-only">{name}: </span><Markdown text={item.text} /></>
        : item.kind === 'note' ? <p className={cn('text-[13px] leading-5 wrap-anywhere', item.bad ? 'text-tone-red-fg' : 'text-muted-foreground')}>{item.text}</p>
        : <Step step={item} />}
    </div>
  )
})

function Step({ step: { did, text, failed, unfinished, command, output, more, change, pictures, links } }: { step: ChatStep }) {
  // A command that failed did run, so its line does not say by itself that it failed.
  const unsaid = failed && did === 'run' && !text.endsWith(' was not allowed')
  // Not when the line already says all of it.
  const whole = command?.trim()
  const ran = whole && ![`Ran ${whole}`, `Running ${whole}`, `Running ${whole} was not allowed`].includes(text) ? command!.trimEnd() : ''
  const [link] = links?.length === 1 ? links : []
  const named = link && namedIn(text, link)
  const cut = more ? <p className="text-muted-foreground">{plural(more, 'more line')} not shown</p> : null
  return (
    <div className="flex flex-col gap-1.5 text-[13px] leading-5">
      <p className={cn('wrap-anywhere', failed ? 'text-tone-red-fg' : 'text-muted-foreground')}>
        <Words text={text} named={named} link={link} quiet={failed || unfinished} />
        {unfinished && <span className="font-medium"> · not finished</span>}
        {unsaid && <span className="font-medium"> · failed</span>}
        {change && <span className="ml-2 inline-block"><Added added={change.added} removed={change.removed} /></span>}
      </p>
      {change && <CodeBox inline file={change.file} lines={change.lines} cut={change.cut} />}
      {(ran || output) && (
        <div className="divide-y overflow-hidden rounded-xl border bg-muted/55 font-mono text-xs leading-5">
          {ran && <Clip label="Command" text={ran} />}
          {/* What failed says why at its end, so that is what is kept and shown. */}
          {output && <Clip label="Output" text={output} end={failed} above={failed && cut} below={!failed && cut} className="text-muted-foreground" />}
        </div>
      )}
      {pictures && <Pictures items={pictures} />}
      {links && !named && <Links items={links} />}
    </div>
  )
}

/** The address of the link as the line has it, also with its end cut off. */
function namedIn(text: string, { url }: ChatLink) {
  if (text.includes(url)) return url
  const cut = text.match(/https?:\/\/\S+…$/)?.[0]
  return cut && url.startsWith(cut.slice(0, -1)) ? cut : undefined
}

/** The line of a step, with its first word a little stronger, unless it is `quiet`. */
function Words({ text, named, link, quiet }: { text: string; named?: string; link?: ChatLink; quiet?: boolean }) {
  const first = text.split(' ', 1)[0].length
  const at = named ? text.indexOf(named) : text.length
  return (
    <>
      <span className={cn('font-medium', !quiet && 'text-foreground')}>{text.slice(0, Math.min(first, at))}</span>
      {text.slice(Math.min(first, at), at)}
      {named && <><a href={link!.url} target="_blank" rel="noreferrer" data-title={link!.title} title={link!.url} className="underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">{named}</a>{text.slice(at + named.length)}</>}
    </>
  )
}

const SHOWN = 4
/** A command, or what it answered, always as plain text. Four lines of it until more is asked for. `end`: the last four. */
function Clip({ label, text, end, above, below, className }: { label: string; text: string; end?: boolean; above?: ReactNode; below?: ReactNode; className?: string }) {
  const [all, setAll] = useState(false)
  // A long line that wraps takes the place of more than one.
  const [over, setOver] = useState(false)
  const box = useRef<HTMLPreElement>(null)
  const lines = text.split('\n')
  useEffect(() => {
    if (all) return
    const element = box.current!
    const watch = new ResizeObserver(() => {
      if (end) element.scrollTop = element.scrollHeight
      setOver(element.scrollHeight > element.clientHeight + 1)
    })
    watch.observe(element)
    return () => watch.disconnect()
  }, [all, end])
  return (
    <div className="px-3 py-2">
      {above}
      <pre ref={box} className={cn('font-mono wrap-anywhere whitespace-pre-wrap', !all && 'max-h-20 overflow-hidden', className)}>
        <span className="sr-only">{label}: </span>
        {all ? text : (end ? lines.slice(-SHOWN) : lines.slice(0, SHOWN)).join('\n')}
      </pre>
      {below}
      {(lines.length > SHOWN || over) && (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="mt-1 font-sans font-medium text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
          {all ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  )
}
