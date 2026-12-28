/** Platform-neutral assembly of generated Host Remote contributions. */

import type { Context } from '@bld/cordis'
import productAnalyticsRemote from '@bld/bld-client-product-analytics/remote'
export type {} from '@bld/bld-client-product-analytics/remote'
import agentPresetsRemote from '@bld/bld-agent-preset-registry/remote'
import userQuestionsRemote from '@bld/bld-user-questions/remote'
import commandsRemote from '@bld/bld-commands/remote'
import agentTeamsRemote from '@bld/bld-agent-team/remote'
export type {} from '@bld/bld-agent-team/remote'
import accountRemote from '@bld/bld-deepseek-account/remote'
import settingsControllerRemote from '@bld/bld-api-settings-controller/remote'
import officeKitRemote from '@bld/bld-office-kit/remote'
import goalsRemote from '@bld/bld-goal/remote'
import scheduleRemote from '@bld/bld-schedule/remote'
import llmRemote from '@bld/bld-llm/remote'
import dynamicRemote from '@bld/bld-cordis-host-runner/remote'
import pluginManagerRemote from '@bld/bld-plugin-manager/remote'
import mcpManagerRemote from '@bld/bld-mcp-manager/remote'
import toolResultsRemote from '@bld/bld-client-ui-trajectory/remote'
import pluginRegistryProbeRemote from '@bld/bld-client-ui-plugin-manager/remote'
import connectorAccountsRemote from '@bld/bld-client-ui-connector-account/remote'
import pluginMarketRemote from '@bld/bld-plugin-market/remote'
import actionCardsRemote from '@bld/bld-action-cards/remote'
import pluginRecommendationsRemote from '@bld/bld-plugin-recommendations/remote'
import pluginInventoryRemote from '@bld/bld-host-plugin-inventory/remote'
import messageFeedbackRemote from '@bld/bld-message-feedback/remote'
import permissionPresetsRemote from '@bld/bld-permission-presets/remote'
import sessionFeedbackRemote from '@bld/bld-command-feedback/remote'
import fileUploadsRemote from '@bld/bld-client-file-upload/remote'
import fileReferencesRemote from '@bld/bld-file-reference/remote'
import sessionReferencesRemote from '@bld/bld-session-reference/remote'
import subagentsRemote from '@bld/bld-subagent/remote'
import sessionStatusRemote from '@bld/bld-client-ui-session-status/remote'
export type {} from '@bld/bld-client-ui-session-status/remote'
import sessionRemote from '@bld/bld-api-session-controller/remote'
import jobRemote from '@bld/bld-api-job-controller/remote'
import workspaceRemote from '@bld/bld-api-workspace-controller/remote'
import terminalRemote from '@bld/bld-api-terminal-controller/remote'
import workspaceFilesRemote from '@bld/bld-api-workspace-files/remote'
import webRemote from '@bld/bld-web/remote'
import type { ClientRemote } from '@bld/bld-api-gateway/client'

