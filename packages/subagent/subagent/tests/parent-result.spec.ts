import { mountWorkingDirectoryFixture } from './working-directory-fixture.ts'
/** Parent result delivery independent of a local child's messaging tool. */

import { expect, it } from 'vitest'
import { Context } from '@bld/cordis'
import AgentLoop from '@bld/bld-agent-loop'
import { mountAgentLoopTestDependencies } from '@bld/bld-agent-loop-testkit'
import type { SessionId } from '@bld/bld-session'
import * as Spawn from '@bld/bld-subagent-spawn-in-process'
import * as Control from '@bld/bld-tool-subagent-control'
import { MockAdapter, textResponse } from '../../../core/agent-loop/tests/mock-adapter.ts'
import SubagentRuntime from '../src/index.ts'
import { mountLocalActivations } from './local-activation.ts'
import { brandString } from '@bld/bld-brand'

it.each(['absent', 'unused'] as const)('returns the closing answer when send_message is %s', async (availability) => {
  const ctx = new Context()
  await mountLocalActivations(ctx)
  await mountAgentLoopTestDependencies(ctx)
  await ctx.plugin(AgentLoop, {})
  await mountWorkingDirectoryFixture(ctx)
  await ctx.plugin(SubagentRuntime)
  await ctx.plugin(Spawn, { providerName: 'spawn' })
  if (availability !== 'absent') await ctx.plugin(Control)
  const adapter = new MockAdapter([textResponse('CHILD_RESULT_42'), textResponse('Parent received the answer.')])
  ctx.llm.registerAdapter(['mock'], adapter)
  const parent = await ctx.agentLoop.create(brandString<SessionId>('parent'), { provider: 'mock', model: 'mock' })
  const activation = await ctx.subagents.startActivation({
    provider: 'spawn', label: 'Compute the answer', delivery: 'parent', signal: new AbortController().signal,
    parent, prompt: [{ type: 'text', text: 'Find the answer.' }],
  })
  try {
    await ctx.subagents.waitForTreeWork(parent)
    await parent.whenIdle()
    expect(adapter.requests).toHaveLength(2)
    expect(adapter.requests[0]!.tools?.some(tool => tool.name === 'send_message') ?? false).toBe(availability === 'unused')
    expect(adapter.requests[0]!.tools?.map(tool => tool.name) ?? []).not.toContain('structured_output')
    const notices = adapter.requests[1]!.messages.filter(message => message.role === 'user')
    expect(JSON.stringify(notices)).toContain('CHILD_RESULT_42')
    expect(JSON.stringify(notices)).toContain('Its closing message:')
  } finally {
    await activation.dispose()
  }
})
