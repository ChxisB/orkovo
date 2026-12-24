import { useState, type ReactNode } from 'react'
import { CloudIcon, ComponentIcon, ExternalLinkIcon, FileUpIcon, ListChecksIcon, PaletteIcon, RefreshCwIcon, RulerIcon, ScanEyeIcon, Trash2Icon, TypeIcon, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Chip, Label, Nothing, PageTabs, Section, Tile } from '@/components/bits'
import { Confirm } from '@/components/confirm'
import { Block, fontStyle, hasFont, headingFont, inkOn, mainColour, Pairs, Rules, Sample, SourceChip, Strip, textFont } from '@/components/design'
import { DropFiles, useReading } from '@/components/drop-files'
import { Page } from '@/components/page'
import { SettingsTabs, SideChoice, useSettings } from '@/components/settings-tabs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { go, request, useStore, type Design, type DesignParts, type Side } from '@/lib/api'
import { ago, plural } from '@/lib/format'
import { cn } from '@/lib/utils'

const TYPES = ['.json', '.md', '.html', '.css', '.txt']
const LIST: [string, string] = ['Design systems', '/settings/design']
const names = (list: string[]) => new Intl.ListFormat('en-GB').format(list)
const corner = (px: number) => (px >= 999 ? 'round' : `${px} px`)

/** Asks claude.ai for all design systems, or for one. */
function useSync(id?: string) {
  const { send } = useStore()
  const [syncing, setSyncing] = useState(false)
  const sync = async () => {
    setSyncing(true)
    const answer = await send<{ read: number; failed: { name: string; why: string }[] }>('POST', id ? `/designs/${id}/sync` : '/designs/sync')
    if (answer?.failed.length) toast.error(`Claude could not read ${names(answer.failed.map(({ name }) => name))}. ${answer.failed[0].why}`)
    else if (answer) toast.success(id ? 'Synced.' : answer.read ? `${plural(answer.read, 'design system')} synced.` : 'There are no design systems on claude.ai yet.')
    setSyncing(false)
  }
  return { syncing, sync }
}
const SyncButton = ({ syncing, onClick, ...props }: { syncing: boolean; onClick: () => void; size?: 'sm' }) => <Button variant="outline" disabled={syncing} onClick={onClick} {...props}><RefreshCwIcon className={cn(syncing && 'motion-safe:animate-spin')} />{syncing ? 'Syncing' : 'Sync now'}</Button>

export function DesignsPage() {
  const { state, designs, send } = useStore()
  const { designsSynced, claudeAi } = state
  const { title, trail } = useSettings()
  const { syncing, sync } = useSync()
  return (
    <Page title={title} crumb="Design systems" trail={trail} about="The colours, fonts and components Claude uses when it builds screens. Each project picks one.">
      <SettingsTabs value="/design" />
      <Section aria-label="claude.ai">
        <div className="flex flex-wrap items-center gap-3 px-5 py-3.5">
          <CloudIcon aria-hidden className={cn('size-[18px]', claudeAi ? 'text-tone-green-fg' : 'text-muted-foreground')} />
          <p className="flex-1 basis-80"><span className="font-medium">{claudeAi ? 'Connected to claude.ai.' : 'Not connected to claude.ai.'}</span> <span className="text-muted-foreground">{claudeAi ? 'Design systems you make or change there come in when you sync.' : 'Connect it to bring in the design systems you have there.'}</span></p>
          {claudeAi ? (
            <>
              <span role="status" className="text-[13px] text-muted-foreground">{syncing ? 'Claude is reading them. This takes a minute or two.' : designsSynced ? `Synced ${ago(designsSynced)}` : 'Not synced yet'}</span>
              <SyncButton size="sm" syncing={syncing} onClick={sync} />
            </>
          ) : <Button size="sm" onClick={() => send('PATCH', '/settings', { claudeAi: true })}>Connect</Button>}
        </div>
      </Section>
      <ul aria-label="Design systems" className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,250px),1fr))] gap-4">
        {designs.map((design) => <li key={design.id}><DesignCard design={design} /></li>)}
        <li>
          <a href="#/settings/design/import" className="flex h-full min-h-56 flex-col items-center justify-center gap-3 rounded-[14px] border border-dashed border-control bg-card p-5 text-center text-sm hover:bg-muted/40">
            <span aria-hidden className="grid size-11 place-items-center rounded-[12px] bg-primary text-primary-foreground"><FileUpIcon className="size-5" /></span>
            <span><span className="block text-base font-medium">Import a design system</span><span className="text-[13px] text-muted-foreground">.json, .md, .html, .css or .txt</span></span>
          </a>
        </li>
      </ul>
    </Page>
  )
}

