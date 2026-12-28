/** Static Browser tab type and guide declaration. */
import type { ShortcutCommandId } from '@bld/bld-client-shortcuts/client'
import type { TranslateNS } from '@bld/bld-client-locale/client'
import { GuideArtworkBrowser } from '@bld/bld-client-ui-primitives/client'
import type { SidebarRightTabDefinition } from '@bld/bld-client-ui-sidebar-right/client'
import type {} from './locales.ts'

/** Browser tab kind. */
export const BROWSER_KIND = 'browser'

/** Browser implementation identity and keyed Slot dispatch key. */
export const BROWSER_ID = '@bld/bld-client-ui-sidebar-browser'

/** Build the Browser type with locale-live copy. */
export function browserDefinition(t: TranslateNS<'sidebarBrowser'>): SidebarRightTabDefinition {
  return {
    id: BROWSER_ID,
    kind: BROWSER_KIND,
    multiple: true,
    priority: 'builtin',
    title: () => t('type.label'),
    guide: [{
      id: 'new', commandId: 'browser.new' as ShortcutCommandId, order: 30, title: () => t('guide.title'),
      description: () => t('guide.description'), icon: GuideArtworkBrowser,
    }],
  }
}
