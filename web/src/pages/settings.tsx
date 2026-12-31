import { useState } from 'react'
import { toast } from 'sonner'
import { AiAbilities, AiAccounts } from '@/components/ai'
import { Chip, Nothing, Row, Rows, Section, Setting, Stepper } from '@/components/bits'
import { FactoryEditor } from '@/components/factory-editor'
import { Page } from '@/components/page'
import { SettingsPage } from '@/components/settings-tabs'
import { SharedSettings } from '@/components/sides'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { otherSide, request, SIDES, useStore, type SpaceId } from '@/lib/api'
import { AI, folderName, gigabytes, PERMISSIONS, plural, SPACE } from '@/lib/format'

/** In Combined: the folders on both sides, and the way to the settings of each side. */
export function CombinedPage() {
  const { projects } = useStore()
  return (
    <Page title="Combined settings" className="max-w-[760px]" about="Each folder on both sides takes its settings from one side, and Claude works on it with one of your two plans. Running work finishes on the plan it started with. Orkovo never changes plans by itself.">
      {projects.map((project) => (
        <Section key={project.id} title={project.name} about={<span className="font-mono text-xs wrap-anywhere">{project.path}</span>} action={<Button asChild variant="ghost" size="sm"><a href={`#/projects/${project.id}/factory`}>Project settings<span className="sr-only"> of {project.name}</span></a></Button>}>
          <Rows><SharedSettings project={project} brief /></Rows>
        </Section>
      ))}
      {!projects.length && <Section aria-label="Folders on both sides"><Nothing>No folder is on both sides yet. <a className="underline underline-offset-4" href="#/add">Add one</a> as Both, or set a project to Both in its settings.</Nothing></Section>}
      <Section title="Work and Personal settings" about="Everything else is set for one side at a time.">
        <Rows>
          {SIDES.map((side) => (
            <Setting key={side} title={SPACE[side].name} about="AI accounts, factory, standards and design systems.">
              <Button asChild variant="outline" size="sm"><a href={SPACE[side].settings}>Open<span className="sr-only"> {SPACE[side].name} settings</span></a></Button>
            </Setting>
          ))}
        </Rows>
      </Section>
    </Page>
  )
}

/** Work and Personal each have their own accounts and connections. */
export const AccountsPage = ({ space }: { space: SpaceId }) => <SettingsPage part="" className="max-w-[760px]"><AiAccounts space={space} /><ClaudeCode space={space} /><Connections space={space} /><AiAbilities /></SettingsPage>

const PARTS: Record<string, string> = { rules: 'rule', skills: 'skill', commands: 'command', agents: 'agent', 'output-styles': 'output style', workflows: 'workflow', settings: 'setting' }
/** What is missing, in a few words: "CLAUDE.md, 3 skills and 1 setting". */
function inShort(missing: string[]) {
  const parts = missing.map((item) => item.split('/')[0])
  return new Intl.ListFormat('en-GB').format([...new Set(parts)].map((part) => (PARTS[part] ? plural(parts.filter((other) => other === part).length, PARTS[part]) : part)))
}

/** What Claude Code itself is set to, in the account that the side works with. */
function ClaudeCode({ space }: { space: SpaceId }) {
  const { state, send } = useStore()
  const { ai, compacting, missingSetup, setupProblem } = state.spaces[space]
  if (!ai.claude.signedIn) return null
  return (
    <Section title="Claude Code" about={`Settings of Claude Code itself, in the account that your ${space} projects use.`}>
      <Rows>
        {compacting && (
          <Setting title="Sum up long chats" htmlFor="compacting" about={<>When a chat gets too long, Claude sums it up and carries on. Claude Code calls this auto-compact. It also counts where you use this account in VS Code or a terminal.{compacting.by && <span className="mt-1.5 block font-medium text-tone-amber-fg">Switched off by the variable {compacting.by}.</span>}</>}>
            <Switch id="compacting" checked={compacting.on} disabled={Boolean(compacting.by)} onCheckedChange={(next) => send('PATCH', `/spaces/${space}`, { compacting: next })} />
          </Setting>
        )}
        {missingSetup.length > 0 && (
          <Setting title="Your Claude Code setup" about={`Copies what this account does not have yet: ${inShort(missingSetup)}. Nothing is overwritten. Sign-ins, keys, plugins and connected services stay behind.`}>
            <Button variant="outline" size="sm" onClick={() => send('POST', `/spaces/${space}/copy-setup`)}>Copy my setup</Button>
          </Setting>
        )}
        {setupProblem && <Row><p role="alert" className="min-w-0 text-[13px] wrap-anywhere text-tone-red-fg">{setupProblem}</p></Row>}
      </Rows>
    </Section>
  )
}

