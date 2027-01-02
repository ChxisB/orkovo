import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { CheckIcon } from 'lucide-react'
import { Chip, Label, Row, Rows, Section } from '@/components/bits'
import { Confirm } from '@/components/confirm'
import { QuietTrigger } from '@/components/message-box'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { otherSide, request, useRead, useStore, type AiAccount, type Provider, type Space, type SpaceId } from '@/lib/api'
import { AI, notReady, PROVIDERS, SPACE } from '@/lib/format'
import { cn } from '@/lib/utils'

const COLOUR: Record<Provider, string> = { claude: 'bg-[#b4532a]', openai: 'bg-[#0f6b57]', google: 'bg-[#2f5fd0]', opencode: 'bg-[#6d3fb8]' }
/** The first letter in its own colour, so you see at once who does something. */
export const AiTile = ({ provider = 'claude', big }: { provider?: Provider; big?: boolean }) => (
  <span aria-hidden className={cn('grid shrink-0 place-items-center font-semibold text-white', COLOUR[provider], big ? 'size-9 rounded-[10px] text-base' : 'size-5 rounded-md text-[11px]')}>{AI[provider].name[0]}</span>
)

/** Choose who does it, out of who is signed in. */
export function AiSelect({ label, value, onChange, quiet, accounts }: { label: string; value: Provider; onChange: (provider: Provider) => void; /** Only words, inside a message box. */ quiet?: boolean; /** Those of a project. Without them, of the side you are on. */ accounts?: Space['ai'] }) {
  const { state, space } = useStore()
  const ai = accounts ?? state.spaces[space].ai
  return (
    <Select value={value} onValueChange={(next) => onChange(next as Provider)}>
      {quiet ? <QuietTrigger aria-label={label}><SelectValue /></QuietTrigger> : <SelectTrigger aria-label={label} className="min-w-36 bg-card"><SelectValue /></SelectTrigger>}
      <SelectContent>{PROVIDERS.map((id) => <SelectItem key={id} value={id} disabled={!ai[id].signedIn && id !== value}><AiTile provider={id} />{AI[id].name}{!ai[id].signedIn && <span className="text-muted-foreground">{notReady(id)}</span>}</SelectItem>)}</SelectContent>
    </Select>
  )
}

/** The buttons to sign in to one of them, for this side. */
export function SignIn({ space, provider }: { space: SpaceId; provider: Provider }) {
  const { state, send } = useStore()
  const [busy, setBusy] = useState(false)
  const { installed, signedIn, own, signingIn, holder, old, keys } = state.spaces[space].ai[provider]
  const { name, program, get } = AI[provider]
  const act = async (path: string, body?: object) => { setBusy(true); await send('POST', path, { provider, ...body }); setBusy(false) }
  // Before the waiting below: a key that is being added must not take the dialog away.
  if (provider === 'opencode') return (
    <>
      {!signedIn && <Button variant="ghost" size="sm" disabled={busy} onClick={() => act('/ai/check')}>{busy && <Spinner />}Check again</Button>}
      {installed && !old ? <ConnectService space={space} first={!signedIn && !keys?.length} />
        : <Button asChild variant="outline" size="sm"><a href={get} target="_blank" rel="noreferrer">Get {program}</a></Button>}
    </>
  )
  if (signingIn) return <><span role="status" className="flex items-center gap-2 text-[13px] text-muted-foreground"><Spinner />Waiting for you</span><Button variant="outline" size="sm" aria-label={`Cancel signing in to ${name}`} onClick={() => act(`/spaces/${space}/stop-sign-in`)}>Cancel</Button></>
  if (!installed) return <><Button variant="ghost" size="sm" disabled={busy} onClick={() => act('/ai/check')}>{busy && <Spinner />}Check again</Button><Button asChild variant="outline" size="sm"><a href={get} target="_blank" rel="noreferrer">Get {program}</a></Button></>
  // Google's program keeps one account per computer, so only one side can have it.
  if (signedIn ? own || provider === 'google' : provider === 'google' && holder && holder !== space) return null
  return (
    <>
      {!signedIn && !holder && provider !== 'google' && <Button variant="ghost" size="sm" disabled={busy} title={`Takes the account that ${program} is already signed in with`} onClick={() => act(`/spaces/${space}/sign-in`, { computer: true })}>Use this computer’s</Button>}
      <Button variant={signedIn ? 'outline' : 'default'} size="sm" disabled={busy} aria-label={signedIn ? `Use another ${name} account` : `Sign in to ${name}`} onClick={() => act(`/spaces/${space}/sign-in`)}>{busy && <Spinner />}{signedIn ? 'Use another account' : 'Sign in'}</Button>
    </>
  )
}

