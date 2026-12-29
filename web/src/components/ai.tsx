import { useState, type ReactNode } from 'react'
import { CheckIcon } from 'lucide-react'
import { Chip, Row, Rows, Section } from '@/components/bits'
import { Confirm } from '@/components/confirm'
import { QuietTrigger } from '@/components/message-box'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { otherSide, useStore, type Provider, type Space, type SpaceId } from '@/lib/api'
import { AI, PROVIDERS, SPACE } from '@/lib/format'
import { cn } from '@/lib/utils'

const COLOUR: Record<Provider, string> = { claude: 'bg-[#b4532a]', openai: 'bg-[#0f6b57]', google: 'bg-[#2f5fd0]' }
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
      <SelectContent>{PROVIDERS.map((id) => <SelectItem key={id} value={id} disabled={!ai[id].signedIn && id !== value}><AiTile provider={id} />{AI[id].name}{!ai[id].signedIn && <span className="text-muted-foreground">not signed in</span>}</SelectItem>)}</SelectContent>
    </Select>
  )
}

/** The buttons to sign in to one of them, for this side. */
export function SignIn({ space, provider }: { space: SpaceId; provider: Provider }) {
  const { state, send } = useStore()
  const [busy, setBusy] = useState(false)
  const { installed, signedIn, own, signingIn, holder } = state.spaces[space].ai[provider]
  const { name, program, get } = AI[provider]
  const act = async (path: string, body?: object) => { setBusy(true); await send('POST', path, { provider, ...body }); setBusy(false) }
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

/** Who does the steps where nobody was chosen. */
export function firstAi({ ai, provider }: Space) {
  const on = PROVIDERS.filter((id) => ai[id].signedIn)
  return { on, first: ai[provider].signedIn ? provider : (on[0] ?? provider) }
}

/** `simple`: in the first steps, with only what you need to begin. */
export function Account({ space, provider, simple }: { space: SpaceId; provider: Provider; simple?: boolean }) {
  const { state, send } = useStore()
  const { installed, signedIn, email, plan, own, holder, problem, signingIn, checking, withKey } = state.spaces[space].ai[provider]
  const { name, program, planName } = AI[provider]
  const other = SPACE[otherSide(space)].name
  const about = signingIn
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
      {!simple && badge && (
        <Confirm
          title={`Stop using this ${name} account for ${SPACE[space].name}?`}
          text={provider === 'google' ? `This signs ${program} out on this computer. You can sign in again later.` : own ? `Orkovo signs out of ${email || 'this account'}. Its chats stay on this computer, and you can sign in again later.` : `${program} stays signed in on this computer. Only ${SPACE[space].name} stops using it.`}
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
    <Section title="AI accounts" about={`Orkovo does your ${space} projects with these. Work and Personal never use the same account, and each one counts towards its own plan. No API key is used.`}>
      <Rows>{PROVIDERS.map((provider) => <Account key={provider} space={space} provider={provider} />)}</Rows>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/55 px-5 py-3">
        <div className="min-w-0 flex-1 basis-56">
          <h3 className="font-medium">Default AI</h3>
          <p className={cn('text-[13px] leading-5', signedIn || checking ? 'text-muted-foreground' : 'text-tone-amber-fg')}>{signedIn || checking ? 'It does every step, unless you choose another one for that step. New chats start with it too.' : `${AI[first].name} is not signed in here. Sign in above, or choose another one.`}</p>
        </div>
        <AiSelect label="Default AI" value={first} onChange={(provider) => send('PATCH', `/spaces/${space}`, { provider })} />
      </div>
    </Section>
  )
}

const Yes = ({ children = 'Yes' }: { children?: ReactNode }) => <span className="flex items-center gap-2"><CheckIcon aria-hidden className="size-4 shrink-0 text-tone-green-fg" />{children}</span>
const No = ({ children = 'No' }: { children?: ReactNode }) => <span className="text-muted-foreground">{children}</span>
const CAN: [string, ReactNode, ReactNode, ReactNode][] = [
  ['Plan, build, review and test your tasks', <Yes />, <Yes />, <Yes />],
  ['Chat with it in Orkovo', <Yes />, <Yes />, <Yes />],
  ['Asks you when it needs a yes', <Yes>While it works</Yes>, <Yes>While it works</Yes>, <No>Skips that part, then tells you</No>],
  ['Reads your message while it works', <Yes />, <Yes />, <No>When it is done</No>],
  ['Go on with the same chat in VS Code', <Yes />, <No />, <No />],
  ['Agents of Claude Code, and artifacts on claude.ai', <Yes />, <No />, <No />],
]
export const AiAbilities = () => (
  <Section>
    <table className="w-full table-fixed text-left text-sm">
      <thead><tr className="[&_th]:px-5 [&_th]:py-3 [&_th]:font-medium"><th scope="col" className="w-[37%] text-[13px] text-muted-foreground">What it can do in Orkovo</th>{PROVIDERS.map((id) => <th key={id} scope="col"><span className="flex items-center gap-2"><AiTile provider={id} />{AI[id].name}</span></th>)}</tr></thead>
      <tbody>{CAN.map(([what, ...cells]) => <tr key={what} className="border-t [&>*]:px-5 [&>*]:py-3"><th scope="row" className="font-normal">{what}</th>{cells.map((cell, at) => <td key={at}>{cell}</td>)}</tr>)}</tbody>
    </table>
  </Section>
)
