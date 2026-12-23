import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from '@/components/ui/dialog'

/** Asks once more before something that can't be undone. The child is the button that opens it. */
export function Confirm({ title, text, yes, onYes, children }: { title: string; text: string; yes: string; onYes: () => void; children: ReactNode }) {
  return (
    <Dialog>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent showCloseButton={false}>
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
