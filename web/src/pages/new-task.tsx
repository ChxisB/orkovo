import { useState } from 'react'
import { ChevronDownIcon, FolderIcon, LayersIcon, LinkIcon, PlayIcon, ShapesIcon } from 'lucide-react'
import { toast } from 'sonner'
import { AgentsAtOnce, Label, Pick, Section } from '@/components/bits'
import { Page } from '@/components/page'
import { LinkArtifacts } from '@/components/project-artifacts'
import { LEVEL } from '@/components/related'
import { PlanPicker, plansOf } from '@/components/task-extras'
import { loopTarget } from '@/components/step-flow'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { artifactsOf, go, payerOf, stepsOf, useStore, type Task, type Work } from '@/lib/api'
import { guessWork, planAgentsOf, plural, SPACE, titleOf, WORK, WORKS } from '@/lib/format'
import { drafts } from '@/lib/kept'
import { cn } from '@/lib/utils'

const NEXT: Record<string, string> = { plan: 'Writes a plan', build: 'Makes changes', review: 'Looks for bugs', security: 'Looks for ways in', test: 'Runs tests', docs: 'Updates the docs', ship: 'Asks, then ships',
  outline: 'You agree first', write: 'Writes it', 'document review': 'Checks the facts', finish: 'Asks where to save', questions: 'You agree first', research: 'Finds the answers', check: 'Opens every source', report: 'Writes the answer', 'other plan': 'You agree first', do: 'Does the work', 'other check': 'Checks the result' }
const flip = (list: string[], id: string) => (list.includes(id) ? list.filter((item) => item !== id) : [...list, id])

