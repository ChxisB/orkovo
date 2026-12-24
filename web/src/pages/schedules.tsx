import { useState } from 'react'
import { BellIcon, CloudIcon, PlayIcon, PlusIcon, RefreshCwIcon, Trash2Icon } from 'lucide-react'
import { Choice, Label, Nothing, Pick, Rows, Section } from '@/components/bits'
import { Confirm } from '@/components/confirm'
import { Page } from '@/components/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { useStore, type Schedule } from '@/lib/api'
import { ago, DAYS, guessWork, repeats, when } from '@/lib/format'

const says = ({ repeat, days, time, at }: Pick<Schedule, 'repeat' | 'days' | 'time' | 'at'>) => (repeat ? `${repeats(days!)}, ${time}` : `Once, ${when(at)}`)

export default function SchedulesPage() {
  const { state, space, tag, projects, projectName, send } = useStore()
  const [adding, setAdding] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const ids = new Set(projects.map((project) => project.id))
  const shown = state.schedules.filter((item) => !item.projectId || ids.has(item.projectId))
  const { cloud } = state

  return (
    <Page title="Schedules" about="Let Claude remind you of something, or start a task at a set time." top={<Button size="sm" onClick={() => setAdding(true)}><PlusIcon />New schedule</Button>}>
      {adding && <NewSchedule onClose={() => setAdding(false)} />}
      <Section title="On this computer" about="These run while Orkovo is open.">
        {shown.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-muted/55 text-[13px] text-muted-foreground max-md:sr-only">
                <tr>{['What', 'Project', 'When', 'Next', 'On'].map((name) => <th key={name} scope="col" className="px-3 py-2.5 font-medium first:pl-5">{name}</th>)}<th scope="col" className="pr-5"><span className="sr-only">Remove</span></th></tr>
              </thead>
              <tbody>
                {shown.map((item) => {
                  const Icon = item.kind === 'task' ? PlayIcon : BellIcon
                  return (
                    <tr key={item.id} className="border-t max-md:flex max-md:flex-wrap max-md:items-center max-md:gap-x-4 max-md:gap-y-1.5 max-md:px-5 max-md:py-3.5 md:[&>*]:px-3 md:[&>*]:py-3 md:[&>*:first-child]:pl-5 md:[&>*:last-child]:pr-5">
                      <th scope="row" className="font-medium max-md:w-full"><span className="flex items-center gap-3"><Icon aria-hidden className="size-[15px] shrink-0 text-muted-foreground" /><span className="wrap-anywhere">{item.title}<span className="block text-xs font-normal text-muted-foreground">{item.kind === 'task' ? 'Starts a task' : 'Reminds you'}</span></span></span></th>
                      <td className="text-muted-foreground max-md:empty:hidden">{projectName(item.projectId)}</td>
                      <td>{says(item)}</td>
                      <td className="text-muted-foreground">{!item.on ? 'Off' : item.next ? when(item.next) : 'Done'}</td>
                      <td className="max-md:ml-auto"><Switch aria-label={`Turn on ${item.title}`} checked={item.on} onCheckedChange={(on) => send('PATCH', `/schedules/${item.id}`, { on })} /></td>
                      <td className="md:w-px"><Confirm title="Remove this schedule?" text={`“${item.title}” will not run any more.`} yes="Remove" onYes={() => send('DELETE', `/schedules/${item.id}`)}><Button variant="ghost" size="icon-sm" aria-label={`Remove ${item.title}`}><Trash2Icon /></Button></Confirm></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : <Nothing>{state.schedules.length ? `No schedules for your ${tag || space} projects.` : 'No schedules yet. Press New schedule to make one.'}</Nothing>}
      </Section>
      <Section
        title="From claude.ai"
        about="These run in the cloud, also when this computer is off."
        action={state.claudeAi && <span className="flex items-center gap-3"><span role="status" className="text-[13px] text-muted-foreground">{syncing ? 'Asking Claude' : cloud.syncedAt ? `Synced ${ago(cloud.syncedAt)}` : 'Not synced yet'}</span><Button variant="outline" size="sm" disabled={syncing} onClick={async () => { setSyncing(true); await send('POST', '/cloud/sync'); setSyncing(false) }}>{syncing ? <Spinner /> : <RefreshCwIcon />}Sync</Button></span>}
      >
        {!state.claudeAi ? <Nothing>Not connected. <a className="underline underline-offset-4" href="#/settings/computer">Connect claude.ai in Settings</a> to see them here.</Nothing> : cloud.items.length ? (
          <Rows>{cloud.items.map((item) => <div key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3.5"><CloudIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 basis-56 font-medium wrap-anywhere">{item.title}</span><span className="basis-52">{item.days ? `${repeats(item.days)}, ${item.time}` : ''}</span><span className="basis-28 text-muted-foreground">{item.on ? when(item.next) : 'Off'}</span></div>)}</Rows>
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
          <div className="flex min-w-0 flex-[2_1_260px] flex-col gap-1.5"><Label htmlFor="what">{kind === 'task' ? 'What should Claude do?' : 'What about?'}</Label><Input id="what" name="title" required autoFocus maxLength={200} placeholder={kind === 'task' ? 'For example: check for outdated packages' : 'For example: check the backups'} /></div>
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
