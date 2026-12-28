/**
 * Same-machine multi-account session isolation for enterprise desktop logins.
 * Maps each local SessionId to the EnterpriseUser.id that created it in
 * localStorage and filters sidebar trees, running lists, and search results
 * to the currently signed-in enterprise user.
 */
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import type { SessionListState, SessionSearchResultItem, SessionSummary } from '@bld/bld-api-session-controller/client'
import type { WorkspaceView } from '@bld/bld-api-workspace-controller/client'
import type { SessionId } from '@bld/bld-session/types'
import { currentRowSessionId } from './tree.ts'

const ACTIVE_USER_KEY = 'beiliande.enterpriseHub.activeUserId'
const SESSION_OWNERS_KEY = 'beiliande.enterpriseHub.sessionOwners'
const AUTH_CHANGE_EVENT = 'beiliande:enterprise-auth-change'

type OwnerMap = Record<string, string>

const EMPTY_OWNERS: OwnerMap = {}

let cachedActiveUserId = readActiveUserId()
const userListeners = new Set<() => void>()
const ownerListeners = new Set<() => void>()
let cachedOwnersRaw: string | null | undefined = undefined
let cachedOwners: OwnerMap = EMPTY_OWNERS

function readActiveUserId(): string {
  if (typeof localStorage === 'undefined') return ''
  return localStorage.getItem(ACTIVE_USER_KEY) ?? ''
}

function readOwners(): OwnerMap {
  if (typeof localStorage === 'undefined') return EMPTY_OWNERS
  const raw = localStorage.getItem(SESSION_OWNERS_KEY)
  if (raw === cachedOwnersRaw) return cachedOwners
  cachedOwnersRaw = raw
  if (!raw) {
    cachedOwners = EMPTY_OWNERS
    return cachedOwners
  }
  try {
    const parsed = JSON.parse(raw) as unknown
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      cachedOwners = parsed as OwnerMap
      return cachedOwners
    }
  } catch { /* ignore malformed storage */ }
  cachedOwners = EMPTY_OWNERS
  return cachedOwners
}

function writeOwners(next: OwnerMap): void {
  cachedOwners = next
  const serialized = JSON.stringify(next)
  cachedOwnersRaw = serialized
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(SESSION_OWNERS_KEY, serialized)
  }
  for (const listener of ownerListeners) listener()
}

if (typeof window !== 'undefined') {
  window.addEventListener(AUTH_CHANGE_EVENT, () => {
    const next = readActiveUserId()
    if (next !== cachedActiveUserId) {
      cachedActiveUserId = next
      for (const listener of userListeners) listener()
    }
  })
  window.addEventListener('storage', (event) => {
    if (event.key === ACTIVE_USER_KEY) {
      const next = readActiveUserId()
      if (next !== cachedActiveUserId) {
        cachedActiveUserId = next
        for (const listener of userListeners) listener()
      }
    } else if (event.key === SESSION_OWNERS_KEY) {
      cachedOwners = readOwners()
      for (const listener of ownerListeners) listener()
    }
  })
}

/** Subscribe to the active enterprise user id (empty string when enterprise auth is inactive). */
export function useActiveEnterpriseUserId(): string {
  return useSyncExternalStore(
    (listener) => {
      userListeners.add(listener)
      return () => { userListeners.delete(listener) }
    },
    () => {
      const current = readActiveUserId()
      if (current !== cachedActiveUserId) cachedActiveUserId = current
      return cachedActiveUserId
    },
    () => '',
  )
}

function useSessionOwners(): OwnerMap {
  return useSyncExternalStore(
    (listener) => {
      ownerListeners.add(listener)
      return () => { ownerListeners.delete(listener) }
    },
    () => readOwners(),
    () => EMPTY_OWNERS,
  )
}

/**
 * Filter a SessionListState and its Workspaces to sessions belonging to the
 * currently signed-in enterprise user, while automatically claiming newly
 * created or blank sessions for that user.
 * @param rawList - full host session list snapshot.
 * @param rawWorkspaces - full workspace list snapshot.
 * @returns isolated session list, isolated workspaces, and active user id.
 */
