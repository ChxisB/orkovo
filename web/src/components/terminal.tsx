// The real Claude Code terminal of a chat. Loaded only when one is shown, as it is large.
import { useEffect, useRef, useState } from 'react'
import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { Terminal as Xterm } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Viewer, type Shown } from '@/components/viewer'
import { go, request } from '@/lib/api'

const MAC = /Mac/.test(navigator.userAgent)
/** The most that is typed in one request, so a long paste goes in parts. */
const PART = 100_000 // what the server takes at once

type Now = 'starting' | 'waiting' | 'running' | 'ended' | { problem: string }
const SAYS = { starting: 'Starting Claude Code', waiting: 'Opens when Claude is done', running: '', ended: 'Claude Code has ended' }

/** Starts the terminal of a chat, or joins the one that runs. Leaving it stops nothing. */
export default function Terminal({ id, at, running, onLeave }: { id: string; /** The address the chats live under. */ at: string; /** It runs already. */ running: boolean; onLeave: () => void }) {
  const host = useRef<HTMLDivElement>(null)
  const term = useRef<Xterm>(null)
  const [now, setNow] = useState<Now>('starting')
  const [attempt, setAttempt] = useState(0)
  const [joins] = useState(running)
  const [shown, setShown] = useState<Shown | null>(null)

  useEffect(() => {
    let on = true, live = false, replaying = false, typing = false, typed = '', retry = 0, sizing = 0
    let stream: EventSource | undefined
    // With Cmd or Ctrl a link opens in the browser, like everywhere. Else in the viewer, like a link in a chat.
    const open = (event: MouseEvent, address: string) => {
      if (event.metaKey || event.ctrlKey) window.open(address, '_blank', 'noreferrer')
      else setShown({ at: 0, from: xterm.textarea!, things: [{ kind: 'link', address, name: '' }] })
    }
    const xterm = (term.current = new Xterm({
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: 12.5, lineHeight: 1.2,
      // A page can't tell whether a screen reader is in use, so this is always on.
      screenReaderMode: true, minimumContrastRatio: 4.5, linkHandler: { activate: open },
      theme: { background: '#282c34', foreground: '#abb2bf', cursor: '#abb2bf', selectionBackground: '#4b5263' },
    }))
    const fit = new FitAddon()
    xterm.loadAddon(fit)
    xterm.loadAddon(new WebLinksAddon(open))
    const box = host.current!
    xterm.open(box)
    fit.fit()

    const size = () => ({ cols: xterm.cols, rows: xterm.rows })
    const resize = () => void (live && request('POST', `/chats/${id}/terminal/size`, size()).catch(() => {}))
    xterm.onResize(resize)
    const watch = new ResizeObserver(() => {
      clearTimeout(sizing)
      // Not while it is hidden, behind a side panel that takes all the room.
      sizing = window.setTimeout(() => box.clientHeight && fit.fit(), 100)
    })
    watch.observe(box)

    // One request after the other, so the order stays right. What is typed meanwhile goes together in the next.
    const send = async (keys: string) => {
      if (!live) return
      typed += keys
      if (typing) return
      typing = true
      while (typed && on) {
        // Never between the two halves of one sign.
        const part = typed.slice(0, /[\uD800-\uDBFF]/.test(typed[PART - 1] ?? '') ? PART - 1 : PART)
        typed = typed.slice(part.length)
        await request('POST', `/chats/${id}/terminal/keys`, { keys: part }).catch((error: Error) => {
          typed = ''
          toast.error(error.message, { id: 'terminal' })
        })
      }
      typing = false
    }
    xterm.onData((keys) => void (replaying || send(keys)))

    xterm.attachCustomKeyEventHandler((event) => {
      // Ctrl+` switches the view. The page does that.
      if (event.ctrlKey && !event.altKey && (event.code === 'Backquote' || event.key === '`')) return false
      // The keys are Claude's and not Orkovo's, such as Ctrl+K and Ctrl+B. Those with Cmd stay Orkovo's.
      if (!event.metaKey) event.stopPropagation()
      // In screen reader mode xterm leaves Shift+Tab to the page, which would move away from here.
      if (event.key === 'Tab') event.preventDefault()
      if (MAC || !event.ctrlKey || event.altKey) return true
      if (event.key.toLowerCase() === 'v') return false // the browser pastes
      // With text selected, Ctrl+C copies it. Else it goes to Claude.
      if (event.key.toLowerCase() !== 'c' || !xterm.hasSelection()) return true
      if (event.type === 'keydown') {
        navigator.clipboard.writeText(xterm.getSelection()).catch(() => toast.error('This could not be copied.'))
        xterm.clearSelection()
      }
      event.preventDefault()
      return false
    })
    // A picture on its own is not text to paste. Claude Code takes it from the clipboard when it gets Ctrl+V.
    const picture = ({ clipboardData }: ClipboardEvent) => void (clipboardData?.files.length && !clipboardData.getData('text/plain') && send('\x16'))
    box.addEventListener('paste', picture, true)
    // In screen reader mode xterm drops text that comes with no key, as from dictation or the emoji picker.
    let held = false
    const down = () => (held = true)
    const up = () => (held = false)
    const loose = (event: Event) => {
      const { inputType, data } = event as InputEvent
      if (!held && inputType === 'insertText' && data) send(data)
    }
    box.addEventListener('keydown', down, true)
    box.addEventListener('keyup', up, true)
    box.addEventListener('focusout', up, true) // the picker may take the key that opened it
    box.addEventListener('input', loose, true)

    const listen = () => {
      stream = new EventSource(`/api/chats/${id}/terminal`)
      let times = 0, first = false
      // It connects again by itself after a lost connection, and then gets the recent output once more.
      stream.onopen = () => ((first = true), times++)
      stream.onmessage = ({ data }) => {
        const text = JSON.parse(data) as string
        // Claude Code asks the terminal things. In output that comes again, they were answered before.
        if (first && (times > 1 || (joins && !attempt))) {
          replaying = true
          // The sign before it clears the screen, so nothing shows twice.
          xterm.write(times > 1 ? `\x1bc${text}` : text, () => (replaying = false))
        } else xterm.write(text)
        first = false
      }
      // It goes on in another chat, as after /clear.
      stream.addEventListener('chat', ({ data }) => go(`${at}/${JSON.parse(data)}`))
      stream.addEventListener('end', () => {
        stream!.close()
        live = false
        setNow('ended')
      })
    }
    const start = async () => {
      try {
        const answer = await request<{ waiting?: boolean }>('POST', `/chats/${id}/terminal`, size())
        if (!on) return
        // Claude is still answering in Chat. Asked again until it is done.
        if (answer.waiting) return void (setNow('waiting'), (retry = window.setTimeout(start, 1000)))
        live = true
        resize() // the window may have changed meanwhile
        listen()
        setNow('running')
      } catch (error) {
        if (on) setNow({ problem: (error as Error).message })
      }
    }
    start()
    return () => {
      on = false
      clearTimeout(retry)
      clearTimeout(sizing)
      watch.disconnect()
      stream?.close()
      box.removeEventListener('paste', picture, true)
      box.removeEventListener('keydown', down, true)
      box.removeEventListener('keyup', up, true)
      box.removeEventListener('focusout', up, true)
      box.removeEventListener('input', loose, true)
      xterm.dispose()
    }
  }, [id, at, attempt, joins])

  useEffect(() => void (now === 'running' && term.current!.focus()), [now])

  const over = now === 'ended' || typeof now === 'object'
  return (
    // Dark also in light mode, as terminals are.
    <div className="dark relative flex min-h-0 flex-1 bg-[#282c34] p-4 text-[#e6e6e6]">
      {/* Out of reach until it runs: it takes Tab, so the keyboard could not leave it. */}
      <div ref={host} role="group" aria-label="Claude Code terminal. Ctrl+` goes back to the chat." inert={now !== 'running'} className="min-h-0 min-w-0 flex-1 overflow-hidden" />
      {now !== 'running' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 overflow-y-auto bg-[#282c34] p-6 text-center">
          <p role="status" className="text-[17px] font-medium wrap-anywhere">{typeof now === 'object' ? now.problem : SAYS[now]}</p>
          {over && (
            <div className="flex flex-wrap justify-center gap-2">
              <Button autoFocus onClick={() => { setNow('starting'); setAttempt(attempt + 1) }}>{now === 'ended' ? 'Start again' : 'Try again'}</Button>
              <Button variant="outline" onClick={onLeave}>Back to Chat</Button>
            </div>
          )}
        </div>
      )}
      <Viewer shown={shown} onChange={setShown} />
    </div>
  )
}
