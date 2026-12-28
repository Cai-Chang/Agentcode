/** Official Beiliande occupants: the sidebar brand slots without a large home watermark. */
import type { Context as ClientContext } from '@bld/cordis'
import type {} from '@bld/bld-client-ui-renderer/client'
import type {} from '@bld/bld-client-ui-sidebar/client'
import { OfficialBrandMark, OfficialBrandName } from './Brand.tsx'

/** Required services: the UI slot registry. */
export const inject = ['slots']

/**
 * Fill official Beiliande sidebar artwork while keeping the empty home canvas clean.
 * @param ctx - Client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.slots.inject('sidebar.brand.mark', () =>
    ctx.slots.inject('sidebar.brand.name', function* () {
      yield ctx.slots.register({ name: 'sidebar.brand.mark' }, OfficialBrandMark)
      yield ctx.slots.register({ name: 'sidebar.brand.name' }, OfficialBrandName)
    }))
}
