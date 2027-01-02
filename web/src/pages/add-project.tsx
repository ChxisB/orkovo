import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { CheckIcon, CircleCheckIcon, LayersIcon, PlusIcon, SearchIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Chip, Choice, Label, Nothing, Pick, Row, Rows, Section } from '@/components/bits'
import { FolderPick } from '@/components/folder-pick'
import { Page } from '@/components/page'
import { ConfirmShare } from '@/components/sides'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { go, otherSide, payerOf, request, SIDES, useRead, useStore, viewsOf, type Context, type Project, type SpaceId, type View } from '@/lib/api'
import { aiName, folderName, plural, SPACE } from '@/lib/format'

export default function AddProjectPage() {
  const { state, view, space: here, setView, tags, send } = useStore()
  // Until you choose here, it follows the view you are in.
  const [picked, setPicked] = useState<View>()
  const where = picked ?? view
  const both = where === 'both'
  /** With Both: whose settings it follows. */
  const [from, setFrom] = useState<SpaceId>()
  const { data: folders } = useRead<{ path: string; name: string }[]>('/folders', state.projects.length)
  const [search, setSearch] = useState('')
  const [chosen, setChosen] = useState<{ path: string; context: Context }>()
  const [mine, setMine] = useState<string[]>([])
  const [extra, setExtra] = useState<string[]>([])
  const [added, setAdded] = useState<Project>()
  const [source, setSource] = useState<'folder' | 'clone'>('folder')

  const look = async (path: string) => {
    const context = await send<Context>('POST', '/folders/look', { path })
    if (context?.missing) toast.error('That folder is not there.')
    else if (context) setChosen({ path, context })
  }
  const start = () => { setChosen(undefined); setAdded(undefined); setMine([]) }
  const shown = folders?.filter((folder) => folder.path.toLowerCase().includes(search.trim().toLowerCase()))
  // A folder that is a project already keeps its settings where they are.
  const there = chosen && state.projects.find((project) => project.path === chosen.path)
  const space = added?.space ?? (where === 'both' ? (there?.space ?? from ?? here) : where)
  const joins = mine.map((tag) => ({ tag, names: state.projects.filter((project) => project.id !== (added ?? there)?.id && project.space === space && project.tags.includes(tag)).map((project) => project.name) })).filter(({ names }) => names.length)
  const { name: side, settings } = SPACE[space]
  const { provider, relatedStart } = state.spaces[space]
  // Claude of a folder on both sides is that of whoever pays, which starts as the side of the settings.
  const pays = added ? payerOf(added) : there ? payerOf(there) : space
  const account = provider === 'opencode' ? `the models of your ${side} settings` // which needs no account
    : state.spaces[provider === 'claude' ? pays : space].ai[provider].email || `the account of your ${SPACE[provider === 'claude' ? pays : space].name} settings`
  const and = new Intl.ListFormat('en-GB')
  // Projects that are not here, so that they can be added to this side too.
  const rest = state.projects.filter((project) => !project.both && !viewsOf(project).includes(view))

  return (
    <Page title="Add a project" about="Use a folder you already have, or clone one from Git." className="max-w-[720px]">
      {chosen ? (
        <Section aria-label="Chosen folder">
          <div className="flex flex-col gap-5 p-5">
            <div className="flex items-center gap-3.5"><span className="min-w-0 flex-1"><span className="block text-base font-medium wrap-anywhere">{folderName(chosen.path)}</span><span className="block font-mono text-[13px] text-muted-foreground wrap-anywhere">{chosen.path}</span></span>{!added && <Button variant="ghost" size="sm" onClick={start}>Change</Button>}</div>
            <div className="flex flex-col gap-2"><Label>Found in this folder</Label><Found context={chosen.context} /></div>
            <div className="flex flex-col gap-2">
              <Label>Work, Personal or Both</Label>
              {added ? <p>{added.both ? 'Both' : side}</p> : <Choice label="Work, Personal or Both" value={where} onChange={setPicked} options={[...SIDES.map((id): [View, ReactNode] => { const { name, icon: Icon } = SPACE[id]; return [id, <><Icon />{name}</>] }), ['both', <><LayersIcon />Both</>]]} />}
              {both && (
                <div className="mt-1 flex flex-col gap-2">
                  <Label>Settings from</Label>
                  {added || there ? <p>{side}</p> : <Choice label="Settings from" value={space} onChange={setFrom} options={SIDES.map((id) => [id, SPACE[id].name])} />}
                </div>
              )}
              <p className="text-[13px] text-muted-foreground">{both && 'It shows in Work, Personal and Combined. '}{aiName(provider)} works on it with {account}, and your <a className="underline underline-offset-4" href={settings}>{side} settings</a> and standards count for it. {both ? 'Its chats, and what Claude remembers about it, can go to both Claude accounts. In its settings you can choose the other Claude plan.' : 'You can change any step for this project later.'}</p>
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
              <div role="status" className="text-[13px] text-muted-foreground">{joins.map(({ tag, names }) => <p key={tag}>{tag} makes it related to {and.format(names)}. {relatedStart === 'look' ? 'The AI may look from one to the other, but change nothing until you allow it.' : 'The AI may not look from one to the other until you allow it.'}</p>)}</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 border-t bg-muted/55 px-5 py-3.5">
            {added ? (
              <><span role="status" className="flex flex-1 items-center gap-2"><CircleCheckIcon aria-hidden className="size-4 text-tone-green-fg" />Added.</span><Button variant="outline" onClick={start}>Add another</Button><Button asChild><a href={`#/projects/${added.id}/context`}>Open project</a></Button></>
            ) : <Button onClick={async () => { const project = await send<Project>('POST', '/projects', { path: chosen.path, tags: mine, space, ...(both && { both }) }); setAdded(project); if (project) setView(where) }}>Add project</Button>}
          </div>
        </Section>
      ) : (
        <>
          <Choice label="Where the project is" value={source} onChange={setSource} options={[['folder', 'From a folder'], ['clone', 'Clone from Git']]} />
          {/* Hidden and not removed, so that what was typed stays, and so does a clone that runs. */}
          <div hidden={source !== 'clone'}><Clone onDone={look} /></div>
          {source === 'folder' && (<>
            <FolderPick text="Choose a folder…" onPick={look} />
            <Section title="Or pick one you know" about="Folders where you already use Claude." action={<div className="relative w-56"><SearchIcon aria-hidden className="absolute top-2 left-3 size-4 text-muted-foreground" /><Input type="search" aria-label="Search folders" placeholder="Search folders" value={search} onChange={(event) => setSearch(event.target.value)} className="h-8 pl-9 text-[13px]" /></div>}>
              {shown?.length ? (
                <Rows className="max-h-[440px] overflow-y-auto">
                  {shown.map((folder) => <Row key={folder.path} className="py-2.5"><span className="min-w-0 flex-1"><span className="block truncate font-medium">{folder.name}</span><span className="block truncate font-mono text-xs text-muted-foreground">{folder.path}</span></span><Button variant="ghost" size="sm" aria-label={`Choose ${folder.name}`} onClick={() => look(folder.path)}>Choose</Button></Row>)}
                </Rows>
              ) : <Nothing>{!shown ? 'Looking for folders' : folders?.length ? 'No folder with that name.' : 'No other folders where you use Claude.'}</Nothing>}
            </Section>
            {rest.length > 0 && (
              <Section title={view === 'both' ? 'On one side only' : `Projects on ${SPACE[otherSide(view)].name}`} about="Use one of these on both sides.">
                <Rows className="max-h-[320px] overflow-y-auto">
                  {rest.map((project) => (
                    <Row key={project.id} className="py-2.5">
                      <span className="min-w-0 flex-1"><span className="block truncate font-medium">{project.name}</span><span className="block truncate font-mono text-xs text-muted-foreground">{project.path}</span></span>
                      <ConfirmShare name={project.name} onYes={async () => { if (await send('PATCH', `/projects/${project.id}`, { both: true })) go(`/projects/${project.id}`) }}><Button variant="ghost" size="sm" aria-label={`Use ${project.name} on both sides`}>Use on both sides</Button></ConfirmShare>
                    </Row>
                  ))}
                </Rows>
              </Section>
            )}
          </>)}
        </>
      )}
    </Page>
  )
}

