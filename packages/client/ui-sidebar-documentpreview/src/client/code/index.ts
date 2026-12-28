/** Code preview metadata and document body registered through the public document extension points. */
import type { Context } from '@bld/cordis'
import { CODE_HIGHLIGHT_EXTENSIONS } from '@bld/bld-client-ui-primitives/client'
import type {} from '../index.ts'
import { CodeBody } from './CodeBody.tsx'
import { en, ja, es, fr, de, ru, pt, zh } from './locales.ts'

const ID = '@bld/bld-client-ui-sidebar-documentpreview/code'
const NS = 'sidebarCodePreview'

/**
 * Register localized code renderer metadata and the matching keyed document body.
 * @param ctx - owning plugin context.
 */
export function apply(ctx: Context): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }))
  const t = ctx.locale.bind(NS)
  ctx.effect(() => ctx.documentPreviews.register({
    id: ID,
    extensions: CODE_HIGHLIGHT_EXTENSIONS,
    priority: 'builtin',
    title: () => t('title'),
    loading: 'text-pages',
    wrap: true,
    sourceLines: true,
  }))
  ctx.effect(() => ctx.slots.inject('sidebar.right.tab.document', () => ctx.slots.register(
    { name: 'sidebar.right.tab.document', key: ID }, CodeBody,
  )))
}
