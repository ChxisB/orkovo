// No imports with a path alias here: the server's tests read this file too.
import type { ChatFile } from './api'

/** A file that Orkovo keeps for a message: `<its folder>/files/<id>/<name>`. */
const KEPT = /[\\/]files[\\/]([\w-]+)[\\/]([^\\/]+)$/
const name = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path

/** What someone wrote. The list of added files under it is for the AI (`FILES` in server/transcript.mjs), so people see the files themselves. */
export function written(all: string): { text: string; files?: string[]; pictures?: ChatFile[]; documents?: ChatFile[] } {
  const [text, list] = all.split(/(?:^|\n\n)Files I added, read them:\n/)
  if (!list) return { text }
  const files: string[] = [], pictures: ChatFile[] = [], documents: ChatFile[] = []
  for (const line of list.split('\n').map((item) => item.replace(/^- /, ''))) {
    const [, id, file] = line.match(KEPT) ?? []
    if (!file) files.push(name(line))
    else if (/\.(png|jpe?g|gif|webp)$/i.test(file)) pictures.push({ name: file, src: `/picture/added/${id}/${encodeURIComponent(file)}` })
    else documents.push({ name: file, src: `/added/${id}/${encodeURIComponent(file)}` })
  }
  return { text, ...(files.length ? { files } : {}), ...(pictures.length ? { pictures } : {}), ...(documents.length ? { documents } : {}) }
}
