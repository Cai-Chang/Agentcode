/**
 * Enterprise LLM Gateway: OpenAI-compatible proxy (`/v1/models`, `/v1/chat/completions`),
 * per-user & per-department token/cost accounting, quota enforcement, and admin management APIs.
 * Zero external runtime dependencies; uses Node.js built-in fetch and node:sqlite.
 * @module enterprise-hub/llm-gateway
 */

import { writeAudit } from './permissions.mjs'

function maskApiKey(key) {
  const s = String(key || '').trim()
  if (!s) return ''
  if (s.length <= 8) return '****'
  return `${s.slice(0, 4)}****${s.slice(-4)}`
}

function getPrimaryDepartment(user) {
  const depts = Array.isArray(user.departments) ? user.departments : []
  if (depts.length === 0) return { id: '', name: '未分配部门' }
  return { id: String(depts[0].id || ''), name: String(depts[0].name || '未分配部门') }
}

function computeCostCny(model, promptTokens, completionTokens, cacheHitTokens) {
  const billableInput = Math.max(0, promptTokens - cacheHitTokens)
  const inputPrice = Number(model.input_price_per_m || 0)
  const outputPrice = Number(model.output_price_per_m || 0)
  const cachePrice = Number(model.cache_hit_price_per_m || 0)
  const cost = (billableInput * inputPrice + cacheHitTokens * cachePrice + completionTokens * outputPrice) / 1_000_000
  return Math.round(cost * 1_000_000) / 1_000_000
}

function extractUsage(obj) {
  if (!obj || typeof obj !== 'object') return null
  const u = obj.usage
  if (!u || typeof u !== 'object') return null
  const promptTokens = Number(u.prompt_tokens || 0)
  const completionTokens = Number(u.completion_tokens || 0)
  const cacheHitTokens = Number(
    u.prompt_cache_hit_tokens
    ?? u.prompt_tokens_details?.cached_tokens
    ?? u.cached_tokens
    ?? 0,
  )
  const totalTokens = Number(u.total_tokens || (promptTokens + completionTokens))
  if (promptTokens === 0 && completionTokens === 0 && totalTokens === 0) return null
  return { promptTokens, completionTokens, cacheHitTokens, totalTokens }
}

function buildRangeClause(range) {
  switch (range) {
    case 'today':
      return `created_at >= datetime('now', 'start of day')`
    case '7d':
      return `created_at >= datetime('now', '-7 days')`
    case '30d':
      return `created_at >= datetime('now', '-30 days')`
    case 'month':
      return `created_at >= datetime('now', 'start of month')`
    case 'all':
    default:
      return '1 = 1'
  }
}

function checkUserQuotas(db, user, primaryDept) {
  const quotaIds = ['global:default', `user:${user.id}`]
  if (primaryDept.id) quotaIds.push(`dept:${primaryDept.id}`)
  const placeholders = quotaIds.map(() => '?').join(', ')
  const quotas = db.prepare(`SELECT * FROM llm_quotas WHERE id IN (${placeholders})`).all(...quotaIds)
  if (quotas.length === 0) return { allowed: true }

  for (const q of quotas) {
    const scopeFilter = q.scope_type === 'department'
      ? { sql: 'department_id = ?', param: q.scope_id, label: `所属部门（${primaryDept.name}）` }
      : { sql: 'user_id = ?', param: user.id, label: '当前账号' }

    if (Number(q.daily_token_limit) > 0) {
      const usedToday = db.prepare(`
        SELECT COALESCE(SUM(total_tokens), 0) AS tokens
        FROM llm_usage_logs
        WHERE ${scopeFilter.sql} AND status = 'ok' AND created_at >= datetime('now', 'start of day')
      `).get(scopeFilter.param).tokens
      if (usedToday >= Number(q.daily_token_limit)) {
        return {
          allowed: false,
          message: `${scopeFilter.label}今日 Token 额度已用完（已用 ${usedToday.toLocaleString()} / 上限 ${Number(q.daily_token_limit).toLocaleString()}），请联系系统管理员提额。`,
        }
      }
    }

    if (Number(q.monthly_token_limit) > 0 || Number(q.monthly_cost_limit_cny) > 0) {
      const usedMonth = db.prepare(`
        SELECT COALESCE(SUM(total_tokens), 0) AS tokens, COALESCE(SUM(cost_cny), 0) AS cost
        FROM llm_usage_logs
        WHERE ${scopeFilter.sql} AND status = 'ok' AND created_at >= datetime('now', 'start of month')
      `).get(scopeFilter.param)

      if (Number(q.monthly_token_limit) > 0 && usedMonth.tokens >= Number(q.monthly_token_limit)) {
        return {
          allowed: false,
          message: `${scopeFilter.label}本月 Token 额度已用完（已用 ${usedMonth.tokens.toLocaleString()} / 上限 ${Number(q.monthly_token_limit).toLocaleString()}），请联系系统管理员提额。`,
        }
      }
      if (Number(q.monthly_cost_limit_cny) > 0 && usedMonth.cost >= Number(q.monthly_cost_limit_cny)) {
        return {
          allowed: false,
          message: `${scopeFilter.label}本月费用预算已达上限（已用 ￥${Number(usedMonth.cost).toFixed(2)} / 上限 ￥${Number(q.monthly_cost_limit_cny).toFixed(2)}），请联系系统管理员提额。`,
        }
      }
    }
  }
  return { allowed: true }
}

