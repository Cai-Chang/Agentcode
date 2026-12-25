/**
 * Shares the Session's model directory with /model (Figma 496:26454). Search keeps keyboard focus while
 * arrows move the highlight. On mobile, focus search only after explicit input. Report failed selections
 * in a toast and offer catalog retries inside the menu.
 * @see [Model and effort](../../README.md#model-and-effort)
 */
import { MenuGroup, MenuSurface, observeStickyMenuGroups } from '@deepseek-ai/dsh-client-ui-primitives/client'
import {
  useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore,
  type ChangeEvent, type CSSProperties, type KeyboardEvent, type FocusEvent, type PointerEvent as ReactPointerEvent,
} from 'react'
import clsx from 'clsx'
import type {} from '@deepseek-ai/dsh-agent-team/client'
import type { ModelSelection } from '@deepseek-ai/dsh-api-remotes/client'
import type { ModelReasoningEffort } from '@deepseek-ai/dsh-api-settings-controller/types'
import {
  IconCheckOutlineRegular, IconChevronRightOutlineRegular, IconCloseFillRegular,
  IconDataOutlineRegular, IconWarningOutlineRegular, Input, StateDot, Tag, Toast,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
// Type-only: the `useMobile` standard prop merge.
import type {} from '@deepseek-ai/dsh-client-ui-responsive/client'
import type { ModelLabelOwner, ModelMenuControls, ModelMenuPaneRef, ModelSelectInjected } from './slots.ts'
import css from './ModelSelect.module.css'
import { TextSearchIndex } from '@deepseek-ai/dsh-util-text-search'
import { pickerGroups } from './provider-order.ts'

/** Which pane the dropdown shows: the root menu, one drilled-in list, or a plugin-owned detail pane. */
type Pane =
  | { kind: 'root' }
  | { kind: 'model' }
  | { kind: 'effort' }
  | { kind: 'detail'; pane: ModelMenuPaneRef }

/** Any pane reached by drilling from the root menu. */
type DrilledPane = Exclude<Pane, { kind: 'root' }>

const ROOT_PANE: Pane = { kind: 'root' }
const MODEL_PANE: DrilledPane = { kind: 'model' }

// DeepSeek's own routes accept `off` in requests, but conversations with thinking
// disabled give poor results, so the seat offers it only as the model's default.
const OFF_HIDDEN_PROVIDERS: ReadonlySet<string> = new Set(['deepseek-account', 'deepseek-official'])

/** One dynamic effort row; undefined means preserve the provider default. */
interface EffortChoice {
  key: string
  effort: string | undefined
  label: string
}

const ZH_EFFORT_SHORT: Record<string, string> = {
  off: '关闭',
  none: '关闭',
  minimal: '低',
  low: '低',
  medium: '中',
  mid: '中',
  normal: '中',
  high: '高',
  xhigh: '极高',
  max: '极高',
  very_high: '极高',
  ultra: '极高',
}

function isZhLocale(): boolean {
  const lang = typeof document !== 'undefined' ? document.documentElement.lang : ''
  return lang.toLowerCase().startsWith('zh') || (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('zh'))
}

function formatEffortDisplay(effortId: string | undefined, fallbackLabel: string): string {
  if (effortId === undefined) return fallbackLabel
  if (isZhLocale()) {
    const mapped = ZH_EFFORT_SHORT[effortId.toLowerCase()]
    if (mapped !== undefined) return mapped
  }
  return fallbackLabel
}

/**
 * Render the composer model seat.
 * @param props - Composer lock, Session hooks, model directory, menu slots and locale.
 * @returns the trigger and, while open, the two-level menu.
 */
export function ModelSelect(
  { locked, available, directory, load, select, resolveText, t, renderSlot, useProjection, useMobile, useDocumentPortal }:
  ModelSelectInjected & PropsLocale<'model'>
    & Pick<PropsRuntime<'conversation.input.model'>, 'locked' | 'useProjection' | 'useMobile' | 'useDocumentPortal'>
    & Omit<PropsRenderSlots<'conversation.input.model.label' | 'conversation.input.model.teamIcon' | 'conversation.input.model.options' | 'conversation.input.model.pane'>, 'SessionProvider'>,
) {
  const state = useSyncExternalStore(
    fn => directory.subscribe(fn),
    () => directory.getSnapshot(),
  )
  const teamEnabled = useProjection('agentTeam', team => team?.enabled === true)
  const mobile = useMobile()
  const Portal = useDocumentPortal()
  const [open, setOpen] = useState(false)
  const [pane, setPane] = useState<Pane>(ROOT_PANE)
  const [query, setQuery] = useState('')
  const [highlightedIndex, setHighlightedIndex] = useState<number | null>(null)
  const [selectionFocus, setSelectionFocus] = useState(false)
  // The in-menu error strip serves catalog loads (its Retry re-runs the
  // load); a rejected SELECTION announces through the transient toast
  // instead, so the strip renders only while the latest failure-capable
  // action was a load.
  const lastActionRef = useRef<'load' | 'select'>('load')
  const [toast, setToast] = useState<{ seq: number; text: string } | null>(null)
  const [sliderDrag, setSliderDrag] = useState<{ percent: number; index: number } | null>(null)
  const [pendingEffortIndex, setPendingEffortIndex] = useState<number | null>(null)
  const sliderTrackRef = useRef<HTMLDivElement | null>(null)
  const draggingEffortRef = useRef(false)
  const toastSeq = useRef(0)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const searchRef = useRef<HTMLInputElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const groupsRef = useRef<HTMLDivElement | null>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])
  const id = useId()
  const anchorStyle: CSSProperties & Record<'--dsh-model-anchor', string> = {
    '--dsh-model-anchor': `--dsh-model-${id.replace(/[^\w-]/g, '')}`,
  }

  const accountProviderName = t('provider.account')
  const groups = useMemo(() => pickerGroups(state.groups, accountProviderName).map(group => ({
    ...group, provider: { id: group.id, name: group.name },
  })), [state.groups, accountProviderName])
  const choices = useMemo(() => groups.flatMap(group => group.models.map(model => ({ group, model }))), [groups])
  const showSearch = choices.length > 4
  const groupIndexes = useMemo(() => groups.map(group => ({
    group, index: new TextSearchIndex(group.models, model => ({ fuzzy: [model.name, model.id], substring: [model.description] })),
  })), [groups])
  const filteredGroups = useMemo(() => groupIndexes.map(({ group, index }) => ({
    ...group, models: index.search(showSearch ? query : ''),
  })).filter(group => group.models.length > 0), [groupIndexes, query, showSearch])
  const visibleModels = useMemo(() => filteredGroups.flatMap(group => group.models.map(model => ({
    provider: group.id, model: model.id,
  }))), [filteredGroups])
  const currentVisibleIndex = visibleModels.findIndex(model =>
    model.provider === state.current?.provider && model.model === state.current.model)
  const activeModelIndex = Math.min(highlightedIndex ?? Math.max(0, currentVisibleIndex), visibleModels.length - 1)
  const selectedIndex = state.current === null
    ? -1
    : choices.findIndex(c => c.group.id === state.current?.provider && c.model.id === state.current.model)
  const currentChoice = choices[selectedIndex]
  const reasoning = currentChoice?.model.reasoning
  const effectiveEffort = state.current?.reasoningEffort ?? reasoning?.defaultEffort
  const rawEffortLabel = currentChoice === undefined
    ? undefined
    : reasoning === undefined
      ? state.retainedEffort
      : effectiveEffort === undefined
        ? t('effort.providerDefault')
        : reasoning.efforts.find(level => level.id === effectiveEffort)?.name ?? effectiveEffort
  const effortLabel = rawEffortLabel === undefined
    ? undefined
    : formatEffortDisplay(effectiveEffort ?? state.retainedEffort, rawEffortLabel)
  const hidesOff = currentChoice !== undefined && OFF_HIDDEN_PROVIDERS.has(currentChoice.group.id)
  const effortChoices = useMemo<readonly EffortChoice[]>(() => {
    if (reasoning === undefined) return []
    const offered = hidesOff
      ? reasoning.efforts.filter(effort => effort.id !== 'off' || effort.id === reasoning.defaultEffort)
      : reasoning.efforts
    return [
      ...reasoning.defaultEffort === undefined
        ? [{ key: 'provider-default', effort: undefined, label: t('effort.providerDefault') }]
        : [],
      ...offered.map((effort: ModelReasoningEffort) => ({
        key: `effort:${effort.id}`,
        effort: effort.id,
        label: effort.name,
      })),
    ]
  }, [reasoning, hidesOff, t])
  const { pending } = state
  const busy = pending !== null

  useEffect(() => {
    setPendingEffortIndex(null)
  }, [effectiveEffort, state.current?.provider, state.current?.model])

  const reload = (): void => {
    lastActionRef.current = 'load'
    load()
  }

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: MouseEvent): void => {
      // The portaled card is outside the trigger subtree; check both.
      if (rootRef.current?.contains(event.target as Node) === true) return
      if (menuRef.current?.contains(event.target as Node) === true) return
      setOpen(false)
    }
    // WebKit touch taps on non-clickable areas dispatch pointerdown without mousedown.
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('mousedown', closeOutside)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('mousedown', closeOutside)
    }
  }, [open])

  useLayoutEffect(() => {
    if (!showSearch) {
      setQuery('')
      setHighlightedIndex(null)
    }
  }, [showSearch])

  // Pane switches unmount the focused row; restore focus inside the menu so
  // keyboard navigation remains available.
  const paneFocus = useRef<'drill' | DrilledPane | null>(null)
  const previousShowSearch = useRef(showSearch)
  useEffect(() => {
    const changedSearchMode = previousShowSearch.current !== showSearch
    previousShowSearch.current = showSearch
    const intent = paneFocus.current ?? (changedSearchMode && pane.kind === 'model' ? 'drill' : null)
    paneFocus.current = null
    if (!open || intent === null) return
    if (intent === 'drill') {
      if (pane.kind === 'detail') {
        // A detail pane places its own initial focus (autoFocus commits before
        // this effect); otherwise the surface keeps the menu's keys reachable.
        if (menuRef.current?.contains(document.activeElement) !== true) (menuRef.current ?? triggerRef.current)?.focus()
        return
      }
      if (pane.kind === 'model' && showSearch && !mobile) {
        searchRef.current?.focus()
        return
      }
      // The checked row is the value in use; a pane without one opens on its
      // first row.
      const checked = menuRef.current?.querySelector<HTMLElement>('[role="menuitemradio"][aria-checked="true"]:not([disabled])')
      const target = checked ?? itemRefs.current.find(item => item !== null && !item.disabled)
      // Rows a selection in flight disabled cannot take the keyboard; the
      // trigger does, so the card's keys still reach the menu.
      ;(target ?? triggerRef.current)?.focus()
      return
    }
    const cell = intent.kind === 'detail'
      ? Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[data-model-menu-pane]') ?? [])
        .find(button => button.dataset.modelMenuPane === intent.pane.key)
      : itemRefs.current[intent.kind === 'effort' ? 1 : 0]
    ;(cell !== null && cell !== undefined && !cell.disabled ? cell : triggerRef.current)?.focus()
  }, [open, pane, showSearch, mobile])

  useEffect(() => {
    const viewport = groupsRef.current
    if (viewport === null) return
    return observeStickyMenuGroups(viewport)
  }, [available, open, pane, filteredGroups])

  useLayoutEffect(() => {
    if (open && pane.kind === 'model' && activeModelIndex >= 0) {
      itemRefs.current[activeModelIndex]?.scrollIntoView({ block: 'nearest' })
    }
  }, [open, pane, activeModelIndex, visibleModels])

  const changeQuery = useCallback((next: string): void => {
    setQuery(next)
    setHighlightedIndex(0)
  }, [])
  const updateQuery = useCallback((event: ChangeEvent<HTMLInputElement>): void => {
    changeQuery(event.target.value)
  }, [changeQuery])
  const dismissToast = useCallback((): void => { setToast(null) }, [])

  if (!available) return null

  const show = (): void => {
    setSelectionFocus(false)
    triggerRef.current?.focus()
    setQuery('')
    setHighlightedIndex(null)
    if (currentChoice === undefined) paneFocus.current = 'drill'
    setPane(currentChoice === undefined ? MODEL_PANE : ROOT_PANE)
    setOpen(true)
    reload()
  }

  const close = (restoreFocus = false): void => {
    setOpen(false)
    setPane(ROOT_PANE)
    if (restoreFocus) queueMicrotask(() => { triggerRef.current?.focus() })
  }

  const closeAfterSelection = (): void => {
    setSelectionFocus(true)
    close(true)
  }

  const drill = (next: DrilledPane): void => {
    setQuery('')
    setHighlightedIndex(null)
    paneFocus.current = 'drill'
    setPane(next)
  }

  /** Leave a drilled pane for the root one, handing the keyboard back to its cell. */
  const back = (from: DrilledPane): void => {
    paneFocus.current = from
    setPane(ROOT_PANE)
  }

  const controls: ModelMenuControls = {
    locked: locked || busy,
    dismiss: () => {
      close()
      triggerRef.current?.focus()
    },
    reportFailure: (message) => { setToast({ seq: ++toastSeq.current, text: message }) },
  }

  const moveFocus = (offset: number): void => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>(
      'button[role="menuitem"]:not([disabled]), button[role="menuitemradio"]:not([disabled]), button[role="switch"]:not([disabled])',
    ) ?? [])
    if (items.length === 0) return
    const active = items.findIndex(item => item === document.activeElement)
    // Focus outside the rows (the trigger, which keeps it while the menu
    // opens) enters at the end the step comes from: the first row forward,
    // the last row backward.
    const next = active === -1
      ? (offset > 0 ? 0 : items.length - 1)
      : (active + offset + items.length) % items.length
    items[next]?.focus()
  }

  const onRootKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      // Escape backs out of a drilled pane first, then closes.
      if (pane.kind === 'detail' || (pane.kind !== 'root' && currentChoice !== undefined)) back(pane)
      else close(true)
      return
    }
    if (!open) return
    if (pane.kind === 'detail' && event.key === 'Tab') {
      event.preventDefault()
      close(true)
      return
    }
    if (pane.kind === 'model' && showSearch && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      if (!busy && visibleModels.length > 0) {
        const direction = event.key === 'ArrowDown' ? 1 : -1
        setHighlightedIndex((activeModelIndex + direction + visibleModels.length) % visibleModels.length)
        searchRef.current?.focus()
      }
      return
    }
    // The search field is the model pane's only text input.
    if (pane.kind === 'model' && showSearch && event.target === searchRef.current
      && (event.key === 'Enter' || (event.key === 'Tab' && !event.shiftKey))) {
      if (event.key === 'Tab' && visibleModels.length === 0) return
      event.preventDefault()
      const highlighted = visibleModels[activeModelIndex]
      if (!busy && highlighted !== undefined) choose(highlighted)
      return
    }
    // Tab settles like Enter and Shift+Tab leaves like Escape, so the menu's
    // keys mean what they mean in the composer. Both are consumed: the card
    // keeps the browser's focus traversal out while it is open.
    if (event.key === 'Tab') {
      if (event.shiftKey) {
        event.preventDefault()
        if (pane.kind !== 'root' && currentChoice !== undefined) back(pane)
        else close(true)
        return
      }
      // Settling activates the row the keyboard is on; with focus still on the
      // trigger, Tab enters the menu at the value in use instead. Any other
      // control inside the card (a retry button) keeps the browser's traversal,
      // so the keystroke stays unconsumed there.
      const focused = document.activeElement
      const rows = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>(
        'button[role="menuitem"]:not([disabled]), button[role="menuitemradio"]:not([disabled]), button[role="switch"]:not([disabled])',
      ) ?? [])
      const row = rows.find(item => item === focused)
      if (row !== undefined) {
        event.preventDefault()
        row.click()
        return
      }
      if (focused !== triggerRef.current) return
      event.preventDefault()
      if (pane.kind === 'model' && showSearch) {
        setHighlightedIndex(null)
        searchRef.current?.focus()
        return
      }
      const checked = menuRef.current?.querySelector<HTMLElement>('[role="menuitemradio"][aria-checked="true"]:not([disabled])')
      ;(checked ?? rows.find(item => !item.disabled))?.focus()
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      moveFocus(event.key === 'ArrowDown' ? 1 : -1)
    }
  }

  const onBlur = (event: FocusEvent<HTMLDivElement>): void => {
    // Never dismiss while dragging the effort slider or switching effort in-place.
    if (draggingEffortRef.current) return
    // Clicking explanation text can clear focus without leaving its page.
    if (pane.kind === 'detail' && event.relatedTarget === null) return
    if (rootRef.current?.contains(event.relatedTarget) === true
      || menuRef.current?.contains(event.relatedTarget) === true) return
    close()
  }

  const settleSelection = (
    result: Awaited<ReturnType<ModelSelectInjected['select']>>,
    closeOnSuccess = true,
  ): void => {
    if (result === undefined) return
    if (result.ok) {
      if (closeOnSuccess && rootRef.current !== null) closeAfterSelection()
      return
    }
    setPendingEffortIndex(null)
    const { error } = result
    toastSeq.current += 1
    setToast({
      seq: toastSeq.current,
      text: error.code === 'session/writer-held'
        ? t('error.sessionInUse')
        : t('error.action', { message: `${error.code}: ${error.message}` }),
    })
  }

  const submit = (selection: ModelSelection, closeOnSuccess = true): void => {
    lastActionRef.current = 'select'
    // Disabled option rows cannot retain focus while a selection is pending.
    if (closeOnSuccess) {
      setSelectionFocus(true)
      triggerRef.current?.focus()
    }
    void select(selection).then(result => { settleSelection(result, closeOnSuccess) })
  }

  const choose = (selection: ModelSelection): void => {
    setPendingEffortIndex(null)
    if (state.current?.provider === selection.provider && state.current.model === selection.model) {
      closeAfterSelection()
      return
    }
    submit(selection, true)
  }

  const chooseEffort = (effort: string | undefined, closeOnSuccess = true): void => {
    if (state.current === null) return
    if (effectiveEffort === effort) {
      if (closeOnSuccess) closeAfterSelection()
      return
    }
    const selection: ModelSelection = {
      provider: state.current.provider,
      model: state.current.model,
      ...effort === undefined ? {} : { reasoningEffort: effort },
    }
    submit(selection, closeOnSuccess)
  }

  const hasEffortSlider = effortChoices.length > 1
  const maxEffortIndex = Math.max(1, effortChoices.length - 1)
  const rawEffortIndex = effortChoices.findIndex(choice => choice.effort === effectiveEffort)
  const currentEffortIndex = rawEffortIndex >= 0 ? rawEffortIndex : 0
  const displayEffortIndex = Math.min(
    maxEffortIndex,
    Math.max(0, sliderDrag?.index ?? pendingEffortIndex ?? currentEffortIndex),
  )
  const effortSliderPercent = sliderDrag !== null
    ? sliderDrag.percent
    : (displayEffortIndex / maxEffortIndex) * 100
  const displayEffortChoice = effortChoices[displayEffortIndex]
  const displayEffortText = displayEffortChoice !== undefined
    ? formatEffortDisplay(displayEffortChoice.effort, displayEffortChoice.label)
    : (effortLabel ?? '')
  const defaultEffort = reasoning?.defaultEffort

  const commitEffortIndex = (index: number): void => {
    const clamped = Math.min(effortChoices.length - 1, Math.max(0, index))
    const target = effortChoices[clamped]
    if (target === undefined) return
    setPendingEffortIndex(clamped)
    chooseEffort(target.effort, false)
  }

  const pointerToSlider = (clientX: number): { percent: number; index: number } => {
    const rect = sliderTrackRef.current?.getBoundingClientRect()
    if (rect === undefined || rect.width <= 0) return { percent: effortSliderPercent, index: displayEffortIndex }
    const pad = 13
    const usable = Math.max(1, rect.width - pad * 2)
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left - pad) / usable))
    const index = Math.round(ratio * maxEffortIndex)
    return { percent: ratio * 100, index }
  }

  const onSliderPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    draggingEffortRef.current = true
    event.currentTarget.setPointerCapture(event.pointerId)
    setSliderDrag(pointerToSlider(event.clientX))
  }

  const onSliderPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (!draggingEffortRef.current) return
    event.preventDefault()
    setSliderDrag(pointerToSlider(event.clientX))
  }

  const finishSliderDrag = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (!draggingEffortRef.current) return
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    const finalState = pointerToSlider(event.clientX)
    setSliderDrag(null)
    commitEffortIndex(finalState.index)
    window.setTimeout(() => { draggingEffortRef.current = false }, 0)
  }

  const waiting = currentChoice === undefined && state.status === 'loading'
  const modelLabel = waiting
    ? t('trigger.loading')
    : currentChoice?.model.name
      ?? t('trigger.fallback')
  const showTeam = teamEnabled && !waiting
  const modelsIcon = <IconDataOutlineRegular size={16} />
  const triggerLabel = effortLabel === undefined ? modelLabel : `${modelLabel} · ${effortLabel}`
  const triggerDescription = showTeam ? `${triggerLabel} · ${t('trigger.team')}` : triggerLabel
  let triggerAria: string
  if (waiting) triggerAria = modelLabel
  else if (currentChoice === undefined) triggerAria = showTeam ? triggerDescription : t('trigger.selectAria')
  else if (showTeam || effortLabel === undefined) triggerAria = t('trigger.aria', { model: triggerDescription })
  else triggerAria = t('trigger.ariaEffort', { model: modelLabel, effort: effortLabel })
  const renderModelLabel = (
    provider: ModelLabelOwner['provider'], model: ModelLabelOwner['model'],
    placement: ModelLabelOwner['placement'], selected: boolean,
  ) => (
    <span data-provider-id={provider.id} data-model-id={model.id}>
      {renderSlot('conversation.input.model.label', {
        provider, model, placement, selected,
      }, {
        fallback: model.badge === undefined ? model.name : (
          <span className={css.badgedName}>
            {placement === 'trigger' ? <><Tag className={css.badge} tone={model.badge.tone}>{resolveText(model.badge.text)}</Tag>{' '}</> : null}
            <span className={css.badgedNameText}>{model.name}</span>
            {placement === 'trigger' ? null : <>{' '}<Tag className={css.badge} tone={model.badge.tone}>{resolveText(model.badge.text)}</Tag></>}
          </span>
        ),
      })}
    </span>
  )
  let itemIndex = 0
  let modelIndex = 0
  const itemRef = () => {
    const at = itemIndex++
    return (node: HTMLButtonElement | null) => { itemRefs.current[at] = node }
  }

  return (
    <div
      ref={rootRef}
      className={css.root}
      onKeyDown={onRootKeyDown}
      onBlur={onBlur}
      onMouseDown={(event) => {
        // WebKit blurs a focused row before click unless the button's mousedown
        // keeps focus. Pressing non-focusable card content (a provider heading,
        // padding, status text) would move focus to the body and close the card
        // through onBlur; other focusable controls, which plugin options may
        // render, keep their default focus, and a detail pane keeps the default
        // so its prose stays selectable.
        // A text target has no `closest`, so it matches neither test.
        const target = event.target as Partial<Element>
        if (target.closest?.('button') != null
          || (pane.kind !== 'detail' && menuRef.current?.contains(event.target as Node) === true
            && target.closest?.('a[href], input, select, textarea, [role="button"], [contenteditable], [tabindex]') === null)
        ) event.preventDefault()
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className={clsx(css.trigger, showTeam && css.teamMode)}
        style={anchorStyle}
        aria-label={triggerAria}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? `${id}-menu` : undefined}
        title={triggerDescription}
        aria-busy={busy}
        data-selection-focus={selectionFocus ? '' : undefined}
        onBlur={() => { setSelectionFocus(false) }}
        disabled={locked}
        onClick={() => {
          if (open) {
            close(true)
          } else {
            show()
          }
        }}
      >
        <span className={css.triggerIcon}>
          {showTeam
            ? renderSlot('conversation.input.model.teamIcon', { size: 16 }, { fallback: modelsIcon })
            : modelsIcon}
        </span>
        <span className={css.triggerLabel}>
          {currentChoice === undefined ? modelLabel : renderModelLabel(currentChoice.group.provider, currentChoice.model, 'trigger', true)}
        </span>
        {showTeam && <span className={css.teamIcon}>{renderSlot('conversation.input.model.teamIcon', { size: 14 })}</span>}
        {effortLabel !== undefined && <span className={css.triggerCaption}>{hasEffortSlider ? displayEffortText : effortLabel}</span>}
        {busy ? <StateDot state="ongoing" /> : null}
      </button>

      {/* Portaled to the application document's body so the sidebar and
          column overflow clips cannot crop the card; synthetic events still
          bubble through this React subtree, keeping onKeyDown/onBlur live. */}
      {open && <Portal>
        <MenuSurface
          ref={menuRef}
          data-model-menu=""
          tabIndex={pane.kind === 'detail' ? -1 : undefined}
          id={`${id}-menu`}
          className={clsx(css.menu, (pane.kind === 'root' || pane.kind === 'detail') && css.settingsMenu)}
          style={anchorStyle}
          // A detail pane holds plugin controls and prose, not menu items.
          role={pane.kind === 'model' || pane.kind === 'detail' ? 'group' : 'menu'}
          aria-label={pane.kind === 'detail' ? pane.pane.title : t('menu.aria')}
          aria-busy={state.status === 'loading' || busy}
        >
          {pane.kind === 'root' && (
            <div className={css.effortCard}>
              {hasEffortSlider ? (
                <>
                  <div className={css.effortHeader}>
                    <button
                      type="button"
                      className={clsx(css.effortHeaderBtn, displayEffortIndex === 0 && css.effortHeaderBtnActive)}
                      aria-label={formatEffortDisplay(effortChoices[0]?.effort, effortChoices[0]?.label ?? '')}
                      title={formatEffortDisplay(effortChoices[0]?.effort, effortChoices[0]?.label ?? '')}
                      onClick={() => { commitEffortIndex(0) }}
                    >
                      <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M11.2 2.5L5.8 10.6h4.1l-1.1 6.9 5.4-8.1h-4.1l1.1-6.9z" />
                      </svg>
                    </button>
                    <span className={css.effortTitle}>{displayEffortText}</span>
                    <button
                      type="button"
                      className={css.effortHeaderBtn}
                      aria-label={t('effort.providerDefault')}
                      title={t('effort.providerDefault')}
                      onClick={() => {
                        setPendingEffortIndex(null)
                        chooseEffort(defaultEffort, false)
                      }}
                    >
                      <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M4.5 10a5.5 5.5 0 1 0 1.4-3.7L4 8.2" />
                        <path d="M4 4.5v3.7h3.7" />
                      </svg>
                    </button>
                  </div>
                  <button
                    ref={itemRef()}
                    type="button"
                    role="menuitem"
                    className={css.modelSwitchRow}
                    onClick={() => { drill(MODEL_PANE) }}
                  >
                    <span className={css.modelSwitchName}>
                      {currentChoice === undefined ? modelLabel : renderModelLabel(currentChoice.group.provider, currentChoice.model, 'menu', true)}
                    </span>
                    <IconChevronRightOutlineRegular className={css.modelSwitchChevron} />
                  </button>
                  <div className={css.sliderWrap}>
                    <div
                      ref={sliderTrackRef}
                      role="slider"
                      tabIndex={0}
                      aria-label={t('menu.effort')}
                      aria-valuemin={0}
                      aria-valuemax={maxEffortIndex}
                      aria-valuenow={displayEffortIndex}
                      aria-valuetext={displayEffortText}
                      data-dragging={sliderDrag !== null ? '' : undefined}
                      className={css.sliderTrack}
                      onPointerDown={onSliderPointerDown}
                      onPointerMove={onSliderPointerMove}
                      onPointerUp={finishSliderDrag}
                      onPointerCancel={finishSliderDrag}
                      onKeyDown={(event) => {
                        if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
                          event.preventDefault()
                          commitEffortIndex(Math.max(0, displayEffortIndex - 1))
                        } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
                          event.preventDefault()
                          commitEffortIndex(Math.min(maxEffortIndex, displayEffortIndex + 1))
                        }
                      }}
                    >
                      <div
                        className={css.sliderFill}
                        style={{ width: `calc(${effortSliderPercent}% + ${(1 - effortSliderPercent / 100) * 28}px)` }}
                      />
                      <div className={css.sliderDots} aria-hidden="true">
                        {effortChoices.map((choice, index) => (
                          <span
                            key={choice.key}
                            className={clsx(
                              css.sliderDot,
                              index < displayEffortIndex && css.sliderDotPassed,
                              index === displayEffortIndex && css.sliderDotCurrent,
                            )}
                          />
                        ))}
                      </div>
                      <div
                        className={css.sliderThumb}
                        style={{ left: `calc(${effortSliderPercent}% - ${(effortSliderPercent / 100) * 26}px)` }}
                        aria-hidden="true"
                      />
                    </div>
                    <div className={css.sliderLabels}>
                      {effortChoices.map((choice, index) => (
                        <button
                          key={choice.key}
                          type="button"
                          className={clsx(css.sliderLabelBtn, index === displayEffortIndex && css.sliderLabelBtnActive)}
                          onClick={() => { commitEffortIndex(index) }}
                        >
                          {formatEffortDisplay(choice.effort, choice.label)}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <button ref={itemRef()} type="button" role="menuitem" className={css.cell} onClick={() => { drill(MODEL_PANE) }}>
                  <span className={css.cellLabel}>{t('menu.model')}</span>
                  <span className={css.cellValue}>
                    {currentChoice === undefined ? modelLabel : renderModelLabel(currentChoice.group.provider, currentChoice.model, 'menu', true)}
                  </span>
                  <IconChevronRightOutlineRegular className={css.cellChevron} />
                </button>
              )}
              <div className={css.rootOptions}>
                {renderSlot('conversation.input.model.options', { ...controls, openPane: (pane) => { drill({ kind: 'detail', pane }) } })}
              </div>
            </div>
          )}

          {pane.kind === 'model' && (
            <>
              {showSearch && <div className={css.searchRow}>
                <Input
                  ref={searchRef}
                  className={clsx(css.search, query !== '' && css.searchWithQuery)}
                  type="text"
                  role="searchbox"
                  aria-label={t('search.placeholder')}
                  aria-controls={`${id}-models`}
                  aria-activedescendant={activeModelIndex < 0 ? undefined : `${id}-model-${activeModelIndex}`}
                  placeholder={t('search.placeholder')}
                  value={query}
                  readOnly={busy}
                  onChange={updateQuery}
                />
                {query !== '' && (
                  <button
                    type="button"
                    className={css.searchClear}
                    aria-label={t('search.clear')}
                    disabled={busy}
                    onClick={() => {
                      changeQuery('')
                      searchRef.current?.focus()
                    }}
                  >
                    <IconCloseFillRegular />
                  </button>
                )}
              </div>}
              {state.status === 'loading' && (
                <div className={css.status}>{t('status.loading')}</div>
              )}
              {state.error !== null && lastActionRef.current === 'load' && (
                <div className={css.error}>
                  <span>{t('error.action', { message: state.error })}</span>
                  <button type="button" className={css.retry} onClick={reload}>{t('retry')}</button>
                </div>
              )}
              {state.failures.map(failure => (
                <div className={css.warning} key={failure.id}>
                  <span>{t('warning.groupLoad', { name: failure.id === 'deepseek-account' ? t('provider.account') : failure.name, message: failure.message })}</span>
                  <button type="button" className={css.retry} onClick={reload}>{t('retry')}</button>
                </div>
              ))}
              <div
                ref={groupsRef}
                id={`${id}-models`}
                className={clsx(css.groups, 'scrollable')}
                role="menu"
                aria-label={t('menu.model')}
                hidden={filteredGroups.length === 0}
              >
                {filteredGroups.map((group) => {
                  return (
                    <MenuGroup key={group.id} label={group.provider.name}>
                      {group.models.map((model) => {
                        const index = modelIndex++
                        const selected = state.current?.provider === group.id && state.current.model === model.id
                        return (
                          <button
                            ref={itemRef()}
                            type="button"
                            role="menuitemradio"
                            aria-checked={selected}
                            id={`${id}-model-${index}`}
                            tabIndex={showSearch ? -1 : 0}
                            onFocus={() => { setHighlightedIndex(index) }}
                            data-highlighted={index === activeModelIndex ? '' : undefined}
                            className={clsx(
                              css.option, css.modelOption, selected && css.selected, index === activeModelIndex && css.optionActive,
                            )}
                            onMouseMove={busy || index === activeModelIndex ? undefined : () => {
                              if (showSearch) setHighlightedIndex(index)
                              else itemRefs.current[index]?.focus()
                            }}
                            key={model.id}
                            title={model.name}
                            disabled={busy}
                            onClick={() => { choose({ provider: group.id, model: model.id }) }}
                          >
                            <span className={css.optionCopy}>
                              <span className={css.modelName}>{renderModelLabel(group.provider, model, 'option', selected)}</span>
                            </span>
                            <span className={css.check}>
                              {pending?.provider === group.id && pending.model === model.id
                                ? <StateDot state="ongoing" />
                                : selected ? <IconCheckOutlineRegular /> : null}
                            </span>
                          </button>
                        )
                      })}
                    </MenuGroup>
                  )
                })}
              </div>
              {state.status === 'ready' && filteredGroups.length === 0 && (
                <div className={css.empty} role="status">{t(choices.length === 0 ? 'empty.models' : 'search.empty')}</div>
              )}
            </>
          )}

          {pane.kind === 'effort' && (
            <>
              {state.error !== null && lastActionRef.current === 'load' && (
                <div className={css.error}>
                  <span>{t('error.action', { message: state.error })}</span>
                  <button type="button" className={css.retry} onClick={reload}>{t('action.reload')}</button>
                </div>
              )}
              <div className={clsx(css.groups, 'scrollable')}>
                {effortChoices.length === 0
                  ? <div className={css.empty}>{t('empty.efforts')}</div>
                  : effortChoices.map(level => (
                    <button
                      ref={itemRef()}
                      type="button"
                      role="menuitemradio"
                      aria-checked={effectiveEffort === level.effort}
                      className={clsx(css.option, effectiveEffort === level.effort && css.selected)}
                      key={level.key}
                      disabled={busy}
                      onClick={() => { chooseEffort(level.effort) }}
                    >
                      <span className={css.optionCopy}>
                        <span className={css.modelName}>{level.label}</span>
                      </span>
                      <span className={css.check}>
                        {pending !== null && pending.provider === state.current?.provider
                          && pending.model === state.current.model && pending.reasoningEffort === level.effort
                          ? <StateDot state="ongoing" />
                          : effectiveEffort === level.effort ? <IconCheckOutlineRegular /> : null}
                      </span>
                    </button>
                  ))}
              </div>
            </>
          )}
          {pane.kind === 'detail' && (
            <div className={clsx(css.groups, 'scrollable')}>
              {renderSlot('conversation.input.model.pane', controls, { entryKey: pane.pane.key })}
            </div>
          )}
        </MenuSurface>
      </Portal>}
      {toast !== null && (
        <Toast
          key={toast.seq}
          text={toast.text}
          icon={<IconWarningOutlineRegular />}
          anchor={rootRef.current?.closest<HTMLElement>('[data-composer-card]') ?? null}
          onDone={dismissToast}
        />
      )}
    </div>
  )
}
