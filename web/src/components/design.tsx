import type { CSSProperties, ReactNode } from 'react'
import { CheckIcon, CloudIcon, FileTextIcon, type LucideIcon } from 'lucide-react'
import { Chip, Ticks } from '@/components/bits'
import type { Design, DesignPart, DesignParts, Pair } from '@/lib/api'
import { plural, type Tone } from '@/lib/format'
import { cn } from '@/lib/utils'

const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
/** How light a colour looks, from 0 to 1 (WCAG). */
const light = (hex: string) => {
  const [r, g, b] = channels(hex).map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** Black or white, whichever is easier to read on this colour. */
export const inkOn = (hex: string) => (light(hex) > 0.179 ? '#111111' : '#FFFFFF')

/** The colour a design system is known by, with the text colour it uses on it. */
export function mainColour({ colours, components, pairs }: DesignParts) {
  const known = colours.map(({ value }) => value).filter(Boolean)
  const back = components.find((item) => item.look === 'button' && item.background)?.background
    ?? known.find((value) => Math.max(...channels(value)) - Math.min(...channels(value)) > 0.25) ?? known[0] ?? '#111111'
  return { back, ink: pairs.find((pair) => pair.back === back && pair.ratio >= 4.5)?.ink ?? inkOn(back) }
}

export const fontStyle = (name: string, weight?: number): CSSProperties => ({ fontFamily: `${JSON.stringify(name)}, sans-serif`, fontWeight: weight })
export const headingFont = ({ fonts }: DesignParts) => fonts.find((font) => /head|title|display/i.test(font.use)) ?? fonts[0]
export const textFont = ({ fonts }: DesignParts) => fonts.find((font) => /text|body/i.test(font.use)) ?? fonts.at(-1)

const pen = document.createElement('canvas').getContext('2d')
/** Whether this computer can show a font. If not, the browser falls back, and the text is as wide as in the font it falls back on. */
export const hasFont = (name: string) => !pen || ['monospace', 'serif'].some((other) => {
  const width = (font: string) => ((pen.font = `40px ${font}`), pen.measureText('Sphinx of 1234 quartz').width)
  return width(`${JSON.stringify(name)}, ${other}`) !== width(other)
})

export const SourceChip = ({ design }: { design: Design }) => <Chip>{design.source === 'files' ? <><FileTextIcon />Your files</> : <><CloudIcon />claude.ai</>}</Chip>

/** The first colours, side by side. */
export const Strip = ({ design, className }: { design: DesignParts; className?: string }) => (
  <span aria-hidden className={cn('flex overflow-hidden', className)}>{design.colours.filter(({ value }) => value).slice(0, 6).map(({ name, value }) => <span key={name} className="flex-1" style={{ background: value }} />)}</span>
)

/** Draws a component roughly, from what Claude read about it. */
export function Sample({ part, design, className }: { part: DesignPart; design: DesignParts; className?: string }) {
  const { look, background, text, border, corner } = part
  const colours = design.colours.map(({ value }) => value).filter(Boolean).sort((a, b) => light(a) - light(b))
  // Light text with nothing of its own behind it is meant for a dark place.
  const behind = !background && text && inkOn(text) === '#111111' ? (colours[0] ?? '#111111') : '#FFFFFF'
  const font = textFont(design)
  return (
    <span aria-hidden className={cn('flex min-h-24 items-center rounded-[10px] border p-4', className)} style={{ background: behind }}>
      <span
        className={cn('max-w-full text-sm wrap-anywhere', look === 'button' && 'px-4 py-2 font-semibold', look === 'badge' && 'px-2.5 py-0.5 text-xs font-medium', (look === 'field' || look === 'message') && 'w-full px-3.5 py-2.5', (look === 'card' || look === 'other') && 'px-4 py-3.5')}
        style={{ background: background || undefined, color: text || inkOn(background || behind), border: border ? `1px solid ${border}` : undefined, borderRadius: Math.min(corner, 40), ...(font && { fontFamily: fontStyle(font.name).fontFamily }) }}
      >{part.sample || part.name}</span>
    </span>
  )
}

const LEVELS: { from: number; tone: Tone; name: string }[] = [{ from: 4.5, tone: 'green', name: 'Easy to read' }, { from: 3, tone: 'amber', name: 'Large text only' }, { from: 0, tone: 'red', name: 'Hard to read' }]
const levelOf = (pair: Pair) => LEVELS.find(({ from }) => pair.ratio >= from)!

/** Whether people can read the text colours on the colours behind them. */
export function Pairs({ pairs }: { pairs: Pair[] }) {
  const [, large, hard] = LEVELS.map((level) => pairs.filter((pair) => levelOf(pair) === level).length)
  if (!pairs.length) return <p className="text-muted-foreground">Claude found no text and background colours that go together, so there is nothing to check.</p>
  return (
    <>
      <p>
        <span className="font-medium">{pairs.length - large - hard} of {plural(pairs.length, 'pair')} {pairs.length === 1 ? 'is' : 'are'} easy to read.</span>{' '}
        <span className="text-muted-foreground">
          {large > 0 && `${large} ${large === 1 ? 'is' : 'are'} only for large text. `}
          {hard > 0 && `${hard} ${hard === 1 ? 'is' : 'are'} too hard to read, so Claude does not use ${hard === 1 ? 'it' : 'them'} for text. `}
          {large + hard > 0 && 'Review checks for it.'}
        </span>
      </p>
      <ul className="mt-4 grid gap-x-8 gap-y-3 lg:grid-cols-2">
        {pairs.map((pair, at) => {
          const { tone, name } = levelOf(pair)
          return (
            <li key={at} className="flex items-center gap-3.5">
              <span aria-hidden className="grid h-12 w-16 shrink-0 place-items-center rounded-[10px] border text-lg font-medium" style={{ background: pair.back, color: pair.ink }}>Aa</span>
              <span className="min-w-0 flex-1"><span className="block font-medium wrap-anywhere">{pair.text} on {pair.background}</span><span className="block text-[13px] text-muted-foreground wrap-anywhere">{pair.use}</span></span>
              <span className="flex shrink-0 items-center gap-3.5 max-sm:flex-col-reverse max-sm:items-end max-sm:gap-1"><span className="font-mono text-[13px] text-muted-foreground"><span className="sr-only">Contrast </span>{pair.ratio}</span><Chip tone={tone}>{name}</Chip></span>
            </li>
          )
        })}
      </ul>
    </>
  )
}

export const Rules = ({ rules }: { rules: string[] }) => (
  <ul className="flex flex-col gap-2.5">{rules.map((rule) => <li key={rule} className="flex items-start gap-2.5"><CheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-tone-green-fg" /><span className="wrap-anywhere"><Ticks text={rule} /></span></li>)}</ul>
)

/** A grey block with one kind of thing in it, for the import page. */
export const Block = ({ icon: Icon, title, count, className, children }: { icon: LucideIcon; title: string; count: number; className?: string; children: ReactNode }) => (
  <div className={cn('min-w-0 rounded-[10px] bg-muted/55 p-4', className)}>
    <h3 className="mb-3.5 flex items-center gap-2 font-medium"><Icon aria-hidden className="size-4" /><span className="flex-1">{title}</span><span className="text-[13px] font-normal text-muted-foreground tabular-nums">{count}</span></h3>
    {children}
  </div>
)
