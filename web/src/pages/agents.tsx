import { useRef, useState } from 'react'
import { ImageUpIcon, PlusIcon, Trash2Icon, XIcon } from 'lucide-react'
import { toast } from 'sonner'
import { AgentFace } from '@/components/agent-face'
import { Label, Nothing, Row, Rows, Section } from '@/components/bits'
import { Confirm } from '@/components/confirm'
import { DropFiles, MOST_BYTES, toBase64 } from '@/components/drop-files'
import { Page } from '@/components/page'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { Sort, useViewer } from '@/components/viewer'
import { stepsOf, useRead, useStore, type Agent, type Factory, type Project } from '@/lib/api'
import { plural, WORK, WORKS } from '@/lib/format'
import { cn } from '@/lib/utils'
import { written } from '@/lib/written'

const and = new Intl.ListFormat('en-GB')

/** The steps that name this agent: those of the side, and those that a project has for itself. */
function usedBy(id: string, factory: Factory, projects: Project[]) {
  const named = (of: Factory, project?: string) => WORKS.flatMap((work) => stepsOf(of, work).filter((step) => step.who === id).map((step) => {
    // Code and the side go without saying.
    const where = [work !== 'code' && WORK[work].name, project].filter(Boolean).join(', ')
    return { key: `${work} ${step.id}`, name: where ? `${step.name} (${where})` : step.name }
  }))
  const side = named(factory)
  const own = projects.flatMap((project) => named(project.factory, project.name).filter(({ key }) => !side.some((item) => item.key === key)))
  return [...side, ...own].map(({ name }) => name)
}

export default function AgentsPage() {
  const { state, space, agents, projects, send } = useStore()
  /** The one that is being changed, or 'new'. */
  const [open, setOpen] = useState('')

  return (
    <Page title="Agents" about={`Agents of your own for your ${space} projects, with their own knowledge and skills. Give one to a step in your factory.`} className="max-w-[860px]" actions={<Button variant="outline" size="sm" onClick={() => setOpen('new')}><PlusIcon />New agent</Button>}>
      {open === 'new' && <Section title="New agent"><AgentForm onClose={() => setOpen('')} /></Section>}
      {(agents.length > 0 || open !== 'new') && (
        <Section aria-label="Your agents">
          {agents.length ? (
            <Rows>
              {agents.map((agent) => {
                const used = usedBy(agent.id, state.spaces[space].factory, projects)
                const isOpen = open === agent.id
                return (
                  <div key={agent.id}>
                    <Row className="flex-wrap">
                      <AgentFace agent={agent} big />
                      <div className="min-w-0 flex-1 basis-48">
                        <h3 className="font-medium wrap-anywhere">{agent.name}</h3>
                        {agent.role && <p className="line-clamp-2 text-[13px] wrap-anywhere text-muted-foreground">{agent.role}</p>}
                        <p className="text-[13px] wrap-anywhere text-muted-foreground">{plural(agent.skills.length, 'skill')} · {used.length ? `Used in ${and.format(used)}` : 'No step uses it'}</p>
                      </div>
                      <span className="ml-auto flex items-center gap-1.5">
                        <Confirm
                          title={`Remove ${agent.name}?`} yes="Remove" onYes={() => send('DELETE', `/agents/${agent.id}`)}
                          text={used.length ? `${and.format(used)} ${used.length > 1 ? 'use it. They go' : 'uses it. It goes'} back to the default AI, or the AI chosen for the step.` : 'No step uses it. What you told it goes with it.'}
                        >
                          <Button variant="ghost" size="icon-sm" aria-label={`Remove ${agent.name}`} title="Remove" className="text-muted-foreground"><Trash2Icon /></Button>
                        </Confirm>
                        <Button variant="ghost" size="sm" aria-expanded={isOpen} aria-label={`${isOpen ? 'Close' : 'Change'} ${agent.name}`} onClick={() => setOpen(isOpen ? '' : agent.id)}>{isOpen ? 'Close' : 'Change'}</Button>
                      </span>
                    </Row>
                    {isOpen && <AgentForm agent={agent} onClose={() => setOpen('')} />}
                  </div>
                )
              })}
            </Rows>
          ) : <Nothing>No agents yet. Agents are an extra: Claude, or the AI you chose, does everything without them. Press New agent to make one.</Nothing>}
        </Section>
      )}
    </Page>
  )
}

// The list of added files under what an agent knows, as server/transcript.mjs writes it. Adding more gives a second one.
const ADDED = 'Files I added, read them:'
function partsOf(knows: string) {
  const [text, ...lists] = knows.split(new RegExp(`(?:^|\\n\\n)${ADDED}\\n`))
  return { text, paths: lists.join('\n').split('\n').map((line) => line.replace(/^- /, '')).filter(Boolean) }
}
const knowsOf = (text: string, paths: string[]) => (paths.length ? `${text.trim()}\n\n${ADDED}\n${paths.map((path) => `- ${path}`).join('\n')}`.trim() : text.trim())
/** An added file as it can be shown: its name, and the address to see it at. */
function addedFile(path: string) {
  const { pictures, documents, files } = written(knowsOf('', [path]))
  if (pictures) return { ...pictures[0], picture: true }
  return { ...(documents?.[0] ?? { name: files?.[0] ?? path, src: '' }), picture: false }
}