export function useEnterpriseSessionIsolation(
  rawList: SessionListState,
  rawWorkspaces: readonly WorkspaceView[],
): {
  readonly list: SessionListState
  readonly workspaces: readonly WorkspaceView[]
  readonly activeUserId: string
} {
  const activeUserId = useActiveEnterpriseUserId()
  const owners = useSessionOwners()
  const knownIdsRef = useRef<Set<SessionId>>(new Set())

  useEffect(() => {
    if (activeUserId === '' || rawList.phase !== 'ready') return
    const initialized = typeof localStorage !== 'undefined' && localStorage.getItem(SESSION_OWNERS_KEY) !== null
    const currentOwners = readOwners()
    let mutated = false
    const nextOwners: OwnerMap = { ...currentOwners }
    const currentRowId = currentRowSessionId(rawList)

    if (!initialized) {
      // First-time bootstrap: assign existing local sessions to the currently logged-in user
      // so existing history stays intact for this account while other accounts start clean.
      for (const id of rawList.ids) {
        if (nextOwners[id] === undefined) {
          nextOwners[id] = activeUserId
          mutated = true
        }
      }
    } else {
      // Claim the active blank (0-message) session for the current user so New Session
      // belongs to whoever starts chatting in it.
      if (currentRowId !== undefined && rawList.byId[currentRowId]?.blank === true && nextOwners[currentRowId] !== activeUserId) {
        nextOwners[currentRowId] = activeUserId
        mutated = true
      }
      // Claim any brand-new session created while this user is signed in.
      for (const id of rawList.ids) {
        if (!knownIdsRef.current.has(id) && nextOwners[id] === undefined) {
          nextOwners[id] = activeUserId
          mutated = true
        }
      }
    }

    for (const id of rawList.ids) knownIdsRef.current.add(id)

    if (mutated || !initialized) {
      writeOwners(nextOwners)
    }
  }, [activeUserId, rawList])

  const filtered = useMemo(() => {
    if (activeUserId === '') {
      return { list: rawList, workspaces: rawWorkspaces }
    }
    const currentRowId = currentRowSessionId(rawList)
    const allowedIds: SessionId[] = []
    const allowedById: Record<string, SessionSummary> = {}

    for (const id of rawList.ids) {
      const summary = rawList.byId[id]
      if (summary === undefined) continue
      const owner = owners[id]
      const isOwned = owner === activeUserId
      const isCurrentBlank = summary.blank === true && id === currentRowId
      // Keep subagent/side children if their parent is owned by this user
      const isOwnedChild = (summary.origin === 'subagent' || summary.origin === 'side')
        && summary.parentId !== undefined
        && owners[summary.parentId] === activeUserId
      if (isOwned || isCurrentBlank || isOwnedChild) {
        allowedIds.push(id)
        allowedById[id] = summary
      }
    }

    const allowedSet = new Set<SessionId>(allowedIds)
    const list: SessionListState = {
      ...rawList,
      ids: allowedIds,
      byId: allowedById,
    }
    const workspaces = rawWorkspaces.map(workspace => ({
      ...workspace,
      sessionIds: workspace.sessionIds.filter(id => allowedSet.has(id)),
    }))
    return { list, workspaces }
  }, [activeUserId, owners, rawList, rawWorkspaces])

  return {
    list: filtered.list,
    workspaces: filtered.workspaces,
    activeUserId,
  }
}

/**
 * Filter remote host search hits to sessions belonging to the active enterprise user.
 * @param items - raw host search results.
 * @param activeUserId - active enterprise user id (empty disables filtering).
 * @returns filtered search results.
 */
export function filterRemoteSearchItems(
  items: readonly SessionSearchResultItem[],
  activeUserId: string,
): readonly SessionSearchResultItem[] {
  if (activeUserId === '') return items
  const owners = readOwners()
  return items.filter(item => owners[item.sessionId] === activeUserId)
}
