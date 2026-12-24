import { useState } from 'react'
import { CheckIcon, CircleCheckIcon, FolderIcon, FolderOpenIcon, PlusIcon, SearchIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Chip, Choice, Label, Nothing, Pick, Row, Rows, Section, Tile } from '@/components/bits'
import { Page } from '@/components/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { request, useRead, useStore, type Context, type Project, type SpaceId } from '@/lib/api'
import { aiName, folderName, plural, SPACE } from '@/lib/format'

export default function AddProjectPage() {
  const { state, space: here, setSpace: goTo, tags, send } = useStore()
  // Until you choose here, it follows the side you are on.
  const [picked, setSpace] = useState<SpaceId>()
  const space = picked ?? here
  const { data: folders } = useRead<{ path: string; name: string }[]>('/folders', state.projects.length)
  const [search, setSearch] = useState('')
  const [picking, setPicking] = useState(false)
  const [typing, setTyping] = useState(false)
  const [chosen, setChosen] = useState<{ path: string; context: Context }>()
  const [mine, setMine] = useState<string[]>([])
  const [extra, setExtra] = useState<string[]>([])
  const [added, setAdded] = useState<Project>()

  const look = async (path: string) => {
    const context = await send<Context>('POST', '/folders/look', { path })
    if (context?.missing) toast.error('That folder is not there.')
    else if (context) setChosen({ path, context })
  }
  const pick = async () => {
    setPicking(true)
    try {
      const { path } = await request<{ path: string }>('POST', '/folders/pick')
      if (path) await look(path)
    } catch (error) {
      toast.error((error as Error).message)
      setTyping(true)
    }
    setPicking(false)
  }
  const start = () => { setChosen(undefined); setAdded(undefined); setMine([]) }
  const shown = folders?.filter((folder) => folder.path.toLowerCase().includes(search.trim().toLowerCase()))
  const joins = mine.map((tag) => ({ tag, names: state.projects.filter((project) => project.id !== added?.id && project.space === space && project.tags.includes(tag)).map((project) => project.name) })).filter(({ names }) => names.length)
  const { name: side, settings } = SPACE[space]
  const { ai, provider, relatedStart } = state.spaces[space]
  const and = new Intl.ListFormat('en-GB')

  return (
    <Page title="Add a project" about="Choose its folder. Orkovo reads the rest from there." top={<span />} className="max-w-[720px]">
      {chosen ? (
        <Section aria-label="Chosen folder">
          <div className="flex flex-col gap-5 p-5">
            <div className="flex items-center gap-3.5"><Tile icon={FolderIcon} /><span className="min-w-0 flex-1"><span className="block text-base font-medium wrap-anywhere">{folderName(chosen.path)}</span><span className="block font-mono text-[13px] text-muted-foreground wrap-anywhere">{chosen.path}</span></span>{!added && <Button variant="ghost" size="sm" onClick={start}>Change</Button>}</div>
            <div className="flex flex-col gap-2"><Label>Found in this folder</Label><Found context={chosen.context} /></div>
            <div className="flex flex-col gap-2">
              <Label>Work or Personal</Label>
              {added ? <p>{side}</p> : <Choice label="Work or Personal" value={space} onChange={setSpace} options={(Object.keys(SPACE) as SpaceId[]).map((id) => { const { name, icon: Icon } = SPACE[id]; return [id, <><Icon />{name}</>] })} />}
              <p className="text-[13px] text-muted-foreground">{aiName(provider)} works on it with {ai[provider].email || `the account of your ${side} settings`}, and your <a className="underline underline-offset-4" href={settings}>{side} settings</a> and standards count for it. You can change any step for this project later.</p>
            </div>
            <div className="flex flex-col gap-2">
              <Label>Tags</Label>
              <div role="group" aria-label="Tags" className="flex flex-wrap items-center gap-2">
                {[...new Set([...tags, ...extra])].map((tag) => <Pick key={tag} on={mine.includes(tag)} disabled={Boolean(added)} onClick={() => setMine(mine.includes(tag) ? mine.filter((other) => other !== tag) : [...mine, tag])}>{tag}</Pick>)}
                {!added && (
                  <form className="flex gap-1.5" onSubmit={(event) => { event.preventDefault(); const form = event.currentTarget; const tag = String(new FormData(form).get('tag')).trim(); if (tag) { setExtra([...extra, tag]); setMine([...new Set([...mine, tag])]); form.reset() } }}>
                    <Input name="tag" aria-label="New tag" placeholder="New tag" className="h-8 w-28 text-[13px]" /><Button type="submit" variant="ghost" size="icon-sm" aria-label="Add this tag"><PlusIcon /></Button>
                  </form>
                )}
              </div>
              <div role="status" className="text-[13px] text-muted-foreground">{joins.map(({ tag, names }) => <p key={tag}>{tag} makes it related to {and.format(names)}. {relatedStart === 'look' ? 'Claude may look from one to the other, but change nothing until you allow it.' : 'Claude may not look from one to the other until you allow it.'}</p>)}</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 border-t bg-muted/55 px-5 py-3.5">
            {added ? (
              <><span role="status" className="flex flex-1 items-center gap-2"><CircleCheckIcon aria-hidden className="size-4 text-tone-green-fg" />Added.</span><Button variant="outline" onClick={start}>Add another</Button><Button asChild><a href={`#/projects/${added.id}/context`}>Open project</a></Button></>
            ) : <Button onClick={async () => { const project = await send<Project>('POST', '/projects', { path: chosen.path, tags: mine, space }); setAdded(project); if (project) goTo(space) }}>Add project</Button>}
          </div>
        </Section>
      ) : (
        <>
          <button type="button" disabled={picking} onClick={pick} className="flex flex-col items-center gap-3 rounded-[14px] border border-dashed border-control bg-card px-5 py-9 text-sm hover:border-ring hover:bg-muted/40">
            <span aria-hidden className="grid size-11 place-items-center rounded-xl bg-primary text-primary-foreground">{picking ? <Spinner /> : <FolderOpenIcon className="size-[21px]" />}</span>
            <span><span className="block text-base font-medium">{picking ? 'Choose it in the window that opened' : 'Choose a folder…'}</span><span className="text-muted-foreground">Opens the folder window on your computer</span></span>
          </button>
          {typing ? (
            <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); look(String(new FormData(event.currentTarget).get('path')).trim()) }}><Input name="path" required autoFocus aria-label="Folder path" placeholder="~/code/my-project" className="min-w-0 flex-1 basis-60 font-mono" /><Button type="submit" variant="outline">Choose</Button></form>
          ) : <Button variant="link" className="h-auto self-start p-0 text-[13px] text-muted-foreground" onClick={() => setTyping(true)}>Type the folder path instead</Button>}
          <Section title="Or pick one you know" about="Folders where you already use Claude." action={<div className="relative w-full sm:w-56"><SearchIcon aria-hidden className="absolute top-2.5 left-3 size-4 text-muted-foreground" /><Input type="search" aria-label="Search folders" placeholder="Search folders" value={search} onChange={(event) => setSearch(event.target.value)} className="pl-9" /></div>}>
            {shown?.length ? (
              <Rows className="max-h-[440px] overflow-y-auto">
                {shown.map((folder) => <Row key={folder.path}><FolderIcon aria-hidden className="size-[18px] shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{folder.name}</span><span className="block truncate font-mono text-[13px] text-muted-foreground">{folder.path}</span></span><Button variant="outline" size="sm" aria-label={`Choose ${folder.name}`} onClick={() => look(folder.path)}>Choose</Button></Row>)}
              </Rows>
            ) : <Nothing>{!shown ? 'Looking for folders' : folders?.length ? 'No folder with that name.' : 'No other folders where you use Claude.'}</Nothing>}
          </Section>
        </>
      )}
    </Page>
  )
}

function Found({ context }: { context: Context }) {
  const has = (kind: string) => context.files.filter((file) => file.kind === kind).length
  const agents = has('Agent')
  const found = [has('Instructions') && 'CLAUDE.md', has('Readme') && 'README', context.git && 'Git', agents && plural(agents, 'agent'), has('Docs') && 'Docs', ...context.stack, context.sessions.length && plural(context.sessions.length, 'recent chat')].filter(Boolean)
  return found.length ? <div className="flex flex-wrap gap-1.5">{found.map((name) => <Chip key={String(name)} tone="green"><CheckIcon />{name}</Chip>)}</div> : <p className="text-[13px] text-muted-foreground">Nothing Claude can read yet. You can still add it.</p>
}
