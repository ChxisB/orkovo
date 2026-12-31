// A permission that Claude asks for: what the page shows of it, and what “don’t ask again” may allow.
import os from 'node:os'
import path from 'node:path'
import { describe } from './claude.mjs'
import { inside } from './transcript.mjs'

/** The question, with the command or the change itself, so a yes is to what really runs. */
export function permissionOf({ tool_name: name, input }, cwd, who) {
  if (name === 'Bash' || name === 'PowerShell') return { text: `Can ${who} run this command?`, about: input.description, detail: String(input.command) }
  if (name === 'Edit' || name === 'Write') return { text: `Can ${who} change this file?`, change: { file: inside(input.file_path, cwd), before: input.old_string ?? '', after: input.new_string ?? input.content ?? '' } }
  return { text: `Can ${who} do this?`, about: describe(name, input), detail: JSON.stringify(input, null, 2) }
}

/** How the answer starts that also allows it from now on. */
export const ALWAYS = 'Yes, and don’t ask again for '

// The Factory ships only after a yes, at Ship or to the plan on Auto, so no rule may let a later step commit, push or publish.
const SHIPS = /\b(git|gh|glab|hg|svn|commit|push|merge|publish|deploy|release|ship|pull.?request)\b/i
// These run whatever follows them, so a rule with a * for one of them allows anything.
const RUNS = /^(sudo|doas|su|env|xargs|eval|exec|command|nohup|nice|time|timeout|watch|find|awk|make|sh|bash|zsh|fish|dash|ksh|pwsh|powershell|cmd|node|npx|pnpx|bunx|uvx|python[\d.]*|ruby|perl|php|ssh|docker|kubectl)(\.exe)?$/i

// What one rule allows, in words. Nothing for a rule that is not offered.
function allows({ toolName, ruleContent: rule = '' } = {}) {
  if (toolName === 'Bash' || toolName === 'PowerShell') {
    if (!rule || SHIPS.test(rule)) return
    if (!rule.includes('*')) return `“${rule}”`
    const start = rule.match(/^([^*]+?)(?::\*| \*)$/)?.[1]
    if (!start) return
    const [program, sub, name] = start.split(/\s+/)
    // One word before the * would allow every use of a program, and so would `npm run *`.
    if (!sub || sub.startsWith('-') || program.includes('=') || RUNS.test(path.basename(program)) || (/^(run|exec|dlx|x)$/.test(sub) && !name)) return
    return `commands that start with “${start}”`
  }
  if (toolName === 'WebFetch') return /^domain:[^*]+$/.test(rule) ? `pages of ${rule.slice(7)}` : undefined
  if (toolName === 'WebSearch') return rule ? undefined : 'web searches'
  if (toolName === 'Read') {
    // `//` starts at the top of the disk, `~/` at the home folder, and the rest is inside the project.
    const where = rule.replace(/\/\*\*$/, '').replace(/^\/\//, '/')
    // A whole disk or home folder is more than one project.
    return !where || where.includes('*') || ['/', '~', '/Users', '/home', os.homedir()].includes(where) ? undefined : `reading ${where}`
  }
  const [, server, tool] = String(toolName).match(/^mcp__(.+?)__(.+)$/) ?? []
  if (tool && !rule && !toolName.includes('*') && !SHIPS.test(toolName.replace(/[_-]+/g, ' '))) return `the ${tool} tool of ${server}`
}

/**
 * The option to not be asked again, from what Claude suggested: the words for it, and the answer that goes back to Claude.
 * Only rules for this project and this person count, never ones for the whole computer. The rules stay here: the page
 * only gets the words, and sends those back.
 */
export function alwaysOf({ input, permission_suggestions: suggested, suppress_always_allow_rule: suppressed, managed_rules_only: managed }) {
  if (suppressed || managed || !Array.isArray(suggested)) return
  const local = suggested.filter((item) => item?.destination === 'localSettings')
  if (local.some((item) => item.type !== 'addRules' || item.behavior !== 'allow' || !Array.isArray(item.rules))) return
  const words = local.flatMap((item) => item.rules.map(allows))
  if (!words.length || !words.every(Boolean)) return
  const label = `${ALWAYS}${new Intl.ListFormat('en-GB').format(words)} in this project (just you)`
  // One too long to read is one that nobody can say yes to.
  if (label.length <= 1000) return { label, answer: { behavior: 'allow', updatedInput: input, updatedPermissions: local } }
}
