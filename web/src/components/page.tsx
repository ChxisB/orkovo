import { Fragment, type ReactNode } from 'react'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { cn } from '@/lib/utils'

type Props = {
  title: string; about?: ReactNode; /** The pages above this one. */ trail?: [string, string][]; icon?: ReactNode
  /** How it is doing, next to its name. */ badge?: ReactNode
  /** On the right of the top line. */ actions?: ReactNode
  /** Widest the page may get. */ className?: string
  children: ReactNode
}

/** The one line at the top of every page: where you are, how it is doing, and what you can do. */
export function Bar({ title, trail = [], badge, actions }: Pick<Props, 'title' | 'trail' | 'badge' | 'actions'>) {
  return (
    <header className="flex min-h-13 shrink-0 items-center gap-2.5 py-2 pr-3 pl-3.5">
      <SidebarTrigger className="text-muted-foreground" />
      {/* Beside tabs the title keeps its width, and they go on a second line. A very long title still leaves them room. */}
      <div className="mr-auto flex min-w-0 items-center gap-2 text-sm has-[[role=group]]:[&>h1]:max-w-[max(10rem,calc(100%-15rem))] has-[[role=group]]:[&>h1]:shrink-0">
        {trail.map(([name, to]) => (
          <Fragment key={to}>
            <a href={`#${to}`} className="max-w-48 shrink-0 truncate rounded text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">{name}</a>
            <span aria-hidden className="text-muted-foreground/60">/</span>
          </Fragment>
        ))}
        <h1 title={title} className="truncate font-medium">{title}</h1>
        {badge && <span className="ml-1 flex shrink-0 items-center gap-2 has-[>[role=group]]:min-w-0 has-[>[role=group]]:shrink">{badge}</span>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
    </header>
  )
}

/** The part under the top line that scrolls. */
export const Scroll = ({ className, children }: { className?: string; children: ReactNode }) => (
  <div className="min-h-0 flex-1 overflow-y-auto px-6 [scrollbar-gutter:stable_both-edges] [scrollbar-width:thin]"><div className={cn('mx-auto flex min-h-full w-full flex-col', className)}>{children}</div></div>
)

/** A page with one column under the top line. */
export function Page({ title, about, trail, icon, badge, actions, className, children }: Props) {
  return (
    <>
      <Bar title={title} trail={trail} badge={badge} actions={actions} />
      <Scroll className={cn('max-w-[1120px] gap-5 pt-2 pb-8 has-[[data-fill]]:h-full has-[[data-fill]]:max-w-none has-[[data-fill]]:pb-3', className)}>
        {(about || icon) && <div className="flex items-center gap-3 px-1 text-sm text-muted-foreground">{icon}<div className="min-w-0 flex-1">{about}</div></div>}
        {children}
      </Scroll>
    </>
  )
}