/** OpenCode has no page to sign in on: you paste the key of a service. `first`: nothing works yet. */
function ConnectService({ space, first }: { space: SpaceId; first: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button variant={first ? 'default' : 'outline'} size="sm">Connect a service</Button></DialogTrigger>
      <DialogContent showCloseButton={false}><ServiceForm space={space} onDone={() => setOpen(false)} /></DialogContent>
    </Dialog>
  )
}

/** Only there while the dialog is open, so the key is gone when it closes. */
function ServiceForm({ space, onDone }: { space: SpaceId; onDone: () => void }) {
  const { refresh } = useStore()
  const id = useId()
  const list = useRead<{ services: { id: string; name: string }[] }>(`/spaces/${space}/opencode`)
  const [integration, setIntegration] = useState('')
  const [key, setKey] = useState('')
  const [refused, setRefused] = useState('')
  const [busy, setBusy] = useState(false)
  const side = SPACE[space].name
  const error = refused || list.error
  // Not `send`: what went wrong belongs in the dialog.
  const connect = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setRefused('')
    try {
      await request('POST', `/spaces/${space}/sign-in`, { provider: 'opencode', integration, key })
      await refresh()
      onDone()
    } catch (problem) {
      setRefused((problem as Error).message)
      setBusy(false)
    }
  }
  return (
    <form className="grid gap-4" onSubmit={connect}>
      <DialogTitle>Connect a service</DialogTitle>
      <DialogDescription>For your {side} projects. The key goes to OpenCode for {side} only. Orkovo does not keep it.</DialogDescription>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}service`}>Service</Label>
        {/* Not disabled while it loads, or the dialog would open with the cursor in the key. */}
        <Select value={integration} onValueChange={setIntegration} disabled={list.data?.services.length === 0}>
          <SelectTrigger id={`${id}service`} className="w-full"><SelectValue placeholder={list.data ? 'Choose a service' : list.error ? 'No services' : 'Looking for services'} /></SelectTrigger>
          <SelectContent>{list.data?.services.toSorted((a, b) => a.name.localeCompare(b.name)).map((service) => <SelectItem key={service.id} value={service.id}>{service.name}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}key`}>Key</Label>
        <Input id={`${id}key`} type="password" autoComplete="off" spellCheck={false} placeholder="Paste the key here" value={key} onChange={(event) => setKey(event.target.value)} />
      </div>
      {error && <p role="alert" className="text-[13px] leading-5 text-destructive wrap-anywhere">{error}</p>}
      <DialogFooter>
        <DialogClose asChild><Button type="button" variant="outline" disabled={busy}>Cancel</Button></DialogClose>
        <Button type="submit" disabled={busy || !integration || !key.trim()}>{busy && <Spinner />}Connect</Button>
      </DialogFooter>
    </form>
  )
}

