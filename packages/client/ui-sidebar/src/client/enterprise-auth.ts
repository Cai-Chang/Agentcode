/**
 * Shared client-side enterprise authentication store for the bottom-left account
 * button and the Knowledge Base / Enterprise Admin panel.
 * @module ui-sidebar/enterprise-auth
 */
import { useSyncExternalStore } from 'react'

const HUB_URL_KEY = 'beiliande.enterpriseHub.url'
const HUB_TOKEN_KEY = 'beiliande.enterpriseHub.token'
const ACTIVE_USER_KEY = 'beiliande.enterpriseHub.activeUserId'
const AUTH_CHANGE_EVENT = 'beiliande:enterprise-auth-change'
const DEFAULT_HUB_URL = 'http://192.168.210.11:8787'
const MCP_SYNC_URL = 'http://127.0.0.1:18787/session'

function notifyActiveUserChanged(user: EnterpriseUser | null): void {
  const userId = user?.id ?? ''
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(ACTIVE_USER_KEY, userId)
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(AUTH_CHANGE_EVENT, { detail: { userId } }))
  }
}

function syncSessionToLocalMcp(hubUrl: string, token: string, user: EnterpriseUser | null): void {
  void fetch(MCP_SYNC_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hubUrl, token, user }),
  }).catch(() => { /* MCP stdio bridge may not be running in standalone web preview */ })
}

export interface EnterpriseDepartment {
  id: string
  name: string
}

export interface EnterpriseUser {
  id: string
  username: string
  displayName: string
  role: 'member' | 'kb_admin' | 'super_admin' | string
  departments: EnterpriseDepartment[]
}

export interface EnterpriseAuthState {
  hubUrl: string
  token: string
  user: EnterpriseUser | null
  loginModalOpen: boolean
  booted: boolean
}

let state: EnterpriseAuthState = {
  hubUrl: (typeof localStorage !== 'undefined' && localStorage.getItem(HUB_URL_KEY)) || DEFAULT_HUB_URL,
  token: (typeof localStorage !== 'undefined' && localStorage.getItem(HUB_TOKEN_KEY)) || '',
  user: null,
  loginModalOpen: false,
  booted: false,
}

const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) listener()
}

function setState(patch: Partial<EnterpriseAuthState>): void {
  state = { ...state, ...patch }
  emit()
}

/**
 * Call an authenticated Enterprise Hub REST endpoint.
 * @param endpoint - API path starting with `/api/...`.
 * @param init - Optional fetch options.
 * @param overrideToken - Optional explicit token override.
 * @returns Parsed JSON response.
 */
export async function enterpriseApi<T>(
  endpoint: string,
  init?: RequestInit,
  overrideToken?: string,
  overrideUrl?: string,
): Promise<T> {
  const base = (overrideUrl ?? state.hubUrl).replace(/\/+$/, '')
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const activeToken = overrideToken ?? state.token
  if (activeToken) headers.Authorization = `Bearer ${activeToken}`
  const res = await fetch(`${base}${endpoint}`, { ...init, headers })
  const data = await res.json().catch(() => ({})) as Record<string, unknown>
  if (!res.ok) {
    throw new Error(typeof data.message === 'string' ? data.message : `HTTP ${res.status}`)
  }
  return data as T
}

/** Validate any persisted enterprise JWT once on startup. */
export async function refreshEnterpriseSession(): Promise<void> {
  if (!state.token) {
    setState({ user: null, booted: true })
    notifyActiveUserChanged(null)
    return
  }
  try {
    const res = await enterpriseApi<{ user: EnterpriseUser }>('/api/auth/me')
    setState({ user: res.user, booted: true })
    notifyActiveUserChanged(res.user)
    syncSessionToLocalMcp(state.hubUrl, state.token, res.user)
  } catch {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(HUB_TOKEN_KEY)
    setState({ token: '', user: null, booted: true })
    notifyActiveUserChanged(null)
    syncSessionToLocalMcp(state.hubUrl, '', null)
  }
}

/** Sign in with company credentials and persist the token globally. */
export async function loginEnterprise(username: string, password: string, nextHubUrl?: string): Promise<EnterpriseUser> {
  const url = (nextHubUrl ?? state.hubUrl).trim() || DEFAULT_HUB_URL
  if (typeof localStorage !== 'undefined') localStorage.setItem(HUB_URL_KEY, url)
  const res = await enterpriseApi<{ token: string; user: EnterpriseUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: username.trim(), password }),
  }, '', url)
  if (typeof localStorage !== 'undefined') localStorage.setItem(HUB_TOKEN_KEY, res.token)
  setState({ hubUrl: url, token: res.token, user: res.user, loginModalOpen: false, booted: true })
  notifyActiveUserChanged(res.user)
  syncSessionToLocalMcp(url, res.token, res.user)
  return res.user
}

/** Change the current user's password and refresh the active session token. */
export async function changeEnterprisePassword(oldPassword: string, newPassword: string): Promise<void> {
  const res = await enterpriseApi<{ ok: boolean; token: string }>('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ oldPassword, newPassword }),
  })
  if (res.token) {
    if (typeof localStorage !== 'undefined') localStorage.setItem(HUB_TOKEN_KEY, res.token)
    setState({ token: res.token })
    syncSessionToLocalMcp(state.hubUrl, res.token, state.user)
  }
}

/** Sign out of the current enterprise account and revoke the server token. */
export async function logoutEnterprise(): Promise<void> {
  if (state.token) {
    try { await enterpriseApi('/api/auth/logout', { method: 'POST' }) } catch { /* ignore */ }
  }
  if (typeof localStorage !== 'undefined') localStorage.removeItem(HUB_TOKEN_KEY)
  setState({ token: '', user: null })
  notifyActiveUserChanged(null)
  syncSessionToLocalMcp(state.hubUrl, '', null)
}

/** Update and persist the Enterprise Hub URL. */
export function updateEnterpriseHubUrl(nextUrl: string): void {
  const url = nextUrl.trim() || DEFAULT_HUB_URL
  if (typeof localStorage !== 'undefined') localStorage.setItem(HUB_URL_KEY, url)
  setState({ hubUrl: url })
}

/** Open the unified enterprise login modal from anywhere in the sidebar or KB panel. */
export function openEnterpriseLoginModal(): void {
  setState({ loginModalOpen: true })
}

/** Close the unified enterprise login modal. */
export function closeEnterpriseLoginModal(): void {
  setState({ loginModalOpen: false })
}

/** Re-push current enterprise session to localhost bridge so newly configured gateway models sync immediately. */
export function resyncEnterpriseGateway(): void {
  syncSessionToLocalMcp(state.hubUrl, state.token, state.user)
}

/** Return the latest enterprise auth state snapshot. */
export function getEnterpriseAuthState(): EnterpriseAuthState {
  return state
}

/** Subscribe to enterprise auth state changes outside React components. */
export function subscribeEnterpriseAuth(fn: () => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

/** Subscribe to the shared enterprise auth state. */
export function useEnterpriseAuth(): EnterpriseAuthState {
  return useSyncExternalStore(subscribeEnterpriseAuth, getEnterpriseAuthState)
}
