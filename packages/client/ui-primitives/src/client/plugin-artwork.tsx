/**
 * Fixed-palette plugin artwork for the plugin management surfaces. Unlike the
 * ic_ds_* set these glyphs carry their own brand colors instead of riding
 * currentColor; all draw on a 36×36 viewBox and take {size, className}.
 */
import type { IconProps } from './icons/props.ts'

/** Slate-and-emerald rounded terminal badge for plugin cards and sidebar guide entries. */
export const PluginArtworkTerminal = ({ size = 36, className }: IconProps) => (
  <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="3" y="3" width="30" height="30" rx="8" fill="#0F172A" />
    <rect x="4" y="4" width="28" height="28" rx="7" stroke="#334155" strokeWidth="1.2" />
    <path d="M11 13.5L16.5 18L11 22.5" stroke="#34D399" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M19.5 22.5H25" stroke="#93C5FD" strokeWidth="2.6" strokeLinecap="round" />
  </svg>
)

/** Agent-loop plugin artwork (geometric hexagonal cycle in Beiliande navy/cobalt/coral). */
export const PluginArtworkLoop = ({ size = 36, className }: IconProps) => (
  <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="3" y="3" width="30" height="30" rx="8" fill="#EEF2FF" />
    <path d="M18 9.5C22.6944 9.5 26.5 13.3056 26.5 18C26.5 19.86 25.9 21.58 24.88 22.98" stroke="#1E3A8A" strokeWidth="2.4" strokeLinecap="round" />
    <path d="M23.5 19.8L25.1 23.4L28.5 21.6" stroke="#1E3A8A" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M18 26.5C13.3056 26.5 9.5 22.6944 9.5 18C9.5 16.14 10.1 14.42 11.12 13.02" stroke="#2563EB" strokeWidth="2.4" strokeLinecap="round" />
    <path d="M12.5 16.2L10.9 12.6L7.5 14.4" stroke="#2563EB" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="18" cy="18" r="2.8" fill="#E11D48" />
  </svg>
)

/** Subagent plugin artwork (connected orchestrator & worker nodes). */
export const PluginArtworkSubagent = ({ size = 36, className }: IconProps) => (
  <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="3" y="3" width="30" height="30" rx="8" fill="#EFF6FF" />
    <path d="M18 14.5V18.5M18 18.5L12.5 22M18 18.5L23.5 22" stroke="#93C5FD" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="13.5" y="8" width="9" height="7" rx="2.2" fill="#1E3A8A" />
    <rect x="8" y="21" width="8.5" height="6.5" rx="2" fill="#2563EB" />
    <rect x="19.5" y="21" width="8.5" height="6.5" rx="2" fill="#0D9488" />
  </svg>
)

/** Web-search plugin artwork (clean globe + search lens in navy & teal). */
export const PluginArtworkSearch = ({ size = 36, className }: IconProps) => (
  <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="3" y="3" width="30" height="30" rx="8" fill="#ECFEFF" />
    <circle cx="16.5" cy="16.5" r="7" stroke="#1E3A8A" strokeWidth="2.4" />
    <path d="M10 16.5H23M16.5 9.5C18.3 11.4 19.2 13.8 19.2 16.5C19.2 19.2 18.3 21.6 16.5 23.5C14.7 21.6 13.8 19.2 13.8 16.5C13.8 13.8 14.7 11.4 16.5 9.5Z" stroke="#0D9488" strokeWidth="1.6" />
    <path d="M21.8 21.8L26.8 26.8" stroke="#2563EB" strokeWidth="2.8" strokeLinecap="round" />
  </svg>
)

/** Default plugin artwork for plugins without one of their own (modular cube grid). */
export const PluginArtworkDefault = ({ size = 36, className }: IconProps) => (
  <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="3" y="3" width="30" height="30" rx="8" fill="#F1F5F9" />
    <rect x="9" y="9" width="8" height="8" rx="2" fill="#1E3A8A" />
    <rect x="19" y="9" width="8" height="8" rx="2" fill="#2563EB" />
    <rect x="9" y="19" width="8" height="8" rx="2" fill="#64748B" />
    <rect x="19" y="19" width="8" height="8" rx="2" fill="#E11D48" />
  </svg>
)