const and = new Intl.ListFormat('en-GB')
/** What the row of OpenCode says. A side has keys of services, and can use the models of this computer too. */
function openCodeAbout(space: SpaceId, { installed, signedIn, old, checking, keys = [], models = [] }: AiAccount, simple?: boolean) {
  if (checking && !signedIn) return 'Looking for models'
  if (!installed) return 'First get OpenCode 2. Then press Check again.'
  if (old) return 'Update OpenCode to version 2, then press Check again.'
  const many = keys.length > 1
  if (!signedIn) return keys.length
    ? `${and.format(keys)} ${many ? 'are' : 'is'} connected, but ${many ? 'have' : 'has'} no model to use. Check the ${many ? 'keys' : 'key'}, or start Ollama or LM Studio.`
    : 'Start Ollama or LM Studio, or connect a service with a key.'
  const here = models.some((model) => /^(ollama|lmstudio)\//.test(model.id))
  const ready = keys.length ? and.format(here ? [...keys, 'models on this computer'] : keys) : 'Models on this computer'
  return simple ? ready : `${ready} · only for your ${space} projects`
}

/** Who does the steps where nobody was chosen. */
export function firstAi({ ai, provider }: Space) {
  const on = PROVIDERS.filter((id) => ai[id].signedIn)
  return { on, first: ai[provider].signedIn ? provider : (on[0] ?? provider) }
}

/** `simple`: in the first steps, with only what you need to begin. */
export function Account({ space, provider, simple }: { space: SpaceId; provider: Provider; simple?: boolean }) {
  const { state, send } = useStore()
  const account = state.spaces[space].ai[provider]
  const { installed, signedIn, email, plan, own, holder, problem, checking, withKey, keys = [] } = account
  const { name, program, planName } = AI[provider]
  const other = SPACE[otherSide(space)].name
  // OpenCode keeps a key at once, so there is no page in the browser to wait for.
  const opencode = provider === 'opencode'
  const signingIn = account.signingIn && !opencode
  const about = opencode ? openCodeAbout(space, account, simple)
    : signingIn
    ? 'Sign in on the page that opened in your browser. Check which account it shows before you agree.'
    : checking && !signedIn ? 'Looking for your account'
    : !installed ? `First get ${program}, the program ${name === 'Claude' ? 'Anthropic' : name} makes for this. Then press Check again.`
    : signedIn && simple ? email || 'Signed in'
    : signedIn ? `${email || 'Signed in'} · only for your ${space} projects${own ? '' : `, through ${program} on this computer`}`
      : provider === 'google' && holder && holder !== space ? `${other} has ${name} on this computer, and ${program} keeps only one account.`
      : withKey ? `${program} is signed in with an API key here. Orkovo does not use those, so sign in with your own plan.`
      : simple ? `Uses your ${provider === 'google' ? 'Google AI plan' : planName('')}`
      : `Use a ${name} plan of its own for your ${space} projects. You sign in on ${name}’s own page.`
  const ends = own || provider === 'google'
  const { on, first } = firstAi(state.spaces[space])
  const badge = signedIn && !signingIn && <Chip tone="green" dot>{planName(plan)}</Chip>
  const Name = simple ? 'h2' : 'h3'
  return (
    <Row className="flex-wrap py-4">
      <AiTile provider={provider} big />
      <div className="min-w-0 flex-1 basis-56">
        <span className="flex items-center gap-2"><Name className="font-medium">{name}</Name>{simple && badge}</span>
        <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground wrap-anywhere">{about}</p>
        {problem && !signingIn && <p role="alert" className="mt-1 text-[13px] leading-5 text-tone-amber-fg wrap-anywhere">{problem}</p>}
      </div>
      {!simple && badge}
      <SignIn space={space} provider={provider} />
      {simple && badge && on.length > 1 && (provider === first ? <span className="text-[13px] text-muted-foreground">Default</span> : <Button variant="ghost" size="sm" aria-label={`Make ${name} the default`} onClick={() => send('PATCH', `/spaces/${space}`, { provider })}>Make default</Button>)}
      {!simple && (opencode ? keys.length > 0 : badge) && (
        <Confirm
          title={opencode ? `Sign out of OpenCode for ${SPACE[space].name}?` : `Stop using this ${name} account for ${SPACE[space].name}?`}
          text={opencode ? `This removes the keys of ${SPACE[space].name}: ${and.format(keys)}. Models on this computer still work. You can connect again later.` : provider === 'google' ? `This signs ${program} out on this computer. You can sign in again later.` : own ? `Orkovo signs out of ${email || 'this account'}. Its chats stay on this computer, and you can sign in again later.` : `${program} stays signed in on this computer. Only ${SPACE[space].name} stops using it.`}
          yes={ends ? 'Sign out' : 'Stop using it'} onYes={() => send('POST', `/spaces/${space}/sign-out`, { provider })}
        >
          <Button variant="outline" size="sm" aria-label={ends ? `Sign out of ${name}` : `Stop using ${name} here`}>{ends ? 'Sign out' : 'Stop using it'}</Button>
        </Confirm>
      )}
    </Row>
  )
}

export function AiAccounts({ space }: { space: SpaceId }) {
  const { state, send } = useStore()
  const { ai, provider: first } = state.spaces[space]
  const { signedIn, checking } = ai[first]
  return (
    <Section title="AI accounts" about={`Orkovo does your ${space} projects with these. Work and Personal never share an account or a key, but both can use models on this computer.`}>
      <Rows>{PROVIDERS.map((provider) => <Account key={provider} space={space} provider={provider} />)}</Rows>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/55 px-5 py-3">
        <div className="min-w-0 flex-1 basis-56">
          <h3 className="font-medium">Default AI</h3>
          <p className={cn('text-[13px] leading-5', signedIn || checking ? 'text-muted-foreground' : 'text-tone-amber-fg')}>{signedIn || checking ? 'It does every step, unless you choose another one for that step. New chats start with it too.' : `${AI[first].name} is ${notReady(first)} here. ${first === 'opencode' ? 'Set it up' : 'Sign in'} above, or choose another one.`}</p>
        </div>
        <AiSelect label="Default AI" value={first} onChange={(provider) => send('PATCH', `/spaces/${space}`, { provider })} />
      </div>
    </Section>
  )
}

const Yes = ({ children = 'Yes' }: { children?: ReactNode }) => <span className="flex items-center gap-2"><CheckIcon aria-hidden className="size-4 shrink-0 text-tone-green-fg" />{children}</span>
const No = ({ children = 'No' }: { children?: ReactNode }) => <span className="text-muted-foreground">{children}</span>
const CAN: [string, ReactNode, ReactNode, ReactNode, ReactNode][] = [
  ['Plan, build, review and test your tasks', <Yes />, <Yes />, <Yes />, <Yes />],
  ['Chat with it in Orkovo', <Yes />, <Yes />, <Yes />, <Yes />],
  ['Asks you when it needs a yes', <Yes>While it works</Yes>, <Yes>While it works</Yes>, <No>Skips that part, then tells you</No>, <Yes>While it works</Yes>],
  ['Reads your message while it works', <Yes />, <Yes />, <No>When it is done</No>, <Yes />],
  ['Go on with the same chat in VS Code', <Yes />, <No />, <No />, <No />],
  ['Agents of Claude Code, and artifacts on claude.ai', <Yes />, <No />, <No />, <No />],
  ['How it keeps out of other folders', 'Rules of Claude Code', 'Cannot write there, can read', 'Rules of Antigravity', 'Rules only. A command can reach them'],
]
export const AiAbilities = () => (
  <Section>
    <table className="w-full table-fixed text-left text-sm">
      <thead><tr className="[&_th]:px-3 [&_th]:py-3 [&_th]:align-bottom [&_th]:font-medium"><th scope="col" className="w-[30%] text-[13px] text-muted-foreground">What it can do in Orkovo</th>{PROVIDERS.map((id) => <th key={id} scope="col"><span className="flex flex-wrap items-center gap-x-2 gap-y-1"><AiTile provider={id} />{AI[id].name}</span></th>)}</tr></thead>
      <tbody>{CAN.map(([what, ...cells]) => <tr key={what} className="border-t [&>*]:px-3 [&>*]:py-3 [&>*]:align-top"><th scope="row" className="font-normal">{what}</th>{cells.map((cell, at) => <td key={at}>{cell}</td>)}</tr>)}</tbody>
    </table>
  </Section>
)
