// The Git panel beside a chat: how its folder stands, and pull, push, commit and a pull request.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { request, useRead, type GitState, type OpenChat } from '@/lib/api'
import { ago } from '@/lib/format'
import { cn } from '@/lib/utils'

const SECTION = 'px-4 pt-3 pb-3.5'
const HEAD = 'mb-1.5 text-xs font-medium text-muted-foreground'
const QUIET = 'mt-2 text-xs text-muted-foreground wrap-anywhere'
const RING = 'outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset'
// Off, but not `disabled`: that would throw the keyboard focus out of the panel.
const OFF = 'aria-disabled:pointer-events-none aria-disabled:opacity-50'

type Action = 'fetch' | 'commit' | 'pull' | 'push' | 'pr'
type Done = { said?: string; url?: string; error?: string }

/** How the folder of a chat stands, and what was done there. It stays when the panel closes. While it is closed, Git does not run at every step of the AI. */
export function useGit(chat: OpenChat, open: boolean) {
  const [turn, setTurn] = useState(0)
  const { data } = useRead<{ git: GitState | null }>(`/chats/${chat.id}/git`, [chat.state, open && chat.version, turn].join())
  const [busy, setBusy] = useState<Action | ''>('')
  const [done, setDone] = useState<Done>({})
  const [old, setOld] = useState(false)
  const [typed, setMessage] = useState<string>()
  const message = typed ?? [...chat.title.replace(/\s+/g, ' ').trim()].slice(0, 72).join('')
  const act = async (what: Action, body: object = {}) => {
    setBusy(what)
    // Nobody pressed for the fetch, so what was said before it stays.
    if (what !== 'fetch') setDone({})
    try {
      const answer = await request<Done>('POST', `/chats/${chat.id}/git/${what}`, body)
      if (what !== 'fetch') setDone(answer)
      if (what === 'commit') setMessage('')
      else setOld(false)
    } catch (error) {
      if (what === 'fetch') setOld(true)
      else setDone({ error: (error as Error).message })
    }
    setBusy('')
    setTurn((now) => now + 1)
  }
  return { state: data?.git, busy, done, old, message, setMessage, act }
}

/** `live`: the AI works in these files. */
export function GitPanel({ git, tools, live }: { git: GitState; tools: ReturnType<typeof useGit>; live: boolean }) {
  const { busy, done, old, message, setMessage, act } = tools
  const off = live || busy !== ''
  const noRemote = !git.remote || !git.branch
  const onMain = git.remote && git.branch !== '' && git.branch === git.main
  const canCommit = !off && git.branch !== '' && message.trim() !== ''
  const why = live ? 'You can use these when the answer is finished.'
    : busy === 'fetch' ? 'Asking the remote what is new.'
    : !git.branch ? 'This folder is on no branch. Switch to a branch first.'
    : onMain ? `You are on ${git.main}. A pull request needs a branch of its own.` : ''

  const asked = useRef(false)
  useEffect(() => {
    // Once, also where React runs an effect twice, and not on top of an action that still runs.
    if (asked.current || busy) return
    asked.current = true
    act('fetch')
  })
  // The form goes when all is committed. A focus in it moves to its section, not out of the panel.
  const work = useRef<HTMLElement>(null)
  const leaving = useCallback((form: HTMLFormElement) => () => { if (form.contains(document.activeElement)) work.current?.focus() }, [])

  const button = (what: Action, label: string, cannot: boolean, variant: 'default' | 'outline' = 'outline') => (
    <Button variant={variant} size="sm" aria-disabled={off || cannot} className={OFF} onClick={() => { if (!off && !cannot) act(what) }}>
      {busy === what && <Spinner />}{label}
    </Button>
  )

  return (
    <div className="flex flex-col divide-y pb-6 text-[13px]">
      <section aria-label="Branch" className={SECTION}>
        <p className="font-mono font-medium wrap-anywhere">{git.branch || 'No branch'}</p>
        <p className="text-muted-foreground wrap-anywhere">
          {!git.remote ? 'This project has no remote yet.'
            : !git.main ? (git.behind ? `${git.behind} behind` : 'Nothing on the remote to compare with yet.')
            : `${git.ahead} ahead of ${onMain ? `origin/${git.main}` : git.main}, ${git.behind} behind`}
        </p>
        {old && <p className={QUIET}>The remote could not be reached, so these numbers may be old.</p>}
        <div className="mt-2.5 flex flex-wrap gap-2">
          {button('pull', 'Pull', noRemote)}
          {button('push', 'Push', noRemote)}
          {button('pr', 'Open pull request', noRemote || onMain, 'default')}
        </div>
        {why && <p className={QUIET}>{why}</p>}
        {/* Always there, so that a screen reader hears it change. */}
        <p role="status" className="wrap-anywhere">
          {done.said && <span className="mt-2 block">{done.said}</span>}
          {done.url?.startsWith('https://') && <a href={done.url} target="_blank" rel="noreferrer" className="block rounded underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">{done.url.split('?')[0]}</a>}
        </p>
        {done.error && <p role="alert" className="mt-2 whitespace-pre-wrap text-tone-red-fg wrap-anywhere">{done.error}</p>}
      </section>

      <section ref={work} tabIndex={-1} aria-label="Not committed" className={cn(SECTION, RING)}>
        <h3 className={HEAD}>Not committed</h3>
        {!git.files.length ? <p className="text-muted-foreground">Everything is committed.</p> : (
          <>
            {/* Its own scrolling, so a long list does not push the message out of sight. */}
            <ul tabIndex={0} aria-label="Files that are not committed" className={cn('max-h-[40vh] overflow-y-auto rounded-md [scrollbar-width:thin]', RING)}>
              {git.files.map(({ path, how }) => (
                <li key={path} className="flex items-baseline gap-3 py-0.5">
                  <span className="min-w-0 flex-1 truncate font-mono text-xs" title={path}>{path}</span>
                  <span className={cn('shrink-0 text-xs', how === 'conflict' ? 'text-tone-red-fg' : 'text-muted-foreground')}>{how}</span>
                </li>
              ))}
            </ul>
            {git.more > 0 && <p className="text-xs text-muted-foreground">and {git.more} more</p>}
            <form ref={leaving} className="mt-2.5 flex gap-2" onSubmit={(event) => { event.preventDefault(); if (canCommit) act('commit', { message }) }}>
              <Input aria-label="Commit message" value={message} readOnly={busy === 'commit'} onChange={(event) => setMessage(event.target.value)} className="text-[13px] md:text-[13px]" />
              <Button type="submit" variant="outline" aria-disabled={!canCommit} className={cn('text-[13px]', OFF)}>{busy === 'commit' && <Spinner />}Commit</Button>
            </form>
            {!message.trim() && <p className={QUIET}>Write a message to commit.</p>}
          </>
        )}
      </section>

      {git.commits.length > 0 && (
        <section aria-label="Recent commits" className={SECTION}>
          <h3 className={HEAD}>Recent commits</h3>
          <ul>
            {git.commits.map(({ subject, at }, index) => (
              <li key={index} className="flex items-baseline gap-3 py-0.5">
                <span className="min-w-0 flex-1 truncate" title={subject}>{subject}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{ago(at)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
