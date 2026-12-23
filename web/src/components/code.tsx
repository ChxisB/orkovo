import { useState, type ReactNode } from 'react'
import { FileCodeIcon, Maximize2Icon, XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

export type CodeLine = { text: string; line?: number; kind?: 'same' | 'added' | 'removed' | 'gap' }
export const toLines = (code: string, from = 1): CodeLine[] => code.replace(/\n$/, '').split('\n').map((text, at) => ({ text, line: from + at }))

/** Long lines wrap under their own start, so nothing has to be scrolled sideways. */
function Lines({ lines, big }: { lines: CodeLine[]; big?: boolean }) {
  return (
    <div className={cn('py-3 font-mono leading-[1.7]', big ? 'text-base' : 'text-[13px]')}>
      {lines.map(({ text, line, kind = 'same' }, at) => {
        if (kind === 'gap') return <div key={at} aria-hidden className="my-1.5 border-t border-dashed" />
        const code = text.replaceAll('\t', '  ')
        const pad = Math.min(code.length - code.trimStart().length, 24) + 2
        return (
          <div key={at} className={cn('flex px-3', kind === 'added' && 'bg-tone-green-bg text-tone-green-fg', kind === 'removed' && 'bg-tone-red-bg text-tone-red-fg')}>
            <span aria-hidden className="w-[3em] shrink-0 pr-2 text-right opacity-75 select-none">{line || ''}</span>
            <span className="w-[2em] shrink-0 text-center select-none" aria-label={kind === 'same' ? undefined : kind}>{{ same: '', added: '+', removed: '−' }[kind]}</span>
            <span className="min-w-0 flex-1 wrap-anywhere whitespace-pre-wrap" style={{ paddingLeft: `${pad}ch`, textIndent: `-${pad}ch` }}>{code || ' '}</span>
          </div>
        )
      })}
    </div>
  )
}

/** Code with its file name and a button that shows it large. `nav` (Back / Next) shows in both places. */
export function CodeBox({ file, title, lines, nav, className }: { file: string; title?: string; lines: CodeLine[]; nav?: ReactNode; className?: string }) {
  const [big, setBig] = useState(false)
  const name = <span className="flex min-w-0 flex-1 items-center gap-2"><FileCodeIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" /><span className="truncate font-mono text-[13px]" title={file}>{file}</span></span>
  return (
    <div className={cn('overflow-hidden rounded-xl border bg-card', className)}>
      <div className="flex min-h-11 items-center gap-3 border-b bg-muted/55 pr-1.5 pl-3.5">
        {name}
        <Button variant="ghost" size="sm" onClick={() => setBig(true)}><Maximize2Icon />Enlarge</Button>
      </div>
      <div className="max-h-[560px] overflow-y-auto" tabIndex={0} role="region" aria-label={`Code in ${file}`}><Lines lines={lines} /></div>
      <Dialog open={big} onOpenChange={setBig}>
        <DialogContent showCloseButton={false} className="flex h-[92svh] w-[calc(100vw-2rem)] max-w-[1240px] flex-col gap-0 overflow-hidden p-0 sm:max-w-[1240px]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-5 py-3">
            <div className="min-w-0 flex-1 basis-60">
              <DialogTitle className="truncate">{title ?? file}</DialogTitle>
              <DialogDescription className={title ? 'truncate font-mono text-[13px]' : 'sr-only'}>{file}</DialogDescription>
            </div>
            {nav}
            <DialogClose asChild><Button variant="outline" size="sm"><XIcon />Close</Button></DialogClose>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto" tabIndex={0} role="region" aria-label={`Code in ${file}`}><Lines lines={lines} big /></div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** What changes from one piece of code to the other, line by line. */
export function difference(before: string, after: string, from = 1): CodeLine[] {
  const a = before.split('\n'), b = after.split('\n')
  // shortcut: compares every line with every line, move this to the server when parts get longer than about 2,000 lines
  const same = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) same[i][j] = a[i] === b[j] ? same[i + 1][j + 1] + 1 : Math.max(same[i + 1][j], same[i][j + 1])
  const lines: CodeLine[] = []
  let i = 0, j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) lines.push({ text: b[j], line: from + j }), i++, j++
    else if (i < a.length && (j === b.length || same[i + 1][j] >= same[i][j + 1])) lines.push({ text: a[i++], kind: 'removed' })
    else lines.push({ text: b[j], line: from + j++, kind: 'added' })
  }
  return lines
}
