// Who can do the work. Each one runs through the program of its own maker, on the person's own plan, and gives the same back.
import * as claude from './claude.mjs'
import * as google from './google.mjs'
import * as openai from './openai.mjs'

export const AI = {
  claude: { ...claude, account: claude.claudeAccount, run: claude.runClaude },
  openai: { ...openai, account: openai.openaiAccount, run: openai.runCodex },
  google: { ...google, account: google.googleAccount, run: google.runAgy },
}
/** How much of a plan is used: a name, the part in percent, and when it starts again. Google's program does not tell. */
export const usage = async (provider, account) => (await AI[provider].usage?.(account)) ?? []
export const runAI = ({ provider = 'claude', ...options }) => AI[provider].run(options)
