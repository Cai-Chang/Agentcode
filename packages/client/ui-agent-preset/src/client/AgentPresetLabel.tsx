/**
 * Shows the recorded preset after the Host locks selection. Hide this label while the composer still
 * offers the choice.
 * @see [Use this package](../../README.md#use-this-package)
 */

import { useEffect, useState } from 'react'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
// Type-only: pulls the ui-conversation SlotMap merge (the header actions).
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PresetDisplaySource } from '@deepseek-ai/dsh-agent-preset-registry/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { AgentPresetSettingsState } from './settings-store.ts'
import { presetDisplayText } from './locales.ts'
import css from './AgentPresetLabel.module.css'

/** Registration-side business face for the header label. */
export interface AgentPresetLabelInjected {
  hooks: {
    /** Roster snapshot bound by the renderer as useAgentPresets. */
    agentPresets: SnapshotStore<AgentPresetSettingsState>
  }
  /** Read the roster, so the label can show a name rather than an id. */
  load: () => Promise<void>
  /** Read display metadata for one Session's recorded preset. */
  readLabel: (sessionId: SessionId) => Promise<PresetDisplaySource | null>
}

/** Full component props. */
export type AgentPresetLabelProps =
  PropsRuntime<'conversation.session.header.actions'>
  & PropsLocale<'settings.agentPreset'>
  & InjectFace<AgentPresetLabelInjected>

/**
 * Render this session's agent-preset name beside its title.
 * @param props - composed slot props.
 * @returns the label, or null when the session records no preset or its composer still offers the choice.
 */
export function AgentPresetLabel({
  sessionId, useSessions, useAgentPresets, load, readLabel, t,
}: AgentPresetLabelProps) {
  const preset = useSessions((state) => {
    const values = state.byId[sessionId]?.projectionValues
    if (typeof values?.agentPreset !== 'string') return undefined
    // The composer chip names a started Session's preset while it can still change.
    return values.sessionListMetadata?.blank === false && values.agentPresetSelectable === true ? undefined : values.agentPreset
  })
  const options = useAgentPresets(state => state.options)
  const rosterFailed = useAgentPresets(state => state.status === 'error')
  const [sessionLabel, setSessionLabel] = useState<{ preset: string; source: PresetDisplaySource | null }>()

  useEffect(() => {
    // Deployments that compose no presets never label anything, so the roster
    // is only worth a request once a session reports one.
    if (preset !== undefined) void load()
  }, [preset, load])

  useEffect(() => {
    if (preset === undefined || !rosterFailed) return
    let active = true
    void readLabel(sessionId).then((source) => {
      if (active) setSessionLabel({ preset, source })
    }, () => {
      // A failed label read keeps the recorded id.
    })
    return () => { active = false }
  }, [preset, readLabel, rosterFailed, sessionId])

  if (preset === undefined) return null

  const option = options.find(entry => entry.id === preset)
  let text: ReturnType<typeof presetDisplayText> | undefined
  if (option !== undefined) {
    text = presetDisplayText(option, t)
  } else if (rosterFailed && sessionLabel?.preset === preset && sessionLabel.source !== null) {
    text = presetDisplayText(sessionLabel.source, t)
  }
  return (
    <span className={css.label} title={text?.description ?? t('headerHint')}>
      <svg className={css.icon} viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3.5 6h9M15.5 6h1M3.5 10h3M9.5 10h7M3.5 14h8M14.5 14h2" />
        <circle cx="14" cy="6" r="1.75" />
        <circle cx="8" cy="10" r="1.75" />
        <circle cx="13" cy="14" r="1.75" />
      </svg>
      {text?.name ?? preset}
    </span>
  )
}
