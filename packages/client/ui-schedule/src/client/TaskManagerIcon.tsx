/** Decorative occupant for the task-manager sidebar entry. */
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'

/**
 * Render the Beiliande automation bolt-loop glyph at the size the sidebar asks for.
 * @param props - the sidebar's icon share: the requested edge and whether the panel is selected.
 * @returns decorative automation icon.
 */
export function TaskManagerIcon({ size }: PropsRuntime<'sidebar.panellist'>) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11.2 2.5L5.8 10.6h4.1l-1.1 6.9 5.4-8.1h-4.1l1.1-6.9z" />
    </svg>
  )
}
