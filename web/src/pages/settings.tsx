import { useState } from 'react'
import { BotIcon, CircleUserRoundIcon, ListTodoIcon, CloudIcon, GitForkIcon, HandIcon, MessagesSquareIcon, NotebookTextIcon, PowerIcon, ShieldCheckIcon, WaypointsIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Chip, Rows, Section, Setting, Stepper } from '@/components/bits'
import { Confirm } from '@/components/confirm'
import { FactoryEditor } from '@/components/factory-editor'
import { Page } from '@/components/page'
import { SettingsTabs, useSettings } from '@/components/settings-tabs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { request, useStore, type Space, type SpaceId } from '@/lib/api'
import { folderName, SPACE } from '@/lib/format'

const planName = (plan: string) => `Claude ${plan === 'plan' ? plan : plan[0].toUpperCase() + plan.slice(1)}`

/** Work and Personal each have their own page, with their own Claude account and factory. */
export function SpacePage({ space }: { space: SpaceId }) {
  const { state, send } = useStore()
  const { factory, relatedStart, agents, askToStart } = state.spaces[space]
  const save = (change: object) => send('PATCH', `/spaces/${space}`, { factory: change })
  const { title } = useSettings()
  const own = state.projects.filter((project) => project.space === space && (project.overrides.steps || project.overrides.order))

  return (
    <Page title={title} about={`These count for every ${space} project. A project can change any step for itself.`}>
      <SettingsTabs value="" />
      <Account space={space} />
      <FactoryEditor
        title="Factory"
        about={<>Every task goes through these steps. A step can send the work back, so it is fixed and checked again.{own.map((project) => <span key={project.id}> <a className="underline underline-offset-4" href={`#/projects/${project.id}/factory`}>{project.name} has its own steps</a></span>)}</>}
        steps={factory.steps}
        agents={agents}
        onChange={(steps) => save({ steps })}
      />
      <Section title="Limits and safety">
        <Rows>
          <Setting icon={BotIcon} title="Subagents at once" about="The most that may work on one project together."><Stepper label="Subagents at once" value={factory.maxSubagents} min={1} max={20} onChange={(maxSubagents) => save({ maxSubagents })} /></Setting>
          <Setting icon={GitForkIcon} title="Worktrees" htmlFor="worktrees" about="Each task gets its own copy of the code. Turn it off to work in the folder itself."><Switch id="worktrees" checked={factory.worktrees} onCheckedChange={(worktrees) => save({ worktrees })} /></Setting>
          <Setting icon={HandIcon} title="Wait for my OK after the plan" htmlFor="approve" about="Claude builds nothing until you agree with the plan."><Switch id="approve" checked={factory.approvePlan} onCheckedChange={(approvePlan) => save({ approvePlan })} /></Setting>
          <Setting icon={ListTodoIcon} title="Ask me to start waiting tasks" htmlFor="ask-to-start" about="When a project has nothing to do, Orkovo asks if Claude can start the next task that waits. It never starts one without your yes, unless you let its plan run by itself."><Switch id="ask-to-start" checked={askToStart} onCheckedChange={(next) => send('PATCH', `/spaces/${space}`, { askToStart: next })} /></Setting>
          <Setting icon={ShieldCheckIcon} title="Permissions" about="What Claude may do without asking. What you already allow in your own Claude settings stays allowed.">
            <Select value={factory.permissions} onValueChange={(permissions) => save({ permissions })}>
              <SelectTrigger aria-label="Permissions" className="w-[230px]"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="manual">Ask before every change</SelectItem><SelectItem value="acceptEdits">Ask before risky commands</SelectItem><SelectItem value="auto">Only ask at Ship</SelectItem></SelectContent>
            </Select>
          </Setting>
          <Setting icon={WaypointsIcon} title="Related projects" about="What Claude may do at first in a new related project. To let it change things, you choose that per project. Between Work and Personal it always starts with no access.">
            <Select value={relatedStart} onValueChange={(next) => send('PATCH', `/spaces/${space}`, { relatedStart: next })}>
              <SelectTrigger aria-label="Related projects" className="w-[230px]"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="none">No access</SelectItem><SelectItem value="look">Look only</SelectItem></SelectContent>
            </Select>
          </Setting>
        </Rows>
      </Section>
    </Page>
  )
}

