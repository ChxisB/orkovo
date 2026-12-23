import type { CSSProperties, ReactNode } from 'react'
import { AppWindowIcon, CheckIcon, FileTextIcon, PaletteIcon, PresentationIcon, SwatchBookIcon, TableIcon, UsersIcon } from 'lucide-react'
import { Chip } from '@/components/bits'
import type { Artifact } from '@/lib/api'
import { ago } from '@/lib/format'
import { cn } from '@/lib/utils'

const KINDS = {
  Design: { name: 'Design', many: 'Designs', icon: PaletteIcon, tint: 'text-violet-600 dark:text-violet-400' },
  Slides: { name: 'Slides', many: 'Slides', icon: PresentationIcon, tint: 'text-orange-600 dark:text-orange-400' },
  Docs: { name: 'Doc', many: 'Docs', icon: FileTextIcon, tint: 'text-blue-600 dark:text-blue-400' },
  Sheets: { name: 'Sheet', many: 'Sheets', icon: TableIcon, tint: 'text-emerald-600 dark:text-emerald-400' },
  'Design System': { name: 'Design system', many: 'Design systems', icon: SwatchBookIcon, tint: 'text-pink-600 dark:text-pink-400' },
  // claude.ai doesn't say what kind these are, only that they belong to another organisation.
  'Shared with you': { name: 'Other organisation', many: 'Other organisations', icon: UsersIcon, tint: 'text-muted-foreground' },
}
const PAGE = { name: 'Page', many: 'Pages', icon: AppWindowIcon, tint: 'text-sky-600 dark:text-sky-400' }
export const kindOf = ({ type }: Artifact) => (type ? (KINDS[type as keyof typeof KINDS] ?? { ...PAGE, name: type, many: type }) : PAGE)
/** The kinds that are there, in the same order every time. */
export function kindsIn(items: Artifact[]) {
  const there = new Map(items.map((item) => [kindOf(item).many, kindOf(item)]))
  const usual = [...Object.values(KINDS), PAGE].map((kind) => kind.many)
  return [...there.values()].sort((a, b) => (usual.indexOf(a.many) + 1 || 99) - (usual.indexOf(b.many) + 1 || 99))
}

export function KindTag({ item }: { item: Artifact }) {
  const { name, icon: Icon, tint } = kindOf(item)
  return <Chip><Icon aria-hidden className={tint} />{name}</Chip>
}

/** The page is made by someone else: it runs in a closed frame that can't reach Orkovo. It is drawn at its real size, then made small enough to see all of its width. */
export function Preview({ item, className }: { item: Artifact; className?: string }) {
  const { icon: Icon, tint } = kindOf(item)
  const { w, h } = item.preview ?? { w: 0, h: 0 }
  return (
    <span aria-hidden className={cn('relative block shrink-0 overflow-hidden rounded-xl bg-muted', className)}>
      <span className="@container-size absolute inset-x-[6%] top-[9%] bottom-0 overflow-hidden rounded-t-lg bg-card shadow-md ring-1 ring-foreground/10">
        <span className="absolute inset-0 grid place-content-center"><Icon className={cn('size-7', tint)} /></span>
        {item.preview && (
          <iframe
            key={item.updatedAt} src={`/artifact/${item.slug}?${encodeURIComponent(item.updatedAt ?? '')}`} title={`Preview of ${item.title}`} sandbox="allow-scripts" loading="lazy" scrolling="no" tabIndex={-1}
            style={{ width: w, height: h, '--s': `tan(atan2(100cqw, ${w}px))`, top: `max(0px, (100cqh - ${h}px * var(--s)) / 2)` } as CSSProperties}
            onLoad={(e) => { e.currentTarget.dataset.ready = '' }}
            className={cn('pointer-events-none absolute left-0 max-w-none origin-top-left scale-(--s) border-0 opacity-0 transition-opacity data-ready:opacity-100', item.type === 'Design' ? 'scheme-light' : 'bg-white')}
          />
        )}
      </span>
    </span>
  )
}

export const Gallery = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,290px),1fr))] gap-x-5 gap-y-8">{children}</div>

/** Opens a window when pressed, unless `on` says it is something to choose. */
export function ArtifactCard({ item, note, on, onPick }: { item: Artifact; note?: string; on?: boolean; onPick?: () => void }) {
  const look = 'group relative block w-full min-w-0 rounded-xl text-left text-sm outline-offset-4'
  const inside = (
    <>
      <Preview item={item} className={cn('aspect-[16/10] transition-colors group-hover:bg-input', on && 'ring-2 ring-foreground')} />
      {on && <span aria-hidden className="absolute top-2.5 right-2.5 grid size-6 place-items-center rounded-full bg-foreground text-background"><CheckIcon className="size-4" /></span>}
      <span className="mt-3 block truncate px-1 font-medium">{item.title}</span>
      <span className="mt-1.5 flex items-center gap-2 px-1 text-[13px] text-muted-foreground">
        <KindTag item={item} />
        <span className="min-w-0 truncate">{[item.updatedAt && ago(item.updatedAt), note].filter(Boolean).join(' · ')}</span>
        {item.mine === false && <span className="ml-auto" title="Shared with you"><UsersIcon aria-hidden className="size-4" /><span className="sr-only">Shared with you</span></span>}
      </span>
    </>
  )
  return onPick ? <button type="button" aria-haspopup={on === undefined ? 'dialog' : undefined} aria-pressed={on} onClick={onPick} className={look}>{inside}</button> : <a href={item.url} target="_blank" rel="noreferrer" className={look}>{inside}</a>
}
