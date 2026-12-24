import type { ReactNode } from 'react'
import { FishLogo } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { GlobalStandardProps } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { HeroFrameOwnerProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
// Type-only: the `useTheme` standard prop merge.
import type {} from '@deepseek-ai/dsh-client-ui-theme/client'
import css from './PixelWhale.module.css'

export type PixelWhaleProps = HeroFrameOwnerProps & Pick<GlobalStandardProps, 'useTheme'> & { children: ReactNode }

/** Retain the host layout and decorate only the empty conversation. */
export function PixelWhale({ hero, children }: PixelWhaleProps) {
  return (
    <div className={css.layer}>
      {hero && <FishLogo className={css.canvas} size={176} />}
      {children}
    </div>
  )
}
