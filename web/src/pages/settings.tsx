import { useState } from 'react'
import { BotIcon, ListTodoIcon, CloudIcon, GitForkIcon, HandIcon, MessagesSquareIcon, NotebookTextIcon, PowerIcon, ShieldCheckIcon, WaypointsIcon } from 'lucide-react'
import { toast } from 'sonner'
import { AiAbilities, AiAccounts } from '@/components/ai'
import { Chip, Rows, Section, Setting, Stepper } from '@/components/bits'
import { FactoryEditor } from '@/components/factory-editor'
import { Page } from '@/components/page'
import { SettingsTabs, useSettings } from '@/components/settings-tabs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { request, useStore, type Space, type SpaceId } from '@/lib/api'
import { AI, folderName } from '@/lib/format'

/** Work and Personal each have their own page, with their own accounts and factory. */
export function SpacePage({ space }: { space: SpaceId }) {
  const { state, send } = useStore()
  const { factory, relatedStart, agents, askToStart } = state.spaces[space]
  const save = (change: object) => send('PATCH', `/spaces/${space}`, { factory: change })
  const { title } = useSettings()
  const own = state.projects.filter((project) => project.space === space && (project.overrides.steps || project.overrides.order || project.overrides.works))

  return (
    <Page title={title} about={`These count for every ${space} project. A project can change any step for itself.`}>
      <SettingsTabs value="" />
      <AiAccounts space={space} />
      <FactoryEditor
        title="Factory"
        about={<>Every task goes through these steps. Pick who does each one, and with which model.{own.map((project) => <span key={project.id}> <a className="underline underline-offset-4" href={`#/projects/${project.id}/factory`}>{project.name} has its own steps</a></span>)}</>}
        factory={factory}
        agents={agents}
        onChange={save}
      />
      <Section title="Limits and safety">
        <Rows>
          <Setting icon={BotIcon} title="Subagents at once" about="The most that may work on one project together."><Stepper label="Subagents at once" value={factory.maxSubagents} min={1} max={20} onChange={(maxSubagents) => save({ maxSubagents })} /></Setting>
          <Setting icon={GitForkIcon} title="Worktrees" htmlFor="worktrees" about="Each task gets its own copy of the code. Turn it off to work in the folder itself."><Switch id="worktrees" checked={factory.worktrees} onCheckedChange={(worktrees) => save({ worktrees })} /></Setting>
          <Setting icon={HandIcon} title="Wait for my OK after the plan" htmlFor="approve" about="Nothing is built until you agree with the plan."><Switch id="approve" checked={factory.approvePlan} onCheckedChange={(approvePlan) => save({ approvePlan })} /></Setting>
          <Setting icon={ListTodoIcon} title="Ask me to start waiting tasks" htmlFor="ask-to-start" about="When a project has nothing to do, Orkovo asks if it can start the next task that waits. It never starts one without your yes, unless you let its plan run by itself."><Switch id="ask-to-start" checked={askToStart} onCheckedChange={(next) => send('PATCH', `/spaces/${space}`, { askToStart: next })} /></Setting>
          <Setting icon={ShieldCheckIcon} title="Permissions" about="What may happen without asking you. What you already allow in your own Claude settings stays allowed for Claude.">
            <Select value={factory.permissions} onValueChange={(permissions) => save({ permissions })}>
              <SelectTrigger aria-label="Permissions" className="w-[230px]"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="manual">Ask before every change</SelectItem><SelectItem value="acceptEdits">Ask before risky commands</SelectItem><SelectItem value="auto">Only ask at Ship</SelectItem></SelectContent>
            </Select>
          </Setting>
          <Setting icon={WaypointsIcon} title="Related projects" about="What a task may do at first in a new related project. To let it change things, you choose that per project. Between Work and Personal it always starts with no access.">
            <Select value={relatedStart} onValueChange={(next) => send('PATCH', `/spaces/${space}`, { relatedStart: next })}>
              <SelectTrigger aria-label="Related projects" className="w-[230px]"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="none">No access</SelectItem><SelectItem value="look">Look only</SelectItem></SelectContent>
            </Select>
          </Setting>
        </Rows>
      </Section>
      <AiAbilities />
    </Page>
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
  const email = ({ ai: { claude } }: Space) => (claude.signedIn ? claude.email || 'Signed in' : 'Not signed in')
  const rows = work.ownAccount || personal.ownAccount ? ([['Work', work], ['Personal', personal]] as const) : ([['Work and Personal', work]] as const)
  return <span className="mt-1.5 flex flex-col gap-0.5">{rows.map(([name, side]) => <span key={name}>{name}: <span className={side.ai.claude.signedIn ? 'font-medium text-foreground' : 'font-medium text-tone-amber-fg'}>{email(side)}</span>{side.ai.claude.signedIn && side.ai.claude.plan && `, ${AI.claude.planName(side.ai.claude.plan)}`}</span>)}</span>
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
