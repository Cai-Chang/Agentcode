import { createUserMessage } from '@bld/bld-llm'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@bld/cordis'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type SessionId } from '@bld/bld-session'
import SessionStore from '@bld/bld-session-store'
import AgentRegistry from '@bld/bld-agent'
import PersistedSessionDataService from '@bld/bld-session-data-persisted'
import SessionProjectionRegistry from '@bld/bld-session-projection'
import * as JsonlSessionPersistence from '@bld/bld-session-persistence-jsonl'
import SessionTitleService, { foldSessionTitle } from '@bld/bld-session-title'
import { brandString } from '@bld/bld-brand'
import { createLiveSession } from '@bld/bld-agent-loop-testkit'

const CONFIG = {
  fallbackMaxWords: 5,
  fallbackMaxBytes: 40,
  maxTitleBytes: 80,
} as const

const roots: string[] = []

afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})

async function appendPersistedTitle(ctx: Context, id: SessionId): Promise<void> {
  const session = await createLiveSession(ctx, { id })
  session.append('turn/start', {
    turn: 1,
  })
  session.append('user/message', createUserMessage({
    content: [{ type: 'text', text: 'Persist this session title' }],
    source: { kind: 'user' },
  }), { surfaceOp: 'append' })
  session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })
  await ctx.sessionTitle.refresh(session)
}

async function expectPersistedTitle(ctx: Context, id: SessionId): Promise<void> {
  const handle = await ctx.sessionPersistence.open(id, 'read')
  try {
    const { events } = await handle.read()
    expect(foldSessionTitle(events)).toMatchObject({
      title: 'Persist this session title',
      messageSeqs: [1],
      source: { kind: 'fallback' },
      eventSeq: 3,
    })
    expect(events.map(event => event.type)).toEqual([
      'turn/start',
      'user/message',
      'turn/end',
      'session/title',
    ])
  } finally {
    await handle.close()
  }
}

describe('session title persistence round trips', () => {
  it('round-trips through a remounted JSONL backend', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-title-jsonl-'))
    roots.push(root)
    const id = brandString<SessionId>('title-jsonl')
    const writer = new Context()
    await writer.plugin(SessionStore)
    await writer.plugin(PersistedSessionDataService)
    await writer.plugin(SessionProjectionRegistry)
    await writer.plugin(AgentRegistry)
    await writer.plugin(JsonlSessionPersistence, { root, compression: 'none' })
    await writer.plugin(SessionTitleService, CONFIG)
    await appendPersistedTitle(writer, id)
    await writer.fiber.dispose()

    const reader = new Context()
    await reader.plugin(SessionStore)
    await reader.plugin(PersistedSessionDataService)
    await reader.plugin(SessionProjectionRegistry)
    await reader.plugin(JsonlSessionPersistence, { root, compression: 'none' })
    await expectPersistedTitle(reader, id)
    await reader.fiber.dispose()
  })
})
