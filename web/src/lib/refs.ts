// The short references that people type: T-42 for a task, C-17 for a chat.
// No imports with a path alias here: the server's tests read this file too.

/** Capital letters only. No lookbehind: older macOS web views fail on it. The server looks for the same in `aboutRefs`. */
export const REF = /\b([TC]-[1-9]\d*)\b(?!-)/

/** Whether this is exactly a reference, with a number that was given out. `last` has the highest of each kind. */
export function isGiven(value: string, last?: { T: number; C: number }) {
  const [, kind, number] = value.match(/^([TC])-([1-9]\d*)$/) ?? []
  return Number(number) <= (last?.[kind as 'T' | 'C'] ?? 0)
}

type Node = { type: string; value?: string; url?: string; children?: Node[] }

function link(node: Node) {
  // What is a link already stays as it is. Code has no parts, so it does too.
  if (!node.children || node.type === 'link' || node.type === 'linkReference') return
  node.children = node.children.flatMap((child): Node[] => {
    if (child.type !== 'text') {
      link(child)
      return [child]
    }
    return child.value!.split(REF).map((value, at) => (at % 2 ? { type: 'link', url: `#/ref/${value}`, children: [{ type: 'text', value }] } : { type: 'text', value }))
  })
}

/** For react-markdown: makes a link of each reference in the words. */
export const remarkRefs = () => link
