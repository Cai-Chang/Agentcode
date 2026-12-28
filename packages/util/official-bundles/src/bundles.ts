/** The bundle package names the dsh installation selects, offers, installs on demand, or retires. */

/** Installation-owned defaults used when a shipped profile is first opened. */
export interface ProfileTemplate {
  /** Ordered bundle layer list. */
  bundles: readonly string[]
}

/** The shipped profile templates auto-initialized on first use, by name. */
export const PROFILE_TEMPLATES = {
  acp: {
    bundles: ['@bld/bld-base', '@bld/bld-acp-app'],
  },
  web: {
    bundles: ['@bld/bld-base', '@bld/bld-web-app'],
  },
  headless: {
    bundles: ['@bld/bld-base', '@bld/bld-headless'],
  },
  sdk: {
    bundles: ['@bld/bld-base', '@bld/bld-sdk-app'],
  },
  'sdk-preset': {
    bundles: ['@bld/bld-base', '@bld/bld-sdk-app', '@bld/bld-sdk-preset'],
  },
  'sdk-minimal': {
    bundles: ['@bld/bld-sdk-minimal'],
  },
  'cua-mcp': {
    bundles: ['@bld/bld-cua-mcp'],
  },
} as const satisfies Record<string, ProfileTemplate>

/**
 * Installation-owned bundle tuples that an earlier release wrote into a shipped profile; app-boot replaces an exact
 * match with the {@link PROFILE_TEMPLATES} entry of the same name and leaves every other list untouched.
 */
export const INSTALLATION_OWNED_PROFILE_TUPLES: Readonly<Record<string, readonly string[]>> = {
  headless: ['@bld/bld-base', '@bld/bld-web-app', '@bld/bld-headless'],
}

/** Bundles an earlier release shipped and the installation no longer carries; app-boot removes them from profiles. */
export const RETIRED_BUNDLES: ReadonlySet<string> = new Set([
  // The Web composition mounts Schedule itself
  // ([upgrade guide](../../../../docs/upgrade-guide/v0.2.0-rc.2/schedule-bundle-retired/guide.md)).
  '@bld/bld-experimental-schedule-bundle',
  '@bld/bld-experimental-agent-team-profile',
  '@bld/bld-experimental-ralph-bundle',
  // The Web composition mounts personalized recommendations itself
  // ([upgrade guide](../../../../docs/upgrade-guide/v0.2.2-rc.5/personalized-recommendations-bundle-retired/guide.md)).
  '@bld/bld-personalized-recommendations',
  // The Web composition mounts the DeepSeek chat import row itself; the package stays installed as its plugin
  // ([upgrade guide](../../../../docs/upgrade-guide/v0.2.3-alpha.4/deepseek-chat-import-bundle-retired/guide.md)).
  '@bld/bld-deepseek-chat-import',
])

/** The bundle list a `dsh plugin` init uses for a name with no shipped template. */
export const DEFAULT_PROFILE_BUNDLES: readonly string[] = ['@bld/bld-base']

/**
 * The bundles the dsh installation ships for a person to switch on: each a
 * runtime dependency of the installation that declares `dsh.bundle.patch`,
 * an `icon`, and `./locale/*.json` display metadata, selected by no shipped
 * template, and offered switched off by the plugin manager when listed
 * ([rationale](../../../../.agents/notes/archived/process/2026-09-15-shipped-optional-bundles.md),
 * [admission](../../../../.agents/notes/implemented/architecture/2026-09-21-experimental-capabilities-as-optional-bundles.md)).
 */
export const OPTIONAL_BUNDLES = [
  '@bld/bld-timeline',
  '@bld/bld-office-frame-forwarding-bundle',
  '@bld/bld-experimental-session-search',
  '@bld/bld-experimental-terminal-bundle',
  '@bld/bld-experimental-badge-skill-bundle',
  '@bld/bld-experimental-session-titles-bundle',
  '@bld/bld-experimental-voice-input-bundle',
  '@bld/bld-read-aloud-bundle',
  '@bld/bld-experimental-cot-translation-bundle',
  '@bld/bld-experimental-auto-review',
  '@bld/bld-experimental-inspector-profile',
  '@bld/bld-experimental-liveshare',
  '@bld/bld-experimental-plugin-market-bundle',
  '@bld/bld-experimental-tool-worktree',
  '@bld/bld-experimental-forge-bundle',
  '@bld/bld-session-auto-resume',
  '@bld/bld-client-ui-connectors',
  '@bld/bld-client-ui-exec-host',
] as const satisfies readonly string[]

/** Public DSH release members available through the ordinary on-demand bundle installer. */
export const ON_DEMAND_BUNDLES = [
  '@bld/bld-subagent-claude-code',
  '@bld/bld-subagent-codex',
] as const satisfies readonly string[]

/**
 * The official connector bundles: public DSH release members published at the DSH version and installed separately.
 * The installation does not ship them, and the plugin manager does not list one until a profile installs it.
 * `OFFICIAL_CONNECTOR_CATALOG` embeds their metadata in this order.
 */
export const CONNECTOR_BUNDLES = [
  '@bld/bld-feishu',
  '@bld/bld-wecom',
  '@bld/bld-dingtalk',
  '@bld/bld-tencent-meeting',
  '@bld/bld-notion',
  '@bld/bld-tencent-docs',
  '@bld/bld-linear',
] as const satisfies readonly string[]
