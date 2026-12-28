/** Agent Teams glyph contributed to the composer model seat. */
import { IconAgentsOutlineRegular } from '@bld/bld-client-ui-primitives/client'
import type { PropsRuntime } from '@bld/bld-client-ui-slots/client'
import type {} from '@bld/bld-client-ui-model-selection/client'

/**
 * Render the Agent Teams glyph in the composer model seat's Team icon slot.
 * @param props - slot owner share with the square icon size in CSS pixels.
 * @returns the inline Teams icon.
 */
export function TeamModelIcon({ size }: Pick<PropsRuntime<'conversation.input.model.teamIcon'>, 'size'>) {
  return <IconAgentsOutlineRegular size={size} />
}
