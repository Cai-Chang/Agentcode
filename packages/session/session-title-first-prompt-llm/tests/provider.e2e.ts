import { AuxiliaryModel } from '@bld/bld-auxiliary-model'
import * as ModelSlot from '@bld/bld-auxiliary-model/slot'
import { liveConfig } from '../../../settings/settings/tests/live-config.ts'
import AgentRegistry from '@bld/bld-agent'
import { createUserMessage } from '@bld/bld-llm'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@bld/cordis'
import LlmRuntime from '@bld/bld-llm'
import * as LlmDeepSeek from '@bld/bld-llm-deepseek-api-key'
import DeepSeekAuth from '@bld/bld-deepseek-auth'
import { type SessionId } from '@bld/bld-session'
import SessionStore from '@bld/bld-session-store'
import SessionTitleService from '@bld/bld-session-title'
import PersistedSessionDataService from '@bld/bld-session-data-persisted'
import SessionProjectionRegistry from '@bld/bld-session-projection'
import { createLiveSession } from '@bld/bld-agent-loop-testkit'
import * as FirstMessageTitleProvider from '@bld/bld-session-title-first-prompt-llm'
import { brandString } from '@bld/bld-brand'

const contexts: Context[] = []

afterEach(async () => {
  await Promise.all(contexts.splice(0).map(ctx => ctx.fiber.dispose()))
})

describe.skipIf(!process.env.DEEPSEEK_API_KEY)('first-prompt title provider with real DeepSeek API', () => {
  it('replaces the fallback with a short model title', async () => {
    const ctx = new Context()
    contexts.push(ctx)
    await ctx.plugin(LlmRuntime)
    await ctx.plugin(DeepSeekAuth)
    await ctx.plugin(LlmDeepSeek, { thinking: 'disabled' })
    await ctx.plugin(SessionStore)
    await ctx.plugin(PersistedSessionDataService)
    await ctx.plugin(SessionProjectionRegistry)
    await ctx.plugin(AgentRegistry)
    await ctx.plugin(SessionTitleService, {
      fallbackMaxWords: 5,
      fallbackMaxBytes: 40,
      maxTitleBytes: 80,
    })
    await ctx.plugin(FirstMessageTitleProvider, {
      targetWords: 5,
      targetCjkCharacters: 10,
      maxInputBytes: 4_096,
      maxOutputTokens: 64,
      timeoutMs: 60_000,
    })
    await ctx.plugin(AuxiliaryModel)
    await liveConfig(ctx, { ...ModelSlot, name: 'auxiliary-model-session-title' }, {
      model: { provider: 'deepseek-official', model: 'deepseek-v4-flash' },
    })
    const session = await createLiveSession(ctx, { id: brandString<SessionId>('real-title-provider') })
    session.append('turn/start', {
      turn: 1,
    })
    const message = session.append('user/message', createUserMessage({
      content: [{ type: 'text', text: 'Explain why append-only logs make session titles durable.' }],
      source: { kind: 'user' },
    }), { surfaceOp: 'append' })

    const title = await ctx.sessionTitle.refresh(session)

    expect(title).toMatchObject({
      messageSeqs: [message.seq],
      source: {
        kind: 'provider',
        provider: 'session-title-first-prompt-llm',
        model: { provider: 'deepseek-official', model: 'deepseek-v4-flash' },
      },
    })
    expect(title?.title.length).toBeGreaterThan(0)
    expect(Buffer.byteLength(title?.title ?? '', 'utf8')).toBeLessThanOrEqual(80)
  })
})