function Connections({ space }: { space: SpaceId }) {
  const { state, send } = useStore()
  const { claudeAi, obsidian, ai } = state.spaces[space]
  const claude = ai.claude.signedIn ? ai.claude : undefined
  return (
    <Section title="Connections" about={`What your ${space} projects can use besides the AI. Only ${SPACE[space].name} uses what you set here.`}>
      <Rows>
        <Setting title="claude.ai" about={<>Brings in your artifacts, design systems and cloud schedules, and lets Claude make artifacts for a project.{claudeAi && <span className="mt-1.5 block">{claude ? <><span className="font-medium text-foreground">{claude.email || 'Signed in'}</span>{claude.plan && `, ${AI.claude.planName(claude.plan)}`}</> : <span className="font-medium text-tone-amber-fg">Claude is not signed in</span>}</span>}</>}>
          {claudeAi && <Chip tone="green" dot>Connected</Chip>}
          <Button variant={claudeAi ? 'ghost' : 'default'} size="sm" onClick={() => send('PATCH', `/spaces/${space}`, { claudeAi: !claudeAi })}>{claudeAi ? 'Disconnect' : 'Connect'}</Button>
        </Setting>
        <Obsidian space={space} />
        {obsidian.on && <Setting title="Save plans in Obsidian" htmlFor="plans" about="Each plan you agree with is also saved as a note."><Switch id="plans" checked={obsidian.savePlans} onCheckedChange={(savePlans) => send('PATCH', `/spaces/${space}/obsidian`, { savePlans })} /></Setting>}
      </Rows>
    </Section>
  )
}

/** And their own steps, limits and safety. */
export function FactoryPage({ space }: { space: SpaceId }) {
  const { state, send } = useStore()
  const { factory, relatedStart, agents, askToStart } = state.spaces[space]
  const save = (change: object) => send('PATCH', `/spaces/${space}`, { factory: change })
  const own = state.projects.filter((project) => project.space === space && (project.overrides.steps || project.overrides.order || project.overrides.works))

  return (
    <SettingsPage part="/factory" className="max-w-[860px]">
      <FactoryEditor
        title="Steps"
        about={<>Every task of your {space} projects goes through these. A project can change any step for itself.{own.map((project) => <span key={project.id}> <a className="underline underline-offset-4" href={`#/projects/${project.id}/factory`}>{project.name} has its own steps</a></span>)}</>}
        factory={factory}
        agents={agents}
        onChange={save}
      />
      <Section title="Limits and safety">
        <Rows>
          <Setting title="Agents at once" about="The most that may work on one task together. A task or a plan can have its own number."><Stepper label="Agents at once" value={factory.maxSubagents} min={1} max={20} onChange={(maxSubagents) => save({ maxSubagents })} /></Setting>
          <Setting title="Worktrees" htmlFor="worktrees" about="Every task gets its own copy of the code. When this is off, a task only gets one if another task is working in the folder."><Switch id="worktrees" checked={factory.worktrees} onCheckedChange={(worktrees) => save({ worktrees })} /></Setting>
          <Setting title="Wait for my OK after the plan" htmlFor="approve" about="Nothing is built until you agree with the plan."><Switch id="approve" checked={factory.approvePlan} onCheckedChange={(approvePlan) => save({ approvePlan })} /></Setting>
          <Setting title="Ask me to start waiting tasks" htmlFor="ask-to-start" about="When a project has nothing to do, Orkovo asks if it can start the next task. Without your yes it only goes on with plans that you let run by themselves."><Switch id="ask-to-start" checked={askToStart} onCheckedChange={(next) => send('PATCH', `/spaces/${space}`, { askToStart: next })} /></Setting>
          <Setting title="Permissions" about="What may happen without asking you, where a chat or a task has no choice of its own. Claude never asks to look at files or web pages, but private places stay closed to it. What you already allow in your own Claude settings stays allowed for Claude.">
            <Select value={factory.permissions} onValueChange={(permissions) => save({ permissions })}>
              <SelectTrigger aria-label="Permissions" className="w-[230px]"><SelectValue>{PERMISSIONS[factory.permissions].name}</SelectValue></SelectTrigger>
              <SelectContent align="end">{Object.entries(PERMISSIONS).map(([id, { name, about }]) => <SelectItem key={id} value={id}>{name}<span className="text-muted-foreground">{about}</span></SelectItem>)}</SelectContent>
            </Select>
          </Setting>
          <Setting title="New related projects" about="What a task may do in them at first. You can allow more per project. Between Work and Personal it always starts with no access.">
            <Select value={relatedStart} onValueChange={(next) => send('PATCH', `/spaces/${space}`, { relatedStart: next })}>
              <SelectTrigger aria-label="New related projects" className="w-[230px]"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="none">No access</SelectItem><SelectItem value="look">Look only</SelectItem></SelectContent>
            </Select>
          </Setting>
        </Rows>
      </Section>
    </SettingsPage>
  )
}