function Account({ space }: { space: SpaceId }) {
  const { state, send } = useStore()
  const { ownAccount, signingIn, claude } = state.spaces[space]
  const [busy, setBusy] = useState(false)
  const act = async (path: string) => { setBusy(true); await send('POST', path); setBusy(false) }
  const signIn = () => act(`/spaces/${space}/sign-in`)
  const other = space === 'work' ? 'personal' : 'work'
  const ready = claude.installed && claude.signedIn
  const about = signingIn
    ? 'Check which account that page shows before you agree. If it is the wrong one, switch account there first. Until you are done, nothing changes here.'
    : !claude.installed
      ? 'Claude Code was not found on this computer. Install it, run claude in a terminal, and sign in with your plan.'
      : ownAccount
        ? `${ready ? 'Only' : 'Sign in again to go on with the account that is only'} for your ${space} projects. It has its own chats, skills and Claude Code settings.${ready && claude.email && claude.email === state.spaces[other].claude.email ? ` It is the same account your ${other} projects use.` : ''}`
        : ready
          ? `The account Claude Code uses on this computer.${state.spaces[other].ownAccount ? '' : ` Your ${other} projects use it too.`}`
          : 'Claude Code is here, but not signed in with a plan. Open a terminal, run claude, and sign in.'
  return (
    <Section title="Claude account" about={`Claude works on your ${space} projects with this account, and it counts towards its plan. No API key is used.`}>
      <Rows>
        <Setting icon={CircleUserRoundIcon} title={signingIn ? 'Sign in on the page that opened in your browser' : (ready && claude.email) || (ready ? 'Signed in' : 'No account')} about={about}>
          {signingIn ? (
            <><span role="status" className="flex items-center gap-2 text-[13px] text-muted-foreground"><Spinner />Waiting for you</span><Button variant="outline" size="sm" onClick={() => send('POST', `/spaces/${space}/stop-sign-in`)}>Cancel</Button></>
          ) : (
            <>
              <Chip tone={ready ? 'green' : 'amber'} dot>{ready ? planName(claude.plan || 'plan') : claude.installed ? 'Not signed in' : 'Not found'}</Chip>
              {!ready && <Button variant="ghost" size="sm" disabled={busy} onClick={() => act('/claude/check')}>Check again</Button>}
              {ownAccount && (
                <Confirm title={`Stop using this account for ${SPACE[space].name}?`} text={`Orkovo signs out of ${claude.email || 'this account'} and uses the account of Claude Code on this computer again. Its chats stay on this computer, and you can sign in again later.`} yes="Sign out" onYes={() => act(`/spaces/${space}/sign-out`)}>
                  <Button variant="ghost" size="sm" disabled={busy}>Sign out</Button>
                </Confirm>
              )}
              {claude.installed && !(ownAccount && ready) && <Button variant="outline" size="sm" disabled={busy} onClick={signIn}>{busy && <Spinner />}{ownAccount ? 'Sign in' : 'Use another account'}</Button>}
            </>
          )}
        </Setting>
      </Rows>
    </Section>
  )
}

