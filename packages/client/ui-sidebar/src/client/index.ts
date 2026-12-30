/** Registers the sidebar shell and global panel navigation. */
import type {} from '@bld/bld-client-product-analytics/client'
import type { Context as ClientContext } from '@bld/cordis'
import { createSnapshotStore } from '@bld/bld-client-store'
import { resolveSlotLabel } from '@bld/bld-client-ui-slots/client'
import type { MainPanelId } from '@bld/bld-client-ui-layout/client'
// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@bld/bld-client-locale/client'
// Type-only: pulls the SlotRegistry service merge (ctx.slots).
import type {} from '@bld/bld-client-ui-renderer/client'
// Type-only: pulls the Session root standard-props merge.
import type {} from '@bld/bld-client-ui-session/client'
import type { SidebarPanelMetadata, SidebarRootInjected, SidebarSectionInjected } from './contract/slots.ts'
import { createPanelPins } from './panel-pins.ts'
import { HeaderLeadingControls } from './HeaderLeadingControls.tsx'
import { SidebarRoot } from './SidebarRoot.tsx'
import { PanelIcon, PanelTrailing } from './PanelIcon.tsx'
import { EnterpriseAdminPanel, KnowledgeBasePanel } from './KnowledgeBasePanel.tsx'
import { KnowledgeBasePanelIcon } from './KnowledgeBasePanelIcon.tsx'
import { EnterpriseAdminPanelIcon } from './EnterpriseAdminPanelIcon.tsx'
import { EnterpriseLoginOverlay } from './EnterpriseLoginOverlay.tsx'
import { getEnterpriseAuthState, subscribeEnterpriseAuth } from './enterprise-auth.ts'
import { en, ja, es, fr, de, ru, pt, zh, type SidebarKey } from './locales.ts'

export type {
  SidebarBrandMarkOwnerProps, SidebarBrandNameOwnerProps, SidebarFooterActionOwnerProps,
  SidebarPanelActionEntry, SidebarPanelActionsOwnerProps, SidebarPanelIconOwnerProps, SidebarPanelMetadata,
  SidebarRootComponentProps, SidebarRootInjected, SidebarSectionOwnerProps, SidebarSessionActionOwnerProps,
  SidebarSettingsOwnerProps, SectionScroller, SidebarSectionHookContext, SidebarSectionInjected, UseSectionScroller,
} from './contract/slots.ts'
export type { SidebarKey } from './locales.ts'
export { EnterpriseAccountFooter, type EnterpriseAccountFooterProps } from './EnterpriseAccountFooter.tsx'

/** The section occupant receives the scroller hook from each render's hookContext. */
const SIDEBAR_SECTION_INJECT: SidebarSectionInjected = {
  hooks: { sectionScroller: (_standard, { useSectionScroller }) => useSectionScroller },
}

declare module '@bld/bld-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Sidebar controls and global panel copy. */
    sidebar: SidebarKey
  }
}

/** Dictionary namespace owned by this plugin. */
const NS = 'sidebar'

interface WorkspaceNavigation {
  startSession(workspaceId?: Parameters<SidebarRootInjected['startSession']>[0]): void
}

/** Services required by the sidebar plugin. */
export const inject = ['slots', 'layout', 'uiWorkspace', 'locale', 'shortcuts']

/** Registers the sidebar shell and its service callbacks.
 * @param ctx - Client root context.
 */
