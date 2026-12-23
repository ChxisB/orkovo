---
description: Bring your claude.ai artifacts into the Orkovo dashboard
argument-hint: "[artifact link, to also load its preview]"
disable-model-invocation: true
---

The Orkovo dashboard reads artifact results from this session's saved history, so calling the tools below is all that is needed. Do not copy or repeat what they return.

1. If a tool that lists claude.ai artifacts is available, call it once with a limit of 500.
2. If this is an artifact link, read that artifact once: $ARGUMENTS
3. Tell the user in one short sentence whether it worked. If no artifact tool is available here, say that artifacts can't be listed from this session.
