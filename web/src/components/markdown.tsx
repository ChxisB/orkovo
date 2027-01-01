import { isValidElement, type ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { CodeBox, toLines } from '@/components/code'
import { RefLink } from '@/components/ref'
import { remarkRefs } from '@/lib/refs'

function Pre({ children }: { children?: ReactNode }) {
  const { className, children: code } = isValidElement<{ className?: string; children?: ReactNode }>(children) ? children.props : {}
  return <CodeBox file={className?.match(/language-(\S+)/)?.[1] ?? 'Code'} lines={toLines(String(code ?? ''))} />
}

/** Text from files and from Claude. react-markdown leaves out raw HTML, so it can't run anything. */
export const Markdown = ({ text }: { text: string }) => (
  <div className="markdown text-sm leading-6 wrap-break-word">
    <ReactMarkdown remarkPlugins={[remarkGfm, remarkRefs]} components={{ // A link to a file or a heading leads nowhere from here.
      a: ({ href, children }) => (href?.startsWith('#/ref/') ? <RefLink value={href.slice(6)}>{children}</RefLink> : /^(https?|mailto):/.test(href ?? '') ? <a href={href} target="_blank" rel="noreferrer">{children}</a> : <span>{children}</span>), img: () => null, pre: Pre }}>
      {text.replace(/^---\n[\s\S]*?\n---\n/, '')}
    </ReactMarkdown>
  </div>
)
