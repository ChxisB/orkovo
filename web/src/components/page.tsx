import { Fragment, type ReactNode } from 'react'
import { ChevronRightIcon, PlusIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { cn } from '@/lib/utils'

type Props = {
  title: string; /** Its name in the bar at the top, when that differs. */ crumb?: string; about?: ReactNode; trail?: [string, string][]; icon?: ReactNode; badge?: ReactNode
  /** Next to the title. */ actions?: ReactNode
  /** In the bar at the top, instead of "New task". */ top?: ReactNode
  /** Widest the page may get. */ className?: string
  children: ReactNode
}

/** Where you are, and the main button on the right. */
export function Bar({ crumb, trail = [], top }: Pick<Props, 'crumb' | 'trail' | 'top'>) {
  return (
    <header className="flex h-13 shrink-0 items-center gap-2 border-b px-4">
      <SidebarTrigger className="-ml-1" />
      <nav aria-label="Where you are" className="mr-auto flex min-w-0 items-center gap-1.5 text-sm">
        {trail.map(([name, to]) => (
          <Fragment key={to}>
            <a href={`#${to}`} className="shrink-0 text-muted-foreground hover:text-foreground max-sm:hidden">{name}</a>
            <ChevronRightIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground max-sm:hidden" />
          </Fragment>
        ))}
        <span aria-current="page" className="truncate font-medium">{crumb}</span>
      </nav>
      {top ?? <Button asChild size="sm"><a href="#/tasks/new"><PlusIcon />New task</a></Button>}
    </header>
  )
}

/** Every page has the same top: where you are, one plain sentence, and the main button on the right. */
export function Page({ title, crumb = title, about, trail, icon, badge, actions, top, className, children }: Props) {
  return (
    <>
      <Bar crumb={crumb} trail={trail} top={top} />
      <div className={cn('mx-auto flex w-full max-w-[1280px] flex-1 flex-col gap-6 p-4 sm:p-7', className)}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 flex-1 basis-80 items-start gap-3.5">
            {icon}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h1 className="text-2xl leading-8 font-semibold tracking-tight text-balance wrap-anywhere">{title}</h1>
                {badge}
              </div>
              {about && <div className="mt-1 text-sm text-muted-foreground">{about}</div>}
            </div>
          </div>
          {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </div>
        {children}
      </div>
    </>
  )
}
