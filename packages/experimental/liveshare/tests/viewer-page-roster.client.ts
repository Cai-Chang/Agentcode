/**
 * Test-only client roster of the assembled viewer page.
 *
 * A served viewer page is the owner's own Web shell with the owner's client plugins; this roster is the
 * subset the viewer page specs need: the wire plugin, the Gateway, remote access, the Session/Workspace controllers,
 * Session status, the menu service, presentation plugins, and the Liveshare `./client` face, which mounts the viewer
 * surfaces when the carrier names a share. Every row is the package's own `/client` face registered as a module-table
 * factory. It must be imported only after {@link prepareViewerRemoteFaces} answered the generated
 * `/remote` faces these plugins import.
 *
 * @module @bld/bld-experimental-liveshare/tests/viewer-page-roster
 */

import * as apiGateway from '@bld/bld-api-gateway/client'
import * as apiRemoteAccess from '@bld/bld-api-remote-access/client'
import * as apiRemotes from '@bld/bld-api-remotes/client'
import * as apiSessionController from '@bld/bld-api-session-controller/client'
import * as apiWorkspaceController from '@bld/bld-api-workspace-controller/client'
import * as clientConnection from '@bld/bld-client-connection/client'
import * as clientFileUpload from '@bld/bld-client-file-upload/client'
import * as clientLocale from '@bld/bld-client-locale/client'
import * as clientModules from '@bld/bld-client-modules/client'
import * as clientResources from '@bld/bld-client-resources/client'
import * as clientShortcuts from '@bld/bld-client-shortcuts/client'
import * as uiAttachment from '@bld/bld-client-ui-attachment/client'
import * as uiChat from '@bld/bld-client-ui-chat/client'
import * as uiContextMenu from '@bld/bld-client-ui-context-menu/client'
import * as uiConversation from '@bld/bld-client-ui-conversation/client'
import * as uiDeliverables from '@bld/bld-client-ui-deliverables/client'
import * as uiFileDrag from '@bld/bld-client-ui-file-drag/client'
import * as uiLayout from '@bld/bld-client-ui-layout/client'
import * as uiRenderer from '@bld/bld-client-ui-renderer/client'
import * as uiResponsive from '@bld/bld-client-ui-responsive/client'
import * as uiSession from '@bld/bld-client-ui-session/client'
import * as uiSessionStatus from '@bld/bld-client-ui-session-status/client'
import * as uiSettings from '@bld/bld-client-ui-settings/client'
import * as uiSidebar from '@bld/bld-client-ui-sidebar/client'
import * as uiSidebarRight from '@bld/bld-client-ui-sidebar-right/client'
import * as uiTheme from '@bld/bld-client-ui-theme/client'
import * as uiTool from '@bld/bld-client-ui-tool/client'
import * as uiTrajectory from '@bld/bld-client-ui-trajectory/client'
import * as uiWorkspace from '@bld/bld-client-ui-workspace/client'
import * as typertRegistry from '@bld/bld-typert-registry/client'
import * as liveshare from '../src/client/index.ts'

/** One module-table row: the entry id the Loader creates, and that plugin's client exports. */
export interface ViewerPageRosterRow {
  readonly id: string
  readonly exports: Readonly<Record<string, unknown>>
}

/** Entry id of the module-system bootstrap whose exports the facade hands to the module system. */
export const VIEWER_PAGE_BOOTSTRAP_ID = '@bld/bld-client-modules'

/** The viewer page roster; Cordis composes these entries by service injection, so order is irrelevant. */
export const VIEWER_PAGE_ROSTER: readonly ViewerPageRosterRow[] = [
  { id: '@bld/bld-typert-registry', exports: typertRegistry },
  { id: '@bld/bld-experimental-liveshare', exports: liveshare },
  { id: VIEWER_PAGE_BOOTSTRAP_ID, exports: clientModules },
  { id: '@bld/bld-client-connection', exports: clientConnection },
  { id: '@bld/bld-api-gateway', exports: apiGateway },
  { id: '@bld/bld-api-remote-access', exports: apiRemoteAccess },
  { id: '@bld/bld-api-remotes', exports: apiRemotes },
  { id: '@bld/bld-api-session-controller', exports: apiSessionController },
  { id: '@bld/bld-api-workspace-controller', exports: apiWorkspaceController },
  { id: '@bld/bld-client-file-upload', exports: clientFileUpload },
  { id: '@bld/bld-client-locale', exports: clientLocale },
  { id: '@bld/bld-client-resources', exports: clientResources },
  { id: '@bld/bld-client-shortcuts', exports: clientShortcuts },
  { id: '@bld/bld-client-ui-renderer', exports: uiRenderer },
  { id: '@bld/bld-client-ui-theme', exports: uiTheme },
  { id: '@bld/bld-client-ui-settings', exports: uiSettings },
  { id: '@bld/bld-client-ui-layout', exports: uiLayout },
  { id: '@bld/bld-client-ui-responsive', exports: uiResponsive },
  { id: '@bld/bld-client-ui-session', exports: uiSession },
  { id: '@bld/bld-client-ui-session-status', exports: uiSessionStatus },
  { id: '@bld/bld-client-ui-sidebar', exports: uiSidebar },
  { id: '@bld/bld-client-ui-conversation', exports: uiConversation },
  { id: '@bld/bld-client-ui-chat', exports: uiChat },
  { id: '@bld/bld-client-ui-context-menu', exports: uiContextMenu },
  { id: '@bld/bld-client-ui-tool', exports: uiTool },
  { id: '@bld/bld-client-ui-attachment', exports: uiAttachment },
  { id: '@bld/bld-client-ui-file-drag', exports: uiFileDrag },
  { id: '@bld/bld-client-ui-sidebar-right', exports: uiSidebarRight },
  { id: '@bld/bld-client-ui-trajectory', exports: uiTrajectory },
  { id: '@bld/bld-client-ui-deliverables', exports: uiDeliverables },
  { id: '@bld/bld-client-ui-workspace', exports: uiWorkspace },
]
