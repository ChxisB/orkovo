import { useState } from 'react'
import { ArrowLeftIcon, ArrowRightIcon, FolderIcon, PlusIcon, SettingsIcon, TagIcon, XIcon } from 'lucide-react'
import { Choice, Label, Nothing, Section, Tile } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import { useStore, type Level, type Link, type Project } from '@/lib/api'
import { SPACE } from '@/lib/format'
import { cn } from '@/lib/utils'

export const LEVEL: Record<Level, string> = { none: 'No access', look: 'Look only', change: 'Look and change' }
const list = new Intl.ListFormat('en-GB')
const says = (from: string, to: string, level: Level) => `Working on ${from}, the AI ${{ none: 'cannot see', look: 'can only read', change: 'can read and change' }[level]} ${to}.`

export function RelatedProjects({ project }: { project: Project }) {
  const { state, send } = useStore()
  const [open, setOpen] = useState('')
  const others = state.projects.filter((other) => other.id !== project.id)
  const related = others.filter((other) => project.links[other.id])
  const rest = others.filter((other) => !project.links[other.id])
  const change = (from: Project, to: Project, link: Partial<Link>) => send('PATCH', `/projects/${from.id}/links/${to.id}`, link)

  return (
    <>
      <Section title="Related projects" about="The arrows show which project the AI may go into, and what it may do there. Press a cog to change it." className="@container">
        {related.length > 0 ? (
          <div className="tree">
            <div className="tree-box tree-root">
              <Tile icon={FolderIcon} />
              <span className="min-w-0"><span className="block truncate font-medium" title={project.name}>{project.name}</span><span className="block text-xs text-muted-foreground">This project</span></span>
            </div>
            <span className="stem" />
            <ul className="twigs">
              {related.map((other, at) => {
                const out = project.links[other.id], back = other.links[project.id] ?? { level: 'none', ask: true, hand: out.hand, tags: out.tags }
                return (
                  <li key={other.id} className={cn('twig', related.length === 1 ? 'tw-only' : !at ? 'tw-first' : at === related.length - 1 ? 'tw-last' : 'tw-mid')}>
                    <Wire link={back} to={project.name} back />
                    <Popover open={open === other.id} onOpenChange={(next) => setOpen(next ? other.id : '')}>
                      <PopoverTrigger className="cog" aria-label={`Change what the AI may do between ${project.name} and ${other.name}`}><SettingsIcon className="size-[17px]" /></PopoverTrigger>
                      <PopoverContent className="w-[430px] max-w-[calc(100vw-2rem)] gap-0 p-0" aria-label={`${project.name} and ${other.name}`}>
                        <div className="flex items-center justify-between gap-3 py-3 pr-2.5 pl-[18px]">
                          <h3 className="text-[15px] font-medium wrap-anywhere">{project.name} and {other.name}</h3>
                          <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={() => setOpen('')}><XIcon /></Button>
                        </div>
                        <Way from={project} to={other} link={out} onChange={(link) => change(project, other, link)} />
                        <Way from={other} to={project} link={back} onChange={(link) => change(other, project, link)} />
                        <div className="flex items-center justify-between gap-3 border-t bg-muted/55 py-2.5 pr-3 pl-[18px]">
                          {out.tags.length ? <span className="text-[13px] text-muted-foreground">Related by tag. Switch the tag off below to undo it.</span>
                            : <Button variant="ghost" size="sm" className="-ml-3" onClick={() => (setOpen(''), change(project, other, { hand: false }))}><XIcon />Not related any more</Button>}
                          <Button size="sm" onClick={() => setOpen('')}>Done</Button>
                        </div>
                      </PopoverContent>
                    </Popover>
                    <Wire link={out} to={other.name} />
                    <a href={`#/projects/${other.id}/related`} className="tree-box tree-leaf hover:border-foreground">
                      <Tile icon={FolderIcon} />
                      <span className="min-w-0">
                        <span className="block truncate font-medium" title={other.name}>{other.name}</span>
                        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">{out.tags.length > 0 && <TagIcon aria-hidden className="size-3 shrink-0" />}<span className="truncate">{out.tags.join(', ') || 'Added by you'}</span></span>
                      </span>
                    </a>
                  </li>
                )
              })}
            </ul>
          </div>
        ) : <Nothing>Nothing yet. The AI only sees {project.name}. {rest.length ? 'Add a project below, or give two projects the same tag.' : 'Add another project first.'}</Nothing>}
        {rest.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t bg-muted/55 px-5 py-3.5">
            <span className="mr-1.5 font-medium">Add a related project</span>
            {rest.map((other) => <Button key={other.id} variant="outline" size="sm" onClick={async () => (await change(project, other, { hand: true })) && setOpen(other.id)}><PlusIcon />{other.name}</Button>)}
          </div>
        )}
      </Section>

      <Section title="Related by tag" about="Projects with the same tag become related by themselves." foot={<span>New related projects start with {LEVEL[state.spaces[project.space].relatedStart]}. <a className="underline underline-offset-4 hover:text-foreground" href={SPACE[project.space].settings}>Change in Settings</a>. Between Work and Personal they always start with no access.</span>}>
        {project.tags.length ? (
          <ul className="lined border-t">
            {project.tags.map((tag) => {
              const who = others.filter((other) => other.tags.includes(tag) && !other.tagsOff.includes(tag)).map((other) => other.name)
              const on = !project.tagsOff.includes(tag)
              return (
                <li key={tag} className="flex items-center gap-3 px-5 py-3.5">
                  <TagIcon aria-hidden className="size-4 text-muted-foreground" />
                  <div className="min-w-0 flex-1"><Label htmlFor={`tag-${tag}`} className="text-sm">{tag}</Label><p className="text-[13px] text-muted-foreground">{!who.length ? 'No other project has this tag yet.' : on ? `Related to ${list.format(who)}.` : `Also on ${list.format(who)}, but not related.`}</p></div>
                  <Switch id={`tag-${tag}`} checked={on} onCheckedChange={(next) => send('PATCH', `/projects/${project.id}`, { tagsOff: next ? project.tagsOff.filter((item) => item !== tag) : [...project.tagsOff, tag] })} />
                </li>
              )
            })}
          </ul>
        ) : <Nothing>{project.name} has no tags. Add one at the top of this page.</Nothing>}
      </Section>
    </>
  )
}

