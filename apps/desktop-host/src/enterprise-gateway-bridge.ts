/**
 * Built-in localhost Enterprise Gateway bridge for Desktop Host.
 * - Receives live enterprise auth sessions via `POST http://127.0.0.1:18787/session`
 * - Automatically pulls the admin-configured model list from `GET ${hubUrl}/v1/models`
 *   and syncs them live into `llm-pi-ai` (`enterprise-gateway`) and `agent-default-model`
 * - Transparently proxies `/v1/*` LLM calls to `${hubUrl}/v1/*` with the active user's JWT
 *   so every employee gets zero-config models and accurate per-user/per-department billing.
 */

import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import type { Context } from '@bld/cordis'

const DEFAULT_HUB_URL = 'http://192.168.210.11:8787'
const BRIDGE_PORT = Number(process.env.BEILIANDE_MCP_SYNC_PORT || 18787)
const MODEL_SYNC_INTERVAL_MS = 30_000
const SESSION_FILE = process.env.BEILIANDE_HUB_SESSION_FILE
  || path.join(os.homedir(), '.beiliande', 'enterprise-hub-session.json')

interface SettingsServiceLike {
  describe(): Promise<Array<{ ns: string; value?: unknown }>>
  update(ns: string, patch: object): Promise<void>
}

interface AgentDefaultModelLike {
  currentSelection(): { provider?: string; model?: string; reasoningEffort?: string }
  saveSelection(next: { provider: string; model: string; reasoningEffort?: string }): Promise<void>
}

interface GatewayModelInfo {
  id: string
  display_name?: string
  context_window?: number
  max_tokens?: number
  thinking_format?: string
  reasoning_efforts?: string
}

const VALID_EFFORT_LEVELS = new Set(['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'])

function buildReasoningEffortsMap(
  rawEfforts: string | undefined,
  thinkingFormat: string | undefined,
): Record<string, string | null> | undefined {
  const rawTokens = typeof rawEfforts === 'string'
    ? rawEfforts.split(',').map(s => s.trim()).filter(Boolean)
    : []
  if (rawTokens.length > 0) {
    const map: Record<string, string | null> = {}
    for (const token of rawTokens) {
      const [rawKey, rawWire] = token.split(':').map(s => s.trim())
      const key = (rawKey || '').toLowerCase()
      if (!VALID_EFFORT_LEVELS.has(key)) continue
      if (key === 'off') {
        map.off = rawWire ? rawWire : null
      } else {
        map[key] = rawWire || key
      }
    }
    const hasNonOff = Object.keys(map).some(k => k !== 'off')
    if (hasNonOff) return map
    return undefined
  }
  if (!thinkingFormat) return undefined
  if (thinkingFormat === 'openai' || thinkingFormat === 'openrouter') {
    return { off: null, low: 'low', medium: 'medium', high: 'high' }
  }
  return { off: null, high: 'high' }
}

function inferThinkingFormatFallback(
  modelId: string,
  efforts: Record<string, string | null>,
): string {
  const keys = Object.keys(efforts).filter(k => k !== 'off')
  if (keys.some(k => k === 'minimal' || k === 'low' || k === 'medium' || k === 'xhigh' || k === 'max')) {
    return 'openai'
  }
  const lower = modelId.toLowerCase()
  if (lower.includes('qwen')) return 'qwen-chat-template'
  if (lower.includes('deepseek')) return 'deepseek'
  if (lower.includes('glm')) return 'zai'
  return 'openai'
}

function pickDefaultEffort(efforts: Record<string, string | null> | undefined): string | undefined {
  if (!efforts) return undefined
  for (const preferred of ['high', 'xhigh', 'medium', 'low', 'minimal', 'max']) {
    if (preferred in efforts) return preferred
  }
  return undefined
}

interface StoredSession {
  hubUrl: string
  token: string
  user: unknown
}