function recordUsage(db, entry) {
  db.prepare(`
    INSERT INTO llm_usage_logs (
      user_id, username, display_name, department_id, department_name,
      model_id, prompt_tokens, completion_tokens, cache_hit_tokens,
      total_tokens, cost_cny, latency_ms, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    entry.userId,
    entry.username,
    entry.displayName,
    entry.departmentId,
    entry.departmentName,
    entry.modelId,
    entry.promptTokens,
    entry.completionTokens,
    entry.cacheHitTokens,
    entry.totalTokens,
    entry.costCny,
    entry.latencyMs,
    entry.status,
  )
}

function csvEscape(v) {
  const s = String(v ?? '')
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`
  }
  return s
}

/**
 * Handle LLM Gateway (`/v1/*`) and Admin LLM Management (`/api/admin/llm/*`) routes.
 * Returns `true` if the request was handled, `false` otherwise.
 */
export async function handleLlmGatewayRoutes(req, res, pathname, url, user, db, { sendJson, readJsonBody }) {
  // ── 1. OpenAI-compatible Model List: GET /v1/models ─────────────────────────
  if (req.method === 'GET' && pathname === '/v1/models') {
    const models = db.prepare(`
      SELECT id, display_name, context_window, max_tokens, thinking_format, reasoning_efforts, created_at
      FROM llm_models WHERE status = 'active' ORDER BY created_at ASC
    `).all()
    return sendJson(res, 200, {
      object: 'list',
      data: models.map(m => ({
        id: m.id,
        object: 'model',
        owned_by: 'enterprise-hub',
        display_name: m.display_name,
        context_window: m.context_window,
        max_tokens: m.max_tokens,
        thinking_format: m.thinking_format,
        reasoning_efforts: m.reasoning_efforts || '',
      })),
    }), true
  }

  // ── 2. OpenAI-compatible Chat Proxy: POST /v1/chat/completions ──────────────
  if (req.method === 'POST' && pathname === '/v1/chat/completions') {
    const startedAt = Date.now()
    const body = await readJsonBody(req)
    const requestedModel = String(body.model || '').trim()
    if (!requestedModel) {
      sendJson(res, 400, { error: { message: 'Missing model field', type: 'invalid_request_error' } })
      return true
    }

    const modelRow = db.prepare(`SELECT * FROM llm_models WHERE id = ? AND status = 'active'`).get(requestedModel)
    if (!modelRow) {
      sendJson(res, 404, { error: { message: `模型 "${requestedModel}" 未在企业网关中启用或不存在`, type: 'invalid_request_error' } })
      return true
    }

    const primaryDept = getPrimaryDepartment(user)
    const quotaCheck = checkUserQuotas(db, user, primaryDept)
    if (!quotaCheck.allowed) {
      recordUsage(db, {
        userId: user.id,
        username: user.username,
        displayName: user.displayName,
        departmentId: primaryDept.id,
        departmentName: primaryDept.name,
        modelId: modelRow.id,
        promptTokens: 0,
        completionTokens: 0,
        cacheHitTokens: 0,
        totalTokens: 0,
        costCny: 0,
        latencyMs: Date.now() - startedAt,
        status: 'quota_exceeded',
      })
      sendJson(res, 429, { error: { message: quotaCheck.message, type: 'quota_exceeded' } })
      return true
    }

    const upstreamBase = String(modelRow.upstream_url).replace(/\/+$/, '')
    const upstreamEndpoint = upstreamBase.endsWith('/chat/completions')
      ? upstreamBase
      : `${upstreamBase}/chat/completions`

    const forwardBody = { ...body, model: modelRow.upstream_model }
    const isStream = Boolean(forwardBody.stream)
    if (isStream) {
      forwardBody.stream_options = { ...(forwardBody.stream_options || {}), include_usage: true }
    }

    const headers = { 'Content-Type': 'application/json' }
    if (modelRow.api_key) {
      headers.Authorization = `Bearer ${modelRow.api_key}`
    }

    let upstreamRes
    try {
      upstreamRes = await fetch(upstreamEndpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(forwardBody),
      })
    } catch (err) {
      recordUsage(db, {
        userId: user.id,
        username: user.username,
        displayName: user.displayName,
        departmentId: primaryDept.id,
        departmentName: primaryDept.name,
        modelId: modelRow.id,
        promptTokens: 0,
        completionTokens: 0,
        cacheHitTokens: 0,
        totalTokens: 0,
        costCny: 0,
        latencyMs: Date.now() - startedAt,
        status: 'error',
      })
      sendJson(res, 502, { error: { message: `上游模型服务连接失败: ${err instanceof Error ? err.message : String(err)}`, type: 'upstream_error' } })
      return true
    }

    if (!upstreamRes.ok) {
      const errText = await upstreamRes.text().catch(() => '')
      recordUsage(db, {
        userId: user.id,
        username: user.username,
        displayName: user.displayName,
        departmentId: primaryDept.id,
        departmentName: primaryDept.name,
        modelId: modelRow.id,
        promptTokens: 0,
        completionTokens: 0,
        cacheHitTokens: 0,
        totalTokens: 0,
        costCny: 0,
        latencyMs: Date.now() - startedAt,
        status: 'error',
      })
      res.writeHead(upstreamRes.status, {
        'Content-Type': upstreamRes.headers.get('content-type') || 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
      })
      res.end(errText)
      return true
    }

    if (isStream && upstreamRes.body) {
      res.writeHead(200, {
        'Content-Type': upstreamRes.headers.get('content-type') || 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': '*',
      })
      const reader = upstreamRes.body.getReader()
      const decoder = new TextDecoder()
      let sseBuffer = ''
      let capturedUsage = null

      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          res.write(value)
          sseBuffer += decoder.decode(value, { stream: true })
          const lines = sseBuffer.split('\n')
          sseBuffer = lines.pop() ?? ''
          for (const rawLine of lines) {
            const line = rawLine.trim()
            if (!line.startsWith('data:')) continue
            const payload = line.slice(5).trim()
            if (!payload || payload === '[DONE]') continue
            try {
              const parsed = JSON.parse(payload)
              const u = extractUsage(parsed)
              if (u) capturedUsage = u
            } catch { /* ignore partial or non-JSON SSE frames */ }
          }
        }
      } finally {
        res.end()
        const u = capturedUsage ?? { promptTokens: 0, completionTokens: 0, cacheHitTokens: 0, totalTokens: 0 }
        recordUsage(db, {
          userId: user.id,
          username: user.username,
          displayName: user.displayName,
          departmentId: primaryDept.id,
          departmentName: primaryDept.name,
          modelId: modelRow.id,
          promptTokens: u.promptTokens,
          completionTokens: u.completionTokens,
          cacheHitTokens: u.cacheHitTokens,
          totalTokens: u.totalTokens,
          costCny: computeCostCny(modelRow, u.promptTokens, u.completionTokens, u.cacheHitTokens),
          latencyMs: Date.now() - startedAt,
          status: 'ok',
        })
      }
      return true
    }

    // Non-streaming JSON response
    const rawText = await upstreamRes.text()
    let parsed = null
    try { parsed = JSON.parse(rawText) } catch { /* ignore */ }
    const u = extractUsage(parsed) ?? { promptTokens: 0, completionTokens: 0, cacheHitTokens: 0, totalTokens: 0 }
    recordUsage(db, {
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
      departmentId: primaryDept.id,
      departmentName: primaryDept.name,
      modelId: modelRow.id,
      promptTokens: u.promptTokens,
      completionTokens: u.completionTokens,
      cacheHitTokens: u.cacheHitTokens,
      totalTokens: u.totalTokens,
      costCny: computeCostCny(modelRow, u.promptTokens, u.completionTokens, u.cacheHitTokens),
      latencyMs: Date.now() - startedAt,
      status: 'ok',
    })
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
    })
    res.end(rawText)
    return true
  }

  // ── 3. Admin LLM Model Management ───────────────────────────────────────────
  if (req.method === 'GET' && pathname === '/api/admin/llm/models') {
    if (user.role !== 'super_admin') {
      sendJson(res, 403, { code: 'auth/forbidden', message: '需要系统管理员权限' })
      return true
    }
    const rows = db.prepare('SELECT * FROM llm_models ORDER BY created_at ASC').all()
    sendJson(res, 200, {
      models: rows.map(r => ({
        id: r.id,
        displayName: r.display_name,
        upstreamUrl: r.upstream_url,
        upstreamModel: r.upstream_model,
        apiKeyMasked: maskApiKey(r.api_key),
        hasApiKey: Boolean(r.api_key),
        inputPricePerM: Number(r.input_price_per_m || 0),
        outputPricePerM: Number(r.output_price_per_m || 0),
        cacheHitPricePerM: Number(r.cache_hit_price_per_m || 0),
        contextWindow: Number(r.context_window || 131072),
        maxTokens: Number(r.max_tokens || 16384),
        thinkingFormat: r.thinking_format || '',
        reasoningEfforts: r.reasoning_efforts || '',
        status: r.status,
        updatedAt: r.updated_at,
      })),
    })
    return true
  }

  if (req.method === 'POST' && pathname === '/api/admin/llm/models') {
    if (user.role !== 'super_admin') {
      sendJson(res, 403, { code: 'auth/forbidden', message: '需要系统管理员权限' })
      return true
    }
    const body = await readJsonBody(req)
    const id = String(body.id || '').trim()
    const displayName = String(body.displayName || id).trim()
    const upstreamUrl = String(body.upstreamUrl || '').trim()
    const upstreamModel = String(body.upstreamModel || id).trim()
    const inputPricePerM = Math.max(0, Number(body.inputPricePerM || 0))
    const outputPricePerM = Math.max(0, Number(body.outputPricePerM || 0))
    const cacheHitPricePerM = Math.max(0, Number(body.cacheHitPricePerM || 0))
    const status = body.status === 'disabled' ? 'disabled' : 'active'

    if (!id || !upstreamUrl) {
      sendJson(res, 400, { code: 'llm/invalid', message: '模型 ID 和上游接口地址不能为空' })
      return true
    }

    const existing = db.prepare('SELECT id, api_key, context_window, max_tokens, thinking_format, reasoning_efforts FROM llm_models WHERE id = ?').get(id)
    const incomingKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : ''
    const finalApiKey = incomingKey || existing?.api_key || ''
    const contextWindow = body.contextWindow !== undefined && body.contextWindow !== ''
      ? Math.max(1024, Number(body.contextWindow))
      : Number(existing?.context_window || 131072)
    const maxTokens = body.maxTokens !== undefined && body.maxTokens !== ''
      ? Math.max(256, Number(body.maxTokens))
      : Number(existing?.max_tokens || 16384)
    const thinkingFormat = body.thinkingFormat !== undefined
      ? String(body.thinkingFormat).trim()
      : String(existing?.thinking_format || '')
    const reasoningEfforts = body.reasoningEfforts !== undefined
      ? String(body.reasoningEfforts).trim()
      : String(existing?.reasoning_efforts || '')

    if (existing) {
      db.prepare(`
        UPDATE llm_models
        SET display_name = ?, upstream_url = ?, upstream_model = ?, api_key = ?,
            input_price_per_m = ?, output_price_per_m = ?, cache_hit_price_per_m = ?,
            context_window = ?, max_tokens = ?, thinking_format = ?, reasoning_efforts = ?, status = ?,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(
        displayName, upstreamUrl, upstreamModel, finalApiKey,
        inputPricePerM, outputPricePerM, cacheHitPricePerM,
        contextWindow, maxTokens, thinkingFormat, reasoningEfforts, status, id,
      )
    } else {
      db.prepare(`
        INSERT INTO llm_models (
          id, display_name, upstream_url, upstream_model, api_key,
          input_price_per_m, output_price_per_m, cache_hit_price_per_m,
          context_window, max_tokens, thinking_format, reasoning_efforts, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id, displayName, upstreamUrl, upstreamModel, finalApiKey,
        inputPricePerM, outputPricePerM, cacheHitPricePerM,
        contextWindow, maxTokens, thinkingFormat, reasoningEfforts, status,
      )
    }
    writeAudit(db, {
      actorId: user.id,
      action: existing ? 'llm.model.update' : 'llm.model.create',
      targetType: 'llm_model',
      targetId: id,
      result: 'ok',
      meta: { upstreamUrl, upstreamModel, status, inputPricePerM, outputPricePerM },
    })
    sendJson(res, 200, { ok: true })
    return true
  }

  const modelDeleteMatch = pathname.match(/^\/api\/admin\/llm\/models\/([^/]+)$/)
  if (req.method === 'DELETE' && modelDeleteMatch) {
    if (user.role !== 'super_admin') {
      sendJson(res, 403, { code: 'auth/forbidden', message: '需要系统管理员权限' })
      return true
    }
    const targetId = decodeURIComponent(modelDeleteMatch[1])
    db.prepare('DELETE FROM llm_models WHERE id = ?').run(targetId)
    writeAudit(db, { actorId: user.id, action: 'llm.model.delete', targetType: 'llm_model', targetId, result: 'deleted', meta: {} })
    sendJson(res, 200, { ok: true })
    return true
  }

  // ── 4. Admin LLM Quota Management ───────────────────────────────────────────
  if (req.method === 'GET' && pathname === '/api/admin/llm/quotas') {
    if (user.role !== 'super_admin') {
      sendJson(res, 403, { code: 'auth/forbidden', message: '需要系统管理员权限' })
      return true
    }
    const rows = db.prepare('SELECT * FROM llm_quotas ORDER BY scope_type ASC, scope_id ASC').all()
    const deptNames = new Map(db.prepare('SELECT id, name FROM departments').all().map(d => [d.id, d.name]))
    const userNames = new Map(db.prepare('SELECT id, display_name, username FROM users').all().map(u => [u.id, `${u.display_name} (${u.username})`]))
    sendJson(res, 200, {
      quotas: rows.map(q => ({
        id: q.id,
        scopeType: q.scope_type,
        scopeId: q.scope_id,
        scopeLabel: q.scope_type === 'global'
          ? '全公司默认单人上限'
          : q.scope_type === 'department'
            ? `部门：${deptNames.get(q.scope_id) || q.scope_id}`
            : `员工：${userNames.get(q.scope_id) || q.scope_id}`,
        dailyTokenLimit: Number(q.daily_token_limit || 0),
        monthlyTokenLimit: Number(q.monthly_token_limit || 0),
        monthlyCostLimitCny: Number(q.monthly_cost_limit_cny || 0),
        updatedAt: q.updated_at,
      })),
    })
    return true
  }

  if (req.method === 'POST' && pathname === '/api/admin/llm/quotas') {
    if (user.role !== 'super_admin') {
      sendJson(res, 403, { code: 'auth/forbidden', message: '需要系统管理员权限' })
      return true
    }
    const body = await readJsonBody(req)
    const scopeType = ['global', 'department', 'user'].includes(body.scopeType) ? body.scopeType : ''
    const scopeId = scopeType === 'global' ? 'default' : String(body.scopeId || '').trim()
    if (!scopeType || !scopeId) {
      sendJson(res, 400, { code: 'quota/invalid', message: '请选择配额适用范围和对象' })
      return true
    }
    const id = scopeType === 'global' ? 'global:default' : `${scopeType === 'department' ? 'dept' : 'user'}:${scopeId}`
    const dailyTokenLimit = Math.max(0, Math.floor(Number(body.dailyTokenLimit || 0)))
    const monthlyTokenLimit = Math.max(0, Math.floor(Number(body.monthlyTokenLimit || 0)))
    const monthlyCostLimitCny = Math.max(0, Number(body.monthlyCostLimitCny || 0))
    db.prepare(`
      INSERT INTO llm_quotas (id, scope_type, scope_id, daily_token_limit, monthly_token_limit, monthly_cost_limit_cny, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(id) DO UPDATE SET
        daily_token_limit = excluded.daily_token_limit,
        monthly_token_limit = excluded.monthly_token_limit,
        monthly_cost_limit_cny = excluded.monthly_cost_limit_cny,
        updated_at = datetime('now')
    `).run(id, scopeType, scopeId, dailyTokenLimit, monthlyTokenLimit, monthlyCostLimitCny)
    writeAudit(db, {
      actorId: user.id,
      action: 'llm.quota.upsert',
      targetType: 'llm_quota',
      targetId: id,
      result: 'ok',
      meta: { dailyTokenLimit, monthlyTokenLimit, monthlyCostLimitCny },
    })
    sendJson(res, 200, { ok: true, id })
    return true
  }

  const quotaDeleteMatch = pathname.match(/^\/api\/admin\/llm\/quotas\/([^/]+)$/)
  if (req.method === 'DELETE' && quotaDeleteMatch) {
    if (user.role !== 'super_admin') {
      sendJson(res, 403, { code: 'auth/forbidden', message: '需要系统管理员权限' })
      return true
    }
    const targetId = decodeURIComponent(quotaDeleteMatch[1])
    db.prepare('DELETE FROM llm_quotas WHERE id = ?').run(targetId)
    sendJson(res, 200, { ok: true })
    return true
  }

  // ── 5a. 30-Day Hourly/Daily Token Usage Timeseries (supports all / department / user) ──
  if (req.method === 'GET' && pathname === '/api/admin/llm/usage/timeseries') {
    const isSuperAdmin = user.role === 'super_admin'
    const rawDays = Number(url.searchParams.get('days') || 7)
    const days = Math.max(1, Math.min(30, Number.isFinite(rawDays) ? Math.round(rawDays) : 7))
    const granularity = url.searchParams.get('granularity') === 'day' ? 'day' : 'hour'
    const requestedDeptId = (url.searchParams.get('departmentId') || '').trim()
    const requestedUserId = (url.searchParams.get('userId') || '').trim()
    const modelId = (url.searchParams.get('modelId') || '').trim()

    const clauses = [`status = 'ok'`, `created_at >= datetime('now', ?)`]
    const params = [`-${days} days`]

    if (!isSuperAdmin) {
      // Non-admin employees can inspect their own 30-day personal Token trend.
      clauses.push('user_id = ?')
      params.push(user.id)
    } else if (requestedUserId) {
      clauses.push('user_id = ?')
      params.push(requestedUserId)
    } else if (requestedDeptId) {
      clauses.push('department_id = ?')
      params.push(requestedDeptId)
    }

    if (modelId) {
      clauses.push('model_id = ?')
      params.push(modelId)
    }

    const bucketExpr = granularity === 'day'
      ? `strftime('%Y-%m-%d', created_at, 'localtime')`
      : `strftime('%Y-%m-%d %H:00', created_at, 'localtime')`

    const rows = db.prepare(`
      SELECT
        ${bucketExpr} AS bucket,
        COUNT(*) AS requests,
        COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
        COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
        COALESCE(SUM(cache_hit_tokens), 0) AS cache_hit_tokens,
        COALESCE(SUM(total_tokens), 0) AS total_tokens,
        COALESCE(SUM(cost_cny), 0) AS cost_cny
      FROM llm_usage_logs
      WHERE ${clauses.join(' AND ')}
      GROUP BY bucket
      ORDER BY bucket ASC
    `).all(...params)

    const byBucket = new Map()
    for (const r of rows) {
      byBucket.set(String(r.bucket), {
        requests: Number(r.requests || 0),
        promptTokens: Number(r.prompt_tokens || 0),
        completionTokens: Number(r.completion_tokens || 0),
        cacheHitTokens: Number(r.cache_hit_tokens || 0),
        totalTokens: Number(r.total_tokens || 0),
        costCny: Number(r.cost_cny || 0),
      })
    }

    const pad2 = n => String(n).padStart(2, '0')
    const now = new Date()
    const points = []
    if (granularity === 'day') {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1))
      for (let i = 0; i < days; i++) {
        const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
        const key = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
        const hit = byBucket.get(key)
        points.push({
          bucket: key,
          label: `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`,
          requests: hit?.requests ?? 0,
          promptTokens: hit?.promptTokens ?? 0,
          completionTokens: hit?.completionTokens ?? 0,
          cacheHitTokens: hit?.cacheHitTokens ?? 0,
          totalTokens: hit?.totalTokens ?? 0,
          costCny: hit?.costCny ?? 0,
        })
      }
    } else {
      const totalHours = days * 24
      const endHour = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), 0, 0, 0)
      const startMs = endHour.getTime() - (totalHours - 1) * 3600_000
      for (let i = 0; i < totalHours; i++) {
        const d = new Date(startMs + i * 3600_000)
        const key = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:00`
        const hit = byBucket.get(key)
        points.push({
          bucket: key,
          label: `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:00`,
          requests: hit?.requests ?? 0,
          promptTokens: hit?.promptTokens ?? 0,
          completionTokens: hit?.completionTokens ?? 0,
          cacheHitTokens: hit?.cacheHitTokens ?? 0,
          totalTokens: hit?.totalTokens ?? 0,
          costCny: hit?.costCny ?? 0,
        })
      }
    }

    let peakTokens = 0
    let totalTokens = 0
    let totalRequests = 0
    let totalCostCny = 0
    for (const p of points) {
      if (p.totalTokens > peakTokens) peakTokens = p.totalTokens
      totalTokens += p.totalTokens
      totalRequests += p.requests
      totalCostCny += p.costCny
    }

    sendJson(res, 200, {
      days,
      granularity,
      points,
      peakTokens,
      totalTokens,
      totalRequests,
      totalCostCny,
    })
    return true
  }

  // ── 5. Admin Token Usage & Cost Analytics ───────────────────────────────────
  if (req.method === 'GET' && (pathname === '/api/admin/llm/usage' || pathname === '/api/admin/llm/usage/export')) {
    if (user.role !== 'super_admin') {
      sendJson(res, 403, { code: 'auth/forbidden', message: '需要系统管理员权限' })
      return true
    }
    const range = url.searchParams.get('range') || 'month'
    const departmentId = (url.searchParams.get('departmentId') || '').trim()
    const modelId = (url.searchParams.get('modelId') || '').trim()

    const clauses = [buildRangeClause(range), `status = 'ok'`]
    const params = []
    if (departmentId) {
      clauses.push('department_id = ?')
      params.push(departmentId)
    }
    if (modelId) {
      clauses.push('model_id = ?')
      params.push(modelId)
    }
    const whereSql = clauses.join(' AND ')

    const summary = db.prepare(`
      SELECT
        COUNT(*) AS total_requests,
        COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
        COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
        COALESCE(SUM(cache_hit_tokens), 0) AS cache_hit_tokens,
        COALESCE(SUM(total_tokens), 0) AS total_tokens,
        COALESCE(SUM(cost_cny), 0) AS total_cost_cny
      FROM llm_usage_logs WHERE ${whereSql}
    `).get(...params)

    const byDepartment = db.prepare(`
      SELECT
        department_id,
        department_name,
        COUNT(DISTINCT user_id) AS active_users,
        COUNT(*) AS requests,
        COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
        COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
        COALESCE(SUM(cache_hit_tokens), 0) AS cache_hit_tokens,
        COALESCE(SUM(total_tokens), 0) AS total_tokens,
        COALESCE(SUM(cost_cny), 0) AS cost_cny
      FROM llm_usage_logs WHERE ${whereSql}
      GROUP BY department_id, department_name
      ORDER BY total_tokens DESC
    `).all(...params)

    const byUser = db.prepare(`
      SELECT
        user_id,
        username,
        display_name,
        department_id,
        department_name,
        COUNT(*) AS requests,
        COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
        COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
        COALESCE(SUM(cache_hit_tokens), 0) AS cache_hit_tokens,
        COALESCE(SUM(total_tokens), 0) AS total_tokens,
        COALESCE(SUM(cost_cny), 0) AS cost_cny
      FROM llm_usage_logs WHERE ${whereSql}
      GROUP BY user_id, username, display_name, department_id, department_name
      ORDER BY total_tokens DESC
    `).all(...params)

    const byModel = db.prepare(`
      SELECT
        model_id,
        COUNT(*) AS requests,
        COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
        COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
        COALESCE(SUM(cache_hit_tokens), 0) AS cache_hit_tokens,
        COALESCE(SUM(total_tokens), 0) AS total_tokens,
        COALESCE(SUM(cost_cny), 0) AS cost_cny
      FROM llm_usage_logs WHERE ${whereSql}
      GROUP BY model_id
      ORDER BY total_tokens DESC
    `).all(...params)

    if (pathname === '/api/admin/llm/usage/export') {
      const header = ['部门', '员工姓名', '用户名', '调用次数', '输入Tokens', '缓存命中Tokens', '输出Tokens', '总Tokens', '预估费用(元)']
      const csvLines = [header.join(',')]
      for (const row of byUser) {
        csvLines.push([
          csvEscape(row.department_name),
          csvEscape(row.display_name),
          csvEscape(row.username),
          row.requests,
          row.prompt_tokens,
          row.cache_hit_tokens,
          row.completion_tokens,
          row.total_tokens,
          Number(row.cost_cny || 0).toFixed(4),
        ].join(','))
      }
      const body = `\uFEFF${csvLines.join('\r\n')}\r\n`
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="llm-usage-${range}.csv"`,
        'Access-Control-Allow-Origin': '*',
      })
      res.end(body)
      return true
    }

    const recentLogs = db.prepare(`
      SELECT id, username, display_name, department_name, model_id,
             prompt_tokens, completion_tokens, cache_hit_tokens, total_tokens,
             cost_cny, latency_ms, status, created_at
      FROM llm_usage_logs WHERE ${buildRangeClause(range)}
      ORDER BY id DESC LIMIT 30
    `).all()

    sendJson(res, 200, {
      range,
      summary: {
        totalRequests: Number(summary.total_requests || 0),
        promptTokens: Number(summary.prompt_tokens || 0),
        completionTokens: Number(summary.completion_tokens || 0),
        cacheHitTokens: Number(summary.cache_hit_tokens || 0),
        totalTokens: Number(summary.total_tokens || 0),
        totalCostCny: Number(summary.total_cost_cny || 0),
      },
      byDepartment: byDepartment.map(r => ({
        departmentId: r.department_id,
        departmentName: r.department_name,
        activeUsers: Number(r.active_users || 0),
        requests: Number(r.requests || 0),
        promptTokens: Number(r.prompt_tokens || 0),
        completionTokens: Number(r.completion_tokens || 0),
        cacheHitTokens: Number(r.cache_hit_tokens || 0),
        totalTokens: Number(r.total_tokens || 0),
        costCny: Number(r.cost_cny || 0),
      })),
      byUser: byUser.map(r => ({
        userId: r.user_id,
        username: r.username,
        displayName: r.display_name,
        departmentId: r.department_id,
        departmentName: r.department_name,
        requests: Number(r.requests || 0),
        promptTokens: Number(r.prompt_tokens || 0),
        completionTokens: Number(r.completion_tokens || 0),
        cacheHitTokens: Number(r.cache_hit_tokens || 0),
        totalTokens: Number(r.total_tokens || 0),
        costCny: Number(r.cost_cny || 0),
      })),
      byModel: byModel.map(r => ({
        modelId: r.model_id,
        requests: Number(r.requests || 0),
        promptTokens: Number(r.prompt_tokens || 0),
        completionTokens: Number(r.completion_tokens || 0),
        cacheHitTokens: Number(r.cache_hit_tokens || 0),
        totalTokens: Number(r.total_tokens || 0),
        costCny: Number(r.cost_cny || 0),
      })),
      recentLogs,
    })
    return true
  }

  return false
}
