import { Fragment, useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { ArrowLeftIcon, ChevronLeftIcon, ChevronRightIcon, HandIcon, MapPinIcon, Maximize2Icon, Minimize2Icon, PauseIcon, PlayIcon, RotateCcwIcon, RotateCwIcon } from 'lucide-react'
import { Chip, Label, PageTabs, Pick } from '@/components/bits'
import { reading } from '@/components/comments'
import { Call, Lanes, Mark } from '@/components/live-api'
import { DocumentView } from '@/components/live-document'
import { isPhone, PHONE, Stage, type Target } from '@/components/live-stage'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { useStore, type Comment, type LiveWindow, type Phone, type Size, type Task, type Try } from '@/lib/api'
import { aiName, plural, questionsOf, sentBack, stepName, type Tone } from '@/lib/format'
import { cn } from '@/lib/utils'

const KIND: Record<Try['kind'], string> = { website: 'Website', app: 'App', document: 'Document', api: 'API' }
const SIZES: { id: Size; name: string }[] = [{ id: 'computer', name: 'Computer' }, { id: 'tablet', name: 'Tablet' }, { id: 'phone', name: 'Phone' }]
const short = (address = '') => address.replace(/^https?:\/\//, '').replace(/\/$/, '')

/** The parts of a try, in the order they are done. */
const partsOf = (item: Try) => (item.steps ? item.steps.map(({ id, name, status }) => ({ id, name, status })) : (item.checks ?? []).map(({ id, title, status }) => ({ id, name: title, status })))
type Stop = { try: string; id: string }
type Pin = Target & { try: string; words?: string; x?: number; y?: number; left: number; top: number }

/** True for a few seconds after `at`, to show a new problem before the view goes on. */
function useFresh(at: string | undefined, ms: number) {
  const [, again] = useState(0)
  const left = at ? new Date(at).getTime() + ms - Date.now() : 0
  useEffect(() => {
    if (left <= 0) return
    const timer = setTimeout(() => again((count) => count + 1), left)
    return () => clearTimeout(timer)
  }, [left])
  return left > 0
}

/** The place on the task page where an AI tries out what it made, and the person looks along, points and takes over. */
export function LiveView({ task, tries, comments = [] }: { task: Task; tries: Try[]; comments?: Comment[] }) {
  const { send } = useStore()
  const [picked, setPicked] = useState<Stop | null>(null)
  const [playing, setPlaying] = useState(false)
  const [big, setBig] = useState(false)
  const [pointing, setPointing] = useState(false)
  const [pin, setPin] = useState<Pin | null>(null)
  const [phone, setPhone] = useState<Phone | 'both'>('both')
  const stage = useRef<HTMLDivElement>(null)

  const live = task.live
  const newest = tries.at(-1)!
  const item = tries.find((one) => one.id === picked?.try) ?? newest
  const who = aiName(newest.by)
  const trying = !newest.endedAt
  const parts = partsOf(item)
  const act = (what: string, more?: object) => send('POST', `/tasks/${task.id}/live`, { do: what, ...more })

  // Follows the newest try. A new problem stays in view for a moment.
  const last = newest.checks?.filter((check) => check.at).toSorted((a, b) => a.at!.localeCompare(b.at!)).at(-1)
  const fresh = useFresh(trying && !live?.taken && last?.status === 'problem' ? last.at : undefined, 6000)
  const check = item.checks?.find((one) => one.id === picked?.id) ?? (fresh ? last : undefined)
  const step = item.steps && (item.steps.find((one) => one.id === picked?.id) ?? item.steps.find((one) => one.status === 'now') ?? item.steps.find((one) => one.status === 'problem') ?? item.steps.findLast((one) => one.status === 'pass') ?? item.steps[0])

  // What is open for this one. With both phones open the person can look at one of them.
  const open = item === newest ? (live?.open ?? []).filter((window) => isPhone(window.key) === (item.kind === 'app')) : []
  const windows = open.length > 1 && phone !== 'both' ? open.filter((window) => window.key === phone) : open
  const shots = (item.checks ?? []).filter((one) => one.shot)
  const kept = check ?? (windows.length || live?.opening ? undefined : (shots.findLast((one) => one.status === 'problem') ?? shots.at(-1)))
  const free = !live?.ai || live.taken
  const hands = windows.length > 0 && !check && free

  const stops = tries.flatMap((one) => partsOf(one).filter((part) => !['wait', 'now'].includes(part.status)).map((part) => ({ try: one.id, id: part.id })))
  const at = picked ? stops.findIndex((stop) => stop.try === picked.try && stop.id === picked.id) : stops.length
  function move(by: number) {
    const next = stops[Math.max(0, at + by)]
    setPicked(next ?? null)
    if (!next) setPlaying(false)
  }
  const go = useRef(move)
  useEffect(() => void (go.current = move))
  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(() => go.current(1), 2000)
    return () => clearTimeout(timer)
  }, [playing, picked])
  const choose = (stop: Stop | null) => { setPlaying(false); setPicked(stop) }

  // ---- how it goes ----------------------------------------------------------
  const count = (one: Try, status: string) => partsOf(one).filter((part) => part.status === status).length
  const problems = count(newest, 'problem')
  const fixing = !trying && sentBack(task)?.id === newest.step
  const ship = questionsOf(task).some((run) => run.question!.kind === 'ship')
  const [label, tone]: [string, Tone] = live?.paused ? ['Paused', 'plain'] : live?.taken ? ['You are in control', 'amber'] : trying ? ['Live', 'red'] : fixing ? ['Being fixed', 'amber'] : ['Finished', problems || count(newest, 'wait') ? 'plain' : 'green']
  const now = partsOf(newest).find((part) => part.status === 'now')
  const status = picked ? parts.find((part) => part.id === picked.id)?.name
    : live?.paused || live?.taken ? `${who} waits for you`
      : fresh ? 'Problem found'
        : trying ? (now?.name ?? 'Everything is checked')
          : fixing ? `Back to ${stepName(task, task.step)}`
            : problems ? `${plural(problems, 'problem')} found` : count(newest, 'wait') ? 'Not everything was checked' : 'Done. Nothing left to check.'
  const all = partsOf(item).length
  const [head, text]: [string, string] = live?.taken ? ['You are in control', `Use it like you would. ${who} waits and looks along.`]
    : live?.paused ? ['Paused', `${who} goes on when you press Play, or by itself after 10 minutes.`]
      : trying ? [`${count(newest, 'pass')} of ${partsOf(newest).length} passed`, `${who} goes on by itself.`]
        : fixing ? [`${plural(problems, 'problem')} found`, `${stepName(task, task.step)} gets it back, then ${who} tries it again.`]
          : problems || count(item, 'pass') < all ? [`${count(item, 'pass')} of ${all} passed`, 'Pick one in the list to see it again.']
            : [`All ${all} checks passed`, ship ? `${item.file ? 'Read it' : 'Try it yourself'} first, or go on.` : 'Pick one in the list to see it again.']

  // ---- pointing at a problem ----------------------------------------------------
  function point(event: MouseEvent) {
    const { left, top } = stage.current!.getBoundingClientRect()
    const mark = { left: event.clientX - left, top: event.clientY - top }
    // With the keyboard there is no spot, so it is about all of what is in view.
    const under = event.detail ? document.elementsFromPoint(event.clientX, event.clientY).find((el) => el.closest('[data-target]')) : null
    const found = under?.closest<HTMLElement>('[data-target]') ?? (event.detail ? null : stage.current!.querySelector<HTMLElement>('[data-target]'))
    if (!found) return
    const { view, check: about, step: call } = JSON.parse(found.dataset.target!) as Target
    const box = found.getBoundingClientRect()
    const words = item.kind === 'document' ? under?.closest('p, li, h1, h2, h3, h4, h5, h6, td, th, blockquote, pre')?.textContent?.slice(0, 300) : undefined
    setPin({ try: item.id, view, check: about, step: call, words, ...(event.detail && !call && { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height }), ...mark })
    setPointing(false)
  }
  async function tell(text: string) {
    const { left: _left, top: _top, ...about } = pin!
    if (await send('POST', `/tasks/${task.id}/comment`, { text, step: '', about })) setPin(null)
  }
  const pinned = comments.filter((comment) => comment.about && comment.at >= item.at)

  // ---- the parts of the card --------------------------------------------------------
  const lookAt = check && windows.length > 0 && <Button variant="outline" size="sm" onClick={() => choose(null)}>Show it live</Button>
  const tryIt = !windows.length && free && !live?.opening && item === newest && (item.kind === 'website'
    ? <Button variant="outline" size="sm" onClick={() => { choose(null); act('open', { try: item.id }) }}><HandIcon />Try it yourself</Button>
    : item.kind === 'app' && Object.keys(item.apps ?? {}).map((key) => <Button key={key} variant="outline" size="sm" onClick={() => { choose(null); act('open', { try: item.id, phone: key }) }}><HandIcon />Try it on {PHONE[key as Phone]}</Button>))
  const waiting = live?.opening
    ? <p className="flex items-center gap-2 self-center text-muted-foreground"><Spinner />{isPhone(live.opening) ? `Starting the ${PHONE[live.opening]}. The first time takes about a minute.` : 'Opening the website'}</p>
    : <p className="max-w-[44ch] self-center text-center text-muted-foreground">{trying ? `It shows here as soon as ${who} opens it.` : 'No pictures were kept of this one.'}</p>

  const scene = item.kind === 'document' ? <DocumentView key={item.id} task={task} item={item} chosen={check} />
    : item.kind === 'api' ? <Lanes item={item} chosen={step?.id} big={big} onChoose={(id) => choose({ try: item.id, id })} />
      : <Stage task={task} item={item} check={kept} open={windows} hands={hands && !pointing} empty={waiting} />

  const card = (
    <section aria-label="Live view" className={cn('flex min-h-0 flex-col overflow-hidden bg-card text-sm', big ? 'h-full' : 'rounded-[14px] border')} style={{ '--tall': big ? 'calc(92svh - 230px)' : '520px' } as CSSProperties}>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2 border-b py-[11px] pr-3 pl-[18px]">
        <h2 className="text-base font-medium">Live view</h2>
        <Chip>{KIND[item.kind]}</Chip>
        <Chip tone={tone} dot>{label}</Chip>
        <span className="min-w-0 truncate text-muted-foreground">{item.name}</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {live?.ai && open.length > 0 && (live.taken
            ? <Button size="sm" onClick={() => act('take', { on: false })}><RotateCcwIcon />Give back to {who}</Button>
            : <Button variant="outline" size="sm" onClick={() => { choose(null); act('take', { on: true }) }}><HandIcon />Take over</Button>)}
          <Button variant="outline" size="sm" aria-pressed={pointing} className={cn(pointing && 'bg-muted')} onClick={() => { setPin(null); setPointing(!pointing) }}><MapPinIcon />Point at a problem</Button>
          <Button variant="outline" size="sm" onClick={() => { setPin(null); setBig(!big) }}>{big ? <><Minimize2Icon />Make smaller</> : <><Maximize2Icon />Enlarge</>}</Button>
        </div>
      </div>

      <div className={cn('flex min-h-0 flex-wrap', big && 'flex-1 overflow-y-auto')}>
        <div className="canvas flex min-w-0 flex-[999_1_560px] flex-col gap-3 p-4">
          {item.kind === 'website' && <WebBar key={windows[0]?.url} item={item} window={windows[0]} hands={hands} size={isPhone(kept?.view) ? undefined : kept?.view} act={act}>{lookAt}{tryIt}</WebBar>}
          {item.kind === 'app' && <PhoneBar open={open} phone={phone} onPhone={setPhone} windows={windows} hands={hands} act={act}>{lookAt}{tryIt}</PhoneBar>}
          {item.kind === 'api' && <p className="flex flex-wrap items-center gap-2 text-[13px]"><span className="text-muted-foreground">Runs on</span>{/^https?:\/\/(localhost|127\.|\[::1|0\.0\.0\.0|[^/]*\.localhost)/.test(item.address!) ? 'this computer' : 'a test server'}<span className="font-mono text-xs text-muted-foreground wrap-anywhere">{short(item.address)}</span></p>}
          <div ref={stage} className="relative flex min-h-[440px] flex-1 flex-wrap content-start justify-center gap-x-11 gap-y-5">
            {scene}
            {pointing && (
              <button type="button" onClick={point} onKeyDown={(event) => event.key === 'Escape' && setPointing(false)} className="absolute -inset-4 z-20 cursor-crosshair bg-black/8">
                <span className="absolute top-6 left-1/2 -translate-x-1/2 rounded-full bg-foreground px-4 py-2 text-[13px] font-medium text-background shadow-lg">Click the spot that is wrong</span>
              </button>
            )}
            {pin && <span aria-hidden className="pointer-events-none absolute z-20 -mt-[31px] -ml-[13px] grid size-[26px] rotate-45 place-items-center rounded-[50%_50%_0_50%] bg-tone-red text-xs font-semibold text-white shadow-lg ring-2 ring-white" style={{ left: pin.left, top: pin.top }}><span className="-rotate-45">{pinned.length + 1}</span></span>}
          </div>
        </div>

        <aside aria-label="What is checked" className="flex min-w-0 flex-[1_1_320px] flex-col border-l">
          {pin && <PinForm who={who} words={pin.words} onCancel={() => setPin(null)} onSend={tell} />}
          <div className="flex-1">
            {step ? <Call key={`${item.id} ${step.id}`} task={task} item={item} step={step} /> : (
              <>
                <h3 className="px-[18px] pt-4 pb-1.5 text-[13px] font-medium">What {aiName(item.by)} checks</h3>
                <ul>
                  {item.checks?.map((one) => (
                    <li key={one.id}>
                      <button type="button" aria-pressed={one.id === check?.id} disabled={!one.at} onClick={() => choose(picked?.id === one.id && item.id === picked.try ? null : { try: item.id, id: one.id })} className={cn('flex w-full gap-3 px-[18px] py-[11px] text-left', one.at && 'hover:bg-muted/40', one.id === check?.id && 'bg-muted')}>
                        <Mark status={one.status} />
                        <span className="min-w-0"><span className="block font-medium wrap-anywhere">{one.title}</span><span className={cn('mt-0.5 block text-[13px] leading-5 wrap-anywhere', one.status !== 'problem' && 'text-muted-foreground')}>{one.note || (one.status === 'wait' ? (trying ? 'Waiting its turn' : 'Not checked') : one.about)}</span></span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {pinned.length > 0 && (
              <>
                <h3 className="px-[18px] pt-4 pb-1.5 text-[13px] font-medium">From you</h3>
                <ol className="pb-3">
                  {pinned.map((comment, index) => <li key={comment.id} className="flex gap-3 px-[18px] py-2"><span aria-hidden className="grid size-[22px] shrink-0 place-items-center rounded-full bg-tone-red text-xs font-semibold text-white">{index + 1}</span><span className="min-w-0"><span className="block wrap-anywhere">{comment.text}</span><span className="block text-[13px] text-muted-foreground">{!comment.seen && (live?.paused || live?.taken) ? `${who} reads it when you let it go on.` : reading(task, comment)}</span></span></li>)}
                </ol>
              </>
            )}
          </div>
          <div aria-live="polite" className="flex flex-wrap items-center gap-3 border-t bg-muted/55 px-[18px] py-3">
            <p className="min-w-0 flex-1 basis-40"><span className="block font-medium">{head}</span><span className="block text-[13px] leading-5 text-muted-foreground">{text}</span></p>
            {ship && !problems && !trying && item === newest && <Button size="sm" onClick={() => { setBig(false); setTimeout(() => document.getElementById('question')?.scrollIntoView({ behavior: 'smooth', block: 'center' })) }}>Looks good, go on</Button>}
          </div>
        </aside>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5 border-t px-3 py-[11px]">
        {trying && live?.ai && !picked
          ? <Button className="min-w-[118px]" onClick={() => act(live.taken ? 'take' : 'pause', { on: !live.paused && !live.taken })}>{live.paused || live.taken ? <><PlayIcon />Play</> : <><PauseIcon />Pause</>}</Button>
          : picked && !playing && trying ? <Button className="min-w-[118px]" onClick={() => choose(null)}><PlayIcon />Go to now</Button>
            : <Button className="min-w-[118px]" disabled={!stops.length} onClick={() => { if (!playing && !picked) setPicked(stops[0]); setPlaying(!playing) }}>{playing ? <><PauseIcon />Pause</> : <><PlayIcon />Play again</>}</Button>}
        <span className="flex gap-1">
          <Button variant="outline" size="icon" aria-label="One back" disabled={at <= 0} onClick={() => { setPlaying(false); move(-1) }}><ChevronLeftIcon /></Button>
          <Button variant="outline" size="icon" aria-label="One on" disabled={!picked} onClick={() => { setPlaying(false); move(1) }}><ChevronRightIcon /></Button>
        </span>
        <p className="min-w-0 flex-[1_1_160px] truncate">{status}</p>
        <Timeline tries={tries} picked={picked} fixing={fixing} onPick={choose} />
      </div>
    </section>
  )

  if (!big) return card
  return (
    <>
      <div className="grid h-24 place-items-center rounded-[14px] border text-muted-foreground">The live view is open large.</div>
      <Dialog open onOpenChange={() => setBig(false)}>
        {/* Escape belongs to the website or app while the person types in it. */}
        <DialogContent showCloseButton={false} onEscapeKeyDown={(event) => (document.activeElement?.matches('canvas') || pointing) && event.preventDefault()} className="block h-[92svh] w-[calc(100vw-2rem)] max-w-[1680px] overflow-hidden p-0 sm:max-w-[1680px]">
          <DialogTitle className="sr-only">Live view</DialogTitle><DialogDescription className="sr-only">{item.name}</DialogDescription>
          {card}
        </DialogContent>
      </Dialog>
    </>
  )
}

type Act = (what: string, more?: object) => Promise<unknown>
function WebBar({ item, window, hands, size, act, children }: { item: Try; window?: LiveWindow; hands: boolean; size?: Size; act: Act; children: ReactNode }) {
  const [address, setAddress] = useState(short(window?.url ?? item.address))
  const shown = window && !size ? window.size : (size ?? 'computer')
  return (
    <form className="flex flex-wrap items-center gap-2" onSubmit={(event) => { event.preventDefault(); act('open', { address }) }}>
      {hands && <><Button type="button" variant="outline" size="icon-sm" aria-label="Back" onClick={() => act('back', { view: 'website' })}><ArrowLeftIcon /></Button><Button type="button" variant="outline" size="icon-sm" aria-label="Load the page again" onClick={() => act('reload', { view: 'website' })}><RotateCwIcon /></Button></>}
      <Input aria-label="Address" readOnly={!hands} value={address} onChange={(event) => setAddress(event.target.value)} className="h-8 min-w-0 flex-[1_1_220px] bg-card font-mono text-xs md:text-xs" />
      {hands ? <PageTabs label="Size" value={shown} onChange={(next) => act('size', { view: 'website', size: next })} tabs={SIZES} /> : <Chip>{SIZES.find(({ id }) => id === shown)!.name}</Chip>}
      {children}
    </form>
  )
}

function PhoneBar({ open, phone, onPhone, windows, hands, act, children }: { open: LiveWindow[]; phone: Phone | 'both'; onPhone: (phone: Phone | 'both') => void; windows: LiveWindow[]; hands: boolean; act: Act; children: ReactNode }) {
  const [on, setOn] = useState<Record<string, boolean>>({})
  async function toggle(what: string) {
    const answers = await Promise.all(windows.map((window) => act(what, { view: window.key, on: !on[what] })))
    if (answers.some(Boolean)) setOn({ ...on, [what]: !on[what] })
  }
  return (
    <div className="flex min-h-8 flex-wrap items-center gap-2">
      {open.length > 1 && <PageTabs label="Phone" value={phone} onChange={(next) => onPhone(next as Phone | 'both')} tabs={[...open.map(({ key }) => ({ id: key, name: PHONE[key as Phone] })), { id: 'both', name: 'Both' }]} />}
      {children}
      {hands && (
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => windows.forEach((window) => act('back', { view: window.key }))}><ArrowLeftIcon />Back</Button>
          <span className="text-[13px] text-muted-foreground">Try it with</span>
          <Pick on={Boolean(on.large_text)} onClick={() => toggle('large_text')}>Large text</Pick>
          <Pick on={Boolean(on.offline)} onClick={() => toggle('offline')}>No internet</Pick>
        </span>
      )}
    </div>
  )
}

function PinForm({ who, words, onCancel, onSend }: { who: string; words?: string; onCancel: () => void; onSend: (text: string) => Promise<void> }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <form className="flex flex-col gap-2 border-b px-[18px] py-4" onSubmit={async (event) => { event.preventDefault(); if (!text.trim() || busy) return; setBusy(true); await onSend(text); setBusy(false) }}>
      <Label htmlFor="live-pin">What is wrong at the pin?</Label>
      {words && <p className="line-clamp-3 rounded-lg bg-muted/70 px-3 py-2 text-[13px] leading-5">{words}</p>}
      <Textarea id="live-pin" autoFocus value={text} placeholder="For example: this text is too small" onChange={(event) => setText(event.target.value)} />
      <span className="flex justify-end gap-2"><Button type="button" variant="ghost" size="sm" onClick={onCancel}>Cancel</Button><Button type="submit" size="sm" disabled={!text.trim() || busy}>Send to {who}</Button></span>
    </form>
  )
}

const BARS = { wait: 'bg-track', now: 'bg-tone-blue', pass: 'bg-tone-green', problem: 'bg-tone-red' }
/** Every round, with a bar for each part that can be opened again. */
function Timeline({ tries, picked, fixing, onPick }: { tries: Try[]; picked: Stop | null; fixing: boolean; onPick: (stop: Stop) => void }) {
  const shown = tries.slice(-8)
  const fix = <span className="flex w-14 flex-col gap-1.5"><span className="text-xs text-muted-foreground">Fixing</span><span className="py-1"><span className="block h-[7px] rounded-full bg-tone-amber" /></span></span>
  return (
    <div role="group" aria-label="What happened, one after the other" className="flex flex-wrap items-end gap-x-3.5 gap-y-2">
      {shown.map((item, at) => {
        const alone = shown.filter((one) => one.step === item.step && one.round === item.round).length === 1
        const parts = partsOf(item)
        const before = shown[at - 1]
        return (
          <Fragment key={item.id}>
            {before?.step === item.step && before.round < item.round && fix}
            <span className="flex flex-col gap-1.5" style={{ width: Math.max(64, Math.min(220, parts.length * 26)) }}>
              <span className="truncate text-xs text-muted-foreground" title={item.name}>{alone ? `Round ${item.round + 1}` : item.name}</span>
              <span className="flex gap-1">
                {parts.map((part) => (
                  <button key={part.id} type="button" disabled={['wait', 'now'].includes(part.status)} title={part.name} aria-label={`${part.name}: ${{ wait: 'not yet', now: 'now', pass: 'passed', problem: 'problem' }[part.status]}`} aria-pressed={picked?.try === item.id && picked.id === part.id} onClick={() => onPick({ try: item.id, id: part.id })} className="group min-w-0 flex-1 rounded-full py-1">
                    <span className={cn('block h-[7px] rounded-full group-aria-pressed:ring-2 group-aria-pressed:ring-foreground group-aria-pressed:ring-offset-2 group-aria-pressed:ring-offset-card', BARS[part.status])} />
                  </button>
                ))}
              </span>
            </span>
          </Fragment>
        )
      })}
      {fixing && fix}
    </div>
  )
}
