import { useState } from 'react'
import { CircleCheckIcon, SparklesIcon } from 'lucide-react'
import { Chip, Row, Rows, Section } from '@/components/bits'
import { Confirm } from '@/components/confirm'
import { Page } from '@/components/page'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Spinner } from '@/components/ui/spinner'
import { useStore, type Storage } from '@/lib/api'
import { gigabytes, plural, size } from '@/lib/format'

export default function CleanUpPage() {
  const { state, send } = useStore()
  const { storage, machine, trashName } = state
  const { status, inTrash, removed } = storage
  const look = () => send('POST', '/storage/look')
  const busy = status === 'measuring' || status === 'sorting'

  return (
    <Page
      title="Clean up storage" trail={[['Overview', '/']]} className="max-w-[900px]"
      about={`${gigabytes(machine.disk.free)} of ${gigabytes(machine.disk.total)} GB free. Claude finds what can go, you choose, and it goes to the ${trashName}.`}
      actions={status === 'ready' && <Button variant="outline" onClick={look}>Look again</Button>}
    >
      {inTrash + removed > 0 && (
        <Section>
          <div role="status" className="flex flex-wrap items-center gap-3 px-5 py-4">
            <CircleCheckIcon aria-hidden className="size-5 text-tone-green-fg" />
            <p id="moved" tabIndex={-1} className="flex-1 basis-60 outline-none">
              {inTrash > 0 && <><span className="font-medium">{size(inTrash)} is in the {trashName}.</span> Empty the {trashName} to get that room back. </>}
              {removed > 0 && `${size(removed)} of worktrees is gone.`}
            </p>
            {inTrash > 0 && <Button onClick={() => send('POST', '/storage/open-trash')}>Open the {trashName}</Button>}
          </div>
        </Section>
      )}

      {status === 'idle' && (
        <Section title="Have Claude look for things to remove" about="Orkovo measures the folders in your home folder. Claude then sees the names and sizes of the biggest ones, never what is in them.">
          <div className="flex flex-col items-start gap-3 border-t px-5 py-4">
            {storage.error && <p role="alert" className="text-tone-red-fg">{storage.error}</p>}
            <p className="text-[13px] text-muted-foreground">This can take several minutes. Your computer may ask if folders such as Downloads can be read. If you say no, they are left out.</p>
            <Button onClick={look}><SparklesIcon />Start looking</Button>
          </div>
        </Section>
      )}
      {busy && (
        <Section>
          <div role="status" className="flex items-center gap-3 px-5 py-4">
            <Spinner aria-hidden className="size-5 shrink-0" />
            <p><span className="font-medium">{status === 'sorting' ? 'Claude is working out what can go' : 'Measuring your folders'}</span>
              <span className="block text-[13px] text-muted-foreground">{status === 'sorting' ? 'This takes about a minute.' : storage.measured > 5e9 ? `${gigabytes(storage.measured)} GB so far. This can take several minutes.` : 'This can take several minutes.'} You can leave this page, it goes on without you.</span></p>
          </div>
        </Section>
      )}
      {status === 'ready' && <Found key={storage.at} rows={storage.rows} />}
    </Page>
  )
}

function Found({ rows }: { rows: Storage['rows'] }) {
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

  if (!rows.length) return <Section title="Nothing left to clean up" about="Claude found nothing else that is big and safe to remove." />
  return (
    <Section
      title={`${total(rows)} can go`} about="What comes back by itself is already ticked. Look at the others before you tick them."
      foot={
        <>
          <span role="status" className="flex-1 basis-32">{chosen.length} of {rows.length} chosen, {total(chosen)}</span>
          <Confirm
            title={`Move ${plural(chosen.length, 'thing')} to the ${trashName}?`} yes={`Move to the ${trashName}`} onYes={clear}
            text={`This is about ${total(chosen)}. You can take things back out until you empty the ${trashName}.${trashName === 'Recycle Bin' ? ' When it is full, Windows removes the oldest things in it. If something is too big for it, Windows asks before deleting it for good.' : ''} If something is building or testing right now, let it finish first.${chosen.some((row) => row.task) ? ` Worktrees do not go to the ${trashName}: they are removed at once, and their branches stay.` : ''}`}
          >
            <Button id="move" disabled={!chosen.length || moving}>{moving ? 'Moving' : `Move to the ${trashName}`}</Button>
          </Confirm>
        </>
      }
    >
      <Rows>
        {rows.map((row) => (
          <Row key={row.id} className="items-start">
            <Checkbox id={`row-${row.id}`} className="mt-0.5" checked={isOn(row)} disabled={moving} onCheckedChange={(on) => setPicks({ ...picks, [row.id]: on === true })} aria-labelledby={`name-${row.id}`} aria-describedby={`about-${row.id}`} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><label id={`name-${row.id}`} htmlFor={`row-${row.id}`} className="font-medium wrap-anywhere">{row.name}</label>{!row.sure && <Chip tone="amber">Look first</Chip>}</div>
              <div id={`about-${row.id}`} className="text-[13px] leading-5 text-muted-foreground">
                <p>{row.after}</p>
                <p className="font-mono text-xs leading-5 wrap-anywhere">{row.place}</p>
                {row.problem && <p className="text-tone-red-fg">{row.problem}</p>}
              </div>
            </div>
            <span className="shrink-0 font-medium tabular-nums">{size(row.size)}</span>
          </Row>
        ))}
      </Rows>
    </Section>
  )
}
