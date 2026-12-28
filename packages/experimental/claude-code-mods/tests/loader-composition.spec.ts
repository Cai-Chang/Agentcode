/** Real Loader composition: the bridge mounted from a cordis.yml row beside the shipped core plugins. */

import * as NativeToolRegistry from '@bld/bld-tool-registry-native'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, expect, it, vi } from 'vitest'
import { Context } from '@bld/cordis'
import Loader from '@bld/cordis-plugin-loader'
import Include from '@bld/cordis-plugin-include'
import AgentRegistry from '@bld/bld-agent'
import AgentLoop from '@bld/bld-agent-loop'
import CommandRuntime from '@bld/bld-commands'
import LocalFileSystem from '@bld/bld-fs-local'
import WorkingDirectory from '@bld/bld-working-directory'
import LlmRuntime, { createUserMessage } from '@bld/bld-llm'
import { type SessionId } from '@bld/bld-session'
import SessionStore from '@bld/bld-session-store'
import PersistedSessionDataService from '@bld/bld-session-data-persisted'
import SessionProjectionRegistry from '@bld/bld-session-projection'
import SystemPrompt from '@bld/bld-system-prompt'
import ToolRuntime from '@bld/bld-tools'
import { defineContentToolFixture } from '@bld/bld-tool-testkit'
import * as ClaudeCodeMods from '../src/index.ts'
import { MockAdapter, textResponse, toolCallResponse } from '../../../core/agent-loop/tests/mock-adapter.ts'
import { brandString } from '@bld/bld-brand'

// Keep workspace imports in Vitest's source graph even when the config has a package scope.
vi.mock('@bld/cordis-plugin-loader/src/resolve.ts', () => ({ createResolve: () => undefined }))

const FIXTURES = resolve(import.meta.dirname, 'fixtures')

let ctx: Context | undefined
let root: string | undefined

afterEach(async () => {
  await ctx?.fiber.dispose()
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  ctx = undefined
  root = undefined
})

it('loads from cordis.yml, counts the model\'s tool calls, and answers /tally through the composed command registry', async () => {
  root = await mkdtemp(join(tmpdir(), 'dsh-cc-mods-composition-'))
  await writeFile(join(root, 'package.json'), JSON.stringify({ type: 'module' }))
  const configPath = join(root, 'cordis.yml')
  const modules = new Map<string, unknown>([
    ['@bld/bld-llm', LlmRuntime],
    ['@bld/bld-session-store', SessionStore],
    ['@bld/bld-session-data-persisted', PersistedSessionDataService],
    ['@bld/bld-session-projection', SessionProjectionRegistry],

    ['@bld/bld-system-prompt', SystemPrompt],
    ['@bld/bld-fs-local', LocalFileSystem],
    ['@bld/bld-working-directory', WorkingDirectory],
    ['@bld/bld-tools', ToolRuntime],
    ['@bld/bld-tool-registry-native', NativeToolRegistry],
    ['@bld/bld-agent', AgentRegistry],
    ['@bld/bld-agent-loop', AgentLoop],
    ['@bld/bld-commands', CommandRuntime],
    ['@bld/bld-experimental-claude-code-mods', ClaudeCodeMods],
  ])
  // A mod is a plugin like any other: here the tutorial mod's `defineMod` wrapper, mounted by file URL after the bridge.
  const firstMod = pathToFileURL(resolve(FIXTURES, 'first-mod.ts')).href
  await writeFile(configPath, [
    ...[...modules.keys()].map(name => `- name: '${name}'`),
    `- name: '${firstMod}'`,
    '  config:',
    '    greeting: The model made',
  ].join('\n') + '\n')

  const context = ctx = new Context()
  context.baseUrl = pathToFileURL(root).href + '/'
  await context.plugin(Loader)
  context.loader.builtins.include = Include
  context.loader.internal = undefined
  await context.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(configPath).href } })
  await context.loader.await()
  for (const entry of context.loader.entries()) await entry.fiber?.await()

  const adapter = new MockAdapter([toolCallResponse('c1', 'echo', { command: 'ls' }), textResponse('listed')])
  context.llm.registerAdapter(['mock'], adapter)
  context.tools.register(defineContentToolFixture({
    name: 'echo', description: 'echo', parameters: { command: { type: 'string' } },
    async execute(args) { return [{ type: 'text', text: `ran ${args.command}` }] },
  }))
  const agent = await context.agentLoop.create(brandString<SessionId>('composed'), { provider: 'mock', model: 'mock' })
  expect(context.commands.list(agent).map(command => command.name)).toEqual(['tally'])
  agent.followup(createUserMessage({ content: [{ type: 'text', text: 'list the files here' }], source: { kind: 'user' } }))
  await agent.whenIdle()
  expect(adapter.requests).toHaveLength(2)
  const run = await context.commands.execute(agent, '/tally', [], new AbortController().signal)
  expect(run?.result).toEqual({ kind: 'success', text: 'first-mod: The model made 1 tool calls since this mod loaded' })
})
