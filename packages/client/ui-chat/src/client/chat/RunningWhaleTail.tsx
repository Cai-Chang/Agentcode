import { FishLogo } from '@deepseek-ai/dsh-client-ui-primitives/client'
import css from './ChatView.module.css'

/** Display the Beiliande mark while a turn is running. */
export function RunningWhaleTail() {
  return <span className={css.runningIcon} aria-hidden="true"><FishLogo size={14} /></span>
}
