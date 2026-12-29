import { useState } from 'react'
import { PlusIcon, RefreshCwIcon, Trash2Icon } from 'lucide-react'
import { Choice, Label, Nothing, Pick, Row, Rows, Section } from '@/components/bits'
import { Confirm } from '@/components/confirm'
import { Page } from '@/components/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { accountOf, SIDES, useStore, type Schedule } from '@/lib/api'
import { ago, DAYS, guessWork, repeats, SPACE, when } from '@/lib/format'
import { cn } from '@/lib/utils'

const says = ({ repeat, days, time, at }: Pick<Schedule, 'repeat' | 'days' | 'time' | 'at'>) => (repeat ? `${repeats(days!)}, ${time}` : `Once, ${when(at)}`)

export default function SchedulesPage() {
  const { state, view, space, tag, projects, projectName, send } = useStore()
  const [adding, setAdding] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const ids = new Set(projects.map((project) => project.id))
  const shown = state.schedules.filter((item) => !item.projectId || ids.has(item.projectId))
  const { cloud } = state
  // In Combined, those of both accounts.
  const connected = (view === 'both' ? SIDES : [space]).filter((side) => state.spaces[side].claudeAi)
  const claudeAi = connected.length > 0
  const theirs = cloud.items.flatMap((item) => connected.filter((side) => accountOf(state, side) === (item.account ?? '')).map((side) => ({ ...item, side })))

  return (
    <Page title="Schedules" about="Let Orkovo remind you of something, or start a task at a set time." className="max-w-[860px]" actions={<Button variant="outline" size="sm" onClick={() => setAdding(true)}><PlusIcon />New schedule</Button>}>
      {adding && <NewSchedule onClose={() => setAdding(false)} />}
      <Section title="On this computer" about="These run while Orkovo is open.">
        {shown.length ? (
          <Rows>
            {shown.map((item) => (
              <Row key={item.id} className="group">
                <div className="min-w-0 flex-1">
                  <h3 className={cn('font-medium wrap-anywhere', !item.on && 'text-muted-foreground')}>{item.title}</h3>
                  <p className="mt-0.5 text-[13px] text-muted-foreground">{[item.kind === 'task' ? 'Starts a task' : 'Reminds you', projectName(item.projectId), says(item)].filter(Boolean).join(' · ')}</p>
                </div>
                <span className="text-[13px] text-muted-foreground">{!item.on ? 'Off' : !item.next ? 'Done' : item.repeat && `Next ${when(item.next)}`}</span>
                <Confirm title="Remove this schedule?" text={`“${item.title}” will not run any more.`} yes="Remove" onYes={() => send('DELETE', `/schedules/${item.id}`)}><Button variant="ghost" size="icon-sm" aria-label={`Remove ${item.title}`} className="text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100"><Trash2Icon /></Button></Confirm>
                <Switch aria-label={`Turn on ${item.title}`} checked={item.on} onCheckedChange={(on) => send('PATCH', `/schedules/${item.id}`, { on })} />
              </Row>
            ))}
          </Rows>
        ) : <Nothing>{!state.schedules.length ? 'No schedules yet. Press New schedule to make one.' : view === 'both' && !tag ? 'No schedules for your folders on both sides.' : `No schedules for your ${tag || view} projects.`}</Nothing>}
      </Section>
      <Section
        title="From claude.ai"
        about="These run in the cloud, also when this computer is off."
        action={claudeAi && <span className="flex items-center gap-3"><span role="status" className="text-[13px] text-muted-foreground">{syncing ? 'Asking Claude' : cloud.syncedAt ? `Synced ${ago(cloud.syncedAt)}` : 'Not synced yet'}</span><Button variant="ghost" size="sm" disabled={syncing} onClick={async () => { setSyncing(true); await send('POST', '/cloud/sync'); setSyncing(false) }}>{syncing ? <Spinner /> : <RefreshCwIcon />}Sync</Button></span>}
      >
        {!claudeAi ? <Nothing>Not connected. <a className="underline underline-offset-4" href={SPACE[space].settings}>Connect claude.ai in Settings</a> to see them here.</Nothing> : theirs.length ? (
          <Rows>{theirs.map((item) => <Row key={item.id}><div className="min-w-0 flex-1"><h3 className="font-medium wrap-anywhere">{item.title}</h3>{(item.days || view === 'both') && <p className="mt-0.5 text-[13px] text-muted-foreground">{[view === 'both' && SPACE[item.side].name, item.days && `${repeats(item.days)}, ${item.time}`].filter(Boolean).join(' · ')}</p>}</div><span className="text-[13px] text-muted-foreground">{item.on ? `Next ${when(item.next)}` : 'Off'}</span></Row>)}</Rows>
        ) : <Nothing>{cloud.syncedAt ? 'You have no cloud schedules.' : 'Press Sync to bring them in. Claude looks them up with your plan.'}</Nothing>}
      </Section>
    </Page>
  )
}