const cameIn = (design: Design) => (design.source === 'files' ? `From ${plural(design.files?.length ?? 0, 'file')}, ${ago(design.at)}` : `Synced ${ago(design.at)}`)

function DesignCard({ design }: { design: Design }) {
  const { state } = useStore()
  const { back, ink } = mainColour(design)
  const font = headingFont(design)
  const users = state.projects.filter((project) => project.design === design.id).map(({ name }) => name)
  return (
    <a href={`#/settings/design/${design.id}`} className="flex h-full flex-col overflow-hidden rounded-[14px] border bg-card text-sm hover:border-ring">
      <span aria-hidden className="flex h-[148px] items-end justify-between gap-4 px-5 pb-4" style={{ background: back, color: ink, ...(font && fontStyle(font.name)) }}>
        <span className="text-7xl leading-none" style={{ fontWeight: font?.weight ?? 600 }}>Aa</span>
        <span className="line-clamp-2 text-right text-[15px] leading-5 wrap-anywhere">{font?.name}</span>
      </span>
      <Strip design={design} className="h-7" />
      <span className="flex flex-1 flex-col gap-0.5 border-t px-5 py-4 text-[13px] text-muted-foreground">
        <span className="mb-1.5 flex items-start justify-between gap-2"><span className="text-base leading-[22px] font-medium text-foreground wrap-anywhere">{design.name}</span><SourceChip design={design} /></span>
        <span>{plural(design.colours.length, 'colour')}, {plural(design.fonts.length, 'font')}, {plural(design.components.length, 'component')}</span>
        <span className="wrap-anywhere">{users.length ? `Used by ${names(users)}` : 'No project uses it yet'}</span>
        <span>{cameIn(design)}{!design.space && '. For Work and Personal'}</span>
      </span>
    </a>
  )
}

const FEW = 12

