import { useEffect, useState, type ReactNode } from 'react'
import { CircleCheckIcon, SparklesIcon } from 'lucide-react'
import { useUse } from '@/components/app-sidebar'
import { Chip, Row, Rows, Section, Setting } from '@/components/bits'
import { Confirm } from '@/components/confirm'
import { Meter } from '@/components/meter'
import { Page } from '@/components/page'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { useRead, useStore, type Health, type Storage, type Use } from '@/lib/api'
import { cleanedOn, clock, gigabytes, lately, nearlyFull, plural, size } from '@/lib/format'
import { cn } from '@/lib/utils'

const OFF = 'Other computers can connect to this one. Turn it on '
const WHERE = {
  Mac: 'in System Settings, under Network, then Firewall.',
  Windows: 'in Windows Security, under Firewall & network protection.',
  Linux: 'with your system’s firewall tool, such as ufw or firewalld.',
}

/** The whole computer, not only what Orkovo uses of it. */
export default function HealthPage() {
  const { state, refresh } = useStore()
  const use = useUse()
  // Read again with each reading of the meters, so a firewall that was just turned on shows. The server keeps its answer for a while.
  const { data, error } = useRead<Health>('/health', use.data)
  const { memory, disk } = state.machine
  // The state only comes when something changes, and memory and storage change without that.
  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, 60_000)
    return () => clearInterval(timer)
  }, [refresh])
  // A server from before this has no figures for the whole computer.
  const all: Use['all'] = use.error ? undefined : use.data?.all
  // The first CPU reading has nothing to compare with, so until the second there is only a dash and nothing is said yet.
  const first = !use.error && (!use.data || all?.cpu === null)
  const percent = (value?: number | null) => (value == null ? '–' : `${Math.round(value)}%`)
  const used = memory.used ?? memory.total - memory.free
  const gb = (bytes: number) => +(bytes / 1024 ** 3).toFixed(1)

  return (
    <Page title="Health" className="gap-4" about="These figures are for the whole computer. The meters at the bottom of the menu show only what Orkovo uses.">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Firewall on={data?.firewall} asked={Boolean(data || error)} />
        <Figure name="CPU" value={percent(all?.cpu)} used={all?.cpu} note={all?.cpu == null && !first && 'Orkovo can’t tell on this computer.'} />
        <Figure name="GPU" value={percent(all?.gpu)} used={all?.gpu} note={all?.gpu == null && !first && 'Not available on this computer'} />
        <Figure name="Memory" value={gb(used)} of={`of ${Math.round(gb(memory.total))} GB`} used={(used / memory.total) * 100} />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <StorageCard disk={disk} />
        <Machine health={data} error={error} />
      </div>
    </Page>
  )
}

const CARD = 'flex min-w-0 flex-col rounded-xl border bg-card px-[18px] py-4 text-sm'
const NAME = 'text-[13px] text-muted-foreground'
const VALUE = 'mt-2 flex items-center gap-2 text-[22px] leading-7 font-semibold tabular-nums'

function Figure({ name, value, of, used, note }: { name: string; value: string | number; of?: string; used?: number | null; note?: string | false }) {
  return (
    <section aria-label={name} className={CARD}>
      <h2 className={NAME}>{name}</h2>
      <p className={VALUE}>{value}{of && <span className="text-[13px] font-normal text-muted-foreground">{of}</span>}</p>
      {used != null && <Meter label={name} used={Math.round(used)} className="mt-3" />}
      {note && <p className="mt-2 text-[13px] leading-5 text-muted-foreground">{note}</p>}
    </section>
  )
}

/** Orkovo only says how it is. It does not turn it on. Null and a missing answer are never "off". */
function Firewall({ on, asked }: { on?: boolean | null; asked: boolean }) {
  const system = /Mac/.test(navigator.userAgent) ? 'Mac' : /Windows/.test(navigator.userAgent) ? 'Windows' : 'Linux'
  const [word, note] = on === true ? ['On', 'Blocks connections you have not allowed.']
    : on === false ? ['Off', OFF + WHERE[system]]
      : asked ? ['Can’t tell', 'Orkovo can’t tell on this computer.'] : ['–', '']
  return (
    <section aria-label="Firewall" className={CARD}>
      <h2 className={NAME}>Firewall</h2>
      <p className={VALUE}>{typeof on === 'boolean' && <span aria-hidden className={cn('size-2.5 rounded-full', on ? 'bg-tone-green' : 'bg-tone-amber')} />}{word}</p>
      {note && <p className={cn('mt-2 text-[13px] leading-5', on === false ? 'text-tone-amber-fg' : 'text-muted-foreground')}>{note}</p>}
    </section>
  )
}