export default function NewTaskPage({ projectId, artifact }: { projectId?: string; artifact?: string }) {
  const { state, here, projects, send, view } = useStore()
  const [text, setText] = useState(() => drafts.get(`home ${view}`))
  const [picked, setWork] = useState<Work>()
  const work = picked ?? guessWork(text) ?? 'code'
  const [chosen, setChosen] = useState(projectId && projectId !== '-' ? projectId : '')
  const [off, setOff] = useState<string[]>([])
  const [artifacts, setArtifacts] = useState<string[]>(artifact ? [artifact] : [])
  const [plan, setPlan] = useState('')
  /** Only when the person set it. Without it the task follows its plan or project. */
  const [agents, setAgents] = useState<number>()
  const [linking, setLinking] = useState(false)
  const [busy, setBusy] = useState(false)
  const project = here.find((item) => item.id === chosen) ?? projects[0]
  if (!project) return <Page title="New task" about="Add a project first, so Orkovo knows which folder to work in." className="max-w-[720px]"><div><Button asChild><a href="#/add">Add a project</a></Button></div></Page>

  const related = state.projects.filter((other) => project.links[other.id] && project.links[other.id].level !== 'none')
  const mine = artifactsOf(state, project)
  const { claudeAi } = state.spaces[payerOf(project)]
  const steps = stepsOf(project.factory, work)
  const own = work === 'code' ? project.overrides : project.overrides.works?.[work]
  const loops = steps.filter((step) => loopTarget(steps, step))
  const planAgents = planAgentsOf(project, plan)

  async function create(start: boolean) {
    if (!text.trim() || busy) return
    setBusy(true)
    const task = await send<Task>('POST', '/tasks', {
      projectId: project.id, work, ...titleOf(text), start, group: plan, ...(agents !== undefined && { agents }),
      related: related.filter((other) => !off.includes(other.id)).map((other) => other.id),
      artifacts: mine.filter((item) => artifacts.includes(item.slug)).map(({ slug, title, url }) => ({ slug, title, url })),
    })
    setBusy(false)
    if (!task) return
    drafts.delete(`home ${view}`)
    if (!start) toast.success('Added to Up next.')
    go(start ? `/tasks/${task.id}` : '/chats')
  }

  return (
    <Page title="New task" trail={[['Chats', '/chats']]} about="Say it in your own words. It is planned first, and you get a question if something is unclear." className="max-w-[720px]">
      <Section>
        <form onSubmit={(event) => (event.preventDefault(), create(true))}>
          <div className="flex flex-col gap-5 p-5">
            <div className="flex flex-col gap-2"><Label htmlFor="nt-text">Task</Label><Textarea id="nt-text" autoFocus required value={text} onChange={(event) => setText(event.target.value)} placeholder="For example: warn me when a product has fewer than 5 left, or write our returns policy" className="min-h-28" /></div>
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap justify-between gap-3"><span className="text-[13px] font-medium">Kind of work</span><span aria-live="polite" className="text-[13px] text-muted-foreground">{picked ? 'You picked this' : 'Picked from your words'}</span></div>
              <div role="group" aria-label="Kind of work" className="grid grid-cols-4 gap-2">
                {WORKS.map((id) => {
                  const { name, about, icon: Icon } = WORK[id]
                  return <button key={id} type="button" title={about} aria-pressed={id === work} onClick={() => setWork(id)} className={cn('flex h-9 items-center justify-center gap-2 rounded-[10px] border text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50', id === work && 'border-ring bg-muted font-medium text-foreground')}><Icon aria-hidden className="size-4" />{name}</button>
                })}
              </div>
            </div>
            <div className="flex flex-wrap gap-5">
            <div className="flex flex-col gap-2 max-sm:w-full">
              <Label htmlFor="nt-project">Project</Label>
              <Select value={project.id} onValueChange={(id) => (setChosen(id), setOff([]), setArtifacts([]), setPlan(''))}>
                <SelectTrigger id="nt-project" className="w-full sm:w-72"><SelectValue /></SelectTrigger>
                <SelectContent>{here.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="flex min-w-0 flex-col gap-2">
              <Label htmlFor="nt-plan">Part of a plan</Label>
              <PlanPicker plans={plansOf(state.tasks.filter((task) => task.projectId === project.id))} value={plan} onChange={setPlan}>
                <Button id="nt-plan" type="button" variant="outline" className="max-w-72 min-w-52 justify-start font-normal"><LayersIcon /><span className="min-w-0 flex-1 truncate text-left">{plan || 'None'}</span><ChevronDownIcon className="text-muted-foreground" /></Button>
              </PlanPicker>
            </div>
            <div className="flex flex-col gap-2">
              <span aria-hidden className="text-[13px] font-medium">Agents at once</span>
              <div className="flex min-h-9 items-center"><AgentsAtOnce value={agents} follows={planAgents ?? project.factory.maxSubagents} from={planAgents === undefined ? 'project' : 'plan'} onChange={(next) => setAgents(next ?? undefined)} /></div>
            </div>
            </div>
            {related.length > 0 && (
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap justify-between gap-3"><span className="text-[13px] font-medium">Related projects this task may use</span><a href={`#/projects/${project.id}/related`} className="text-[13px] underline underline-offset-4">Change what it may do</a></div>
                <div role="group" aria-label="Related projects this task may use" className="flex flex-wrap gap-2">
                  {related.map((other) => <Pick key={other.id} on={!off.includes(other.id)} onClick={() => setOff(flip(off, other.id))}><FolderIcon />{other.name} · {LEVEL[project.links[other.id].level].toLowerCase()}</Pick>)}
                </div>
              </div>
            )}
            {(mine.length > 0 || claudeAi) && (
              <div className="flex flex-col gap-2">
                <span className="text-[13px] font-medium">Artifacts to look at</span>
                <div role="group" aria-label="Artifacts to look at" className="flex flex-wrap gap-2">
                  {mine.map((item) => <Pick key={item.slug} on={artifacts.includes(item.slug)} onClick={() => setArtifacts(flip(artifacts, item.slug))}><ShapesIcon />{item.title}</Pick>)}
                  {claudeAi && <Button type="button" variant="ghost" size="sm" onClick={() => setLinking(true)}><LinkIcon />Link an artifact</Button>}
                </div>
              </div>
            )}
            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-medium">What happens next</span>
              <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                {steps.map((step, at) => (
                  <li key={step.id} title={NEXT[`${work} ${step.id}`] ?? NEXT[step.id] ?? NEXT[step.kind] ?? step.about} className="flex items-center gap-2 wrap-anywhere">
                    {at > 0 && <span aria-hidden className="h-px w-4 bg-input" />}{step.name}
                  </li>
                ))}
              </ol>
              <p className="text-[13px] leading-5 text-muted-foreground">
                {[...Map.groupBy(loops, (step) => `the task goes back to ${loopTarget(steps, step)!.name}, for up to ${plural(step.max, 'round')}. `)].map(([then, from]) => `If ${from.map((step) => step.name).join(' or ')} finds a problem, ${then}`)}
                {own?.steps || own?.order ? `${project.name} has its own steps.` : `${project.name} follows your ${SPACE[project.space].name} settings.`}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-2 border-t bg-muted/55 px-5 py-3.5">
            <Button type="button" variant="outline" disabled={!text.trim() || busy} onClick={() => create(false)}>Add to Up next</Button>
            <Button type="submit" disabled={!text.trim() || busy}><PlayIcon />Start now</Button>
          </div>
        </form>
      </Section>
      {linking && <LinkArtifacts project={project} onClose={() => setLinking(false)} onLink={(slug, on) => setArtifacts((now) => [...now.filter((item) => item !== slug), ...(on ? [slug] : [])])} />}
    </Page>
  )
}
