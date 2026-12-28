import { executeToolFixture } from '@bld/bld-tool-testkit'
import * as NativeToolRegistry from '@bld/bld-tool-registry-native'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createDetachedSession, unsupportedModel, provideWorkingDirectoryFixture, unsupportedInbox, registerTestAgent } from '@bld/bld-agent-loop-testkit'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@bld/cordis'
import Loader from '@bld/cordis-plugin-loader'
import Include from '@bld/cordis-plugin-include'
import { brandString } from '@bld/bld-brand'
import type { ToolCallId } from '@bld/bld-llm'
import { type SessionId } from '@bld/bld-session'
import AgentRegistry from '@bld/bld-agent'
import type { Agent } from '@bld/bld-agent'
import SystemPrompt from '@bld/bld-system-prompt'
import ToolRuntime from '@bld/bld-tools'
import TerminalSessionService from '@bld/bld-terminal'
import SandboxProvider from '@bld/bld-sandbox'
import type { ConfinedArgv, SandboxPolicy } from '@bld/bld-sandbox'
import SandboxPolicyService from '@bld/bld-sandbox-policy'
import PersistedSessionDataService from '@bld/bld-session-data-persisted'
import SessionProjectionRegistry from '@bld/bld-session-projection'
import LocalSubprocessRuntime from '@bld/bld-subprocess-local'
import * as TerminalLocal from '@bld/bld-terminal-bash'
import * as ToolPty from '@bld/bld-tool-terminal'

let root: string | undefined
let context: Context | undefined

afterEach(async () => {
  await context?.fiber.dispose()
  context = undefined
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
})

class PassthroughSandbox extends SandboxProvider {
  async confine(argv: readonly string[], _policy: SandboxPolicy): Promise<ConfinedArgv> {
    return { argv: [...argv], enforcement: 'full', denialSignatures: [], runnerFailureRules: [] }
  }
}

async function agent(ctx: Context): Promise<Agent> {
  const scope = ctx.plugin(() => {})
  const id = brandString<SessionId>('pty-loader-agent')
  const session = await createDetachedSession(ctx, { id })
  const value: Agent = {
    id, options: {}, session, model: unsupportedModel(),
    inbox: unsupportedInbox(),
    status: 'idle',
    ctx: scope.ctx,
    send: () => {},
    followup: () => {}, steer: () => {}, inject: () => {}, wake: () => {}, cancel() {},
    runMaintenance: job => job(new AbortController().signal),
    whenIdle: () => Promise.resolve(),
  }
  await registerTestAgent(ctx, value)
  return value
}

function resultText(result: { content: { type: string; text?: string }[] }): string {
  return result.content.filter(block => block.type === 'text').map(block => block.text).join('')
}

const suite = process.platform === 'linux' || process.platform === 'darwin' ? describe : describe.skip

suite('terminal real Loader composition through cordis.yml', () => {
  it('boots cordis.yml and preserves shell state across real tool calls', async () => {
    root = await mkdtemp(join(tmpdir(), 'dsh-pty-loader-'))
    const configPath = join(root, 'cordis.yml')
    await writeFile(configPath, [
      "- name: '@bld/bld-agent'",
      "- name: '@bld/bld-system-prompt'",
      "- name: '@bld/bld-tools'",
      "- name: '@bld/bld-tool-registry-native'",
      "- name: '@bld/bld-terminal'",
      "- name: '@bld/bld-test-sandbox'",
      "- name: '@bld/bld-session-data-persisted'",
      "- name: '@bld/bld-session-projection'",
      "- name: '@bld/bld-sandbox-policy'",
      '  config:',
      '    mode: danger-full-access',
      `    workspaceRoot: ${JSON.stringify(root)}`,
      "- name: '@bld/bld-subprocess-local'",
      "- name: '@bld/bld-terminal-bash'",
      '  config:',
      '    pollIntervalMs: 10',
      '    exactProbeAfterMs: 20',
      '    idleSilenceMs: 250',
      '    handoffGraceMs: 250',
      '    timeoutMs: 2000',
      '    disposeGraceMs: 500',
      "- name: '@bld/bld-tool-terminal'",
      '',
    ].join('\n'))

    context = new Context()

    provideWorkingDirectoryFixture(context)
    context.baseUrl = pathToFileURL(root).href + '/'
    await context.plugin(Loader)
    context.loader.builtins.include = Include
    const modules = new Map<string, unknown>([
      ['@bld/bld-agent', AgentRegistry],
      ['@bld/bld-system-prompt', SystemPrompt],
      ['@bld/bld-tools', ToolRuntime],
      ['@bld/bld-tool-registry-native', NativeToolRegistry],
      ['@bld/bld-terminal', TerminalSessionService],
      ['@bld/bld-test-sandbox', PassthroughSandbox],
      ['@bld/bld-session-data-persisted', PersistedSessionDataService],
      ['@bld/bld-session-projection', SessionProjectionRegistry],
      ['@bld/bld-sandbox-policy', SandboxPolicyService],
      ['@bld/bld-subprocess-local', LocalSubprocessRuntime],
      ['@bld/bld-terminal-bash', TerminalLocal],
      ['@bld/bld-tool-terminal', ToolPty],
    ])
    context.loader.internal = {
      version: 'v2',
      async import(specifier: string) {
        if (!modules.has(specifier)) throw new Error(`unexpected Loader import: ${specifier}`)
        return modules.get(specifier)
      },
    } as unknown as NonNullable<typeof context.loader.internal>
    await context.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(configPath).href } })
    await context.loader.await()

    const owner = await agent(context)
    const signal = new AbortController().signal
    const spawn = await executeToolFixture(context, {
      signal, callId: brandString<ToolCallId>('spawn'), name: 'terminal_open', arguments: { type: 'shell', name: 'main', cwd: root }, agent: owner,
    })
    expect(resultText(spawn)).toContain('started terminal session pty-1 (main)')

    await executeToolFixture(context, {
      signal, callId: brandString<ToolCallId>('state'), name: 'terminal_send', arguments: { sessionId: 'pty-1', text: 'export KEEP=loader; cd /' }, agent: owner,
    })
    const read = await executeToolFixture(context, {
      signal, callId: brandString<ToolCallId>('read'), name: 'terminal_send', arguments: { sessionId: 'pty-1', text: 'printf "cwd=%s keep=%s\\n" "$PWD" "$KEEP"' }, agent: owner,
    })
    expect(resultText(read)).toContain('cwd=/ keep=loader')
    expect(context.terminals.list(owner)).toHaveLength(1)
  }, 15_000)
})
