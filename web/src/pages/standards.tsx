import { useState } from 'react'
import { CheckIcon, CircleCheckIcon, FileUpIcon, PencilIcon, PlusIcon, SearchIcon, Trash2Icon, XIcon } from 'lucide-react'
import { Chip, Label, Nothing, Section, Ticks } from '@/components/bits'
import { Confirm } from '@/components/confirm'
import { DropFiles, useReading } from '@/components/drop-files'
import { Page } from '@/components/page'
import { SettingsTabs, SideChoice, useSettings } from '@/components/settings-tabs'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useStore, type Side, type Standard } from '@/lib/api'
import { plural, SPACE } from '@/lib/format'
import { cn } from '@/lib/utils'

const TYPES = ['.md', '.html', '.txt', '.doc', '.docx']
const EVERYONE = 'All projects'
const BOTH = 'Work and Personal'
const HEAD = 'bg-muted/55 text-left text-[13px] text-muted-foreground [&_th]:px-4 [&_th]:py-2.5 [&_th]:font-medium'
const CELLS = '[&_td]:px-4 [&_td]:py-3 lined'

const kindsOf = (standards: Standard[], known: string[]) => [...new Set([...known, ...standards.map((item) => item.kind)])]

/** The rule, and under it why. In a narrow window the other columns are gone, so `more` says the same under it. */
const Rule = ({ item, more }: { item: Pick<Standard, 'rule' | 'why'>; more: string[] }) => (
  <>
    <p className="font-medium wrap-anywhere"><Ticks text={item.rule} /></p>
    {item.why && <p className="text-[13px] text-muted-foreground wrap-anywhere"><Ticks text={item.why} /></p>}
    <p className="mt-1 text-[13px] text-muted-foreground wrap-anywhere @3xl:hidden">{more.join(' · ')}</p>
  </>
)

