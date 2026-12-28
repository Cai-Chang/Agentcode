import { Context } from '@bld/cordis'
import { onTestFinished } from 'vitest'
import SessionStore from '@bld/bld-session-store'
import FileSystem from '@bld/bld-fs-local'
import Subprocess from '@bld/bld-subprocess-local'
import Sandbox from '@bld/bld-sandbox-local'
import SandboxPolicy from '@bld/bld-sandbox-policy'
import PersistedSessionDataService from '@bld/bld-session-data-persisted'
import SessionProjections from '@bld/bld-session-projection'
import type { SandboxMode } from '@bld/bld-sandbox'
import NodeRuntime from '../src/index.ts'
import type { Config } from '../src/index.ts'

type Policy = { mode?: SandboxMode; workspaceRoot?: string }

/** Mount the provider with its exact configuration, without the per-call default that `mountRuntime` adds. */
export async function mountConfiguredRuntime(ctx: Context, config: Config, policy: Policy = {}) {
  onTestFinished(async () => { await ctx.fiber.dispose() })
  if (!ctx.get('sessions')) await ctx.plugin(SessionStore)
  if (!ctx.get('fs')) await ctx.plugin(FileSystem)
  if (!ctx.get('subprocess')) await ctx.plugin(Subprocess)
  if (!ctx.get('sandbox')) await ctx.plugin(Sandbox, {})
  if (!ctx.get('sessionData')) await ctx.plugin(PersistedSessionDataService)
  if (!ctx.get('sessionProjections')) await ctx.plugin(SessionProjections)
  if (!ctx.get('sandboxPolicy')) await ctx.plugin(SandboxPolicy, { mode: 'danger-full-access', ...policy })
  const fiber = await ctx.plugin(NodeRuntime, config)
  return { runtime: ctx.ptcRuntime as NodeRuntime, fiber }
}

/** Mount the provider; suites exercise function bodies unless the configuration names an execution mode. */
export async function mountRuntime(ctx: Context, config: Config = {}, policy: Policy = {}) {
  return mountConfiguredRuntime(ctx, { executionMode: 'per-call', ...config }, policy)
}