export function apply(ctx: ClientContext): void {
  const workspaceNavigation = ctx.get('uiWorkspace') as unknown as WorkspaceNavigation
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'ui-sidebar: dictionaries')
  const panels = createSnapshotStore<readonly SidebarPanelMetadata[]>([])
  const syncPanels = (): void => {
    const next = ctx.slots.entriesOfSlot('sidebar.panellist').map(({ options }) => {
      // The list registration requires an id; StoredEntry erases the slot kind.
      const id = options.id as MainPanelId
      return { id, order: options.order ?? 0, label: resolveSlotLabel(options.label) ?? id }
    }).sort((a, b) => a.order - b.order)
    const previous = panels.getSnapshot()
    if (previous.length === next.length && previous.every((panel, index) => {
      const candidate = next[index] as SidebarPanelMetadata
      return panel.id === candidate.id && panel.order === candidate.order && panel.label === candidate.label
    })) return
    panels.set(next)
  }
  ctx.effect(() => ctx.slots.subscribe('sidebar.panellist', syncPanels), 'ui-sidebar: panel entries')
  ctx.effect(() => ctx.locale.subscribe(syncPanels), 'ui-sidebar: panel labels')
  ctx.effect(() => subscribeEnterpriseAuth(syncPanels), 'ui-sidebar: enterprise role label')
  const panelPins = createPanelPins()
  const entryActions = {
    getSnapshot: () => ctx.slots.entriesOfSlot('sidebar.panellist.actions').length > 0,
    subscribe: (listener: () => void) => ctx.slots.subscribe('sidebar.panellist.actions', listener),
  }

  const injectProps = (): SidebarRootInjected => ({
    // The shell's New Session button rides the Workspace UI's shared action
    // (current Session Workspace, then recent Workspace).
    startSession: (workspaceId) => { workspaceNavigation.startSession(workspaceId) },
    toggleSidebar: () => { ctx.layout.toggleSidebar() },
    selectPanel: (id) => { ctx.layout.selectPanel(id) },
    setPinned: panelPins.setPinned,
    trackEntryClick: (attributes) => { ctx.get('productAnalytics')?.track('sidebar_menu_click', attributes) },
    hooks: { panels, shortcuts: ctx.shortcuts.catalog, entryPins: panelPins.unpinned, entryActions },
  })
  ctx.slots.inject('sidebar', function* () {
    yield ctx.slots.registerFactory({
      name: 'sidebar.panel.icon', scope: 'root', inline: true,
      children: { 'sidebar.panellist': { kind: 'list', scope: 'root' } },
    }, PanelIcon)
    yield ctx.slots.registerFactory({
      name: 'sidebar.panel.trailing', scope: 'root', inline: true,
      children: { 'sidebar.panellist.trailing': { kind: 'list', scope: 'root', inline: true } },
    }, PanelTrailing)
    yield ctx.slots.register({
      name: 'sidebar',
      locale: NS,
      children: {
        'sidebar.brand.mark': { kind: 'single', scope: 'root' },
        'sidebar.brand.name': { kind: 'single', scope: 'root' },
        'sidebar.toggle.badge': { kind: 'single', scope: 'root' },
        'sidebar.panellist.actions': { kind: 'list', scope: 'root' },
        'sidebar.workspaces': { kind: 'single', scope: 'root', inject: SIDEBAR_SECTION_INJECT },
        'sidebar.settings': { kind: 'single', scope: 'root' },
        'sidebar.footer.action': { kind: 'list', scope: 'root' },
        'sidebar.session.action': { kind: 'hoc', scope: 'root' },
      },
      inject: injectProps,
    }, SidebarRoot)
  })
  // macOS desktop hides the collapsed sidebar entirely, so the open/New
  // Session controls move into the frame's window-chrome seat beside the
  // traffic lights; the occupant reuses the shell's injected actions, and
  // the AppFrame mounts the seat only while the column is fully hidden.
  ctx.slots.inject('shell.leading', () => ctx.slots.register({
    name: 'shell.leading',
    locale: NS,
    inject: injectProps,
  }, HeaderLeadingControls))

  // Register the native Enterprise Knowledge Base panel in the left sidebar and main pane.
  const t = ctx.locale.bind(NS)
  const KB_PANEL_ID = 'knowledge-base' as MainPanelId
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: KB_PANEL_ID,
    locale: NS,
  }, KnowledgeBasePanel))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: KB_PANEL_ID,
    order: 2,
    label: () => t('kb.panel'),
    locale: NS,
  }, KnowledgeBasePanelIcon))
  // Register the separated Enterprise Management Console (Models/Usage, Org/Users, Audit).
  const ADMIN_PANEL_ID = 'enterprise-admin' as MainPanelId
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: ADMIN_PANEL_ID,
    locale: NS,
  }, EnterpriseAdminPanel))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: ADMIN_PANEL_ID,
    order: 3,
    label: () => (getEnterpriseAuthState().user?.role === 'super_admin' ? t('kb.adminPanel') : t('kb.accountPanel')),
    locale: NS,
  }, EnterpriseAdminPanelIcon))
  // Mount the full-screen enterprise login gate in root `shell.overlay` so
  // collapsing the sidebar or resizing the window can never bypass authentication.
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay',
    id: 'enterprise-login-gate',
    locale: NS,
  }, EnterpriseLoginOverlay))
  syncPanels()
}
