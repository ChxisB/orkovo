import { useState } from 'react'
import { FolderOpenIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { request } from '@/lib/api'

/** Opens the folder window of the computer. Where there is none, the path can be typed. */
export function FolderPick({ text, onPick }: { text: string; onPick: (path: string) => Promise<unknown> }) {
  const [picking, setPicking] = useState(false)
  const [typing, setTyping] = useState(false)
  const pick = async () => {
    setPicking(true)
    try {
      const { path } = await request<{ path: string }>('POST', '/folders/pick')
      if (path) await onPick(path)
    } catch (error) {
      toast.error((error as Error).message)
      setTyping(true)
    }
    setPicking(false)
  }
  return (
    <>
      <button type="button" disabled={picking} onClick={pick} className="flex flex-col items-center gap-2.5 rounded-xl border border-dashed border-control bg-card px-5 py-9 text-sm outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50">
        {picking ? <Spinner className="size-5" /> : <FolderOpenIcon aria-hidden className="size-5 text-muted-foreground" />}
        <span><span className="block font-medium">{picking ? 'Choose it in the window that opened' : text}</span><span className="text-muted-foreground">Opens the folder window on your computer</span></span>
      </button>
      {typing ? (
        <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); onPick(String(new FormData(event.currentTarget).get('path')).trim()) }}><Input name="path" required autoFocus aria-label="Folder path" placeholder="~/code/my-project" className="min-w-0 flex-1 basis-60 font-mono" /><Button type="submit" variant="outline">Choose</Button></form>
      ) : <Button variant="link" className="h-auto self-start p-0 text-[13px] text-muted-foreground" onClick={() => setTyping(true)}>Type the folder path instead</Button>}
    </>
  )
}
