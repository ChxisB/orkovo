import type { ReactNode, RefObject } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from '@/components/ui/dialog'

/** Asks once more before something that can't be undone. The child is the button that opens it. Without one, `open` does. */
export function Confirm({ title, text, yes, onYes, open, onOpenChange, back, children }: {
  title: string; text: string; yes: string; onYes: () => void; open?: boolean; onOpenChange?: (open: boolean) => void
  /** Gets the focus when it closes, where no button opened it. */ back?: RefObject<HTMLElement | null>; children?: ReactNode
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {children && <DialogTrigger asChild>{children}</DialogTrigger>}
      <DialogContent showCloseButton={false} onCloseAutoFocus={back && ((event) => { event.preventDefault(); back.current?.focus() })}>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="wrap-anywhere">{text}</DialogDescription>
        <DialogFooter>
          <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
          <DialogClose asChild><Button variant="destructive" onClick={onYes}>{yes}</Button></DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
