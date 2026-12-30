// What stays when you leave a page: the words not sent yet, and what was open in each project.
// No imports with a path alias here: the server's tests read this file too.

/** Full storage must not stop the typing, so the error goes no further. */
export function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // What is on the page stays there.
  }
}

/** What was typed and not sent, one for each box. */
export const drafts = {
  get: (id: string) => localStorage.getItem(`orkovo-draft ${id}`) ?? '',
  set: (id: string, text: string) => (text ? save(`orkovo-draft ${id}`, text) : drafts.delete(id)),
  delete: (id: string) => localStorage.removeItem(`orkovo-draft ${id}`),
}

/** What was open last in a project: a chat (or `new`), and a task opened after it. */
export const openIn = (project: string): { chat?: string; task?: string } => JSON.parse(localStorage.getItem(`orkovo-open ${project}`) ?? '{}')

/** A task keeps the chat that was there. A chat takes the place of both. */
export function keepOpen(project: string, now: { chat: string } | { task: string }) {
  save(`orkovo-open ${project}`, JSON.stringify('task' in now ? { ...openIn(project), ...now } : now))
}

/** Where the Chats of a project leads: back to its task while that is there, otherwise to its list. */
export function chatsOf(project: string, tasks: { id: string }[]) {
  const { task } = openIn(project)
  return tasks.some((item) => item.id === task) ? `/tasks/${task}` : `/projects/${project}/chat`
}
