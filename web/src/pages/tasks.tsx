import { useState } from 'react'
import { QuietTrigger } from '@/components/message-box'
import { Page } from '@/components/page'
import { TaskViews, useView } from '@/components/task-views'
import { Select, SelectContent, SelectItem, SelectValue } from '@/components/ui/select'
import { stepsOf, useStore } from '@/lib/api'
import { WORKS } from '@/lib/format'

const EVERY = '*'
export default function TasksPage() {
  const { state, space, tasks, projects } = useStore()
  const { view, show, tabs } = useView()
  const [chosen, setChosen] = useState(EVERY)
  const project = projects.find(({ id }) => id === chosen)
  const mine = project ? tasks.filter((task) => task.projectId === project.id) : tasks
  const work = WORKS.find((kind) => mine.some((task) => (task.work ?? 'code') === kind && task.status !== 'dismissed'))
  return (
    <Page
      title="Tasks" badge={tabs}
      actions={projects.length > 1 && (
        <Select value={project?.id ?? EVERY} onValueChange={setChosen}>
          <QuietTrigger aria-label="Project"><SelectValue /></QuietTrigger>
          <SelectContent align="end"><SelectItem value={EVERY}>Every project</SelectItem>{projects.map(({ id, name }) => <SelectItem key={id} value={id}>{name}</SelectItem>)}</SelectContent>
        </Select>
      )}
    >
      <TaskViews view={view} tasks={mine} steps={stepsOf((project ?? state.spaces[space]).factory, work)} projectId={project?.id} onAll={() => show('list')} />
    </Page>
  )
}
