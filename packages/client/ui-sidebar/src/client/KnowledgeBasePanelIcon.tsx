/** Custom sidebar icon for the Enterprise Knowledge Base panel. */
import type { SidebarPanelIconOwnerProps } from './contract/slots.ts'

/**
 * Render the Enterprise Knowledge Base glyph for the sidebar panel entry.
 * @param props - Size and active state provided by the sidebar icon factory.
 * @returns The SVG glyph.
 */
export function KnowledgeBasePanelIcon({ size }: SidebarPanelIconOwnerProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3.5 4.75A1.75 1.75 0 0 1 5.25 3H15a1.5 1.5 0 0 1 1.5 1.5v11a1.5 1.5 0 0 1-1.5 1.5H5.25A1.75 1.75 0 0 1 3.5 15.25V4.75Z" />
      <path d="M6.75 3v14" />
      <path d="M9.75 7.25h4" />
      <path d="M9.75 10.5h4" />
    </svg>
  )
}