export function ComputerPage() {
  const { state, send } = useStore()
  const { obsidian } = state
  const { title, trail } = useSettings()
  return (
    <Page title={title} crumb="This computer" trail={trail} about="This part is the same for Work and Personal.">
      <SettingsTabs value="/computer" />
      <Section title="Connections" about="Things Orkovo found on this computer or in your Claude accounts.">
        <Rows>
          <Setting icon={CloudIcon} title="claude.ai" about={<>Brings in your artifacts, design systems and cloud schedules, and lets Claude make artifacts for a project.{state.claudeAi && <Accounts />}</>}>
            {state.claudeAi && <Chip tone="green" dot>Connected</Chip>}
            <Button variant={state.claudeAi ? 'ghost' : 'default'} size="sm" onClick={() => send('PATCH', '/settings', { claudeAi: !state.claudeAi })}>{state.claudeAi ? 'Disconnect' : 'Connect'}</Button>
          </Setting>
          <Obsidian />
          {obsidian.on && <Setting title="Save plans in Obsidian" htmlFor="plans" about="Each plan you agree with is also saved as a note."><Switch id="plans" checked={obsidian.savePlans} onCheckedChange={(savePlans) => send('PATCH', '/obsidian', { savePlans })} /></Setting>}
        </Rows>
      </Section>
      <Section title="Chats in other programs">
        <Rows>
          <Setting icon={MessagesSquareIcon} title="Write in chats that are open in VS Code or a terminal" htmlFor="join" about="What you send from the Chats page then goes into that same chat, instead of a copy. For this, Orkovo adds itself to the hooks in Claude Code’s settings, and takes itself out when you switch this off. It works in chats you open from then on.">
            <Switch id="join" checked={state.joinChats} onCheckedChange={(joinChats) => send('PATCH', '/settings', { joinChats })} />
          </Setting>
        </Rows>
      </Section>
      {state.startAtLogin !== null && (
        <Section title="Opening Orkovo">
          <Rows>
            <Setting icon={PowerIcon} title="Start when I log in" htmlFor="login" about="Tasks and schedules then go on without the Orkovo window being open.">
              <Switch id="login" checked={state.startAtLogin} onCheckedChange={(startAtLogin) => send('PATCH', '/settings', { startAtLogin })} />
            </Setting>
          </Rows>
        </Section>
      )}
      <p className="text-[13px] text-muted-foreground">Your settings, tasks and history are kept on this computer only, in <span className="font-mono wrap-anywhere">{state.home}</span>. Orkovo {state.version}</p>
    </Page>
  )
}

/** Which claude.ai accounts Orkovo reads from. */
function Accounts() {
  const { state } = useStore()
  const { work, personal } = state.spaces
  const email = ({ claude }: Space) => (claude.signedIn ? claude.email || 'Signed in' : 'Not signed in')
  const rows = work.ownAccount || personal.ownAccount ? ([['Work', work], ['Personal', personal]] as const) : ([['Work and Personal', work]] as const)
  return <span className="mt-1.5 flex flex-col gap-0.5">{rows.map(([name, side]) => <span key={name}>{name}: <span className={side.claude.signedIn ? 'font-medium text-foreground' : 'font-medium text-tone-amber-fg'}>{email(side)}</span>{side.claude.signedIn && side.claude.plan && `, ${planName(side.claude.plan)}`}</span>)}</span>
}

function Obsidian() {
  const { state, send } = useStore()
  const { obsidian } = state
  const [typing, setTyping] = useState(false)
  const connect = async (vault: string) => { if (vault && (await send('PATCH', '/obsidian', { vault, on: true }))) setTyping(false) }
  const pick = async () => {
    try {
      await connect((await request<{ path: string }>('POST', '/folders/pick')).path)
    } catch (error) {
      toast.error((error as Error).message)
      setTyping(true)
    }
  }
  const vaults = obsidian.vaults
  const about = obsidian.on ? `Claude can read your notes in ${folderName(obsidian.vault)}. Choose which folder on each project's Context page.` : vaults.length ? `Found on this computer, with ${vaults.length === 1 ? `one vault called ${vaults[0].name}` : `${vaults.length} vaults`}. Claude can read your notes and save plans there.` : 'Orkovo did not find a vault by itself. If you have one, choose its folder.'
  return (
    <Setting icon={NotebookTextIcon} title="Obsidian" about={about}>
      {obsidian.on ? (
        <><Chip tone="green" dot>Connected</Chip><Button variant="ghost" size="sm" onClick={() => send('PATCH', '/obsidian', { on: false })}>Disconnect</Button></>
      ) : typing ? (
        <form className="flex w-full flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); connect(String(new FormData(event.currentTarget).get('vault')).trim()) }}><Input name="vault" required autoFocus aria-label="Vault folder path" placeholder="~/Notes" className="min-w-0 flex-1 basis-60 font-mono" /><Button type="submit">Connect</Button></form>
      ) : (
        <>
          {vaults.map((vault) => <Button key={vault.path} size="sm" onClick={() => connect(vault.path)}>{vaults.length > 1 ? `Connect ${vault.name}` : 'Connect'}</Button>)}
          <Button variant={vaults.length ? 'ghost' : 'outline'} size="sm" onClick={pick}>{vaults.length ? 'Other folder' : 'Choose the vault folder'}</Button>
        </>
      )}
    </Setting>
  )
}
