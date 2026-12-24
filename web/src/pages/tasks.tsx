import { useState } from 'react'
import { Page } from '@/components/page'
import { TaskList } from '@/components/task-list'
import { TaskPanel } from '@/components/task-panel'
import { useStore } from '@/lib/api'

export default function TasksPage() {
  const { tasks, space } = useStore()
  const [open, setOpen] = useState('')
  return (
    <Page title="Tasks" about={`Everything Claude is doing, has done or will do in your ${space} projects.`}>
      <TaskList tasks={tasks} onOpen={setOpen} />
      <TaskPanel id={open} onClose={() => setOpen('')} />
    </Page>
  )
}
