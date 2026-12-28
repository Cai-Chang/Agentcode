import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@bld/cordis'
import Loader from '@bld/cordis-plugin-loader'
import Include from '@bld/cordis-plugin-include'
import type { Agent } from '@bld/bld-agent'
import CommandRuntime from '@bld/bld-commands'
import { type SessionId } from '@bld/bld-session'
import SessionStore from '@bld/bld-session-store'
import * as SessionLogDownload from '@bld/bld-session-log-export'
import { brandString } from '@bld/bld-brand'
import { createLiveSession, MemorySessionDataService } from '@bld/bld-agent-loop-testkit'

let root: string | undefined
let context: Context | undefined

afterEach(async () => {
  await context?.fiber.dispose()
  context = undefined
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
})

describe('session-log-download real Loader composition', () => {
  it('discovers and executes /export through the assembled command plane', async () => {
    root = await mkdtemp(join(tmpdir(), 'dsh-session-export-loader-'))
    const configPath = join(root, 'cordis.yml')
    await writeFile(configPath, [
      "- name: '@bld/bld-session-store'",
      "- name: '@bld/bld-commands'",
      "- name: '@bld/bld-session-log-export'",
      '',
    ].join('\n'))

    context = new Context()
    context.baseUrl = pathToFileURL(root).href + '/'
    context.provide('connection', {
      fetch: { register: () => () => Promise.resolve() },
    } as never)
    await context.plugin(Loader)
    context.loader.builtins.include = Include
    const modules = new Map<string, unknown>([
      ['@bld/bld-session-store', SessionStore],
      ['@bld/bld-commands', CommandRuntime],
      ['@bld/bld-session-log-export', SessionLogDownload],
    ])
    context.loader.internal = {
      version: 'v2',
      async import(specifier: string) {
        if (!modules.has(specifier)) throw new Error(`unexpected Loader import: ${specifier}`)
        return modules.get(specifier)
      },
    } as unknown as NonNullable<typeof context.loader.internal>
    await context.loader.create({
      name: 'cordis:include',
      config: { path: pathToFileURL(configPath).href },
    })
    await context.loader.await()
    await context.plugin(MemorySessionDataService)

    const session = await createLiveSession(context, {
      id: brandString<SessionId>('loader-session-export'),
      meta: { createdAt: 1 },
    })
    const agent = { session, status: 'idle', options: {} } as unknown as Agent
    expect(context.commands.list(agent)).toContainEqual({
      definitionId: '@bld/bld-session-log-export',
      name: 'export', description: 'Download this Session log as a ZIP archive',
    })
    const execution = await context.commands.execute(agent, '/export', [], new AbortController().signal)
    expect(execution?.result).toEqual({ kind: 'success', text: 'Session log download requested.' })
    expect(session.snapshotEvents().map(event => event.type)).toEqual(['command/run', 'command/done'])
    expect(session.deriveMessages()).toEqual([])
  })
})
