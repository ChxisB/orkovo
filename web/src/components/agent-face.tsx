import { useContext, type ReactNode } from 'react'
import { AiTile } from '@/components/ai'
import { StoreContext, type Provider } from '@/lib/api'
import { aiName } from '@/lib/format'
import { cn } from '@/lib/utils'

// The shapes and colours of `FACES` in server/agents.mjs. Both show as well on white as on black.
const SHAPES: Record<string, ReactNode> = {
  circle: <circle cx="12" cy="12" r="11" />,
  square: <rect x="1.5" y="1.5" width="21" height="21" rx="6" />,
  diamond: <rect x="4.2" y="4.2" width="15.6" height="15.6" rx="3.5" transform="rotate(45 12 12)" />,
  hexagon: <path d="M12 2 20.7 7v10L12 22 3.3 17V7Z" strokeWidth="2.5" strokeLinejoin="round" />,
}
// Fill and stroke, not the colour of the text: a menu changes that of the choice the pointer is on.
const COLOURS: Record<string, string> = {
  blue: 'fill-blue-600 stroke-blue-600', green: 'fill-green-600 stroke-green-600', orange: 'fill-orange-600 stroke-orange-600',
  purple: 'fill-purple-600 stroke-purple-600', pink: 'fill-pink-600 stroke-pink-600', teal: 'fill-teal-600 stroke-teal-600',
}
const initials = (name: string) => name.split(/[\s_:.-]+/).filter(Boolean).slice(0, 2).map((word) => [...word][0]).join('').toUpperCase()

type Shown = { id?: string; name?: string; face?: string; picture?: string }

/**
 * The picture of an agent: its own, or its built-in face. When only the name is left, as of one that was deleted or
 * of one of Claude Code, its first letters. It says nothing to a screen reader, so write the name next to it.
 */
export function AgentFace({ agent, big, className }: { agent: Shown; big?: boolean; className?: string }) {
  // Not `useStore`: that goes over every task, and there can be many faces on a page.
  const { state } = useContext(StoreContext)!
  // A run or a sub-task only has the id and the name.
  const { name = '', face = '', picture } = agent.face || agent.picture ? agent : (state.agents?.find((item) => item.id === agent.id) ?? agent)
  const size = big ? 'size-9' : 'size-5'
  if (picture) return <img src={picture} alt="" className={cn('shrink-0 rounded-full object-cover', size, className)} />
  const [shape, colour] = face.split('-')
  if (SHAPES[shape])
    return (
      <svg aria-hidden viewBox="0 0 24 24" className={cn('shrink-0', size, className)}>
        <g className={COLOURS[colour]}>{SHAPES[shape]}</g>
        <circle cx="8.7" cy="10.5" r="1.9" className="fill-white" />
        <circle cx="15.3" cy="10.5" r="1.9" className="fill-white" />
        <path d="M8.5 14.8q3.5 2.8 7 0" fill="none" strokeWidth="1.7" strokeLinecap="round" className="stroke-white" />
      </svg>
    )
  return <span aria-hidden className={cn('grid shrink-0 place-items-center rounded-full border border-control bg-muted font-semibold text-foreground', size, big ? 'text-[13px]' : 'text-[9px]', className)}>{initials(name)}</span>
}

/** Who did or does something: an agent, or without a name the AI itself. */
export type Doer = Shown & { provider?: Provider }

/** A small stack of who is on something, each one once: at most four, and how many more there are. */
export function Faces({ who, className }: { who: Doer[]; className?: string }) {
  const all = [...new Map(who.map((item) => [item.id || item.name || item.provider || 'claude', item])).values()]
  if (!all.length) return null
  const names = all.map((item) => item.name || aiName(item.provider)).join(', ')
  return (
    <span role="img" aria-label={names} title={names} className={cn('inline-flex shrink-0 items-center gap-1', className)}>
      {/* The edge in the colour of the card keeps the one on top apart from the one under it. */}
      <span aria-hidden className="flex -space-x-0.5 *:drop-shadow-[-1.5px_0_0_var(--card)]">
        {all.slice(0, 4).map((item, at) => (item.name ? <AgentFace key={at} agent={item} /> : <AiTile key={at} provider={item.provider} />))}
      </span>
      {all.length > 4 && <span aria-hidden className="text-xs font-medium text-muted-foreground tabular-nums">+{all.length - 4}</span>}
    </span>
  )
}
