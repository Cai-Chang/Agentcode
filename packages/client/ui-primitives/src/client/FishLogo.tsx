import type { IconProps } from './icons/props.ts'

/** Native viewBox of {@link FISH_LOGO_PATH} (width and height in user units). */
export const FISH_LOGO_VIEWBOX = { width: 52, height: 52 }

/** The Beiliande outline path data, exported for consumers composing custom SVGs around the same geometry. */
export const FISH_LOGO_PATH =
  'M37.97 35.44C37.88 35.37 37.83 35.33 37.78 35.30C35.45 33.78 33.12 32.27 30.80 30.75C30.54 30.58'
  + ' 30.35 30.58 30.08 30.73C28.28 31.75 26.47 32.75 24.68 33.77C24.42 33.91 24.23 33.89 23.98 33.75'
  + 'C22.13 32.70 20.27 31.66 18.40 30.64C18.04 30.44 17.90 30.23 17.91 29.82C17.92 24.75 17.91 19.69'
  + ' 17.91 14.63C17.91 14.50 17.98 14.32 17.83 14.25C17.71 14.20 17.60 14.33 17.49 14.39C15.20 15.80'
  + ' 12.91 17.21 10.61 18.60C10.29 18.79 10.17 19.01 10.17 19.39C10.18 24.48 10.18 29.57 10.17 34.65'
  + 'C10.17 35.02 10.28 35.22 10.60 35.40C15.09 37.90 19.57 40.41 24.05 42.92C24.27 43.04 24.43 43.02'
  + ' 24.64 42.91C28.53 40.73 32.41 38.56 36.30 36.39C36.85 36.09 37.39 35.77 37.97 35.44M24.17 12.00'
  + 'C24.17 15.09 24.18 18.19 24.16 21.28C24.16 21.73 24.28 21.98 24.68 22.21C29.04 24.62 33.40 27.05'
  + ' 37.73 29.51C38.25 29.81 38.58 29.71 39.02 29.45C41.78 27.87 44.55 26.30 47.31 24.73C47.72 24.49'
  + ' 47.77 24.52 47.77 25.00C47.77 27.88 47.82 30.76 47.75 33.64C47.68 36.70 46.30 39.05 43.64 40.60'
  + 'C39.17 43.19 34.70 45.77 30.23 48.35C27.46 49.94 24.66 50.00 21.88 48.41C17.72 46.04 13.58 43.62'
  + ' 9.43 41.23C8.34 40.60 7.24 40.00 6.37 39.06C4.98 37.53 4.24 35.72 4.23 33.67C4.21 28.33 4.18 22'
  + '.99 4.24 17.65C4.28 14.65 5.66 12.31 8.26 10.78C12.81 8.12 17.39 5.50 21.96 2.87C22.52 2.54 23.1'
  + '1 2.28 23.74 2.11C24.14 2.00 24.17 2.02 24.17 2.45C24.17 3.21 24.17 3.97 24.17 4.73C24.17 7.15 2'
  + '4.17 9.58 24.17 12.00'

/** The Beiliande accent wedge path data. */
export const FISH_LOGO_ACCENT_PATH =
  'M31.91 10.56C31.91 8.52 31.91 6.48 31.91 4.44C31.91 3.97 31.92 3.96 32.34 4.20C36.13 6.39 39.93 '
  + '8.58 43.73 10.78C45.43 11.76 46.60 13.20 47.29 15.03C47.41 15.36 47.34 15.53 47.04 15.70C44.26 1'
  + '7.29 41.48 18.89 38.70 20.50C38.43 20.66 38.21 20.65 37.93 20.50C36.03 19.42 34.11 18.34 32.19 1'
  + '7.28C31.95 17.15 31.91 16.97 31.91 16.72C31.91 14.67 31.91 12.61 31.91 10.56Z'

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
      <path fill="#004198" d={FISH_LOGO_PATH} />
      <path fill="#e51a13" d={FISH_LOGO_ACCENT_PATH} />
    </svg>
  )
}