/** Clones a repository into a new folder, which is then chosen like any other. */
function Clone({ onDone }: { onDone: (path: string) => Promise<unknown> }) {
  const { projects, send } = useStore()
  const [address, setAddress] = useState('')
  // Beside the last project, where the next one likely goes too.
  const [parent, setParent] = useState(() => projects.at(-1)?.path.replace(/[\\/][^\\/]*$/, '') ?? '')
  const [cloning, setCloning] = useState(false)
  const [problem, setProblem] = useState('')
  const field = useRef<HTMLInputElement>(null)
  // The field is off while it clones, so the keyboard only gets it back now.
  useEffect(() => { if (problem) field.current?.focus() }, [problem])
  const name = address.trim().replace(/\/+$/, '').split(/[/:]/).at(-1)!.replace(/\.git$/, '')
  const base = parent.trim()
  const target = base && `${base.replace(/[\\/]+$/, '')}${base.includes('\\') ? '\\' : '/'}${name}`
  const choose = async () => {
    const picked = await send<{ path: string }>('POST', '/folders/pick')
    if (picked?.path) { setParent(picked.path); setProblem('') }
  }
  const clone = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    setCloning(true)
    setProblem('')
    try {
      const { path } = await request<{ path: string }>('POST', '/folders/clone', { address, path: target })
      // Not when another folder was chosen or the page was left in the meantime.
      if (form.isConnected) await onDone(path)
    } catch (error) {
      setProblem((error as Error).message)
    }
    setCloning(false)
  }
  const plain = { autoComplete: 'off', autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false, className: 'font-mono' }
  return (
    <Section aria-label="Clone from Git">
      <form onSubmit={clone}>
        <fieldset disabled={cloning} className="min-w-0">
          <div className="flex flex-col gap-5 p-5">
            <div className="flex flex-col gap-2">
              <Label htmlFor="clone-address">Repository address</Label>
              <Input {...plain} ref={field} id="clone-address" value={address} onChange={(event) => { setAddress(event.target.value); setProblem('') }} placeholder="https://github.com/name/project.git" aria-invalid={Boolean(problem)} aria-describedby={problem ? 'clone-problem' : undefined} />
              {problem && <p id="clone-problem" role="alert" className="text-[13px] text-tone-red-fg wrap-anywhere">{problem}</p>}
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="clone-parent">Clone into</Label>
              <div className="flex flex-wrap items-center gap-2">
                <Input {...plain} id="clone-parent" required value={parent} onChange={(event) => { setParent(event.target.value); setProblem('') }} className="min-w-0 flex-1 basis-60 font-mono" />
                <Button type="button" variant="outline" onClick={choose}>Choose a folder…</Button>
              </div>
              {base && <p className="text-[13px] text-muted-foreground">Makes a new folder: <span className="font-mono wrap-anywhere">{name ? target : `${target}…`}</span></p>}
            </div>
            <p className="text-[13px] text-muted-foreground">Uses the Git sign-in already on this computer. Orkovo does not ask for your password.</p>
          </div>
          <div className="flex items-center justify-end gap-3 border-t bg-muted/55 px-5 py-3.5">
            <span role="status" className="flex flex-1 items-center gap-2 text-[13px] text-muted-foreground">{cloning && <><Spinner aria-hidden />Cloning… this can take a minute for a large project.</>}</span>
            <Button type="submit">Clone</Button>
          </div>
        </fieldset>
      </form>
    </Section>
  )
}

function Found({ context }: { context: Context }) {
  const has = (kind: string) => context.files.filter((file) => file.kind === kind).length
  const agents = has('Agent')
  const found = [has('Instructions') && 'CLAUDE.md', has('Readme') && 'README', context.git && 'Git', agents && plural(agents, 'agent'), has('Docs') && 'Docs', ...context.stack, context.sessions.length && plural(context.sessions.length, 'recent chat')].filter(Boolean)
  return found.length ? <div className="flex flex-wrap gap-1.5">{found.map((name) => <Chip key={String(name)} tone="green"><CheckIcon />{name}</Chip>)}</div> : <p className="text-[13px] text-muted-foreground">Nothing the AI can read yet. You can still add it.</p>
}