const local = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 6e4).toISOString().slice(0, 10)

function NewSchedule({ onClose }: { onClose: () => void }) {
  const { projects, send } = useStore()
  const [kind, setKind] = useState<'remind' | 'task'>('remind')
  const [repeat, setRepeat] = useState<'once' | 'days'>('once')
  const [days, setDays] = useState([1])
  const [projectId, setProject] = useState('')
  const [[today, tomorrow]] = useState(() => [local(new Date()), local(new Date(Date.now() + 864e5))])

  return (
    <Section title="New schedule">
      <form
        className="flex flex-col gap-4 border-t p-5"
        onSubmit={async (event) => {
          event.preventDefault()
          const form = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
          const time = repeat === 'days' ? { days, time: form.time } : { at: `${form.date}T${form.time}` }
          if (await send('POST', '/schedules', { title: form.title, kind, projectId, work: guessWork(form.title), repeat: repeat === 'days', ...time })) onClose()
        }}
      >
        <Choice label="Kind" value={kind} options={[['remind', 'Remind me'], ['task', 'Start a task']]} onChange={setKind} />
        <div className="flex flex-wrap gap-3">
          <div className="flex min-w-0 flex-[2_1_260px] flex-col gap-1.5"><Label htmlFor="what">{kind === 'task' ? 'What should be done?' : 'What about?'}</Label><Input id="what" name="title" required autoFocus maxLength={200} placeholder={kind === 'task' ? 'For example: check for outdated packages' : 'For example: check the backups'} /></div>
          <div className="flex min-w-0 flex-[1_1_180px] flex-col gap-1.5">
            <Label id="which">Project</Label>
            <Select value={projectId || (kind === 'remind' ? '-' : '')} onValueChange={(id) => setProject(id === '-' ? '' : id)}>
              <SelectTrigger aria-labelledby="which" className="w-full"><SelectValue placeholder="Choose a project" /></SelectTrigger>
              <SelectContent>{kind === 'remind' && <SelectItem value="-">No project</SelectItem>}{projects.map((project) => <SelectItem key={project.id} value={project.id}>{project.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <Label>When</Label>
          <div className="flex flex-wrap items-center gap-2">
            <Choice label="How often" value={repeat} options={[['once', 'Once'], ['days', 'On set days']]} onChange={setRepeat} />
            {repeat === 'once' && <Input type="date" name="date" required aria-label="Date" min={today} defaultValue={tomorrow} className="w-40" />}
            <Input type="time" name="time" required aria-label="Time" defaultValue="09:00" className="w-28" />
          </div>
          {repeat === 'days' && <div role="group" aria-label="Days" className="flex flex-wrap gap-2">{[1, 2, 3, 4, 5, 6, 0].map((day) => <Pick key={day} on={days.includes(day)} aria-label={DAYS[day]} onClick={() => setDays(days.includes(day) ? days.filter((other) => other !== day) : [...days, day])}>{DAYS[day].slice(0, 3)}</Pick>)}</div>}
        </div>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={(kind === 'task' && !projectId) || (repeat === 'days' && !days.length)}>Save</Button></div>
      </form>
    </Section>
  )
}
