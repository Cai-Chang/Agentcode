/** The package names the plugin manager protects, hides, orders, or marks experimental. */

/**
 * Plugin packages the plugin manager refuses to disable or remove, because management itself needs them; a bundle that
 * contains one is read-only as well. Removing a name drops only this `management-required` refusal; the manager's own
 * entry, installation-carried bundles, and unaddressable rows stay protected by their own rules.
 */
export const PROTECTED_PLUGINS: ReadonlySet<string> = new Set([
  '@bld/bld-plugin-manager', '@bld/cordis-plugin-loader',
  '@bld/cordis-plugin-include', '@bld/bld-api-gateway',
  '@bld/bld-host-webserver', '@bld/bld-client-modules',
  '@bld/bld-client-ui-plugin-manager',
  '@bld/bld-host-plugin-inventory', '@bld/bld-typert-registry',
  '@bld/bld-api-remotes', '@bld/bld-api-remote-access',
  '@bld/cordis-plugin-timer', '@bld/bld-client-connection',
  '@bld/bld-host-frontend-static', '@bld/bld-tools',
  '@bld/bld-hmr',
])

/**
 * Built-in profile bundles, the standalone worktree tool, and the execution host option,
 * which have no plugin manager page, also while enabled. Their Host availability and activation stay intact, so a deployment's
 * configuration still enables them.
 */
export const HIDDEN_BUNDLES: ReadonlySet<string> = new Set([
  '@bld/bld-base',
  '@bld/bld-web-app',
  '@bld/bld-desktop-host',
  '@bld/bld-headless',
  '@bld/bld-sdk-app',
  '@bld/bld-sdk-preset',
  '@bld/bld-acp-app',
  '@bld/bld-sdk-minimal',
  '@bld/bld-cua-mcp',
  '@bld/bld-experimental-tool-worktree',
  '@bld/bld-client-ui-exec-host',
])

/** Bundles whose plugin manager cards and details require the Desktop renderer. */
export const DESKTOP_ONLY_BUNDLES: ReadonlySet<string> = new Set([
  '@bld/bld-office-frame-forwarding-bundle',
])

/**
 * The optional bundles the plugin manager's main and More lists rank first, in this order. {@link MORE_BUNDLES}, not
 * this list, decides whether a bundle appears on the main list.
 */
export const EXTENSION_BUNDLES: readonly string[] = [
  '@bld/bld-experimental-voice-input-bundle',
  '@bld/bld-read-aloud-bundle',
  '@bld/bld-experimental-plugin-market-bundle',
  '@bld/bld-experimental-auto-review',
]

/**
 * The optional bundles the plugin manager's main list leaves out until the profile enables them; its More list,
 * which includes every eligible bundle, ranks them last in this order.
 */
export const MORE_BUNDLES: readonly string[] = [
  '@bld/bld-experimental-inspector-profile',
  '@bld/bld-timeline',
  '@bld/bld-experimental-terminal-bundle',
  '@bld/bld-experimental-cot-translation-bundle',
  '@bld/bld-experimental-session-search',
  '@bld/bld-experimental-session-titles-bundle',
  '@bld/bld-experimental-badge-skill-bundle',
  '@bld/bld-office-frame-forwarding-bundle',
  '@bld/bld-session-auto-resume',
  '@bld/bld-subagent-codex',
  '@bld/bld-subagent-claude-code',
]

/** Official bundles the plugin manager marks with the Experimental badge. */
export const EXPERIMENTAL_BUNDLES: ReadonlySet<string> = new Set([
  '@bld/bld-timeline',
  '@bld/bld-experimental-terminal-bundle',
  '@bld/bld-experimental-voice-input-bundle',
  '@bld/bld-read-aloud-bundle',
  '@bld/bld-experimental-auto-review',
  '@bld/bld-experimental-inspector-profile',
  '@bld/bld-experimental-forge-bundle',
  '@bld/bld-experimental-tool-worktree',
  '@bld/bld-experimental-cot-translation-bundle',
  '@bld/bld-experimental-session-search',
  '@bld/bld-experimental-session-titles-bundle',
  '@bld/bld-experimental-badge-skill-bundle',
  '@bld/bld-experimental-plugin-market-bundle',
  '@bld/bld-experimental-liveshare',
  '@bld/bld-session-auto-resume',
  '@bld/bld-client-ui-connectors',
  '@bld/bld-client-ui-exec-host',
  '@bld/bld-office-frame-forwarding-bundle',
])
