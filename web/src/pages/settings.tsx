import { useState } from 'react'
import { BotIcon, CloudIcon, GitForkIcon, HandIcon, NotebookTextIcon, PowerIcon, ShieldCheckIcon, SparklesIcon, WaypointsIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Chip, Rows, Section, Setting, Stepper } from '@/components/bits'
import { FactoryEditor } from '@/components/factory-editor'
import { Page } from '@/components/page'
import { SettingsTabs } from '@/components/settings-tabs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { request, useStore } from '@/lib/api'
import { folderName } from '@/lib/format'

export default function SettingsPage() {
  const { state, send } = useStore()
  const { factory, claude, obsidian } = state
  const [checking, setChecking] = useState(false)
  const save = (change: object) => send('PATCH', '/factory', change)
  const own = state.projects.filter((project) => project.overrides.steps || project.overrides.order)
  const ready = claude.installed && claude.signedIn

  return (
    <Page title="Settings" about="These count for every project. A project can change any step for itself.">
      <SettingsTabs value="" />
      <FactoryEditor
        title="Factory"
        about={<>Every task goes through these steps. A step can send the work back, so it is fixed and checked again.{own.map((project) => <span key={project.id}> <a className="underline underline-offset-4" href={`#/projects/${project.id}/factory`}>{project.name} has its own steps</a></span>)}</>}
        steps={factory.steps}
        agents={state.agents}
        onChange={(steps) => save({ steps })}
      />
      <Section title="Limits and safety">
        <Rows>
          <Setting icon={BotIcon} title="Subagents at once" about="The most that may work on one project together."><Stepper label="Subagents at once" value={factory.maxSubagents} min={1} max={20} onChange={(maxSubagents) => save({ maxSubagents })} /></Setting>
          <Setting icon={GitForkIcon} title="Worktrees" htmlFor="worktrees" about="Each task gets its own copy of the code. Turn it off to work in the folder itself."><Switch id="worktrees" checked={factory.worktrees} onCheckedChange={(worktrees) => save({ worktrees })} /></Setting>
          <Setting icon={HandIcon} title="Wait for my OK after the plan" htmlFor="approve" about="Claude builds nothing until you agree with the plan."><Switch id="approve" checked={factory.approvePlan} onCheckedChange={(approvePlan) => save({ approvePlan })} /></Setting>
          <Setting icon={ShieldCheckIcon} title="Permissions" about="What Claude may do without asking. What you already allow in your own Claude settings stays allowed.">
            <Select value={factory.permissions} onValueChange={(permissions) => save({ permissions })}>
              <SelectTrigger aria-label="Permissions" className="w-[230px]"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="manual">Ask before every change</SelectItem><SelectItem value="acceptEdits">Ask before risky commands</SelectItem><SelectItem value="auto">Only ask at Ship</SelectItem></SelectContent>
            </Select>
          </Setting>
          <Setting icon={WaypointsIcon} title="Related projects" about="What Claude may do at first in a new related project. To let it change things, you choose that per project.">
            <Select value={state.relatedStart} onValueChange={(relatedStart) => send('PATCH', '/settings', { relatedStart })}>
              <SelectTrigger aria-label="Related projects" className="w-[230px]"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="none">No access</SelectItem><SelectItem value="look">Look only</SelectItem></SelectContent>
            </Select>
          </Setting>
        </Rows>
      </Section>
      <Section title="Connections" about="Things Orkovo found on this computer or in your Claude account.">
        <Rows>
          <Setting
            icon={SparklesIcon}
            title="Your Claude plan"
            about={ready ? 'All work runs through Claude Code on this computer and counts towards your own plan. No API key is used.' : claude.installed ? 'Claude Code is here, but not signed in with a plan. Open a terminal, run claude, and sign in.' : 'Claude Code was not found on this computer. Install it, run claude in a terminal, and sign in with your plan.'}
          >
            <Chip tone={ready ? 'green' : 'amber'} dot>{ready ? `Claude ${claude.plan ? claude.plan[0].toUpperCase() + claude.plan.slice(1) : 'plan'}` : claude.installed ? 'Not signed in' : 'Not found'}</Chip>
            <Button variant="ghost" size="sm" disabled={checking} onClick={async () => { setChecking(true); await send('POST', '/claude/check'); setChecking(false) }}>{checking && <Spinner />}Check again</Button>
          </Setting>
          <Setting icon={CloudIcon} title="claude.ai" about="Brings in your artifacts, design systems and cloud schedules, and lets Claude make artifacts for a project.">
            {state.claudeAi && <Chip tone="green" dot>Connected</Chip>}
            <Button variant={state.claudeAi ? 'ghost' : 'default'} size="sm" onClick={() => send('PATCH', '/settings', { claudeAi: !state.claudeAi })}>{state.claudeAi ? 'Disconnect' : 'Connect'}</Button>
          </Setting>
          <Obsidian />
          {obsidian.on && <Setting title="Save plans in Obsidian" htmlFor="plans" about="Each plan you agree with is also saved as a note."><Switch id="plans" checked={obsidian.savePlans} onCheckedChange={(savePlans) => send('PATCH', '/obsidian', { savePlans })} /></Setting>}
        </Rows>
      </Section>
      {state.startAtLogin !== null && (
        <Section title="Opening Orkovo">
          <Rows>
            <Setting icon={PowerIcon} title="Start when I log in" htmlFor="login" about={<>Orkovo is then always ready at <a className="underline underline-offset-4" href={location.origin}>{location.origin}</a>. Bookmark it, and you don’t need the command in Claude any more.</>}>
              <Switch id="login" checked={state.startAtLogin} onCheckedChange={(startAtLogin) => send('PATCH', '/settings', { startAtLogin })} />
            </Setting>
          </Rows>
        </Section>
      )}
      <p className="text-[13px] text-muted-foreground">Your settings, tasks and history are kept on this computer only, in <span className="font-mono wrap-anywhere">{state.home}</span>. Orkovo {state.version}</p>
    </Page>
  )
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
