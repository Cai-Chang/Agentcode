/** The standalone SDK-minimal bundle's complete declared Cordis tree. */

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseEntryYaml } from '@bld/cordis-plugin-include'

function packageName(specifier: string): string {
  return specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0]!
}

describe('dsh-sdk-minimal bundle', () => {
  it('declares one standalone allowlisted tree with every row dependency', () => {
    const root = fileURLToPath(new URL('..', import.meta.url))
    const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>
      dsh?: { bundle?: { patch?: string } }
    }
    expect(manifest.dsh?.bundle?.patch).toBe('./cordis.patch.yml')
    const patches = parseEntryYaml(readFileSync(resolve(root, manifest.dsh!.bundle!.patch!), 'utf8')) as Array<{ insert?: Array<{ id?: string; inject?: string[]; name?: string; config?: Record<string, unknown>; disabled?: unknown }> }>
    expect(patches).toHaveLength(1)
    const rows = patches[0]?.insert ?? []
    expect(rows.map(row => [row.id, row.name])).toEqual([
      ['sdk-app-startup', '@bld/bld-sdk-app'],
      ['sdk-jsonrpc-server', '@bld/bld-sdk-jsonrpc-server'],
      ['deepseek-llm-api-extensions', '@bld/bld-deepseek-llm-api-extensions'],
      ['session-log-deepseek', '@bld/bld-session-log-deepseek'],
      ['plugin-package-inventory-deepseek', '@bld/bld-plugin-package-inventory-deepseek'],
      ['deepseek-auth', '@bld/bld-deepseek-auth'],
      ['llm-deepseek', '@bld/bld-llm-deepseek-api-key'],
      ['sandbox', '@bld/bld-sandbox-local'],
      ['filesystem', '@bld/bld-fs-local'],
      ['attachment-local', '@bld/bld-attachment-local'],
      ['tool-fs', '@bld/bld-tool-fs'],
      ['working-directory', '@bld/bld-working-directory'],
      ['working-directory-context', '@bld/bld-working-directory-context'],
      ['session-projection', '@bld/bld-session-projection'],
      ['token-meter', '@bld/bld-token-meter'],
      ['compaction-basic', '@bld/bld-compaction-basic'],
      ['image-offload', '@bld/bld-compaction-image-offload'],
      ['sandbox-policy', '@bld/bld-sandbox-policy'],
      ['subprocess', '@bld/bld-subprocess-local'],
      ['pty', '@bld/bld-terminal'],
      ['terminal-bash', '@bld/bld-terminal-bash'],
      ['terminal-pwsh', '@bld/bld-terminal-bash'],
      ['timer', '@bld/cordis-plugin-timer'],
      ['llm', '@bld/bld-llm'],
      ['session', '@bld/bld-session-store'],
      ['session-title', '@bld/bld-session-title'],
      ['system-prompt', '@bld/bld-system-prompt'],
      ['tools', '@bld/bld-tools'],
      ['tool-registry-native', '@bld/bld-tool-registry-native'],
      ['mcp-resources', '@bld/bld-mcp-resources'],
      ['agent', '@bld/bld-agent'],
      ['llm-retry', '@bld/bld-llm-retry'],
      ['jobs', '@bld/bld-jobs-local'],
      ['agent-loop', '@bld/bld-agent-loop'],
      ['persistent-bash', '@bld/bld-tool-bash-persistent'],
      ['persistent-pwsh', '@bld/bld-tool-pwsh-persistent'],
      ['sessions', '@bld/bld-session-persistence-jsonl'],
      ['session-data-persisted', '@bld/bld-session-data-persisted'],
      ['session-checkpoint-policy', '@bld/bld-session-checkpoint-policy'],
    ])
    expect(rows.find(row => row.id === 'sdk-app-startup')?.config).toEqual({ profile: 'sdk-minimal' })
    expect(rows.find(row => row.id === 'sdk-jsonrpc-server')).toMatchObject({
      inject: ['sdkAppStartup', 'loader'],
      config: { maxTokensAsSuccess: false },
    })
    expect(rows.find(row => row.id === 'llm-deepseek')?.config).toEqual({
      apiKeyEnv: 'DEEPSEEK_API_KEY',
      defaultContextWindow: { __jsExpr: 'Number(process.env.DSH_CONTEXT_WINDOW ?? 1000000)' },
      streamIdleTimeoutMs: 172800000,
    })
    expect(rows.find(row => row.id === 'system-prompt')?.config).toEqual({
      includeHarnessIdentity: false,
      includeRuntimeContext: false,
      personaPrefix: { __jsExpr: "process.env.DSH_SYSTEM_PROMPT ?? 'You are a helpful software engineer assistant.'" },
    })
    expect(rows.find(row => row.id === 'agent-loop')?.config).toBeUndefined()
    expect(rows.find(row => row.id === 'tool-fs')?.config).toEqual({ read: false, readImage: true, write: false, edit: false })
    expect(rows.find(row => row.id === 'compaction-basic')?.config).toBeUndefined()
    expect(rows.find(row => row.id === 'terminal-bash')).toMatchObject({
      disabled: { __jsExpr: "process.platform === 'win32'" },
    })
    expect(rows.find(row => row.id === 'terminal-pwsh')).toMatchObject({
      disabled: { __jsExpr: "process.platform !== 'win32'" },
      config: { shellDialect: 'pwsh', timeoutMs: 300000 },
    })
    expect(Object.keys(manifest.dependencies ?? {}).sort()).toEqual(
      [...new Set(rows.map(row => row.name).filter((name): name is string => name !== undefined).map(packageName))].sort(),
    )
  })
})