export function ComputerPage() {
  const { state, send } = useStore()
  const { machine } = state
  return (
    <SettingsPage part="/computer" className="max-w-[760px]" about="These are about the computer itself, so they count for Work and Personal.">
      <Section title="Chats in other programs">
        <Rows>
          <Setting title="Write in chats that are open in VS Code or a terminal" htmlFor="join" about="What you send from the Chats page then goes into that same chat, instead of a copy. For this, Orkovo adds itself to the hooks in Claude Code’s settings, and takes itself out when you switch this off. It works in chats you open from then on.">
            <Switch id="join" checked={state.joinChats} onCheckedChange={(joinChats) => send('PATCH', '/settings', { joinChats })} />
          </Setting>
        </Rows>
      </Section>
      {state.startAtLogin !== null && (
        <Section title="Opening Orkovo">
          <Rows>
            <Setting title="Start when I log in" htmlFor="login" about="Tasks and schedules then go on without the Orkovo window being open.">
              <Switch id="login" checked={state.startAtLogin} onCheckedChange={(startAtLogin) => send('PATCH', '/settings', { startAtLogin })} />
            </Setting>
          </Rows>
        </Section>
      )}
      {state.trashName && (
        <Section title="Storage">
          <Rows>
            <Setting title={`${gigabytes(machine.disk.free)} of ${gigabytes(machine.disk.total)} GB free`} about="Claude finds what can go, and you choose."><Button asChild variant="outline" size="sm"><a href="#/clean-up">Clean up storage</a></Button></Setting>
          </Rows>
        </Section>
      )}
      <p className="text-[13px] text-muted-foreground">Your settings, tasks and history are kept on this computer only, in <span className="font-mono wrap-anywhere">{state.home}</span>. Orkovo {state.version}</p>
    </SettingsPage>
  )
}

function Obsidian({ space }: { space: SpaceId }) {
  const { state, send } = useStore()
  const { obsidian } = state.spaces[space]
  const theirs = state.spaces[otherSide(space)].obsidian
  const [typing, setTyping] = useState(false)
  const save = (change: object) => send('PATCH', `/spaces/${space}/obsidian`, change)
  const connect = async (vault: string) => { if (vault && (await save({ vault, on: true }))) setTyping(false) }
  const pick = async () => {
    try {
      await connect((await request<{ path: string }>('POST', '/folders/pick')).path)
    } catch (error) {
      toast.error((error as Error).message)
      setTyping(true)
    }
  }
  // A vault that the other side uses is not offered. The server refuses it too.
  const vaults = state.vaults.filter((vault) => !(theirs.on && vault.path === theirs.vault))
  const about = obsidian.on ? `The AI can read your notes in ${folderName(obsidian.vault)}. Choose which folder on each project's Context page.` : vaults.length ? `Found on this computer, with ${vaults.length === 1 ? `one vault called ${vaults[0].name}` : `${vaults.length} vaults`}. The AI can read your notes and save plans there.` : 'Orkovo did not find a vault by itself. If you have one, choose its folder.'
  return (
    <Setting title="Obsidian" about={about}>
      {obsidian.on ? (
        <><Chip tone="green" dot>Connected</Chip><Button variant="ghost" size="sm" onClick={() => save({ on: false })}>Disconnect</Button></>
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
