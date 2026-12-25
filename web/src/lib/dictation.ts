import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

type Heard = { results: ArrayLike<ArrayLike<{ transcript: string }>> }
type Listener = { continuous: boolean; interimResults: boolean; lang: string; onresult: ((event: Heard) => void) | null; onerror: (event: { error: string }) => void; onend: () => void; start: () => void; stop: () => void; abort: () => void }
// The computer's own speech to text. Not every web view has one, such as the one on Linux.
const found = globalThis as { SpeechRecognition?: new () => Listener; webkitSpeechRecognition?: new () => Listener }
const Recognition = found.SpeechRecognition ?? found.webkitSpeechRecognition

const TROUBLE: Record<string, string> = {
  'not-allowed': 'Voice is not allowed yet. Allow the microphone and speech recognition for Orkovo in your computer settings.',
  'service-not-allowed': 'Voice is switched off on this computer. On a Mac, turn on Dictation in System Settings, under Keyboard.',
  'audio-capture': 'No microphone was found.',
  network: 'Voice needs the internet here, and could not reach it.',
}

/** Turns speech into text. `onWords` gets everything heard since the start, each time there is more. */
export function useDictation(onWords: (words: string) => void) {
  const [listening, setListening] = useState(false)
  const current = useRef<Listener>(null)
  /** Stops at once, and nothing more is written. */
  const drop = () => {
    if (current.current) current.current.onresult = null
    current.current?.abort()
  }
  useEffect(() => drop, [])
  return {
    supported: Boolean(Recognition),
    listening,
    drop,
    stop: () => current.current?.stop(),
    start: () => {
      const listener = new Recognition!()
      listener.continuous = true
      listener.interimResults = true
      listener.lang = navigator.language
      listener.onresult = ({ results }) => onWords(Array.from(results, (result) => result[0].transcript.trim()).filter(Boolean).join(' '))
      listener.onerror = ({ error }) => {
        if (error !== 'aborted' && error !== 'no-speech') toast.error(TROUBLE[error] ?? 'Voice did not work on this computer.')
      }
      listener.onend = () => setListening(false)
      current.current = listener
      listener.start()
      setListening(true)
    },
  }
}