const TYPES = ['.md', '.txt', '.pdf', '.csv', '.json', '.png', '.jpg']
const MOST_FILES = 10 // at a time, as the server keeps no more
const MOST_SKILLS = 20

// The server takes a picture of 28,000 letters as a data address at most: about 20 KB.
const MOST_PICTURE = 28_000
/** The middle of a picture, made small enough to keep with the agent. */
async function shrink(file: File) {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error(`${file.name} is not a picture that can be read.`)
  })
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 96
  const draw = canvas.getContext('2d')!
  const side = Math.min(image.width, image.height)
  draw.imageSmoothingQuality = 'high'
  draw.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 96, 96)
  // Safari can't make a WebP and gives a PNG instead. That one is kept when it is small enough.
  for (const quality of [0.9, 0.6]) {
    const data = canvas.toDataURL('image/webp', quality)
    if (data.length <= MOST_PICTURE) return data
  }
  // A JPEG can't be see-through, so white goes behind it.
  draw.globalCompositeOperation = 'destination-over'
  draw.fillStyle = 'white'
  draw.fillRect(0, 0, 96, 96)
  return canvas.toDataURL('image/jpeg', 0.8)
}

const faceName = (face: string) => {
  const [shape, colour] = face.split('-')
  return `${colour[0].toUpperCase()}${colour.slice(1)} ${shape}`
}