export function DesignPage({ id, part = '' }: { id: string; part?: string }) {
  const { state, send } = useStore()
  const trail = [...useSettings().trail, LIST]
  const { syncing, sync } = useSync(id)
  const design = state.designs.find((item) => item.id === id)
  if (!design) return <Page title="This design system is gone" crumb="Design system" trail={trail} about="It was removed here or on claude.ai."><div><Button asChild variant="outline"><a href="#/settings/design">See all design systems</a></Button></div></Page>
  const { colours, fonts, sizes, spacing, corners, components, rules, pairs } = design
  const { back, ink } = mainColour(design)
  const [heading, plain] = [headingFont(design), textFont(design)]
  const users = state.projects.filter((project) => project.design === id)
  const fromFiles = design.source === 'files'
  const shown = part ? colours : colours.slice(0, FEW)
  const missing = [...new Set(fonts.map(({ name }) => name))].filter((name) => !hasFont(name))

  const parts: { id: string; name: string; about: string; icon: LucideIcon; count: number; body: ReactNode }[] = [
    {
      id: 'colours', name: 'Colours', about: 'Every colour, with what it is for.', icon: PaletteIcon, count: colours.length,
      body: (
        <>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-x-4 sm:grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-y-5">
            {shown.map((colour) => (
              <li key={colour.name}>
                <span aria-hidden className="flex h-[84px] items-end rounded-[10px] border px-3 pb-2 text-xl font-medium" style={{ background: colour.value, color: inkOn(colour.value) }}>Aa</span>
                <span className="mt-2 flex items-baseline justify-between gap-2"><span className="font-medium wrap-anywhere">{colour.name}</span><span className="font-mono text-xs text-muted-foreground">{colour.value}</span></span>
                <span className="block text-[13px] text-muted-foreground wrap-anywhere">{colour.use}</span>
              </li>
            ))}
          </ul>
          {shown.length < colours.length && <Button asChild variant="outline" size="sm" className="mt-5"><a href={`#/settings/design/${id}/colours`}>See all {colours.length} colours</a></Button>}
        </>
      ),
    },
    {
      id: 'fonts', name: 'Fonts', about: names(fonts.map((font) => (font.use ? `${font.name} for ${font.use.toLowerCase()}` : font.name))), icon: TypeIcon, count: fonts.length,
      body: (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <ul className="flex flex-col gap-5 rounded-[10px] border p-5">
              {fonts.map((font, at) => <li key={at}><span className="block text-[13px] text-muted-foreground">{font.use}</span><span className="block text-3xl leading-tight wrap-anywhere" style={fontStyle(font.name, font.weight)}>{font.name}</span><span className="block text-[13px] text-muted-foreground">Weight {font.weight}</span></li>)}
            </ul>
            {sizes.length > 0 && (
              <ul className="flex flex-col gap-3 rounded-[10px] border p-5">
                {sizes.map((size) => {
                  const font = size.px >= 20 ? heading : plain
                  return <li key={size.name} className="flex items-baseline justify-between gap-4"><span className="min-w-0 leading-tight wrap-anywhere" style={{ ...(font && fontStyle(font.name, font.weight)), fontSize: Math.min(48, size.px) }}>{size.name}</span><span className="shrink-0 text-[13px] text-muted-foreground">{size.px} px</span></li>
                })}
              </ul>
            )}
          </div>
          {missing.length > 0 && <p className="mt-3 text-[13px] text-muted-foreground">{names(missing)} {missing.length === 1 ? 'is' : 'are'} not on this computer, so you see another font here. Claude still uses the right one.</p>}
        </>
      ),
    },
    {
      id: 'spacing', name: 'Spacing and corners', about: 'The gaps between things, and how round their corners are.', icon: RulerIcon, count: spacing.length + corners.length,
      body: (
        <div className="flex flex-wrap items-end gap-x-12 gap-y-6 text-[13px]">
          {spacing.length > 0 && <ul aria-label="Gaps" className="flex flex-wrap items-end gap-x-6 gap-y-4">{spacing.map((px) => <li key={px} className="flex flex-col items-center gap-2"><span aria-hidden className="rounded-[2px] bg-foreground" style={{ width: Math.min(80, px), height: Math.min(80, px) }} />{px} px</li>)}</ul>}
          {corners.length > 0 && <ul aria-label="Corners" className="flex flex-wrap items-end gap-5">{corners.map((item) => <li key={item.name} className="flex max-w-32 flex-col items-center gap-2 text-center"><span aria-hidden className="h-12 w-[72px] border-2 border-foreground bg-muted" style={{ borderRadius: Math.min(24, item.px) }} /><span className="wrap-anywhere">{item.name}, {corner(item.px)}</span></li>)}</ul>}
        </div>
      ),
    },
    {
      id: 'components', name: 'Components', about: 'The parts Claude builds screens from. The samples are drawn from the description, so they are close but not exact.', icon: ComponentIcon, count: components.length,
      body: (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-x-4 gap-y-5">
          {components.map((item) => <li key={item.name} className="flex flex-col gap-2"><span className="font-medium wrap-anywhere">{item.name}</span><Sample part={item} design={design} /><span className="text-[13px] text-muted-foreground wrap-anywhere">{item.about}</span></li>)}
        </ul>
      ),
    },
    { id: 'rules', name: 'Rules', about: 'Build follows these and Review checks them, just like your standards.', icon: ListChecksIcon, count: rules.length, body: <Rules rules={rules} /> },
    { id: 'accessibility', name: 'Accessibility', about: 'Whether people can read the text in these colours. Text needs 4.5 or more, large text needs 3.', icon: ScanEyeIcon, count: pairs.length, body: <Pairs pairs={pairs} /> },
  ]
  // The check always shows, so "nothing to check" never looks like "all good".
  const there = parts.filter((item) => item.count || item.id === 'accessibility')
  const at = there.some((item) => item.id === part) ? part : ''

  return (
    <Page
      title={design.name}
      trail={trail}
      icon={<span aria-hidden className="grid size-[52px] shrink-0 place-items-center rounded-[12px] text-2xl font-medium" style={{ background: back, color: ink, ...(heading && fontStyle(heading.name)) }}>Aa</span>}
      about={
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <SourceChip design={design} /><span role="status">{syncing ? 'Claude is reading it. This takes about a minute.' : cameIn(design)}</span>
          <span>{users.length ? <>Used by {users.map((project, index) => <span key={project.id}>{index > 0 && ', '}<a className="text-foreground underline underline-offset-4" href={`#/projects/${project.id}/context`}>{project.name}</a></span>)}</> : 'No project uses it yet'}</span>
        </span>
      }
      actions={
        <>
          <Label htmlFor="side">Counts for</Label><span><SideChoice id="side" value={design.space ?? ''} onChange={(space) => send('PATCH', `/designs/${id}`, { space })} /></span>
          {!fromFiles && state.claudeAi && <SyncButton syncing={syncing} onClick={sync} />}
          {design.url && <Button asChild variant="outline"><a href={design.url} target="_blank" rel="noreferrer">Open on claude.ai<ExternalLinkIcon /></a></Button>}
          {(fromFiles || !state.claudeAi) && (
            <Confirm title={`Remove ${design.name}?`} text={`${users.length ? `${names(users.map(({ name }) => name))} will follow the look that is already in the code. ` : ''}${fromFiles ? 'Your files stay where they are.' : 'It stays on claude.ai.'}`} yes="Remove" onYes={async () => { if (await send('DELETE', `/designs/${id}`)) go('/settings/design') }}>
              <Button variant="ghost" size="icon" aria-label="Remove this design system"><Trash2Icon /></Button>
            </Confirm>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-2.5">
        <PageTabs label="Parts of this design system" value={at} tabs={[{ id: '', name: 'Everything' }, ...there]} onChange={(next) => go(`/settings/design/${id}${next && `/${next}`}`)} />
        <p className="text-[13px] text-muted-foreground">{fromFiles ? <>This one comes from your files. To change it, <a className="underline underline-offset-4" href="#/settings/design/import">import newer ones</a> with the same name.</> : 'This one lives on claude.ai. Change it there and it changes here at the next sync.'}</p>
      </div>
      {there.filter((item) => !at || item.id === at).map((item) => (
        <Section key={item.id} aria-labelledby={item.id}>
          <div className="flex items-center gap-3 px-5 pt-5 pb-4"><Tile icon={item.icon} /><div className="min-w-0"><h2 id={item.id} className="text-base leading-5 font-medium">{item.name}</h2><p className="text-[13px] text-muted-foreground wrap-anywhere">{item.about}</p></div></div>
          <div className="px-5 pb-6">{item.body}</div>
        </Section>
      ))}
    </Page>
  )
}

type Asked = DesignParts & { questions: { question: string; part: 'colours' | 'fonts'; item: string; options: { value: string; from: string }[] }[] }
type Found = { name: string; found: object; files: { name: string; holds: string }[]; design: Asked }
const NO_PROJECT = 'No project yet'

export function ImportDesignPage() {
  const { designs, here, space, send } = useStore()
  const trail = [...useSettings().trail, LIST]
  const [side, setSide] = useState<Side>(space)
  const [result, setResult] = useState<Found>()
  const [answers, setAnswers] = useState<string[]>([])
  const [name, setName] = useState('')
  const [project, setProject] = useState('')
  const [saving, setSaving] = useState(false)
  const { files, reading, read } = useReading<Found>('/designs/read', (next) => { setResult(next); setAnswers([]); setName((before) => before || next.name) }, true)
  const answer = async (at: number, value: string) => {
    const next = [...answers]
    next[at] = value
    setAnswers(next)
    try {
      const design = await request<Asked>('POST', '/designs/look', { found: result!.found, answers: next })
      setResult({ ...result!, design })
    } catch (error) {
      toast.error((error as Error).message)
    }
  }
  const save = async () => {
    setSaving(true)
    const saved = await send<{ id: string }>('POST', '/designs', { name, found: result!.found, answers, files, project, space: side })
    setSaving(false)
    if (saved) go(`/settings/design/${saved.id}`)
  }
  const design = result?.design
  const empty = design && ![design.colours, design.fonts, design.components, design.rules].some((list) => list.length)
  const open = design?.questions.some((_, at) => !answers[at])
  const replaces = designs.some((item) => item.source === 'files' && item.name.toLowerCase() === name.trim().toLowerCase())

  return (
    <Page title="Import a design system" crumb="Import files" trail={trail} about="Claude reads your files and sorts what it finds into colours, fonts and the rest. You check it before it is saved.">
      <DropFiles types={TYPES} files={files} reading={reading} onFiles={read} found={(file) => result?.files.find((item) => item.name === file)?.holds ?? ''} />
      {empty && <Section title="Claude found no design in these files"><Nothing>There are no colours, fonts, components or rules in them. Try other files.</Nothing></Section>}
      {design && !empty && (
        <>
          {design.questions.map((question, at) => (
            <Section key={at} aria-labelledby={`question-${at}`}>
              <div className="px-5 py-[18px]">
                <Chip tone={answers[at] ? 'green' : 'amber'} dot>{answers[at] ? 'Answered' : 'Needs your answer'}</Chip>
                <h2 id={`question-${at}`} className="mt-2 text-lg font-medium wrap-anywhere">{question.question}</h2>
                <p className="mt-0.5 text-muted-foreground">Your files do not agree, so Claude asks instead of guessing.</p>
                <div role="group" aria-labelledby={`question-${at}`} className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-3">
                  {question.options.map((option) => (
                    <button key={option.value} type="button" aria-pressed={answers[at] === option.value} onClick={() => answer(at, option.value)} className={cn('flex items-center gap-3 rounded-[10px] border border-control p-2.5 text-left hover:bg-muted/40', answers[at] === option.value && 'border-foreground ring-1 ring-foreground')}>
                      <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-[8px] border text-xl" style={question.part === 'colours' ? { background: option.value } : fontStyle(option.value)}>{question.part === 'fonts' && 'Aa'}</span>
                      <span className="min-w-0"><span className={cn('block font-medium wrap-anywhere', question.part === 'colours' && 'font-mono text-[13px]')}>{option.value}</span>{option.from && <span className="block text-[13px] text-muted-foreground wrap-anywhere">From {option.from}</span>}</span>
                    </button>
                  ))}
                </div>
              </div>
            </Section>
          ))}
          <Section
            title="What Claude found"
            about={`Sorted from your ${files.length === 1 ? 'file' : `${files.length} files`}. To change it later, import newer ones.`}
            foot={
              <form className="flex w-full flex-wrap items-center gap-x-3 gap-y-2.5" onSubmit={(event) => { event.preventDefault(); save() }}>
                <Label htmlFor="name" className="text-foreground">Name</Label>
                <Input id="name" required maxLength={60} value={name} onChange={(event) => setName(event.target.value)} className="w-56 bg-background text-foreground" />
                <span role="status" className="flex-1 basis-40 sm:text-right">{open ? 'Answer the question first.' : replaces ? 'You already have one with this name. This replaces it.' : ''}</span>
                <Label htmlFor="project" className="text-foreground">Used by</Label>
                <Select value={project || NO_PROJECT} onValueChange={(next) => setProject(next === NO_PROJECT ? '' : next)}>
                  <SelectTrigger id="project" className="w-44 bg-background text-foreground"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value={NO_PROJECT}>{NO_PROJECT}</SelectItem>{here.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
                </Select>
                <Label htmlFor="side" className="text-foreground">Counts for</Label><span><SideChoice id="side" value={side} onChange={setSide} /></span>
                <Button type="submit" disabled={open || saving || reading.length > 0}>Save design system</Button>
              </form>
            }
          >
            <div className="grid gap-3 px-5 pb-5 md:grid-cols-2">
              {design.colours.length > 0 && (
                <Block icon={PaletteIcon} title="Colours" count={design.colours.length} className="md:col-span-2">
                  <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,160px),1fr))] gap-3.5">
                    {design.colours.map((colour) => <li key={colour.name} className="flex items-center gap-2.5"><span aria-hidden className={cn('size-9 shrink-0 rounded-[8px] border', !colour.value && 'border-dashed border-control')} style={{ background: colour.value || undefined }} /><span className="min-w-0"><span className="block font-medium wrap-anywhere">{colour.name}</span><span className="block font-mono text-xs text-muted-foreground">{colour.value || 'Your choice'}</span></span></li>)}
                  </ul>
                </Block>
              )}
              {design.fonts.length > 0 && (
                <Block icon={TypeIcon} title="Fonts" count={design.fonts.length}>
                  <ul className="flex flex-wrap gap-x-8 gap-y-3">{design.fonts.map((font, at) => <li key={at}><span className="block text-2xl wrap-anywhere" style={fontStyle(font.name, font.weight)}>{font.name || 'Your choice'}</span><span className="text-[13px] text-muted-foreground">{font.use}</span></li>)}</ul>
                </Block>
              )}
              {design.spacing.length + design.corners.length > 0 && (
                <Block icon={RulerIcon} title="Spacing and corners" count={design.spacing.length + design.corners.length}>
                  <div className="flex flex-wrap gap-1.5">{design.spacing.map((px) => <Chip key={px}>{px} px</Chip>)}</div>
                  {design.corners.length > 0 && <p className="mt-2.5 text-[13px] text-muted-foreground wrap-anywhere">Corners: {design.corners.map((item) => `${item.name} ${corner(item.px)}`).join(', ')}</p>}
                </Block>
              )}
              {design.components.length > 0 && (
                <Block icon={ComponentIcon} title="Components" count={design.components.length}>
                  <ul className="flex flex-col gap-3">{design.components.map((item) => <li key={item.name} className="flex flex-col gap-1.5"><span className="text-[13px] font-medium wrap-anywhere">{item.name}</span><Sample part={item} design={design} className="min-h-16 p-3" /></li>)}</ul>
                </Block>
              )}
              {design.rules.length > 0 && <Block icon={ListChecksIcon} title="Rules" count={design.rules.length}><Rules rules={design.rules} /></Block>}
              <Block icon={ScanEyeIcon} title="Accessibility" count={design.pairs.length} className="md:col-span-2"><Pairs pairs={design.pairs} /></Block>
            </div>
          </Section>
        </>
      )}
    </Page>
  )
}
