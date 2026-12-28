/** Host configuration for the account settings client. */
import type { Context } from '@bld/cordis'
import type {} from '@bld/bld-host-webserver'
import type {} from '@bld/bld-settings'
import { type ContactConfig, CONTACT_CONFIG_GLOBAL } from './contact-config.ts'
import { Config } from './config.ts'

export { Config }

/**
 * Publish public questionnaire options before browser plugins activate.
 * @param ctx - Host context collecting page initialization data.
 * @param config - validated deployment options.
 */
export function apply(ctx: Context, config: Config): void {
  ctx.inject(['settings'], (scope) => {
    scope.effect(() => scope.settings.configure({ auto: false }, ctx.fiber))
  })
  ctx.on('webserver/index-inject', (table) => {
    table.push({ kind: 'global', name: CONTACT_CONFIG_GLOBAL, value: {
      contactFormUrl: config.contactFormUrl, contactSource: config.contactSource,
    } satisfies ContactConfig })
  })
}