function StorageCard({ disk }: { disk: { total: number; free: number } }) {
  const { state, send } = useStore()
  const { autoClean, tidied, trashName } = state
  const full = Math.floor(((disk.total - disk.free) * 100) / disk.total)
  const number = (bytes: number) => gigabytes(bytes).toLocaleString('en-GB')
  const day = tidied && cleanedOn(tidied.at)
  // What Orkovo just did was not enough, so the rest is the person's to choose. An older cleaning says nothing about now.
  const stillFull = nearlyFull(disk) && autoClean && tidied && lately(tidied.at)

  return (
    <Section aria-labelledby="storage">
      <div className="flex flex-col gap-2.5 px-5 py-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h2 id="storage" className="font-medium">Storage</h2>
          <p className="text-muted-foreground tabular-nums">{number(disk.free)} GB free of {number(disk.total)} GB</p>
        </div>
        <Meter label="Storage used" used={full} className="h-2" />
        {stillFull
          ? <p className="rounded-lg border border-tone-amber-line bg-tone-amber-bg px-3 py-2.5 font-medium text-tone-amber-fg">{tidied.freed > 0 ? `Orkovo cleaned ${size(tidied.freed)}, and it is still ${full}% full` : `Orkovo found nothing it could clean, and it is ${full}% full`}</p>
          : <p className={cn('text-[13px]', nearlyFull(disk) ? 'text-tone-amber-fg' : 'text-muted-foreground')}>{full}% full</p>}
      </div>
      {/* `autoClean` is null where Orkovo can't clean by itself, and missing from a server before this. */}
      {(autoClean != null || tidied) && (
        <Rows>
          {autoClean != null && (
            <Setting title="Clean up by itself at 90%" htmlFor="auto-clean" about={<span id="auto-clean-about">Old caches and build files that programs make again are deleted for good. Never your own files or projects.</span>}>
              <Switch id="auto-clean" aria-describedby="auto-clean-about" checked={autoClean} onCheckedChange={(on) => send('PATCH', '/settings', { autoClean: on })} />
            </Setting>
          )}
          <Row className="flex-col items-start gap-0.5">
            <h3 className="font-medium">{!tidied ? 'Not cleaned yet' : tidied.freed ? `Last cleaned ${day}: ${size(tidied.freed)}` : `Last looked ${day}`}</h3>
            <p className={NAME}>
              {!tidied ? `${autoClean ? '' : 'Turn the switch on, and '}Orkovo cleans when storage is 90% full.`
                : tidied.rows.map((row) => `${row.name} ${size(row.size)}`).join(', ') || 'There was nothing old enough to delete.'}
            </p>
          </Row>
        </Rows>
      )}
      {trashName && <CleanUp cleaned={Boolean(tidied?.freed)} />}
    </Section>
  )
}

const Head = ({ title, about }: { title: string; about: ReactNode }) => (
  <div className="min-w-0 flex-1 basis-56">
    <h3 className="font-medium">{title}</h3>
    <p className={cn(NAME, 'leading-5')}>{about}</p>
  </div>
)

/** Claude finds what can go, and the person chooses. */
function CleanUp({ cleaned }: { cleaned: boolean }) {
  const { state, send } = useStore()
  const { storage, trashName } = state
  const { status, inTrash, removed } = storage
  const look = () => send('POST', '/storage/look')
  const busy = status === 'measuring' || status === 'sorting'

  return (
    <>
      {inTrash + removed > 0 && (
        <div role="status" className="flex flex-wrap items-center gap-3 border-t px-5 py-4">
          <CircleCheckIcon aria-hidden className="size-5 text-tone-green-fg" />
          <p id="moved" tabIndex={-1} className="flex-1 basis-60 outline-none">
            {inTrash > 0 && <><span className="font-medium">{size(inTrash)} is in the {trashName}.</span> Empty the {trashName} to get that room back. </>}
            {removed > 0 && `${size(removed)} of worktrees is gone.`}
          </p>
          {inTrash > 0 && <Button onClick={() => send('POST', '/storage/open-trash')}>Open the {trashName}</Button>}
        </div>
      )}

      {status === 'idle' && (
        <div className="flex flex-col border-t px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-3">
            <Head title="Clean up storage" about={`Claude finds what ${cleaned ? 'else ' : ''}can go. You choose, and it goes to the ${trashName}.`} />
            <Button onClick={look} aria-describedby="look-about"><SparklesIcon />Start looking</Button>
          </div>
          {storage.error && <p role="alert" className="mt-2 text-tone-red-fg">{storage.error}</p>}
          <p id="look-about" className="mt-2 text-xs leading-5 text-muted-foreground">Claude sees the names and sizes of the biggest folders in your home folder, never what is in them. This can take several minutes. Your computer may ask if folders such as Downloads can be read. If you say no, they are left out.</p>
        </div>
      )}
      {busy && (
        <div role="status" className="flex items-center gap-3 border-t px-5 py-4">
          <Spinner aria-hidden className="size-5 shrink-0" />
          <p><span className="font-medium">{status === 'sorting' ? 'Claude is working out what can go' : 'Measuring your folders'}</span>
            <span className={cn('block', NAME)}>{status === 'sorting' ? 'This takes about a minute.' : storage.measured > 5e9 ? `${gigabytes(storage.measured)} GB so far. This can take several minutes.` : 'This can take several minutes.'} You can leave this page, it goes on without you.</span></p>
        </div>
      )}
      {status === 'ready' && <Found key={storage.at} rows={storage.rows} again={<Button variant="outline" size="sm" onClick={look}>Look again</Button>} />}
    </>
  )
}