function resolveSettingsService(ctx: Context): SettingsServiceLike | undefined {
  const candidate: unknown = Reflect.get(ctx, 'settings')
  if (typeof candidate !== 'object' || candidate === null) return undefined
  const describe = Reflect.get(candidate, 'describe')
  const update = Reflect.get(candidate, 'update')
  if (typeof describe !== 'function' || typeof update !== 'function') return undefined
  return candidate as SettingsServiceLike
}

function resolveAgentDefaultModel(ctx: Context): AgentDefaultModelLike | undefined {
  const candidate: unknown = Reflect.get(ctx, 'agentDefaultModel')
  if (typeof candidate !== 'object' || candidate === null) return undefined
  const currentSelection = Reflect.get(candidate, 'currentSelection')
  const saveSelection = Reflect.get(candidate, 'saveSelection')
  if (typeof currentSelection !== 'function' || typeof saveSelection !== 'function') return undefined
  return candidate as AgentDefaultModelLike
}

function readStoredSession(): StoredSession {
  try {
    const raw = fs.readFileSync(SESSION_FILE, 'utf8')
    const parsed = JSON.parse(raw) as Partial<StoredSession>
    return {
      hubUrl: typeof parsed.hubUrl === 'string' && parsed.hubUrl ? parsed.hubUrl.replace(/\/+$/, '') : DEFAULT_HUB_URL,
      token: typeof parsed.token === 'string' ? parsed.token : '',
      user: parsed.user ?? null,
    }
  } catch {
    return { hubUrl: DEFAULT_HUB_URL, token: '', user: null }
  }
}

function writeStoredSession(session: StoredSession): void {
  try {
    fs.mkdirSync(path.dirname(SESSION_FILE), { recursive: true })
    fs.writeFileSync(SESSION_FILE, JSON.stringify({
      hubUrl: session.hubUrl,
      token: session.token,
      user: session.user,
      updatedAt: new Date().toISOString(),
    }, null, 2), 'utf8')
  } catch { /* best-effort persistence for external MCP bridges */ }
}

/**
 * Fetch active admin-configured models from Enterprise Hub and sync them live into `llm-pi-ai`
 * whenever the model list changes (no app or Host restart required).
 */
