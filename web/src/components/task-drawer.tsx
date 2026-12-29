// A task in a drawer at the side, over the page you are on. Full view opens the page of the task.
import { useEffect, useState } from 'react'
import { Edge, useWidth } from '@/components/resize'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { PEEK, type Peek } from '@/lib/peek'
import { TaskPeek } from '@/pages/task'

export function TaskDrawer() {
  const [shown, setShown] = useState<Peek>()
  // Apart from what is shown, so that it is still there while the drawer slides away.
  const [open, setOpen] = useState(false)
  const [width, setWidth] = useWidth('drawer')
  useEffect(() => {
    const show = (event: Event) => (setShown((event as CustomEvent<Peek>).detail), setOpen(true))
    addEventListener(PEEK, show)
    return () => removeEventListener(PEEK, show)
  }, [])
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent
        showCloseButton={false} aria-describedby={undefined} tabIndex={-1} style={{ width: `min(${width ?? 640}px, 100%)` }}
        className="gap-0 bg-background outline-none data-[side=right]:sm:max-w-none"
        // Esc closes a question that popped up in here, and only the next one the drawer.
        onEscapeKeyDown={(event) => { if ((event.target as Element).closest('[data-question]')) event.preventDefault() }}
        // No button is picked out when it opens.
        onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).focus() }}
        // The "Undo" of a message in the corner does not close it.
        onInteractOutside={(event) => { if ((event.target as Element).closest('[data-sonner-toaster]')) event.preventDefault() }}
      >
        {shown && <TaskPeek key={shown.id} id={shown.id} close={() => setOpen(false)} />}
        <Edge side="left" label="Width of the drawer" min={420} max={() => window.innerWidth - 80} width={width} onWidth={setWidth} />
      </SheetContent>
    </Sheet>
  )
}
