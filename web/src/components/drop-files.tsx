import { useState } from 'react'
import { CircleCheckIcon, FileTextIcon, FileUpIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Rows, Section } from '@/components/bits'
import { Spinner } from '@/components/ui/spinner'
import { request, useStore } from '@/lib/api'
import { cn } from '@/lib/utils'

export const MOST_BYTES = 10e6

export const toBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(new Error(`${file.name} could not be read.`))
    reader.readAsDataURL(file)
  })

/** Sends files to Claude and keeps track of which ones it is reading. With `together`, new files are read again with the ones before them. */
export function useReading<T>(path: string, onFound: (found: T, files: string[]) => void, together = false) {
  const { space } = useStore()
  const [files, setFiles] = useState<File[]>([])
  const [reading, setReading] = useState<string[]>([])
  const read = async (chosen: File[]) => {
    if (!chosen.length || reading.length) return
    const all = [...files.filter((file) => !chosen.some(({ name }) => name === file.name)), ...chosen]
    const now = together ? all : chosen
    const names = now.map(({ name }) => name)
    setFiles(all)
    setReading(names)
    try {
      if (now.reduce((sum, { size }) => sum + size, 0) > MOST_BYTES) throw new Error('These files are too big together. Choose less than 10 MB.')
      onFound(await request<T>('POST', path, { space, files: await Promise.all(now.map(async (file) => ({ name: file.name, data: await toBase64(file) }))) }), names)
    } catch (error) {
      toast.error((error as Error).message)
      setFiles(files)
    }
    setReading([])
  }
  return { files: files.map(({ name }) => name), reading, read }
}

/** The box to drop files in, and next to it the files with what Claude found in each. */
export function DropFiles({ types, files, reading, found, onFiles }: { types: string[]; files: string[]; reading: string[]; found: (file: string) => string; onFiles: (files: File[]) => void }) {
  const [over, setOver] = useState(false)
  const busy = reading.length > 0
  return (
    <div className="grid gap-4 md:grid-cols-[3fr_5fr]">
      <label
        className={cn('relative flex flex-col items-center justify-center gap-3 rounded-[14px] border border-dashed border-control bg-card px-5 py-6 text-center text-sm focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50', busy ? 'opacity-60' : 'cursor-pointer hover:bg-muted/40', over && 'bg-muted', !files.length && 'md:col-span-2 md:py-9')}
        onDragOver={(event) => { event.preventDefault(); setOver(!busy) }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => { event.preventDefault(); setOver(false); onFiles([...event.dataTransfer.files]) }}
      >
        <span aria-hidden className="grid size-10 place-items-center rounded-[10px] bg-primary text-primary-foreground"><FileUpIcon className="size-[18px]" /></span>
        <span><span className="block text-base font-medium">Drop files here, or choose them</span><span className="text-[13px] text-muted-foreground">{new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(types)}</span></span>
        <input type="file" multiple accept={types.join()} disabled={busy} className="absolute inset-0 cursor-pointer opacity-0 disabled:cursor-default" onChange={(event) => { onFiles([...(event.target.files ?? [])]); event.target.value = '' }} />
      </label>
      {files.length > 0 && (
        <Section aria-label="Your files">
          <Rows className="border-t-0" role="status">
            {files.map((name) => (
              <div key={name} className="flex min-h-[46px] items-center gap-3.5 px-5 py-2.5">
                <FileTextIcon aria-hidden className="size-[18px] shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 font-mono text-[13px] wrap-anywhere">{name}</span>
                <span className="text-right text-[13px] text-muted-foreground">{reading.includes(name) ? 'Claude is reading it' : found(name)}</span>
                {reading.includes(name) ? <Spinner aria-hidden className="shrink-0" /> : <CircleCheckIcon aria-hidden className="size-[18px] shrink-0 text-tone-green-fg" />}
              </div>
            ))}
          </Rows>
        </Section>
      )}
      {busy && <p className="text-[13px] text-muted-foreground md:col-span-2">This takes about half a minute. Stay on this page until it is done.</p>}
    </div>
  )
}