function AgentForm({ agent, onClose }: { agent?: Agent; onClose: () => void }) {
  const { state, space, agents, send } = useStore()
  const faces = state.options.faces ?? []
  const [before] = useState(() => partsOf(agent?.knows ?? ''))
  const [kept, setKept] = useState(before.paths)
  const [added, setAdded] = useState<File[]>([])
  const [chosen, setChosen] = useState(agent?.skills ?? [])
  // A new one gets a face that nobody has yet.
  const [face, setFace] = useState(() => agent?.face ?? faces.find((id) => !agents.some((other) => other.face === id)) ?? faces[0] ?? '')
  const [picture, setPicture] = useState(agent?.picture ?? '')
  const [busy, setBusy] = useState(false)
  const own = useRef<HTMLInputElement>(null)
  const skills = useRead<{ skills: { name: string; about: string }[] }>(`/spaces/${space}/skills`)
  const { onClick, viewer } = useViewer(async () => kept.map(addedFile).filter((file) => file.picture))
  const id = agent?.id ?? 'new'

  const add = (files: File[]) => {
    const all = [...added.filter((file) => !files.some(({ name }) => name === file.name)), ...files]
    if (all.length > MOST_FILES) return toast.error(`Add at most ${MOST_FILES} files at a time.`)
    if (all.reduce((sum, { size }) => sum + size, 0) > MOST_BYTES) return toast.error('These files are too big together. Choose less than 10 MB.')
    setAdded(all)
  }
  // One that is chosen and no longer there stays listed, so that it can be taken away.
  const gone = skills.data ? chosen.filter((name) => !skills.data!.skills.some((skill) => skill.name === name)) : []
  const listed = [...gone.map((name) => ({ name, about: 'Not found any more' })), ...(skills.data?.skills ?? [])]

  return (
    <form
      className="flex flex-col gap-4 border-t p-5"
      onSubmit={async (event) => {
        event.preventDefault()
        const form = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
        setBusy(true)
        try {
          const files = await Promise.all(added.map(async (file) => ({ name: file.name, data: await toBase64(file) })))
          const body = { name: form.name, role: form.role, how: form.how, knows: knowsOf(form.knows, kept), ...(files.length && { files }), skills: chosen, face, picture }
          if (await send(agent ? 'PATCH' : 'POST', agent ? `/agents/${agent.id}` : '/agents', agent ? body : { space, ...body })) return onClose()
        } catch (error) {
          toast.error((error as Error).message)
        }
        setBusy(false)
      }}
    >
      <div className="flex flex-wrap gap-3">
        <div className="flex min-w-0 flex-[1_1_180px] flex-col gap-1.5"><Label htmlFor={`${id}name`}>Name</Label><Input id={`${id}name`} name="name" required autoFocus maxLength={60} defaultValue={agent?.name} placeholder="For example: Tester" /></div>
        <div className="flex min-w-0 flex-[2_1_260px] flex-col gap-1.5"><Label htmlFor={`${id}role`}>What it is good at</Label><Input id={`${id}role`} name="role" maxLength={200} defaultValue={agent?.role} placeholder="The plan reads this when it chooses who does what" /></div>
      </div>
      <div className="flex flex-col gap-1.5"><Label htmlFor={`${id}how`}>How it works</Label><Textarea id={`${id}how`} name="how" maxLength={10_000} rows={3} defaultValue={agent?.how} placeholder="For example: writes a test that fails first, then makes it pass" className="max-h-60" /></div>
      {/* A click on an added file opens it here. */}
      <div className="flex flex-col gap-1.5" onClick={onClick}>
        <Label htmlFor={`${id}knows`}>What it should know</Label>
        {/* Room is left for the names of the added files. */}
        <Textarea id={`${id}knows`} name="knows" maxLength={45_000} rows={3} defaultValue={before.text} placeholder="Facts, rules and words of your project that it should not have to find out" className="max-h-60" />
        <DropFiles types={TYPES} files={[]} reading={[]} found={() => ''} onFiles={add} />
        {kept.length + added.length > 0 && (
          <ul aria-label="Added files" className="lined rounded-xl border">
            {kept.map((path) => {
              const { name, src, picture } = addedFile(path)
              return (
                <li key={path} className="flex items-center gap-3 py-1.5 pr-2 pl-3">
                  <Sort name={name} />
                  {src ? <button type="button" {...{ [picture ? 'data-picture' : 'data-document']: src }} data-name={name} className="min-w-0 rounded text-left font-mono text-[13px] wrap-anywhere underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">{name}</button> : <span className="min-w-0 font-mono text-[13px] wrap-anywhere">{name}</span>}
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={`Take ${name} away`} className="ml-auto text-muted-foreground" onClick={() => setKept(kept.filter((other) => other !== path))}><XIcon /></Button>
                </li>
              )
            })}
            {added.map((file) => (
              <li key={`new ${file.name}`} className="flex items-center gap-3 py-1.5 pr-2 pl-3">
                <Sort name={file.name} />
                <span className="min-w-0 font-mono text-[13px] wrap-anywhere">{file.name}</span>
                <span className="ml-auto shrink-0 text-[13px] text-muted-foreground">Added when you save</span>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Take ${file.name} away`} className="text-muted-foreground" onClick={() => setAdded(added.filter((other) => other !== file))}><XIcon /></Button>
              </li>
            ))}
          </ul>
        )}
        {viewer}
      </div>
      <fieldset className="flex min-w-0 flex-col gap-1.5">
        <legend className="mb-1.5 text-[13px] font-medium">Skills{chosen.length > 0 && <span className="font-normal text-muted-foreground"> · {chosen.length} chosen</span>}</legend>
        {!skills.data ? (
          <p role="status" className="flex items-center gap-2 text-[13px] text-muted-foreground">{skills.error || <><Spinner />Looking for skills</>}</p>
        ) : listed.length ? (
          <div className="lined max-h-56 overflow-y-auto rounded-xl border [scrollbar-width:thin]">
            {listed.map(({ name, about }) => (
              <label key={name} className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted has-disabled:cursor-default has-disabled:hover:bg-transparent">
                <Checkbox checked={chosen.includes(name)} disabled={!chosen.includes(name) && chosen.length >= MOST_SKILLS} onCheckedChange={(on) => setChosen(on ? [...chosen, name] : chosen.filter((other) => other !== name))} />
                <span className="min-w-0"><span className="block font-medium wrap-anywhere">{name}</span>{about && <span className="line-clamp-1 text-[13px] wrap-anywhere text-muted-foreground">{about}</span>}</span>
              </label>
            ))}
          </div>
        ) : <p className="text-[13px] text-muted-foreground">No skills found, in your Claude Code folder or in your {space} projects.</p>}
        {chosen.length >= MOST_SKILLS && <p className="text-[13px] text-muted-foreground">An agent can have {MOST_SKILLS} skills at most.</p>}
      </fieldset>
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="mb-1.5 text-[13px] font-medium">Face</legend>
        <div className="grid w-fit grid-cols-6 gap-1 md:grid-cols-12">
          {faces.map((item) => {
            const on = !picture && item === face
            return <button key={item} type="button" aria-pressed={on} aria-label={faceName(item)} title={faceName(item)} onClick={() => (setFace(item), setPicture(''))} className={cn('rounded-lg border border-transparent p-1 outline-none hover:border-control focus-visible:ring-3 focus-visible:ring-ring/50', on && 'border-foreground bg-muted hover:border-foreground')}><AgentFace agent={{ face: item }} big /></button>
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {picture && <AgentFace agent={{ picture }} big />}
          <Button type="button" variant="outline" size="sm" onClick={() => own.current?.click()}><ImageUpIcon />{picture ? 'Choose another picture' : 'Use your own picture'}</Button>
          {picture && <Button type="button" variant="ghost" size="sm" onClick={() => setPicture('')}>Use a face instead</Button>}
          <input
            ref={own} type="file" accept="image/png,image/jpeg,image/webp,image/gif" aria-label="Your own picture" className="hidden"
            onChange={(event) => {
              const [file] = event.target.files ?? []
              event.target.value = ''
              if (file) shrink(file).then(setPicture, (error: Error) => toast.error(error.message))
            }}
          />
        </div>
      </fieldset>
      <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy}>{busy && <Spinner />}Save</Button></div>
    </form>
  )
}
