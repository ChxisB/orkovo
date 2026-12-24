// Who can do the work. Each one runs through the program of its own maker, on the person's own plan, and gives the same back.
import * as claude from './claude.mjs'
import * as google from './google.mjs'
import * as openai from './openai.mjs'

export const AI = {
  claude: { ...claude, account: claude.claudeAccount, run: claude.runClaude },
  openai: { ...openai, account: openai.openaiAccount, run: openai.runCodex },
  google: { ...google, account: google.googleAccount, run: google.runAgy },
}
export const runAI = ({ provider = 'claude', ...options }) => AI[provider].run(options)