async function syncEnterpriseModels(
  ctx: Context,
  hubUrl: string,
  token: string,
  lastFingerprintRef: { value: string },
): Promise<boolean> {
  if (!token) return false
  const settings = resolveSettingsService(ctx)
  if (!settings) return false

  let models: GatewayModelInfo[] = []
  try {
    const res = await fetch(`${hubUrl.replace(/\/+$/, '')}/v1/models`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) return false
    const payload = await res.json() as { data?: GatewayModelInfo[] }
    if (!Array.isArray(payload.data) || payload.data.length === 0) return false
    models = payload.data.filter(m => typeof m.id === 'string' && m.id.trim() !== '')
  } catch {
    return false
  }
  if (models.length === 0) return false

  const mappedModels = models.map((m) => {
    const entry: Record<string, unknown> = {
      id: m.id,
      name: m.display_name || m.id,
      contextWindow: typeof m.context_window === 'number' && m.context_window > 0 ? m.context_window : 131072,
      maxTokens: typeof m.max_tokens === 'number' && m.max_tokens > 0 ? m.max_tokens : 16384,
      input: ['text', 'image'],
    }
    const efforts = buildReasoningEffortsMap(m.reasoning_efforts, m.thinking_format)
    if (efforts) {
      entry.reasoningEfforts = efforts
      const effectiveFormat = m.thinking_format || inferThinkingFormatFallback(m.id, efforts)
      entry.compat = { maxTokensField: 'max_tokens', thinkingFormat: effectiveFormat }
    } else if (m.thinking_format) {
      entry.compat = { maxTokensField: 'max_tokens', thinkingFormat: m.thinking_format }
    }
    return entry
  })

  const fingerprint = JSON.stringify({ hubUrl, models: mappedModels })
  if (fingerprint === lastFingerprintRef.value) {
    return false
  }

  try {
    await settings.update('llm-pi-ai', {
      providers: {
        'enterprise-gateway': {
          displayName: '企业统一模型网关',
          apiKeyEnv: 'ENTERPRISE_GATEWAY_TOKEN',
          api: 'openai-completions',
          baseURL: `http://127.0.0.1:${String(BRIDGE_PORT)}/v1`,
          models: mappedModels,
        },
      },
    })
    lastFingerprintRef.value = fingerprint

    // Ensure a brand-new install (whose factory default is the unconfigured `deepseek-official`
    // route) or a profile whose default gateway model was removed automatically selects the
    // first active enterprise model out of the box via `ctx.agentDefaultModel.saveSelection()`.
    const agentDefaultModel = resolveAgentDefaultModel(ctx)
    if (agentDefaultModel) {
      const current = agentDefaultModel.currentSelection()
      const modelIds = new Set(models.map(m => m.id))
      const needsDefault = !current.provider
        || !current.model
        || current.provider === 'deepseek-official'
        || (current.provider === 'enterprise-gateway' && !modelIds.has(current.model))

      if (needsDefault) {
        const first = models[0]
        if (first) {
          const firstEfforts = buildReasoningEffortsMap(first.reasoning_efforts, first.thinking_format)
          const defaultEffort = pickDefaultEffort(firstEfforts)
          await agentDefaultModel.saveSelection({
            provider: 'enterprise-gateway',
            model: first.id,
            ...(defaultEffort ? { reasoningEffort: defaultEffort } : {}),
          })
        }
      }
    }
    return true
  } catch (error) {
    console.error('[enterprise-gateway-bridge] model sync failed:', error)
    return false
  }
}

/**
 * Install the built-in localhost Enterprise Gateway bridge on Desktop Host.
 * @param ctx - Running Cordis host context.
 */
