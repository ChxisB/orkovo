// A folder that is on both sides: asking before it becomes one, whose settings count, and whose Claude plan does the work.
import type { ComponentProps } from 'react'
import { Setting } from '@/components/bits'
import { Confirm } from '@/components/confirm'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { payerOf, SIDES, useStore, type Project, type SpaceId } from '@/lib/api'
import { SPACE } from '@/lib/format'

export function ConfirmShare({ name, ...props }: { name: string } & Omit<ComponentProps<typeof Confirm>, 'title' | 'text' | 'yes'>) {
  return <Confirm title={`Use ${name} on both sides?`} text="It then shows in Work, Personal and Combined. Its chats, and what Claude remembers about it, can go to both Claude accounts." yes="Use on both sides" {...props} />
}

/** Work or Personal, from a list. The ones in `out` have no Claude to work with, so they can't be chosen. */
function SideSelect({ label, value, out = [], onChange }: { label: string; value: SpaceId; out?: SpaceId[]; onChange: (side: SpaceId) => void }) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next as SpaceId)}>
      <SelectTrigger aria-label={label} className="w-44"><SelectValue /></SelectTrigger>
      <SelectContent>
        {SIDES.map((side) => {
          const { name, icon: Icon } = SPACE[side]
          return <SelectItem key={side} value={side} disabled={out.includes(side)}><Icon />{name}{out.includes(side) && <span className="text-muted-foreground">not signed in</span>}</SelectItem>
        })}
      </SelectContent>
    </Select>
  )
}

/** The two choices of a folder on both sides. `brief` leaves out the explanations that the page has given already, but not what a change clears. */
export function SharedSettings({ project, brief }: { project: Project; brief?: boolean }) {
  const { state, send } = useStore()
  const save = (change: object) => send('PATCH', `/projects/${project.id}`, change)
  const pays = payerOf(project)
  const out = SIDES.filter((side) => !state.spaces[side].ai.claude.signedIn)
  return (
    <>
      <Setting title="Settings from" about={<>{!brief && 'Its steps, agents, standards, design system, Obsidian notes and Jira come from this side. '}If you change it, its design system, notes folder and Jira project are cleared, and related projects of the other side lose access to it.</>}>
        <SideSelect label={`Settings from, for ${project.name}`} value={project.space} onChange={(space) => save({ space })} />
      </Setting>
      <Setting
        title="Claude plan in use"
        about={(!brief || out.length > 0) && (
          <>
            {!brief && 'Claude works on it with this plan. Running work finishes on the plan it started with. Orkovo never changes it by itself.'}
            {out.map((side) => <span key={side} className="block">Claude is not signed in on {SPACE[side].name}. <a className="underline underline-offset-4" href={SPACE[side].settings}>Open {SPACE[side].name} settings</a></span>)}
          </>
        )}
      >
        <SideSelect label={`Claude plan in use, for ${project.name}`} value={pays} out={out.filter((side) => side !== pays)} onChange={(pays) => save({ pays })} />
      </Setting>
    </>
  )
}
