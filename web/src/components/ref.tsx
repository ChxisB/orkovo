// The reference of a task or a chat on the page: to copy it, to press it in a text, and where its address leads.
import { useEffect, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Page } from '@/components/page'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { request, useStore } from '@/lib/api'
import { isGiven } from '@/lib/refs'
import { cn } from '@/lib/utils'

/** Press it to copy it. Nothing without a reference: the page can be newer than the server. */
export function Ref({ value, className }: { value?: string; className?: string }) {
  if (!value) return null
  return (
    <button
      type="button" aria-label={`Copy the reference ${value}`} title="Copy the reference"
      onClick={() => navigator.clipboard.writeText(value).then(() => toast(`${value} copied`), () => toast.error('This could not be copied.'))}
      className={cn('shrink-0 rounded px-1 text-xs font-normal whitespace-nowrap text-muted-foreground tabular-nums outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset', className)}
    >
      {value}
    </button>
  )
}

/** A reference in something that was written. It is a link only when that number was given out. */
export function RefLink({ value, children = value }: { value: string; children?: ReactNode }) {
  const { state, tasks } = useStore()
  if (!isGiven(value, state.refs)) return children
  // Only a task of this view shows its title, so that nothing of the other side does.
  return <a href={`#/ref/${value}`} title={tasks.find((task) => task.ref === value)?.title} className="font-medium text-tone-blue-fg underline underline-offset-4">{children}</a>
}

/** The address of a reference: finds where it leads and goes there. */
export function RefPage({ value }: { value: string }) {
  const { refresh } = useStore()
  const [problem, setProblem] = useState('')
  useEffect(() => {
    let on = true
    request<{ path: string }>('GET', `/refs/${value}`)
      .then(async ({ path }) => {
        // An old finished task is only in the state after it was looked up.
        await refresh()
        // In place of this address, so that Back does not lead here again.
        if (on) location.replace(`#${path}`)
      })
      .catch((error: Error) => on && setProblem(error.message))
    return () => void (on = false)
  }, [value, refresh])
  if (!problem) return <Spinner aria-label="Loading" className="m-auto size-5" />
  return <Page title="Nothing has this reference" trail={[['Chats', '/chats']]} about={problem}><Button asChild variant="outline" className="self-start"><a href="#/chats">See all chats</a></Button></Page>
}
