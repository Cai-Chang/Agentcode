import type { IconProps } from './icons/props.ts'

/** Native viewBox of {@link FISH_LOGO_PATH} (width and height in user units). */
export const FISH_LOGO_VIEWBOX = { width: 52, height: 52 }

/** The Beiliande outline path data, exported for consumers that compose their own svg (entrance effects, masks) around the same geometry. */
export const FISH_LOGO_PATH = 'M26 1.5 9 11.5Q6 13 6 17v18q0 3.5 4 5.8l12 7.3q4 2.8 8 0l15.5-9Q49.5 37 49.5 33V24L39 30 26 22.5ZM19.5 14v16L26 33.6l5-3 6.7 4L26 42.5l-14-8V18.3Z'

/**
 * Render the Beiliande logo.
 * @param props.size - width in px (default 24; height keeps the 1:1 ratio).
 * @param props.className - extra class for layout placement.
 * @returns the logo svg (aria-hidden; pair with the wordmark for accessibility).
 */
export function FishLogo({ size = 24, className }: IconProps) {
  return (
    <svg
      width={size}
      height={(size * FISH_LOGO_VIEWBOX.height) / FISH_LOGO_VIEWBOX.width}
      className={className}
      viewBox={`0 0 ${FISH_LOGO_VIEWBOX.width} ${FISH_LOGO_VIEWBOX.height}`}
      fill="none"
      aria-hidden="true"
    >
      <path fill="#183170" d={FISH_LOGO_PATH} fillRule="evenodd"/>
      <path fill="#ed1b10" d="M33.5 3.5 45 10q3 1.7 4 5L40 20l-6.5-3.8Z"/>
    </svg>
  )
}