function Found({ rows, again }: { rows: Storage['rows']; again: ReactNode }) {
  const { send, state: { trashName } } = useStore()
  // Only what comes back by itself is ticked beforehand.
  const [picks, setPicks] = useState<Record<number, boolean>>({})
  const [moving, setMoving] = useState(false)
  const isOn = (row: Storage['rows'][number]) => picks[row.id] ?? row.sure
  const chosen = rows.filter(isOn)
  const total = (list: Storage['rows']) => size(list.reduce((sum, row) => sum + row.size, 0))
  const clear = async () => {
    setMoving(true)
    await send('POST', '/storage/clear', { ids: chosen.map((row) => row.id) })
    setMoving(false)
    // The button is off when nothing is chosen any more, so the focus needs another place.
    requestAnimationFrame(() => document.querySelector<HTMLElement>('#moved, #move')?.focus())
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 border-t px-5 py-3.5">
        {rows.length
          ? <Head title={`${total(rows)} can go`} about="What comes back by itself is already ticked. Look at the others before you tick them." />
          : <Head title="Nothing left to clean up" about="Claude found nothing else that is big and safe to remove." />}
        {again}
      </div>
      {rows.length > 0 && (
        <>
          <Rows>
            {rows.map((row) => (
              <Row key={row.id} className="items-start">
                <Checkbox id={`row-${row.id}`} className="mt-0.5" checked={isOn(row)} disabled={moving} onCheckedChange={(on) => setPicks({ ...picks, [row.id]: on === true })} aria-labelledby={`name-${row.id}`} aria-describedby={`about-${row.id}`} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><label id={`name-${row.id}`} htmlFor={`row-${row.id}`} className="font-medium wrap-anywhere">{row.name}</label>{!row.sure && <Chip tone="amber">Look first</Chip>}</div>
                  <div id={`about-${row.id}`} className="text-[13px] leading-5 text-muted-foreground">
                    <p>{row.after} <span className="ml-2 font-mono text-xs wrap-anywhere">{row.place}</span></p>
                    {row.problem && <p className="text-tone-red-fg">{row.problem}</p>}
                  </div>
                </div>
                <span className="shrink-0 font-medium tabular-nums">{size(row.size)}</span>
              </Row>
            ))}
          </Rows>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t px-5 py-3 text-[13px] text-muted-foreground">
            <span role="status" className="flex-1 basis-32">{chosen.length} of {rows.length} chosen, {total(chosen)}. Room comes back when you empty the {trashName}.</span>
            <Confirm
              title={`Move ${plural(chosen.length, 'thing')} to the ${trashName}?`} yes={`Move to the ${trashName}`} onYes={clear}
              text={`This is about ${total(chosen)}. You can take things back out until you empty the ${trashName}.${trashName === 'Recycle Bin' ? ' When it is full, Windows removes the oldest things in it. If something is too big for it, Windows asks before deleting it for good.' : ''} If something is building or testing right now, let it finish first.${chosen.some((row) => row.task) ? ` Worktrees do not go to the ${trashName}: they are removed at once, and their branches stay.` : ''}`}
            >
              <Button id="move" disabled={!chosen.length || moving}>{moving ? 'Moving' : `Move to the ${trashName}`}</Button>
            </Confirm>
          </div>
        </>
      )}
    </>
  )
}

function Machine({ health, error }: { health?: Health; error: string }) {
  // "–" until the answer is there. An answer without a fact is one Orkovo can't read.
  const fact = (value?: string | number | null, none = 'Orkovo can’t tell') => (value || (health ? none : '–'))
  const since = health?.since && `${new Date(health.since).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')}, ${clock(health.since)}`
  const rows: [string, string | number][] = [
    ['Model', fact(health?.model)],
    ['Chip', fact(health?.chip)],
    ['Cores', fact(health?.cores)],
    ['Graphics card', fact(health?.graphics?.join(', '), 'Not available on this computer')],
    ['System', fact(health?.system)],
    ['On since', fact(since)],
  ]
  return (
    <section aria-labelledby="this-computer" className={CARD}>
      <h2 id="this-computer" className="font-medium">This computer</h2>
      {error && <p role="alert" className="mt-2 text-[13px] text-tone-red-fg">{error}</p>}
      <dl className="mt-3 flex flex-col gap-2.5 text-[13px]">
        {rows.map(([name, value]) => (
          <div key={name} className="flex justify-between gap-4">
            <dt className="shrink-0 text-muted-foreground">{name}</dt>
            <dd className="min-w-0 text-right wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
