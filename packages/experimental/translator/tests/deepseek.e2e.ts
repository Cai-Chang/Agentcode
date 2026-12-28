/** Explicitly enabled billed Flash smoke through the actual native official provider. */
import type { ModuleLoaderV2 } from '@bld/cordis-plugin-loader'
import { boot } from '@bld/bld-app-boot'
import AuxiliaryModel from '@bld/bld-auxiliary-model'
import * as ModelSlot from '@bld/bld-auxiliary-model/slot'
import LlmRuntime from '@bld/bld-llm'
import { type SessionId } from '@bld/bld-session'
import SessionStore from '@bld/bld-session-store'
import * as JsonlPersistence from '@bld/bld-session-persistence-jsonl'
import * as Official from '@bld/bld-llm-deepseek-api-key'
import DeepSeekAuth from '@bld/bld-deepseek-auth'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import Translator from '../src/index.ts'
import { brandString } from '@bld/bld-brand'
import { createLiveSession, MemorySessionDataService } from '@bld/bld-agent-loop-testkit'

const enabled = process.env.DSH_TRANSLATION_DEEPSEEK_LIVE === '1' && (process.env.DEEPSEEK_API_KEY?.length ?? 0) > 0

it.skipIf(!enabled)('translates a small independent billed query with exact Flash and thinking off', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-paid-translation-live-'))
  const previousHome = process.env.DSH_HOME
  process.env.DSH_HOME = root
  let close: (() => Promise<void>) | undefined
  try {
    const configPath = join(root, 'cordis.yml')
    await writeFile(configPath, JSON.stringify([
      { id: 'llm', name: '@bld/bld-llm' },
      { id: 'auxiliary-model', name: '@bld/bld-auxiliary-model' },
      { id: 'auxiliary-model-translation', name: '@bld/bld-auxiliary-model/slot',
        config: { model: { provider: 'deepseek-official', model: 'deepseek-flash' }, reasoningEffort: 'off' } },
      { id: 'sessions', name: '@bld/bld-session-store' },
      { id: 'storage', name: '@bld/bld-session-persistence-jsonl', config: { root: join(root, 'sessions'), compression: 'none' } },
      { id: 'deepseek-auth', name: '@bld/bld-deepseek-auth' },
      { id: 'official-live-owner', name: '@bld/bld-llm-deepseek-api-key' },
      { id: 'translator', name: '@bld/bld-experimental-translator', config: { llmMaxOutputTokens: 128 } },
    ]))
    const modules = new Map<string, unknown>([
      ['@bld/bld-auxiliary-model', AuxiliaryModel],
      ['@bld/bld-auxiliary-model/slot', ModelSlot],
      ['@bld/bld-llm', LlmRuntime], ['@bld/bld-session-store', SessionStore],
      ['@bld/bld-session-persistence-jsonl', JsonlPersistence],
      ['@bld/bld-deepseek-auth', DeepSeekAuth],
      ['@bld/bld-llm-deepseek-api-key', Official], ['@bld/bld-experimental-translator', Translator],
    ])
    const ctx = await boot('paid-translation-live', configPath, [], (host) => {
      const source: ModuleLoaderV2 = {
        version: 'v2', loadCache: new Map(),
        async import(specifier) {
          if (!modules.has(specifier)) throw new Error(`Unexpected live fixture import: ${specifier}`)
          return modules.get(specifier)
        },
        register(): never { throw new Error('Unexpected module hook registration') },
        getOrCreateModuleJob(): never { throw new Error('Unexpected module job creation') },
        resolveSync(): never { throw new Error('Unexpected synchronous module resolution') },
        load(): never { throw new Error('Unexpected module load') },
      }
      host.loader.internal = source
    })
    close = async () => { await ctx.fiber.dispose() }
    await ctx.plugin(MemorySessionDataService)
    const session = await createLiveSession(ctx, { id: brandString<SessionId>('paid-live-translation'), meta: { cwd: root } })
    await using _writer = await ctx.sessionPersistence.create(session.header)
    expect(await ctx.translator.availableProviders()).toContain('llm')
    const result = await ctx.translator.translate(ctx.translator.resolve({ provider: 'llm', text: 'Hello world.',
      targetLanguage: 'zh', sourceLanguage: 'en', sessionId: session.id }))
    expect(result).toContain('世界')
    expect(session.deriveMessages()).toEqual([])
    await using reader = await ctx.sessionPersistence.open(session.id, 'read')
    const events = (await reader.read()).events
    expect(events).toHaveLength(2)
    expect(events[0]).toMatchObject({ type: 'plugin:translator/request', ignorable: true,
      data: { provider: 'deepseek-official', metadata: { modelRequest: { config: {
        provider: 'deepseek-official', model: 'deepseek-flash', reasoningEffort: 'off', maxTokens: 128,
      } } } },
    })
    expect(events[1]).toMatchObject({ type: 'plugin:translator/result', ignorable: true, data: { requestSeq: 0, text: result } })
  } finally {
    await close?.()
    if (previousHome === undefined) Reflect.deleteProperty(process.env, 'DSH_HOME')
    else process.env.DSH_HOME = previousHome
    await rm(root, { recursive: true, force: true })
  }
})
