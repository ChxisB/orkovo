import { useEffect, useState } from 'react'
import { ArrowUpRightIcon, RefreshCwIcon, SearchIcon, TicketIcon, UserIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Chip, Nothing, Row, Rows, Section, Setting, Tile } from '@/components/bits'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { useRead, useStore, type Project } from '@/lib/api'
import { ago, SPACE } from '@/lib/format'

/** Signs in to Jira on Atlassian's own page, and brings the issues of one Jira project in as tasks. */
export function JiraSection({ project }: { project: Project }) {
  const { state, send } = useStore()
  const [page, setPage] = useState('')
  const [changing, setChanging] = useState(false)
  const { jira: link, jiraSync: sync, space } = project
  const side = SPACE[space].name
  const account = state.spaces[space].jira
  const ready = account && !account.ended
  // The page of Atlassian also opens by itself. The link is for when it did not.
  const signIn = async () => { const answer = await send<{ url: string }>('POST', `/spaces/${space}/jira/sign-in`, {}); if (answer) setPage(answer.url) }
  const set = (change: object | null) => send('PATCH', `/projects/${project.id}/jira`, change ?? {})

  return (
    <Section
      title="Jira"
      about="Brings open issues in as tasks. Orkovo only reads, so nothing changes in Jira."
      action={ready ? <Chip tone="green" dot>Signed in</Chip> : account?.ended ? <Chip tone="amber" dot>Sign in again</Chip> : <Chip dot>Not signed in</Chip>}
      foot={account && <><span className="min-w-0 flex-1 basis-60 wrap-anywhere">{ready ? 'Signed in' : 'Was signed in'} as {[account.name, account.email].filter(Boolean).join(', ') || 'you'}, for your {side} projects.</span><Button variant="ghost" size="sm" onClick={() => (setPage(''), send('POST', `/spaces/${space}/jira/sign-out`, {}))}>Sign out</Button></>}
    >
      {(!ready || (link && !changing)) && <Rows>
        {!ready && (
          <Row className="flex-wrap py-4">
            <Tile icon={UserIcon} />
            <span className="min-w-0 flex-1 basis-56">
              <span className="block font-medium">{account ? 'Your sign-in has ended' : 'Sign in with your own Jira account'}</span>
              <span className="mt-0.5 block text-[13px] leading-5 text-muted-foreground">{page ? <>Finish on Atlassian’s page in your browser. Did it not open? <a href={page} target="_blank" rel="noreferrer" className="underline underline-offset-4">Open it here</a></> : `Atlassian’s own page opens in your browser. It counts for all your ${side} projects.`}</span>
            </span>
            {page && <Spinner />}
            <Button variant={page ? 'outline' : 'default'} onClick={signIn}>{account ? 'Sign in again' : 'Sign in to Jira'}</Button>
          </Row>
        )}
        {link && !changing && (
          <>
            <Row className="flex-wrap py-4">
              <Tile icon={TicketIcon} />
              <span className="min-w-0 flex-1 basis-56">
                <a href={`${link.url}/browse/${link.key}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium wrap-anywhere hover:underline">{link.name} ({link.key})<ArrowUpRightIcon aria-hidden className="size-3.5 text-muted-foreground" /></a>
                <span role="status" className="mt-0.5 block text-[13px] leading-5 text-muted-foreground wrap-anywhere">{sync?.busy ? 'Getting the issues…' : sync?.error ? <span className="text-tone-red-fg">{sync.error}</span> : sync?.at ? `Synced ${ago(sync.at)}. It syncs every 5 minutes.` : 'Not synced yet.'}</span>
              </span>
              {ready && <Button variant="outline" size="sm" disabled={sync?.busy} onClick={() => send('POST', `/projects/${project.id}/jira/sync`, {})}>{sync?.busy ? <Spinner /> : <RefreshCwIcon />}Sync now</Button>}
              {ready && <Button variant="ghost" size="sm" onClick={() => setChanging(true)}>Change</Button>}
              <Button variant="ghost" size="sm" title="The tasks that came in stay here" onClick={async () => { if (await set(null)) toast.success('Disconnected. The tasks that came in stay here.') }}>Disconnect</Button>
            </Row>
            {ready && <Setting title="Only issues assigned to me" htmlFor="jira-mine" about="Off: every open issue of this Jira project comes in."><Switch id="jira-mine" checked={link.mine} onCheckedChange={(mine) => set({ ...link, mine })} /></Setting>}
          </>
        )}
      </Rows>}
      {ready && (!link || changing) && <Choose project={project} onChoose={async (choice) => { if (await set({ mine: link?.mine ?? true, ...choice })) setChanging(false) }} onClose={changing ? () => setChanging(false) : undefined} />}
    </Section>
  )
}

/** Which Jira project belongs to this project. A click connects it. */
function Choose({ project, onChoose, onClose }: { project: Project; onChoose: (choice: { site: string; key: string; name: string }) => Promise<void>; onClose?: () => void }) {
  const [picked, setPicked] = useState('')
  const [text, setText] = useState('')
  const [find, setFind] = useState('')
  const [busy, setBusy] = useState('')
  useEffect(() => { const timer = setTimeout(() => setFind(text.trim()), 300); return () => clearTimeout(timer) }, [text])
  const sites = useRead<{ sites: { id: string; name: string; url: string }[] }>(`/spaces/${project.space}/jira/sites`)
  const site = picked || sites.data?.sites[0]?.id || ''
  const found = useRead<{ projects: { key: string; name: string }[] }>(site && `/spaces/${project.space}/jira/projects?site=${encodeURIComponent(site)}&find=${encodeURIComponent(find)}`)
  const error = sites.error || found.error
  return (
    <div className="border-t">
      <div className="flex flex-wrap items-center gap-2 px-5 py-4">
        <span className="min-w-0 flex-1 basis-56"><span className="block font-medium">Which Jira project belongs to {project.name}?</span><span className="mt-0.5 block text-[13px] text-muted-foreground">The issues assigned to you come in first. You can switch that to all issues after.</span></span>
        {(sites.data?.sites.length ?? 0) > 1 && (
          <Select value={site} onValueChange={setPicked}>
            <SelectTrigger aria-label="Jira site" className="w-48"><SelectValue /></SelectTrigger>
            <SelectContent>{sites.data!.sites.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
          </Select>
        )}
        <div className="relative w-56"><SearchIcon aria-hidden className="absolute top-2 left-3 size-4 text-muted-foreground" /><Input type="search" aria-label="Search Jira projects" placeholder="Search projects" value={text} onChange={(event) => setText(event.target.value)} className="pl-9" /></div>
        {onClose && <Button variant="ghost" size="sm" onClick={onClose}>Cancel</Button>}
      </div>
      {error ? <p role="alert" className="border-t px-5 py-4 text-tone-red-fg wrap-anywhere">{error}</p>
        : sites.data && !sites.data.sites.length ? <Nothing>This account has no Jira site that Orkovo may read.</Nothing>
        : !found.data ? <p className="flex items-center gap-2 border-t px-5 py-4 text-muted-foreground"><Spinner />Asking Jira</p>
        : found.data.projects.length ? (
          <ul className="lined max-h-72 overflow-y-auto border-t">
            {found.data.projects.map(({ key, name }) => (
              <li key={key}><button type="button" disabled={Boolean(busy)} className="flex w-full items-center gap-3 px-5 py-3 text-left outline-none hover:bg-muted/40 focus-visible:bg-muted/60" onClick={async () => { setBusy(key); await onChoose({ site, key, name }); setBusy('') }}>
                <span className="min-w-0 flex-1 font-medium wrap-anywhere">{name}</span><span className="text-[13px] text-muted-foreground">{key}</span>{busy === key ? <Spinner /> : <span className="text-[13px] font-medium underline underline-offset-4">Connect</span>}
              </button></li>
            ))}
          </ul>
        ) : <Nothing>No Jira project with that name.</Nothing>}
    </div>
  )
}

/** On the Tasks tab, only when the issues have stopped coming in. */
export function JiraTrouble({ project }: { project: Project }) {
  const { state } = useStore()
  const account = state.spaces[project.space].jira
  const problem = !project.jira ? '' : !account || account.ended ? 'You are not signed in to Jira any more.' : project.jiraSync?.error
  if (!problem) return null
  return <Alert><TicketIcon /><AlertTitle>Issues from Jira are not coming in</AlertTitle><AlertDescription><p>{problem} <a href={`#/projects/${project.id}/factory`} className="underline underline-offset-4">Look at the Jira settings</a></p></AlertDescription></Alert>
}