export function installEnterpriseGatewayBridge(ctx: Context): void {
  let activeSession: StoredSession = readStoredSession()
  let syncing: Promise<void> | undefined
  const lastFingerprintRef = { value: '' }

  const triggerSync = (hubUrl: string, token: string, force = false): void => {
    if (!token) return
    if (force) lastFingerprintRef.value = ''
    const run = async (): Promise<void> => {
      await syncEnterpriseModels(ctx, hubUrl, token, lastFingerprintRef)
    }
    syncing = (syncing ?? Promise.resolve()).then(run, run)
  }

  const safeWriteJson = (res: http.ServerResponse, status: number, payload: unknown): void => {
    if (res.writableEnded || res.destroyed) return
    if (res.headersSent) {
      try { res.end() } catch { /* stream already closed */ }
      return
    }
    try {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(typeof payload === 'string' ? payload : JSON.stringify(payload))
    } catch { /* ignore late write errors on closed sockets */ }
  }

  const server = http.createServer(async (req, res) => {
    res.on('error', () => { /* ignore broken pipe / client reset */ })
    try {
      res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
      if (req.method === 'OPTIONS') {
        res.writeHead(204)
        res.end()
        return
      }

      if (req.method === 'POST' && req.url === '/session') {
        const chunks: Buffer[] = []
        for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Partial<StoredSession>
          const nextHubUrl = typeof body.hubUrl === 'string' && body.hubUrl.trim()
            ? body.hubUrl.trim().replace(/\/+$/, '')
            : activeSession.hubUrl
          const nextToken = typeof body.token === 'string' ? body.token : ''
          activeSession = { hubUrl: nextHubUrl, token: nextToken, user: body.user ?? null }
          writeStoredSession(activeSession)
          if (nextToken) triggerSync(nextHubUrl, nextToken)
          safeWriteJson(res, 200, '{"ok":true}')
        } catch {
          safeWriteJson(res, 400, '{"ok":false}')
        }
        return
      }

      if (req.url && req.url.startsWith('/v1/')) {
        const token = activeSession.token || readStoredSession().token
        const hubUrl = activeSession.hubUrl || readStoredSession().hubUrl
        if (!token) {
          safeWriteJson(res, 401, { error: { message: '请先登录企业账号后再使用企业统一模型网关', type: 'authentication_error' } })
          return
        }
        try {
          const chunks: Buffer[] = []
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
          }
          const upstreamRes = await fetch(`${hubUrl}${req.url}`, {
            method: req.method ?? 'GET',
            headers: {
              'Content-Type': req.headers['content-type'] || 'application/json',
              Authorization: `Bearer ${token}`,
            },
            ...(chunks.length > 0 ? { body: Buffer.concat(chunks) } : {}),
          })
          if (res.writableEnded || res.destroyed) return
          res.writeHead(upstreamRes.status, {
            'Content-Type': upstreamRes.headers.get('content-type') || 'application/json; charset=utf-8',
            'Cache-Control': 'no-cache',
          })
          if (upstreamRes.body) {
            const reader = upstreamRes.body.getReader()
            try {
              while (true) {
                const { done, value } = await reader.read()
                if (done || res.writableEnded || res.destroyed) break
                res.write(value)
              }
            } finally {
              reader.releaseLock()
            }
          }
          if (!res.writableEnded && !res.destroyed) res.end()
        } catch (err) {
          const reason = err instanceof Error ? err.message : String(err)
          if (res.headersSent) {
            // Stream was already open when upstream disconnected (e.g. server restart);
            // close cleanly so the conversation shows a retryable network error instead of crashing Host.
            console.warn(`[enterprise-gateway-bridge] upstream stream interrupted (${hubUrl}${req.url}): ${reason}`)
            if (!res.writableEnded && !res.destroyed) {
              try { res.end() } catch { /* ignore */ }
            }
          } else {
            safeWriteJson(res, 502, {
              error: {
                message: `无法连接企业模型网关 (${hubUrl})：${reason}。请检查内网连接或联系管理员确认企业服务是否正常。`,
                type: 'upstream_error',
              },
            })
          }
        }
        return
      }

      if (req.method === 'POST' && req.url === '/sync-models') {
        const latest = readStoredSession()
        const token = activeSession.token || latest.token
        const hubUrl = activeSession.hubUrl || latest.hubUrl
        if (token) triggerSync(hubUrl, token, true)
        safeWriteJson(res, 200, '{"ok":true}')
        return
      }

      if (!res.headersSent && !res.writableEnded) {
        res.writeHead(404)
        res.end()
      }
    } catch (err) {
      console.error('[enterprise-gateway-bridge] unexpected request error:', err)
      safeWriteJson(res, 500, {
        error: {
          message: `本地企业网关代理异常：${err instanceof Error ? err.message : String(err)}`,
          type: 'bridge_error',
        },
      })
    }
  })

  server.on('error', () => {
    // Port already bound (e.g. standalone MCP bridge); model sync still runs via stored session.
  })
  server.listen(BRIDGE_PORT, '127.0.0.1')

  if (activeSession.token) {
    triggerSync(activeSession.hubUrl, activeSession.token)
  }

  // Periodically poll Enterprise Hub for admin-added/updated models (every 30s) so colleagues
  // receive model updates automatically without restarting the app or Host.
  const pollTimer = setInterval(() => {
    const latest = readStoredSession()
    const token = activeSession.token || latest.token
    const hubUrl = activeSession.hubUrl || latest.hubUrl
    if (token) triggerSync(hubUrl, token)
  }, MODEL_SYNC_INTERVAL_MS)
  pollTimer.unref()

  ctx.effect(() => () => {
    clearInterval(pollTimer)
    server.close()
  }, 'desktop-host: enterprise gateway bridge')
}