export type { ClientRemote } from '@bld/bld-api-gateway/client'
export type {
  BundleDetail, BundleInfo, BundleRowInfo, ChangeResult, IncompatiblePlugin, InspectOptions, InstallBundleOptions, InstallSpecKind,
  ManagementError, PackageResult,
  PluginChange, PluginEntryId, PluginInfo, PluginInspectProblem, PluginInstallCancellation, PluginInstallFailureKind,
  PluginInstallLogChunk, PluginInstallProgress, PluginInstallRequestId, PluginRegistries, PluginSpecInspection,
  PluginUpdateProgress, PluginUpdateResult, PluginUpdateStep, PluginVersion, PluginVersionList, RegistryAttempt,
  ReadOnlyReason, Registry, RestartReason,
} from '@bld/bld-plugin-manager/types'
export type { McpManagedServerStatus, McpManagedServerView } from '@bld/bld-mcp-manager/types'
export type {} from '@bld/bld-plugin-manager/remote'
export type {} from '@bld/bld-mcp-manager/remote'
export type {} from '@bld/bld-client-ui-plugin-manager/remote'
export type {} from '@bld/bld-client-ui-connector-account/remote'
export type {} from '@bld/bld-client-ui-trajectory/remote'
export type {} from '@bld/bld-plugin-market/remote'
export type {} from '@bld/bld-action-cards/remote'
export type {} from '@bld/bld-plugin-recommendations/remote'
export type {
  MarketCompatibility, MarketIndexSummary, MarketInstallation, MarketInstallationStatus, MarketListingEntry, MarketListingVersion,
  MarketQuery, MarketSearchResult, MarketSort, PluginDetail, PluginDetailDocumentId, PluginDetailOrigin,
} from '@bld/bld-plugin-market/types'
export type { PluginInventorySnapshot } from '@bld/bld-host-plugin-inventory/types'
export type {} from '@bld/bld-agent-preset-registry/remote'
export type {} from '@bld/bld-user-questions/remote'
export type {} from '@bld/bld-commands/remote'
export type {} from '@bld/bld-web/remote'
export type {} from '@bld/bld-api-settings-controller/remote'
export type {} from '@bld/bld-deepseek-account/remote'
export type {} from '@bld/bld-goal/remote'
export type {} from '@bld/bld-schedule/remote'
export type {} from '@bld/bld-office-kit/remote'
export type {} from '@bld/bld-llm/remote'
export type {} from '@bld/bld-host-plugin-inventory/remote'
export type {} from '@bld/bld-message-feedback/remote'
export type {} from '@bld/bld-permission-presets/remote'
export type {} from '@bld/bld-command-feedback/remote'
export type {} from '@bld/bld-client-file-upload/remote'
export type {} from '@bld/bld-file-reference/remote'
export type {} from '@bld/bld-session-reference/remote'
export type {} from '@bld/bld-subagent/remote'
export type * from '@bld/bld-subagent/client'
export type {} from '@bld/bld-api-session-controller/remote'
export type * from '@bld/bld-api-session-controller/types'
export type {} from '@bld/bld-api-job-controller/remote'
export type * from '@bld/bld-api-job-controller/types'
export type {} from '@bld/bld-api-workspace-controller/remote'
export type * from '@bld/bld-api-workspace-controller/types'
export type {} from '@bld/bld-api-workspace-files/remote'
export type * from '@bld/bld-api-workspace-files/types'
export type {} from '@bld/bld-api-terminal-controller/remote'
export type * from '@bld/bld-api-terminal-controller/types'
// The forwarded-event allowlist's selection seat: without it in the consumer's
// compilation face `TypertRemoteEvent` is `never` and every `$on` call fails.
export type { ApiRemoteForwardedEvent } from '../types.ts'
// The owner packages' client-safe `./types` exports supply the `Events`
// signatures `$on` hands to a listener, so a consumer reads the very
// declaration the Host emits rather than a flattened restatement of it.
export type {} from '@bld/bld-commands/types'
export type {} from '@bld/bld-web/types'
export type {} from '@bld/bld-cordis-host-runner/types'
export type {} from '@bld/bld-credentials/types'
export type {} from '@bld/bld-llm/types'
export type {} from '@bld/bld-agent-preset-registry/types'
export type {} from '@bld/bld-permission-presets/types'
export type {} from '@bld/bld-settings/types'
export type {} from '@bld/bld-user-approval/types'
export type {} from '@bld/bld-user-questions/types'
export type {} from '@bld/bld-api-session-controller/types'

/**
 * The carrier's Client-facing types, re-exported so a business package names one
 * assembly package instead of both this facade and the Connection plugin. Type-only:
 * the carrier's runtime values stay behind their own module edge.
 */
export type {
  ConnectionHandle, ConnectionSinks, ContentBlock,
  MessageId,
  RpcId, RpcRequest, RpcResponse, RpcResult, SessionId,
  StreamChunk,
} from '@bld/bld-client-connection/client'
export type {} from '@bld/bld-api-gateway/client'
export type {} from '@bld/bld-cordis-host-runner/remote'