/** One way along the line: what the AI may do in the project it points at. */
function Wire({ link, to, back }: { link: Link; to: string; back?: boolean }) {
  return (
    <span className={`wire w-${link.level}`}>
      <span className="wire-to">In {to}:</span>
      <span className="wire-badge">{back && <ArrowLeftIcon aria-hidden className="size-3" />}<span className="sr-only">In {to}: </span>{LEVEL[link.level]}{!back && <ArrowRightIcon aria-hidden className="size-3" />}</span>
      {link.level === 'change' && link.ask && <span className="wire-note">Asks you first</span>}
    </span>
  )
}

function Way({ from, to, link, onChange }: { from: Project; to: Project; link: Link; onChange: (link: Partial<Link>) => void }) {
  const id = `ask-${from.id}`
  return (
    <div className="flex flex-col gap-2.5 border-t px-[18px] pt-3.5 pb-4">
      <div>
        <p className="flex flex-wrap items-center gap-1.5 font-medium">{from.name}<ArrowRightIcon aria-label="to" className="size-3.5 text-muted-foreground" />{to.name}</p>
        <p className="text-[13px] text-muted-foreground">{says(from.name, to.name, link.level)}</p>
      </div>
      <Choice label={`What the AI may do in ${to.name} when working on ${from.name}`} value={link.level} options={Object.entries(LEVEL) as [Level, string][]} onChange={(level) => onChange({ level })} />
      {link.level === 'change' && (
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1"><Label htmlFor={id}>Ask me before it changes {to.name}</Label><p className="text-[13px] text-muted-foreground">Changes go on their own branch, and pass the Review and Test of {to.name}.</p></div>
          <Switch id={id} checked={link.ask} onCheckedChange={(ask) => onChange({ ask })} />
        </div>
      )}
    </div>
  )
}
