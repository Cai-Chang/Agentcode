/**
 * Display-layer brand normalization for plugin titles, descriptions, and overview docs.
 * Keeps underlying npm package names and Cordis identifiers untouched for full compatibility.
 * @module ui-plugin-manager/brand-sanitize
 */

/**
 * Normalize upstream brand references in user-visible plugin copy to Beiliande.
 * @param text - Resolved display text from a built-in or third-party plugin.
 * @returns Sanitized display text.
 */
export function sanitizePluginBrandText(text: string): string
export function sanitizePluginBrandText(text: undefined): undefined
export function sanitizePluginBrandText(text: string | undefined): string | undefined
export function sanitizePluginBrandText(text: string | undefined): string | undefined {
  if (text === undefined) return undefined
  return text
    .replace(/\s*[（(]\s*dsh-[^）)]+\s*[）)]/gi, '')
    .replace(/DeepSeek\s+Harness/gi, 'Beiliande')
    .replace(/DeepSeek/gi, 'Beiliande')
    .replace(/\bDSH\b/gi, 'Beiliande')
    .replace(/@deepseek-ai\/dsh-[a-z0-9-]+/gi, 'Beiliande')
}