// The payload vocabulary of the selected namespaces, re-exported so a Client
// contribution can name what it sends and receives without importing a Host
// package: this assembly is the one place both planes legitimately meet.
export type {
  ApprovalRequestId,
  CordisHalfState,
  CordisDynamicPackageId,
  CordisDynamicPluginId,
  CordisDynamicPluginRunId,
  CordisDynamicRunMode,
  CordisInspectMethodManifest,
  CordisInspectPlatform,
  CordisInspectProviderManifest,
  CordisInspectProviderView,
  CordisInspectQueryRequest,
  CordisInspectQueryResolution,
  CordisInspectQueryResolved,
  CordisInspectRequestId,
  CordisInspectResolveAck,
  CordisRunDiagnostic,
  CordisRunStatus,
  DynamicCordisClientSource,
  DynamicCordisHostHalfResult,
  DynamicCordisInventoryRow,
  DynamicCordisInvokeResult,
  DynamicCordisPackage,
  DynamicCordisRequestResolved,
  DynamicCordisResolveAck,
  DynamicCordisRetracted,
  DynamicCordisRunRequest,
  DynamicCordisRunResolution,
  DynamicCordisRunAttempt,
  DynamicCordisRunResponse,
  DynamicCordisStopResponse,
  DynamicCordisUndefineReceipt,
  RequestRunOutcome,
} from '@bld/bld-cordis-host-runner/types'
// Credential state vocabulary for the credentials namespace (values never ride it).
export type { CredentialInfo } from '@bld/bld-credentials/types'
// Redacted namespace vocabulary for the settings namespace (secrets never ride
// it). It travels with its seam, whose `./types` the Client face already reads.
export type {
  SettingsDescribeValue, SettingsNamespaceView, SettingsPathOpView, SettingsSecretView,
} from '@bld/bld-settings/types'
// Provider registry and discovery vocabulary for the llm namespace.
export type {
  LlmConfigurableProvider, LlmDiscoveredModel,
  LlmModelDiscoveryRequest, LlmNativeAuth, LlmProviderInfo,
} from '@bld/bld-llm/types'
// Reference-discovery result vocabulary for the fileReferences and
// sessionReferenceResolver namespaces.
export type { FileReferenceCandidate } from '@bld/bld-file-reference/types'
export type { SessionReferenceMentionCandidate } from '@bld/bld-session-reference/types'

// The Remote failure vocabulary, re-exported so business packages keep naming
// this assembly alone. Types only: a value export would make spec imports load
// this module's owner /remote artifacts; specs take RemoteError from
// dsh-client-test-runtime instead.
export type {
  RemoteErrorCode, RemoteErrorDetailsMap, RemoteFailure, RemoteResult,
} from '@bld/bld-typert-protocol'
export type { RemoteHostFacts } from '@bld/bld-api-gateway/client'

declare module '@bld/cordis' {
  interface Context {
    /** Generated Remote namespaces selected by this Client assembly. */
    remote: ClientRemote
  }
}

/** Required service: the typed Client Remote contribution mount. */
export const inject = ['remote']

/**
 * Mount the Host capabilities explicitly selected for this Client assembly.
 * @param ctx - Client Cordis root carrying the typed API service.
 * @returns disposer after every selected Remote namespace is ready.
 */
export async function apply(ctx: Context): Promise<() => Promise<void>> {
  const disposers: Array<() => Promise<void>> = []
  try {
    for (const contribution of [
      productAnalyticsRemote, agentPresetsRemote, commandsRemote, agentTeamsRemote, settingsControllerRemote, accountRemote,
      goalsRemote, llmRemote, dynamicRemote, scheduleRemote,
      pluginInventoryRemote, pluginManagerRemote, mcpManagerRemote, pluginMarketRemote, pluginRegistryProbeRemote,
      connectorAccountsRemote,
      toolResultsRemote,
      messageFeedbackRemote, sessionFeedbackRemote,
      fileUploadsRemote, fileReferencesRemote, sessionReferencesRemote,
      permissionPresetsRemote, subagentsRemote, sessionRemote, sessionStatusRemote, jobRemote,
      workspaceRemote, workspaceFilesRemote, terminalRemote,
      officeKitRemote, userQuestionsRemote, webRemote, actionCardsRemote, pluginRecommendationsRemote,
    ]) {
      disposers.push(await ctx.remote.$mount(contribution))
    }
  } catch (error) {
    for (const dispose of disposers.reverse()) await dispose()
    throw error
  }
  // Unwound in reverse mount order, so a namespace never outlives one mounted
  // after it.
  return async () => {
    for (const dispose of disposers.reverse()) await dispose()
  }
}