/** Who reads a standard: every project, or only the ones with a tag. */
function ReadBy({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  const { tags } = useStore()
  return (
    <Select value={value || EVERYONE} onValueChange={(next) => onChange(next === EVERYONE ? '' : next)}>
      <SelectTrigger id={id} className="w-full min-w-40"><SelectValue /></SelectTrigger>
      <SelectContent><SelectItem value={EVERYONE}>{EVERYONE}</SelectItem>{[...new Set([...tags, value])].filter(Boolean).map((tag) => <SelectItem key={tag} value={tag}>{tag}</SelectItem>)}</SelectContent>
    </Select>
  )
}

export function StandardsPage() {
  const { state: { standardKinds }, standards } = useStore()
  const { title, trail } = useSettings()
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState('')
  const [tag, setTag] = useState('')
  const [editing, setEditing] = useState('')
  const kinds = kindsOf(standards, standardKinds).map((name) => ({ name, count: standards.filter((item) => item.kind === name).length })).filter(({ count }) => count)
  // The last one of a kind can be changed or removed while it is the filter.
  const at = kinds.some(({ name }) => name === kind) ? kind : ''
  const words = search.trim().toLowerCase()
  const shown = standards.filter((item) => (!at || item.kind === at) && (!tag || item.tags.includes(tag)) && [item.rule, item.why, item.kind, ...item.tags].join(' ').toLowerCase().includes(words))
  const close = () => setEditing('')

  return (
    <Page title={title} crumb="Standards" trail={trail} about="Rules that your projects read. Build follows them and Review checks them.">
      <SettingsTabs value="/standards">
        <Button asChild variant="outline"><a href="#/settings/standards/import"><FileUpIcon />Import files</a></Button>
        <Button onClick={() => setEditing('new')}><PlusIcon />Add a row</Button>
      </SettingsTabs>
      <Section aria-label="Standards">
        {standards.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3.5">
            <div className="flex flex-1 basis-60 flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-80"><SearchIcon aria-hidden className="absolute top-2.5 left-3 size-4 text-muted-foreground" /><Input type="search" aria-label="Search standards and tags" placeholder="Search standards and tags" value={search} onChange={(event) => setSearch(event.target.value)} className="pl-9" /></div>
              {tag && <Chip className="h-7 pr-1">{tag}<button type="button" aria-label={`Show other tags than ${tag} too`} className="grid size-5 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => setTag('')}><XIcon /></button></Chip>}
            </div>
            <div role="group" aria-label="Kind" className="flex flex-wrap gap-1">
              {[{ name: '', count: standards.length }, ...kinds].map(({ name, count }) => <Button key={name} variant={name === at ? 'default' : 'ghost'} size="sm" aria-pressed={name === at} onClick={() => setKind(name)}>{name || 'All'}<span className="text-xs tabular-nums opacity-75">{count}</span></Button>)}
            </div>
          </div>
        )}
        <div className="@container relative">
          <table className="w-full text-sm">
            <thead className={HEAD}><tr><th className="@3xl:w-[36%]">Standard</th><th className="@max-3xl:hidden">Kind</th><th className="@max-3xl:hidden">Tags</th><th className="@max-3xl:hidden">Read by</th><th className="@max-3xl:hidden">From</th><th><span className="sr-only">Change</span></th></tr></thead>
            <tbody className={CELLS}>
              {editing === 'new' && <Editor onClose={close} />}
              {shown.map((item) => item.id === editing ? <Editor key={item.id} standard={item} onClose={close} /> : (
                <tr key={item.id}>
                  <td><Rule item={item} more={[item.kind, ...item.tags, item.readBy || EVERYONE, item.space ? '' : BOTH].filter(Boolean)} /></td>
                  <td className="@max-3xl:hidden">{item.kind}</td>
                  <td className="@max-3xl:hidden"><span className="flex flex-wrap gap-1.5">{item.tags.map((name) => <button key={name} type="button" aria-label={`Show only ${name}`} aria-pressed={name === tag} onClick={() => setTag(name)}><Chip className="border-transparent bg-muted hover:border-border">{name}</Chip></button>)}</span></td>
                  <td className="@max-3xl:hidden">{item.readBy || EVERYONE}{!item.space && <span className="block text-[13px] text-muted-foreground">{BOTH}</span>}</td>
                  <td className="text-[13px] text-muted-foreground wrap-anywhere @max-3xl:hidden">{item.from || 'Added by hand'}</td>
                  <td className="text-right"><Button variant="ghost" size="icon-sm" aria-label={`Change ${item.rule}`} onClick={() => setEditing(item.id)}><PencilIcon /></Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!shown.length && editing !== 'new' && <Nothing>{standards.length ? 'No standards here. Try another kind, tag or search.' : 'No standards yet. Import the files you already have, or add a row by hand.'}</Nothing>}
      </Section>
    </Page>
  )
}

/** Adding and changing both happen in the table itself, in the place of the row. */
function Editor({ standard, onClose }: { standard?: Standard; onClose: () => void }) {
  const { state, space, send } = useStore()
  const [readBy, setReadBy] = useState(standard?.readBy ?? '')
  const [side, setSide] = useState<Side>(standard ? standard.space : space)
  const save = async (form: FormData) => {
    const text = (name: string) => String(form.get(name))
    const row = { rule: text('rule'), why: text('why'), kind: text('kind'), tags: text('tags').split(','), readBy, space: side }
    if (await (standard ? send('PATCH', `/standards/${standard.id}`, row) : send('POST', '/standards', { rows: [row] }))) onClose()
  }
  return (
    <tr>
      <td colSpan={6} className="bg-muted/40 p-0!">
        <form className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4" onKeyDown={(event) => event.key === 'Escape' && onClose()} onSubmit={(event) => { event.preventDefault(); save(new FormData(event.currentTarget)) }}>
          <div className="flex flex-col gap-1.5 sm:col-span-2"><Label htmlFor="rule">The rule</Label><Input id="rule" name="rule" required autoFocus maxLength={300} defaultValue={standard?.rule} placeholder="For example: every fix gets a test" className="bg-background" /></div>
          <div className="flex flex-col gap-1.5 sm:col-span-2"><Label htmlFor="why">Why, or how</Label><Input id="why" name="why" maxLength={1000} defaultValue={standard?.why} placeholder="Not needed, but it helps Claude" className="bg-background" /></div>
          <div className="flex flex-col gap-1.5"><Label htmlFor="kind">Kind</Label><Input id="kind" name="kind" list="kinds" maxLength={40} defaultValue={standard?.kind} placeholder="Pick one or type a new one" className="bg-background" /><datalist id="kinds">{kindsOf(state.standards, state.standardKinds).map((name) => <option key={name} value={name} />)}</datalist></div>
          <div className="flex flex-col gap-1.5"><Label htmlFor="row-tags">Tags</Label><Input id="row-tags" name="tags" defaultValue={standard?.tags.join(', ')} placeholder="With commas in between" className="bg-background" /></div>
          <div className="flex flex-col gap-1.5"><Label htmlFor="read-by">Read by</Label><ReadBy id="read-by" value={readBy} onChange={setReadBy} /></div>
          <div className="flex flex-col gap-1.5"><Label htmlFor="side">Counts for</Label><SideChoice id="side" value={side} onChange={setSide} /></div>
          <div className="flex flex-wrap items-end gap-2">
            <Button type="submit"><CheckIcon />Save</Button><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            {standard && <Confirm title="Remove this standard?" text={`“${standard.rule}” goes away for every project${standard.space ? '' : ', in Work and in Personal'}.`} yes="Remove" onYes={() => send('DELETE', `/standards/${standard.id}`)}><Button type="button" variant="ghost" size="icon" aria-label="Remove this standard"><Trash2Icon /></Button></Confirm>}
          </div>
        </form>
      </td>
    </tr>
  )
}

type Row = Omit<Standard, 'id'> & { sure: boolean; have: boolean; on: boolean }

export function ImportStandardsPage() {
  const { state, space, send } = useStore()
  const { trail } = useSettings()
  const [side, setSide] = useState<Side>(space)
  const [rows, setRows] = useState<Row[]>()
  const [readBy, setReadBy] = useState('')
  const [added, setAdded] = useState(0)
  const { files, reading, read } = useReading<{ rows: Omit<Row, 'on'>[] }>('/standards/read', (found, names) =>
    // A file that is read again replaces its own rows. What was chosen in the other files stays.
    setRows((before = []) => [...before.filter((row) => !names.includes(row.from)), ...found.rows.map((row) => ({ ...row, on: !row.have }))]))
  const change = (row: Row, next: Partial<Row>) => setRows(rows?.map((item) => (item === row ? { ...item, ...next } : item)))
  const chosen = rows?.filter((row) => row.on) ?? []
  const add = async () => {
    const answer = await send<{ added: number }>('POST', '/standards', { rows: chosen.map((row) => ({ ...row, readBy, space: side })) })
    if (answer) setAdded(answer.added)
  }

  return (
    <Page title="Import standards" crumb="Import files" trail={[...trail, ['Standards', '/settings/standards']]} about="Claude reads your files, splits them into rows and tags each one. Nothing is added until you say so.">
      {added > 0 ? (
        <Section>
          <div role="status" className="flex flex-wrap items-center gap-3 px-5 py-4">
            <CircleCheckIcon aria-hidden className="size-5 text-tone-green-fg" />
            <p className="flex-1 basis-60"><span className="font-medium">{plural(added, 'standard')} added.</span> {readBy ? `${side ? SPACE[side].name : 'Work and Personal'} projects with the tag ${readBy}` : `All ${side || 'work and personal'} projects`} can read {added === 1 ? 'it' : 'them'} now.</p>
            <Button asChild><a href="#/settings/standards">See standards</a></Button>
          </div>
        </Section>
      ) : (
        <>
          <DropFiles types={TYPES} files={files} reading={reading} onFiles={read} found={(name) => `${rows?.filter((row) => row.from === name).length ?? 0} found`} />
          {rows && (
            <Section
              title={rows.length ? `Claude found ${plural(rows.length, 'standard')}` : 'Claude found no standards'}
              about={rows.length ? 'Untick what you do not want. Change the kind if Claude got it wrong.' : 'There are no rules in these files. Try other files, or add a row by hand.'}
              foot={rows.length > 0 && (
                <>
                  <span role="status" className="flex-1 basis-32">{chosen.length} of {rows.length} chosen</span>
                  <Label htmlFor="read-by" className="text-foreground">Read by</Label><span className="text-foreground"><ReadBy id="read-by" value={readBy} onChange={setReadBy} /></span>
                  <Label htmlFor="side" className="text-foreground">Counts for</Label><span><SideChoice id="side" value={side} onChange={setSide} /></span>
                  <Button disabled={!chosen.length || reading.length > 0} onClick={add}>{chosen.length ? `Add ${plural(chosen.length, 'standard')}` : 'Choose at least one'}</Button>
                </>
              )}
            >
              {rows.length > 0 && (
                <div className="@container relative border-t">
                  <table className="w-full text-sm">
                    <thead className={cn(HEAD, '@max-3xl:hidden')}><tr><th className="w-14">Add</th><th className="w-[42%]">Standard</th><th>Kind</th><th>Tags</th><th>From</th></tr></thead>
                    <tbody className={CELLS}>
                      {rows.map((row, at) => (
                        <tr key={at} className="@max-3xl:grid @max-3xl:grid-cols-[auto_1fr]">
                          <td><Checkbox aria-label={`Add ${row.rule}`} checked={row.on} onCheckedChange={(on) => change(row, { on: on === true })} /></td>
                          <td className="@max-3xl:pl-0!"><Rule item={row} more={[...row.tags, row.from]} />{row.have && <Chip className="mt-1.5 border-transparent bg-muted">You already have this one</Chip>}</td>
                          <td className="@max-3xl:col-start-2 @max-3xl:pt-0! @max-3xl:pl-0!">
                            <Select value={row.kind} onValueChange={(kind) => change(row, { kind, sure: true })}>
                              <SelectTrigger aria-label={`Kind of ${row.rule}`} className="w-40"><SelectValue /></SelectTrigger>
                              <SelectContent>{[...new Set([...kindsOf(state.standards, state.standardKinds), row.kind])].map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent>
                            </Select>
                            {!row.sure && <Chip tone="amber" className="mt-1.5">Claude is not sure</Chip>}
                          </td>
                          <td className="@max-3xl:hidden"><span className="flex flex-wrap gap-1.5">{row.tags.map((name) => <Chip key={name} className="border-transparent bg-muted">{name}</Chip>)}</span></td>
                          <td className="text-[13px] text-muted-foreground wrap-anywhere @max-3xl:hidden">{row.from}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Section>
          )}
        </>
      )}
    </Page>
  )
}
